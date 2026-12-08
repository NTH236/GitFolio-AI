import { afterEach, describe, expect, it, vi } from "vitest";

const findManyMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repoAnalysis: {
      findMany: (...args: unknown[]) => findManyMock(...args),
    },
  },
}));

import {
  AnalysisRateLimitError,
  DAILY_AI_ANALYSIS_LIMIT,
  RATE_LIMIT_WINDOW_MS,
  checkDailyAnalysisQuota,
  computeRetryAfterSeconds,
  recordFreshAiAnalysisOverwrite,
} from "@/services/rate-limit.service";

const FIXED_NOW = new Date("2026-12-08T12:00:00.000Z");

describe("rate-limit.service: checkDailyAnalysisQuota", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("allows analysis and returns full quota (10/10) when no AI analyses exist in rolling 24h window", async () => {
    findManyMock.mockResolvedValueOnce([]);

    const quota = await checkDailyAnalysisQuota("user_1", FIXED_NOW);

    expect(findManyMock).toHaveBeenCalledWith({
      where: {
        repository: { userId: "user_1" },
        createdAt: { gte: new Date(FIXED_NOW.getTime() - RATE_LIMIT_WINDOW_MS) },
        providerUsed: { in: ["GEMINI", "GROQ"] },
      },
      select: { createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    expect(quota).toEqual({
      allowed: true,
      used: 0,
      limit: DAILY_AI_ANALYSIS_LIMIT,
      remaining: 10,
      resetAt: null,
    });
  });

  it("counts only GEMINI and GROQ rows (excluding RULE_FALLBACK) and computes remaining + resetAt accurately", async () => {
    const oldest = new Date("2026-12-08T01:00:00.000Z");
    const newer = new Date("2026-12-08T09:00:00.000Z");
    findManyMock.mockResolvedValueOnce([{ createdAt: oldest }, { createdAt: newer }]);

    const quota = await checkDailyAnalysisQuota("user_1", FIXED_NOW);

    expect(quota).toEqual({
      allowed: true,
      used: 2,
      limit: 10,
      remaining: 8,
      resetAt: new Date(oldest.getTime() + RATE_LIMIT_WINDOW_MS).toISOString(),
    });
  });

  it("blocks when 10 or more fresh AI analyses occurred in the last 24h and calculates Retry-After from oldest blocking entry", async () => {
    const records = Array.from({ length: 10 }, (_, idx) => ({
      createdAt: new Date(FIXED_NOW.getTime() - (20 - idx) * 3_600_000),
    }));
    findManyMock.mockResolvedValueOnce(records);

    const quota = await checkDailyAnalysisQuota("user_1", FIXED_NOW);

    expect(quota.allowed).toBe(false);
    expect(quota.used).toBe(10);
    expect(quota.remaining).toBe(0);
    const expectedReset = new Date(records[0]!.createdAt.getTime() + RATE_LIMIT_WINDOW_MS);
    expect(quota.resetAt).toBe(expectedReset.toISOString());

    const err = new AnalysisRateLimitError(quota, FIXED_NOW);
    expect(err.statusCode).toBe(429);
    expect(err.resetAt).toBe(expectedReset.toISOString());
    expect(err.retryAfterSeconds).toBe(4 * 3600);
    expect(err.quota).toEqual(quota);
    expect(err.message).toContain("10/10");
  });

  it("tracks repeated in-window forceRefresh overwrites toward the 10/24h quota and reconciles cleanly", async () => {
    for (let i = 0; i < 9; i += 1) {
      recordFreshAiAnalysisOverwrite("user_overwrite", "repo_1", "sha_1", FIXED_NOW);
    }
    // 1 DB row at FIXED_NOW + 9 in-window overwrites = 10/10 used (blocked)
    findManyMock.mockResolvedValueOnce([{ createdAt: FIXED_NOW }]);
    const blocked = await checkDailyAnalysisQuota("user_overwrite", FIXED_NOW);
    expect(blocked.allowed).toBe(false);
    expect(blocked.used).toBe(10);
    expect(blocked.remaining).toBe(0);

    // When DB has 0 rows in window, stale overwrites are automatically pruned
    findManyMock.mockResolvedValueOnce([]);
    const reset = await checkDailyAnalysisQuota("user_overwrite", FIXED_NOW);
    expect(reset.allowed).toBe(true);
    expect(reset.used).toBe(0);
    expect(reset.remaining).toBe(10);
  });

  it("handles invalid Date or null resetAt gracefully in computeRetryAfterSeconds", () => {
    expect(computeRetryAfterSeconds(null, FIXED_NOW)).toBe(3600);
    expect(computeRetryAfterSeconds("not-a-date", FIXED_NOW)).toBe(3600);
    expect(computeRetryAfterSeconds("2026-12-08T12:05:00.000Z", FIXED_NOW)).toBe(300);
    // Past timestamp clamps cleanly to 1s
    expect(computeRetryAfterSeconds("2026-12-08T11:00:00.000Z", FIXED_NOW)).toBe(1);
  });
});

