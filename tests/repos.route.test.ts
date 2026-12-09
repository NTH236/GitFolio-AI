import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const requireAuthSessionMock = vi.fn();
const getTokenMock = vi.fn();
const listUserRepositoriesMock = vi.fn();
const syncUserRepositoriesMock = vi.fn();

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("next-auth/jwt", () => ({
  getToken: (...args: unknown[]) => getTokenMock(...args),
}));

vi.mock("@/services/github.service", async () => {
  const actual = await vi.importActual<typeof import("@/services/github.service")>(
    "@/services/github.service"
  );
  return {
    ...actual,
    listUserRepositories: (...args: unknown[]) => listUserRepositoriesMock(...args),
    syncUserRepositories: (...args: unknown[]) => syncUserRepositoriesMock(...args),
  };
});

import { GET, POST } from "@/app/api/repos/route";
import { GithubRateLimitError, GithubUpstreamError } from "@/services/github.service";
import { logger } from "@/lib/logger";

function authenticatedResult() {
  return {
    session: {
      user: {
        id: "user_1",
        username: "nth236",
        name: "Alpha",
        email: "alpha@example.com",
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

describe("GET /api/repos", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("returns 401 when request is unauthenticated", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(unauthenticatedResult());

    const req = new NextRequest("http://localhost:3000/api/repos");
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(listUserRepositoriesMock).not.toHaveBeenCalled();
  });

  it("defaults includeForks to false and returns cached repositories with no-store header", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    listUserRepositoriesMock.mockResolvedValueOnce({
      repositories: [{ id: "repo_1", name: "gitfolio-ai" }],
      lastSyncedAt: "2026-12-08T10:00:00.000Z",
    });

    const req = new NextRequest("http://localhost:3000/api/repos");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(listUserRepositoriesMock).toHaveBeenCalledWith("user_1", { includeForks: false });
    expect(body).toEqual({
      repositories: [{ id: "repo_1", name: "gitfolio-ai" }],
      lastSyncedAt: "2026-12-08T10:00:00.000Z",
    });
  });

  it("parses includeForks=true and rejects invalid query parameter values with 400", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    listUserRepositoriesMock.mockResolvedValueOnce({ repositories: [], lastSyncedAt: null });

    const validRes = await GET(new NextRequest("http://localhost:3000/api/repos?includeForks=true"));
    expect(validRes.status).toBe(200);
    expect(listUserRepositoriesMock).toHaveBeenCalledWith("user_1", { includeForks: true });

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    const invalidRes = await GET(
      new NextRequest("http://localhost:3000/api/repos?includeForks=invalid")
    );
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 500 without exposing stack traces when database query fails", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    listUserRepositoriesMock.mockRejectedValueOnce(new Error("DB timeout"));
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    const res = await GET(new NextRequest("http://localhost:3000/api/repos"));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ error: "Failed to load repositories." });
  });
});

describe("POST /api/repos", () => {
  const originalAuthSecret = process.env.AUTH_SECRET;

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    if (originalAuthSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalAuthSecret;
    }
  });

  it("returns 401 when unauthenticated", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(unauthenticatedResult());

    const req = new NextRequest("http://localhost:3000/api/repos", { method: "POST" });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(syncUserRepositoriesMock).not.toHaveBeenCalled();
  });

  it("reads server-side GitHub accessToken from JWT via getToken and never leaks it in response", async () => {
    process.env.AUTH_SECRET = "test-secret-for-unit-test";
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    getTokenMock.mockResolvedValueOnce({
      userId: "user_1",
      username: "nth236",
      accessToken: "server-only-oauth-token-placeholder",
    });
    syncUserRepositoriesMock.mockResolvedValueOnce({
      syncedCount: 2,
      repositories: [{ id: "repo_1", fullName: "nth236/gitfolio-ai" }],
      syncedAt: "2026-12-08T10:30:00.000Z",
    });

    const req = new NextRequest("http://localhost:3000/api/repos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ includeForks: true }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getTokenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        req,
        secret: "test-secret-for-unit-test",
        cookieName: "authjs.session-token",
        secureCookie: false,
      })
    );
    expect(syncUserRepositoriesMock).toHaveBeenCalledWith({
      userId: "user_1",
      username: "nth236",
      accessToken: "server-only-oauth-token-placeholder",
      includeForks: true,
    });
    expect(JSON.stringify(body)).not.toContain("server-only-oauth-token-placeholder");
    expect(body).toEqual({
      syncedCount: 2,
      repositories: [{ id: "repo_1", fullName: "nth236/gitfolio-ai" }],
      syncedAt: "2026-12-08T10:30:00.000Z",
    });
  });

  it("falls back safely when getToken throws or returns no token", async () => {
    process.env.AUTH_SECRET = "test-secret-for-unit-test";
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    getTokenMock.mockRejectedValueOnce(new Error("JWT decode error"));
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    syncUserRepositoriesMock.mockResolvedValueOnce({
      syncedCount: 0,
      repositories: [],
      syncedAt: "2026-12-08T10:30:00.000Z",
    });

    const req = new NextRequest("http://localhost:3000/api/repos", { method: "POST" });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(syncUserRepositoriesMock).toHaveBeenCalledWith({
      userId: "user_1",
      username: "nth236",
      accessToken: undefined,
      includeForks: false,
    });
  });

  it("returns 400 for malformed JSON or invalid body payload", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    const badJsonRes = await POST(
      new NextRequest("http://localhost:3000/api/repos", {
        method: "POST",
        body: "{not-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    const badSchemaRes = await POST(
      new NextRequest("http://localhost:3000/api/repos", {
        method: "POST",
        body: JSON.stringify({ includeForks: "yes" }),
      })
    );
    expect(badSchemaRes.status).toBe(400);
  });

  it("returns 429 with resetAt and Retry-After header on GithubRateLimitError", async () => {
    delete process.env.AUTH_SECRET;
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    syncUserRepositoriesMock.mockRejectedValueOnce(
      new GithubRateLimitError({
        statusCode: 403,
        resetAt: "2026-12-08T11:00:00.000Z",
        retryAfterSeconds: 300,
      })
    );

    const res = await POST(new NextRequest("http://localhost:3000/api/repos", { method: "POST" }));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("300");
    expect(body).toEqual({
      error: "GitHub API rate limit exceeded. Try again after 2026-12-08T11:00:00.000Z.",
      resetAt: "2026-12-08T11:00:00.000Z",
      retryAfterSeconds: 300,
    });
  });

  it("returns 502 on GithubUpstreamError and unexpected sync errors", async () => {
    delete process.env.AUTH_SECRET;
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    syncUserRepositoriesMock.mockRejectedValueOnce(
      new GithubUpstreamError("Failed to fetch repositories from GitHub.", 503)
    );
    const upstreamRes = await POST(
      new NextRequest("http://localhost:3000/api/repos", { method: "POST" })
    );
    expect(upstreamRes.status).toBe(502);
    expect(await upstreamRes.json()).toEqual({
      error: "Failed to fetch repositories from GitHub.",
    });

    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    syncUserRepositoriesMock.mockRejectedValueOnce(new Error("Socket hang up"));
    const unexpectedRes = await POST(
      new NextRequest("http://localhost:3000/api/repos", { method: "POST" })
    );
    expect(unexpectedRes.status).toBe(502);
    expect(await unexpectedRes.json()).toEqual({
      error: "Failed to synchronize repositories from GitHub.",
    });
  });
});

