import { afterEach, describe, expect, it, vi } from "vitest";

const findManyMock = vi.fn();
const upsertMock = vi.fn();
const deleteManyMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repository: {
      findMany: (...args: unknown[]) => findManyMock(...args),
      upsert: (...args: unknown[]) => upsertMock(...args),
      deleteMany: (...args: unknown[]) => deleteManyMock(...args),
    },
  },
}));

import {
  calculateRelevanceScore,
  GithubRateLimitError,
  GithubUpstreamError,
  listUserRepositories,
  syncUserRepositories,
  type GithubApiRepo,
  type GithubOctokitClient,
} from "@/services/github.service";
import { logger } from "@/lib/logger";

const FIXED_NOW = new Date("2026-12-08T12:00:00.000Z");

function makeApiRepo(overrides: Partial<GithubApiRepo> = {}): GithubApiRepo {
  return {
    id: 1001,
    name: "smart-campus-api",
    full_name: "nth236/smart-campus-api",
    description: "NestJS and Prisma microservice for campus management.",
    html_url: "https://github.com/nth236/smart-campus-api",
    default_branch: "main",
    language: "TypeScript",
    stargazers_count: 25,
    fork: false,
    size: 420,
    private: false,
    pushed_at: "2026-12-06T12:00:00.000Z",
    owner: { login: "nth236" },
    ...overrides,
  };
}

function makeDbRepoRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "repo_db_1",
    userId: "user_1",
    githubRepoId: 1001,
    name: "smart-campus-api",
    fullName: "nth236/smart-campus-api",
    description: "NestJS and Prisma microservice for campus management.",
    htmlUrl: "https://github.com/nth236/smart-campus-api",
    defaultBranch: "main",
    lastCommitSha: "a4f8c12999999999999999999999999999999999",
    primaryLanguage: "TypeScript",
    languagesJson: { TypeScript: 24000, SQL: 1500 },
    stars: 25,
    isFork: false,
    relevanceScore: 88,
    pushedAt: new Date("2026-12-06T12:00:00.000Z"),
    syncedAt: FIXED_NOW,
    analyses: [],
    ...overrides,
  };
}

describe("calculateRelevanceScore", () => {
  it("returns 0 for empty repositories regardless of stars or recency", () => {
    const score = calculateRelevanceScore({
      stars: 500,
      pushedAt: FIXED_NOW,
      primaryLanguage: "TypeScript",
      description: "High star repo that somehow has empty HEAD",
      isFork: false,
      isEmpty: true,
      now: FIXED_NOW,
    });

    expect(score).toBe(0);
  });

  it("rewards stars, recency, primary language, and detailed description", () => {
    const flagship = calculateRelevanceScore({
      stars: 120,
      pushedAt: new Date("2026-12-07T12:00:00.000Z"),
      primaryLanguage: "TypeScript",
      description: "Full-stack automated developer portfolio generator with AI agent.",
      isFork: false,
      isEmpty: false,
      now: FIXED_NOW,
    });

    const olderSparse = calculateRelevanceScore({
      stars: 0,
      pushedAt: new Date("2024-01-01T00:00:00.000Z"),
      primaryLanguage: null,
      description: null,
      isFork: false,
      isEmpty: false,
      now: FIXED_NOW,
    });

    expect(flagship).toBeGreaterThanOrEqual(90);
    expect(flagship).toBeLessThanOrEqual(100);
    expect(olderSparse).toBeLessThan(10);
    expect(flagship).toBeGreaterThan(olderSparse);
  });

  it("scores recency tiers monotonically and differentiates short vs long descriptions", () => {
    const base = {
      stars: 5,
      primaryLanguage: "Go",
      description: "CLI utility",
      isFork: false,
      isEmpty: false,
      now: FIXED_NOW,
    };

    const daysAgo = (days: number) => new Date(FIXED_NOW.getTime() - days * 86_400_000);

    const score3d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(3) });
    const score20d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(20) });
    const score60d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(60) });
    const score150d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(150) });
    const score300d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(300) });
    const score500d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(500) });
    const score900d = calculateRelevanceScore({ ...base, pushedAt: daysAgo(900) });

    expect(score3d).toBeGreaterThan(score20d);
    expect(score20d).toBeGreaterThan(score60d);
    expect(score60d).toBeGreaterThan(score150d);
    expect(score150d).toBeGreaterThan(score300d);
    expect(score300d).toBeGreaterThan(score500d);
    expect(score500d).toBeGreaterThan(score900d);

    const longDesc = calculateRelevanceScore({
      ...base,
      pushedAt: daysAgo(3),
      description: "Comprehensive CLI utility measuring repository code metrics",
    });
    expect(longDesc).toBeGreaterThan(score3d);
  });

  it("applies a significant penalty to forked repositories", () => {
    const original = calculateRelevanceScore({
      stars: 40,
      pushedAt: new Date("2026-12-06T00:00:00.000Z"),
      primaryLanguage: "Python",
      description: "FastAPI microservice for transit data ingestion",
      isFork: false,
      isEmpty: false,
      now: FIXED_NOW,
    });

    const forked = calculateRelevanceScore({
      stars: 40,
      pushedAt: new Date("2026-12-06T00:00:00.000Z"),
      primaryLanguage: "Python",
      description: "FastAPI microservice for transit data ingestion",
      isFork: true,
      isEmpty: false,
      now: FIXED_NOW,
    });

    expect(forked).toBeLessThan(original);
    expect(forked).toBe(Math.round(original * 0.5));
  });
});

describe("listUserRepositories", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("excludes forks by default and includes latest analysis summary", async () => {
    const createdAt = new Date("2026-12-07T08:00:00.000Z");
    findManyMock.mockResolvedValueOnce([
      makeDbRepoRow({
        analyses: [
          {
            id: "an_1",
            commitSha: "a4f8c12999999999999999999999999999999999",
            providerUsed: "GEMINI",
            status: "COMPLETED",
            createdAt,
          },
        ],
      }),
      makeDbRepoRow({
        id: "repo_db_empty",
        githubRepoId: 1002,
        name: "empty-sandbox",
        fullName: "nth236/empty-sandbox",
        lastCommitSha: "",
        relevanceScore: 0,
        languagesJson: null,
        analyses: [],
      }),
    ]);

    const result = await listUserRepositories("user_1");

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user_1", isFork: false },
        orderBy: [{ relevanceScore: "desc" }, { pushedAt: "desc" }],
      })
    );
    expect(result.repositories).toHaveLength(2);
    expect(result.repositories[0]?.latestAnalysis).toEqual({
      id: "an_1",
      commitSha: "a4f8c12999999999999999999999999999999999",
      providerUsed: "GEMINI",
      status: "COMPLETED",
      createdAt: createdAt.toISOString(),
    });
    expect(result.repositories[0]?.isEmpty).toBe(false);
    expect(result.repositories[1]?.isEmpty).toBe(true);
    expect(result.repositories[1]?.languages).toEqual({});
    expect(result.lastSyncedAt).toBe(FIXED_NOW.toISOString());
  });

  it("includes forked repositories when includeForks is true", async () => {
    findManyMock.mockResolvedValueOnce([]);

    const result = await listUserRepositories("user_1", { includeForks: true });

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user_1" },
      })
    );
    expect(result.repositories).toEqual([]);
    expect(result.lastSyncedAt).toBeNull();
  });
});

describe("syncUserRepositories", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("paginates public repos, skips private repos, handles empty size===0 & 409, reuses pushedAt cache, and upserts", async () => {
    const cachedPushedAt = "2026-12-01T10:00:00.000Z";
    const listForUser = vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          makeApiRepo({ id: 101, name: "fresh-repo", full_name: "nth236/fresh-repo" }),
          makeApiRepo({
            id: 102,
            name: "cached-repo",
            full_name: "nth236/cached-repo",
            pushed_at: cachedPushedAt,
          }),
          makeApiRepo({
            id: 103,
            name: "private-secret",
            full_name: "nth236/private-secret",
            private: true,
          }),
        ],
        headers: { link: '<https://api.github.com/user/repos?page=2>; rel="next"' },
      })
      .mockResolvedValueOnce({
        data: [
          makeApiRepo({
            id: 104,
            name: "zero-size-empty",
            full_name: "nth236/zero-size-empty",
            size: 0,
          }),
          makeApiRepo({
            id: 105,
            name: "conflict-empty",
            full_name: "nth236/conflict-empty",
            size: 12,
          }),
          makeApiRepo({
            id: 106,
            name: "forked-lib",
            full_name: "nth236/forked-lib",
            fork: true,
          }),
        ],
        headers: {},
      });

    const getBranch = vi.fn().mockImplementation(async ({ repo }: { repo: string }) => {
      if (repo === "conflict-empty") {
        throw { status: 409, message: "Git Repository is empty." };
      }
      return { data: { commit: { sha: `sha_${repo}` } } };
    });

    const listLanguages = vi.fn().mockImplementation(async ({ repo }: { repo: string }) => {
      if (repo === "conflict-empty") {
        throw { status: 409, message: "Git Repository is empty." };
      }
      return { data: { TypeScript: 12000 } };
    });

    const octokit: GithubOctokitClient = {
      repos: { listForUser, getBranch, listLanguages },
    };

    // Existing DB rows (called first inside syncUserRepositories)
    findManyMock
      .mockResolvedValueOnce([
        {
          githubRepoId: 102,
          lastCommitSha: "cached_sha_102",
          languagesJson: { Go: 9000 },
          pushedAt: new Date(cachedPushedAt),
        },
      ])
      // Final listUserRepositories query
      .mockResolvedValueOnce([
        makeDbRepoRow({ githubRepoId: 101, name: "fresh-repo", lastCommitSha: "sha_fresh-repo" }),
      ]);

    upsertMock.mockResolvedValue({});
    deleteManyMock.mockResolvedValue({ count: 0 });

    const result = await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      octokit,
      now: FIXED_NOW,
    });

    expect(listForUser).toHaveBeenCalledTimes(2);
    // 5 public repos synced (private repo #103 excluded)
    expect(result.syncedCount).toBe(5);
    expect(upsertMock).toHaveBeenCalledTimes(5);

    // Cached repo #102 & empty repo #104 skipped getBranch & listLanguages
    expect(getBranch).toHaveBeenCalledTimes(3); // fresh-repo, conflict-empty, forked-lib
    expect(listLanguages).toHaveBeenCalledTimes(3);

    // Verify cached repo preserved cached SHA & languages
    const cachedUpsert = upsertMock.mock.calls.find(
      (call) => (call[0] as { where: { userId_githubRepoId: { githubRepoId: number } } }).where.userId_githubRepoId.githubRepoId === 102
    )?.[0] as { update: { lastCommitSha: string; languagesJson: Record<string, number> } };
    expect(cachedUpsert.update.lastCommitSha).toBe("cached_sha_102");
    expect(cachedUpsert.update.languagesJson).toEqual({ Go: 9000 });

    // Verify zero-size & 409 empty repos stored with lastCommitSha "" and score 0
    for (const emptyId of [104, 105]) {
      const emptyUpsert = upsertMock.mock.calls.find(
        (call) =>
          (call[0] as { where: { userId_githubRepoId: { githubRepoId: number } } }).where
            .userId_githubRepoId.githubRepoId === emptyId
      )?.[0] as { update: { lastCommitSha: string; relevanceScore: number } };
      expect(emptyUpsert.update.lastCommitSha).toBe("");
      expect(emptyUpsert.update.relevanceScore).toBe(0);
    }

    // Stale deletion ran with active public repo IDs
    expect(deleteManyMock).toHaveBeenCalledWith({
      where: {
        userId: "user_1",
        githubRepoId: { notIn: [101, 102, 104, 105, 106] },
      },
    });
  });

  it("enforces bounded concurrency across branch/language requests", async () => {
    const repos = Array.from({ length: 10 }, (_, idx) =>
      makeApiRepo({ id: 2000 + idx, name: `repo-${idx}`, full_name: `nth236/repo-${idx}` })
    );

    let active = 0;
    let maxActive = 0;

    const octokit: GithubOctokitClient = {
      repos: {
        listForUser: vi.fn().mockResolvedValue({ data: repos, headers: {} }),
        getBranch: vi.fn().mockImplementation(async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          await new Promise((resolve) => setTimeout(resolve, 10));
          active -= 1;
          return { data: { commit: { sha: "abc1234" } } };
        }),
        listLanguages: vi.fn().mockResolvedValue({ data: { TypeScript: 500 } }),
      },
    };

    findManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    upsertMock.mockResolvedValue({});
    deleteManyMock.mockResolvedValue({ count: 0 });

    await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      concurrency: 3,
      octokit,
      now: FIXED_NOW,
    });

    expect(maxActive).toBeLessThanOrEqual(3);
    expect(maxActive).toBeGreaterThanOrEqual(2);
  });

  it("throws GithubRateLimitError with resetAt on HTTP 403 rate limit exhaustion", async () => {
    const resetEpochSeconds = Math.floor(FIXED_NOW.getTime() / 1000) + 600;
    const octokit: GithubOctokitClient = {
      repos: {
        listForUser: vi.fn().mockRejectedValue({
          status: 403,
          message: "API rate limit exceeded",
          response: {
            status: 403,
            headers: {
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": String(resetEpochSeconds),
            },
          },
        }),
        getBranch: vi.fn(),
        listLanguages: vi.fn(),
      },
    };

    await expect(
      syncUserRepositories({
        userId: "user_1",
        username: "nth236",
        octokit,
        now: FIXED_NOW,
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(GithubRateLimitError);
      const rateErr = error as GithubRateLimitError;
      expect(rateErr.statusCode).toBe(403);
      expect(rateErr.resetAt).toBe(new Date(resetEpochSeconds * 1000).toISOString());
      expect(rateErr.retryAfterSeconds).toBe(600);
      return true;
    });
  });

  it("throws GithubRateLimitError on HTTP 429 during branch lookup with retry-after", async () => {
    const octokit: GithubOctokitClient = {
      repos: {
        listForUser: vi.fn().mockResolvedValue({
          data: [makeApiRepo({ id: 301, name: "limited-repo" })],
          headers: {},
        }),
        getBranch: vi.fn().mockRejectedValue({
          status: 429,
          message: "Secondary rate limit",
          response: {
            status: 429,
            headers: { "retry-after": "120" },
          },
        }),
        listLanguages: vi.fn().mockResolvedValue({ data: {} }),
      },
    };

    findManyMock.mockResolvedValueOnce([]);

    await expect(
      syncUserRepositories({
        userId: "user_1",
        username: "nth236",
        octokit,
        now: FIXED_NOW,
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(GithubRateLimitError);
      const rateErr = error as GithubRateLimitError;
      expect(rateErr.statusCode).toBe(429);
      expect(rateErr.retryAfterSeconds).toBe(120);
      return true;
    });
  });

  it("throws GithubUpstreamError on GitHub 500 error and tolerates non-rate-limit language fetch error", async () => {
    const errorLogSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const warnLogSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);

    const failingListOctokit: GithubOctokitClient = {
      repos: {
        listForUser: vi.fn().mockRejectedValue({ status: 500, message: "Internal Server Error" }),
        getBranch: vi.fn(),
        listLanguages: vi.fn(),
      },
    };

    await expect(
      syncUserRepositories({
        userId: "user_1",
        username: "nth236",
        octokit: failingListOctokit,
        now: FIXED_NOW,
      })
    ).rejects.toBeInstanceOf(GithubUpstreamError);
    expect(errorLogSpy).toHaveBeenCalled();

    // Language endpoint failure should degrade gracefully to {}
    const partialOctokit: GithubOctokitClient = {
      repos: {
        listForUser: vi.fn().mockResolvedValue({
          data: [makeApiRepo({ id: 401, name: "lang-err-repo" })],
          headers: {},
        }),
        getBranch: vi.fn().mockResolvedValue({ data: { commit: { sha: "deadbeef1234" } } }),
        listLanguages: vi.fn().mockRejectedValue({ status: 503, message: "Service Unavailable" }),
      },
    };

    findManyMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    upsertMock.mockResolvedValue({});
    deleteManyMock.mockResolvedValue({ count: 0 });

    const res = await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      octokit: partialOctokit,
      now: FIXED_NOW,
    });

    expect(res.syncedCount).toBe(1);
    expect(warnLogSpy).toHaveBeenCalled();
  });
});

