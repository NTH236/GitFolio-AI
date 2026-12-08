import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findManyMock = vi.fn();
const findUniqueMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repoAnalysis: {
      findMany: (...args: unknown[]) => findManyMock(...args),
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
    },
  },
}));

import {
  AnalysisRateLimitError,
  DAILY_AI_ANALYSIS_LIMIT,
  RATE_LIMIT_WINDOW_MS,
  checkDailyAnalysisQuota,
  computeRetryAfterSeconds,
  recordAnalysisRowUpdate,
  recordFreshAiAnalysisOverwrite,
} from "@/services/rate-limit.service";

const FIXED_NOW = new Date("2026-12-08T12:00:00.000Z");

describe("rate-limit.service: checkDailyAnalysisQuota", () => {
  const originalStorePath = process.env.GITFOLIO_RATE_LIMIT_STORE_PATH;
  let tempLedgerPath: string;

  beforeEach(() => {
    tempLedgerPath = path.join(
      os.tmpdir(),
      `gitfolio-rate-limit-unit-${process.pid}-${Math.random().toString(16).slice(2)}.json`
    );
    process.env.GITFOLIO_RATE_LIMIT_STORE_PATH = tempLedgerPath;
    findUniqueMock.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.clearAllMocks();
    if (existsSync(tempLedgerPath)) {
      unlinkSync(tempLedgerPath);
    }
    if (originalStorePath === undefined) {
      delete process.env.GITFOLIO_RATE_LIMIT_STORE_PATH;
    } else {
      process.env.GITFOLIO_RATE_LIMIT_STORE_PATH = originalStorePath;
    }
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

  it("tracks repeated in-window forceRefresh overwrites durably across restarts and RULE_FALLBACK overwrites", async () => {
    for (let i = 0; i < 4; i += 1) {
      recordFreshAiAnalysisOverwrite("user_overwrite", "repo_1", "sha_1", FIXED_NOW);
    }
    // 5th AI row is displaced by a RULE_FALLBACK overwrite 60s later
    const ruleAt = new Date(FIXED_NOW.getTime() + 60_000);
    recordAnalysisRowUpdate({
      userId: "user_overwrite",
      repositoryId: "repo_1",
      commitSha: "sha_1",
      newRowProvider: "RULE_FALLBACK",
      newRowCreatedAt: ruleAt,
      displacedAiCreatedAt: FIXED_NOW,
      now: ruleAt,
    });

    // Simulate process restart via module reset while DB holds the RULE_FALLBACK row
    vi.resetModules();
    const restarted = await import("@/services/rate-limit.service");

    findManyMock.mockResolvedValueOnce([]);
    findUniqueMock.mockResolvedValueOnce({
      providerUsed: "RULE_FALLBACK",
      createdAt: ruleAt,
    });

    const afterRuleQuota = await restarted.checkDailyAnalysisQuota(
      "user_overwrite",
      new Date(FIXED_NOW.getTime() + 120_000)
    );
    expect(afterRuleQuota).toMatchObject({
      allowed: true,
      used: 5,
      remaining: 5,
    });

    // When the DB row is removed/reset, stale ledger buckets are automatically evicted
    findManyMock.mockResolvedValueOnce([]);
    findUniqueMock.mockResolvedValueOnce(null);
    const resetQuota = await restarted.checkDailyAnalysisQuota("user_overwrite", FIXED_NOW);
    expect(resetQuota).toMatchObject({
      allowed: true,
      used: 0,
      remaining: 10,
    });
  });

  it("recovers cleanly if the persisted ledger file is corrupted JSON", async () => {
    writeFileSync(tempLedgerPath, "{not-valid-json", "utf8");
    findManyMock.mockResolvedValueOnce([]);

    const quota = await checkDailyAnalysisQuota("user_corrupt", FIXED_NOW);
    expect(quota).toEqual({
      allowed: true,
      used: 0,
      limit: 10,
      remaining: 10,
      resetAt: null,
    });
  });

  it("handles invalid Date or null resetAt gracefully in computeRetryAfterSeconds", () => {
    expect(computeRetryAfterSeconds(null, FIXED_NOW)).toBe(3600);
    expect(computeRetryAfterSeconds("not-a-date", FIXED_NOW)).toBe(3600);
    expect(computeRetryAfterSeconds("2026-12-08T12:05:00.000Z", FIXED_NOW)).toBe(300);
    // Past timestamp clamps cleanly to 1s
    expect(computeRetryAfterSeconds("2026-12-08T11:00:00.000Z", FIXED_NOW)).toBe(1);
  });
});
