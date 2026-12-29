import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface LiveResponse {
  status: "alive";
  timestamp: string;
  commit?: string;
}

function getDeployedCommitSha(): string | undefined {
  const commit = process.env.RENDER_GIT_COMMIT?.trim();
  return commit && commit.length > 0 ? commit : undefined;
}

/**
 * Shallow Liveness Probe (`GET /api/live`).
 *
 * Intentionally performs ZERO external or database calls so that:
 * 1. Render's 5-second container health check and UptimeRobot's 5-minute keep-alive
 *    never wake Neon Serverless PostgreSQL out of auto-suspend (FinOps scale-to-zero).
 * 2. Transient external DB outages never trigger useless container restart crash-loops.
 *
 * For deep end-to-end DB readiness verification (e.g., CD post-deploy smoke tests),
 * use `GET /api/health`.
 */
export async function GET(): Promise<NextResponse<LiveResponse>> {
  const timestamp = new Date().toISOString();
  const commit = getDeployedCommitSha();

  return NextResponse.json(
    {
      status: "alive",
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
}
