import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureException,
  captureMessage,
  isSentryEnabled,
  parseErrorStackFrames,
  parseSentryDsn,
  redactInlineSecrets,
  sanitizeForSentry,
} from "@/lib/sentry";
import { logger } from "@/lib/logger";
import { onRequestError, register, sanitizeRequestPath } from "@/instrumentation";
import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";

// Assemble synthetic test credentials via .join("") so Gitleaks never triggers false positives
const SYNTHETIC_DSN = ["https://", "pubKey1234567890", "@o123456.ingest.us.sentry.io/4509876543"].join(
  ""
);
const SYNTHETIC_PREFIX_DSN = [
  "http://",
  "relayKey99",
  "@localhost:9000/custom/prefix/778899",
].join("");
const SYNTHETIC_GEMINI_KEY = ["AIza", "SyFakeTestKey1234567890abcd"].join("");
const SYNTHETIC_GROQ_KEY = ["gsk_", "fakeGroqTestKey9876543210"].join("");
const SYNTHETIC_GH_TOKEN = ["gho_", "fakeGithubOAuthToken123456"].join("");
const SYNTHETIC_DB_URL = ["postgresql://", "dbuser:superSecretPass", "@db.neon.tech/gitfolio"].join(
  ""
);
const SYNTHETIC_BEARER = ["Bearer ", "eyJhbGciOiJIUzI1NiJ9.synthetic.sig"].join("");
const SYNTHETIC_OPENAI_KEY = ["sk-proj-", "FakeOpenAiKey1234567890abcd"].join("");
const SYNTHETIC_AWS_KEY = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
const SYNTHETIC_SLACK_TOKEN = ["xoxb-", "1234567890-abcdef123456"].join("");

describe("Sentry DSN parsing & enabled check", () => {
  it("parses valid HTTPS and HTTP DSNs with optional port and path prefix", () => {
    const parsed = parseSentryDsn(`  ${SYNTHETIC_DSN}  `);
    expect(parsed).toEqual({
      dsn: SYNTHETIC_DSN,
      publicKey: "pubKey1234567890",
      host: "o123456.ingest.us.sentry.io",
      origin: "https://o123456.ingest.us.sentry.io",
      pathPrefix: "",
      projectId: "4509876543",
      envelopeUrl: "https://o123456.ingest.us.sentry.io/api/4509876543/envelope/",
    });

    const withPrefix = parseSentryDsn(SYNTHETIC_PREFIX_DSN);
    expect(withPrefix).toEqual({
      dsn: SYNTHETIC_PREFIX_DSN,
      publicKey: "relayKey99",
      host: "localhost:9000",
      origin: "http://localhost:9000",
      pathPrefix: "/custom/prefix",
      projectId: "778899",
      envelopeUrl: "http://localhost:9000/custom/prefix/api/778899/envelope/",
    });

    expect(isSentryEnabled({ SENTRY_DSN: SYNTHETIC_DSN })).toBe(true);
    expect(isSentryEnabled({ SENTRY_DSN: "" })).toBe(false);
    expect(isSentryEnabled({})).toBe(false);
  });

  it("returns null cleanly for empty, non-string, or malformed DSNs without throwing", () => {
    expect(parseSentryDsn(undefined)).toBeNull();
    expect(parseSentryDsn(null)).toBeNull();
    expect(parseSentryDsn(12345)).toBeNull();
    expect(parseSentryDsn("")).toBeNull();
    expect(parseSentryDsn("   ")).toBeNull();
    expect(parseSentryDsn("not-a-url")).toBeNull();
    expect(parseSentryDsn("ftp://key@sentry.io/123")).toBeNull();
    expect(parseSentryDsn("https://sentry.io/123")).toBeNull(); // missing publicKey
    expect(parseSentryDsn("https://key@sentry.io/")).toBeNull(); // missing projectId
    expect(parseSentryDsn("https://key@sentry.io/not-numeric")).toBeNull(); // non-numeric projectId
    expect(parseSentryDsn(`https://key@sentry.io/123\nInjected`)).toBeNull();
  });
});

describe("Sentry redaction & stacktrace parsing", () => {
  it("redacts sensitive keys recursively while preserving safe numeric telemetry and breaking cycles", () => {
    const cyclic: Record<string, unknown> = { label: "root" };
    cyclic.self = cyclic;

    const sanitized = sanitizeForSentry({
      apiKey: "should-mask",
      accessToken: SYNTHETIC_GH_TOKEN,
      authorization: SYNTHETIC_BEARER,
      cookie: "session=abc123",
      dsn: SYNTHETIC_DSN,
      dbCredential: "secret",
      promptTokens: 1200,
      completionTokens: 350,
      totalTokens: 1550,
      latencyMs: 42,
      nested: {
        password: "pw",
        safeText: `Failed calling ${SYNTHETIC_DB_URL} with ${SYNTHETIC_GEMINI_KEY} and ${SYNTHETIC_GROQ_KEY}`,
        date: new Date("2026-12-09T12:00:00.000Z"),
        badDate: new Date("invalid"),
        nanVal: Number.NaN,
        big: BigInt(99),
        err: new Error(`Auth error ${SYNTHETIC_BEARER}`),
      },
      deep: { l1: { l2: { l3: { l4: { l5: "too-deep" } } } } },
      cyclic,
      items: ["ok", SYNTHETIC_GH_TOKEN],
    }) as Record<string, unknown>;

    expect(sanitized.apiKey).toBe("[REDACTED]");
    expect(sanitized.accessToken).toBe("[REDACTED]");
    expect(sanitized.authorization).toBe("[REDACTED]");
    expect(sanitized.cookie).toBe("[REDACTED]");
    expect(sanitized.dsn).toBe("[REDACTED]");
    expect(sanitized.dbCredential).toBe("[REDACTED]");
    expect(sanitized.promptTokens).toBe(1200);
    expect(sanitized.completionTokens).toBe(350);
    expect(sanitized.totalTokens).toBe(1550);
    expect(sanitized.latencyMs).toBe(42);

    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain("superSecretPass");
    expect(serialized).not.toContain(SYNTHETIC_GEMINI_KEY);
    expect(serialized).not.toContain(SYNTHETIC_GROQ_KEY);
    expect(serialized).not.toContain(SYNTHETIC_GH_TOKEN);
    expect(serialized).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(serialized).not.toContain("pubKey1234567890");
    expect(serialized).toContain("[Truncated]");
    expect(serialized).toContain("[Circular]");
    expect(serialized).toContain("[Invalid Date]");
  });

  it("scrubs inline secret patterns and parses V8 stack frames oldest-first", () => {
    const scrubbed = redactInlineSecrets(
      `Err ${SYNTHETIC_BEARER} | ${SYNTHETIC_DB_URL} | ${SYNTHETIC_GH_TOKEN} | ${SYNTHETIC_GEMINI_KEY} | ${SYNTHETIC_GROQ_KEY} | ${SYNTHETIC_DSN}`
    );
    expect(scrubbed).toContain("Bearer [REDACTED]");
    expect(scrubbed).toContain("postgresql://[REDACTED]@db.neon.tech/gitfolio");
    expect(scrubbed).not.toContain("pubKey1234567890");
    expect(scrubbed).not.toContain(SYNTHETIC_GH_TOKEN);
    expect(scrubbed).not.toContain(SYNTHETIC_GEMINI_KEY);
    expect(scrubbed).not.toContain(SYNTHETIC_GROQ_KEY);

    const stack = [
      "Error: boom",
      "    at innerFn (/app/src/services/foo.ts?token=leakMeNow:42:13)",
      "    at /app/src/app/api/route.ts:10:5",
    ].join("\n");
    const frames = parseErrorStackFrames(stack);
    expect(frames).toEqual([
      { filename: "/app/src/app/api/route.ts", function: "<anonymous>", lineno: 10, colno: 5 },
      {
        filename: "/app/src/services/foo.ts?token=[REDACTED]",
        function: "innerFn",
        lineno: 42,
        colno: 13,
      },
    ]);
    expect(parseErrorStackFrames(undefined)).toEqual([]);
  });

  it("redacts foreign provider keys (sk-/AKIA/xoxb-) and bare/quoted key=value secrets (BUG-08-01, BUG-08-02)", () => {
    const foreign = redactInlineSecrets(
      `keys: ${SYNTHETIC_OPENAI_KEY} | ${SYNTHETIC_AWS_KEY} | ${SYNTHETIC_SLACK_TOKEN}`
    );
    expect(foreign).not.toContain("FakeOpenAiKey1234567890abcd");
    expect(foreign).not.toContain("IOSFODNN7EXAMPLE");
    expect(foreign).not.toContain("abcdef123456");

    const kv = redactInlineSecrets(
      `api_key=bareSecret123 token=tok_999 password='correct horse battery staple' secret="multi word secret"`
    );
    expect(kv).toBe(
      `api_key=[REDACTED] token=[REDACTED] password='[REDACTED]' secret="[REDACTED]"`
    );
  });
});

describe("Sentry envelope transport, fault tolerance & test-mode gating", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no-ops in NODE_ENV=test by default without calling fetch, and sends valid v7 envelope when forceInTest=true", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "ok" }), { status: 200 }));

    // Default in NODE_ENV=test -> returns null with 0 fetch calls
    const skipped = await captureMessage("Should skip in test", {
      dsn: SYNTHETIC_DSN,
      env: { NODE_ENV: "test", SENTRY_DSN: SYNTHETIC_DSN },
      fetchImpl: fetchMock,
    });
    expect(skipped).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    // With forceInTest=true -> sends valid 3-line v7 envelope with X-Sentry-Auth
    const err = new Error(`Upstream failed with ${SYNTHETIC_GEMINI_KEY}`);
    const eventId = await captureException(err, {
      dsn: SYNTHETIC_DSN,
      env: {
        NODE_ENV: "test",
        SENTRY_ENVIRONMENT: "staging",
        RENDER_GIT_COMMIT: "a7d497b1234567890",
      },
      tags: { source: "unit-test", apiKey: "drop-me" },
      extra: { promptTokens: 500, cookie: "secret=1" },
      fetchImpl: fetchMock,
      forceInTest: true,
    });

    expect(eventId).toMatch(/^[0-9a-f]{32}$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://o123456.ingest.us.sentry.io/api/4509876543/envelope/");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/x-sentry-envelope");
    expect(headers["X-Sentry-Auth"]).toContain("sentry_version=7");
    expect(headers["X-Sentry-Auth"]).toContain("sentry_key=pubKey1234567890");

    const lines = String(init.body).split("\n");
    expect(lines).toHaveLength(3);

    const envelopeHeader = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(envelopeHeader.event_id).toBe(eventId);
    expect(envelopeHeader.dsn).toBeUndefined(); // DSN key kept exclusively in X-Sentry-Auth

    const itemHeader = JSON.parse(lines[1]!) as Record<string, unknown>;
    expect(itemHeader).toEqual({ type: "event", content_type: "application/json" });

    const payload = JSON.parse(lines[2]!) as Record<string, unknown>;
    expect(payload.environment).toBe("staging");
    expect(payload.release).toBe("a7d497b1234567890");
    expect(payload.server_name).toBe("gitfolio-ai");
    expect(payload.platform).toBe("node");
    expect(payload.tags).toEqual({ source: "unit-test", apiKey: "[REDACTED]" });
    expect(payload.extra).toEqual({ promptTokens: 500, cookie: "[REDACTED]" });
    expect(JSON.stringify(payload)).not.toContain(SYNTHETIC_GEMINI_KEY);
    expect(JSON.stringify(payload)).not.toContain("pubKey1234567890");
  });

  it("handles non-Error throws and falls back to NODE_ENV when SENTRY_ENVIRONMENT is unset", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("", { status: 200 }));

    const id1 = await captureException(
      { code: "ECONNRESET", token: "secret-val" },
      {
        dsn: SYNTHETIC_DSN,
        env: { NODE_ENV: "production" },
        fetchImpl: fetchMock,
      }
    );
    expect(id1).toMatch(/^[0-9a-f]{32}$/);
    const [, init1] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload1 = JSON.parse(String(init1.body).split("\n")[2]!) as Record<string, unknown>;
    expect(payload1.environment).toBe("production");
    expect(JSON.stringify(payload1)).not.toContain("secret-val");

    const id2 = await captureMessage(`Alert ${SYNTHETIC_GROQ_KEY}`, {
      dsn: SYNTHETIC_DSN,
      env: { NODE_ENV: "production" },
      level: "warning",
      fetchImpl: fetchMock,
    });
    expect(id2).toMatch(/^[0-9a-f]{32}$/);
    const [, init2] = fetchMock.mock.calls[1] as [string, RequestInit];
    const payload2 = JSON.parse(String(init2.body).split("\n")[2]!) as Record<string, unknown>;
    expect(payload2.level).toBe("warning");
    expect(JSON.stringify(payload2)).not.toContain(SYNTHETIC_GROQ_KEY);
  });

  it("never throws on network rejection, HTTP 500, or AbortError timeout", async () => {
    const rejectFetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    expect(
      await captureException(new Error("x"), {
        dsn: SYNTHETIC_DSN,
        env: { NODE_ENV: "production" },
        fetchImpl: rejectFetch,
      })
    ).toBeNull();

    const http500Fetch = vi.fn().mockResolvedValue(new Response("error", { status: 500 }));
    expect(
      await captureMessage("x", {
        dsn: SYNTHETIC_DSN,
        env: { NODE_ENV: "production" },
        fetchImpl: http500Fetch,
      })
    ).toBeNull();

    const abortErr = new DOMException("The operation was aborted", "AbortError");
    const timeoutFetch = vi.fn().mockRejectedValue(abortErr);
    expect(
      await captureException(new Error("timeout"), {
        dsn: SYNTHETIC_DSN,
        env: { NODE_ENV: "production" },
        fetchImpl: timeoutFetch,
        timeoutMs: 100,
      })
    ).toBeNull();
  });
});

describe("Logger forwarding, Next.js 15 instrumentation & error boundaries", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("logger.error emits structured JSON and forwards to Sentry non-blockingly when enabled", async () => {
    const consoleErrSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SENTRY_DSN", SYNTHETIC_DSN);
    vi.stubEnv("SENTRY_ENVIRONMENT", "production");

    logger.error("DB query failed", {
      error: new Error("Connection reset"),
      cookie: "should-not-leak",
    });
    logger.error("Plain error alert", { code: 503 });

    // Flush microtasks for fire-and-forget promises
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(consoleErrSpy).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstBody = String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body);
    expect(firstBody).toContain("Connection reset");
    expect(firstBody).not.toContain("should-not-leak");
  });

  it("onRequestError strips query tokens and never forwards cookie/authorization headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SENTRY_DSN", SYNTHETIC_DSN);

    await register();

    expect(sanitizeRequestPath("/api/repos?code=secret_oauth_code&state=xyz#frag")).toBe(
      "/api/repos"
    );
    expect(sanitizeRequestPath(null)).toBe("/");
    expect(sanitizeRequestPath("")).toBe("/");

    await onRequestError(
      new Error("SSR render crashed"),
      {
        path: `/api/repos?token=${SYNTHETIC_GH_TOKEN}&secret=abc`,
        method: "GET",
        headers: {
          cookie: "authjs.session-token=TOP_SECRET_COOKIE_VALUE",
          authorization: SYNTHETIC_BEARER,
          "x-api-key": "TOP_SECRET_API_KEY",
        },
      },
      {
        routerKind: "App Router",
        routePath: "/api/repos",
        routeType: "route",
        revalidateReason: undefined,
      }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const bodyStr = String(init.body);
    expect(bodyStr).toContain("SSR render crashed");
    expect(bodyStr).toContain("/api/repos");
    expect(bodyStr).not.toContain("TOP_SECRET_COOKIE_VALUE");
    expect(bodyStr).not.toContain("TOP_SECRET_API_KEY");
    expect(bodyStr).not.toContain("secret=abc");
    expect(bodyStr).not.toContain(SYNTHETIC_GH_TOKEN);
    expect(bodyStr).not.toContain("eyJhbGciOiJIUzI1NiJ9");
  });

  it("ErrorPage and GlobalError render branded accessible UI with digest and zero raw stack leakage", () => {
    const secretError = Object.assign(new Error("RAW_INTERNAL_DB_ERROR_SECRET"), {
      digest: "digest-12345",
      stack: "Error: RAW_INTERNAL_DB_ERROR_SECRET\n    at secretFile.ts:1:1",
    });

    const pageHtml = renderToStaticMarkup(
      React.createElement(ErrorPage, { error: secretError, reset: () => undefined })
    );
    const globalHtml = renderToStaticMarkup(
      React.createElement(GlobalError, { error: secretError, reset: () => undefined })
    );

    for (const html of [pageHtml, globalHtml]) {
      expect(html).toContain('role="alert"');
      expect(html).toContain("digest-12345");
      expect(html).toContain("Try Again");
      expect(html).toContain("Back to Home");
      expect(html).toContain('href="/"');
      expect(html).not.toContain("RAW_INTERNAL_DB_ERROR_SECRET");
      expect(html).not.toContain("secretFile.ts");
    }
  });
});

