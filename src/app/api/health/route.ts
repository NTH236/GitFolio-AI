import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export interface HealthResponse {
  status: "ok" | "degraded";
  db: "up" | "down";
  latencyMs: number;
  timestamp: string;
  commit?: string;
}

function getDeployedCommitSha(): string | undefined {
  const commit = process.env.RENDER_GIT_COMMIT?.trim();
  return commit && commit.length > 0 ? commit : undefined;
}

export async function GET(): Promise<NextResponse<HealthResponse>> {
  const startedAt = performance.now();
  const timestamp = new Date().toISOString();
  const commit = getDeployedCommitSha();

  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

    return NextResponse.json(
      {
        status: "ok",
        db: "up",
        latencyMs,
        timestamp,
        ...(commit ? { commit } : {}),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

    logger.error("Health check failed: database unreachable", {
      latencyMs,
      error,
    });

    return NextResponse.json(
      {
        status: "degraded",
        db: "down",
        latencyMs,
        timestamp,
        ...(commit ? { commit } : {}),
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}

