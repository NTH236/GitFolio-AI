/**
 * Independent QA suite for TASK-01 (FR-01 GitHub OAuth, user/portfolio
 * provisioning, session guard, landing/dashboard shell).
 *
 * Derived from SRS.md FR-01/NFR-04/NFR-06, DIAGRAM.md Diagrams 1/2/3/5,
 * TASK_BACKLOG.md TASK-01, AGENTS.md watchlist and ui_references/INDEX.md —
 * not from the Coding Agent's own tests. The Prisma boundary
 * (`@/lib/prisma`) is replaced with a faithful in-memory fake (unique
 * userId/slug enforcement + P2002 injection), so no `.env`, live
 * PostgreSQL, or real GitHub OAuth is required. Live OAuth timing and
 * browser responsiveness remain MANUAL CHECK REQUIRED (see QA report).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Account, Profile, Session, User } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* ------------------------------------------------------------------ */
/* In-memory Prisma fake (hoisted so the vi.mock factory can use it)  */
/* ------------------------------------------------------------------ */
const qaDb = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  type FailMode = "generic" | "p2002-slug" | "p2002-userid" | null;

  const usersByGithubId = new Map<string, Row>();
  const portfoliosByUserId = new Map<string, Row>();
  const portfoliosBySlug = new Map<string, Row>();
  const state = {
    nextUser: 1,
    nextPortfolio: 1,
    failNextCreate: null as FailMode,
    createAttempts: 0,
  };

  function p2002(target: string | string[]): never {
    throw { code: "P2002", meta: { target } };
  }

  function seedPortfolio(overrides: Row): Row {
    const row: Row = {
      id: `port_seed_${state.nextPortfolio++}`,
      userId: "usr_seed",
      slug: "seed-slug",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: {},
      publishedAt: null,
      updatedAt: new Date(),
      ...overrides,
    };
    portfoliosByUserId.set(String(row.userId), row);
    portfoliosBySlug.set(String(row.slug), row);
    return row;
  }

  const client = {
    user: {
      upsert: async (args: {
        where: { githubId: string };
        create: Row;
        update: Row;
      }): Promise<Row> => {
        const existing = usersByGithubId.get(args.where.githubId);
        if (existing) {
          Object.assign(existing, args.update);
          return { ...existing };
        }
        const row: Row = {
          id: `usr_${state.nextUser++}`,
          headline: null,
          socialLinksJson: {},
          createdAt: new Date(),
          updatedAt: new Date(),
          ...args.create,
        };
        usersByGithubId.set(args.where.githubId, row);
        return { ...row };
      },
    },
    portfolio: {
      findUnique: async (args: {
        where: { userId?: string; slug?: string };
      }): Promise<Row | null> => {
        if (args.where.userId !== undefined) {
          const row = portfoliosByUserId.get(args.where.userId);
          return row ? { ...row } : null;
        }
        if (args.where.slug !== undefined) {
          const row = portfoliosBySlug.get(args.where.slug);
          return row ? { ...row } : null;
        }
        return null;
      },
      create: async (args: { data: Row }): Promise<Row> => {
        state.createAttempts += 1;
        const data = args.data;
        if (state.failNextCreate === "generic") {
          state.failNextCreate = null;
          throw new Error("QA injected database failure");
        }
        if (state.failNextCreate === "p2002-slug") {
          state.failNextCreate = null;
          p2002(["slug"]);
        }
        if (state.failNextCreate === "p2002-userid") {
          state.failNextCreate = null;
          // Simulate the concurrent login winning the race, then surfacing P2002.
          seedPortfolio({ userId: data.userId, slug: data.slug });
          p2002("userId");
        }
        if (portfoliosByUserId.has(String(data.userId))) p2002("userId");
        if (portfoliosBySlug.has(String(data.slug))) p2002(["slug"]);
        const row: Row = {
          id: `port_${state.nextPortfolio++}`,
          cvDataJson: {},
          publishedAt: null,
          updatedAt: new Date(),
          ...data,
        };
        portfoliosByUserId.set(String(row.userId), row);
        portfoliosBySlug.set(String(row.slug), row);
        return { ...row };
      },
    },
  };

  function reset(): void {
    usersByGithubId.clear();
    portfoliosByUserId.clear();
    portfoliosBySlug.clear();
    state.nextUser = 1;
    state.nextPortfolio = 1;
    state.failNextCreate = null;
    state.createAttempts = 0;
  }

  return { client, reset, seedPortfolio, state, usersByGithubId, portfoliosByUserId, portfoliosBySlug };
});

vi.mock("@/lib/prisma", () => ({ prisma: qaDb.client }));

import { GET as authGet, POST as authPost } from "@/app/api/auth/[...nextauth]/route";
import { authConfig } from "@/lib/auth.config";
import { extractGithubProfile, handleJwt, handleSession, handleSignIn } from "@/lib/auth";
import { requireAuthSession } from "@/lib/auth-guard";
import { config as middlewareConfig } from "@/middleware";
import {
  buildSlugCandidate,
  syncGithubUserAndPortfolio,
} from "@/services/auth-user.service";

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */
function readProjectFile(relPath: string): string {
  return readFileSync(path.join(process.cwd(), relPath), "utf8");
}

const baseProfile = {
  githubId: "424242",
  username: "nth236",
  displayName: "Hoang Nguyen",
  email: "hoang@example.com",
  avatarUrl: "https://avatars.githubusercontent.com/u/424242",
  bio: "Software Engineering student",
};

function githubAccount(extra: Record<string, unknown> = {}): Account {
  return {
    provider: "github",
    providerAccountId: "424242",
    type: "oauth",
    ...extra,
  } as Account;
}

/* ------------------------------------------------------------------ */
/* A. User + default portfolio provisioning (FR-01 items 1 & 3)       */
/* ------------------------------------------------------------------ */
describe("QA TASK-01 A: syncGithubUserAndPortfolio (FR-01 provisioning)", () => {
  beforeEach(() => qaDb.reset());

  it("TC-01-01 first login persists full profile and creates DRAFT MINIMAL_LIGHT portfolio with slug=username", async () => {
    const result = await syncGithubUserAndPortfolio(baseProfile);

    expect(result).toMatchObject({
      githubId: "424242",
      username: "nth236",
      displayName: "Hoang Nguyen",
      email: "hoang@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/424242",
    });
    expect(result.portfolioSlug).toBe("nth236");

    const storedUser = qaDb.usersByGithubId.get("424242");
    expect(storedUser).toMatchObject({
      username: "nth236",
      displayName: "Hoang Nguyen",
      email: "hoang@example.com",
      bio: "Software Engineering student",
    });

    const storedPortfolio = qaDb.portfoliosByUserId.get(result.id);
    expect(storedPortfolio).toMatchObject({
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      userId: result.id,
    });
    expect(storedPortfolio?.publishedAt).toBeNull();
  });

  it("TC-01-02 repeat login is idempotent, updates profile, and preserves customized portfolio", async () => {
    const first = await syncGithubUserAndPortfolio(baseProfile);

    // User customizes their portfolio (TASK-07 era state must survive re-login).
    const owned = qaDb.portfoliosByUserId.get(first.id);
    expect(owned).toBeDefined();
    Object.assign(owned as Record<string, unknown>, {
      slug: "my-custom-slug",
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
    });
    qaDb.portfoliosBySlug.delete("nth236");
    qaDb.portfoliosBySlug.set("my-custom-slug", owned as Record<string, unknown>);
    const createAttemptsAfterFirst = qaDb.state.createAttempts;

    const second = await syncGithubUserAndPortfolio({
      ...baseProfile,
      displayName: "H. Nguyen",
      email: "new@example.com",
    });

    expect(second.id).toBe(first.id);
    expect(second.portfolioId).toBe(first.portfolioId);
    expect(second.portfolioSlug).toBe("my-custom-slug");
    expect(second.displayName).toBe("H. Nguyen");
    expect(second.email).toBe("new@example.com");
    expect(qaDb.state.createAttempts).toBe(createAttemptsAfterFirst);
    expect(qaDb.usersByGithubId.size).toBe(1);
    expect(qaDb.portfoliosByUserId.get(first.id)).toMatchObject({
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
    });
  });

  it("TC-01-03 missing optional email/bio/avatar persist as null; blank displayName falls back to username", async () => {
    const result = await syncGithubUserAndPortfolio({
      githubId: "998877",
      username: "student-dev",
      displayName: "   ",
    });

    expect(result.displayName).toBe("student-dev");
    expect(result.email).toBeNull();
    expect(result.avatarUrl).toBeNull();
    expect(qaDb.usersByGithubId.get("998877")?.bio).toBeNull();
    expect(result.portfolioSlug).toBe("student-dev");
  });

  it("TC-01-04 surrounding whitespace is trimmed and re-login with untrimmed input hits the same row", async () => {
    const first = await syncGithubUserAndPortfolio({
      githubId: "  424242 ",
      username: " nth236  ",
      displayName: "  Hoang Nguyen ",
    });
    const second = await syncGithubUserAndPortfolio(baseProfile);

    expect(first.id).toBe(second.id);
    expect(first.username).toBe("nth236");
    expect(first.displayName).toBe("Hoang Nguyen");
    expect(qaDb.usersByGithubId.size).toBe(1);
    expect(qaDb.usersByGithubId.has("424242")).toBe(true);
  });

  it("TC-01-05 portfolio slug collision with another user resolves to username-<last4 of githubId>", async () => {
    qaDb.seedPortfolio({ userId: "usr_someone_else", slug: "alex" });

    const result = await syncGithubUserAndPortfolio({
      githubId: "987654",
      username: "alex",
      displayName: "Alex",
    });

    expect(result.portfolioSlug).toBe("alex-7654");
    expect(qaDb.portfoliosBySlug.has("alex")).toBe(true);
    expect(qaDb.portfoliosBySlug.has("alex-7654")).toBe(true);
  });

  it("TC-01-06 slug candidate sanitizes invalid characters and falls back for symbol-only usernames", async () => {
    expect(buildSlugCandidate("dev user!", "987654", 0)).toBe("dev-user");
    expect(buildSlugCandidate("--dev--user--", "987654", 0)).toBe("dev-user");
    expect(buildSlugCandidate("dev_user", "987654", 1)).toBe("dev_user-7654");
    expect(buildSlugCandidate("dev_user", "987654", 2)).toBe("dev_user-7654-2");
    expect(buildSlugCandidate("!!!", "987654", 0)).toBe("user-987654");

    const result = await syncGithubUserAndPortfolio({
      githubId: "987654",
      username: "dev user!",
      displayName: "Dev",
    });
    expect(result.portfolioSlug).toBe("dev-user");
  });

  it("TC-01-07 empty githubId or username is rejected with zero DB writes", async () => {
    await expect(
      syncGithubUserAndPortfolio({ githubId: "   ", username: "valid", displayName: "V" })
    ).rejects.toThrow(/githubId and username/);
    await expect(
      syncGithubUserAndPortfolio({ githubId: "123", username: "", displayName: "V" })
    ).rejects.toThrow(/githubId and username/);

    expect(qaDb.usersByGithubId.size).toBe(0);
    expect(qaDb.portfoliosByUserId.size).toBe(0);
  });

  it("TC-01-08 a P2002 slug race is retried with the next slug candidate and succeeds", async () => {
    qaDb.state.failNextCreate = "p2002-slug";

    const result = await syncGithubUserAndPortfolio({
      githubId: "554321",
      username: "sam",
      displayName: "Sam",
    });

    expect(result.portfolioSlug).toBe("sam-4321");
    expect(qaDb.state.createAttempts).toBe(2);
  });

  it("TC-01-09 a concurrent-login P2002 on userId returns the concurrently created portfolio", async () => {
    qaDb.state.failNextCreate = "p2002-userid";

    const result = await syncGithubUserAndPortfolio({
      githubId: "112233",
      username: "linh",
      displayName: "Linh",
    });

    expect(result.portfolioSlug).toBe("linh");
    expect(qaDb.portfoliosByUserId.get(result.id)?.slug).toBe("linh");
    expect(qaDb.portfoliosByUserId.size).toBe(1);
  });

  it("TC-01-10 a generic DB failure during portfolio creation propagates (no silent partial success)", async () => {
    qaDb.state.failNextCreate = "generic";

    await expect(
      syncGithubUserAndPortfolio({ githubId: "777", username: "broken", displayName: "B" })
    ).rejects.toThrow(/QA injected/);
    expect(qaDb.portfoliosByUserId.size).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* B. Auth.js callbacks, provider config, middleware (FR-01/NFR-04)   */
/* ------------------------------------------------------------------ */
describe("QA TASK-01 B: Auth.js callbacks & config (FR-01, NFR-04)", () => {
  beforeEach(() => qaDb.reset());

  it("TC-01-11 extractGithubProfile maps GitHub fields, stringifies numeric id, and applies name/email/avatar fallbacks", () => {
    const user = {
      id: "temp",
      name: "Fallback Name",
      email: "fallback@example.com",
      image: "https://avatars.githubusercontent.com/u/fallback",
    } as User;
    const profile = {
      id: 424242,
      login: "nth236",
      name: null,
      email: null,
      avatar_url: null,
      bio: null,
    } as unknown as Profile;

    expect(extractGithubProfile(profile, user, githubAccount())).toEqual({
      githubId: "424242",
      username: "nth236",
      displayName: "Fallback Name",
      email: "fallback@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/fallback",
      bio: null,
    });

    // No profile name and no user name -> username is the display name.
    const nameless = extractGithubProfile(
      { id: "55", login: "noname" } as unknown as Profile,
      { id: "t", name: null } as User,
      githubAccount({ providerAccountId: "55" })
    );
    expect(nameless?.displayName).toBe("noname");
    expect(nameless?.githubId).toBe("55");

    // Missing profile id falls back to the OAuth providerAccountId.
    const byAccount = extractGithubProfile(
      { login: "acctuser" } as unknown as Profile,
      { id: "t" } as User,
      githubAccount({ providerAccountId: "31337" })
    );
    expect(byAccount?.githubId).toBe("31337");
  });

  it("TC-01-12 extractGithubProfile returns null for missing/whitespace login or missing id", () => {
    const user = { id: "t", name: "T" } as User;
    expect(
      extractGithubProfile({ id: 1 } as unknown as Profile, user, githubAccount())
    ).toBeNull();
    expect(
      extractGithubProfile(
        { id: 1, login: "   " } as unknown as Profile,
        user,
        githubAccount()
      )
    ).toBeNull();
    expect(
      extractGithubProfile(
        { login: "noid" } as unknown as Profile,
        user,
        { provider: "github", type: "oauth" } as Account
      )
    ).toBeNull();
    expect(extractGithubProfile(undefined, user, undefined)).toBeNull();
  });

  it("TC-01-13 handleSignIn syncs the GitHub user, rewrites user.id to the DB id, and completes fast (in-memory proxy for ≤5s login)", async () => {
    const user: User = {
      id: "oauth-temp-id",
      name: "Hoang Nguyen",
      email: "hoang@example.com",
      image: "https://avatars.githubusercontent.com/u/424242",
    };
    const started = performance.now();
    const allowed = await handleSignIn({
      user,
      account: githubAccount(),
      profile: {
        id: 424242,
        login: "nth236",
        name: "Hoang Nguyen",
        email: "hoang@example.com",
        avatar_url: "https://avatars.githubusercontent.com/u/424242",
        bio: "Software Engineering student",
      } as unknown as Profile,
    });
    const elapsedMs = performance.now() - started;

    expect(allowed).toBe(true);
    expect(user.id).toBe("usr_1");
    expect(user.username).toBe("nth236");
    expect(elapsedMs).toBeLessThan(1000);
    expect(qaDb.portfoliosByUserId.get("usr_1")).toMatchObject({
      status: "DRAFT",
      theme: "MINIMAL_LIGHT",
      slug: "nth236",
    });
  });

  it("TC-01-14 handleSignIn fails closed for non-GitHub providers and malformed profiles, writing nothing", async () => {
    const user: User = { id: "t", name: "T" };

    expect(
      await handleSignIn({
        user,
        account: { provider: "google", providerAccountId: "1", type: "oauth" } as Account,
        profile: { id: 1, login: "x" } as unknown as Profile,
      })
    ).toBe(false);

    expect(
      await handleSignIn({
        user,
        account: githubAccount(),
        profile: { id: 1 } as unknown as Profile,
      })
    ).toBe(false);

    expect(await handleSignIn({ user, account: null })).toBe(false);
    expect(qaDb.usersByGithubId.size).toBe(0);
    expect(qaDb.portfoliosByUserId.size).toBe(0);
  });

  it("TC-01-15 handleSignIn returns false (fail-closed) when the DB sync throws", async () => {
    qaDb.state.failNextCreate = "generic";
    const user: User = { id: "t", name: "T" };

    const allowed = await handleSignIn({
      user,
      account: githubAccount(),
      profile: { id: 424242, login: "nth236" } as unknown as Profile,
    });

    expect(allowed).toBe(false);
    expect(qaDb.portfoliosByUserId.size).toBe(0);
  });

  it("TC-01-16 handleJwt stores userId/username and the GitHub accessToken server-side only; refresh preserves them", async () => {
    const token: JWT = {};
    const user = {
      id: "usr_123",
      username: "nth236",
      name: "Nguyen",
      email: null,
      image: null,
    } as User;
    const account = githubAccount({ access_token: "qa-only-server-token" });

    const signed = await handleJwt({ token: { ...token }, user, account });
    expect(signed.userId).toBe("usr_123");
    expect(signed.username).toBe("nth236");
    expect(signed.accessToken).toBe("qa-only-server-token");

    // Subsequent refresh (no user/account) must not drop the stored fields.
    const refreshed = await handleJwt({ token: signed });
    expect(refreshed.userId).toBe("usr_123");
    expect(refreshed.accessToken).toBe("qa-only-server-token");

    // An empty user.id on refresh must not overwrite the good id with "".
    const afterEmpty = await handleJwt({
      token: refreshed,
      user: { id: "", username: "" } as User,
    });
    expect(afterEmpty.userId).toBe("usr_123");
    expect(afterEmpty.username).toBe("nth236");

    // A non-GitHub account's token is never persisted.
    const foreign = await handleJwt({
      token: {},
      user,
      account: { provider: "google", providerAccountId: "1", type: "oauth", access_token: "nope" } as Account,
    });
    expect(foreign.accessToken).toBeUndefined();
  });

  it("TC-01-17 client session callbacks never expose accessToken (Node and Edge variants)", async () => {
    const token: JWT = {
      userId: "usr_123",
      username: "nth236",
      accessToken: "qa-only-server-token",
    };
    const baseSession = {
      user: {
        id: "",
        username: "",
        name: "Nguyen",
        email: "n@example.com",
        image: "https://avatars.githubusercontent.com/u/1",
        accessToken: "qa-only-server-token",
      },
      expires: "2026-12-31T00:00:00.000Z",
    } as unknown as Session;

    const nodeSession = handleSession({ session: baseSession, token });
    expect(nodeSession.user).toEqual({
      id: "usr_123",
      username: "nth236",
      name: "Nguyen",
      email: "n@example.com",
      image: "https://avatars.githubusercontent.com/u/1",
    });
    expect("accessToken" in nodeSession.user).toBe(false);
    expect(JSON.stringify(nodeSession)).not.toContain("qa-only-server-token");

    const edgeSession = authConfig.callbacks.session({
      session: baseSession,
      token,
    } as Parameters<typeof authConfig.callbacks.session>[0]);
    expect("accessToken" in edgeSession.user).toBe(false);
    expect(JSON.stringify(edgeSession)).not.toContain("qa-only-server-token");

    // Token without identity maps to empty strings (guards treat as unauthenticated).
    const blank = handleSession({ session: baseSession, token: {} });
    expect(blank.user.id).toBe("");
    expect(blank.user.username).toBe("");
  });

  it("TC-01-18 authConfig contract: minimal GitHub scopes, JWT strategy, HTTP-only SameSite cookie, sign-in page, authorized callback", () => {
    const provider = authConfig.providers[0] as unknown as {
      authorization?: { params?: { scope?: string } };
    };
    expect(provider.authorization?.params?.scope).toBe("read:user user:email");

    expect(authConfig.session?.strategy).toBe("jwt");
    expect(authConfig.pages?.signIn).toBe("/");

    const cookie = authConfig.cookies?.sessionToken;
    expect(cookie?.options.httpOnly).toBe(true);
    expect(cookie?.options.sameSite).toBe("lax");
    expect(cookie?.options.path).toBe("/");
    if (process.env.NODE_ENV === "production") {
      expect(cookie?.name).toContain("__Secure-");
      expect(cookie?.options.secure).toBe(true);
    } else {
      expect(cookie?.options.secure).toBe(false);
    }

    const authorized = authConfig.callbacks.authorized as (
      args: Parameters<NonNullable<typeof authConfig.callbacks.authorized>>[0]
    ) => unknown;
    expect(
      authorized({ auth: { user: { id: "usr_1" } } as never, request: {} as never })
    ).toBe(true);
    expect(authorized({ auth: null, request: {} as never })).toBe(false);
  });

  it("TC-01-19 Auth.js route handlers and dashboard middleware matcher are wired as specified", () => {
    expect(typeof authGet).toBe("function");
    expect(typeof authPost).toBe("function");
    expect(middlewareConfig.matcher).toEqual(["/dashboard/:path*"]);

    const middlewareSource = readProjectFile("src/middleware.ts");
    expect(middlewareSource).toContain("NextResponse.redirect");
    expect(middlewareSource).toContain('new URL("/", req.nextUrl)');
  });
});

/* ------------------------------------------------------------------ */
/* C. requireAuthSession guard (FR-01 acceptance: 401)                */
/* ------------------------------------------------------------------ */
describe("QA TASK-01 C: requireAuthSession guard (FR-01 401 contract)", () => {
  it("TC-01-20 returns 401 {error:Unauthorized} with Cache-Control no-store when there is no session", async () => {
    const result = await requireAuthSession(async () => null);

    expect(result.session).toBeNull();
    expect(result.response?.status).toBe(401);
    expect(result.response?.headers.get("cache-control")).toBe("no-store");
    expect(await result.response?.json()).toEqual({ error: "Unauthorized" });
  });

  it("TC-01-21 returns 401 for partial sessions missing id or username", async () => {
    const noUsername = {
      user: { id: "usr_1", username: "", name: "A", email: null, image: null },
      expires: "2026-12-31T00:00:00.000Z",
    } as unknown as Session;
    const noId = {
      user: { id: "", username: "nth236", name: "A", email: null, image: null },
      expires: "2026-12-31T00:00:00.000Z",
    } as unknown as Session;

    expect((await requireAuthSession(async () => noUsername)).response?.status).toBe(401);
    expect((await requireAuthSession(async () => noId)).response?.status).toBe(401);
    expect((await requireAuthSession(async () => undefined as never)).response?.status).toBe(401);
  });

  it("TC-01-22 passes a valid session through whitelisted, stripping accessToken and any extra fields", async () => {
    const raw = {
      user: {
        id: "usr_123",
        username: "nth236",
        name: "Nguyen",
        email: "n@example.com",
        image: "https://avatars.githubusercontent.com/u/1",
        accessToken: "qa-only-server-token",
        role: "admin",
      },
      expires: "2026-12-31T00:00:00.000Z",
      accessToken: "qa-only-server-token",
    } as unknown as Session;

    const result = await requireAuthSession(async () => raw);

    expect(result.response).toBeNull();
    expect(result.session).toEqual({
      user: {
        id: "usr_123",
        username: "nth236",
        name: "Nguyen",
        email: "n@example.com",
        image: "https://avatars.githubusercontent.com/u/1",
      },
      expires: "2026-12-31T00:00:00.000Z",
    });
    expect(JSON.stringify(result.session)).not.toContain("qa-only-server-token");
    expect(JSON.stringify(result.session)).not.toContain("admin");
  });

  it("TC-01-23 chained JWT->session with no identity fails closed at the guard (401)", async () => {
    const clientSession = handleSession({
      session: {
        user: { id: "", username: "", name: null, email: null, image: null },
        expires: "2026-12-31T00:00:00.000Z",
      } as Session,
      token: { accessToken: "qa-only-server-token" },
    });

    const result = await requireAuthSession(async () => clientSession);
    expect(result.session).toBeNull();
    expect(result.response?.status).toBe(401);
  });
});

/* ------------------------------------------------------------------ */
/* D. UI / schema / dependency static contracts                       */
/*    (browser rendering at 1440px/375px is MANUAL CHECK REQUIRED)    */
/* ------------------------------------------------------------------ */
describe("QA TASK-01 D: static UI, migration and dependency contracts", () => {
  it("TC-01-24 landing page wires real GitHub sign-in (and dashboard CTA when authenticated) with lucide icons, no CDNs, responsive classes", () => {
    const page = readProjectFile("src/app/page.tsx");

    expect(page).toContain('signIn("github"');
    expect(page).toContain('redirectTo: "/dashboard"');
    expect(page).toContain("Go to Dashboard");
    expect(page).toContain("Continue with GitHub");
    expect(page).toContain("Sign in with GitHub — Free");
    expect(page).toContain('from "lucide-react"');
    expect(page).toContain("force-dynamic");
    // Responsive contract hooks (visual check at 1440/375px is manual).
    expect(page).toContain("sm:");
    expect(page).toContain("md:");
    expect(page).toContain("lg:");
    // INDEX.md conversion rules: no CDN Tailwind, no Material Symbols, no demo handle.
    expect(page).not.toContain("cdn.tailwindcss.com");
    expect(page).not.toContain("material-symbols-outlined");
    expect(page).not.toContain("@minhnguyen");
  });

  it("TC-01-25 dashboard shell contract: 240px sidebar token, auth redirect guard, sign-out action, quota placeholder, nav active state", () => {
    const layout = readProjectFile("src/app/dashboard/layout.tsx");
    const nav = readProjectFile("src/components/dashboard/DashboardSidebarNav.tsx");
    const tailwind = readProjectFile("tailwind.config.ts");

    expect(tailwind).toContain('"#4F46E5"');
    expect(tailwind).toContain('"#F8FAFC"');
    expect(tailwind).toContain("sidebar: \"240px\"");

    expect(layout).toContain("lg:w-sidebar");
    expect(layout).toContain('redirect("/")');
    expect(layout).toContain("signOut({ redirectTo: \"/\" })");
    // Updated in TASK-04: static "10 / 10 AI analyses left today" placeholder replaced by live SidebarQuotaIndicator
    expect(layout).toContain("checkDailyAnalysisQuota");
    expect(layout).toContain("SidebarQuotaIndicator");
    const quotaIndicator = readProjectFile("src/components/dashboard/SidebarQuotaIndicator.tsx");
    expect(quotaIndicator).toContain("AI analyses left today");
    expect(layout).toContain("@{username}");
    expect(layout).not.toContain("cdn.tailwindcss.com");

    for (const href of ["/dashboard", "/dashboard/cv", "/dashboard/readme", "/dashboard/portfolio"]) {
      expect(nav).toContain(`href: "${href}"`);
    }
    expect(nav).toContain("usePathname");
    expect(nav).toContain('aria-current={isActive ? "page" : undefined}');
    expect(nav).toContain('from "lucide-react"');
  });

  it("TC-01-26 root layout loads self-hosted fonts via next/font/local (INDEX.md rule 2), with no Google/CDN font fetches", () => {
    const rootLayout = readProjectFile("src/app/layout.tsx");

    // INDEX.md rule 2 (updated in b63f83b): next/font/local + committed woff2,
    // never live next/font/google network fetches (offline-safe Docker CI).
    expect(rootLayout).toContain('import localFont from "next/font/local"');
    expect(rootLayout).toContain('src: "./fonts/inter-latin.woff2"');
    expect(rootLayout).toContain('src: "./fonts/jetbrains-mono-latin.woff2"');
    expect(rootLayout).toContain('variable: "--font-inter"');
    expect(rootLayout).toContain('variable: "--font-jetbrains-mono"');
    expect(rootLayout).toContain('display: "swap"');
    expect(rootLayout).not.toContain("next/font/google");
    expect(rootLayout).not.toContain("fonts.googleapis.com");
    expect(rootLayout).not.toContain("cdn.tailwindcss.com");
    expect(existsSync(path.join(process.cwd(), "src/app/fonts/inter-latin.woff2"))).toBe(true);
    expect(existsSync(path.join(process.cwd(), "src/app/fonts/jetbrains-mono-latin.woff2"))).toBe(true);
  });

  it("TC-01-32 BUG-01-01 regression: blank/whitespace email, avatar_url and bio fall back or null instead of persisting ''", () => {
    const user = {
      id: "temp",
      name: "Fallback Name",
      email: "fallback@example.com",
      image: "https://avatars.githubusercontent.com/u/fallback",
    } as User;

    // Original probe: email:"" / avatar_url:"" must NOT shadow valid user fallbacks.
    const blank = extractGithubProfile(
      {
        id: 424242,
        login: "nth236",
        name: "Hoang Nguyen",
        email: "",
        avatar_url: "",
        bio: "   ",
      } as unknown as Profile,
      user,
      githubAccount()
    );
    expect(blank).toEqual({
      githubId: "424242",
      username: "nth236",
      displayName: "Hoang Nguyen",
      email: "fallback@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/fallback",
      bio: null,
    });

    // No usable fallback + whitespace-only values -> null (not "").
    const whitespaceOnly = extractGithubProfile(
      {
        id: "55",
        login: "noname",
        email: "   ",
        avatar_url: "  ",
        bio: "",
      } as unknown as Profile,
      { id: "t", name: null, email: "  ", image: "" } as User,
      githubAccount({ providerAccountId: "55" })
    );
    expect(whitespaceOnly?.email).toBeNull();
    expect(whitespaceOnly?.avatarUrl).toBeNull();
    expect(whitespaceOnly?.bio).toBeNull();

    // Valid padded values are trimmed, not blanked.
    const padded = extractGithubProfile(
      {
        id: "77",
        login: "padded",
        email: "  padded@example.com ",
        avatar_url: " https://avatars.githubusercontent.com/u/77 ",
        bio: "  hello ",
      } as unknown as Profile,
      { id: "t" } as User,
      githubAccount({ providerAccountId: "77" })
    );
    expect(padded?.email).toBe("padded@example.com");
    expect(padded?.avatarUrl).toBe("https://avatars.githubusercontent.com/u/77");
    expect(padded?.bio).toBe("hello");
  });

  it("TC-01-33 BUG-01-02 regression: throwing session resolver fails closed with 401 JSON (no propagation, no leak)", async () => {
    // Original probe: getter throwing Error("QA session backend exploded")
    // propagated out of requireAuthSession; fix must return the 401 contract.
    const result = await requireAuthSession(async () => {
      throw new Error("QA session backend exploded");
    });

    expect(result.session).toBeNull();
    expect(result.response?.status).toBe(401);
    expect(result.response?.headers.get("cache-control")).toBe("no-store");
    const body = await result.response?.json();
    expect(body).toEqual({ error: "Unauthorized" });
    expect(JSON.stringify(body)).not.toContain("QA session backend exploded");

    // Non-Error throws fail closed the same way.
    const nonError = await requireAuthSession(async () => {
      throw "plain-string-failure"; // eslint-disable-line no-throw-literal
    });
    expect(nonError.session).toBeNull();
    expect(nonError.response?.status).toBe(401);
    expect(await nonError.response?.json()).toEqual({ error: "Unauthorized" });
  });

  it("TC-01-27 initial migration matches schema.prisma: 5 tables, 4 enums, unique indexes and FK cascade rules", () => {
    const sql = readProjectFile("prisma/migrations/20261207052552_init/migration.sql");
    const schema = readProjectFile("prisma/schema.prisma");

    for (const table of ['"users"', '"repositories"', '"repo_analyses"', '"portfolios"', '"readme_drafts"']) {
      expect(sql).toContain(`CREATE TABLE ${table}`);
    }
    for (const table of ['@@map("users")', '@@map("repositories")', '@@map("repo_analyses")', '@@map("portfolios")', '@@map("readme_drafts")']) {
      expect(schema).toContain(table);
    }
    for (const en of ["'GEMINI', 'GROQ', 'RULE_FALLBACK'", "'COMPLETED', 'FAILED'", "'MINIMAL_LIGHT', 'DEVELOPER_DARK'", "'DRAFT', 'PUBLISHED'"]) {
      expect(sql).toContain(en);
    }
    for (const idx of [
      '"users_githubId_key"',
      '"users_username_key"',
      '"repositories_userId_githubRepoId_key"',
      '"repo_analyses_repositoryId_commitSha_key"',
      '"portfolios_userId_key"',
      '"portfolios_slug_key"',
      '"readme_drafts_userId_repositoryId_key"',
    ]) {
      expect(sql).toContain(`CREATE UNIQUE INDEX ${idx}`);
    }
    expect(sql).toContain('"sourceAnalysisId"');
    expect(sql).toContain("ON DELETE SET NULL");
    expect(sql).toContain('ALTER TABLE "readme_drafts" ADD CONSTRAINT "readme_drafts_sourceAnalysisId_fkey" FOREIGN KEY ("sourceAnalysisId") REFERENCES "repo_analyses"("id")');
    expect(sql).toContain('ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id")');
    // Portfolio defaults required by FR-01 / DIAGRAM Diagram 3.
    expect(sql).toContain("DEFAULT 'MINIMAL_LIGHT'");
    expect(sql).toContain("DEFAULT 'DRAFT'");
  });

  it("TC-01-28 dependency watchlist pins and avatar image host allowlist match AGENTS.md Section 6", () => {
    const pkg = JSON.parse(readProjectFile("package.json")) as {
      dependencies: Record<string, string>;
    };

    expect(pkg.dependencies["next-auth"]).toBe("^5.0.0-beta.32");
    expect(pkg.dependencies["ai"]).toBe("^7.1.1");
    expect(pkg.dependencies["zod"]).toBe("^4.6.7");
    expect(pkg.dependencies["next"]).toMatch(/^\^15\.5\./);
    expect(pkg.dependencies["@prisma/client"]).toMatch(/^\^6\.19\./);

    const nextConfig = readProjectFile("next.config.ts");
    expect(nextConfig).toContain('"avatars.githubusercontent.com"');
    expect(nextConfig).not.toContain('"**"');
    expect(nextConfig).not.toContain("hostname: \"*\"");
  });
});
