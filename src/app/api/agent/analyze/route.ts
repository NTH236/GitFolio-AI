import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { z } from "zod";
import {
  EmptyRepositoryError,
  RepositoryNotFoundError,
  analyzeRepositoryWithResilience,
} from "@/agent/fallback";
import { requireAuthSession } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import { AnalysisRateLimitError } from "@/services/rate-limit.service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const analyzeRequestSchema = z
  .object({
    repositoryId: z.string().trim().min(1),
    forceRefresh: z.boolean().optional().default(false),
  })
  .strict();

async function resolveGithubAccessToken(request: NextRequest): Promise<string | undefined> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    return undefined;
  }

  const isProduction = process.env.NODE_ENV === "production";
  const cookieName = isProduction
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";

  try {
    const token = await getToken({
      req: request,
      secret,
      cookieName,
      secureCookie: isProduction,
    });
    if (typeof token?.accessToken === "string" && token.accessToken.trim().length > 0) {
      return token.accessToken;
    }
    return undefined;
  } catch (error) {
    logger.warn("Unable to read GitHub access token from session JWT; falling back to public API", {
      error,
    });
    return undefined;
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await requireAuthSession();
  if (authResult.response) {
    return authResult.response;
  }

  const rawBody = await request.text();
  if (rawBody.trim().length === 0) {
    return NextResponse.json(
      { error: "Request body is required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Malformed JSON request body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const bodyResult = analyzeRequestSchema.safeParse(parsedJson);
  if (!bodyResult.success) {
    return NextResponse.json(
      { error: "Invalid request payload. Expected { repositoryId: string, forceRefresh?: boolean }." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const githubAccessToken = await resolveGithubAccessToken(request);

  try {
    const result = await analyzeRepositoryWithResilience({
      userId: authResult.session.user.id,
      repositoryId: bodyResult.data.repositoryId,
      forceRefresh: bodyResult.data.forceRefresh,
      githubAccessToken,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof EmptyRepositoryError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (error instanceof RepositoryNotFoundError) {
      return NextResponse.json(
        { error: "Repository not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (error instanceof AnalysisRateLimitError) {
      return NextResponse.json(
        {
          error: error.message,
          resetAt: error.resetAt,
          retryAfterSeconds: error.retryAfterSeconds,
          quota: error.quota,
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(error.retryAfterSeconds),
          },
        }
      );
    }

    logger.error("Unexpected failure in POST /api/agent/analyze", {
      userId: authResult.session.user.id,
      repositoryId: bodyResult.data.repositoryId,
      error,
    });

    return NextResponse.json(
      { error: "Failed to analyze repository." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

