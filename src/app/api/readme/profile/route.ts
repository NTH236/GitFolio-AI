import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  ProfileReadmeUserNotFoundError,
  ProfileReadmeValidationError,
  getOrCreateProfileReadmeDraft,
  profileReadmeUpdateInputSchema,
  updateProfileReadmeDraft,
} from "@/services/profile-readme.service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function GET() {
  const { session, response } = await requireAuthSession();
  if (response) {
    return response;
  }

  try {
    const result = await getOrCreateProfileReadmeDraft(session.user.id);
    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof ProfileReadmeUserNotFoundError) {
      return NextResponse.json(
        { error: "User profile not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (error instanceof ProfileReadmeValidationError) {
      return NextResponse.json(
        { error: error.message, issues: error.issues },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected error loading GitHub Profile README draft", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to load profile README draft right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(request: NextRequest) {
  const { session, response } = await requireAuthSession();
  if (response) {
    return response;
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

  const parsed = profileReadmeUpdateInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid profile README update payload.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const updated = await updateProfileReadmeDraft(session.user.id, parsed.data);
    try {
      revalidatePath("/dashboard/readme/profile");
    } catch {
      // Safe no-op outside Next.js request store (e.g., direct route unit tests)
    }
    return NextResponse.json(
      {
        draft: updated.draft,
        completeness: updated.completeness,
        sourceSummary: updated.sourceSummary,
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    if (error instanceof ProfileReadmeValidationError) {
      return NextResponse.json(
        { error: error.message, issues: error.issues },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (error instanceof ProfileReadmeUserNotFoundError) {
      return NextResponse.json(
        { error: "User profile not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected error saving GitHub Profile README draft", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to save profile README draft right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

