import { afterEach, describe, expect, it, vi } from "vitest";

const repoFindFirstMock = vi.fn();
const analysisFindUniqueMock = vi.fn();
const analysisUpsertMock = vi.fn();
const draftFindUniqueMock = vi.fn();
const draftCreateMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repository: {
      findFirst: (...args: unknown[]) => repoFindFirstMock(...args),
    },
    repoAnalysis: {
      findUnique: (...args: unknown[]) => analysisFindUniqueMock(...args),
      upsert: (...args: unknown[]) => analysisUpsertMock(...args),
    },
    readmeDraft: {
      findUnique: (...args: unknown[]) => draftFindUniqueMock(...args),
      create: (...args: unknown[]) => draftCreateMock(...args),
    },
  },
}));

import { AgentProviderError, AgentSchemaValidationError } from "@/agent/analyzer";
import {
  EmptyRepositoryError,
  RULE_FALLBACK_CONFIDENCE,
  RepositoryNotFoundError,
  analyzeRepositoryWithResilience,
  parseDeterministicRepositoryAnalysis,
  renderInitialReadmeMarkdown,
} from "@/agent/fallback";
import { analysisResultSchema, type AnalysisResult } from "@/agent/schemas";
import type { RepoInspectorOctokit } from "@/agent/tools";
import { logger } from "@/lib/logger";
import { AnalysisRateLimitError, type DailyAnalysisQuota } from "@/services/rate-limit.service";

const FIXED_NOW = new Date("2026-12-08T14:00:00.000Z");

function makeRepoRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "repo_1",
    userId: "user_1",
    githubRepoId: 1001,
    name: "smart-campus-api",
    fullName: "nth236/smart-campus-api",
    description: "Next.js and Prisma microservice for campus shuttle tracking.",
    htmlUrl: "https://github.com/nth236/smart-campus-api",
    defaultBranch: "main",
    lastCommitSha: "a4f8c12999999999999999999999999999999999",
    primaryLanguage: "TypeScript",
    languagesJson: { TypeScript: 32000, CSS: 2000 },
    stars: 18,
    isFork: false,
    relevanceScore: 89,
    pushedAt: new Date("2026-12-07T10:00:00.000Z"),
    syncedAt: FIXED_NOW,
    ...overrides,
  };
}

function makeValidAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "Smart Campus API",
    oneLineSummary: "Next.js and Prisma service powering real-time campus shuttle ETAs.",
    problemSolved: "Eliminates guesswork around campus shuttle schedules.",
    architectureSummary: "Next.js App Router API backed by Prisma ORM and PostgreSQL.",
    techStack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL"],
    cvHighlights: [
      "Built typed Next.js API routes serving live shuttle tracking data.",
      "Modeled relational PostgreSQL tables with Prisma migrations.",
      "Implemented structured health and telemetry endpoints.",
    ],
    readmeDraft: {
      badges: ["Next.js", "TypeScript", "Prisma"],
      features: ["Live shuttle tracking", "Classroom occupancy API"],
      prerequisites: ["Node.js 24 LTS"],
      installationSteps: ["pnpm install", "pnpm dev"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "README.md"],
    confidenceScore: 0.92,
    ...overrides,
  };
}

function makeQuota(overrides: Partial<DailyAnalysisQuota> = {}): DailyAnalysisQuota {
  return {
    allowed: true,
    used: 1,
    limit: 10,
    remaining: 9,
    resetAt: "2026-12-09T10:00:00.000Z",
    ...overrides,
  };
}

function makeOctokit(overrides: Partial<RepoInspectorOctokit["repos"]> = {}): RepoInspectorOctokit {
  return {
    git: {
      getTree: vi.fn().mockResolvedValue({ data: { tree: [], truncated: false } }),
    },
    repos: {
      getContent:
        overrides.getContent ??
        vi.fn().mockImplementation(async ({ path }: { path: string }) => {
          if (path === "package.json") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from(
                  JSON.stringify({
                    dependencies: { next: "^15.5.0", react: "^19.0.0", "@prisma/client": "^6.19.3" },
                  }),
                  "utf8"
                ).toString("base64"),
              },
            };
          }
          if (path === "README.md") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from(
                  "# Smart Campus API\n![badge](https://img.shields.io/badge/ts-blue)\nA real-time campus shuttle API built for students.",
                  "utf8"
                ).toString("base64"),
              },
            };
          }
          throw { status: 404, message: "Not Found" };
        }),
      listLanguages: overrides.listLanguages ?? vi.fn().mockResolvedValue({ data: { TypeScript: 32000 } }),
      listCommits: overrides.listCommits ?? vi.fn().mockResolvedValue({ data: [] }),
    },
  };
}

describe("3-Tier Resilience Engine (analyzeRepositoryWithResilience)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("enforces ownership (IDOR 404) and rejects empty repositories (400)", async () => {
    repoFindFirstMock.mockResolvedValueOnce(null);
    await expect(
      analyzeRepositoryWithResilience({
        userId: "user_other",
        repositoryId: "repo_1",
      })
    ).rejects.toBeInstanceOf(RepositoryNotFoundError);

    repoFindFirstMock.mockResolvedValueOnce(makeRepoRow({ lastCommitSha: "" }));
    await expect(
      analyzeRepositoryWithResilience({
        userId: "user_1",
        repositoryId: "repo_1",
      })
    ).rejects.toBeInstanceOf(EmptyRepositoryError);
  });

  it("Tier-1 SHA cache hit returns immediately with 0 LLM calls and 0 quota consumed; forceRefresh bypasses cache", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const cachedAnalysis = makeValidAnalysis();
    const agentRunner = vi.fn();
    const quotaChecker = vi.fn().mockResolvedValue(makeQuota({ used: 10, remaining: 0, allowed: false }));

    repoFindFirstMock.mockResolvedValueOnce(makeRepoRow());
    analysisFindUniqueMock.mockResolvedValueOnce({
      id: "an_cached",
      repositoryId: "repo_1",
      commitSha: "a4f8c12999999999999999999999999999999999",
      providerUsed: "GEMINI",
      resultJson: cachedAnalysis,
      status: "COMPLETED",
    });

    const cachedRes = await analyzeRepositoryWithResilience({
      userId: "user_1",
      repositoryId: "repo_1",
      agentRunner,
      quotaChecker,
      now: FIXED_NOW,
    });

    expect(cachedRes.cached).toBe(true);
    expect(cachedRes.fallbackTriggered).toBe(false);
    expect(cachedRes.providerUsed).toBe("GEMINI");
    expect(cachedRes.analysis).toEqual(cachedAnalysis);
    expect(agentRunner).not.toHaveBeenCalled();
    expect(analysisUpsertMock).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledWith(
      expect.stringContaining("Tier-1"),
      expect.objectContaining({ cached: true, promptTokens: 0, completionTokens: 0 })
    );

    // forceRefresh: true bypasses Tier-1 cache and hits rate-limit gate when quota exhausted
    repoFindFirstMock.mockResolvedValueOnce(makeRepoRow());
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);

    await expect(
      analyzeRepositoryWithResilience({
        userId: "user_1",
        repositoryId: "repo_1",
        forceRefresh: true,
        agentRunner,
        quotaChecker,
        now: FIXED_NOW,
      })
    ).rejects.toBeInstanceOf(AnalysisRateLimitError);

    expect(agentRunner).not.toHaveBeenCalled();
  });

  it("Chaos Scenario 2: Gemini 429/503/timeout automatically triggers Tier-2 Groq fallback and seeds README draft once", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);

    repoFindFirstMock.mockResolvedValueOnce(makeRepoRow());
    analysisFindUniqueMock.mockResolvedValueOnce(null);
    analysisUpsertMock.mockResolvedValueOnce({ id: "an_groq_1" });
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockResolvedValueOnce({ id: "draft_1" });

    const groqResult = makeValidAnalysis({ projectTitle: "Groq Analyzed API" });
    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(
        new AgentProviderError({
          provider: "GEMINI",
          statusCode: 429,
          isRateLimit: true,
          isTimeout: false,
          message: "Gemini quota exceeded",
        })
      )
      .mockResolvedValueOnce({
        result: groqResult,
        providerUsed: "GROQ",
        telemetry: {
          promptTokens: 1100,
          completionTokens: 420,
          totalTokens: 1520,
          latencyMs: 850,
          toolCallsCount: 3,
          schemaValid: true,
          ungroundedFilteredCount: 0,
        },
      });

    const quotaChecker = vi
      .fn()
      .mockResolvedValueOnce(makeQuota({ used: 2, remaining: 8 }))
      .mockResolvedValueOnce(makeQuota({ used: 3, remaining: 7 }));

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_1",
      repositoryId: "repo_1",
      agentRunner,
      quotaChecker,
      now: FIXED_NOW,
    });

    expect(agentRunner).toHaveBeenCalledTimes(2);
    expect(agentRunner.mock.calls[0]?.[0]).toMatchObject({ provider: "GEMINI" });
    expect(agentRunner.mock.calls[1]?.[0]).toMatchObject({ provider: "GROQ" });
    expect(outcome.providerUsed).toBe("GROQ");
    expect(outcome.cached).toBe(false);
    expect(outcome.fallbackTriggered).toBe(true);
    expect(outcome.quota.remaining).toBe(7);
    expect(analysisUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ providerUsed: "GROQ", promptTokens: 1100 }),
        update: expect.objectContaining({ providerUsed: "GROQ", createdAt: FIXED_NOW }),
      })
    );
    expect(draftCreateMock).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenCalledTimes(1);
  });

  it("Chaos Scenario 3: Both Gemini and Groq down -> Tier-3 RULE_FALLBACK returns 100% valid Zod schema and preserves existing README draft", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);

    repoFindFirstMock.mockResolvedValueOnce(makeRepoRow());
    analysisFindUniqueMock.mockResolvedValueOnce(null);
    analysisUpsertMock.mockResolvedValueOnce({ id: "an_rule_1" });
    // Existing user-edited draft must NOT be overwritten
    draftFindUniqueMock.mockResolvedValueOnce({ id: "existing_draft" });

    const agentRunner = vi
      .fn()
      .mockRejectedValueOnce(
        new AgentProviderError({
          provider: "GEMINI",
          statusCode: 503,
          isRateLimit: false,
          isTimeout: false,
          message: "Gemini unavailable",
        })
      )
      .mockRejectedValueOnce(
        new AgentSchemaValidationError({
          attempts: 2,
          issues: ["Groq invalid JSON"],
        })
      );

    const quotaChecker = vi.fn().mockResolvedValue(makeQuota({ used: 4, remaining: 6 }));

    const outcome = await analyzeRepositoryWithResilience({
      userId: "user_1",
      repositoryId: "repo_1",
      octokit: makeOctokit(),
      agentRunner,
      quotaChecker,
      now: FIXED_NOW,
    });

    expect(outcome.providerUsed).toBe("RULE_FALLBACK");
    expect(outcome.cached).toBe(false);
    expect(outcome.fallbackTriggered).toBe(true);
    expect(outcome.analysis.confidenceScore).toBe(RULE_FALLBACK_CONFIDENCE);
    expect(analysisResultSchema.safeParse(outcome.analysis).success).toBe(true);
    expect(outcome.analysis.techStack).toEqual(
      expect.arrayContaining(["TypeScript", "Next.js", "React", "Prisma"])
    );
    expect(outcome.analysis.evidenceFiles).toEqual(
      expect.arrayContaining(["package.json", "README.md"])
    );
    // Existing user-edited README draft untouched
    expect(draftCreateMock).not.toHaveBeenCalled();
  });

  it("Tier-3 parseDeterministicRepositoryAnalysis degrades cleanly even when GitHub API is completely offline and metadata is minimal", async () => {
    const offlineOctokit = makeOctokit({
      getContent: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "bare-experiment",
        fullName: "nth236/bare-experiment",
        description: null,
        primaryLanguage: null,
        languagesJson: {},
        defaultBranch: "main",
        stars: 0,
        htmlUrl: "https://github.com/nth236/bare-experiment",
      },
      owner: "nth236",
      octokit: offlineOctokit,
    });

    expect(analysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.techStack).toEqual(["Source Code"]);
    expect(result.evidenceFiles).toEqual(["github:repository-metadata"]);
    expect(result.cvHighlights).toHaveLength(3);
    expect(result.confidenceScore).toBe(0.5);

    const md = renderInitialReadmeMarkdown(result);
    expect(md).toContain("# Bare Experiment");
    expect(md).toContain("## Key Features");
    expect(md).toContain("## Installation");
  });

  it("Tier-3 deterministic parser checks secondary manifests (Cargo.toml / Dockerfile) when primary manifests are absent", async () => {
    const rustOctokit = makeOctokit({
      getContent: vi.fn().mockImplementation(async ({ path }: { path: string }) => {
        if (path === "Cargo.toml") {
          return {
            data: {
              type: "file",
              encoding: "base64",
              content: Buffer.from('[dependencies]\naxum = "0.8"\ntokio = "1"\n', "utf8").toString(
                "base64"
              ),
            },
          };
        }
        throw { status: 404, message: "Not Found" };
      }),
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "rust-gateway",
        fullName: "nth236/rust-gateway",
        description: "High-throughput Axum API gateway.",
        primaryLanguage: "Rust",
        languagesJson: { Rust: 20000 },
        defaultBranch: "main",
        stars: 12,
        htmlUrl: "https://github.com/nth236/rust-gateway",
      },
      owner: "nth236",
      octokit: rustOctokit,
    });

    expect(analysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.techStack).toEqual(expect.arrayContaining(["Rust", "Axum", "Tokio"]));
    expect(result.readmeDraft.installationSteps).toContain("cargo build");
  });

  it("serves Tier-1 cache hit gracefully when quotaChecker throws and avoids fabricating spring-boot:run for plain Maven repos", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);

    repoFindFirstMock.mockResolvedValueOnce(makeRepoRow());
    analysisFindUniqueMock.mockResolvedValueOnce({
      id: "an_cached_resilient",
      repositoryId: "repo_1",
      commitSha: "a4f8c12999999999999999999999999999999999",
      providerUsed: "GEMINI",
      resultJson: makeValidAnalysis(),
      status: "COMPLETED",
    });

    const cachedOutcome = await analyzeRepositoryWithResilience({
      userId: "user_1",
      repositoryId: "repo_1",
      quotaChecker: async () => {
        throw new Error("Transient DB error");
      },
      now: FIXED_NOW,
    });
    expect(cachedOutcome.cached).toBe(true);
    expect(cachedOutcome.quota.limit).toBe(10);

    const mavenOctokit = makeOctokit({
      getContent: vi.fn().mockImplementation(async ({ path }: { path: string }) => {
        if (path === "pom.xml") {
          return {
            data: {
              type: "file",
              encoding: "base64",
              content: Buffer.from(
                "<project><dependencies><dependency><artifactId>junit-jupiter</artifactId></dependency></dependencies></project>",
                "utf8"
              ).toString("base64"),
            },
          };
        }
        throw { status: 404, message: "Not Found" };
      }),
    });

    const mavenResult = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "plain-maven-tool",
        fullName: "nth236/plain-maven-tool",
        description: "Plain Java utility.",
        primaryLanguage: "Java",
        languagesJson: { Java: 8000 },
        defaultBranch: "main",
        stars: 1,
        htmlUrl: "https://github.com/nth236/plain-maven-tool",
      },
      owner: "nth236",
      octokit: mavenOctokit,
    });
    expect(mavenResult.readmeDraft.usageExample).toBe("mvn test");
    expect(mavenResult.readmeDraft.usageExample).not.toContain("spring-boot");
  });
});

