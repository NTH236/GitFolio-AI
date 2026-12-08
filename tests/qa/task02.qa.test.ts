/**
 * Independent QA suite for TASK-02 (FR-02 GitHub repository discovery,
 * filtering, relevance ranking & repo-selection dashboard).
 *
 * Derived strictly from doc/en/SRS.md (FR-02, NFR-01/04/06), DIAGRAM.md
 * Diagrams 1-3, agent/AGENTS.md API contracts, agent/TASK_BACKLOG.md
 * TASK-02, agent/ui_references/INDEX.md and prisma/schema.prisma —
 * not from the Coding Agent's own tests. The Prisma boundary is a
 * faithful in-memory fake honouring where/select/orderBy/include/
 * upsert/deleteMany semantics; Octokit is an injected fake. No `.env`,
 * live PostgreSQL or network is required. Live GitHub sync, OAuth
 * token flow against real GitHub, and browser responsiveness at
 * 1440px/375px remain MANUAL CHECK REQUIRED (see QA report).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* ------------------------------------------------------------------ */
/* In-memory Prisma fake (hoisted so vi.mock factories can use it)    */
/* ------------------------------------------------------------------ */
const qaDb = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  type Args = Record<string, unknown> | undefined;

  const repos = new Map<string, Row>();
  const analyses: Row[] = [];
  const calls = {
    findMany: [] as unknown[],
    upsert: [] as unknown[],
    deleteMany: [] as unknown[],
  };
  let nextAnalysis = 1;

  const keyOf = (userId: unknown, githubRepoId: unknown) => `${String(userId)}:${String(githubRepoId)}`;

  function pick(row: Row, select: Record<string, unknown>): Row {
    const out: Row = {};
    for (const [field, enabled] of Object.entries(select)) {
      if (enabled === true && field in row) out[field] = row[field];
    }
    return out;
  }

  const client = {
    repository: {
      findMany: async (args?: Args): Promise<Row[]> => {
        calls.findMany.push(args);
        const where = (args?.where ?? {}) as Row;
        let rows = [...repos.values()].filter(
          (row) => where.userId === undefined || row.userId === where.userId
        );
        if (where.isFork !== undefined) {
          rows = rows.filter((row) => row.isFork === where.isFork);
        }
        const orderBy = args?.orderBy as Array<Record<string, string>> | undefined;
        if (Array.isArray(orderBy)) {
          rows = [...rows].sort((a, b) => {
            for (const spec of orderBy) {
              const [field, dir] = Object.entries(spec)[0] ?? [];
              if (!field) continue;
              const av = a[field] as Date | number;
              const bv = b[field] as Date | number;
              const cmp =
                av instanceof Date && bv instanceof Date
                  ? av.getTime() - bv.getTime()
                  : Number(av) - Number(bv);
              if (cmp !== 0) return dir === "desc" ? -cmp : cmp;
            }
            return 0;
          });
        }
        const include = args?.include as Row | undefined;
        const analysisArgs = include?.analyses as Row | undefined;
        return rows.map((row) => {
          const base = args?.select ? pick(row, args.select as Record<string, unknown>) : { ...row };
          if (analysisArgs) {
            let list = analyses
              .filter((a) => a.repositoryId === row.id)
              .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime());
            if (typeof analysisArgs.take === "number") list = list.slice(0, analysisArgs.take);
            base.analyses = list.map((a) =>
              analysisArgs.select ? pick(a, analysisArgs.select as Record<string, unknown>) : { ...a }
            );
          }
          return base;
        });
      },
      upsert: async (args: Row): Promise<Row> => {
        calls.upsert.push(args);
        const composite = (args.where as Row).userId_githubRepoId as Row;
        const key = keyOf(composite.userId, composite.githubRepoId);
        const existing = repos.get(key);
        if (existing) {
          Object.assign(existing, args.update as Row);
          return { ...existing };
        }
        const created: Row = {
          id: `db_${String(composite.githubRepoId)}`,
          ...(args.create as Row),
        };
        repos.set(key, created);
        return { ...created };
      },
      deleteMany: async (args: Row): Promise<{ count: number }> => {
        calls.deleteMany.push(args);
        const where = (args.where ?? {}) as Row;
        const gid = where.githubRepoId as Row | undefined;
        const notIn = (gid?.notIn as unknown[]) ?? null;
        let count = 0;
        for (const [key, row] of [...repos.entries()]) {
          if (where.userId !== undefined && row.userId !== where.userId) continue;
          if (notIn && notIn.includes(row.githubRepoId)) continue;
          repos.delete(key);
          count += 1;
        }
        return { count };
      },
    },
  };

  function seedRepo(overrides: Row = {}): Row {
    const row: Row = {
      id: "seed_1",
      userId: "user_1",
      githubRepoId: 1001,
      name: "repo-one",
      fullName: "nth236/repo-one",
      description: "A seeded repository description",
      htmlUrl: "https://github.com/nth236/repo-one",
      defaultBranch: "main",
      lastCommitSha: "a4f8c12999999999999999999999999999999999",
      primaryLanguage: "TypeScript",
      languagesJson: { TypeScript: 12000 },
      stars: 10,
      isFork: false,
      relevanceScore: 50,
      pushedAt: new Date("2026-12-06T12:00:00.000Z"),
      syncedAt: new Date("2026-12-08T12:00:00.000Z"),
      ...overrides,
    };
    repos.set(keyOf(row.userId, row.githubRepoId), row);
    return row;
  }

  function seedAnalysis(overrides: Row = {}): Row {
    const row: Row = {
      id: `an_seed_${nextAnalysis++}`,
      repositoryId: "seed_1",
      commitSha: "a4f8c12999999999999999999999999999999999",
      providerUsed: "GEMINI",
      status: "COMPLETED",
      createdAt: new Date("2026-12-07T12:00:00.000Z"),
      ...overrides,
    };
    analyses.push(row);
    return row;
  }

  function reset(): void {
    repos.clear();
    analyses.length = 0;
    calls.findMany = [];
    calls.upsert = [];
    calls.deleteMany = [];
    nextAnalysis = 1;
  }

  function rowsFor(userId = "user_1"): Row[] {
    return [...repos.values()].filter((r) => r.userId === userId);
  }

  return { client, seedRepo, seedAnalysis, reset, rowsFor, repos, calls };
});

const routeMock = vi.hoisted(() => ({
  enabled: false,
  list: vi.fn(),
  sync: vi.fn(),
  getToken: vi.fn(),
  requireAuth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: qaDb.client }));
vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => routeMock.requireAuth(...args),
}));
vi.mock("next-auth/jwt", () => ({
  getToken: (...args: unknown[]) => routeMock.getToken(...args),
}));
vi.mock("@/services/github.service", async () => {
  const actual = await vi.importActual<typeof import("@/services/github.service")>(
    "@/services/github.service"
  );
  const actualList = actual.listUserRepositories as (...args: unknown[]) => Promise<unknown>;
  const actualSync = actual.syncUserRepositories as (...args: unknown[]) => Promise<unknown>;
  return {
    ...actual,
    listUserRepositories: (...args: unknown[]) =>
      routeMock.enabled ? routeMock.list(...args) : actualList(...args),
    syncUserRepositories: (...args: unknown[]) =>
      routeMock.enabled ? routeMock.sync(...args) : actualSync(...args),
  };
});

import { GET, POST } from "@/app/api/repos/route";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { RepoDashboardClient } from "@/components/dashboard/RepoDashboardClient";
import {
  formatRelativeTime,
  getLanguageDotClass,
  getShortSha,
} from "@/components/dashboard/format-relative-time";
import { logger } from "@/lib/logger";
import {
  calculateRelevanceScore,
  GithubRateLimitError,
  GithubUpstreamError,
  listUserRepositories,
  syncUserRepositories,
  type DashboardRepository,
  type GithubApiRepo,
  type GithubOctokitClient,
} from "@/services/github.service";

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */
const FIXED_NOW = new Date("2026-12-08T12:00:00.000Z");
const daysAgo = (days: number) => new Date(FIXED_NOW.getTime() - days * 86_400_000);

function readProjectFile(relPath: string): string {
  return readFileSync(path.join(process.cwd(), relPath), "utf8");
}

function makeApiRepo(overrides: Partial<GithubApiRepo> = {}): GithubApiRepo {
  return {
    id: 1001,
    name: "repo-one",
    full_name: "nth236/repo-one",
    description: "A public repository description",
    html_url: "https://github.com/nth236/repo-one",
    default_branch: "main",
    language: "TypeScript",
    stargazers_count: 10,
    fork: false,
    size: 420,
    private: false,
    pushed_at: "2026-12-06T12:00:00.000Z",
    owner: { login: "nth236" },
    ...overrides,
  };
}

function okOctokit(overrides: Partial<GithubOctokitClient["repos"]> = {}): GithubOctokitClient {
  return {
    repos: {
      listForUser: vi.fn().mockResolvedValue({ data: [makeApiRepo()], headers: {} }),
      getBranch: vi.fn().mockResolvedValue({ data: { commit: { sha: "abc1234deadbeef" } } }),
      listLanguages: vi.fn().mockResolvedValue({ data: { TypeScript: 9000 } }),
      ...overrides,
    },
  };
}

function makeDashboardRepo(overrides: Partial<DashboardRepository> = {}): DashboardRepository {
  return {
    id: "db_1001",
    githubRepoId: 1001,
    name: "repo-one",
    fullName: "nth236/repo-one",
    description: "A public repository description",
    htmlUrl: "https://github.com/nth236/repo-one",
    defaultBranch: "main",
    lastCommitSha: "a4f8c12999999999999999999999999999999999",
    primaryLanguage: "TypeScript",
    languages: { TypeScript: 12000 },
    stars: 10,
    isFork: false,
    isEmpty: false,
    relevanceScore: 87.6,
    pushedAt: "2026-12-06T12:00:00.000Z",
    syncedAt: "2026-12-08T12:00:00.000Z",
    latestAnalysis: null,
    ...overrides,
  };
}

beforeEach(() => {
  qaDb.reset();
  routeMock.enabled = false;
  vi.clearAllMocks();
  vi.spyOn(logger, "info").mockImplementation(() => undefined);
  vi.spyOn(logger, "warn").mockImplementation(() => undefined);
  vi.spyOn(logger, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  routeMock.enabled = false;
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/* A. calculateRelevanceScore boundaries (FR-02 ranking heuristic)    */
/* ------------------------------------------------------------------ */
describe("QA TASK-02 A: calculateRelevanceScore boundaries", () => {
  const base = { stars: 0, primaryLanguage: null, description: null, isFork: false, isEmpty: false, now: FIXED_NOW };

  it("TC-02-01 recency tiers step down exactly at 7/30/90/180/365/730 day boundaries; future and invalid dates clamp", () => {
    const recencyOnly = (pushedAt: Date | string) => calculateRelevanceScore({ ...base, pushedAt });
    expect(recencyOnly(daysAgo(0))).toBe(35);
    expect(recencyOnly(daysAgo(7))).toBe(35);
    expect(recencyOnly(daysAgo(8))).toBe(30);
    expect(recencyOnly(daysAgo(30))).toBe(30);
    expect(recencyOnly(daysAgo(31))).toBe(24);
    expect(recencyOnly(daysAgo(90))).toBe(24);
    expect(recencyOnly(daysAgo(91))).toBe(18);
    expect(recencyOnly(daysAgo(180))).toBe(18);
    expect(recencyOnly(daysAgo(181))).toBe(12);
    expect(recencyOnly(daysAgo(365))).toBe(12);
    expect(recencyOnly(daysAgo(366))).toBe(6);
    expect(recencyOnly(daysAgo(730))).toBe(6);
    expect(recencyOnly(daysAgo(731))).toBe(2);
    // Future pushedAt must not score above the top tier nor go negative.
    expect(recencyOnly(new Date(FIXED_NOW.getTime() + 86_400_000))).toBe(35);
    // Unparseable date degrades to the same floor tier as >730d, not NaN/negative.
    expect(recencyOnly("not-a-date")).toBe(2);
  });

  it("TC-02-02 star scoring is monotonic, negative/NaN stars count as zero, and the total is hard-capped at 100", () => {
    const withStars = (stars: number) =>
      calculateRelevanceScore({ ...base, stars, pushedAt: FIXED_NOW });
    expect(withStars(0)).toBe(35); // recency only
    expect(withStars(1)).toBeGreaterThan(withStars(0));
    expect(withStars(9)).toBeGreaterThan(withStars(1));
    expect(withStars(99)).toBeGreaterThan(withStars(9));
    expect(withStars(-50)).toBe(withStars(0));
    expect(withStars(Number.NaN)).toBe(withStars(0));
    expect(withStars(Number.POSITIVE_INFINITY)).toBe(withStars(0));
    const maxed = calculateRelevanceScore({
      stars: 1_000_000_000,
      pushedAt: FIXED_NOW,
      primaryLanguage: "Go",
      description: "A very detailed description of this repository",
      isFork: false,
      isEmpty: false,
      now: FIXED_NOW,
    });
    expect(maxed).toBe(100);
    expect(withStars(1_000_000_000)).toBeLessThanOrEqual(100);
  });

  it("TC-02-03 whitespace-only language/description score zero; description threshold is 19 vs 20 trimmed chars", () => {
    const old = daysAgo(900); // recency floor = 2
    const score = (primaryLanguage: string | null, description: string | null) =>
      calculateRelevanceScore({ ...base, pushedAt: old, primaryLanguage, description });
    expect(score(null, null)).toBe(2);
    expect(score("   ", "   ")).toBe(2);
    expect(score("Go", null)).toBe(17); // 2 + 15 language
    expect(score("Go", "x".repeat(19))).toBe(27); // +10 short description
    expect(score("Go", "x".repeat(20))).toBe(32); // +15 detailed description
    expect(score("Go", `  ${"x".repeat(18)}  `)).toBe(27); // trimmed length counts, not raw
    expect(score(" Go ", null)).toBe(17); // padded language still counts
  });

  it("TC-02-04 fork penalty halves (rounded) an odd pre-penalty total; empty overrides every other signal", () => {
    const common = {
      stars: 0,
      pushedAt: daysAgo(900),
      primaryLanguage: "Go",
      description: "short",
      now: FIXED_NOW,
    };
    const nonFork = calculateRelevanceScore({ ...common, isFork: false, isEmpty: false });
    const fork = calculateRelevanceScore({ ...common, isFork: true, isEmpty: false });
    expect(nonFork).toBe(27); // 2 recency + 15 language + 10 description
    expect(fork).toBe(14); // Math.round(27 * 0.5)
    expect(
      calculateRelevanceScore({ ...common, stars: 99999, pushedAt: FIXED_NOW, isFork: false, isEmpty: true })
    ).toBe(0);
    expect(calculateRelevanceScore({ ...common, isFork: true, isEmpty: true })).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* B. syncUserRepositories against the in-memory DB (FR-02 sync)      */
/* ------------------------------------------------------------------ */
describe("QA TASK-02 B: syncUserRepositories (FR-02)", () => {
  it("TC-02-05 paginates owner repos (page 1,2), excludes private repos from the DB, and syncs public rows", async () => {
    const page1Public = makeApiRepo({ id: 201, name: "alpha", full_name: "nth236/alpha" });
    const page1Private = makeApiRepo({ id: 202, name: "secret", full_name: "nth236/secret", private: true });
    const page2Public = makeApiRepo({ id: 203, name: "beta", full_name: "nth236/beta" });
    const listForUser = vi
      .fn()
      .mockResolvedValueOnce({
        data: [page1Public, page1Private],
        headers: { link: '<https://api.github.com/user/repos?page=2>; rel="next"' },
      })
      .mockResolvedValueOnce({ data: [page2Public], headers: {} });
    const octokit = okOctokit({ listForUser });

    const result = await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      octokit,
      now: FIXED_NOW,
    });

    expect(listForUser).toHaveBeenCalledTimes(2);
    const firstCall = listForUser.mock.calls[0]?.[0] as Record<string, unknown>;
    const secondCall = listForUser.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(firstCall).toMatchObject({ username: "nth236", type: "owner", sort: "pushed", direction: "desc", per_page: 100, page: 1 });
    expect(secondCall).toMatchObject({ page: 2 });
    expect(result.syncedCount).toBe(2);
    expect(qaDb.rowsFor().map((r) => r.githubRepoId).sort()).toEqual([201, 203]);
    expect(qaDb.rowsFor()[0]?.lastCommitSha).toBe("abc1234deadbeef");
  });

  it("TC-02-06 size===0 repos are stored empty (sha '' score 0) without branch/language calls and list as isEmpty", async () => {
    const getBranch = vi.fn().mockResolvedValue({ data: { commit: { sha: "should-not-be-used" } } });
    const listLanguages = vi.fn().mockResolvedValue({ data: { TypeScript: 1 } });
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [makeApiRepo({ id: 301, name: "empty-one", size: 0 })],
        headers: {},
      }),
      getBranch,
      listLanguages,
    });

    await syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW });

    expect(getBranch).not.toHaveBeenCalled();
    expect(listLanguages).not.toHaveBeenCalled();
    const stored = qaDb.rowsFor().find((r) => r.githubRepoId === 301);
    expect(stored?.lastCommitSha).toBe("");
    expect(stored?.relevanceScore).toBe(0);

    const listed = await listUserRepositories("user_1");
    expect(listed.repositories[0]?.isEmpty).toBe(true);
    expect(listed.repositories[0]?.languages).toEqual({});
  });

  it("TC-02-07 HTTP 409 on branch HEAD stores an empty repo with sha '' and no languages", async () => {
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [makeApiRepo({ id: 401, name: "conflict-empty", size: 12 })],
        headers: {},
      }),
      getBranch: vi.fn().mockRejectedValue({ status: 409, message: "Git Repository is empty." }),
      listLanguages: vi.fn().mockResolvedValue({ data: { TypeScript: 500 } }),
    });

    await syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW });

    const stored = qaDb.rowsFor().find((r) => r.githubRepoId === 401);
    expect(stored?.lastCommitSha).toBe("");
    expect(stored?.relevanceScore).toBe(0);
    expect(stored?.languagesJson).toEqual({});
  });

  it("TC-02-08 404 'branch not found' stores empty, but a generic 404 aborts with zero DB writes and preserves existing rows", async () => {
    const notFoundBranch = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [makeApiRepo({ id: 501, name: "gone-branch" })],
        headers: {},
      }),
      getBranch: vi.fn().mockRejectedValue({ status: 404, message: "Branch not found" }),
    });
    await syncUserRepositories({ userId: "user_1", username: "nth236", octokit: notFoundBranch, now: FIXED_NOW });
    expect(qaDb.rowsFor().find((r) => r.githubRepoId === 501)?.lastCommitSha).toBe("");

    qaDb.reset();
    // pushedAt differs from the API payload below so the cache-reuse path cannot mask the branch error.
    qaDb.seedRepo({
      id: "seed_keep",
      githubRepoId: 502,
      lastCommitSha: "keep-me-sha",
      pushedAt: new Date("2026-11-01T10:00:00.000Z"),
    });
    const generic404 = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [makeApiRepo({ id: 502, name: "vanished" })],
        headers: {},
      }),
      getBranch: vi.fn().mockRejectedValue({ status: 404, message: "Not Found" }),
    });
    await expect(
      syncUserRepositories({ userId: "user_1", username: "nth236", octokit: generic404, now: FIXED_NOW })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(GithubUpstreamError);
      expect((error as GithubUpstreamError).statusCode).toBe(404);
      return true;
    });
    expect(qaDb.calls.upsert).toHaveLength(0);
    expect(qaDb.calls.deleteMany).toHaveLength(0);
    expect(qaDb.rowsFor().find((r) => r.githubRepoId === 502)?.lastCommitSha).toBe("keep-me-sha");
  });

  it("TC-02-09 a branch HTTP 500 aborts the whole sync before any upsert/delete (no partial writes)", async () => {
    // pushedAt differs from the API payload (2026-12-06) so the branch call is not cache-masked.
    qaDb.seedRepo({
      id: "seed_prev",
      githubRepoId: 601,
      lastCommitSha: "previous-sha",
      pushedAt: new Date("2026-11-01T10:00:00.000Z"),
    });
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [makeApiRepo({ id: 601, name: "flaky" }), makeApiRepo({ id: 602, name: "fine" })],
        headers: {},
      }),
      getBranch: vi.fn().mockImplementation(async ({ repo }: { repo: string }) => {
        if (repo === "flaky") throw { status: 500, message: "Internal Server Error" };
        return { data: { commit: { sha: "fine-sha" } } };
      }),
    });

    await expect(
      syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW })
    ).rejects.toBeInstanceOf(GithubUpstreamError);
    expect(qaDb.calls.upsert).toHaveLength(0);
    expect(qaDb.calls.deleteMany).toHaveLength(0);
    expect(qaDb.rowsFor().find((r) => r.githubRepoId === 601)?.lastCommitSha).toBe("previous-sha");
    expect(qaDb.rowsFor().find((r) => r.githubRepoId === 602)).toBeUndefined();
  });

  it("TC-02-10 pushedAt-unchanged repos reuse cached sha/languages (no refetch) but still refresh stars/description/score; changed pushedAt refetches", async () => {
    const cachedPushed = "2026-12-01T10:00:00.000Z";
    qaDb.seedRepo({
      id: "seed_cached",
      githubRepoId: 701,
      name: "cached-repo",
      lastCommitSha: "cached-sha-701",
      languagesJson: { Go: 4242 },
      pushedAt: new Date(cachedPushed),
      stars: 1,
      relevanceScore: 10,
    });
    qaDb.seedRepo({
      id: "seed_moved",
      githubRepoId: 702,
      name: "moved-repo",
      lastCommitSha: "old-sha-702",
      languagesJson: { Rust: 100 },
      pushedAt: new Date("2026-11-01T10:00:00.000Z"),
    });
    const getBranch = vi.fn().mockImplementation(async ({ repo }: { repo: string }) => ({
      data: { commit: { sha: repo === "moved-repo" ? "new-sha-702" : "unexpected-sha" } },
    }));
    const listLanguages = vi.fn().mockResolvedValue({ data: { Python: 777 } });
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [
          makeApiRepo({
            id: 701,
            name: "cached-repo",
            full_name: "nth236/cached-repo",
            pushed_at: cachedPushed,
            stargazers_count: 500,
            description: "Now a flagship repository with a long detailed description",
          }),
          makeApiRepo({
            id: 702,
            name: "moved-repo",
            full_name: "nth236/moved-repo",
            pushed_at: "2026-12-05T10:00:00.000Z",
          }),
        ],
        headers: {},
      }),
      getBranch,
      listLanguages,
    });

    await syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW });

    const branchRepos = getBranch.mock.calls.map((c) => (c[0] as { repo: string }).repo);
    expect(branchRepos).toEqual(["moved-repo"]);
    const languageRepos = listLanguages.mock.calls.map((c) => (c[0] as { repo: string }).repo);
    expect(languageRepos).toEqual(["moved-repo"]);

    const cached = qaDb.rowsFor().find((r) => r.githubRepoId === 701);
    expect(cached?.lastCommitSha).toBe("cached-sha-701");
    expect(cached?.languagesJson).toEqual({ Go: 4242 });
    expect(cached?.stars).toBe(500);
    expect(Number(cached?.relevanceScore)).toBeGreaterThan(10);

    const moved = qaDb.rowsFor().find((r) => r.githubRepoId === 702);
    expect(moved?.lastCommitSha).toBe("new-sha-702");
    expect(moved?.languagesJson).toEqual({ Python: 777 });
  });

  it("TC-02-11 uncapped sync deletes stale repos, but a capped sync (100-cap with next page) preserves them", async () => {
    qaDb.seedRepo({ id: "seed_stale", githubRepoId: 999 });
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({ data: [makeApiRepo({ id: 801 })], headers: {} }),
    });
    await syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW });
    expect(qaDb.rowsFor().map((r) => r.githubRepoId)).toEqual([801]);

    qaDb.reset();
    qaDb.seedRepo({ id: "seed_stale2", githubRepoId: 999 });
    const capped = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [
          makeApiRepo({ id: 802, name: "cap-a", full_name: "nth236/cap-a" }),
          makeApiRepo({ id: 803, name: "cap-b", full_name: "nth236/cap-b" }),
        ],
        headers: { link: '<https://api.github.com/user/repos?page=2>; rel="next"' },
      }),
    });
    const cappedResult = await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      maxRepos: 2,
      octokit: capped,
      now: FIXED_NOW,
    });
    expect(cappedResult.syncedCount).toBe(2);
    expect(qaDb.calls.deleteMany).toHaveLength(0);
    expect(qaDb.rowsFor().map((r) => r.githubRepoId).sort((a, b) => Number(a) - Number(b))).toEqual([802, 803, 999]);
  });

  it("TC-02-12 forks are synced into the DB (counted) but hidden from list(false) and shown by list(true)", async () => {
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [
          makeApiRepo({ id: 901, name: "mine" }),
          makeApiRepo({ id: 902, name: "forked", fork: true }),
        ],
        headers: {},
      }),
    });

    const synced = await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      includeForks: false,
      octokit,
      now: FIXED_NOW,
    });
    expect(synced.syncedCount).toBe(2);
    expect(qaDb.rowsFor().map((r) => r.githubRepoId).sort()).toEqual([901, 902]);

    const withoutForks = await listUserRepositories("user_1", { includeForks: false });
    expect(withoutForks.repositories.map((r) => r.githubRepoId)).toEqual([901]);

    const withForks = await listUserRepositories("user_1", { includeForks: true });
    expect(withForks.repositories.map((r) => r.githubRepoId).sort()).toEqual([901, 902]);
    expect(withForks.repositories.find((r) => r.githubRepoId === 902)?.isFork).toBe(true);
  });

  it("TC-02-13 default_branch null (size>0) is treated as empty without any branch/language fetch", async () => {
    const getBranch = vi.fn().mockResolvedValue({ data: { commit: { sha: "unused" } } });
    const listLanguages = vi.fn().mockResolvedValue({ data: {} });
    const octokit = okOctokit({
      listForUser: vi.fn().mockResolvedValue({
        data: [makeApiRepo({ id: 1005, name: "no-branch", default_branch: null, size: 900 })],
        headers: {},
      }),
      getBranch,
      listLanguages,
    });

    await syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW });

    expect(getBranch).not.toHaveBeenCalled();
    expect(listLanguages).not.toHaveBeenCalled();
    const stored = qaDb.rowsFor().find((r) => r.githubRepoId === 1005);
    expect(stored?.lastCommitSha).toBe("");
    expect(stored?.relevanceScore).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* C. GitHub error mapping: rate limit vs upstream (FR-02/NFR-04)     */
/* ------------------------------------------------------------------ */
describe("QA TASK-02 C: GitHub error mapping", () => {
  async function expectListError(errorValue: unknown): Promise<unknown> {
    const octokit = okOctokit({ listForUser: vi.fn().mockRejectedValue(errorValue) });
    try {
      await syncUserRepositories({ userId: "user_1", username: "nth236", octokit, now: FIXED_NOW });
    } catch (error) {
      return error;
    }
    throw new Error("syncUserRepositories should have thrown");
  }

  it("TC-02-14 HTTP 403 with remaining quota and a generic message is an upstream error, not a rate limit", async () => {
    const error = await expectListError({
      status: 403,
      message: "Forbidden",
      response: { status: 403, headers: { "x-ratelimit-remaining": "5" } },
    });
    expect(error).toBeInstanceOf(GithubUpstreamError);
    expect(error).not.toBeInstanceOf(GithubRateLimitError);
  });

  it("TC-02-15 rate-limit detection is header-case-insensitive, works from message alone, and reset wins over retry-after", async () => {
    const resetEpoch = Math.floor(FIXED_NOW.getTime() / 1000) + 600;
    const byRemaining = await expectListError({
      status: 403,
      message: "Forbidden",
      response: {
        status: 403,
        headers: {
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(resetEpoch),
          "Retry-After": "30",
        },
      },
    });
    expect(byRemaining).toBeInstanceOf(GithubRateLimitError);
    const rateErr = byRemaining as GithubRateLimitError;
    expect(rateErr.resetAt).toBe(new Date(resetEpoch * 1000).toISOString());
    expect(rateErr.retryAfterSeconds).toBe(600); // reset-derived wins over retry-after: 30

    const byMessage = await expectListError({ status: 403, message: "API rate limit exceeded for user ID 1" });
    expect(byMessage).toBeInstanceOf(GithubRateLimitError);
    expect((byMessage as GithubRateLimitError).resetAt).toBeNull();
    expect((byMessage as GithubRateLimitError).retryAfterSeconds).toBeNull();
  });

  it("TC-02-16 HTTP 429 carried only on response.status with retry-after derives resetAt from now", async () => {
    const error = await expectListError({
      message: "Too Many Requests",
      response: { status: 429, headers: { "retry-after": "120" } },
    });
    expect(error).toBeInstanceOf(GithubRateLimitError);
    const rateErr = error as GithubRateLimitError;
    expect(rateErr.statusCode).toBe(429);
    expect(rateErr.retryAfterSeconds).toBe(120);
    expect(rateErr.resetAt).toBe(new Date(FIXED_NOW.getTime() + 120_000).toISOString());
  });

  it("TC-02-17 language-endpoint 503 degrades to {} while a language-endpoint rate limit aborts before writes", async () => {
    const tolerant = okOctokit({ listLanguages: vi.fn().mockRejectedValue({ status: 503, message: "Service Unavailable" }) });
    const tolerantResult = await syncUserRepositories({
      userId: "user_1",
      username: "nth236",
      octokit: tolerant,
      now: FIXED_NOW,
    });
    expect(tolerantResult.syncedCount).toBe(1);
    expect(qaDb.rowsFor()[0]?.languagesJson).toEqual({});
    expect(qaDb.rowsFor()[0]?.lastCommitSha).toBe("abc1234deadbeef");

    qaDb.reset();
    const limited = okOctokit({
      listLanguages: vi.fn().mockRejectedValue({
        status: 429,
        message: "Secondary rate limit",
        response: { status: 429, headers: { "retry-after": "45" } },
      }),
    });
    await expect(
      syncUserRepositories({ userId: "user_1", username: "nth236", octokit: limited, now: FIXED_NOW })
    ).rejects.toBeInstanceOf(GithubRateLimitError);
    expect(qaDb.calls.upsert).toHaveLength(0);
  });

  it("TC-02-18 a non-Error throw from Octokit maps to GithubUpstreamError with null statusCode (no crash in mapper)", async () => {
    const error = await expectListError("boom-string-failure");
    expect(error).toBeInstanceOf(GithubUpstreamError);
    expect((error as GithubUpstreamError).statusCode).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* D. listUserRepositories serialization (FR-02 read path)            */
/* ------------------------------------------------------------------ */
describe("QA TASK-02 D: listUserRepositories", () => {
  it("TC-02-19 orders by relevanceScore desc then pushedAt desc, passes the exact Prisma args, and returns only the newest analysis", async () => {
    qaDb.seedRepo({ id: "r_old_low", githubRepoId: 1101, relevanceScore: 50, pushedAt: new Date("2026-12-01T00:00:00.000Z") });
    qaDb.seedRepo({ id: "r_top_old", githubRepoId: 1102, relevanceScore: 90, pushedAt: new Date("2026-11-01T00:00:00.000Z") });
    qaDb.seedRepo({ id: "r_top_new", githubRepoId: 1103, relevanceScore: 90, pushedAt: new Date("2026-12-07T00:00:00.000Z") });
    qaDb.seedAnalysis({ id: "an_old", repositoryId: "r_top_new", providerUsed: "GEMINI", createdAt: new Date("2026-12-01T00:00:00.000Z") });
    qaDb.seedAnalysis({ id: "an_new", repositoryId: "r_top_new", providerUsed: "GROQ", createdAt: new Date("2026-12-07T00:00:00.000Z") });

    const result = await listUserRepositories("user_1");

    expect(result.repositories.map((r) => r.githubRepoId)).toEqual([1103, 1102, 1101]);
    expect(result.repositories[0]?.latestAnalysis).toMatchObject({ id: "an_new", providerUsed: "GROQ" });
    expect(result.repositories[1]?.latestAnalysis).toBeNull();

    const lastCall = qaDb.calls.findMany.at(-1) as Record<string, unknown>;
    expect(lastCall.where).toEqual({ userId: "user_1", isFork: false });
    expect(lastCall.orderBy).toEqual([{ relevanceScore: "desc" }, { pushedAt: "desc" }]);
    const analysisArgs = (lastCall.include as Record<string, unknown>).analyses as Record<string, unknown>;
    expect(analysisArgs.take).toBe(1);
    expect(analysisArgs.orderBy).toEqual({ createdAt: "desc" });
  });

  it("TC-02-20 corrupted languagesJson values (null/array/string/negative/non-numeric/NaN/Infinity) sanitize to finite non-negative entries", async () => {
    qaDb.seedRepo({ id: "l1", githubRepoId: 1201, languagesJson: null });
    qaDb.seedRepo({ id: "l2", githubRepoId: 1202, languagesJson: [] });
    qaDb.seedRepo({ id: "l3", githubRepoId: 1203, languagesJson: "junk" });
    qaDb.seedRepo({
      id: "l4",
      githubRepoId: 1204,
      languagesJson: {
        TypeScript: 100,
        Go: -5,
        Python: "900",
        Rust: Number.NaN,
        Java: Number.POSITIVE_INFINITY,
        Kotlin: 0,
      },
    });

    const result = await listUserRepositories("user_1", { includeForks: true });
    const byId = new Map(result.repositories.map((r) => [r.githubRepoId, r.languages]));
    expect(byId.get(1201)).toEqual({});
    expect(byId.get(1202)).toEqual({});
    expect(byId.get(1203)).toEqual({});
    expect(byId.get(1204)).toEqual({ TypeScript: 100, Kotlin: 0 });
  });

  it("TC-02-21 lastSyncedAt is the max syncedAt across returned rows and null for an empty list", async () => {
    qaDb.seedRepo({ id: "s1", githubRepoId: 1301, syncedAt: new Date("2026-12-05T00:00:00.000Z") });
    qaDb.seedRepo({ id: "s2", githubRepoId: 1302, syncedAt: new Date("2026-12-08T09:30:00.000Z") });

    const result = await listUserRepositories("user_1");
    expect(result.lastSyncedAt).toBe("2026-12-08T09:30:00.000Z");

    const empty = await listUserRepositories("user_with_no_repos");
    expect(empty.repositories).toEqual([]);
    expect(empty.lastSyncedAt).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* E. /api/repos route contract (AGENTS.md §3, FR-02, NFR-04)         */
/* ------------------------------------------------------------------ */
describe("QA TASK-02 E: /api/repos route", () => {
  const originalSecret = process.env.AUTH_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;

  function authed() {
    return {
      session: {
        user: { id: "user_1", username: "nth236", name: "Alpha", email: "a@b.co", image: null },
        expires: "2027-01-01T00:00:00.000Z",
      },
      response: null,
    };
  }
  function unauthed() {
    return {
      session: null,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  beforeEach(() => {
    routeMock.enabled = true;
    delete process.env.AUTH_SECRET;
  });

  afterEach(() => {
    routeMock.enabled = false;
    if (originalSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalSecret;
    (process.env as Record<string, string | undefined>)["NODE_ENV"] = originalNodeEnv;
  });

  it("TC-02-22 GET authenticates before query validation: unauthenticated + invalid query is 401 and never touches the service", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(unauthed());
    const res = await GET(new NextRequest("http://localhost:3000/api/repos?includeForks=banana"));
    expect(res.status).toBe(401);
    expect(routeMock.list).not.toHaveBeenCalled();
  });

  it("TC-02-23 GET rejects includeForks values other than true/false (empty, TRUE, 1, yes) with 400", async () => {
    for (const value of ["", "TRUE", "1", "yes"]) {
      routeMock.requireAuth.mockResolvedValueOnce(authed());
      const res = await GET(
        new NextRequest(`http://localhost:3000/api/repos?includeForks=${value}`)
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(routeMock.list).not.toHaveBeenCalled();
  });

  it("TC-02-24 GET passes explicit includeForks=false through, returns the payload verbatim with no-store", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.list.mockResolvedValueOnce({ repositories: [{ id: "r1" }], lastSyncedAt: null });
    const res = await GET(new NextRequest("http://localhost:3000/api/repos?includeForks=false"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(routeMock.list).toHaveBeenCalledWith("user_1", { includeForks: false });
    expect(await res.json()).toEqual({ repositories: [{ id: "r1" }], lastSyncedAt: null });
  });

  it("TC-02-25 GET masks unexpected service failures as a generic 500 without leaking the internal message", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.list.mockRejectedValueOnce(new Error("postgres relation secret_table does not exist"));
    const res = await GET(new NextRequest("http://localhost:3000/api/repos"));
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body).toEqual({ error: "Failed to load repositories." });
    expect(JSON.stringify(body)).not.toContain("secret_table");
  });

  it("TC-02-26 POST rejects an invalid includeForks query value with 400 before syncing", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    const res = await POST(
      new NextRequest("http://localhost:3000/api/repos?includeForks=banana", {
        method: "POST",
        body: JSON.stringify({ includeForks: true }),
      })
    );
    expect(res.status).toBe(400);
    expect(routeMock.sync).not.toHaveBeenCalled();
  });

  it("TC-02-27 POST body schema is strict: extra fields, arrays and null bodies are 400 and never reach sync", async () => {
    for (const body of [JSON.stringify({ includeForks: true, evil: 1 }), "[]", "null", '"text"']) {
      routeMock.requireAuth.mockResolvedValueOnce(authed());
      const res = await POST(
        new NextRequest("http://localhost:3000/api/repos", { method: "POST", body })
      );
      expect(res.status).toBe(400);
    }
    expect(routeMock.sync).not.toHaveBeenCalled();
  });

  it("TC-02-28 POST includeForks precedence: body beats query, query applies for empty body, whitespace body defaults to false", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockResolvedValueOnce({ syncedCount: 0, repositories: [], syncedAt: "2026-12-08T00:00:00.000Z" });
    const byBody = await POST(
      new NextRequest("http://localhost:3000/api/repos?includeForks=false", {
        method: "POST",
        body: JSON.stringify({ includeForks: true }),
      })
    );
    expect(byBody.status).toBe(200);
    expect(routeMock.sync).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeForks: true, accessToken: undefined })
    );

    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockResolvedValueOnce({ syncedCount: 0, repositories: [], syncedAt: "2026-12-08T00:00:00.000Z" });
    const byQuery = await POST(
      new NextRequest("http://localhost:3000/api/repos?includeForks=true", { method: "POST" })
    );
    expect(byQuery.status).toBe(200);
    expect(routeMock.sync).toHaveBeenLastCalledWith(expect.objectContaining({ includeForks: true }));

    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockResolvedValueOnce({ syncedCount: 0, repositories: [], syncedAt: "2026-12-08T00:00:00.000Z" });
    const whitespace = await POST(
      new NextRequest("http://localhost:3000/api/repos", { method: "POST", body: "   " })
    );
    expect(whitespace.status).toBe(200);
    expect(routeMock.sync).toHaveBeenLastCalledWith(expect.objectContaining({ includeForks: false }));
  });

  it("TC-02-29 POST in production reads the secure JWT cookie via getToken and the token reaches neither the response nor logs", async () => {
    process.env.AUTH_SECRET = "qa-prod-secret";
    (process.env as Record<string, string | undefined>)["NODE_ENV"] = "production";
    const infoSpy = vi.mocked(logger.info);
    const warnSpy = vi.mocked(logger.warn);
    const errorSpy = vi.mocked(logger.error);
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.getToken.mockResolvedValueOnce({ accessToken: "prod-oauth-token-xyz" });
    routeMock.sync.mockResolvedValueOnce({ syncedCount: 1, repositories: [{ id: "r1" }], syncedAt: "2026-12-08T00:00:00.000Z" });

    const req = new NextRequest("http://localhost:3000/api/repos", { method: "POST" });
    const res = await POST(req);
    const bodyText = JSON.stringify(await res.json());

    expect(res.status).toBe(200);
    expect(routeMock.getToken).toHaveBeenCalledWith(
      expect.objectContaining({
        req,
        secret: "qa-prod-secret",
        cookieName: "__Secure-authjs.session-token",
        secureCookie: true,
      })
    );
    expect(routeMock.sync).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: "prod-oauth-token-xyz", username: "nth236" })
    );
    expect(bodyText).not.toContain("prod-oauth-token-xyz");
    const logged = JSON.stringify([infoSpy.mock.calls, warnSpy.mock.calls, errorSpy.mock.calls]);
    expect(logged).not.toContain("prod-oauth-token-xyz");
  });

  it("TC-02-30 POST falls back to an undefined token for whitespace JWT accessToken, and never calls getToken without AUTH_SECRET", async () => {
    process.env.AUTH_SECRET = "qa-secret";
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.getToken.mockResolvedValueOnce({ accessToken: "   " });
    routeMock.sync.mockResolvedValueOnce({ syncedCount: 0, repositories: [], syncedAt: "2026-12-08T00:00:00.000Z" });
    const whitespaceRes = await POST(new NextRequest("http://localhost:3000/api/repos", { method: "POST" }));
    expect(whitespaceRes.status).toBe(200);
    expect(routeMock.sync).toHaveBeenCalledWith(expect.objectContaining({ accessToken: undefined }));

    vi.clearAllMocks();
    routeMock.enabled = true;
    delete process.env.AUTH_SECRET;
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockResolvedValueOnce({ syncedCount: 0, repositories: [], syncedAt: "2026-12-08T00:00:00.000Z" });
    const noSecretRes = await POST(new NextRequest("http://localhost:3000/api/repos", { method: "POST" }));
    expect(noSecretRes.status).toBe(200);
    expect(routeMock.getToken).not.toHaveBeenCalled();
    expect(routeMock.sync).toHaveBeenCalledWith(expect.objectContaining({ accessToken: undefined }));
  });

  it("TC-02-31 POST maps a headerless rate-limit error to 429 with nulls and no Retry-After header", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockRejectedValueOnce(
      new GithubRateLimitError({ statusCode: 429, resetAt: null, retryAfterSeconds: null })
    );
    const res = await POST(new NextRequest("http://localhost:3000/api/repos", { method: "POST" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeNull();
    expect(await res.json()).toEqual({
      error: "GitHub API rate limit exceeded. Please try again shortly.",
      resetAt: null,
      retryAfterSeconds: null,
    });
  });

  it("TC-02-32 POST upstream errors surface only their safe message (502, no stack); unexpected errors are fully masked", async () => {
    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockRejectedValueOnce(new GithubUpstreamError("Failed to fetch repositories from GitHub.", 503));
    const upstream = await POST(new NextRequest("http://localhost:3000/api/repos", { method: "POST" }));
    const upstreamBody = (await upstream.json()) as Record<string, unknown>;
    expect(upstream.status).toBe(502);
    expect(upstreamBody).toEqual({ error: "Failed to fetch repositories from GitHub." });
    expect("stack" in upstreamBody).toBe(false);

    routeMock.requireAuth.mockResolvedValueOnce(authed());
    routeMock.sync.mockRejectedValueOnce(new Error("connect ECONNREFUSED db.internal:5432 token=seeded-secret"));
    const unexpected = await POST(new NextRequest("http://localhost:3000/api/repos", { method: "POST" }));
    const unexpectedText = JSON.stringify(await unexpected.json());
    expect(unexpected.status).toBe(502);
    expect(unexpectedText).toContain("Failed to synchronize repositories from GitHub.");
    expect(unexpectedText).not.toContain("seeded-secret");
    expect(unexpectedText).not.toContain("ECONNREFUSED");
  });
});

/* ------------------------------------------------------------------ */
/* F. Dashboard UI helpers, SSR markup and static contracts           */
/*    (interactive browser checks are MANUAL CHECK REQUIRED)          */
/* ------------------------------------------------------------------ */
describe("QA TASK-02 F: dashboard helpers & SSR contracts", () => {
  it("TC-02-33 formatRelativeTime covers every bucket boundary, future dates and invalid input", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
    expect(formatRelativeTime(null, now)).toBe("Never");
    expect(formatRelativeTime("not-a-date", now)).toBe("Unknown");
    expect(formatRelativeTime(ago(0), now)).toBe("just now");
    expect(formatRelativeTime(ago(59_000), now)).toBe("just now");
    expect(formatRelativeTime(ago(60_000), now)).toBe("1 min ago");
    expect(formatRelativeTime(ago(59 * 60_000), now)).toBe("59 mins ago");
    expect(formatRelativeTime(ago(60 * 60_000), now)).toBe("1h ago");
    expect(formatRelativeTime(ago(23 * 3_600_000), now)).toBe("23h ago");
    expect(formatRelativeTime(ago(24 * 3_600_000), now)).toBe("1d ago");
    expect(formatRelativeTime(ago(6 * 86_400_000), now)).toBe("6d ago");
    expect(formatRelativeTime(ago(7 * 86_400_000), now)).toBe("1w ago");
    expect(formatRelativeTime(ago(29 * 86_400_000), now)).toBe("4w ago");
    expect(formatRelativeTime(ago(30 * 86_400_000), now)).toBe("1mo ago");
    expect(formatRelativeTime(ago(364 * 86_400_000), now)).toBe("12mo ago");
    expect(formatRelativeTime(ago(365 * 86_400_000), now)).toBe("1y ago");
    expect(formatRelativeTime(ago(730 * 86_400_000), now)).toBe("2y ago");
    expect(formatRelativeTime(new Date(now.getTime() + 3_600_000).toISOString(), now)).toBe("just now");
  });

  it("TC-02-34 getShortSha trims, prefixes '#' and truncates to 7 chars (empty stays empty)", () => {
    expect(getShortSha("")).toBe("");
    expect(getShortSha("   ")).toBe("");
    expect(getShortSha("abc")).toBe("#abc");
    expect(getShortSha("a4f8c12")).toBe("#a4f8c12");
    expect(getShortSha("  a4f8c1299999999  ")).toBe("#a4f8c12");
  });

  it("TC-02-35 getLanguageDotClass is case-insensitive, handles null/empty, and defaults unknown languages", () => {
    expect(getLanguageDotClass(null)).toBe("bg-light-outline-strong");
    expect(getLanguageDotClass("")).toBe("bg-light-outline-strong");
    expect(getLanguageDotClass("TypeScript")).toBe("bg-light-primary");
    expect(getLanguageDotClass("PYTHON")).toBe("bg-amber-warning");
    expect(getLanguageDotClass("Go")).toBe("bg-emerald-success");
    expect(getLanguageDotClass("CSS")).toBe("bg-cyan-accent");
    expect(getLanguageDotClass("Zig")).toBe("bg-electric-indigo");
  });

  it("TC-02-36 RepoCard SSR renders provider badges (Gemini/Groq/Rule Fallback), FAILED as Not Analyzed, rounded score and 7-char SHA", () => {
    const onToggle = vi.fn();
    const render = (repo: DashboardRepository) =>
      renderToStaticMarkup(React.createElement(RepoCard, { repository: repo, isSelected: false, isLimitReached: false, onToggleSelect: onToggle }));

    const gemini = render(
      makeDashboardRepo({
        latestAnalysis: { id: "a1", commitSha: "a4f8c1299", providerUsed: "GEMINI", status: "COMPLETED", createdAt: "2026-12-08T00:00:00.000Z" },
      })
    );
    expect(gemini).toContain("Cached · Gemini");
    expect(gemini).toContain("Score 88"); // 87.6 rounds to 88
    expect(gemini).toContain("#a4f8c12");
    expect(gemini).toContain("nth236/repo-one");

    const groq = render(
      makeDashboardRepo({
        latestAnalysis: { id: "a2", commitSha: "a4f8c1299", providerUsed: "GROQ", status: "COMPLETED", createdAt: "2026-12-08T00:00:00.000Z" },
      })
    );
    expect(groq).toContain("Groq");
    expect(groq).not.toContain("Cached · Gemini");

    const rule = render(
      makeDashboardRepo({
        latestAnalysis: { id: "a3", commitSha: "a4f8c1299", providerUsed: "RULE_FALLBACK", status: "COMPLETED", createdAt: "2026-12-08T00:00:00.000Z" },
      })
    );
    expect(rule).toContain("Rule Fallback");

    const failed = render(
      makeDashboardRepo({
        latestAnalysis: { id: "a4", commitSha: "a4f8c1299", providerUsed: "GEMINI", status: "FAILED", createdAt: "2026-12-08T00:00:00.000Z" },
      })
    );
    expect(failed).toContain("Not Analyzed");
    expect(failed).not.toContain("Cached · Gemini");
  });

  it("TC-02-37 RepoCard SSR disables empty-repo cards entirely and enforces the 6-selection limit only on unselected cards", () => {
    const onToggle = vi.fn();
    const empty = renderToStaticMarkup(
      React.createElement(RepoCard, {
        repository: makeDashboardRepo({ lastCommitSha: "", isEmpty: true }),
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: onToggle,
      })
    );
    expect(empty).toContain("Empty repository");
    expect(empty).toContain('disabled=""');
    expect(empty).not.toContain("Score");

    const atLimitSelected = renderToStaticMarkup(
      React.createElement(RepoCard, { repository: makeDashboardRepo(), isSelected: true, isLimitReached: true, onToggleSelect: onToggle })
    );
    expect(atLimitSelected).not.toContain('disabled=""');

    const atLimitUnselected = renderToStaticMarkup(
      React.createElement(RepoCard, { repository: makeDashboardRepo(), isSelected: false, isLimitReached: true, onToggleSelect: onToggle })
    );
    expect(atLimitUnselected).toContain('disabled=""');
  });

  it("TC-02-38 RepoDashboardClient SSR with zero repos shows the sync CTA empty state and no sticky selection bar", () => {
    const html = renderToStaticMarkup(
      React.createElement(RepoDashboardClient, {
        initialRepositories: [],
        initialLastSyncedAt: null,
        username: "nth236",
      })
    );
    expect(html).toContain("No repositories synced yet");
    expect(html).toContain("Sync GitHub Repositories");
    expect(html).toContain("Not synced yet");
    expect(html).not.toContain("of 6 repositories selected");
    expect(html).not.toContain("Analyze Selected with AI");
  });

  it("TC-02-39 RepoDashboardClient SSR initial workbench: search, fork switch off, sort options, status pills, no sticky bar before selection", () => {
    const html = renderToStaticMarkup(
      React.createElement(RepoDashboardClient, {
        initialRepositories: [makeDashboardRepo()],
        initialLastSyncedAt: new Date().toISOString(),
        username: "nth236",
      })
    );
    expect(html).toContain("Your GitHub Repositories");
    expect(html).toContain("Last synced");
    expect(html).toContain('placeholder="Search repositories..."');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Sort by: Relevance Score");
    expect(html).toContain("Sort by: Recently Updated");
    expect(html).toContain("Sort by: Stars");
    expect(html).toContain("Not Analyzed");
    expect(html).not.toContain("of 6 repositories selected");
  });

  it("TC-02-40 static contracts: INDEX.md conversion rules, server-only token handling, sticky-bar token, schema and dependency pins", () => {
    const client = readProjectFile("src/components/dashboard/RepoDashboardClient.tsx");
    const card = readProjectFile("src/components/dashboard/RepoCard.tsx");
    const page = readProjectFile("src/app/dashboard/page.tsx");
    const route = readProjectFile("src/app/api/repos/route.ts");
    const tailwind = readProjectFile("tailwind.config.ts");
    const schema = readProjectFile("prisma/schema.prisma");
    const pkg = JSON.parse(readProjectFile("package.json")) as { dependencies: Record<string, string> };

    for (const source of [client, card]) {
      expect(source).toContain('from "lucide-react"');
      expect(source).not.toContain("cdn.tailwindcss.com");
      expect(source).not.toContain("material-symbols-outlined");
      expect(source).not.toContain("@minhnguyen");
      expect(source).not.toContain("accessToken");
    }
    // 6-repo cap + search/sort/filter wiring in the client workbench.
    expect(client).toContain("prev.length >= MAX_SELECTED_REPOS");
    expect(client).toContain("repo.description");
    expect(client).toContain("repo.primaryLanguage");
    expect(card).toContain("Empty repository");
    expect(card).toContain("Cached · Gemini");

    // Dashboard page is a DB-cached SSR loader: no GitHub calls on repeat loads.
    expect(page).toContain("listUserRepositories");
    expect(page).toContain("includeForks: false");
    expect(page).toContain('redirect("/")');
    expect(page).not.toContain("syncUserRepositories");
    expect(page).not.toContain("@octokit/rest");
    expect(page).not.toContain("fetch(");

    // Token is resolved server-side only.
    expect(route).toContain('from "next-auth/jwt"');
    expect(route).not.toContain("console.");

    // Sticky dark bar token (#0F172A per TASK-02 prompt / Stitch 02).
    expect(tailwind).toContain('"light-secondary": "#0F172A"');

    // Schema drift guard for FR-02 / DIAGRAM Diagram 3.
    expect(schema.match(/model \w+ \{/g)).toHaveLength(5);
    expect(schema).toContain("@@unique([userId, githubRepoId])");
    expect(schema).toContain("@@index([userId, relevanceScore])");
    expect(schema).toMatch(/languagesJson\s+Json\s+@default\("\{\}"\)/);
    expect(schema).toMatch(/relevanceScore\s+Float\s+@default\(0\)/);
    expect(schema).toMatch(/lastCommitSha\s+String/);

    // Watchlist pins (AGENTS.md §6).
    expect(pkg.dependencies["next"]).toMatch(/^\^15\.5\./);
    expect(pkg.dependencies["zod"]).toBe("^4.6.7");
    expect(pkg.dependencies["next-auth"]).toBe("^5.0.0-beta.32");
    expect(pkg.dependencies["@octokit/rest"]).toMatch(/^\^22\./);
  });

  it("TC-02-41 fork-toggle failure reverts showForks (BUG-02-01 regression): no optimistic commit, restore on !ok and catch, commit only on success", () => {
    const client = readProjectFile("src/components/dashboard/RepoDashboardClient.tsx");
    const fnStart = client.indexOf("async function handleToggleForks()");
    expect(fnStart).toBeGreaterThan(-1);
    const fnEnd = client.indexOf("function handleToggleSelect", fnStart);
    expect(fnEnd).toBeGreaterThan(fnStart);
    const fn = client.slice(fnStart, fnEnd);

    expect(fn).toContain("const previousShowForks = showForks;");
    expect(fn).toContain("const nextShowForks = !previousShowForks;");

    const fetchIdx = fn.indexOf("await fetch(");
    const commitIdx = fn.indexOf("setShowForks(nextShowForks)");
    const jsonIdx = fn.indexOf("await response.json()");
    expect(fetchIdx).toBeGreaterThan(-1);
    expect(jsonIdx).toBeGreaterThan(fetchIdx);
    // Exactly one commit to the next value, and only after a successful
    // response has been parsed — never optimistically before the fetch.
    expect(fn.match(/setShowForks\(nextShowForks\)/g)).toHaveLength(1);
    expect(commitIdx).toBeGreaterThan(jsonIdx);
    expect(commitIdx).toBeGreaterThan(fetchIdx);
    expect(fn.slice(0, fetchIdx)).not.toContain("setShowForks(");

    // Both failure paths restore the previous value.
    expect(fn.match(/setShowForks\(previousShowForks\)/g)).toHaveLength(2);
    expect(fn).toContain("if (!response.ok) {\n        setShowForks(previousShowForks);");
    expect(fn).toContain("} catch {\n      setShowForks(previousShowForks);");

    // Fork-selection pruning stays on the success path, after the commit.
    expect(fn.indexOf("setSelectedIds")).toBeGreaterThan(commitIdx);
    expect(fn).toContain("if (!nextShowForks) {");

    // Loading affordance added with the fix (59b9217).
    expect(client).toContain("aria-busy={isLoadingForks}");
    expect(client).toContain("disabled={isLoadingForks}");
  });
});
