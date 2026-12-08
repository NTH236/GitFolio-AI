import type { Session } from "next-auth";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";

export interface AuthenticatedSession {
  user: {
    id: string;
    username: string;
    name: string | null;
    email: string | null;
    image: string | null;
  };
  expires: string;
}

export type AuthGuardResult =
  | { session: AuthenticatedSession; response: null }
  | { session: null; response: NextResponse<{ error: string }> };

function unauthorizedResult(): AuthGuardResult {
  return {
    session: null,
    response: NextResponse.json(
      { error: "Unauthorized" },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    ),
  };
}

export async function requireAuthSession(
  getSession: () => Promise<Session | null> = () => auth()
): Promise<AuthGuardResult> {
  let rawSession: Session | null;
  try {
    rawSession = await getSession();
  } catch (error) {
    logger.error("Failed to resolve auth session in requireAuthSession", { error });
    return unauthorizedResult();
  }

  if (!rawSession?.user?.id || !rawSession.user.username) {
    return unauthorizedResult();
  }

  const safeSession: AuthenticatedSession = {
    user: {
      id: rawSession.user.id,
      username: rawSession.user.username,
      name: rawSession.user.name ?? null,
      email: rawSession.user.email ?? null,
      image: rawSession.user.image ?? null,
    },
    expires: rawSession.expires,
  };

  return {
    session: safeSession,
    response: null,
  };
}

