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
  const windowStart = new Date(nowMs - RATE_LIMIT_WINDOW_MS);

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

  const used = recentAiAnalyses.length;
  const limit = DAILY_AI_ANALYSIS_LIMIT;
  const remaining = Math.max(0, limit - used);
  const allowed = used < limit;

  let resetAt: string | null = null;
  if (used > 0) {
    const relevantIndex = used >= limit ? used - limit : 0;
    const referenceRecord = recentAiAnalyses[relevantIndex] ?? recentAiAnalyses[0];
    if (referenceRecord) {
      resetAt = new Date(referenceRecord.createdAt.getTime() + RATE_LIMIT_WINDOW_MS).toISOString();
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

