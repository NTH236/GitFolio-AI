import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const requireAuthSessionMock = vi.fn();
const getTokenMock = vi.fn();
const analyzeWithResilienceMock = vi.fn();

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("next-auth/jwt", () => ({
  getToken: (...args: unknown[]) => getTokenMock(...args),
}));

vi.mock("@/agent/fallback", async () => {
  const actual = await vi.importActual<typeof import("@/agent/fallback")>("@/agent/fallback");
  return {
    ...actual,
    analyzeRepositoryWithResilience: (...args: unknown[]) => analyzeWithResilienceMock(...args),
  };
});

import { POST } from "@/app/api/agent/analyze/route";
import { EmptyRepositoryError, RepositoryNotFoundError } from "@/agent/fallback";
import { logger } from "@/lib/logger";
import { AnalysisRateLimitError } from "@/services/rate-limit.service";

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

describe("POST /api/agent/analyze", () => {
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

  it("returns 401 Unauthorized when unauthenticated", async () => {
    requireAuthSessionMock.mockResolvedValueOnce(unauthenticatedResult());

    const res = await POST(
      new NextRequest("http://localhost:3000/api/agent/analyze", {
        method: "POST",
        body: JSON.stringify({ repositoryId: "repo_1" }),
      })
    );

    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(analyzeWithResilienceMock).not.toHaveBeenCalled();
  });

  it("rejects empty body, malformed JSON, missing repositoryId, and extra fields with 400", async () => {
    const badPayloads = ["", "{bad-json", JSON.stringify({}), JSON.stringify({ repositoryId: "repo_1", extra: true })];

    for (const payload of badPayloads) {
      requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
      const res = await POST(
        new NextRequest("http://localhost:3000/api/agent/analyze", {
          method: "POST",
          body: payload,
        })
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    expect(analyzeWithResilienceMock).not.toHaveBeenCalled();
  });

  it("passes server-side GitHub OAuth token from JWT without leaking it in response", async () => {
    process.env.AUTH_SECRET = "unit-test-auth-secret";
    const syntheticToken = ["oauth_", "serverOnlyTokenValue999"].join("");
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    getTokenMock.mockResolvedValueOnce({
      userId: "user_1",
      username: "nth236",
      accessToken: syntheticToken,
    });
    analyzeWithResilienceMock.mockResolvedValueOnce({
      analysis: { projectTitle: "GitFolio AI" },
      providerUsed: "GEMINI",
      cached: false,
      fallbackTriggered: false,
      latencyMs: 920,
      quota: { allowed: true, used: 1, limit: 10, remaining: 9, resetAt: null },
    });

    const req = new NextRequest("http://localhost:3000/api/agent/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repositoryId: "repo_1", forceRefresh: true }),
    });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(analyzeWithResilienceMock).toHaveBeenCalledWith({
      userId: "user_1",
      repositoryId: "repo_1",
      forceRefresh: true,
      githubAccessToken: syntheticToken,
    });
    expect(JSON.stringify(body)).not.toContain(syntheticToken);
    expect(body).toMatchObject({
      providerUsed: "GEMINI",
      cached: false,
      fallbackTriggered: false,
    });
  });

  it("maps EmptyRepositoryError -> 400, RepositoryNotFoundError (IDOR) -> 404, AnalysisRateLimitError -> 429 with Retry-After, and unexpected -> 500", async () => {
    delete process.env.AUTH_SECRET;
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    // 400 Empty repo
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    analyzeWithResilienceMock.mockRejectedValueOnce(new EmptyRepositoryError("nth236/empty"));
    const emptyRes = await POST(
      new NextRequest("http://localhost:3000/api/agent/analyze", {
        method: "POST",
        body: JSON.stringify({ repositoryId: "repo_empty" }),
      })
    );
    expect(emptyRes.status).toBe(400);

    // 404 IDOR / missing repo
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    analyzeWithResilienceMock.mockRejectedValueOnce(new RepositoryNotFoundError("repo_other_user"));
    const notFoundRes = await POST(
      new NextRequest("http://localhost:3000/api/agent/analyze", {
        method: "POST",
        body: JSON.stringify({ repositoryId: "repo_other_user" }),
      })
    );
    expect(notFoundRes.status).toBe(404);
    expect(await notFoundRes.json()).toEqual({ error: "Repository not found." });

    // 429 Rate limit with Retry-After header
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    analyzeWithResilienceMock.mockRejectedValueOnce(
      new AnalysisRateLimitError(
        {
          allowed: false,
          used: 10,
          limit: 10,
          remaining: 0,
          resetAt: "2026-12-09T12:00:00.000Z",
        },
        new Date("2026-12-09T11:00:00.000Z")
      )
    );
    const rateRes = await POST(
      new NextRequest("http://localhost:3000/api/agent/analyze", {
        method: "POST",
        body: JSON.stringify({ repositoryId: "repo_1" }),
      })
    );
    const rateBody = await rateRes.json();
    expect(rateRes.status).toBe(429);
    expect(rateRes.headers.get("retry-after")).toBe("3600");
    expect(rateBody.quota.remaining).toBe(0);

    // 500 Unexpected error without stack leak
    requireAuthSessionMock.mockResolvedValueOnce(authenticatedResult());
    analyzeWithResilienceMock.mockRejectedValueOnce(new Error("Internal postgres pool failure"));
    const errRes = await POST(
      new NextRequest("http://localhost:3000/api/agent/analyze", {
        method: "POST",
        body: JSON.stringify({ repositoryId: "repo_1" }),
      })
    );
    const errBody = await errRes.json();
    expect(errRes.status).toBe(500);
    expect(errBody).toEqual({ error: "Failed to analyze repository." });
  });
});

