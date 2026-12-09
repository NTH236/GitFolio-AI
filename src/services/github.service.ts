import { Octokit } from "@octokit/rest";
import type { AnalysisProvider, AnalysisStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export const MAX_SYNC_REPOS = 100;
export const DEFAULT_SYNC_CONCURRENCY = 6;
export const MAX_SELECTED_REPOS = 6;

export interface GithubApiRepo {
  id: number;
  name: string;
  full_name: string;
  description?: string | null;
  html_url: string;
  default_branch?: string | null;
  language?: string | null;
  stargazers_count?: number | null;
  fork?: boolean | null;
  size?: number | null;
  private?: boolean | null;
  pushed_at?: string | null;
  updated_at?: string | null;
  owner?: {
    login?: string | null;
  } | null;
}

export interface GithubOctokitClient {
  repos: {
    listForUser: (params: {
      username: string;
      type?: "all" | "owner" | "member";
      sort?: "created" | "updated" | "pushed" | "full_name";
      direction?: "asc" | "desc";
      per_page?: number;
      page?: number;
    }) => Promise<{
      data: GithubApiRepo[];
      headers?: Record<string, string | number | undefined>;
    }>;
    getBranch: (params: {
      owner: string;
      repo: string;
      branch: string;
    }) => Promise<{
      data: {
        commit?: {
          sha?: string;
        };
      };
    }>;
    listLanguages: (params: {
      owner: string;
      repo: string;
    }) => Promise<{
      data: Record<string, number>;
    }>;
  };
}

export interface RepositoryAnalysisSummary {
  id: string;
  commitSha: string;
  providerUsed: AnalysisProvider;
  status: AnalysisStatus;
  createdAt: string;
}

export interface DashboardRepository {
  id: string;
  githubRepoId: number;
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  defaultBranch: string;
  lastCommitSha: string;
  primaryLanguage: string | null;
  languages: Record<string, number>;
  stars: number;
  isFork: boolean;
  isEmpty: boolean;
  relevanceScore: number;
  pushedAt: string;
  syncedAt: string;
  latestAnalysis: RepositoryAnalysisSummary | null;
}

export interface RelevanceScoreInput {
  stars: number;
  pushedAt: Date | string;
  primaryLanguage: string | null;
  description: string | null;
  isFork: boolean;
  isEmpty: boolean;
  now?: Date;
}

export interface SyncUserRepositoriesParams {
  userId: string;
  username: string;
  accessToken?: string;
  includeForks?: boolean;
  maxRepos?: number;
  concurrency?: number;
  octokit?: GithubOctokitClient;
  now?: Date;
}

export interface SyncUserRepositoriesResult {
  syncedCount: number;
  repositories: DashboardRepository[];
  syncedAt: string;
}

export interface ListUserRepositoriesResult {
  repositories: DashboardRepository[];
  lastSyncedAt: string | null;
}

export class GithubRateLimitError extends Error {
  readonly statusCode: number;
  readonly resetAt: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(options: {
    statusCode: number;
    resetAt: string | null;
    retryAfterSeconds: number | null;
    message?: string;
  }) {
    super(
      options.message ??
        (options.resetAt
          ? `GitHub API rate limit exceeded. Try again after ${options.resetAt}.`
          : "GitHub API rate limit exceeded. Please try again shortly.")
    );
    this.name = "GithubRateLimitError";
    this.statusCode = options.statusCode;
    this.resetAt = options.resetAt;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export class GithubUpstreamError extends Error {
  readonly statusCode: number | null;

  constructor(message: string, statusCode: number | null = null) {
    super(message);
    this.name = "GithubUpstreamError";
    this.statusCode = statusCode;
  }
}

interface RawHttpError {
  status?: unknown;
  message?: unknown;
  response?: {
    status?: unknown;
    headers?: Record<string, string | number | undefined>;
  };
}

function getErrorStatus(error: unknown): number | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const err = error as RawHttpError;
  if (typeof err.status === "number") {
    return err.status;
  }
  if (typeof err.response?.status === "number") {
    return err.response.status;
  }
  return null;
}

function getHeaderCaseInsensitive(
  headers: Record<string, string | number | undefined> | undefined,
  headerName: string
): string | null {
  if (!headers) {
    return null;
  }
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target && value !== undefined) {
      return String(value);
    }
  }
  return null;
}

function toRateLimitErrorIfApplicable(error: unknown, nowMs: number): GithubRateLimitError | null {
  if (error instanceof GithubRateLimitError) {
    return error;
  }

  const status = getErrorStatus(error);
  if (status !== 403 && status !== 429) {
    return null;
  }

  const raw = error as RawHttpError;
  const headers = raw.response?.headers;
  const remaining = getHeaderCaseInsensitive(headers, "x-ratelimit-remaining");
  const message = typeof raw.message === "string" ? raw.message : "";
  const isRateLimit =
    status === 429 || remaining === "0" || /rate\s*limit|secondary rate/i.test(message);

  if (!isRateLimit) {
    return null;
  }

  const resetRaw = getHeaderCaseInsensitive(headers, "x-ratelimit-reset");
  const retryAfterRaw = getHeaderCaseInsensitive(headers, "retry-after");

  let resetAt: string | null = null;
  let retryAfterSeconds: number | null = null;

  if (resetRaw && /^\d+$/.test(resetRaw.trim())) {
    const resetEpochMs = Number(resetRaw.trim()) * 1000;
    resetAt = new Date(resetEpochMs).toISOString();
    retryAfterSeconds = Math.max(1, Math.ceil((resetEpochMs - nowMs) / 1000));
  } else if (retryAfterRaw && /^\d+$/.test(retryAfterRaw.trim())) {
    retryAfterSeconds = Math.max(1, Number(retryAfterRaw.trim()));
    resetAt = new Date(nowMs + retryAfterSeconds * 1000).toISOString();
  }

  return new GithubRateLimitError({
    statusCode: status,
    resetAt,
    retryAfterSeconds,
  });
}

function isEmptyRepositoryHttpError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === 409) {
    return true;
  }
  if (status === 404) {
    const raw = error as RawHttpError;
    const message = typeof raw.message === "string" ? raw.message : "";
    return /branch not found|git repository is empty/i.test(message);
  }
  return false;
}

export function createOctokitClient(accessToken?: string): GithubOctokitClient {
  const octokit = new Octokit(accessToken ? { auth: accessToken } : {});
  return octokit as unknown as GithubOctokitClient;
}

export function calculateRelevanceScore(input: RelevanceScoreInput): number {
  if (input.isEmpty) {
    return 0;
  }

  const stars = Number.isFinite(input.stars) ? Math.max(0, input.stars) : 0;
  const starScore = stars > 0 ? Math.min(35, Math.round(Math.log10(stars + 1) * 16)) : 0;

  const nowMs = (input.now ?? new Date()).getTime();
  const pushedDate = input.pushedAt instanceof Date ? input.pushedAt : new Date(input.pushedAt);
  const pushedMs = Number.isNaN(pushedDate.getTime()) ? 0 : pushedDate.getTime();
  const daysSincePush = Math.max(0, (nowMs - pushedMs) / 86_400_000);

  let recencyScore = 2;
  if (daysSincePush <= 7) {
    recencyScore = 35;
  } else if (daysSincePush <= 30) {
    recencyScore = 30;
  } else if (daysSincePush <= 90) {
    recencyScore = 24;
  } else if (daysSincePush <= 180) {
    recencyScore = 18;
  } else if (daysSincePush <= 365) {
    recencyScore = 12;
  } else if (daysSincePush <= 730) {
    recencyScore = 6;
  }

  const languageScore =
    typeof input.primaryLanguage === "string" && input.primaryLanguage.trim().length > 0 ? 15 : 0;

  const trimmedDescription =
    typeof input.description === "string" ? input.description.trim() : "";
  let descriptionScore = 0;
  if (trimmedDescription.length >= 20) {
    descriptionScore = 15;
  } else if (trimmedDescription.length > 0) {
    descriptionScore = 10;
  }

  let total = starScore + recencyScore + languageScore + descriptionScore;
  if (input.isFork) {
    total = Math.round(total * 0.5);
  }

  return Math.max(0, Math.min(100, Math.round(total)));
}

function normalizeLanguagesJson(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const normalized: Record<string, number> = {};
  for (const [lang, bytes] of Object.entries(value as Record<string, unknown>)) {
    if (typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0) {
      normalized[lang] = bytes;
    }
  }
  return normalized;
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(limit, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let abortedError: unknown = null;

  const runners = Array.from({ length: safeLimit }, async () => {
    while (abortedError === null) {
      const current = nextIndex;
      if (current >= items.length) {
        return;
      }
      nextIndex += 1;

      try {
        results[current] = await worker(items[current] as T);
      } catch (error) {
        abortedError = error;
        throw error;
      }
    }
  });

  await Promise.all(runners);
  return results;
}

async function fetchPublicUserRepositories(
  octokit: GithubOctokitClient,
  username: string,
  maxRepos: number,
  nowMs: number
): Promise<{ repos: GithubApiRepo[]; reachedCap: boolean }> {
  const collected: GithubApiRepo[] = [];
  let page = 1;
  let reachedCap = false;

  while (collected.length < maxRepos) {
    const remaining = maxRepos - collected.length;
    const perPage = Math.min(100, remaining);

    let response: {
      data: GithubApiRepo[];
      headers?: Record<string, string | number | undefined>;
    };

    try {
      response = await octokit.repos.listForUser({
        username,
        type: "owner",
        sort: "pushed",
        direction: "desc",
        per_page: perPage,
        page,
      });
    } catch (error) {
      const rateLimitError = toRateLimitErrorIfApplicable(error, nowMs);
      if (rateLimitError) {
        throw rateLimitError;
      }
      logger.error("Failed to fetch public repositories from GitHub", {
        username,
        page,
        status: getErrorStatus(error),
      });
      throw new GithubUpstreamError(
        "Failed to fetch repositories from GitHub.",
        getErrorStatus(error)
      );
    }

    const pageItems = Array.isArray(response.data) ? response.data : [];
    const publicItems = pageItems.filter((repo) => repo.private !== true);
    for (const repo of publicItems) {
      if (collected.length < maxRepos) {
        collected.push(repo);
      }
    }

    const linkHeader = getHeaderCaseInsensitive(response.headers, "link");
    const hasNextLink = Boolean(linkHeader && /rel="next"/.test(linkHeader));

    if (collected.length >= maxRepos) {
      reachedCap = hasNextLink || pageItems.length >= perPage;
      break;
    }

    if (pageItems.length === 0 || (!hasNextLink && pageItems.length < perPage)) {
      break;
    }

    page += 1;
  }

  return { repos: collected, reachedCap };
}

function parseRepoDate(primary: string | null | undefined, fallback: string | null | undefined, now: Date): Date {
  const raw = primary ?? fallback;
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return now;
}

function serializeRepository(row: {
  id: string;
  githubRepoId: number;
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  defaultBranch: string;
  lastCommitSha: string;
  primaryLanguage: string | null;
  languagesJson: Prisma.JsonValue;
  stars: number;
  isFork: boolean;
  relevanceScore: number;
  pushedAt: Date;
  syncedAt: Date;
  analyses: Array<{
    id: string;
    commitSha: string;
    providerUsed: AnalysisProvider;
    status: AnalysisStatus;
    createdAt: Date;
  }>;
}): DashboardRepository {
  const latest = row.analyses[0] ?? null;

  return {
    id: row.id,
    githubRepoId: row.githubRepoId,
    name: row.name,
    fullName: row.fullName,
    description: row.description,
    htmlUrl: row.htmlUrl,
    defaultBranch: row.defaultBranch,
    lastCommitSha: row.lastCommitSha,
    primaryLanguage: row.primaryLanguage,
    languages: normalizeLanguagesJson(row.languagesJson),
    stars: row.stars,
    isFork: row.isFork,
    isEmpty: row.lastCommitSha === "",
    relevanceScore: row.relevanceScore,
    pushedAt: row.pushedAt.toISOString(),
    syncedAt: row.syncedAt.toISOString(),
    latestAnalysis: latest
      ? {
          id: latest.id,
          commitSha: latest.commitSha,
          providerUsed: latest.providerUsed,
          status: latest.status,
          createdAt: latest.createdAt.toISOString(),
        }
      : null,
  };
}

export async function listUserRepositories(
  userId: string,
  options: { includeForks?: boolean } = {}
): Promise<ListUserRepositoriesResult> {
  const includeForks = options.includeForks ?? false;

  const rows = await prisma.repository.findMany({
    where: includeForks ? { userId } : { userId, isFork: false },
    orderBy: [{ relevanceScore: "desc" }, { pushedAt: "desc" }],
    include: {
      analyses: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          commitSha: true,
          providerUsed: true,
          status: true,
          createdAt: true,
        },
      },
    },
  });

  const repositories = rows.map(serializeRepository);

  let latestSyncMs = 0;
  for (const row of rows) {
    const ms = row.syncedAt.getTime();
    if (ms > latestSyncMs) {
      latestSyncMs = ms;
    }
  }

  return {
    repositories,
    lastSyncedAt: latestSyncMs > 0 ? new Date(latestSyncMs).toISOString() : null,
  };
}

export async function syncUserRepositories(
  params: SyncUserRepositoriesParams
): Promise<SyncUserRepositoriesResult> {
  const {
    userId,
    username,
    accessToken,
    includeForks = false,
    maxRepos = MAX_SYNC_REPOS,
    concurrency = DEFAULT_SYNC_CONCURRENCY,
    now = new Date(),
  } = params;

  const startedAt = performance.now();
  const octokit = params.octokit ?? createOctokitClient(accessToken);
  const nowMs = now.getTime();

  const { repos: fetchedRepos, reachedCap } = await fetchPublicUserRepositories(
    octokit,
    username,
    maxRepos,
    nowMs
  );

  const existingRows = await prisma.repository.findMany({
    where: { userId },
    select: {
      githubRepoId: true,
      lastCommitSha: true,
      languagesJson: true,
      pushedAt: true,
    },
  });

  const existingByGithubId = new Map(existingRows.map((row) => [row.githubRepoId, row]));

  const enrichedRepos = await runWithConcurrency(fetchedRepos, concurrency, async (repo) => {
    const defaultBranch =
      typeof repo.default_branch === "string" && repo.default_branch.trim().length > 0
        ? repo.default_branch.trim()
        : "main";
    const owner =
      typeof repo.owner?.login === "string" && repo.owner.login.trim().length > 0
        ? repo.owner.login.trim()
        : username;
    const pushedAt = parseRepoDate(repo.pushed_at, repo.updated_at, now);
    const description =
      typeof repo.description === "string" && repo.description.trim().length > 0
        ? repo.description.trim()
        : null;
    const primaryLanguage =
      typeof repo.language === "string" && repo.language.trim().length > 0
        ? repo.language.trim()
        : null;
    const stars = typeof repo.stargazers_count === "number" ? Math.max(0, repo.stargazers_count) : 0;
    const isFork = Boolean(repo.fork);
    const existing = existingByGithubId.get(repo.id);

    let lastCommitSha = "";
    let languages: Record<string, number> = {};
    let isEmpty = repo.size === 0 || !repo.default_branch;

    if (!isEmpty) {
      const canReuseCache =
        existing !== undefined &&
        existing.lastCommitSha.length > 0 &&
        existing.pushedAt.getTime() === pushedAt.getTime();

      if (canReuseCache) {
        lastCommitSha = existing.lastCommitSha;
        languages = normalizeLanguagesJson(existing.languagesJson);
      } else {
        const [branchResult, languagesResult] = await Promise.all([
          octokit.repos
            .getBranch({ owner, repo: repo.name, branch: defaultBranch })
            .then((res) => ({ ok: true as const, sha: res.data.commit?.sha ?? "" }))
            .catch((error: unknown) => ({ ok: false as const, error })),
          octokit.repos
            .listLanguages({ owner, repo: repo.name })
            .then((res) => ({ ok: true as const, data: normalizeLanguagesJson(res.data) }))
            .catch((error: unknown) => ({ ok: false as const, error })),
        ]);

        if (!branchResult.ok) {
          const rateLimitError = toRateLimitErrorIfApplicable(branchResult.error, nowMs);
          if (rateLimitError) {
            throw rateLimitError;
          }
          if (isEmptyRepositoryHttpError(branchResult.error)) {
            isEmpty = true;
            lastCommitSha = "";
          } else {
            throw new GithubUpstreamError(
              `Failed to resolve default branch for ${repo.full_name}.`,
              getErrorStatus(branchResult.error)
            );
          }
        } else {
          lastCommitSha = branchResult.sha;
          if (lastCommitSha === "") {
            isEmpty = true;
          }
        }

        if (!languagesResult.ok) {
          const rateLimitError = toRateLimitErrorIfApplicable(languagesResult.error, nowMs);
          if (rateLimitError) {
            throw rateLimitError;
          }
          if (!isEmptyRepositoryHttpError(languagesResult.error)) {
            logger.warn("Failed to fetch language breakdown for repository", {
              fullName: repo.full_name,
              status: getErrorStatus(languagesResult.error),
            });
          }
          languages = {};
        } else if (!isEmpty) {
          languages = languagesResult.data;
        }
      }
    }

    const relevanceScore = calculateRelevanceScore({
      stars,
      pushedAt,
      primaryLanguage,
      description,
      isFork,
      isEmpty,
      now,
    });

    return {
      githubRepoId: repo.id,
      name: repo.name,
      fullName: repo.full_name,
      description,
      htmlUrl: repo.html_url,
      defaultBranch,
      lastCommitSha,
      primaryLanguage,
      languagesJson: languages,
      stars,
      isFork,
      relevanceScore,
      pushedAt,
    };
  });

  const syncedAt = new Date(nowMs);

  for (const item of enrichedRepos) {
    await prisma.repository.upsert({
      where: {
        userId_githubRepoId: {
          userId,
          githubRepoId: item.githubRepoId,
        },
      },
      create: {
        userId,
        githubRepoId: item.githubRepoId,
        name: item.name,
        fullName: item.fullName,
        description: item.description,
        htmlUrl: item.htmlUrl,
        defaultBranch: item.defaultBranch,
        lastCommitSha: item.lastCommitSha,
        primaryLanguage: item.primaryLanguage,
        languagesJson: item.languagesJson,
        stars: item.stars,
        isFork: item.isFork,
        relevanceScore: item.relevanceScore,
        pushedAt: item.pushedAt,
        syncedAt,
      },
      update: {
        name: item.name,
        fullName: item.fullName,
        description: item.description,
        htmlUrl: item.htmlUrl,
        defaultBranch: item.defaultBranch,
        lastCommitSha: item.lastCommitSha,
        primaryLanguage: item.primaryLanguage,
        languagesJson: item.languagesJson,
        stars: item.stars,
        isFork: item.isFork,
        relevanceScore: item.relevanceScore,
        pushedAt: item.pushedAt,
        syncedAt,
      },
    });
  }

  // Remove stale repositories deleted from GitHub when full public list was fetched
  if (!reachedCap) {
    const activeIds = enrichedRepos.map((item) => item.githubRepoId);
    await prisma.repository.deleteMany({
      where:
        activeIds.length > 0
          ? { userId, githubRepoId: { notIn: activeIds } }
          : { userId },
    });
  }

  const { repositories } = await listUserRepositories(userId, { includeForks });
  const durationMs = Math.max(0, Math.round(performance.now() - startedAt));

  logger.info("Synchronized GitHub repositories", {
    userId,
    username,
    syncedCount: enrichedRepos.length,
    returnedCount: repositories.length,
    durationMs,
  });

  return {
    syncedCount: enrichedRepos.length,
    repositories,
    syncedAt: syncedAt.toISOString(),
  };
}

