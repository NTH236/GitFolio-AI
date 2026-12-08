import { PortfolioStatus, PortfolioTheme, type Portfolio, type User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export interface GithubProfileInput {
  githubId: string;
  username: string;
  displayName: string;
  email?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
}

export interface SyncedAuthUser {
  id: string;
  githubId: string;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  portfolioId: string;
  portfolioSlug: string;
}

export interface AuthUserDbClient {
  user: {
    upsert: (args: {
      where: { githubId: string };
      create: {
        githubId: string;
        username: string;
        displayName: string;
        email: string | null;
        avatarUrl: string | null;
        bio: string | null;
      };
      update: {
        username: string;
        displayName: string;
        email: string | null;
        avatarUrl: string | null;
        bio: string | null;
      };
    }) => Promise<User>;
  };
  portfolio: {
    findUnique: (args: {
      where: { userId: string } | { slug: string };
    }) => Promise<Portfolio | null>;
    create: (args: {
      data: {
        userId: string;
        slug: string;
        theme: PortfolioTheme;
        status: PortfolioStatus;
      };
    }) => Promise<Portfolio>;
  };
}

const MAX_SLUG_ATTEMPTS = 5;

function isPrismaUniqueConstraintError(
  error: unknown
): error is { code: string; meta?: { target?: string | string[] } } {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }
  return (error as { code?: unknown }).code === "P2002";
}

function getUniqueConstraintTargets(error: { meta?: { target?: string | string[] } }): string[] {
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.map(String);
  }
  if (typeof target === "string") {
    return [target];
  }
  return [];
}

export function buildSlugCandidate(username: string, githubId: string, attempt: number): string {
  const cleanedBase = username
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const safeBase = cleanedBase.length > 0 ? cleanedBase : `user-${githubId}`;
  if (attempt === 0) {
    return safeBase;
  }

  const idSuffix = githubId.replace(/[^a-zA-Z0-9]/g, "").slice(-4) || "gh";
  if (attempt === 1) {
    return `${safeBase}-${idSuffix}`;
  }
  return `${safeBase}-${idSuffix}-${attempt}`;
}

async function resolveAvailableSlug(
  db: AuthUserDbClient,
  username: string,
  githubId: string,
  startAttempt = 0
): Promise<string> {
  for (let attempt = startAttempt; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const candidate = buildSlugCandidate(username, githubId, attempt);
    const existing = await db.portfolio.findUnique({ where: { slug: candidate } });
    if (!existing) {
      return candidate;
    }
  }
  return `${buildSlugCandidate(username, githubId, 1)}-${Date.now().toString(36)}`;
}

async function ensureDefaultPortfolio(
  db: AuthUserDbClient,
  user: User,
  username: string,
  githubId: string
): Promise<Portfolio> {
  const existingPortfolio = await db.portfolio.findUnique({
    where: { userId: user.id },
  });
  if (existingPortfolio) {
    return existingPortfolio;
  }

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const slug = await resolveAvailableSlug(db, username, githubId, attempt);

    try {
      return await db.portfolio.create({
        data: {
          userId: user.id,
          slug,
          theme: PortfolioTheme.MINIMAL_LIGHT,
          status: PortfolioStatus.DRAFT,
        },
      });
    } catch (error) {
      if (!isPrismaUniqueConstraintError(error)) {
        throw error;
      }

      const targets = getUniqueConstraintTargets(error);
      if (targets.includes("userId")) {
        const concurrentPortfolio = await db.portfolio.findUnique({
          where: { userId: user.id },
        });
        if (concurrentPortfolio) {
          return concurrentPortfolio;
        }
      }

      logger.warn("Portfolio slug collision detected; retrying with fallback suffix", {
        userId: user.id,
        attemptedSlug: slug,
        attempt: attempt + 1,
      });
    }
  }

  const finalSlug = `${buildSlugCandidate(username, githubId, 1)}-${Date.now().toString(36)}`;
  return db.portfolio.create({
    data: {
      userId: user.id,
      slug: finalSlug,
      theme: PortfolioTheme.MINIMAL_LIGHT,
      status: PortfolioStatus.DRAFT,
    },
  });
}

export async function syncGithubUserAndPortfolio(
  profile: GithubProfileInput,
  db: AuthUserDbClient = prisma
): Promise<SyncedAuthUser> {
  const normalizedGithubId = profile.githubId.trim();
  const normalizedUsername = profile.username.trim();
  const normalizedDisplayName =
    profile.displayName.trim().length > 0 ? profile.displayName.trim() : normalizedUsername;

  if (!normalizedGithubId || !normalizedUsername) {
    throw new Error("GitHub profile must include both githubId and username");
  }

  const user = await db.user.upsert({
    where: { githubId: normalizedGithubId },
    create: {
      githubId: normalizedGithubId,
      username: normalizedUsername,
      displayName: normalizedDisplayName,
      email: profile.email ?? null,
      avatarUrl: profile.avatarUrl ?? null,
      bio: profile.bio ?? null,
    },
    update: {
      username: normalizedUsername,
      displayName: normalizedDisplayName,
      email: profile.email ?? null,
      avatarUrl: profile.avatarUrl ?? null,
      bio: profile.bio ?? null,
    },
  });

  const portfolio = await ensureDefaultPortfolio(db, user, normalizedUsername, normalizedGithubId);

  logger.info("Synchronized GitHub user and default portfolio", {
    userId: user.id,
    username: user.username,
    portfolioId: portfolio.id,
    portfolioStatus: portfolio.status,
  });

  return {
    id: user.id,
    githubId: user.githubId,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    portfolioId: portfolio.id,
    portfolioSlug: portfolio.slug,
  };
}
