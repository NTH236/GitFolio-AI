import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Independent QA suite for TASK-04 (FR-04 3-tier resilience, FR-08 telemetry,
 * daily rate limiting, POST /api/agent/analyze, live dashboard wiring).
 * Derived from SRS.md FR-04/FR-08, DIAGRAM.md Diagrams 4-5, TASK_BACKLOG TASK-04
 * and agent/AGENTS.md API contracts. Uses a stateful in-memory Prisma fake so
 * cache/quota behaviour is exercised end-to-end through the real services.
 */

const repoFindFirstMock = vi.fn();
const analysisFindUniqueMock = vi.fn();
const analysisUpsertMock = vi.fn();
const analysisFindManyMock = vi.fn();
const draftFindUniqueMock = vi.fn();
const draftCreateMock = vi.fn();

const routeMockFlag = vi.hoisted(() => ({ useRouteMock: false }));
const routeAnalyzeMock = vi.fn();
const requireAuthSessionMock = vi.fn();
const getTokenMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repository: {
      findFirst: (...args: unknown[]) => repoFindFirstMock(...args),
    },
    repoAnalysis: {
      findUnique: (...args: unknown[]) => analysisFindUniqueMock(...args),
      upsert: (...args: unknown[]) => analysisUpsertMock(...args),
      findMany: (...args: unknown[]) => analysisFindManyMock(...args),
    },
    readmeDraft: {
      findUnique: (...args: unknown[]) => draftFindUniqueMock(...args),
      create: (...args: unknown[]) => draftCreateMock(...args),
    },
  },
}));

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("next-auth/jwt", () => ({
  getToken: (...args: unknown[]) => getTokenMock(...args),
}));

vi.mock("@/agent/fallback", async () => {
  const actual = await vi.importActual<typeof import("@/agent/fallback")>("@/agent/fallback");
  return {
    ...actual,
    analyzeRepositoryWithResilience: async (
      ...args: Parameters<typeof actual.analyzeRepositoryWithResilience>
    ) => {
      if (routeMockFlag.useRouteMock) {
        return routeAnalyzeMock(...args);
      }
      return actual.analyzeRepositoryWithResilience(...args);
    },
  };
});

import {
  AgentProviderError,
  AgentSchemaValidationError,
  analyzeRepositoryWithAgent,
  type AgentAnalysisOutput,
} from "@/agent/analyzer";
import * as analyzeRouteModule from "@/app/api/agent/analyze/route";
import { POST } from "@/app/api/agent/analyze/route";
import {
  EmptyRepositoryError,
  RepositoryNotFoundError,
  analyzeRepositoryWithResilience,
  parseDeterministicRepositoryAnalysis,
  type DeterministicFallbackParams,
} from "@/agent/fallback";
import { analysisResultSchema, type AnalysisResult } from "@/agent/schemas";
import type { RepoInspectorOctokit } from "@/agent/tools";
import { formatLogEntry, logger } from "@/lib/logger";
import {
  AnalysisRateLimitError,
  checkDailyAnalysisQuota,
  computeRetryAfterSeconds,
  type DailyAnalysisQuota,
} from "@/services/rate-limit.service";

const FIXED_NOW = new Date("2026-12-08T14:00:00.000Z");
const HOUR_MS = 3_600_000;

// ---------------------------------------------------------------------------
// Stateful in-memory Prisma fake
// ---------------------------------------------------------------------------

interface StoredAnalysis {
  id: string;
  repositoryId: string;
  commitSha: string;
  providerUsed: string;
  resultJson: unknown;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  status: string;
  createdAt: Date;
  ownerUserId: string;
}

interface StoredDraft {
  id: string;
  userId: string;
  repositoryId: string;
  sourceAnalysisId: string | null;
  markdownContent: string;
}

let storedAnalyses: StoredAnalysis[] = [];
let storedDrafts: StoredDraft[] = [];
let repoRow: Record<string, unknown>;
let draftCreateError: unknown = null;
let analysisSeq = 0;
let draftSeq = 0;

function makeRepoRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "repo_qa1",
    userId: "user_qa1",
    githubRepoId: 4242,
    name: "library-lending-api",
    fullName: "qa-user/library-lending-api",
    description: "REST API for university library lending and reservations.",
    htmlUrl: "https://github.com/qa-user/library-lending-api",
    defaultBranch: "main",
    lastCommitSha: "c0ffee1234567890abcdef1234567890abcdef12",
    primaryLanguage: "TypeScript",
    languagesJson: { TypeScript: 28_000, CSS: 1_500 },
    stars: 7,
    isFork: false,
    relevanceScore: 71,
    pushedAt: new Date("2026-12-07T09:00:00.000Z"),
    syncedAt: FIXED_NOW,
    ...overrides,
  };
}

function makeValidAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "Library Lending API",
    oneLineSummary: "Typed REST API powering university library lending workflows.",
    problemSolved: "Students could not reserve books without visiting the front desk.",
    architectureSummary: "Next.js API routes backed by Prisma and PostgreSQL.",
    techStack: ["TypeScript", "Next.js", "Prisma", "PostgreSQL"],
    cvHighlights: [
      "Built typed lending and reservation endpoints for library staff.",
      "Modeled loans, copies and reservations with relational integrity.",
      "Added structured telemetry for API latency and failures.",
    ],
    readmeDraft: {
      badges: ["TypeScript", "Next.js", "Prisma"],
      features: ["Book reservations", "Loan tracking"],
      prerequisites: ["Node.js 24 LTS"],
      installationSteps: ["pnpm install", "pnpm dev"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "README.md"],
    confidenceScore: 0.88,
    ...overrides,
  };
}

function makeAgentOutput(
  overrides: Partial<AgentAnalysisOutput> = {}
): AgentAnalysisOutput {
  return {
    result: makeValidAnalysis(),
    providerUsed: "GEMINI",
    telemetry: {
      promptTokens: 1100,
      completionTokens: 320,
      totalTokens: 1420,
      latencyMs: 240,
      toolCallsCount: 3,
      schemaValid: true,
      ungroundedFilteredCount: 0,
    },
    ...overrides,
  };
}

function seedAnalysis(overrides: Partial<StoredAnalysis> = {}): StoredAnalysis {
  analysisSeq += 1;
  const row: StoredAnalysis = {
    id: `an_seed_${analysisSeq}`,
    repositoryId: repoRow.id as string,
    commitSha: repoRow.lastCommitSha as string,
    providerUsed: "GEMINI",
    resultJson: makeValidAnalysis(),
    promptTokens: 1000,
    completionTokens: 300,
    latencyMs: 800,
    status: "COMPLETED",
    createdAt: new Date(FIXED_NOW.getTime() - 2 * HOUR_MS),
    ownerUserId: repoRow.userId as string,
    ...overrides,
  };
  storedAnalyses.push(row);
  return row;
}

function resetPrismaState() {
  storedAnalyses = [];
  storedDrafts = [];
  repoRow = makeRepoRow();
  draftCreateError = null;

  repoFindFirstMock.mockImplementation(
    async (args: unknown) => {
      const where = (args as { where: { id: string; userId: string } }).where;
      if (where.id === repoRow.id && where.userId === repoRow.userId) {
        return repoRow;
      }
      return null;
    }
  );

  analysisFindUniqueMock.mockImplementation(async (args: unknown) => {
    const key = (
      args as {
        where: { repositoryId_commitSha: { repositoryId: string; commitSha: string } };
      }
    ).where.repositoryId_commitSha;
    const found = storedAnalyses.find(
      (row) => row.repositoryId === key.repositoryId && row.commitSha === key.commitSha
    );
    return found ? { ...found } : null;
  });

  analysisUpsertMock.mockImplementation(async (args: unknown) => {
    const params = args as {
      where: { repositoryId_commitSha: { repositoryId: string; commitSha: string } };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    const key = params.where.repositoryId_commitSha;
    const existing = storedAnalyses.find(
      (row) => row.repositoryId === key.repositoryId && row.commitSha === key.commitSha
    );
    if (existing) {
      Object.assign(existing, params.update);
      return { ...existing };
    }
    analysisSeq += 1;
    const created: StoredAnalysis = {
      id: `an_live_${analysisSeq}`,
      repositoryId: key.repositoryId,
      commitSha: key.commitSha,
      providerUsed: params.create.providerUsed as string,
      resultJson: params.create.resultJson,
      promptTokens: params.create.promptTokens as number,
      completionTokens: params.create.completionTokens as number,
      latencyMs: params.create.latencyMs as number,
      status: params.create.status as string,
      createdAt: params.create.createdAt as Date,
      ownerUserId: repoRow.userId as string,
    };
    storedAnalyses.push(created);
    return { ...created };
  });

  analysisFindManyMock.mockImplementation(async (args: unknown) => {
    const where = (
      args as {
        where: {
          repository: { userId: string };
          createdAt: { gte: Date };
          providerUsed: { in: string[] };
        };
      }
    ).where;
    return storedAnalyses
      .filter(
        (row) =>
          row.ownerUserId === where.repository.userId &&
          row.createdAt.getTime() >= where.createdAt.gte.getTime() &&
          where.providerUsed.in.includes(row.providerUsed)
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((row) => ({ createdAt: row.createdAt }));
  });

  draftFindUniqueMock.mockImplementation(async (args: unknown) => {
    const key = (
      args as { where: { userId_repositoryId: { userId: string; repositoryId: string } } }
    ).where.userId_repositoryId;
    const found = storedDrafts.find(
      (draft) => draft.userId === key.userId && draft.repositoryId === key.repositoryId
    );
    return found ? { id: found.id } : null;
  });

  draftCreateMock.mockImplementation(async (args: unknown) => {
    if (draftCreateError) {
      throw draftCreateError;
    }
    const data = (args as { data: Omit<StoredDraft, "id"> }).data;
    const clash = storedDrafts.find(
      (draft) => draft.userId === data.userId && draft.repositoryId === data.repositoryId
    );
    if (clash) {
      throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    }
    draftSeq += 1;
    const created: StoredDraft = { id: `draft_live_${draftSeq}`, ...data };
    storedDrafts.push(created);
    return { ...created };
  });
}

function makeOctokitMock(files: Record<string, string>, failAll = false): RepoInspectorOctokit {
  return {
    git: {
      getTree: vi.fn().mockResolvedValue({ data: { tree: [], truncated: false } }),
    },
    repos: {
      getContent: vi.fn().mockImplementation(async ({ path: filePath }: { path: string }) => {
        if (failAll) {
          throw new Error("ECONNREFUSED github unreachable");
        }
        const content = files[filePath];
        if (content === undefined) {
          throw { status: 404, message: "Not Found" };
        }
        return {
          data: {
            type: "file",
            encoding: "base64",
            content: Buffer.from(content, "utf8").toString("base64"),
          },
        };
      }),
      listLanguages: vi.fn().mockResolvedValue({ data: {} }),
      listCommits: vi.fn().mockResolvedValue({ data: [] }),
    },
  } as unknown as RepoInspectorOctokit;
}

function geminiProviderError(statusCode = 429): AgentProviderError {
  return new AgentProviderError({
    provider: "GEMINI",
    statusCode,
    isRateLimit: statusCode === 429,
    isTimeout: false,
    message: `Gemini provider HTTP ${statusCode}`,
  });
}

// ---------------------------------------------------------------------------
// A. 3-tier resilience engine (stateful fake, real rate-limit service)
// ---------------------------------------------------------------------------

describe("TASK-04 QA A: analyzeRepositoryWithResilience tiers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPrismaState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("TC-04-01 Gemini primary success persists analysis, seeds README draft and logs FR-08 telemetry", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(outcome.providerUsed).toBe("GEMINI");
    expect(outcome.cached).toBe(false);
    expect(outcome.fallbackTriggered).toBe(false);
    expect(outcome.quota).toMatchObject({ used: 1, remaining: 9, allowed: true });
    expect(storedAnalyses).toHaveLength(1);
    expect(storedAnalyses[0]).toMatchObject({
      providerUsed: "GEMINI",
      promptTokens: 1100,
      completionTokens: 320,
      status: "COMPLETED",
    });
    expect(analysisResultSchema.safeParse(storedAnalyses[0]?.resultJson).success).toBe(true);
    expect(storedDrafts).toHaveLength(1);
    expect(storedDrafts[0]?.markdownContent).toContain("# Library Lending API");
    expect(storedDrafts[0]?.markdownContent).toContain("## Key Features");
    expect(storedDrafts[0]?.markdownContent).toContain("## Tech Stack");
    expect(storedDrafts[0]?.markdownContent).toContain("## Installation");
    expect(storedDrafts[0]?.markdownContent).toContain("## Usage");
    expect(infoSpy).toHaveBeenCalledWith(
      "Resilient repository analysis completed",
      expect.objectContaining({
        repositoryId: "repo_qa1",
        providerUsed: "GEMINI",
        cached: false,
        fallbackTriggered: false,
        promptTokens: 1100,
        completionTokens: 320,
        schemaValid: true,
      })
    );
  });

  it("TC-04-02 Tier-1 SHA cache hit returns immediately with 0 LLM calls, no upsert and latency <= 200ms", async () => {
    seedAnalysis();
    const agentRunner = vi.fn();
    const started = performance.now();

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(outcome.cached).toBe(true);
    expect(outcome.fallbackTriggered).toBe(false);
    expect(outcome.providerUsed).toBe("GEMINI");
    expect(outcome.analysis.projectTitle).toBe("Library Lending API");
    expect(agentRunner).not.toHaveBeenCalled();
    expect(analysisUpsertMock).not.toHaveBeenCalled();
    expect(outcome.latencyMs).toBeLessThanOrEqual(200);
    expect(performance.now() - started).toBeLessThan(200);
    // Cache hits do not consume fresh quota: the one seeded row is all that counts.
    expect(outcome.quota.used).toBe(1);
  });

  it("TC-04-03 Tier-1 cache hit still served when daily quota is exhausted (10 rows)", async () => {
    seedAnalysis({ createdAt: new Date(FIXED_NOW.getTime() - 1 * HOUR_MS) });
    for (let idx = 0; idx < 9; idx += 1) {
      seedAnalysis({
        repositoryId: `repo_other_${idx}`,
        commitSha: `sha_other_${idx}`,
        createdAt: new Date(FIXED_NOW.getTime() - (idx + 2) * HOUR_MS),
      });
    }
    const agentRunner = vi.fn();

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(outcome.cached).toBe(true);
    expect(outcome.quota).toMatchObject({ used: 10, remaining: 0, allowed: false });
    expect(agentRunner).not.toHaveBeenCalled();
  });

  it("TC-04-04 forceRefresh bypasses Tier-1 cache and re-runs the LLM", async () => {
    seedAnalysis();
    const fresh = makeAgentOutput({
      result: makeValidAnalysis({ projectTitle: "Library Lending API v2" }),
    });
    const agentRunner = vi.fn().mockResolvedValue(fresh);

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      forceRefresh: true,
      agentRunner,
      now: FIXED_NOW,
    });

    expect(agentRunner).toHaveBeenCalledTimes(1);
    expect(outcome.cached).toBe(false);
    expect(outcome.analysis.projectTitle).toBe("Library Lending API v2");
    expect(storedAnalyses).toHaveLength(1);
    expect(storedAnalyses[0]?.resultJson).toMatchObject({
      projectTitle: "Library Lending API v2",
    });
  });

  it("TC-04-05 invalid cached resultJson (schema-invalid) is treated as a cache miss", async () => {
    seedAnalysis({
      resultJson: makeValidAnalysis({ cvHighlights: ["only one highlight"] }),
    });
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(agentRunner).toHaveBeenCalledTimes(1);
    expect(outcome.cached).toBe(false);
    expect(analysisResultSchema.safeParse(outcome.analysis).success).toBe(true);
  });

  it("TC-04-06 FAILED cached record is treated as a cache miss", async () => {
    seedAnalysis({ status: "FAILED" });
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(agentRunner).toHaveBeenCalledTimes(1);
    expect(outcome.cached).toBe(false);
  });

  it("TC-04-07 Gemini 429 fails over to Tier-2 Groq with 20s timeouts and per-provider API keys", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const groqOutput = makeAgentOutput({ providerUsed: "GROQ" });
    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiProviderError(429))
      .mockResolvedValueOnce(groqOutput);

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      geminiApiKey: "gemini-key-for-qa",
      groqApiKey: "groq-key-for-qa",
      githubAccessToken: "github-token-for-qa",
      now: FIXED_NOW,
    });

    expect(agentRunner).toHaveBeenCalledTimes(2);
    expect(agentRunner.mock.calls[0]?.[0]).toMatchObject({
      provider: "GEMINI",
      apiKey: "gemini-key-for-qa",
      githubAccessToken: "github-token-for-qa",
      timeoutMs: 20_000,
    });
    expect(agentRunner.mock.calls[1]?.[0]).toMatchObject({
      provider: "GROQ",
      apiKey: "groq-key-for-qa",
      githubAccessToken: "github-token-for-qa",
      timeoutMs: 20_000,
    });
    expect(outcome.providerUsed).toBe("GROQ");
    expect(outcome.fallbackTriggered).toBe(true);
    expect(storedAnalyses[0]?.providerUsed).toBe("GROQ");
  });

  it("TC-04-08 Gemini schema-validation failure also fails over to Tier-2 Groq", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(
        new AgentSchemaValidationError({ attempts: 2, issues: ["techStack: too small"] })
      )
      .mockResolvedValueOnce(makeAgentOutput({ providerUsed: "GROQ" }));

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(outcome.providerUsed).toBe("GROQ");
    expect(outcome.fallbackTriggered).toBe(true);
  });

  it("TC-04-09 both providers down yields Tier-3 RULE_FALLBACK valid schema in < 3s and seeds draft", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiProviderError(503))
      .mockRejectedValueOnce(
        new AgentProviderError({
          provider: "GROQ",
          statusCode: 408,
          isRateLimit: false,
          isTimeout: true,
          message: "Groq request timed out",
        })
      );
    const octokit = makeOctokitMock({
      "package.json": JSON.stringify({
        dependencies: { next: "^15.5.0", react: "^19.0.0", "@prisma/client": "^6.19.3" },
      }),
      "README.md": "# Library Lending API\nA lending API for students.",
    });

    const started = performance.now();
    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      octokit,
      now: FIXED_NOW,
    });
    const elapsed = performance.now() - started;

    expect(elapsed).toBeLessThan(3000);
    expect(outcome.providerUsed).toBe("RULE_FALLBACK");
    expect(outcome.fallbackTriggered).toBe(true);
    expect(outcome.cached).toBe(false);
    expect(outcome.analysis.confidenceScore).toBe(0.5);
    expect(analysisResultSchema.safeParse(outcome.analysis).success).toBe(true);
    expect(outcome.analysis.techStack).toEqual(
      expect.arrayContaining(["TypeScript", "Next.js", "React", "Prisma"])
    );
    expect(storedAnalyses[0]).toMatchObject({
      providerUsed: "RULE_FALLBACK",
      promptTokens: 0,
      completionTokens: 0,
      status: "COMPLETED",
    });
    expect(storedDrafts).toHaveLength(1);
  });

  it("TC-04-10 Tier-3 preserves an existing user-edited README draft (never overwritten)", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    storedDrafts.push({
      id: "draft_user_edited",
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      sourceAnalysisId: null,
      markdownContent: "# My hand-written README - do not overwrite",
    });
    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiProviderError(503))
      .mockRejectedValueOnce(geminiProviderError(503));
    const octokit = makeOctokitMock({ "package.json": "{}" });

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      octokit,
      now: FIXED_NOW,
    });

    expect(outcome.providerUsed).toBe("RULE_FALLBACK");
    expect(draftCreateMock).not.toHaveBeenCalled();
    expect(storedDrafts).toHaveLength(1);
    expect(storedDrafts[0]?.markdownContent).toContain("do not overwrite");
  });

  it("TC-04-11 README draft seeding race (P2002) is swallowed and analysis still succeeds", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    draftCreateError = Object.assign(new Error("Unique constraint failed on userId_repositoryId"), {
      code: "P2002",
    });
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(outcome.providerUsed).toBe("GEMINI");
    expect(analysisResultSchema.safeParse(outcome.analysis).success).toBe(true);
  });

  it("TC-04-12 generic README draft seeding failure does not fail the analysis", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    draftCreateError = new Error("readme_drafts table temporarily locked");
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(outcome.providerUsed).toBe("GEMINI");
    expect(storedAnalyses).toHaveLength(1);
  });

  it("TC-04-13 cross-user repositoryId is an IDOR 404 before any quota or LLM work", async () => {
    const agentRunner = vi.fn();

    const error = await analyzeRepositoryWithResilience({
      userId: "user_attacker",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RepositoryNotFoundError);
    expect((error as RepositoryNotFoundError).statusCode).toBe(404);
    expect(agentRunner).not.toHaveBeenCalled();
    expect(analysisFindManyMock).not.toHaveBeenCalled();
    expect(analysisUpsertMock).not.toHaveBeenCalled();
  });

  it("TC-04-14 empty lastCommitSha (empty string and whitespace) is rejected with 400 before LLM", async () => {
    const agentRunner = vi.fn();

    repoRow = makeRepoRow({ lastCommitSha: "" });
    await expect(
      analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        agentRunner,
        now: FIXED_NOW,
      })
    ).rejects.toBeInstanceOf(EmptyRepositoryError);

    repoRow = makeRepoRow({ lastCommitSha: "   " });
    const error = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmptyRepositoryError);
    expect((error as EmptyRepositoryError).statusCode).toBe(400);
    expect(agentRunner).not.toHaveBeenCalled();
  });

  it("TC-04-15 quota exhausted (10 fresh rows) throws 429 before any LLM call with correct reset/retry", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    for (let idx = 0; idx < 10; idx += 1) {
      seedAnalysis({
        repositoryId: `repo_seed_${idx}`,
        commitSha: `sha_seed_${idx}`,
        createdAt: new Date(FIXED_NOW.getTime() - (10 - idx) * HOUR_MS),
      });
    }
    const agentRunner = vi.fn();

    const error = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AnalysisRateLimitError);
    const rateError = error as AnalysisRateLimitError;
    expect(rateError.statusCode).toBe(429);
    // Oldest seeded row is 10h ago -> resets 14h from FIXED_NOW.
    expect(rateError.resetAt).toBe(new Date(FIXED_NOW.getTime() + 14 * HOUR_MS).toISOString());
    expect(rateError.retryAfterSeconds).toBe(14 * 3600);
    expect(rateError.quota).toMatchObject({ used: 10, limit: 10, remaining: 0, allowed: false });
    expect(agentRunner).not.toHaveBeenCalled();
    expect(analysisUpsertMock).not.toHaveBeenCalled();
  });

  it("TC-04-16 ninth-to-tenth transition: 9 used rows still allow a fresh analysis that becomes #10", async () => {
    for (let idx = 0; idx < 9; idx += 1) {
      seedAnalysis({
        repositoryId: `repo_seed_${idx}`,
        commitSha: `sha_seed_${idx}`,
        createdAt: new Date(FIXED_NOW.getTime() - (idx + 1) * HOUR_MS),
      });
    }
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    expect(agentRunner).toHaveBeenCalledTimes(1);
    expect(outcome.quota).toMatchObject({ used: 10, remaining: 0, allowed: false });
  });

  it("TC-04-17 Tier-1 cache hit is still served when the quota checker itself fails", async () => {
    seedAnalysis();
    const agentRunner = vi.fn();
    const failingQuotaChecker = async (): Promise<DailyAnalysisQuota> => {
      throw new Error("quota store unavailable");
    };

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      quotaChecker: failingQuotaChecker,
      now: FIXED_NOW,
    });

    expect(outcome.cached).toBe(true);
    expect(agentRunner).not.toHaveBeenCalled();
  });

  it("TC-04-18 daily quota counts fresh analyses: 11th force-refresh of the same repo must be 429", async () => {
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());
    let successes = 0;
    let rateLimited = 0;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        await analyzeRepositoryWithResilience({
          userId: "user_qa1",
          repositoryId: "repo_qa1",
          forceRefresh: true,
          agentRunner,
          now: FIXED_NOW,
        });
        successes += 1;
      } catch (error) {
        if (error instanceof AnalysisRateLimitError) {
          rateLimited += 1;
        } else {
          throw error;
        }
      }
    }

    // SRS FR-04: at most 10 fresh AI analyses per user per 24h, however often repeated.
    expect(successes).toBeLessThanOrEqual(10);
    expect(agentRunner.mock.calls.length).toBeLessThanOrEqual(10);
    expect(rateLimited).toBeGreaterThanOrEqual(1);
  });

  it("TC-04-39 a later RULE_FALLBACK overwrite must not erase fresh AI analyses already performed in the window", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const geminiRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    // 5 fresh Gemini force-refresh analyses of the same repo+SHA.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner: geminiRunner,
        now: FIXED_NOW,
      });
    }
    expect(geminiRunner).toHaveBeenCalledTimes(5);
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
      used: 5,
      remaining: 5,
      allowed: true,
    });

    // Both providers go down: the same repo+SHA row is overwritten by Tier-3.
    const downRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiProviderError(503))
      .mockRejectedValueOnce(geminiProviderError(503));
    const ruleOutcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      forceRefresh: true,
      agentRunner: downRunner,
      octokit: makeOctokitMock({ "package.json": "{}" }),
      now: new Date(FIXED_NOW.getTime() + 60_000),
    });
    expect(ruleOutcome.providerUsed).toBe("RULE_FALLBACK");

    const afterRuleNow = new Date(FIXED_NOW.getTime() + 120_000);
    // The 5 fresh AI analyses above still happened inside the rolling 24h
    // window, so they must still count (FR-04 counts analyses performed).
    expect(await checkDailyAnalysisQuota("user_qa1", afterRuleNow)).toMatchObject({
      used: 5,
      remaining: 5,
      allowed: true,
    });

    // Only 5 more fresh AI analyses may succeed before the 11th is 429.
    let extraSuccesses = 0;
    let blocked = false;
    for (let attempt = 0; attempt < 7 && !blocked; attempt += 1) {
      try {
        await analyzeRepositoryWithResilience({
          userId: "user_qa1",
          repositoryId: "repo_qa1",
          forceRefresh: true,
          agentRunner: geminiRunner,
          now: afterRuleNow,
        });
        extraSuccesses += 1;
      } catch (error) {
        if (error instanceof AnalysisRateLimitError) {
          blocked = true;
        } else {
          throw error;
        }
      }
    }
    expect(extraSuccesses).toBe(5);
    expect(blocked).toBe(true);
  });

  it("TC-04-40 fresh-analysis quota survives a process restart (ledger must not be process-memory only)", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    // Exhaust the quota with 10 fresh analyses of the same repo+SHA in-process.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner,
        now: FIXED_NOW,
      });
    }
    expect(agentRunner).toHaveBeenCalledTimes(10);
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
      used: 10,
      allowed: false,
    });

    // Simulate a process restart / cold start: fresh module registry, same DB rows.
    vi.resetModules();
    const restartedQuotaService = await import("@/services/rate-limit.service");
    const quotaAfterRestart = await restartedQuotaService.checkDailyAnalysisQuota(
      "user_qa1",
      FIXED_NOW
    );

    // FR-04: those 10 fresh analyses happened within the window; a restart
    // must not hand the user a fresh 10/24h allowance.
    expect(quotaAfterRestart).toMatchObject({ used: 10, remaining: 0, allowed: false });
  });

  it("TC-04-43 RULE_FALLBACK overwrite followed by a process restart still preserves prior AI quota (combined TC-04-39+40)", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const geminiRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner: geminiRunner,
        now: FIXED_NOW,
      });
    }

    const downRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiProviderError(503))
      .mockRejectedValueOnce(geminiProviderError(503));
    const ruleOutcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      forceRefresh: true,
      agentRunner: downRunner,
      octokit: makeOctokitMock({ "package.json": "{}" }),
      now: new Date(FIXED_NOW.getTime() + 60_000),
    });
    expect(ruleOutcome.providerUsed).toBe("RULE_FALLBACK");

    vi.resetModules();
    const restartedQuotaService = await import("@/services/rate-limit.service");
    const quotaAfterRestart = await restartedQuotaService.checkDailyAnalysisQuota(
      "user_qa1",
      new Date(FIXED_NOW.getTime() + 120_000)
    );
    expect(quotaAfterRestart).toMatchObject({ used: 5, remaining: 5, allowed: true });
  });

  it("TC-04-44 pure RULE_FALLBACK analyses do not consume fresh AI quota (FR-04 quota neutrality)", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const downRunner = vi.fn().mockImplementation(async () => {
      throw geminiProviderError(503);
    });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const outcome = await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner: downRunner,
        octokit: makeOctokitMock({ "package.json": "{}" }),
        now: new Date(FIXED_NOW.getTime() + attempt * 60_000),
      });
      expect(outcome.providerUsed).toBe("RULE_FALLBACK");
    }

    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
      used: 0,
      remaining: 10,
      allowed: true,
    });

    const geminiRunner = vi.fn().mockResolvedValue(makeAgentOutput());
    const aiOutcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      forceRefresh: true,
      agentRunner: geminiRunner,
      now: new Date(FIXED_NOW.getTime() + 180_000),
    });
    expect(aiOutcome.providerUsed).toBe("GEMINI");
    expect(aiOutcome.quota).toMatchObject({ used: 1, remaining: 9, allowed: true });
  });

  it("TC-04-45 Gemini and Groq fresh analyses count together toward the shared 10/24h cap", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const geminiRunner = vi.fn().mockResolvedValue(makeAgentOutput());
    const groqFallbackRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiProviderError(429))
      .mockResolvedValueOnce(makeAgentOutput({ providerUsed: "GROQ" }));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner: geminiRunner,
        now: FIXED_NOW,
      });
    }
    // 5 more fresh analyses via Tier-2 Groq (Gemini 429 each time).
    for (let attempt = 0; attempt < 5; attempt += 1) {
      groqFallbackRunner
        .mockRejectedValueOnce(geminiProviderError(429))
        .mockResolvedValueOnce(makeAgentOutput({ providerUsed: "GROQ" }));
      const outcome = await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner: groqFallbackRunner,
        now: FIXED_NOW,
      });
      expect(outcome.providerUsed).toBe("GROQ");
    }
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
      used: 10,
      remaining: 0,
      allowed: false,
    });

    const eleventhRunner = vi.fn().mockResolvedValue(makeAgentOutput());
    await expect(
      analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner: eleventhRunner,
        now: FIXED_NOW,
      })
    ).rejects.toBeInstanceOf(AnalysisRateLimitError);
    expect(eleventhRunner).not.toHaveBeenCalled();
  });

  it("TC-04-46 ledger-backed quota expires with the rolling 24h window and fresh analyses are allowed again", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner,
        now: FIXED_NOW,
      });
    }
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
      used: 10,
      allowed: false,
    });

    const afterWindow = new Date(FIXED_NOW.getTime() + 24 * HOUR_MS + 1_000);
    expect(await checkDailyAnalysisQuota("user_qa1", afterWindow)).toMatchObject({
      used: 0,
      remaining: 10,
      allowed: true,
    });

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      forceRefresh: true,
      agentRunner,
      now: afterWindow,
    });
    expect(outcome.providerUsed).toBe("GEMINI");
    expect(outcome.quota).toMatchObject({ used: 1, remaining: 9, allowed: true });
  });

  it("TC-04-47 a corrupted persisted ledger file recovers without crashing and subsequent counts persist across a restart (mode 0600)", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const originalStorePath = process.env.GITFOLIO_RATE_LIMIT_STORE_PATH;
    const ledgerPath = path.join(
      os.tmpdir(),
      `gitfolio-qa-ledger-${process.pid}-${Date.now()}.json`
    );
    process.env.GITFOLIO_RATE_LIMIT_STORE_PATH = ledgerPath;
    try {
      writeFileSync(ledgerPath, "{not-valid-json", "utf8");

      // Corrupt ledger must degrade to the DB-only count instead of throwing.
      expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
        used: 0,
        remaining: 10,
        allowed: true,
      });

      const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await analyzeRepositoryWithResilience({
          userId: "user_qa1",
          repositoryId: "repo_qa1",
          forceRefresh: true,
          agentRunner,
          now: FIXED_NOW,
        });
      }
      expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
        used: 3,
        remaining: 7,
        allowed: true,
      });
      expect(statSync(ledgerPath).mode & 0o777).toBe(0o600);
      const persisted = JSON.parse(readFileSync(ledgerPath, "utf8")) as Record<string, unknown>;
      expect(persisted).toHaveProperty("user_qa1");

      vi.resetModules();
      const restartedQuotaService = await import("@/services/rate-limit.service");
      expect(
        await restartedQuotaService.checkDailyAnalysisQuota("user_qa1", FIXED_NOW)
      ).toMatchObject({ used: 3, remaining: 7, allowed: true });
    } finally {
      if (originalStorePath === undefined) {
        delete process.env.GITFOLIO_RATE_LIMIT_STORE_PATH;
      } else {
        process.env.GITFOLIO_RATE_LIMIT_STORE_PATH = originalStorePath;
      }
      if (existsSync(ledgerPath)) {
        unlinkSync(ledgerPath);
      }
    }
  });

  it("TC-04-48 stale ledger buckets are evicted when the underlying DB rows are gone (no phantom quota)", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const agentRunner = vi.fn().mockResolvedValue(makeAgentOutput());

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await analyzeRepositoryWithResilience({
        userId: "user_qa1",
        repositoryId: "repo_qa1",
        forceRefresh: true,
        agentRunner,
        now: FIXED_NOW,
      });
    }
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({ used: 3 });

    storedAnalyses.length = 0;
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({
      used: 0,
      remaining: 10,
      allowed: true,
    });
    // A second read stays clean (eviction was persisted, not just in-memory).
    expect(await checkDailyAnalysisQuota("user_qa1", FIXED_NOW)).toMatchObject({ used: 0 });
  });
});

// ---------------------------------------------------------------------------
// B. Rate-limit service unit contract
// ---------------------------------------------------------------------------

describe("TASK-04 QA B: rate-limit.service contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPrismaState();
  });

  it("TC-04-19 queries only GEMINI/GROQ rows in the rolling 24h window for the user; 0 rows = full quota", async () => {
    analysisFindManyMock.mockResolvedValueOnce([]);

    const quota = await checkDailyAnalysisQuota("user_qa1", FIXED_NOW);

    const query = analysisFindManyMock.mock.calls[0]?.[0] as {
      where: {
        repository: { userId: string };
        createdAt: { gte: Date };
        providerUsed: { in: string[] };
      };
    };
    expect(query.where.repository).toEqual({ userId: "user_qa1" });
    expect(query.where.providerUsed).toEqual({ in: ["GEMINI", "GROQ"] });
    expect(query.where.createdAt.gte.getTime()).toBe(FIXED_NOW.getTime() - 24 * HOUR_MS);
    expect(quota).toEqual({ allowed: true, used: 0, limit: 10, remaining: 10, resetAt: null });
  });

  it("TC-04-20 with 12 rows in window, resetAt is when the 3rd-oldest expires (earliest path back under 10)", async () => {
    const records = Array.from({ length: 12 }, (_, idx) => ({
      createdAt: new Date(FIXED_NOW.getTime() - (23 - idx) * HOUR_MS),
    }));
    analysisFindManyMock.mockResolvedValueOnce(records);

    const quota = await checkDailyAnalysisQuota("user_qa1", FIXED_NOW);

    expect(quota.allowed).toBe(false);
    expect(quota.used).toBe(12);
    expect(quota.remaining).toBe(0);
    expect(quota.resetAt).toBe(
      new Date(records[2]!.createdAt.getTime() + 24 * HOUR_MS).toISOString()
    );
  });

  it("TC-04-21 computeRetryAfterSeconds handles null/garbage/past/future and an invalid now Date", () => {
    expect(computeRetryAfterSeconds(null, FIXED_NOW)).toBe(3600);
    expect(computeRetryAfterSeconds("not-a-date", FIXED_NOW)).toBe(3600);
    expect(computeRetryAfterSeconds("2026-12-08T14:05:00.000Z", FIXED_NOW)).toBe(300);
    expect(computeRetryAfterSeconds("2026-12-08T13:00:00.000Z", FIXED_NOW)).toBe(1);
    const farFutureRetry = computeRetryAfterSeconds(
      "2999-01-01T00:00:00.000Z",
      new Date("invalid-date")
    );
    expect(farFutureRetry).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------------------
// C. Deterministic Tier-3 parser
// ---------------------------------------------------------------------------

describe("TASK-04 QA C: parseDeterministicRepositoryAnalysis", () => {
  const baseRepo = {
    name: "bare-experiment",
    fullName: "qa-user/bare-experiment",
    description: null,
    primaryLanguage: null,
    languagesJson: {},
    defaultBranch: "main",
    stars: 0,
    htmlUrl: "https://github.com/qa-user/bare-experiment",
  } satisfies DeterministicFallbackParams["repo"];

  it("TC-04-22 fully offline GitHub with minimal metadata still returns a schema-valid result", async () => {
    const result = await parseDeterministicRepositoryAnalysis({
      repo: baseRepo,
      owner: "qa-user",
      octokit: makeOctokitMock({}, true),
    });

    expect(analysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.techStack).toEqual(["Source Code"]);
    expect(result.evidenceFiles).toEqual(["github:repository-metadata"]);
    expect(result.cvHighlights).toHaveLength(3);
    expect(result.confidenceScore).toBe(0.5);
    expect(result.projectTitle).toBe("Bare Experiment");
  });

  it("TC-04-23 garbage languagesJson / blank primary language / punctuation-only name degrade to a valid result", async () => {
    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "---",
        fullName: "qa-user/---",
        description: "   ",
        primaryLanguage: "  ",
        languagesJson: { TypeScript: "lots", Python: -5, Go: Number.NaN, Rust: "many" },
        defaultBranch: "main",
        stars: 0,
        htmlUrl: "https://github.com/qa-user/---",
      },
      owner: "qa-user",
      octokit: makeOctokitMock({}, true),
    });

    expect(analysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.projectTitle).toBe("GitHub Repository");
    expect(result.projectTitle.length).toBeLessThanOrEqual(120);
    expect(result.oneLineSummary.length).toBeLessThanOrEqual(160);
    expect(result.techStack).toEqual(["Source Code"]);
  });

  it("TC-04-24 Python manifests ground the stack and README cleaning strips fences/HTML from highlights source", async () => {
    const octokit = makeOctokitMock({
      "requirements.txt": "flask==3.0.0\npsycopg2-binary>=2.9\n# a comment line\n-r other-requirements.txt\n",
      "README.md":
        "# Book Club API\n```python\nsecretCode()\n```\n<div>banner</div> Real Flask API for book clubs to track reading lists.",
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "book-club-api",
        fullName: "qa-user/book-club-api",
        description: null,
        primaryLanguage: "Python",
        languagesJson: { Python: 18_000 },
        defaultBranch: "main",
        stars: 3,
        htmlUrl: "https://github.com/qa-user/book-club-api",
      },
      owner: "qa-user",
      octokit,
    });

    expect(analysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.techStack).toEqual(expect.arrayContaining(["Python", "Flask", "PostgreSQL"]));
    expect(result.evidenceFiles).toEqual(
      expect.arrayContaining(["requirements.txt", "README.md"])
    );
    expect(result.problemSolved).toContain("Real Flask API for book clubs");
    expect(result.problemSolved).not.toContain("secretCode");
    expect(result.problemSolved).not.toContain("<div");
    expect(result.problemSolved).not.toContain("```");
  });

  it("TC-04-25 secondary manifests (Dockerfile) are consulted when every primary manifest is absent", async () => {
    const octokit = makeOctokitMock({
      Dockerfile: "FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\n",
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "batch-importer",
        fullName: "qa-user/batch-importer",
        description: "Containerised batch importer for library records.",
        primaryLanguage: null,
        languagesJson: {},
        defaultBranch: "main",
        stars: 1,
        htmlUrl: "https://github.com/qa-user/batch-importer",
      },
      owner: "qa-user",
      octokit,
    });

    expect(analysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.techStack).toEqual(expect.arrayContaining(["Docker", "Python"]));
    expect(result.evidenceFiles).toContain("Dockerfile");
    expect(result.readmeDraft.prerequisites).toContain("Docker");
    expect(result.readmeDraft.installationSteps[0]).toContain("git clone");
  });

  it("TC-04-26 a plain Maven/JUnit pom.xml must not fabricate a Spring Boot run command", async () => {
    const octokit = makeOctokitMock({
      "pom.xml":
        "<project><modelVersion>4.0.0</modelVersion><groupId>qa</groupId><artifactId>grade-tools</artifactId><version>1.0</version><dependencies><dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId><version>5.10.0</version></dependency></dependencies></project>",
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "grade-tools",
        fullName: "qa-user/grade-tools",
        description: "Command line grading helpers.",
        primaryLanguage: "Java",
        languagesJson: { Java: 9_000 },
        defaultBranch: "main",
        stars: 2,
        htmlUrl: "https://github.com/qa-user/grade-tools",
      },
      owner: "qa-user",
      octokit,
    });

    expect(result.techStack).toEqual(expect.arrayContaining(["Java", "Maven", "JUnit"]));
    expect(result.techStack).not.toContain("Spring Boot");
    expect(result.readmeDraft.usageExample).not.toContain("spring-boot");
    expect(result.readmeDraft.installationSteps.join("\n")).not.toContain("spring-boot");
  });

  it("TC-04-41 a grounded Spring Boot pom.xml still yields the spring-boot run command (fix must not overcorrect)", async () => {
    const octokit = makeOctokitMock({
      "pom.xml":
        "<project><modelVersion>4.0.0</modelVersion><groupId>qa</groupId><artifactId>shop-api</artifactId><version>1.0</version><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId><version>3.2.0</version></dependency></dependencies></project>",
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "shop-api",
        fullName: "qa-user/shop-api",
        description: "Shop REST API.",
        primaryLanguage: "Java",
        languagesJson: { Java: 9_000 },
        defaultBranch: "main",
        stars: 2,
        htmlUrl: "https://github.com/qa-user/shop-api",
      },
      owner: "qa-user",
      octokit,
    });

    expect(result.techStack).toContain("Spring Boot");
    expect(result.readmeDraft.usageExample).toBe("mvn spring-boot:run");
  });
});

// ---------------------------------------------------------------------------
// D. Secret sanitization in fallback telemetry logs
// ---------------------------------------------------------------------------

describe("TASK-04 QA D: fallback log sanitization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPrismaState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("TC-04-27 Gemini error secrets (provider tokens, quoted password) never reach fallback logs", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const gskToken = ["gsk_", "A".repeat(24)].join("");
    const ghToken = ["gh", "p_", "C".repeat(24)].join("");
    const quotaToken = ["AIza", "B".repeat(24)].join("");
    const passwordPhrase = "correct horse battery staple";
    const geminiError = new Error(
      [
        "Gemini exploded api_key=",
        gskToken,
        " github=",
        ghToken,
        " google=",
        quotaToken,
        " password='",
        passwordPhrase,
        "'",
      ].join("")
    );
    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(geminiError)
      .mockResolvedValueOnce(makeAgentOutput({ providerUsed: "GROQ" }));

    await analyzeRepositoryWithResilience({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      agentRunner,
      now: FIXED_NOW,
    });

    const logged = JSON.stringify([...warnSpy.mock.calls, ...infoSpy.mock.calls]);
    expect(logged).not.toContain(gskToken);
    expect(logged).not.toContain(ghToken);
    expect(logged).not.toContain(quotaToken);
    expect(logged).not.toContain(passwordPhrase);
    expect(logged).toContain("[REDACTED]");
  });
});

// ---------------------------------------------------------------------------
// E. POST /api/agent/analyze route
// ---------------------------------------------------------------------------

describe("TASK-04 QA E: POST /api/agent/analyze route", () => {
  const originalAuthSecret = process.env.AUTH_SECRET;

  function authenticatedResult() {
    return {
      session: {
        user: {
          id: "user_qa1",
          username: "qa-user",
          name: "QA User",
          email: "qa@example.com",
          image: null,
        },
        expires: "2027-01-01T00:00:00.000Z",
      },
      response: null,
    };
  }

  function unauthenticatedResult() {
    return {
      session: null,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  function makeRequest(body: string): NextRequest {
    return new NextRequest("http://localhost:3000/api/agent/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    routeMockFlag.useRouteMock = true;
    delete process.env.AUTH_SECRET;
  });

  afterEach(() => {
    routeMockFlag.useRouteMock = false;
    vi.restoreAllMocks();
    if (originalAuthSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalAuthSecret;
    }
  });

  it("TC-04-28 unauthenticated requests get 401 no-store before body parsing (even malformed bodies)", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(unauthenticatedResult());
    const res = await POST(makeRequest("{not-json"));
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");

    requireAuthSessionMock.mockResolvedValueOnce(unauthenticatedResult());
    const res2 = await POST(makeRequest(JSON.stringify({ repositoryId: "repo_qa1" })));
    expect(res2.status).toBe(401);
    expect(routeAnalyzeMock).not.toHaveBeenCalled();
  });

  it("TC-04-29 strict body validation rejects empty/malformed/non-object/extra-field payloads with 400", async () => {
    const badBodies: string[] = [
      "",
      "   ",
      "{bad-json",
      "[]",
      '"just-a-string"',
      "null",
      JSON.stringify({}),
      JSON.stringify({ repositoryId: "" }),
      JSON.stringify({ repositoryId: "   " }),
      JSON.stringify({ repositoryId: 123 }),
      JSON.stringify({ repositoryId: "repo_qa1", forceRefresh: "yes" }),
      JSON.stringify({ repositoryId: "repo_qa1", forceRefresh: null }),
      JSON.stringify({ repositoryId: "repo_qa1", extra: true }),
      JSON.stringify({ repositoryId: "repo_qa1", forceRefresh: true, extra: 1 }),
    ];

    for (const body of badBodies) {
      requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
      const res = await POST(makeRequest(body));
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(routeAnalyzeMock).not.toHaveBeenCalled();
  });

  it("TC-04-30 happy path trims repositoryId, defaults forceRefresh=false, passes JWT token server-side without leaking it", async () => {
    process.env.AUTH_SECRET = "unit-test-auth-secret";
    const syntheticToken = ["oauth_", "serverOnlyQaToken999"].join("");
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    getTokenMock.mockResolvedValueOnce({ accessToken: syntheticToken });
    routeAnalyzeMock.mockResolvedValueOnce({
      analysis: makeValidAnalysis(),
      providerUsed: "GEMINI",
      cached: false,
      fallbackTriggered: false,
      latencyMs: 915,
      quota: { allowed: true, used: 1, limit: 10, remaining: 9, resetAt: null },
    });

    const res = await POST(
      makeRequest(JSON.stringify({ repositoryId: "  repo_qa1  " }))
    );
    const bodyText = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(routeAnalyzeMock).toHaveBeenCalledWith({
      userId: "user_qa1",
      repositoryId: "repo_qa1",
      forceRefresh: false,
      githubAccessToken: syntheticToken,
    });
    expect(bodyText).not.toContain(syntheticToken);
    const parsed = JSON.parse(bodyText) as { providerUsed: string; cached: boolean };
    expect(parsed).toMatchObject({ providerUsed: "GEMINI", cached: false });
  });

  it("TC-04-31 missing AUTH_SECRET or failing getToken degrades to undefined GitHub token (still 200)", async () => {
    routeAnalyzeMock.mockResolvedValue({
      analysis: makeValidAnalysis(),
      providerUsed: "RULE_FALLBACK",
      cached: false,
      fallbackTriggered: true,
      latencyMs: 120,
      quota: { allowed: true, used: 0, limit: 10, remaining: 10, resetAt: null },
    });

    // No AUTH_SECRET: getToken must not be consulted at all.
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    const resNoSecret = await POST(makeRequest(JSON.stringify({ repositoryId: "repo_qa1" })));
    expect(resNoSecret.status).toBe(200);
    expect(getTokenMock).not.toHaveBeenCalled();
    expect(routeAnalyzeMock.mock.calls[0]?.[0]).toMatchObject({
      githubAccessToken: undefined,
    });

    // AUTH_SECRET set but JWT decode fails: catch-and-continue with undefined token.
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    process.env.AUTH_SECRET = "unit-test-auth-secret";
    getTokenMock.mockRejectedValueOnce(new Error("jwt decode boom"));
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    const resBadJwt = await POST(makeRequest(JSON.stringify({ repositoryId: "repo_qa1" })));
    expect(resBadJwt.status).toBe(200);
    expect(routeAnalyzeMock.mock.calls[1]?.[0]).toMatchObject({
      githubAccessToken: undefined,
    });
  });

  it("TC-04-32 error mapping: EmptyRepositoryError->400, RepositoryNotFoundError->404 generic, rate limit->429 + Retry-After", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    routeAnalyzeMock.mockRejectedValueOnce(new EmptyRepositoryError("qa-user/empty-repo"));
    const emptyRes = await POST(makeRequest(JSON.stringify({ repositoryId: "repo_empty" })));
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.headers.get("cache-control")).toBe("no-store");
    expect(await emptyRes.json()).toMatchObject({ error: expect.stringContaining("qa-user/empty-repo") });

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    routeAnalyzeMock.mockRejectedValueOnce(new RepositoryNotFoundError("repo_victim_secret_id"));
    const notFoundRes = await POST(
      makeRequest(JSON.stringify({ repositoryId: "repo_victim_secret_id" }))
    );
    const notFoundBody = await notFoundRes.json();
    expect(notFoundRes.status).toBe(404);
    expect(notFoundBody).toEqual({ error: "Repository not found." });
    expect(JSON.stringify(notFoundBody)).not.toContain("repo_victim_secret_id");

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    routeAnalyzeMock.mockRejectedValueOnce(
      new AnalysisRateLimitError(
        {
          allowed: false,
          used: 10,
          limit: 10,
          remaining: 0,
          resetAt: "2026-12-09T12:00:00.000Z",
        },
        new Date("2026-12-09T11:00:00.000Z")
      )
    );
    const rateRes = await POST(makeRequest(JSON.stringify({ repositoryId: "repo_qa1" })));
    const rateBody = (await rateRes.json()) as {
      resetAt: string;
      retryAfterSeconds: number;
      quota: { remaining: number };
    };
    expect(rateRes.status).toBe(429);
    expect(rateRes.headers.get("retry-after")).toBe("3600");
    expect(rateRes.headers.get("cache-control")).toBe("no-store");
    expect(rateBody.resetAt).toBe("2026-12-09T12:00:00.000Z");
    expect(rateBody.retryAfterSeconds).toBe(3600);
    expect(rateBody.quota.remaining).toBe(0);
  });

  it("TC-04-33 unexpected errors map to a generic 500 with no secret or internal-detail leakage", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const secretToken = ["gh", "p_", "D".repeat(24)].join("");
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    routeAnalyzeMock.mockRejectedValueOnce(
      new Error(`postgres pool exhausted token=${secretToken} at /srv/app/src/agent/fallback.ts:602`)
    );

    const res = await POST(makeRequest(JSON.stringify({ repositoryId: "repo_qa1" })));
    const bodyText = await res.text();

    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(JSON.parse(bodyText)).toEqual({ error: "Failed to analyze repository." });
    expect(bodyText).not.toContain(secretToken);
    expect(bodyText).not.toContain("postgres");
    expect(bodyText).not.toContain("fallback.ts");
  });

  it("TC-04-34 route module exports POST only (no GET handler in scope)", () => {
    const moduleRecord = analyzeRouteModule as unknown as Record<string, unknown>;
    expect(typeof moduleRecord.POST).toBe("function");
    expect(moduleRecord.GET).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// F. Analyzer provider-resolution regression (Tier-2 must really use Groq)
// ---------------------------------------------------------------------------

describe("TASK-04 QA F: analyzer provider resolution regression", () => {
  const savedGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const savedGroqKey = process.env.GROQ_API_KEY;

  afterEach(() => {
    if (savedGoogleKey === undefined) {
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    } else {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = savedGoogleKey;
    }
    if (savedGroqKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = savedGroqKey;
    }
    vi.restoreAllMocks();
  });

  it("TC-04-35 missing keys fail fast with the correct provider identity (GROQ stays GROQ, GEMINI stays GEMINI)", async () => {
    delete process.env.GROQ_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    const groqError = await analyzeRepositoryWithAgent({
      repositoryId: "repo_qa1",
      owner: "qa-user",
      repo: "library-lending-api",
      provider: "GROQ",
    }).catch((caught: unknown) => caught);
    expect(groqError).toBeInstanceOf(AgentProviderError);
    expect(groqError).toMatchObject({ provider: "GROQ", statusCode: 401 });

    const geminiError = await analyzeRepositoryWithAgent({
      repositoryId: "repo_qa1",
      owner: "qa-user",
      repo: "library-lending-api",
      provider: "GEMINI",
    }).catch((caught: unknown) => caught);
    expect(geminiError).toBeInstanceOf(AgentProviderError);
    expect(geminiError).toMatchObject({ provider: "GEMINI", statusCode: 401 });
  });
});

// ---------------------------------------------------------------------------
// G. Static UI / scope / schema contracts
// ---------------------------------------------------------------------------

describe("TASK-04 QA G: dashboard wiring, scope boundary and schema contracts", () => {
  function readProjectFile(relPath: string): string {
    return readFileSync(path.join(process.cwd(), relPath), "utf8");
  }

  it("TC-04-36 dashboard wires live analyze batch, progress, RULE_FALLBACK banner, 429 halt, re-analyze and quota events", () => {
    const client = readProjectFile("src/components/dashboard/RepoDashboardClient.tsx");
    expect(client).toContain('"/api/agent/analyze"');
    expect(client).toContain("Analyzing");
    expect(client).toContain("repositories");
    expect(client).toContain("RULE_FALLBACK");
    expect(client).toContain("response.status === 429");
    expect(client).toContain("hitRateLimit");
    expect(client).toContain("requestRepoAnalysis(repositoryId, true)");
    expect(client).toContain("QUOTA_UPDATED_EVENT");
    expect(client).toContain("Rule Fallback used for");

    const card = readProjectFile("src/components/dashboard/RepoCard.tsx");
    expect(card).toContain("Cached · Gemini");
    expect(card).toContain("Groq");
    expect(card).toContain("Rule Fallback");
    expect(card).toContain("Re-analyze");
    expect(card).toContain("Analyzing...");

    const indicator = readProjectFile("src/components/dashboard/SidebarQuotaIndicator.tsx");
    expect(indicator).toContain("gitfolio:quota-updated");
    expect(indicator).toContain("AI analyses left today");
    expect(indicator).toContain("addEventListener");

    const layout = readProjectFile("src/app/dashboard/layout.tsx");
    expect(layout).toContain("checkDailyAnalysisQuota");
    expect(layout).toContain("SidebarQuotaIndicator");
    expect(layout).not.toContain("10 / 10 AI analyses left today");
  });

  it("TC-04-37 no out-of-scope tech in new production files; Prisma composite uniques and approved AI SDK deps intact", () => {
    const newFiles = [
      "src/agent/fallback.ts",
      "src/services/rate-limit.service.ts",
      "src/app/api/agent/analyze/route.ts",
      "src/components/dashboard/SidebarQuotaIndicator.tsx",
    ];
    for (const relPath of newFiles) {
      const source = readProjectFile(relPath);
      expect(source).not.toMatch(/puppeteer|chromium|ollama/i);
    }
    expect(readProjectFile("src/agent/fallback.ts")).not.toContain("@react-pdf/renderer");
    expect(readProjectFile("src/app/api/agent/analyze/route.ts")).not.toContain("@react-pdf/renderer");

    const schema = readProjectFile("prisma/schema.prisma");
    expect(schema).toContain("@@unique([repositoryId, commitSha])");
    expect(schema).toContain("@@unique([userId, repositoryId])");
    expect(schema).toContain("@map(\"repo_analyses\")");

    const pkg = JSON.parse(readProjectFile("package.json")) as {
      dependencies?: Record<string, string>;
    };
    const deps = pkg.dependencies ?? {};
    expect(deps["@ai-sdk/groq"]).toBeDefined();
    expect(deps["@ai-sdk/google"]).toBeDefined();
    expect(Object.keys(deps).some((name) => /puppeteer|chromium|ollama/i.test(name))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// H. Serialized FR-08 telemetry survives the real logger formatter
// ---------------------------------------------------------------------------

describe("TASK-04 QA H: serialized telemetry through the real logger", () => {
  it("TC-04-38 formatLogEntry preserves numeric FR-08 token fields instead of redacting them as secrets", () => {
    const entry = formatLogEntry("info", "Resilient repository analysis completed", {
      repositoryId: "repo_qa1",
      providerUsed: "GEMINI",
      cached: false,
      fallbackTriggered: false,
      latencyMs: 915,
      promptTokens: 1100,
      completionTokens: 320,
      totalTokens: 1420,
      schemaValid: true,
    });

    // FR-08 requires promptTokens/completionTokens in every telemetry record;
    // a numeric token *count* is not a secret and must survive serialization.
    expect(entry.context).toMatchObject({
      providerUsed: "GEMINI",
      promptTokens: 1100,
      completionTokens: 320,
      totalTokens: 1420,
      schemaValid: true,
    });
  });

  it("TC-04-42 logger preserves numeric token counts (incl. nested) but still redacts string token secrets", () => {
    const syntheticSecret = ["sk-", "syntheticSecretValue999"].join("");
    const entry = formatLogEntry("info", "telemetry probe", {
      promptTokens: 1100,
      completionTokens: syntheticSecret,
      accessToken: syntheticSecret,
      nested: { totalTokens: 1420, apiKey: syntheticSecret },
    });

    expect(entry.context?.promptTokens).toBe(1100);
    expect(entry.context?.completionTokens).toBe("[REDACTED]");
    expect(entry.context?.accessToken).toBe("[REDACTED]");
    expect(entry.context?.nested).toEqual({
      totalTokens: 1420,
      apiKey: "[REDACTED]",
    });
    expect(JSON.stringify(entry)).not.toContain(syntheticSecret);
  });
});
