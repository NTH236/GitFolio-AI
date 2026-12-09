import type { Instrumentation } from "next";
import { captureException, redactInlineSecrets } from "@/lib/sentry";

/**
 * Strips query parameters and fragments from request paths so OAuth codes,
 * tokens, or sensitive query strings are never sent to Sentry.
 */
export function sanitizeRequestPath(rawPath: unknown): string {
  if (typeof rawPath !== "string") {
    return "/";
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return "/";
  }
  const withoutQueryOrHash = trimmed.split(/[?#]/, 1)[0] ?? "/";
  const normalized = withoutQueryOrHash.trim() || "/";
  return redactInlineSecrets(normalized).slice(0, 300);
}

export async function register(): Promise<void> {
  // No-op: Next.js 15 automatically invokes onRequestError exported below.
}

/**
 * Captures unhandled Next.js server/SSR/route/action errors via Sentry.
 * Deliberately excludes raw request headers (cookie, authorization, x-api-key)
 * and strips query strings from request paths.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context
) => {
  const safePath = sanitizeRequestPath(request?.path);
  const safeRoutePath = sanitizeRequestPath(context?.routePath);
  const safeMethod =
    typeof request?.method === "string" && request.method.trim().length > 0
      ? request.method.trim().toUpperCase().slice(0, 16)
      : "UNKNOWN";

  await captureException(error, {
    level: "error",
    tags: {
      service: "gitfolio-ai",
      source: "nextjs-instrumentation",
      method: safeMethod,
      routerKind: context?.routerKind,
      routeType: context?.routeType,
    },
    extra: {
      path: safePath,
      routePath: safeRoutePath,
      ...(context?.renderSource ? { renderSource: context.renderSource } : {}),
      ...(context?.revalidateReason
        ? { revalidateReason: context.revalidateReason }
        : {}),
    },
  });
};

