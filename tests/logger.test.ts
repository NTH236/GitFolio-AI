import { afterEach, describe, expect, it, vi } from "vitest";
import { formatLogEntry, logger } from "@/lib/logger";

describe("Structured JSON logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("formats structured log entries with timestamp, level, service, and context", () => {
    const entry = formatLogEntry("info", "Repository analyzed", {
      repositoryId: "repo_123",
      providerUsed: "GEMINI",
      latencyMs: 1420,
    });

    expect(entry.level).toBe("info");
    expect(entry.message).toBe("Repository analyzed");
    expect(entry.service).toBe("gitfolio-ai");
    expect(Number.isNaN(Date.parse(entry.timestamp))).toBe(false);
    expect(entry.context).toEqual({
      repositoryId: "repo_123",
      providerUsed: "GEMINI",
      latencyMs: 1420,
    });
  });

  it("redacts sensitive keys and sanitizes Error objects without stack traces", () => {
    const entry = formatLogEntry("error", "Auth failed", {
      apiKey: "placeholder-key-value",
      nested: {
        authToken: "placeholder-token-value",
        safeField: "ok",
      },
      err: new Error("Upstream timeout"),
    });

    expect(entry.context).toEqual({
      apiKey: "[REDACTED]",
      nested: {
        authToken: "[REDACTED]",
        safeField: "ok",
      },
      err: {
        name: "Error",
        message: "Upstream timeout",
      },
    });
  });

  it("routes info, warn, error, and debug calls to the expected console streams as JSON", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logger.info("info message", { step: 1 });
    logger.warn("warn message");
    logger.error("error message", { code: 503 });
    logger.debug("debug message");

    expect(infoSpy).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);

    const parsedInfo = JSON.parse(String(infoSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(parsedInfo.level).toBe("info");
    expect(parsedInfo.message).toBe("info message");
    expect(parsedInfo.context).toEqual({ step: 1 });

    const parsedWarn = JSON.parse(String(warnSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(parsedWarn.level).toBe("warn");
    expect(parsedWarn.context).toBeUndefined();

    const parsedError = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(parsedError.level).toBe("error");
    expect(parsedError.context).toEqual({ code: 503 });
  });

  it("preserves numeric FR-08 token count telemetry while still redacting secret token strings", () => {
    const entry = formatLogEntry("info", "Analysis telemetry", {
      promptTokens: 1100,
      completionTokens: 320,
      totalTokens: 1420,
      accessToken: "should-be-redacted",
    });

    expect(entry.context).toEqual({
      promptTokens: 1100,
      completionTokens: 320,
      totalTokens: 1420,
      accessToken: "[REDACTED]",
    });
  });

  it("truncates deeply nested context objects safely", () => {
    const deep = { a: { b: { c: { d: { e: { f: "too-deep" } } } } } };
    const entry = formatLogEntry("info", "Deep payload", { deep, list: ["ok"] });

    expect(entry.context?.list).toEqual(["ok"]);
    expect(JSON.stringify(entry.context)).toContain("[Truncated]");
  });
});
