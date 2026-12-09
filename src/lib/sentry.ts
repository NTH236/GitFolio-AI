export type SentryLevel = "fatal" | "error" | "warning" | "info" | "debug";

export interface ParsedSentryDsn {
  dsn: string;
  publicKey: string;
  host: string;
  origin: string;
  pathPrefix: string;
  projectId: string;
  envelopeUrl: string;
}

export interface SentryCaptureOptions {
  level?: SentryLevel;
  tags?: Record<string, string | number | boolean | undefined>;
  extra?: Record<string, unknown>;
  environment?: string;
  release?: string;
  dsn?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  forceInTest?: boolean;
}

interface SentryStackFrame {
  filename: string;
  function: string;
  lineno?: number;
  colno?: number;
}

const DEFAULT_TIMEOUT_MS = 3_000;
const MAX_SANITIZE_DEPTH = 4;
const MAX_ARRAY_ITEMS = 50;
const CONTROL_OR_SPACE_RE = /[\u0000-\u0020\u007F]/;

const REDACTED_KEY_PATTERN =
  /(secret|token|password|apikey|api_key|authorization|cookie|dsn|credential)/i;

const SAFE_NUMERIC_TELEMETRY_KEYS = new Set([
  "promptTokens",
  "completionTokens",
  "totalTokens",
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheWriteTokens",
  "reasoningTokens",
  "latencyMs",
]);

/**
 * Parses a Sentry v7 DSN of the form:
 *   https://<publicKey>@<host>[:port]/[pathPrefix/]<projectId>
 * Returns null for empty, non-string, or malformed DSNs without throwing.
 */
export function parseSentryDsn(dsn?: unknown): ParsedSentryDsn | null {
  if (typeof dsn !== "string") {
    return null;
  }
  const trimmed = dsn.trim();
  if (!trimmed || CONTROL_OR_SPACE_RE.test(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const publicKey = parsed.username.trim();
  if (!publicKey || !parsed.hostname) {
    return null;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 1) {
    return null;
  }

  const projectId = segments[segments.length - 1] ?? "";
  if (!/^\d+$/.test(projectId)) {
    return null;
  }

  const prefixSegments = segments.slice(0, -1);
  const pathPrefix = prefixSegments.length > 0 ? `/${prefixSegments.join("/")}` : "";
  const envelopeUrl = `${parsed.origin}${pathPrefix}/api/${projectId}/envelope/`;

  return {
    dsn: trimmed,
    publicKey,
    host: parsed.host,
    origin: parsed.origin,
    pathPrefix,
    projectId,
    envelopeUrl,
  };
}

/**
 * Returns true if SENTRY_DSN in the provided env map is a valid Sentry DSN.
 */
export function isSentryEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return parseSentryDsn(env.SENTRY_DSN) !== null;
}

const KEY_VALUE_SECRET_PATTERN =
  /(\b(?:key|api_key|apikey|token|access_token|secret|password)\s*=\s*)(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|[^\s&'"]+)/gi;

/**
 * Scrubs inline credentials, auth headers, DB URLs, provider keys, key=value secrets,
 * and DSN credentials from arbitrary strings (messages, stack traces, and context values).
 */
export function redactInlineSecrets(raw: string): string {
  return raw
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [REDACTED]")
    .replace(
      /\b(postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/[^/\s@]+@/gi,
      "$1://[REDACTED]@"
    )
    .replace(/\b(https?:\/\/)[^/\s@:]+(?::[^/\s@]+)?@/gi, "$1[REDACTED]@")
    .replace(/\bgh[opusr]_[A-Za-z0-9_]+\b/g, "[REDACTED]")
    .replace(/\bgithub_pat_[A-Za-z0-9_]+\b/g, "[REDACTED]")
    .replace(/\bAIza[0-9A-Za-z_-]+\b/g, "[REDACTED]")
    .replace(/\bgsk_[0-9A-Za-z_-]+\b/g, "[REDACTED]")
    .replace(/\bsk-(?:proj-|live-|test-)?[0-9A-Za-z_-]{16,}\b/g, "[REDACTED]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED]")
    .replace(/\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, "[REDACTED]")
    .replace(KEY_VALUE_SECRET_PATTERN, (match, prefix: string) => {
      const value = match.slice(prefix.length);
      if (value.startsWith('"') && value.endsWith('"')) {
        return `${prefix}"[REDACTED]"`;
      }
      if (value.startsWith("'") && value.endsWith("'")) {
        return `${prefix}'[REDACTED]'`;
      }
      return `${prefix}[REDACTED]`;
    });
}

/**
 * Recursively redacts sensitive keys and inline secrets up to depth 4,
 * preserving safe numeric telemetry fields and safely breaking cycles.
 */
export function sanitizeForSentry(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): unknown {
  if (depth > MAX_SANITIZE_DEPTH) {
    return "[Truncated]";
  }

  if (typeof value === "string") {
    return redactInlineSecrets(value);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (value === null || value === undefined || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint" || typeof value === "symbol") {
    return String(value);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "[Invalid Date]" : value.toISOString();
  }

  if (value instanceof Error) {
    return {
      name: redactInlineSecrets(value.name || "Error"),
      message: redactInlineSecrets(value.message || ""),
    };
  }

  if (typeof value === "object") {
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);

    try {
      if (Array.isArray(value)) {
        return value
          .slice(0, MAX_ARRAY_ITEMS)
          .map((item) => sanitizeForSentry(item, depth + 1, seen));
      }

      const sanitized: Record<string, unknown> = {};
      for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
        if (
          SAFE_NUMERIC_TELEMETRY_KEYS.has(key) &&
          typeof entryValue === "number" &&
          Number.isFinite(entryValue)
        ) {
          sanitized[key] = entryValue;
        } else if (REDACTED_KEY_PATTERN.test(key)) {
          sanitized[key] = "[REDACTED]";
        } else {
          sanitized[key] = sanitizeForSentry(entryValue, depth + 1, seen);
        }
      }
      return sanitized;
    } finally {
      seen.delete(value);
    }
  }

  return "[Unsupported]";
}

function sanitizeTags(
  tags?: Record<string, string | number | boolean | undefined>
): Record<string, string> | undefined {
  if (!tags) {
    return undefined;
  }
  const cleaned: Record<string, string> = {};
  for (const [key, rawValue] of Object.entries(tags)) {
    if (rawValue === undefined) {
      continue;
    }
    const cleanKey = key.trim().slice(0, 32);
    if (!cleanKey) {
      continue;
    }
    if (REDACTED_KEY_PATTERN.test(cleanKey)) {
      cleaned[cleanKey] = "[REDACTED]";
      continue;
    }
    cleaned[cleanKey] = redactInlineSecrets(String(rawValue)).slice(0, 200);
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function sanitizeExtra(
  extra?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!extra || Object.keys(extra).length === 0) {
    return undefined;
  }
  const sanitized = sanitizeForSentry(extra) as Record<string, unknown>;
  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

/**
 * Parses Node/V8 stack trace lines into Sentry stacktrace frames (oldest frame first).
 */
export function parseErrorStackFrames(stack?: string): SentryStackFrame[] {
  if (!stack || typeof stack !== "string") {
    return [];
  }

  const frames: SentryStackFrame[] = [];
  const lines = stack.split("\n").slice(1, 51);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith("at ")) {
      continue;
    }

    // Format 1: at FunctionName (file:line:col)
    const withFunc = /^at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)$/.exec(line);
    if (withFunc) {
      frames.push({
        function: redactInlineSecrets(withFunc[1]!.trim()),
        filename: redactInlineSecrets(withFunc[2]!.trim()),
        lineno: Number(withFunc[3]),
        colno: Number(withFunc[4]),
      });
      continue;
    }

    // Format 2: at file:line:col
    const bareLoc = /^at\s+(.+?):(\d+):(\d+)$/.exec(line);
    if (bareLoc) {
      frames.push({
        function: "<anonymous>",
        filename: redactInlineSecrets(bareLoc[1]!.trim()),
        lineno: Number(bareLoc[2]),
        colno: Number(bareLoc[3]),
      });
    }
  }

  // Sentry expects frames ordered from oldest (bottom of stack) to most recent (top of stack)
  return frames.reverse();
}

function generateEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID().replace(/-/g, "");
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function resolveRuntimeContext(options?: SentryCaptureOptions): {
  parsedDsn: ParsedSentryDsn;
  environment: string;
  release?: string;
  timeoutMs: number;
} | null {
  const sourceEnv = options?.env ?? process.env;
  if (sourceEnv.NODE_ENV === "test" && options?.forceInTest !== true) {
    return null;
  }

  const parsedDsn = parseSentryDsn(options?.dsn ?? sourceEnv.SENTRY_DSN);
  if (!parsedDsn) {
    return null;
  }

  const environment =
    options?.environment?.trim() ||
    sourceEnv.SENTRY_ENVIRONMENT?.trim() ||
    sourceEnv.NODE_ENV?.trim() ||
    "development";

  const releaseCandidate =
    options?.release?.trim() || sourceEnv.RENDER_GIT_COMMIT?.trim() || "";
  const release = releaseCandidate.length > 0 ? releaseCandidate : undefined;

  const rawTimeout = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutMs =
    typeof rawTimeout === "number" && Number.isFinite(rawTimeout) && rawTimeout > 0
      ? Math.min(Math.floor(rawTimeout), 15_000)
      : DEFAULT_TIMEOUT_MS;

  return { parsedDsn, environment, release, timeoutMs };
}

function buildSentryEnvelope(
  eventId: string,
  sentAt: string,
  eventPayload: Record<string, unknown>
): string {
  // Omit raw DSN from envelope header; authenticate solely via X-Sentry-Auth header.
  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
  });
  const itemHeader = JSON.stringify({
    type: "event",
    content_type: "application/json",
  });
  const itemPayload = JSON.stringify(eventPayload);

  return `${envelopeHeader}\n${itemHeader}\n${itemPayload}`;
}

async function sendEnvelope(
  parsedDsn: ParsedSentryDsn,
  eventId: string,
  eventPayload: Record<string, unknown>,
  timeoutMs: number,
  fetchImpl?: typeof fetch
): Promise<string | null> {
  const fetcher = fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== "function") {
    return null;
  }

  try {
    const sentAt = new Date().toISOString();
    const body = buildSentryEnvelope(eventId, sentAt, eventPayload);

    const response = await fetcher(parsedDsn.envelopeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsedDsn.publicKey}, sentry_client=gitfolio-ai/1.0`,
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });

    return response.ok ? eventId : null;
  } catch {
    return null;
  }
}

/**
 * Captures an Error or unknown thrown value and sends a Sentry v7 envelope.
 * Never throws; returns the 32-char hex event_id on success or null if disabled/failed.
 */
export async function captureException(
  error: unknown,
  options?: SentryCaptureOptions
): Promise<string | null> {
  try {
    const runtime = resolveRuntimeContext(options);
    if (!runtime) {
      return null;
    }

    const eventId = generateEventId();
    const isErrorInstance = error instanceof Error;
    const errorType = isErrorInstance
      ? redactInlineSecrets(error.name || "Error")
      : typeof error === "string"
        ? "Error"
        : "NonErrorException";
    const sanitizedNonError = isErrorInstance
      ? ""
      : typeof error === "string"
        ? redactInlineSecrets(error)
        : typeof error === "object" && error !== null
          ? redactInlineSecrets(JSON.stringify(sanitizeForSentry(error)))
          : redactInlineSecrets(String(error));

    const errorValue = isErrorInstance
      ? redactInlineSecrets(error.message || "Unhandled exception")
      : sanitizedNonError || "Unhandled non-error exception";
    const frames = isErrorInstance ? parseErrorStackFrames(error.stack) : [];

    const tags = sanitizeTags(options?.tags);
    const extra = sanitizeExtra(options?.extra);

    const eventPayload: Record<string, unknown> = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      level: options?.level ?? "error",
      platform: "node",
      environment: runtime.environment,
      ...(runtime.release ? { release: runtime.release } : {}),
      server_name: "gitfolio-ai",
      message: {
        formatted: errorValue,
      },
      exception: {
        values: [
          {
            type: errorType,
            value: errorValue,
            ...(frames.length > 0 ? { stacktrace: { frames } } : {}),
          },
        ],
      },
      ...(tags ? { tags } : {}),
      ...(extra ? { extra } : {}),
    };

    return await sendEnvelope(
      runtime.parsedDsn,
      eventId,
      eventPayload,
      runtime.timeoutMs,
      options?.fetchImpl
    );
  } catch {
    return null;
  }
}

/**
 * Captures a structured diagnostic message and sends a Sentry v7 envelope.
 * Never throws; returns the 32-char hex event_id on success or null if disabled/failed.
 */
export async function captureMessage(
  message: string,
  options?: SentryCaptureOptions
): Promise<string | null> {
  try {
    const runtime = resolveRuntimeContext(options);
    if (!runtime) {
      return null;
    }

    const eventId = generateEventId();
    const safeMessage =
      typeof message === "string"
        ? redactInlineSecrets(message)
        : redactInlineSecrets(String(message));

    const tags = sanitizeTags(options?.tags);
    const extra = sanitizeExtra(options?.extra);

    const eventPayload: Record<string, unknown> = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      level: options?.level ?? "info",
      platform: "node",
      environment: runtime.environment,
      ...(runtime.release ? { release: runtime.release } : {}),
      server_name: "gitfolio-ai",
      message: {
        formatted: safeMessage,
      },
      ...(tags ? { tags } : {}),
      ...(extra ? { extra } : {}),
    };

    return await sendEnvelope(
      runtime.parsedDsn,
      eventId,
      eventPayload,
      runtime.timeoutMs,
      options?.fetchImpl
    );
  } catch {
    return null;
  }
}
