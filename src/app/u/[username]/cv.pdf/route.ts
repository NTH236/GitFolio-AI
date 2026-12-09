import { NextRequest, NextResponse } from "next/server";
import {
  renderAtsResumePdfBuffer,
  sanitizePdfFilename,
} from "@/components/cv/AtsResumePdf";
import { logger } from "@/lib/logger";
import { getPublicPortfolioByUsername } from "@/services/portfolio.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ username: string }> }
) {
  const { username } = await context.params;
  const trimmedUsername = typeof username === "string" ? username.trim() : "";

  if (!trimmedUsername) {
    return NextResponse.json(
      { error: "Portfolio CV not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const publicData = await getPublicPortfolioByUsername(trimmedUsername);
    if (!publicData || !publicData.showCvDownload) {
      return NextResponse.json(
        { error: "Portfolio CV not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const startedAt = Date.now();
    const pdfBuffer = await renderAtsResumePdfBuffer(publicData.cvData);
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const filename = sanitizePdfFilename(publicData.slug);

    logger.info("Generated public portfolio CV PDF", {
      slug: publicData.slug,
      sizeBytes: pdfBuffer.byteLength,
      latencyMs,
      visibleProjectsCount: publicData.cvData.projects.length,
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
  } catch (error) {
    logger.error("Failed to generate public portfolio CV PDF", {
      username: trimmedUsername,
      error,
    });
    return NextResponse.json(
      { error: "Unable to generate CV PDF right now. Please try again." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

