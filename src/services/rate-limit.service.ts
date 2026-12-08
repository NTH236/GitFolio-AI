import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

export const DAILY_AI_ANALYSIS_LIMIT = 10;
export const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RETRY_AFTER_SECONDS = 3600;

export type RateLimitAnalysisProvider = "GEMINI" | "GROQ" | "RULE_FALLBACK";

export interface DailyAnalysisQuota {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string | null;
}

export interface RecordAnalysisRowUpdateParams {
  userId: string;
  repositoryId: string;
  commitSha: string;
  newRowProvider: RateLimitAnalysisProvider;
  newRowCreatedAt: Date;
  displacedAiCreatedAt?: Date | null;
  now?: Date;
}

interface OverwriteBucket {
  repositoryId: string;
  commitSha: string;
  latestRowCreatedAtMs: number;
  latestRowProvider: RateLimitAnalysisProvider;
  timestampsMs: number[];
}

type OverwriteLedger = Record<string, Record<string, OverwriteBucket>>;

let fallbackMemoryLedger: OverwriteLedger | null = null;

function isValidProvider(value: unknown): value is RateLimitAnalysisProvider {
  return value === "GEMINI" || value === "GROQ" || value === "RULE_FALLBACK";
}

function resolveLedgerFilePath(): string {
  const configured = process.env.GITFOLIO_RATE_LIMIT_STORE_PATH?.trim();
  if (configured) {
    return configured;
  }
  const vitestPoolId = process.env.VITEST ? process.env.VITEST_POOL_ID ?? "0" : null;
  const fileName = vitestPoolId
    ? `gitfolio-rate-limit-ledger-vitest-${vitestPoolId}.json`
    : "gitfolio-rate-limit-ledger.json";
  return path.join(os.tmpdir(), fileName);
}

function sanitizeLedger(raw: unknown): OverwriteLedger {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const result: OverwriteLedger = {};
  for (const [userId, rawBuckets] of Object.entries(raw as Record<string, unknown>)) {
    if (!rawBuckets || typeof rawBuckets !== "object" || Array.isArray(rawBuckets)) {
      continue;
    }
    const cleanBuckets: Record<string, OverwriteBucket> = {};
    for (const [key, rawBucket] of Object.entries(rawBuckets as Record<string, unknown>)) {
      if (!rawBucket || typeof rawBucket !== "object" || Array.isArray(rawBucket)) {
        continue;
      }
      const candidate = rawBucket as Partial<OverwriteBucket>;
      if (
        typeof candidate.repositoryId !== "string" ||
        typeof candidate.commitSha !== "string" ||
        typeof candidate.latestRowCreatedAtMs !== "number" ||
        !Number.isFinite(candidate.latestRowCreatedAtMs) ||
        !isValidProvider(candidate.latestRowProvider) ||
        !Array.isArray(candidate.timestampsMs)
      ) {
        continue;
      }
      const timestampsMs = candidate.timestampsMs.filter(
        (ts): ts is number => typeof ts === "number" && Number.isFinite(ts)
      );
      if (timestampsMs.length > 0) {
        cleanBuckets[key] = {
          repositoryId: candidate.repositoryId,
          commitSha: candidate.commitSha,
          latestRowCreatedAtMs: candidate.latestRowCreatedAtMs,
          latestRowProvider: candidate.latestRowProvider,
          timestampsMs,
        };
      }
    }
    if (Object.keys(cleanBuckets).length > 0) {
      result[userId] = cleanBuckets;
    }
  }
  return result;
}

function loadLedger(): OverwriteLedger {
  const filePath = resolveLedgerFilePath();
  try {
    if (!existsSync(filePath)) {
      return fallbackMemoryLedger ? sanitizeLedger(fallbackMemoryLedger) : {};
    }
    const content = readFileSync(filePath, "utf8");
    const parsed: unknown = JSON.parse(content);
    return sanitizeLedger(parsed);
  } catch {
    return fallbackMemoryLedger ? sanitizeLedger(fallbackMemoryLedger) : {};
  }
}

function saveLedger(ledger: OverwriteLedger): void {
  const filePath = resolveLedgerFilePath();
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(tmpPath, JSON.stringify(ledger), { encoding: "utf8", mode: 0o600 });
    renameSync(tmpPath, filePath);
    fallbackMemoryLedger = null;
  } catch (error) {
    try {
      if (existsSync(tmpPath)) {
        unlinkSync(tmpPath);
      }
    } catch {
      // Ignore cleanup failure
    }
    fallbackMemoryLedger = ledger;
    logger.warn("Failed to persist rate-limit overwrite ledger to disk; using memory fallback", {
      error,
    });
  }
}

/**
 * Persists displaced in-window AI (GEMINI/GROQ) analysis timestamps durably across
 * process restarts and RULE_FALLBACK overwrites without altering the PostgreSQL schema.
 */
export function recordAnalysisRowUpdate(params: RecordAnalysisRowUpdateParams): void {
  const baseNow = params.now ?? params.newRowCreatedAt;
  const safeNow = Number.isNaN(baseNow.getTime()) ? new Date() : baseNow;
  const nowMs = safeNow.getTime();
  const newRowMs = Number.isNaN(params.newRowCreatedAt.getTime())
    ? nowMs
    : params.newRowCreatedAt.getTime();
  const windowStartMs = nowMs - RATE_LIMIT_WINDOW_MS;

  const ledger = loadLedger();
  const key = `${params.repositoryId}:${params.commitSha}`;
  const existing = ledger[params.userId]?.[key];

  const pruned = (existing?.timestampsMs ?? []).filter((ts) => ts >= windowStartMs);

  if (
    params.displacedAiCreatedAt instanceof Date &&
    !Number.isNaN(params.displacedAiCreatedAt.getTime())
  ) {
    const displacedMs = params.displacedAiCreatedAt.getTime();
    if (displacedMs >= windowStartMs) {
      pruned.push(displacedMs);
    }
  }

  if (pruned.length === 0) {
    if (existing && ledger[params.userId]) {
      delete ledger[params.userId]![key];
      if (Object.keys(ledger[params.userId]!).length === 0) {
        delete ledger[params.userId];
      }
      saveLedger(ledger);
    }
    return;
  }

  if (!ledger[params.userId]) {
    ledger[params.userId] = {};
  }

  ledger[params.userId]![key] = {
    repositoryId: params.repositoryId,
    commitSha: params.commitSha,
    latestRowCreatedAtMs: newRowMs,
    latestRowProvider: params.newRowProvider,
    timestampsMs: pruned,
  };

  saveLedger(ledger);
}

export function recordFreshAiAnalysisOverwrite(
  userId: string,
  repositoryId: string,
  commitSha: string,
  at: Date = new Date()
): void {
  recordAnalysisRowUpdate({
    userId,
    repositoryId,
    commitSha,
    newRowProvider: "GEMINI",
    newRowCreatedAt: at,
    displacedAiCreatedAt: at,
    now: at,
  });
}

async function getReconciledOverwriteTimestamps(
  userId: string,
  dbTimestampsMs: readonly number[],
  windowStartMs: number
): Promise<number[]> {
  const ledger = loadLedger();
  const userBuckets = ledger[userId];
  if (!userBuckets || Object.keys(userBuckets).length === 0) {
    return [];
  }

  const dbTimestampSet = new Set(dbTimestampsMs);
  const activeTimestamps: number[] = [];
  let mutated = false;

  for (const [key, bucket] of Object.entries(userBuckets)) {
    const pruned = bucket.timestampsMs.filter((ts) => ts >= windowStartMs);
    if (pruned.length === 0) {
      delete userBuckets[key];
      mutated = true;
      continue;
    }

    let anchorMatchesDb =
      (bucket.latestRowProvider === "GEMINI" || bucket.latestRowProvider === "GROQ") &&
      dbTimestampSet.has(bucket.latestRowCreatedAtMs);

    if (!anchorMatchesDb && typeof prisma.repoAnalysis?.findUnique === "function") {
      const currentRow = await prisma.repoAnalysis.findUnique({
        where: {
          repositoryId_commitSha: {
            repositoryId: bucket.repositoryId,
            commitSha: bucket.commitSha,
          },
        },
        select: {
          providerUsed: true,
          createdAt: true,
        },
      });
      anchorMatchesDb =
        currentRow !== null &&
        currentRow !== undefined &&
        currentRow.createdAt instanceof Date &&
        currentRow.createdAt.getTime() === bucket.latestRowCreatedAtMs &&
        currentRow.providerUsed === bucket.latestRowProvider;
    }

    if (!anchorMatchesDb) {
      delete userBuckets[key];
      mutated = true;
      continue;
    }

    if (pruned.length !== bucket.timestampsMs.length) {
      bucket.timestampsMs = pruned;
      mutated = true;
    }
    activeTimestamps.push(...pruned);
  }

  if (mutated) {
    if (Object.keys(userBuckets).length === 0) {
      delete ledger[userId];
    }
    saveLedger(ledger);
  }

  return activeTimestamps;
}

export function computeRetryAfterSeconds(
  resetAt: string | null,
  now: Date = new Date()
): number {
  const safeNowMs = Number.isNaN(now.getTime()) ? Date.now() : now.getTime();
  if (!resetAt) {
    return DEFAULT_RETRY_AFTER_SECONDS;
  }
  const resetMs = Date.parse(resetAt);
  if (Number.isNaN(resetMs)) {
    return DEFAULT_RETRY_AFTER_SECONDS;
  }
  return Math.max(1, Math.ceil((resetMs - safeNowMs) / 1000));
}

export class AnalysisRateLimitError extends Error {
  readonly statusCode = 429;
  readonly resetAt: string | null;
  readonly retryAfterSeconds: number;
  readonly quota: DailyAnalysisQuota;

  constructor(quota: DailyAnalysisQuota, now: Date = new Date()) {
    const retryAfterSeconds = computeRetryAfterSeconds(quota.resetAt, now);
    const resetSuffix = quota.resetAt ? ` Quota resets at ${quota.resetAt}.` : "";
    super(
      `Daily AI analysis limit reached (${quota.used}/${quota.limit} fresh AI analyses used in the last 24 hours).${resetSuffix}`
    );
    this.name = "AnalysisRateLimitError";
    this.resetAt = quota.resetAt;
    this.retryAfterSeconds = retryAfterSeconds;
    this.quota = quota;
  }
}

export async function checkDailyAnalysisQuota(
  userId: string,
  now: Date = new Date()
): Promise<DailyAnalysisQuota> {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const nowMs = safeNow.getTime();
  const windowStartMs = nowMs - RATE_LIMIT_WINDOW_MS;
  const windowStart = new Date(windowStartMs);

  const recentAiAnalyses = await prisma.repoAnalysis.findMany({
    where: {
      repository: {
        userId,
      },
      createdAt: {
        gte: windowStart,
      },
      providerUsed: {
        in: ["GEMINI", "GROQ"],
      },
    },
    select: {
      createdAt: true,
    },
    orderBy: {
      createdAt: "asc",
    },
  });

  const dbTimestampsMs = recentAiAnalyses.map((row) => row.createdAt.getTime());
  const extraOverwriteTimestampsMs = await getReconciledOverwriteTimestamps(
    userId,
    dbTimestampsMs,
    windowStartMs
  );

  const combinedTimestampsMs = [...dbTimestampsMs, ...extraOverwriteTimestampsMs].sort(
    (a, b) => a - b
  );

  const used = combinedTimestampsMs.length;
  const limit = DAILY_AI_ANALYSIS_LIMIT;
  const remaining = Math.max(0, limit - used);
  const allowed = used < limit;

  let resetAt: string | null = null;
  if (used > 0) {
    const relevantIndex = used >= limit ? used - limit : 0;
    const referenceMs = combinedTimestampsMs[relevantIndex] ?? combinedTimestampsMs[0];
    if (referenceMs !== undefined) {
      resetAt = new Date(referenceMs + RATE_LIMIT_WINDOW_MS).toISOString();
    }
  }

  return {
    allowed,
    used,
    limit,
    remaining,
    resetAt,
  };
}
