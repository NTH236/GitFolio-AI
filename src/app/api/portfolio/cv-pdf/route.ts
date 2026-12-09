import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  renderAtsResumePdfBuffer,
  sanitizePdfFilename,
} from "@/components/cv/AtsResumePdf";
import { requireAuthSession } from "@/lib/auth-guard";
import { logger } from "@/lib/logger";
import {
  PortfolioUserNotFoundError,
  cvDataSchema,
  getOrHydrateUserPortfolio,
  normalizeCvData,
  type CvData,
} from "@/services/portfolio.service";

export const runtime = "nodejs";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

const exportPdfBodySchema = z
  .object({
    cvData: cvDataSchema,
  })
  .strict();

async function buildPdfResponse(
  userId: string,
  username: string,
  cvData: CvData,
  source: "GET" | "POST"
): Promise<NextResponse> {
  const startedAt = Date.now();
  const normalized = normalizeCvData(cvData);
  const pdfBuffer = await renderAtsResumePdfBuffer(normalized);
  const latencyMs = Math.max(0, Date.now() - startedAt);
  const filename = sanitizePdfFilename(username);
  const visibleProjectsCount = normalized.projects.filter((project) => project.visible).length;

  logger.info("Generated ATS CV PDF export", {
    userId,
    source,
    sizeBytes: pdfBuffer.byteLength,
    latencyMs,
    visibleProjectsCount,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(pdfBuffer.byteLength),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET() {
  const { session, response } = await requireAuthSession();
  if (response) {
    return response;
  }

  try {
    const { cvData } = await getOrHydrateUserPortfolio(session.user.id);
    return await buildPdfResponse(session.user.id, session.user.username, cvData, "GET");
  } catch (error) {
    if (error instanceof PortfolioUserNotFoundError) {
      return NextResponse.json(
        { error: "Portfolio user record not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    logger.error("Failed to generate ATS CV PDF via GET", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to generate CV PDF right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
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

  const parsed = exportPdfBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid CV data payload.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    return await buildPdfResponse(
      session.user.id,
      session.user.username,
      parsed.data.cvData,
      "POST"
    );
  } catch (error) {
    logger.error("Failed to generate ATS CV PDF via POST", {
      userId: session.user.id,
      error,
    });
    return NextResponse.json(
      { error: "Unable to generate CV PDF right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

