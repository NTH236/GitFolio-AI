import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  MAX_REPO_ID_LENGTH,
  ReadmeRepositoryNotFoundError,
  ReadmeValidationError,
  getOrCreateReadmeDraft,
  readmeUpdateInputSchema,
  updateReadmeDraft,
} from "@/services/readme.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

interface RouteContext {
  params: Promise<{ repoId: string }>;
}

async function resolveValidRepoId(context: RouteContext): Promise<string | null> {
  const resolved = await context.params;
  const repoId = typeof resolved?.repoId === "string" ? resolved.repoId.trim() : "";
  if (!repoId || repoId.length > MAX_REPO_ID_LENGTH) {
    return null;
  }
  return repoId;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { session, response } = await requireAuthSession();
  if (response) {
    return response;
  }

  const repoId = await resolveValidRepoId(context);
  if (!repoId) {
    return NextResponse.json(
      { error: "Invalid repository ID." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const result = await getOrCreateReadmeDraft(session.user.id, repoId);
    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof ReadmeRepositoryNotFoundError) {
      return NextResponse.json(
        { error: "Repository not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected error loading README draft", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to load README draft right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const { session, response } = await requireAuthSession();
  if (response) {
    return response;
  }

  const repoId = await resolveValidRepoId(context);
  if (!repoId) {
    return NextResponse.json(
      { error: "Invalid repository ID." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = readmeUpdateInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid README update payload.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const updated = await updateReadmeDraft(session.user.id, repoId, parsed.data);
    try {
      revalidatePath("/dashboard/readme");
      revalidatePath(`/dashboard/readme/${encodeURIComponent(repoId)}`);
    } catch {
      // Safe no-op outside Next.js request store (e.g., direct route unit tests)
    }
    return NextResponse.json(updated, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof ReadmeValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (error instanceof ReadmeRepositoryNotFoundError) {
      return NextResponse.json(
        { error: "Repository not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected error updating README draft", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to save README draft right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

