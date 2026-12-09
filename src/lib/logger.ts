import { captureException, captureMessage } from "@/lib/sentry";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  service: string;
  context?: Record<string, unknown>;
}

const REDACTED_KEY_PATTERN = /(secret|token|password|apikey|api_key|authorization|cookie)/i;
const SAFE_NUMERIC_TELEMETRY_KEYS = new Set([
  "promptTokens",
  "completionTokens",
  "totalTokens",
  "inputTokens",
  "outputTokens",
  "cacheReadTokens",
  "cacheWriteTokens",
  "reasoningTokens",
]);

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return "[Truncated]";
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (SAFE_NUMERIC_TELEMETRY_KEYS.has(key) && typeof entryValue === "number") {
        sanitized[key] = entryValue;
      } else if (REDACTED_KEY_PATTERN.test(key)) {
        sanitized[key] = "[REDACTED]";
      } else {
        sanitized[key] = sanitizeValue(entryValue, depth + 1);
      }
    }
    return sanitized;
  }
  return value;
}

export function formatLogEntry(
  level: LogLevel,
  message: string,
  context?: Record<string, unknown>,
  service = "gitfolio-ai"
): LogEntry {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    service,
  };

  if (context && Object.keys(context).length > 0) {
    entry.context = sanitizeValue(context) as Record<string, unknown>;
  }

  return entry;
}

function emit(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  const payload = JSON.stringify(formatLogEntry(level, message, context));

  if (level === "error") {
    console.error(payload);
  } else if (level === "warn") {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

export const logger = {
  debug(message: string, context?: Record<string, unknown>): void {
    if (process.env.NODE_ENV !== "production") {
      emit("debug", message, context);
    }
  },
  info(message: string, context?: Record<string, unknown>): void {
    emit("info", message, context);
  },
  warn(message: string, context?: Record<string, unknown>): void {
    emit("warn", message, context);
  },
  error(message: string, context?: Record<string, unknown>): void {
    emit("error", message, context);

    const errorCandidate = context?.error;
    const reportPromise =
      errorCandidate instanceof Error
        ? captureException(errorCandidate, {
            level: "error",
            tags: { service: "gitfolio-ai", source: "logger" },
            extra: {
              logMessage: message,
              ...context,
            },
          })
        : captureMessage(message, {
            level: "error",
            tags: { service: "gitfolio-ai", source: "logger" },
            extra: context,
          });

    void Promise.resolve(reportPromise).catch(() => undefined);
  },
};

