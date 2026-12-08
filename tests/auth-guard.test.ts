import type { Account, Profile, Session, User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { afterEach, describe, expect, it, vi } from "vitest";

const syncMock = vi.fn();

vi.mock("@/services/auth-user.service", () => ({
  syncGithubUserAndPortfolio: (...args: unknown[]) => syncMock(...args),
}));

import { authConfig } from "@/lib/auth.config";
import {
  extractGithubProfile,
  handleJwt,
  handleSession,
  handleSignIn,
} from "@/lib/auth";
import { requireAuthSession } from "@/lib/auth-guard";
import { cn } from "@/lib/utils";
import { GET as authGet, POST as authPost } from "@/app/api/auth/[...nextauth]/route";

describe("auth-guard: requireAuthSession & Auth.js callbacks", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("returns 401 Unauthorized when no session exists", async () => {
    const result = await requireAuthSession(async () => null);

    expect(result.session).toBeNull();
    expect(result.response).not.toBeNull();
    expect(result.response?.status).toBe(401);
    expect(result.response?.headers.get("cache-control")).toBe("no-store");
    expect(await result.response?.json()).toEqual({ error: "Unauthorized" });
  });

  it("returns 401 Unauthorized when session user is missing id or username", async () => {
    const incompleteSession = {
      user: {
        id: "",
        username: "",
        name: "Anon",
        email: null,
        image: null,
      },
      expires: "2026-12-31T00:00:00.000Z",
    } as Session;

    const result = await requireAuthSession(async () => incompleteSession);

    expect(result.session).toBeNull();
    expect(result.response?.status).toBe(401);
  });

  it("passes through valid authenticated session and never exposes accessToken", async () => {
    const rawSessionWithExtra = {
      user: {
        id: "usr_123",
        username: "nth236",
        name: "Nguyen Hoang",
        email: "nth236@example.com",
        image: "https://avatars.githubusercontent.com/u/123",
        accessToken: "should-never-appear-on-client-session",
      },
      expires: "2026-12-31T00:00:00.000Z",
    } as unknown as Session;

    const result = await requireAuthSession(async () => rawSessionWithExtra);

    expect(result.response).toBeNull();
    expect(result.session).toEqual({
      user: {
        id: "usr_123",
        username: "nth236",
        name: "Nguyen Hoang",
        email: "nth236@example.com",
        image: "https://avatars.githubusercontent.com/u/123",
      },
      expires: "2026-12-31T00:00:00.000Z",
    });
    expect("accessToken" in (result.session?.user ?? {})).toBe(false);
  });

  it("stores accessToken on server-side JWT only and strips it from client session", async () => {
    const token: JWT = {};
    const user: User = {
      id: "usr_123",
      username: "nth236",
      name: "Nguyen Hoang",
      email: "nth236@example.com",
      image: "https://avatars.githubusercontent.com/u/123",
    };
    const account = {
      provider: "github",
      providerAccountId: "999001",
      type: "oauth",
      access_token: "placeholder-github-oauth-access-token",
    } as Account;

    const updatedToken = await handleJwt({ token, user, account });

    expect(updatedToken.userId).toBe("usr_123");
    expect(updatedToken.username).toBe("nth236");
    expect(updatedToken.accessToken).toBe("placeholder-github-oauth-access-token");

    const baseSession: Session = {
      user: {
        id: "",
        username: "",
        name: "Nguyen Hoang",
        email: "nth236@example.com",
        image: "https://avatars.githubusercontent.com/u/123",
      },
      expires: "2026-12-31T00:00:00.000Z",
    };

    const clientSession = handleSession({ session: baseSession, token: updatedToken });
    expect(clientSession.user).toEqual({
      id: "usr_123",
      username: "nth236",
      name: "Nguyen Hoang",
      email: "nth236@example.com",
      image: "https://avatars.githubusercontent.com/u/123",
    });
    expect("accessToken" in clientSession.user).toBe(false);
    expect("accessToken" in (clientSession as unknown as Record<string, unknown>)).toBe(false);

    // Also verify Edge authConfig session & authorized callbacks
    const edgeSession = authConfig.callbacks.session({
      session: baseSession,
      token: updatedToken,
    } as Parameters<typeof authConfig.callbacks.session>[0]);
    expect("accessToken" in edgeSession.user).toBe(false);
    expect(
      authConfig.callbacks.authorized({
        auth: clientSession,
        request: {} as never,
      })
    ).toBe(true);
    expect(
      authConfig.callbacks.authorized({
        auth: null,
        request: {} as never,
      })
    ).toBe(false);
  });

  it("extracts GitHub profile and syncs user on sign-in callback", async () => {
    syncMock.mockResolvedValueOnce({
      id: "usr_db_1",
      githubId: "424242",
      username: "nth236",
      displayName: "Hoang Nguyen",
      email: "hoang@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/424242",
      portfolioId: "port_1",
      portfolioSlug: "nth236",
    });

    const user: User = {
      id: "oauth-temp",
      name: "Hoang Nguyen",
      email: "hoang@example.com",
      image: "https://avatars.githubusercontent.com/u/424242",
    };
    const account = {
      provider: "github",
      providerAccountId: "424242",
      type: "oauth",
    } as Account;
    const profile = {
      id: 424242,
      login: "nth236",
      name: "Hoang Nguyen",
      email: "hoang@example.com",
      avatar_url: "https://avatars.githubusercontent.com/u/424242",
      bio: "Software Engineering student",
    } as unknown as Profile;

    const extracted = extractGithubProfile(profile, user, account);
    expect(extracted).toEqual({
      githubId: "424242",
      username: "nth236",
      displayName: "Hoang Nguyen",
      email: "hoang@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/424242",
      bio: "Software Engineering student",
    });

    const allowed = await handleSignIn({ user, account, profile });
    expect(allowed).toBe(true);
    expect(user.id).toBe("usr_db_1");
    expect(user.username).toBe("nth236");
  });

  it("rejects non-github sign-in, missing profile login, or sync failures", async () => {
    const user: User = { id: "temp", name: "User" };

    expect(
      await handleSignIn({
        user,
        account: { provider: "google", providerAccountId: "1", type: "oauth" } as Account,
      })
    ).toBe(false);

    expect(
      await handleSignIn({
        user,
        account: { provider: "github", providerAccountId: "1", type: "oauth" } as Account,
        profile: {} as Profile,
      })
    ).toBe(false);

    syncMock.mockRejectedValueOnce(new Error("DB unavailable"));
    expect(
      await handleSignIn({
        user,
        account: { provider: "github", providerAccountId: "1", type: "oauth" } as Account,
        profile: { id: 1, login: "broken-user" } as unknown as Profile,
      })
    ).toBe(false);
  });

  it("exports NextAuth route handlers and merges Tailwind classes via cn()", () => {
    expect(typeof authGet).toBe("function");
    expect(typeof authPost).toBe("function");
    expect(cn("px-4 py-2", "px-6", false && "hidden")).toBe("py-2 px-6");
  });

  it("BUG-01-01 regression: normalizes empty/whitespace email, avatar_url, and bio with fallbacks", () => {
    const user: User = {
      id: "temp",
      name: "Fallback User",
      email: "  fallback@example.com  ",
      image: "https://avatars.githubusercontent.com/u/999",
    };
    const account = {
      provider: "github",
      providerAccountId: "999",
      type: "oauth",
    } as Account;
    const profile = {
      id: 999,
      login: "dev999",
      email: "   ",
      avatar_url: "",
      bio: "   ",
    } as unknown as Profile;

    const extracted = extractGithubProfile(profile, user, account);
    expect(extracted).toEqual({
      githubId: "999",
      username: "dev999",
      displayName: "Fallback User",
      email: "fallback@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/999",
      bio: null,
    });
  });

  it("BUG-01-02 regression: fails closed with 401 JSON when session resolver throws", async () => {
    const result = await requireAuthSession(async () => {
      throw new Error("Session backend exploded");
    });

    expect(result.session).toBeNull();
    expect(result.response?.status).toBe(401);
    expect(result.response?.headers.get("cache-control")).toBe("no-store");
    expect(await result.response?.json()).toEqual({ error: "Unauthorized" });
  });
});
