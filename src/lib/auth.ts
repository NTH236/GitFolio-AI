import NextAuth, { type Account, type Profile, type Session, type User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { authConfig } from "@/lib/auth.config";
import { logger } from "@/lib/logger";
import {
  syncGithubUserAndPortfolio,
  type GithubProfileInput,
} from "@/services/auth-user.service";

type RawGithubProfile = Omit<Profile, "id"> & {
  id?: string | number | null;
  login?: string;
  name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
};

export function extractGithubProfile(
  profile: Profile | undefined,
  user: User,
  account: Account | null | undefined
): GithubProfileInput | null {
  const ghProfile = profile as RawGithubProfile | undefined;
  const rawId = ghProfile?.id ?? account?.providerAccountId;
  const githubId = rawId !== undefined && rawId !== null ? String(rawId).trim() : "";
  const username =
    typeof ghProfile?.login === "string" && ghProfile.login.trim().length > 0
      ? ghProfile.login.trim()
      : "";

  if (!githubId || !username) {
    return null;
  }

  const displayName =
    (typeof ghProfile?.name === "string" && ghProfile.name.trim()) ||
    (typeof user.name === "string" && user.name.trim()) ||
    username;

  const normalizeOptional = (value: unknown): string | null =>
    typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

  return {
    githubId,
    username,
    displayName,
    email: normalizeOptional(ghProfile?.email) ?? normalizeOptional(user.email),
    avatarUrl: normalizeOptional(ghProfile?.avatar_url) ?? normalizeOptional(user.image),
    bio: normalizeOptional(ghProfile?.bio),
  };
}

export async function handleSignIn(params: {
  user: User;
  account?: Account | null;
  profile?: Profile;
}): Promise<boolean> {
  const { user, account, profile } = params;
  if (account?.provider !== "github") {
    return false;
  }

  const extracted = extractGithubProfile(profile, user, account);
  if (!extracted) {
    logger.warn("GitHub OAuth sign-in rejected: missing githubId or username");
    return false;
  }

  try {
    const synced = await syncGithubUserAndPortfolio(extracted);
    user.id = synced.id;
    user.username = synced.username;
    user.name = synced.displayName;
    user.email = synced.email;
    user.image = synced.avatarUrl;
    return true;
  } catch (error) {
    logger.error("Failed to synchronize GitHub user during sign-in", { error });
    return false;
  }
}

export async function handleJwt(params: {
  token: JWT;
  user?: User;
  account?: Account | null;
}): Promise<JWT> {
  const { token, user, account } = params;

  if (user) {
    if (typeof user.id === "string" && user.id.length > 0) {
      token.userId = user.id;
    }
    if (typeof user.username === "string" && user.username.length > 0) {
      token.username = user.username;
    }
  }

  if (account?.provider === "github" && typeof account.access_token === "string") {
    token.accessToken = account.access_token;
  }

  return token;
}

export function handleSession(params: { session: Session; token: JWT }): Session {
  const { session, token } = params;
  const userId = typeof token.userId === "string" ? token.userId : "";
  const username = typeof token.username === "string" ? token.username : "";

  return {
    ...session,
    user: {
      id: userId,
      username,
      name: session.user?.name ?? null,
      email: session.user?.email ?? null,
      image: session.user?.image ?? null,
    },
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    signIn: handleSignIn,
    jwt: handleJwt,
    session: handleSession,
  },
});
