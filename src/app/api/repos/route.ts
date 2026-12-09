import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { z } from "zod";
import { requireAuthSession } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  GithubRateLimitError,
  GithubUpstreamError,
  listUserRepositories,
  syncUserRepositories,
} from "@/services/github.service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const listReposQuerySchema = z.object({
  includeForks: z
    .enum(["true", "false"])
    .optional()
    .default("false")
    .transform((value) => value === "true"),
});

const syncReposBodySchema = z
  .object({
    includeForks: z.boolean().optional(),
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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authResult = await requireAuthSession();
  if (authResult.response) {
    return authResult.response;
  }

  const rawIncludeForks = request.nextUrl.searchParams.get("includeForks");
  const queryResult = listReposQuerySchema.safeParse({
    includeForks: rawIncludeForks ?? undefined,
  });

  if (!queryResult.success) {
    return NextResponse.json(
      { error: "Invalid query parameters. Expected includeForks=true|false." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { repositories, lastSyncedAt } = await listUserRepositories(authResult.session.user.id, {
      includeForks: queryResult.data.includeForks,
    });

    return NextResponse.json(
      { repositories, lastSyncedAt },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    logger.error("Failed to list user repositories", {
      userId: authResult.session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Failed to load repositories." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const authResult = await requireAuthSession();
  if (authResult.response) {
    return authResult.response;
  }

  const rawQueryIncludeForks = request.nextUrl.searchParams.get("includeForks");
  const queryResult = listReposQuerySchema.safeParse({
    includeForks: rawQueryIncludeForks ?? undefined,
  });

  if (!queryResult.success) {
    return NextResponse.json(
      { error: "Invalid query parameters. Expected includeForks=true|false." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let bodyIncludeForks: boolean | undefined;
  const rawBody = await request.text();
  if (rawBody.trim().length > 0) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Malformed JSON request body." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const bodyResult = syncReposBodySchema.safeParse(parsedJson);
    if (!bodyResult.success) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    bodyIncludeForks = bodyResult.data.includeForks;
  }

  const includeForks = bodyIncludeForks ?? queryResult.data.includeForks;
  const accessToken = await resolveGithubAccessToken(request);

  try {
    const result = await syncUserRepositories({
      userId: authResult.session.user.id,
      username: authResult.session.user.username,
      accessToken,
      includeForks,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof GithubRateLimitError) {
      logger.warn("GitHub API rate limit encountered during repository sync", {
        userId: authResult.session.user.id,
        statusCode: error.statusCode,
        resetAt: error.resetAt,
      });

      const headers: Record<string, string> = { ...NO_STORE_HEADERS };
      if (error.retryAfterSeconds !== null) {
        headers["Retry-After"] = String(error.retryAfterSeconds);
      }

      return NextResponse.json(
        {
          error: error.message,
          resetAt: error.resetAt,
          retryAfterSeconds: error.retryAfterSeconds,
        },
        { status: 429, headers }
      );
    }

    if (error instanceof GithubUpstreamError) {
      logger.error("Upstream GitHub error during repository sync", {
        userId: authResult.session.user.id,
        statusCode: error.statusCode,
        message: error.message,
      });

      return NextResponse.json(
        { error: error.message },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected failure during repository sync", {
      userId: authResult.session.user.id,
      error,
    });

    return NextResponse.json(
      { error: "Failed to synchronize repositories from GitHub." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}

