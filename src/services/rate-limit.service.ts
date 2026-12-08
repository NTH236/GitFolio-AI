import { prisma } from "@/lib/prisma";

export const DAILY_AI_ANALYSIS_LIMIT = 10;
export const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RETRY_AFTER_SECONDS = 3600;

export interface DailyAnalysisQuota {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string | null;
}

interface OverwriteBucket {
  latestRowCreatedAtMs: number;
  timestampsMs: number[];
}

// Tracks additional fresh AI invocations that overwrote an existing in-window
// (repositoryId, commitSha) row via forceRefresh so repeated re-analyses of the
// same commit cannot bypass the 10/24h cap without modifying the DB schema.
const overwriteLedgerByUser = new Map<string, Map<string, OverwriteBucket>>();

export function recordFreshAiAnalysisOverwrite(
  userId: string,
  repositoryId: string,
  commitSha: string,
  at: Date = new Date()
): void {
  const safeAt = Number.isNaN(at.getTime()) ? new Date() : at;
  const atMs = safeAt.getTime();
  const windowStartMs = atMs - RATE_LIMIT_WINDOW_MS;

  let userBuckets = overwriteLedgerByUser.get(userId);
  if (!userBuckets) {
    userBuckets = new Map<string, OverwriteBucket>();
    overwriteLedgerByUser.set(userId, userBuckets);
  }

  const key = `${repositoryId}:${commitSha}`;
  const existing = userBuckets.get(key);
  const pruned = (existing?.timestampsMs ?? []).filter((ts) => ts >= windowStartMs && ts <= atMs);
  pruned.push(atMs);

  userBuckets.set(key, {
    latestRowCreatedAtMs: atMs,
    timestampsMs: pruned,
  });
}

function getReconciledOverwriteTimestamps(
  userId: string,
  dbTimestampsMs: readonly number[],
  windowStartMs: number,
  nowMs: number
): number[] {
  const userBuckets = overwriteLedgerByUser.get(userId);
  if (!userBuckets || userBuckets.size === 0) {
    return [];
  }

  if (dbTimestampsMs.length === 0) {
    overwriteLedgerByUser.delete(userId);
    return [];
  }

  const dbTimestampSet = new Set(dbTimestampsMs);
  const activeTimestamps: number[] = [];

  for (const [key, bucket] of userBuckets.entries()) {
    const pruned = bucket.timestampsMs.filter((ts) => ts >= windowStartMs && ts <= nowMs);
    if (pruned.length === 0 || !dbTimestampSet.has(bucket.latestRowCreatedAtMs)) {
      userBuckets.delete(key);
      continue;
    }
    bucket.timestampsMs = pruned;
    activeTimestamps.push(...pruned);
  }

  if (userBuckets.size === 0) {
    overwriteLedgerByUser.delete(userId);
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
  const extraOverwriteTimestampsMs = getReconciledOverwriteTimestamps(
    userId,
    dbTimestampsMs,
    windowStartMs,
    nowMs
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
