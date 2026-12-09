import { PortfolioStatus, PortfolioTheme, type Portfolio, type User } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSlugCandidate,
  syncGithubUserAndPortfolio,
  type AuthUserDbClient,
} from "@/services/auth-user.service";

function createFakeUser(overrides: Partial<User> = {}): User {
  const now = new Date("2026-12-07T00:00:00.000Z");
  return {
    id: "usr_1",
    githubId: "123456",
    username: "nth236",
    displayName: "Nguyen Hoang",
    email: "nth236@example.com",
    avatarUrl: "https://avatars.githubusercontent.com/u/123456",
    headline: null,
    bio: "CS student building DevOps tools",
    socialLinksJson: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createFakePortfolio(overrides: Partial<Portfolio> = {}): Portfolio {
  const now = new Date("2026-12-07T00:00:00.000Z");
  return {
    id: "port_1",
    userId: "usr_1",
    slug: "nth236",
    theme: PortfolioTheme.MINIMAL_LIGHT,
    status: PortfolioStatus.DRAFT,
    cvDataJson: {},
    publishedAt: null,
    updatedAt: now,
    ...overrides,
  };
}

function createMockDb() {
  const upsert = vi.fn();
  const findUnique = vi.fn();
  const create = vi.fn();

  const db: AuthUserDbClient = {
    user: { upsert },
    portfolio: { findUnique, create },
  };

  return { db, upsert, findUnique, create };
}

describe("auth-user.service: syncGithubUserAndPortfolio", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("upserts a first-time GitHub user and creates a default DRAFT MINIMAL_LIGHT portfolio", async () => {
    const { db, upsert, findUnique, create } = createMockDb();
    const fakeUser = createFakeUser();
    const fakePortfolio = createFakePortfolio();

    upsert.mockResolvedValueOnce(fakeUser);
    findUnique.mockResolvedValueOnce(null); // no portfolio for userId
    findUnique.mockResolvedValueOnce(null); // slug "nth236" is free
    create.mockResolvedValueOnce(fakePortfolio);

    const result = await syncGithubUserAndPortfolio(
      {
        githubId: "123456",
        username: "nth236",
        displayName: "Nguyen Hoang",
        email: "nth236@example.com",
        avatarUrl: "https://avatars.githubusercontent.com/u/123456",
        bio: "CS student building DevOps tools",
      },
      db
    );

    expect(upsert).toHaveBeenCalledWith({
      where: { githubId: "123456" },
      create: {
        githubId: "123456",
        username: "nth236",
        displayName: "Nguyen Hoang",
        email: "nth236@example.com",
        avatarUrl: "https://avatars.githubusercontent.com/u/123456",
        bio: "CS student building DevOps tools",
      },
      update: {
        username: "nth236",
        displayName: "Nguyen Hoang",
        email: "nth236@example.com",
        avatarUrl: "https://avatars.githubusercontent.com/u/123456",
        bio: "CS student building DevOps tools",
      },
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "usr_1",
        slug: "nth236",
        theme: PortfolioTheme.MINIMAL_LIGHT,
        status: PortfolioStatus.DRAFT,
      },
    });

    expect(result).toEqual({
      id: "usr_1",
      githubId: "123456",
      username: "nth236",
      displayName: "Nguyen Hoang",
      email: "nth236@example.com",
      avatarUrl: "https://avatars.githubusercontent.com/u/123456",
      portfolioId: "port_1",
      portfolioSlug: "nth236",
    });
  });

  it("is idempotent on repeat login and preserves existing published portfolio settings", async () => {
    const { db, upsert, findUnique, create } = createMockDb();
    const fakeUser = createFakeUser({ displayName: "Updated Display Name" });
    const existingPortfolio = createFakePortfolio({
      status: PortfolioStatus.PUBLISHED,
      theme: PortfolioTheme.DEVELOPER_DARK,
      slug: "custom-slug",
    });

    upsert.mockResolvedValueOnce(fakeUser);
    findUnique.mockResolvedValueOnce(existingPortfolio);

    const result = await syncGithubUserAndPortfolio(
      {
        githubId: "123456",
        username: "nth236",
        displayName: "Updated Display Name",
      },
      db
    );

    expect(create).not.toHaveBeenCalled();
    expect(result.portfolioId).toBe("port_1");
    expect(result.portfolioSlug).toBe("custom-slug");
  });

  it("handles missing optional email, bio, avatarUrl, and blank displayName gracefully", async () => {
    const { db, upsert, findUnique, create } = createMockDb();
    const fakeUser = createFakeUser({
      displayName: "student-dev",
      username: "student-dev",
      email: null,
      avatarUrl: null,
      bio: null,
    });
    const fakePortfolio = createFakePortfolio({ slug: "student-dev" });

    upsert.mockResolvedValueOnce(fakeUser);
    findUnique.mockResolvedValueOnce(null);
    findUnique.mockResolvedValueOnce(null);
    create.mockResolvedValueOnce(fakePortfolio);

    const result = await syncGithubUserAndPortfolio(
      {
        githubId: "998877",
        username: "student-dev",
        displayName: "   ",
      },
      db
    );

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          displayName: "student-dev",
          email: null,
          avatarUrl: null,
          bio: null,
        }),
      })
    );
    expect(result.email).toBeNull();
    expect(result.avatarUrl).toBeNull();
    expect(result.displayName).toBe("student-dev");
  });

  it("resolves portfolio slug collisions with deterministic githubId suffix", async () => {
    const { db, upsert, findUnique, create } = createMockDb();
    const fakeUser = createFakeUser({ id: "usr_2", githubId: "987654", username: "alex" });
    const otherUsersPortfolio = createFakePortfolio({ id: "port_other", userId: "usr_other", slug: "alex" });
    const createdPortfolio = createFakePortfolio({
      id: "port_2",
      userId: "usr_2",
      slug: "alex-7654",
    });

    upsert.mockResolvedValueOnce(fakeUser);
    findUnique.mockResolvedValueOnce(null); // no portfolio for usr_2
    findUnique.mockResolvedValueOnce(otherUsersPortfolio); // slug "alex" already taken
    findUnique.mockResolvedValueOnce(null); // slug "alex-7654" is available
    create.mockResolvedValueOnce(createdPortfolio);

    const result = await syncGithubUserAndPortfolio(
      {
        githubId: "987654",
        username: "alex",
        displayName: "Alex",
      },
      db
    );

    expect(create).toHaveBeenCalledWith({
      data: {
        userId: "usr_2",
        slug: "alex-7654",
        theme: PortfolioTheme.MINIMAL_LIGHT,
        status: PortfolioStatus.DRAFT,
      },
    });
    expect(result.portfolioSlug).toBe("alex-7654");
  });

  it("retries gracefully when Prisma throws a P2002 unique constraint error on slug", async () => {
    const { db, upsert, findUnique, create } = createMockDb();
    const fakeUser = createFakeUser({ id: "usr_3", githubId: "554321", username: "sam" });
    const createdPortfolio = createFakePortfolio({
      id: "port_3",
      userId: "usr_3",
      slug: "sam-4321",
    });

    upsert.mockResolvedValueOnce(fakeUser);
    findUnique.mockResolvedValueOnce(null); // no portfolio for usr_3
    findUnique.mockResolvedValueOnce(null); // attempt 0 thinks "sam" is free
    create.mockRejectedValueOnce({ code: "P2002", meta: { target: ["slug"] } });
    findUnique.mockResolvedValueOnce(null); // attempt 1 checks "sam-4321"
    create.mockResolvedValueOnce(createdPortfolio);

    const result = await syncGithubUserAndPortfolio(
      {
        githubId: "554321",
        username: "sam",
        displayName: "Sam",
      },
      db
    );

    expect(create).toHaveBeenCalledTimes(2);
    expect(result.portfolioSlug).toBe("sam-4321");
  });

  it("returns existing portfolio if concurrent login triggers P2002 on userId", async () => {
    const { db, upsert, findUnique, create } = createMockDb();
    const fakeUser = createFakeUser({ id: "usr_4", githubId: "112233", username: "linh" });
    const concurrentPortfolio = createFakePortfolio({
      id: "port_4",
      userId: "usr_4",
      slug: "linh",
    });

    upsert.mockResolvedValueOnce(fakeUser);
    findUnique.mockResolvedValueOnce(null); // initial check
    findUnique.mockResolvedValueOnce(null); // slug check
    create.mockRejectedValueOnce({ code: "P2002", meta: { target: "userId" } });
    findUnique.mockResolvedValueOnce(concurrentPortfolio); // recovery lookup

    const result = await syncGithubUserAndPortfolio(
      {
        githubId: "112233",
        username: "linh",
        displayName: "Linh",
      },
      db
    );

    expect(result.portfolioId).toBe("port_4");
    expect(result.portfolioSlug).toBe("linh");
  });

  it("throws when githubId or username is missing and builds clean fallback slugs", async () => {
    const { db } = createMockDb();

    await expect(
      syncGithubUserAndPortfolio(
        { githubId: "", username: "valid", displayName: "Valid" },
        db
      )
    ).rejects.toThrow(/githubId and username/);

    expect(buildSlugCandidate("dev_user", "987654", 0)).toBe("dev_user");
    expect(buildSlugCandidate("dev_user", "987654", 1)).toBe("dev_user-7654");
    expect(buildSlugCandidate("dev_user", "987654", 2)).toBe("dev_user-7654-2");
    expect(buildSlugCandidate("!!!", "987654", 0)).toBe("user-987654");
  });
});

