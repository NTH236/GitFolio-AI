import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  PortfolioUserNotFoundError,
  PortfolioValidationError,
  getOrHydrateUserPortfolio,
  portfolioUpdateInputSchema,
  updateUserPortfolio,
} from "@/services/portfolio.service";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function GET() {
  const { session, response } = await requireAuthSession();
  if (response) {
    return response;
  }

  try {
    const result = await getOrHydrateUserPortfolio(session.user.id);
    return NextResponse.json(result, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof PortfolioUserNotFoundError) {
      return NextResponse.json(
        { error: "Portfolio user record not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected error loading user portfolio", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to load portfolio right now. Please try again." },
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

  const parsed = portfolioUpdateInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid portfolio payload.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const updated = await updateUserPortfolio(session.user.id, parsed.data);
    try {
      revalidatePath("/dashboard/cv");
      revalidatePath("/dashboard/portfolio");
      revalidatePath("/dashboard/readme/profile");
    } catch {
      // Safe no-op outside Next.js request store (e.g., direct route unit tests)
    }
    return NextResponse.json(updated, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    if (error instanceof PortfolioValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (error instanceof PortfolioUserNotFoundError) {
      return NextResponse.json(
        { error: "Portfolio user record not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Unexpected error updating user portfolio", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to save portfolio right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

