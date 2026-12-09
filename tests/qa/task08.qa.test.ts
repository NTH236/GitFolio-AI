import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  captureException,
  captureMessage,
  isSentryEnabled,
  parseErrorStackFrames,
  parseSentryDsn,
  redactInlineSecrets,
  sanitizeForSentry,
} from "@/lib/sentry";
import { formatLogEntry, logger } from "@/lib/logger";
import { onRequestError, register, sanitizeRequestPath } from "@/instrumentation";
import { parseEnv } from "@/lib/env";
import ErrorPage from "@/app/error";
import GlobalError from "@/app/global-error";

const mockQueryRaw = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mockQueryRaw } }));
import { GET as healthGET } from "@/app/api/health/route";

// Synthetic credentials assembled via .join("") so gitleaks never trips on fixtures.
const DSN = ["https://", "qaPubKey9876543210", "@o999888.ingest.us.sentry.io/450111222"].join("");
const PREFIX_DSN = ["http://", "relayKey4242", "@sentry-relay.internal:9000/custom/pfx/777"].join(
  ""
);
const PASS_DSN = [
  "https://",
  "pubKey777",
  ":dsnSuperSecret99",
  "@sentry.example.com:9000/pfx/31337?debug=1#frag",
].join("");
const GEMINI_KEY = ["AIza", "SyQaFakeGeminiKey1234567890"].join("");
const GROQ_KEY = ["gsk_", "qaFakeGroqKey1234567890xyz"].join("");
const GH_TOKEN = ["ghp_", "qaFakeGithubToken123456"].join("");
const GH_PAT = ["github_pat_", "11ABCDEFG0qaFakePatValue123456"].join("");
const DB_URL = ["postgresql://", "qauser:qaDbSecretPass", "@db.neon.tech/gitfolio"].join("");
const BEARER = ["Bearer ", "eyJhbGciOiJIUzI1NiJ9.qaFakeSig"].join("");
const SK_KEY = ["sk-", "proj-", "qaFakeOpenAiKey1234567890"].join("");
const AWS_KEY = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
const SLACK_KEY = ["xoxb-", "123456789012-qaFakeSlackToken"].join("");

const ROOT = process.cwd();
const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 15));
function okFetch(status = 200) {
  return vi.fn().mockResolvedValue(new Response("", { status }));
}
function bodyOf(call: unknown[]): string {
  return String((call[1] as RequestInit).body);
}
function payloadOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse(bodyOf(call).split("\n")[2]!) as Record<string, unknown>;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("TC-08-01..05 DSN parsing & env schema", () => {
  it("TC-08-01 parses port/prefix/trailing-slash/uppercase DSNs and builds envelope URLs", () => {
    expect(parseSentryDsn(PREFIX_DSN)).toMatchObject({
      publicKey: "relayKey4242",
      host: "sentry-relay.internal:9000",
      origin: "http://sentry-relay.internal:9000",
      pathPrefix: "/custom/pfx",
      projectId: "777",
      envelopeUrl: "http://sentry-relay.internal:9000/custom/pfx/api/777/envelope/",
    });
    expect(parseSentryDsn(`${DSN}/`)).toMatchObject({ projectId: "450111222", pathPrefix: "" });
    expect(parseSentryDsn(DSN.toUpperCase().replace("O999888", "o999888"))?.envelopeUrl).toBe(
      "https://o999888.ingest.us.sentry.io/api/450111222/envelope/"
    );
  });

  it("TC-08-02 ignores DSN password/query/fragment and never forwards them on capture", async () => {
    expect(parseSentryDsn(PASS_DSN)).toMatchObject({
      publicKey: "pubKey777",
      envelopeUrl: "https://sentry.example.com:9000/pfx/api/31337/envelope/",
    });
    const fetchMock = okFetch();
    const id = await captureMessage("probe", {
      dsn: PASS_DSN,
      env: { NODE_ENV: "production" },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://sentry.example.com:9000/pfx/api/31337/envelope/");
    expect(String(init.body)).not.toContain("dsnSuperSecret99");
    expect((init.headers as Record<string, string>)["X-Sentry-Auth"]).not.toContain(
      "dsnSuperSecret99"
    );
  });

  it("TC-08-03 returns null without throwing for every malformed DSN shape", () => {
    const bad: unknown[] = [
      undefined,
      null,
      42,
      {},
      [],
      "",
      "   ",
      "not a url",
      "https://ke y@sentry.io/123",
      "ftp://key@sentry.io/123",
      "https://sentry.io/123",
      "https://key@/123",
      "https://key@sentry.io/",
      "https://key@sentry.io/-1",
      "https://key@sentry.io/12a3",
      "https://key@sentry.io/123\nhttps://evil.example/9",
    ];
    for (const candidate of bad) {
      expect(parseSentryDsn(candidate)).toBeNull();
    }
  });

  it("TC-08-04 isSentryEnabled honours explicit env maps and the process-env default", () => {
    expect(isSentryEnabled({ SENTRY_DSN: DSN })).toBe(true);
    expect(isSentryEnabled({ SENTRY_DSN: "junk" })).toBe(false);
    expect(isSentryEnabled({})).toBe(false);
    vi.stubEnv("SENTRY_DSN", DSN);
    expect(isSentryEnabled()).toBe(true);
    vi.stubEnv("SENTRY_DSN", "");
    expect(isSentryEnabled()).toBe(false);
  });

  it("TC-08-05 env schema accepts SENTRY_ENVIRONMENT and maps empty optional secrets to undefined", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      SENTRY_DSN: "",
      SENTRY_ENVIRONMENT: "production",
      NEXT_PUBLIC_APP_URL: "https://example.com",
    });
    expect(parsed.SENTRY_ENVIRONMENT).toBe("production");
    expect(parsed.SENTRY_DSN).toBeUndefined();
    expect(
      parseEnv({ NODE_ENV: "test", SENTRY_ENVIRONMENT: "   " }).SENTRY_ENVIRONMENT
    ).toBeUndefined();
    expect(() => parseEnv({ NODE_ENV: "staging" })).toThrow(/Invalid environment/);
  });
});

describe("TC-08-06..11 redaction & stack frames", () => {
  it("TC-08-06 redacts sensitive keys across casings while preserving numeric telemetry", () => {
    const out = sanitizeForSentry({
      ApiKey: "a",
      API_KEY: "b",
      PASSWORD: "c",
      mySecretValue: "d",
      refreshToken: "e",
      sessionCookie: "f",
      dsn: "g",
      credential: "h",
      promptTokens: 900,
      completionTokens: 300,
      totalTokens: 1200,
      latencyMs: 17,
      author: "NTH236",
      tokenCount: 42,
    }) as Record<string, unknown>;
    for (const key of [
      "ApiKey",
      "API_KEY",
      "PASSWORD",
      "mySecretValue",
      "refreshToken",
      "sessionCookie",
      "dsn",
      "credential",
      "tokenCount",
    ]) {
      expect(out[key]).toBe("[REDACTED]");
    }
    expect(out.promptTokens).toBe(900);
    expect(out.completionTokens).toBe(300);
    expect(out.totalTokens).toBe(1200);
    expect(out.latencyMs).toBe(17);
    expect(out.author).toBe("NTH236");
  });

  it("TC-08-07 scrubs app credential formats inline and leaves safe text untouched", () => {
    const scrubbed = redactInlineSecrets(
      [
        BEARER,
        "Authorization: Basic dXNlcjpwYXNzd29yZA==",
        DB_URL,
        `mysql://root:${"qaMysqlPass"}@db.internal:3306/app`,
        `mongodb+srv://qa:${"qaMongoPass"}@cluster0.example.net/db`,
        `redis://:${"qaRedisPass"}@cache.internal:6379`,
        GH_TOKEN,
        GH_PAT,
        GEMINI_KEY,
        GROQ_KEY,
        DSN,
      ].join(" | ")
    );
    for (const secret of [
      "eyJhbGciOiJIUzI1NiJ9",
      "dXNlcjpwYXNzd29yZA==",
      "qaDbSecretPass",
      "qaMysqlPass",
      "qaMongoPass",
      "qaRedisPass",
      "qaFakeGithubToken123456",
      "qaFakePatValue123456",
      GEMINI_KEY,
      GROQ_KEY,
      "qaPubKey9876543210",
    ]) {
      expect(scrubbed).not.toContain(secret);
    }
    expect(scrubbed).toContain("Bearer [REDACTED]");
    expect(scrubbed).toContain("postgresql://[REDACTED]@db.neon.tech/gitfolio");
    expect(redactInlineSecrets("contact dev@example.com or https://example.com/docs")).toBe(
      "contact dev@example.com or https://example.com/docs"
    );
    expect(redactInlineSecrets("the password policy was updated")).toBe(
      "the password policy was updated"
    );
  });

  it("TC-08-08 foreign sk-/AKIA/xoxb- formats are redacted from Sentry payloads (BUG-08-01 fixed)", async () => {
    // Canonical app standard (analyzer sanitizeSensitiveText, BUG-03-06) redacts these;
    // Retest Update #1: same patterns now applied by the Sentry redactor (67cca61).
    const cleaned = redactInlineSecrets(`keys: ${SK_KEY} ${AWS_KEY} ${SLACK_KEY}`);
    expect(cleaned).not.toContain(SK_KEY);
    expect(cleaned).not.toContain(AWS_KEY);
    expect(cleaned).not.toContain(SLACK_KEY);
    expect(cleaned).not.toContain("qaFakeOpenAiKey1234567890");
    expect(cleaned).not.toContain("IOSFODNN7EXAMPLE");
    expect(cleaned).not.toContain("qaFakeSlackToken");
    expect(cleaned).toContain("[REDACTED]");
    const viaExtra = sanitizeForSentry({ note: SK_KEY }) as Record<string, unknown>;
    expect(JSON.stringify(viaExtra)).not.toContain(SK_KEY);
    expect(JSON.stringify(viaExtra)).toContain("[REDACTED]");
  });

  it("TC-08-09 key=value secrets (incl. quoted multi-word) are fully redacted (BUG-08-02 fixed)", () => {
    expect(redactInlineSecrets("upstream failed api_key=qaBareSecretValue987 token=qaTokVal123")).toBe(
      "upstream failed api_key=[REDACTED] token=[REDACTED]"
    );
    expect(redactInlineSecrets("password='correct horse battery staple' done")).toBe(
      "password='[REDACTED]' done"
    );
    expect(redactInlineSecrets('secret="qaQuotedSecret value here" done')).toBe(
      'secret="[REDACTED]" done'
    );
  });

  it("TC-08-10 sanitize structures: depth/cap/cycles/diamond/dates/numbers/Error/dangling types", () => {
    const shared = { label: "shared", token: "qaSharedSecret" };
    const cyclic: Record<string, unknown> = { name: "root" };
    cyclic.self = cyclic;
    const out = sanitizeForSentry({
      deep: { l1: { l2: { l3: { l4: { l5: "bottom" } } } } },
      items: Array.from({ length: 60 }, (_, i) => i),
      first: shared,
      second: shared,
      cyclic,
      when: new Date("2026-12-09T00:00:00.000Z"),
      badWhen: new Date("nope"),
      nan: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      big: BigInt(7),
      fn: () => 1,
      nestedErr: new Error(`boom ${BEARER}`),
      promptTokensText: "1200",
      latencyText: "42",
    }) as Record<string, unknown>;
    const serialized = JSON.stringify(out);
    expect(serialized).toContain("[Truncated]");
    expect(serialized).toContain("[Circular]");
    expect((out.items as unknown[]).length).toBe(50);
    expect(out.when).toBe("2026-12-09T00:00:00.000Z");
    expect(out.badWhen).toBe("[Invalid Date]");
    expect(out.nan).toBeNull();
    expect(out.inf).toBeNull();
    expect(out.big).toBe("7");
    expect(out.fn).toBe("[Unsupported]");
    expect(out.first).toEqual({ label: "shared", token: "[REDACTED]" });
    expect(out.second).toEqual(out.first);
    expect(serialized).not.toContain("qaSharedSecret");
    expect(serialized).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(out.promptTokensText).toBe("[REDACTED]");
    expect(out.latencyText).toBe("42");
  });

  it("TC-08-11 parses assorted V8 frames oldest-first with caps and filename redaction", () => {
    const stack = [
      "Error: qa failure",
      `    at async fetchRepo (${"/srv/app/token="}qaInlineLeak/file.ts:9:9)`,
      "    at Object.<anonymous> (/srv/app/src/tools.ts:20:5)",
      "    at new Client (/srv/app/src/client.ts:30:11)",
      "    at /srv/app/src/route.ts:40:3",
      "    not-a-frame-line",
    ].join("\n");
    const frames = parseErrorStackFrames(stack);
    expect(frames.map((f) => f.function)).toEqual([
      "<anonymous>",
      "new Client",
      "Object.<anonymous>",
      "async fetchRepo",
    ]);
    expect(frames[0]).toMatchObject({ filename: "/srv/app/src/route.ts", lineno: 40, colno: 3 });
    // BUG-08-02 fixed (Retest Update #1): frame filenames pass through the same
    // redactor, so a key=value-shaped substring is now scrubbed like message text.
    expect(JSON.stringify(frames)).not.toContain("qaInlineLeak");
    expect(JSON.stringify(frames)).toContain("token=[REDACTED]");
    const many = ["Error: x", ...Array.from({ length: 80 }, (_, i) => `    at f${i} (/a/b.ts:${i}:1)`)].join(
      "\n"
    );
    expect(parseErrorStackFrames(many).length).toBeLessThanOrEqual(50);
    expect(parseErrorStackFrames(undefined)).toEqual([]);
    expect(parseErrorStackFrames("")).toEqual([]);
  });
});

describe("TC-08-12..20 envelope capture", () => {
  it("TC-08-12 captureException sends a spec-shaped v7 envelope with precedence rules", async () => {
    const fetchMock = okFetch();
    const err = new Error(`Gemini failed with ${GEMINI_KEY}`);
    err.name = "ProviderError";
    const before = Date.now();
    const eventId = await captureException(err, {
      dsn: DSN,
      env: {
        NODE_ENV: "production",
        SENTRY_ENVIRONMENT: "staging",
        RENDER_GIT_COMMIT: "abc1234fromRender",
      },
      release: "explicit-release-9",
      tags: { source: "qa-suite", promptTokens: 321 },
      extra: { repositoryId: "repo_qa", cookie: "qaCookieLeak=1" },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const after = Date.now();
    expect(eventId).toMatch(/^[0-9a-f]{32}$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://o999888.ingest.us.sentry.io/api/450111222/envelope/");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/x-sentry-envelope");
    expect(headers["X-Sentry-Auth"]).toContain("sentry_version=7");
    expect(headers["X-Sentry-Auth"]).toContain("sentry_key=qaPubKey9876543210");
    expect(headers["X-Sentry-Auth"]).toContain("sentry_client=gitfolio-ai/1.0");
    const lines = String(init.body).split("\n");
    expect(lines).toHaveLength(3);
    const header = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(header.event_id).toBe(eventId);
    expect(header.dsn).toBeUndefined();
    expect(Number.isNaN(Date.parse(String(header.sent_at)))).toBe(false);
    expect(lines[1]).toBe('{"type":"event","content_type":"application/json"}');
    const payload = JSON.parse(lines[2]!) as Record<string, unknown>;
    expect(payload.event_id).toBe(eventId);
    expect(payload.level).toBe("error");
    expect(payload.platform).toBe("node");
    expect(payload.environment).toBe("staging");
    expect(payload.release).toBe("explicit-release-9");
    expect(payload.server_name).toBe("gitfolio-ai");
    expect(Number(payload.timestamp)).toBeGreaterThanOrEqual(Math.floor(before / 1000));
    expect(Number(payload.timestamp)).toBeLessThanOrEqual(Math.ceil(after / 1000));
    expect(payload.message).toEqual({ formatted: "Gemini failed with [REDACTED]" });
    const values = (payload.exception as Record<string, unknown>).values as Record<string, unknown>[];
    expect(values[0]).toMatchObject({ type: "ProviderError", value: "Gemini failed with [REDACTED]" });
    expect(JSON.stringify(payload)).not.toContain(GEMINI_KEY);
    expect(JSON.stringify(payload)).not.toContain("qaPubKey9876543210");
    expect(JSON.stringify(payload)).not.toContain("qaCookieLeak");
    expect((payload.extra as Record<string, unknown>).repositoryId).toBe("repo_qa");
  });

  it("TC-08-13 captureMessage defaults to info, honours levels, and redacts the message", async () => {
    const fetchMock = okFetch();
    const id = await captureMessage(`Groq quota hit for ${GROQ_KEY}`, {
      dsn: DSN,
      env: { NODE_ENV: "production" },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(payloadOf(fetchMock.mock.calls[0]!)).toMatchObject({
      level: "info",
      message: { formatted: "Groq quota hit for [REDACTED]" },
    });
    await captureMessage("warn me", {
      dsn: DSN,
      env: { NODE_ENV: "production" },
      level: "warning",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(payloadOf(fetchMock.mock.calls[1]!)).toMatchObject({ level: "warning" });
  });

  it("TC-08-14 environment precedence: option > SENTRY_ENVIRONMENT > NODE_ENV > development", async () => {
    const fetchMock = okFetch();
    const run = async (options: Parameters<typeof captureMessage>[1]) => {
      await captureMessage("env probe", { dsn: DSN, fetchImpl: fetchMock as unknown as typeof fetch, ...options });
      return payloadOf(fetchMock.mock.calls[fetchMock.mock.calls.length - 1]!).environment;
    };
    expect(await run({ env: { NODE_ENV: "production", SENTRY_ENVIRONMENT: "staging" }, environment: "qa-env" })).toBe("qa-env");
    expect(await run({ env: { NODE_ENV: "production", SENTRY_ENVIRONMENT: "  staging  " } })).toBe("staging");
    expect(await run({ env: { NODE_ENV: "development" } })).toBe("development");
    expect(await run({ env: {} })).toBe("development");
  });

  it("TC-08-15 NODE_ENV=test is a no-op by default and forceInTest re-enables sending", async () => {
    const fetchMock = okFetch();
    const base = { dsn: DSN, env: { NODE_ENV: "test" }, fetchImpl: fetchMock as unknown as typeof fetch };
    expect(await captureMessage("skip", base)).toBeNull();
    expect(await captureException(new Error("skip"), base)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await captureMessage("send", { ...base, forceInTest: true })).toMatch(/^[0-9a-f]{32}$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-08-16 missing/invalid DSN never fetches, and options.dsn wins over env DSN", async () => {
    const fetchMock = okFetch();
    const f = fetchMock as unknown as typeof fetch;
    expect(await captureMessage("x", { env: { NODE_ENV: "production" }, fetchImpl: f })).toBeNull();
    expect(
      await captureMessage("x", { dsn: "junk", env: { NODE_ENV: "production", SENTRY_DSN: DSN }, fetchImpl: f })
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    await captureMessage("x", {
      dsn: PREFIX_DSN,
      env: { NODE_ENV: "production", SENTRY_DSN: DSN },
      fetchImpl: f,
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "http://sentry-relay.internal:9000/custom/pfx/api/777/envelope/"
    );
  });

  it("TC-08-17 transport faults all resolve null without throwing; invalid timeouts fall back", async () => {
    const prod = { NODE_ENV: "production" };
    const rejecter = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await captureException(new Error("a"), { dsn: DSN, env: prod, fetchImpl: rejecter as unknown as typeof fetch })).toBeNull();
    const syncThrow = vi.fn(() => {
      throw new Error("sync boom");
    });
    expect(await captureMessage("a", { dsn: DSN, env: prod, fetchImpl: syncThrow as unknown as typeof fetch })).toBeNull();
    expect(
      await captureMessage("a", { dsn: DSN, env: prod, fetchImpl: okFetch(500) as unknown as typeof fetch })
    ).toBeNull();
    expect(
      await captureMessage("a", { dsn: DSN, env: prod, fetchImpl: okFetch(301) as unknown as typeof fetch })
    ).toBeNull();
    const aborter = vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError"));
    expect(
      await captureException(new Error("t"), { dsn: DSN, env: prod, fetchImpl: aborter as unknown as typeof fetch, timeoutMs: 50 })
    ).toBeNull();
    const undef = vi.fn().mockResolvedValue(undefined);
    expect(
      await captureMessage("a", { dsn: DSN, env: prod, fetchImpl: undef as unknown as typeof fetch })
    ).toBeNull();
    for (const timeoutMs of [-5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const fetchMock = okFetch();
      const id = await captureMessage("timed", {
        dsn: DSN,
        env: prod,
        timeoutMs,
        fetchImpl: fetchMock as unknown as typeof fetch,
      });
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      const init = fetchMock.mock.calls[0]![1] as RequestInit;
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect((init.signal as AbortSignal).aborted).toBe(false);
    }
  });

  it("TC-08-18 non-Error throws and degenerate Errors capture safely", async () => {
    const fetchMock = okFetch();
    const f = fetchMock as unknown as typeof fetch;
    const prod = { NODE_ENV: "production" };
    const cases: Array<{ input: unknown; expectType: string }> = [
      { input: `string failure ${GH_TOKEN}`, expectType: "Error" },
      { input: { code: "ECONNRESET", token: "qaObjectSecret" }, expectType: "NonErrorException" },
      { input: null, expectType: "NonErrorException" },
      { input: undefined, expectType: "NonErrorException" },
      { input: 42, expectType: "NonErrorException" },
      { input: Symbol("qaSym"), expectType: "NonErrorException" },
      { input: new Error(""), expectType: "Error" },
    ];
    for (const c of cases) {
      const before = fetchMock.mock.calls.length;
      const id = await captureException(c.input, { dsn: DSN, env: prod, fetchImpl: f });
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      const payload = payloadOf(fetchMock.mock.calls[before]!);
      const values = (payload.exception as Record<string, unknown>).values as Record<string, unknown>[];
      expect(values[0]!.type).toBe(c.expectType);
      expect(JSON.stringify(payload)).not.toContain("qaObjectSecret");
      expect(JSON.stringify(payload)).not.toContain("qaFakeGithubToken123456");
    }
    const named = new Error("plain");
    named.name = GEMINI_KEY;
    const before = fetchMock.mock.calls.length;
    await captureException(named, { dsn: DSN, env: prod, fetchImpl: f });
    const payload = payloadOf(fetchMock.mock.calls[before]!);
    const values = (payload.exception as Record<string, unknown>).values as Record<string, unknown>[];
    expect(String(values[0]!.type)).not.toContain(GEMINI_KEY);
  });

  it("TC-08-19 tags/extra shaping: drops, stringifies, truncates, omits when empty", async () => {
    const fetchMock = okFetch();
    await captureMessage("shape", {
      dsn: DSN,
      env: { NODE_ENV: "production" },
      fetchImpl: fetchMock as unknown as typeof fetch,
      tags: {
        source: "qa",
        count: 7,
        flag: true,
        absent: undefined,
        apiKey: "qaTagSecret",
        ["k".repeat(40)]: "v",
        longval: "x".repeat(300),
      },
      extra: {},
    });
    const payload = payloadOf(fetchMock.mock.calls[0]!);
    const tags = payload.tags as Record<string, string>;
    expect(tags.source).toBe("qa");
    expect(tags.count).toBe("7");
    expect(tags.flag).toBe("true");
    expect(tags.absent).toBeUndefined();
    expect(tags.apiKey).toBe("[REDACTED]");
    expect(Object.keys(tags).some((k) => k.length === 32)).toBe(true);
    expect(tags.longval).toHaveLength(200);
    expect(payload.extra).toBeUndefined();
    await captureMessage("shape2", {
      dsn: DSN,
      env: { NODE_ENV: "production" },
      fetchImpl: fetchMock as unknown as typeof fetch,
      tags: {},
    });
    expect(payloadOf(fetchMock.mock.calls[1]!).tags).toBeUndefined();
  });

  it("TC-08-20 fetchImpl beats global fetch; global fallback works; event ids are unique", async () => {
    const globalFetch = okFetch();
    vi.stubGlobal("fetch", globalFetch);
    const injected = okFetch();
    const id1 = await captureMessage("one", {
      dsn: DSN,
      env: { NODE_ENV: "production" },
      fetchImpl: injected as unknown as typeof fetch,
    });
    expect(injected).toHaveBeenCalledTimes(1);
    expect(globalFetch).not.toHaveBeenCalled();
    const id2 = await captureMessage("two", { dsn: DSN, env: { NODE_ENV: "production" } });
    expect(globalFetch).toHaveBeenCalledTimes(1);
    expect(id1).not.toBe(id2);
    expect(id1).toMatch(/^[0-9a-f]{32}$/);
    expect(id2).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("TC-08-21..23 logger forwarding", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SENTRY_DSN", DSN);
    vi.stubEnv("SENTRY_ENVIRONMENT", "production");
  });

  it("TC-08-21 logger.error(Error ctx) emits JSON synchronously and forwards sanitized", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    logger.error(`DB failed ${GEMINI_KEY}`, {
      error: new Error(`Connection reset ${DB_URL}`),
      cookie: "qaLoggerCookie=1",
      latencyMs: 12,
    });
    // Synchronous emission: console must already have fired before any await.
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(String(consoleSpy.mock.calls[0]![0])) as Record<string, unknown>;
    expect(logged.level).toBe("error");
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = bodyOf(fetchMock.mock.calls[0]!);
    expect(body).toContain("Connection reset");
    expect(body).not.toContain("qaLoggerCookie");
    expect(body).not.toContain("qaDbSecretPass");
    expect(body).not.toContain(GEMINI_KEY);
    const payload = payloadOf(fetchMock.mock.calls[0]!);
    expect(payload.tags).toMatchObject({ service: "gitfolio-ai", source: "logger" });
  });

  it("TC-08-22 only logger.error forwards; disabled/test-mode errors stay local", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    logger.info("fyi", { secret: "qaInfoSecret" });
    logger.warn("careful");
    logger.debug("trace");
    logger.error("plain failure", { code: 503 });
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(fetchMock.mock.calls[0]!)).toContain("plain failure");
    expect(bodyOf(fetchMock.mock.calls[0]!)).not.toContain("qaInfoSecret");
    vi.stubEnv("NODE_ENV", "test");
    logger.error("quiet failure");
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalledTimes(2);
  });

  it("TC-08-23 circular logger contexts truncate instead of crashing the caller", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cyclic: Record<string, unknown> = { step: "qa" };
    cyclic.self = cyclic;
    expect(() => formatLogEntry("info", "cycle", cyclic)).not.toThrow();
    expect(JSON.stringify(formatLogEntry("info", "cycle", cyclic))).toContain("[Truncated]");
    expect(() => logger.error("cycle", cyclic)).not.toThrow();
  });
});

describe("TC-08-24..27 instrumentation", () => {
  it("TC-08-24 sanitizeRequestPath strips query/hash and normalizes degenerate inputs", () => {
    expect(sanitizeRequestPath("/api/repos?includeForks=true#top")).toBe("/api/repos");
    expect(sanitizeRequestPath("/u/alice?code=qaSecret#frag")).toBe("/u/alice");
    expect(sanitizeRequestPath("?only=query")).toBe("/");
    expect(sanitizeRequestPath("#only-hash")).toBe("/");
    expect(sanitizeRequestPath("")).toBe("/");
    expect(sanitizeRequestPath("   ")).toBe("/");
    expect(sanitizeRequestPath(null)).toBe("/");
    expect(sanitizeRequestPath(undefined)).toBe("/");
    expect(sanitizeRequestPath(42)).toBe("/");
    expect(sanitizeRequestPath({ path: "/x" })).toBe("/");
    expect(sanitizeRequestPath("  /dashboard/repos  ")).toBe("/dashboard/repos");
    expect(sanitizeRequestPath(`/${"a".repeat(400)}`)).toHaveLength(300);
    expect(sanitizeRequestPath(`/x/${BEARER}`)).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(sanitizeRequestPath("/api/health")).toBe("/api/health");
  });

  it("TC-08-25 onRequestError forwards safe metadata only — never headers or query secrets", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SENTRY_DSN", DSN);
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    await onRequestError(
      new Error("SSR exploded"),
      {
        path: "/api/repos?access_token=qaQuerySecret&state=xyz",
        method: "post",
        headers: {
          cookie: "authjs.session-token=qaCookieSecret",
          authorization: BEARER,
          "x-api-key": "qaHeaderKeySecret",
        },
      },
      {
        routerKind: "App Router",
        routePath: "/api/repos",
        routeType: "route",
        revalidateReason: "on-demand",
      } as Parameters<typeof onRequestError>[2]
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const payload = payloadOf(fetchMock.mock.calls[0]!);
    const body = JSON.stringify(payload);
    expect(body).toContain("SSR exploded");
    expect(body).not.toContain("qaCookieSecret");
    expect(body).not.toContain("qaHeaderKeySecret");
    expect(body).not.toContain("qaQuerySecret");
    expect(body).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(body).not.toContain('"headers"');
    expect(payload.tags).toMatchObject({
      service: "gitfolio-ai",
      source: "nextjs-instrumentation",
      method: "POST",
      routerKind: "App Router",
      routeType: "route",
    });
    expect(payload.extra).toMatchObject({
      path: "/api/repos",
      routePath: "/api/repos",
      revalidateReason: "on-demand",
    });
  });

  it("TC-08-26 onRequestError tolerates partial request/context and stays silent when disabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SENTRY_DSN", DSN);
    const fetchMock = okFetch();
    vi.stubGlobal("fetch", fetchMock);
    await onRequestError(
      new Error("partial"),
      {} as Parameters<typeof onRequestError>[1],
      { routerKind: "Pages Router" } as unknown as Parameters<typeof onRequestError>[2]
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const payload = payloadOf(fetchMock.mock.calls[0]!);
    expect(payload.extra).toMatchObject({ path: "/", routePath: "/" });
    expect((payload.tags as Record<string, string>).method).toBe("UNKNOWN");
    vi.stubEnv("NODE_ENV", "test");
    await onRequestError(
      new Error("muted"),
      { path: "/x?y=1", method: "GET", headers: {} } as Parameters<typeof onRequestError>[1],
      { routerKind: "App Router", routePath: "/x", routeType: "route" } as Parameters<typeof onRequestError>[2]
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("TC-08-27 register() resolves cleanly as a no-op", async () => {
    await expect(register()).resolves.toBeUndefined();
  });
});

describe("TC-08-28..29 error boundaries", () => {
  const secretError = (digest?: string) =>
    Object.assign(new Error("RAW_INTERNAL_SECRET_MARKER"), {
      digest,
      stack: "Error: RAW_INTERNAL_SECRET_MARKER\n    at hiddenFile.ts:1:1",
    });

  it("TC-08-28 ErrorPage is branded, accessible, digest-only, and XSS-safe", () => {
    const html = renderToStaticMarkup(
      React.createElement(ErrorPage, {
        error: secretError("digest-qa-123"),
        reset: () => undefined,
      })
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("digest-qa-123");
    expect(html).toContain("Try Again");
    expect(html).toContain("Back to Home");
    expect(html).toContain('href="/"');
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("RAW_INTERNAL_SECRET_MARKER");
    expect(html).not.toContain("hiddenFile.ts");
    expect(html).not.toContain("<html");
    const blank = renderToStaticMarkup(
      React.createElement(ErrorPage, { error: secretError("   "), reset: () => undefined })
    );
    expect(blank).not.toContain("Reference ID");
    const hostile = renderToStaticMarkup(
      React.createElement(ErrorPage, {
        error: secretError("<script>alert(1)</script>"),
        reset: () => undefined,
      })
    );
    expect(hostile).not.toContain("<script>alert(1)</script>");
    expect(hostile).toContain("&lt;script&gt;");
  });

  it("TC-08-29 GlobalError supplies its own html/body shell with the same guarantees", () => {
    const html = renderToStaticMarkup(
      React.createElement(GlobalError, {
        error: secretError("digest-global-9"),
        reset: () => undefined,
      })
    );
    expect(html).toContain("<html");
    expect(html).toContain("<body");
    expect(html).toContain('role="alert"');
    expect(html).toContain("digest-global-9");
    expect(html).toContain("Try Again");
    expect(html).toContain('href="/"');
    expect(html).not.toContain("RAW_INTERNAL_SECRET_MARKER");
    expect(html).not.toContain("hiddenFile.ts");
  });
});

describe("TC-08-30..31 health contract (CD smoke-test dependency)", () => {
  it("TC-08-30 GET /api/health 200 shape carries status/db/latencyMs/commit + no-store", async () => {
    vi.stubEnv("RENDER_GIT_COMMIT", "deadbeefcafe1234");
    mockQueryRaw.mockReset().mockResolvedValue([{ "?column?": 1 }]);
    const res = await healthGET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.status).toBe("ok");
    expect(body.db).toBe("up");
    expect(body.commit).toBe("deadbeefcafe1234");
    expect(typeof body.latencyMs).toBe("number");
    expect(Number(body.latencyMs)).toBeLessThanOrEqual(300);
    expect(Number.isNaN(Date.parse(String(body.timestamp)))).toBe(false);
  });

  it("TC-08-31 GET /api/health 503 shape stays degraded/down when the DB is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockQueryRaw.mockReset().mockRejectedValue(new Error("connection refused qa"));
    const res = await healthGET();
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ status: "degraded", db: "down" });
    expect(typeof body.latencyMs).toBe("number");
  });
});

describe("TC-08-32..41 CD workflows, runbook & supply chain", () => {
  const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
  const prod = () => read(".github/workflows/cd-prod.yml");
  const staging = () => read(".github/workflows/cd-staging.yml");

  it("TC-08-32 cd-prod triggers least-privilege production deploys only", () => {
    const y = prod();
    expect(y).toContain("name: CD Production (Render Docker)");
    expect(y).toMatch(/branches:\s*\n\s*-\s*main/);
    expect(y).not.toMatch(/branches:\s*\n\s*-\s*develop/);
    expect(y).toContain("workflow_dispatch:");
    expect(y).not.toContain("pull_request");
    expect(y).toContain("group: cd-production");
    expect(y).toContain("cancel-in-progress: false");
    expect(y).toMatch(/permissions:\s*\n\s*contents:\s*read/);
    expect(y).not.toMatch(/(contents|id-token|packages|pull-requests):\s*write/);
    expect(y).toContain("environment: production");
    expect(y).toContain("runs-on: ubuntu-latest");
    expect(y).toContain('node-version: "24"');
    expect(y).not.toContain("continue-on-error");
  });

  it("TC-08-33 secrets fail fast before checkout; migrate maps PROD_DATABASE_URL to DATABASE_URL", () => {
    const y = prod();
    const validateIdx = y.indexOf("PROD_DATABASE_URL");
    const checkoutIdx = y.indexOf("actions/checkout@v4");
    const migrateIdx = y.indexOf("pnpm prisma migrate deploy");
    expect(validateIdx).toBeGreaterThan(-1);
    expect(validateIdx).toBeLessThan(checkoutIdx);
    expect(y).toContain("RENDER_PROD_DEPLOY_HOOK_URL");
    expect(y).toContain("PROD_HEALTHCHECK_URL");
    expect(y.slice(migrateIdx - 200, migrateIdx)).toContain(
      "DATABASE_URL: ${{ secrets.PROD_DATABASE_URL }}"
    );
    expect(y).toContain("pnpm install --frozen-lockfile");
    expect(y).toContain("pnpm/action-setup@v4");
    expect(y).toContain("actions/setup-node@v4");
  });

  it("TC-08-34 migration strictly precedes deploy hook precedes health poll in prod and staging", () => {
    for (const [content, hookVar, healthVar] of [
      [prod(), "RENDER_PROD_DEPLOY_HOOK_URL", "PROD_HEALTHCHECK_URL"],
      [staging(), "RENDER_STAGING_DEPLOY_HOOK_URL", "STAGING_HEALTHCHECK_URL"],
    ] as const) {
      const migrateIdx = content.indexOf("pnpm prisma migrate deploy");
      const hookIdx = content.indexOf(`--request POST "$${hookVar}"`);
      const healthIdx = content.lastIndexOf(`$${healthVar}`);
      expect(migrateIdx).toBeGreaterThan(-1);
      expect(hookIdx).toBeGreaterThan(migrateIdx);
      expect(healthIdx).toBeGreaterThan(hookIdx);
      expect(content).not.toContain("continue-on-error");
      expect(content.slice(migrateIdx, migrateIdx + 120)).not.toContain("|| true");
      expect(content.slice(hookIdx - 120, hookIdx + 120)).toContain("--fail");
    }
    expect(staging()).toMatch(/branches:\s*\n\s*-\s*develop/);
    expect(staging()).toContain("environment: staging");
    expect(staging()).toContain("group: cd-staging");
  });

  it("TC-08-35 smoke test verifies ok/up/commit/latency-warning and fails closed", () => {
    const y = prod();
    expect(y).toContain('"$status" = "ok"');
    expect(y).toContain('"$db_status" = "up"');
    expect(y).toContain("jq -r '.commit");
    expect(y).toContain("${GITHUB_SHA}");
    expect(y).toContain("::warning::");
    expect(y).toContain("-gt 300");
    expect(y).toContain("exit 1");
    const smoke = y.slice(y.indexOf("Wait for Render build"));
    expect(smoke).toContain("--max-time 20");
    expect(smoke).toMatch(/max_attempts=\d+/);
    expect(smoke).toMatch(/sleep_seconds=\d+/);
  });

  it("TC-08-36 prod worst-case poll budget fits the raised 30-minute job timeout (BUG-08-03 fixed)", () => {
    const budgetFor = (content: string) => {
      const timeoutMinutes = Number(/timeout-minutes:\s*(\d+)/.exec(content)![1]);
      const smoke = content.slice(content.indexOf("Wait for Render build"));
      const attempts = Number(/max_attempts=(\d+)/.exec(smoke)![1]);
      const sleepSeconds = Number(/sleep_seconds=(\d+)/.exec(smoke)![1]);
      const curlSeconds = Number(/--max-time (\d+)/.exec(smoke)![1]);
      const initialSleep = Number(/sleep (\d+)/.exec(smoke)![1]);
      // Every failed attempt sleeps once (loop-end sleep, incl. the last attempt).
      const worstCaseSeconds = initialSleep + attempts * (curlSeconds + sleepSeconds);
      return { timeoutMinutes, worstCaseSeconds, attempts, sleepSeconds, curlSeconds, initialSleep };
    };
    const prodBudget = budgetFor(prod());
    // Fix 67cca61 raised prod timeout 15 -> 30 minutes; poll semantics unchanged.
    expect(prodBudget.timeoutMinutes).toBe(30);
    expect(prodBudget).toMatchObject({
      attempts: 40,
      sleepSeconds: 15,
      curlSeconds: 20,
      initialSleep: 20,
      worstCaseSeconds: 1420,
    });
    expect(prodBudget.worstCaseSeconds).toBeLessThanOrEqual(prodBudget.timeoutMinutes * 60);
    // Staging workflow deliberately untouched per TASK-08 Update #1 (pre-existing
    // mirror, still fails closed); the BUG-08-03 prod location is the fixed scope.
    expect(staging()).toContain("timeout-minutes: 15");
  });

  it("TC-08-37 CI quality-gate job name contract remains intact for branch protection", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("name: Lint, Typecheck, Tests, Security & Docker Build");
    expect(ci).toContain("pnpm test:coverage");
    expect(ci).toContain("pnpm audit --audit-level=high");
    expect(ci).toContain("docker build --target runner");
  });

  it("TC-08-38 runbook and .env.example stay consistent with the live workflows", () => {
    const runbook = read("doc/en/DEPLOYMENT_RUNBOOK.md");
    const secretNames = new Set<string>();
    for (const content of [prod(), staging()]) {
      for (const m of content.matchAll(
        /STAGING_DATABASE_URL|RENDER_STAGING_DEPLOY_HOOK_URL|STAGING_HEALTHCHECK_URL|PROD_DATABASE_URL|RENDER_PROD_DEPLOY_HOOK_URL|PROD_HEALTHCHECK_URL/g
      )) {
        secretNames.add(m[0]);
      }
    }
    expect(secretNames.size).toBe(6);
    for (const name of secretNames) {
      expect(runbook).toContain(name);
    }
    for (const keyword of [
      "Oregon",
      "Neon",
      "SENTRY_ENVIRONMENT",
      "UptimeRobot",
      "5 minutes",
      "v1.0.0-rc1",
      "forward-fix",
      "Point-in-Time Restore",
      "verify-sentry.ts",
      "300",
      "Rollback",
    ]) {
      expect(runbook).toContain(keyword);
    }
    const envExample = read(".env.example");
    expect(envExample).toContain('SENTRY_DSN=""');
    expect(envExample).toContain('SENTRY_ENVIRONMENT=""');
  });

  it("TC-08-39 zero-dependency Sentry: no @sentry packages, Edge-safe import graph", () => {
    const pkg = JSON.parse(read("package.json")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(allDeps).some((d) => d.startsWith("@sentry/"))).toBe(false);
    const sentrySrc = read("src/lib/sentry.ts");
    expect(sentrySrc).not.toMatch(/^\s*import\s/m);
    expect(sentrySrc).not.toContain("node:crypto");
    const instrumentationSrc = read("src/instrumentation.ts");
    expect(instrumentationSrc).toContain('from "@/lib/sentry"');
    expect(instrumentationSrc).not.toMatch(/from\s+"(?!next"|@\/lib\/sentry")/);
    const loggerSrc = read("src/lib/logger.ts");
    expect(loggerSrc).toContain('from "@/lib/sentry"');
    expect(loggerSrc).not.toMatch(/from\s+"(?!@\/lib\/sentry")/);
  });

  it("TC-08-40 no public HTTP route can trigger Sentry events (DoS/quota guard)", () => {
    const apiDir = path.join(ROOT, "src/app/api");
    const routeFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "route.ts") routeFiles.push(full);
      }
    };
    walk(apiDir);
    expect(routeFiles.length).toBeGreaterThan(0);
    for (const file of routeFiles) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toContain("captureException");
      expect(content).not.toContain("captureMessage");
      expect(content).not.toContain("lib/sentry");
    }
    expect(existsSync(path.join(ROOT, "src/app/api/sentry"))).toBe(false);
    expect(existsSync(path.join(ROOT, "scripts/verify-sentry.ts"))).toBe(true);
  });

  it("TC-08-41 verify-sentry CLI guards DSN, tags the probe, and never prints the raw DSN", () => {
    const script = read("scripts/verify-sentry.ts");
    expect(script).toContain("parseSentryDsn(process.env.SENTRY_DSN)");
    expect(script).toContain("process.exit(1)");
    expect(script).toContain('verification: "task-08"');
    expect(script).toContain("forceInTest: false");
    expect(script).toContain("event_id=");
    const consoleLines = script
      .split("\n")
      .filter((line) => line.includes("console."));
    for (const line of consoleLines) {
      expect(line).not.toContain("SENTRY_DSN");
      expect(line).not.toContain("parsed.dsn");
    }
  });

  it("TC-08-42 http (local-relay) DSNs capture successfully per spec allowance", async () => {
    const fetchMock = okFetch();
    const id = await captureMessage("relay probe", {
      dsn: PREFIX_DSN,
      env: { NODE_ENV: "development" },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(fetchMock.mock.calls[0]![0]).toContain("http://sentry-relay.internal:9000/custom/pfx/api/777/envelope/");
  });
});

describe("Retest Update #1 probes TC-08-43..46 (BUG-08-01..03 fix 67cca61)", () => {
  const SK_LIVE = ["sk-", "live-", "qaFakeLiveKey1234567890"].join("");
  const SK_TEST = ["sk-", "test-", "qaFakeTestKey1234567890"].join("");
  const SK_BARE = ["sk-", "qaFakeBareKey1234567890ab"].join("");
  const SLACK_VARIANTS = ["xoxp-", "xoxa-", "xoxr-", "xoxs-"].map((prefix) =>
    [prefix, "qaFakeSlackVariant123456"].join("")
  );

  it("TC-08-43 foreign credential variants (sk-live/test/bare, xoxp/a/r/s) all redact", () => {
    const cleaned = redactInlineSecrets(
      `a=${SK_LIVE} b=${SK_TEST} c=${SK_BARE} d=${AWS_KEY} ${SLACK_VARIANTS.join(" ")}`
    );
    for (const secret of [
      SK_LIVE,
      SK_TEST,
      SK_BARE,
      AWS_KEY,
      ...SLACK_VARIANTS,
      "qaFakeLiveKey1234567890",
      "qaFakeTestKey1234567890",
      "qaFakeBareKey1234567890ab",
      "qaFakeSlackVariant123456",
    ]) {
      expect(cleaned).not.toContain(secret);
    }
    expect(cleaned.match(/\[REDACTED\]/g)).toHaveLength(8);
    const viaObject = sanitizeForSentry({ note: `${SK_BARE} ${SLACK_VARIANTS[0]}` }) as Record<
      string,
      unknown
    >;
    expect(JSON.stringify(viaObject)).not.toContain("qaFakeBareKey1234567890ab");
    expect(JSON.stringify(viaObject)).not.toContain("qaFakeSlackVariant123456");
  });

  it("TC-08-44 key=value adversarial forms redact; safe text and numeric telemetry survive", () => {
    expect(redactInlineSecrets("API_KEY=qaUpperBareSecret1 done")).toBe(
      "API_KEY=[REDACTED] done"
    );
    expect(redactInlineSecrets("Password = 'multi word phrase here' done")).toBe(
      "Password = '[REDACTED]' done"
    );
    expect(redactInlineSecrets('secret="a \\"quoted\\" multi word phrase" done')).toBe(
      'secret="[REDACTED]" done'
    );
    expect(redactInlineSecrets("password='it\\'s a multi word secret' done")).toBe(
      "password='[REDACTED]' done"
    );
    expect(
      redactInlineSecrets("https://example.com/cb?api_key=qaUrlSecret123&state=ok")
    ).toBe("https://example.com/cb?api_key=[REDACTED]&state=ok");
    // Safe prose (no '=' assignment) must not be mangled by the new pattern.
    expect(redactInlineSecrets("the password policy was updated")).toBe(
      "the password policy was updated"
    );
    expect(redactInlineSecrets("token count discussion and secret santa event")).toBe(
      "token count discussion and secret santa event"
    );
    const sanitized = sanitizeForSentry({
      promptTokens: 900,
      completionTokens: 300,
      latencyMs: 42,
      note: "password policy updated",
    }) as Record<string, unknown>;
    expect(sanitized).toMatchObject({ promptTokens: 900, completionTokens: 300, latencyMs: 42 });
    expect(sanitized.note).toBe("password policy updated");
  });

  it("TC-08-45 captureException envelope carries zero foreign/KV/stack-filename secret residue", async () => {
    const fetchMock = okFetch();
    const err = new Error(`provider failed ${SK_LIVE} api_key=qaCaptureBareSecret`);
    err.stack = [
      "Error: provider failed",
      "    at fetchThing (/srv/app/token=qaCaptureStackSecret/file.ts:12:3)",
    ].join("\n");
    const id = await captureException(err, {
      dsn: DSN,
      env: { NODE_ENV: "production" },
      tags: { source: "qa-retest", providerKey: AWS_KEY },
      extra: { note: `${SLACK_KEY} password='correct horse battery staple'` },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    const body = bodyOf(fetchMock.mock.calls[0]!);
    for (const residue of [
      "qaFakeLiveKey1234567890",
      "qaCaptureBareSecret",
      "qaCaptureStackSecret",
      "correct horse battery staple",
      "qaFakeSlackToken",
      "IOSFODNN7EXAMPLE",
    ]) {
      expect(body).not.toContain(residue);
    }
    expect(body).toContain("[REDACTED]");
  });

  it("TC-08-46 prod CD budget: 30-min timeout exceeds 1420s worst-case poll with poll semantics intact", () => {
    const y = readFileSync(path.join(ROOT, ".github/workflows/cd-prod.yml"), "utf8");
    const timeoutMinutes = Number(/timeout-minutes:\s*(\d+)/.exec(y)![1]);
    const smoke = y.slice(y.indexOf("Wait for Render build"));
    const attempts = Number(/max_attempts=(\d+)/.exec(smoke)![1]);
    const sleepSeconds = Number(/sleep_seconds=(\d+)/.exec(smoke)![1]);
    const curlSeconds = Number(/--max-time (\d+)/.exec(smoke)![1]);
    const initialSleep = Number(/sleep (\d+)/.exec(smoke)![1]);
    const worstCaseSeconds = initialSleep + attempts * (curlSeconds + sleepSeconds);
    expect({ timeoutMinutes, attempts, sleepSeconds, curlSeconds, initialSleep }).toEqual({
      timeoutMinutes: 30,
      attempts: 40,
      sleepSeconds: 15,
      curlSeconds: 20,
      initialSleep: 20,
    });
    expect(worstCaseSeconds).toBe(1420);
    expect(timeoutMinutes * 60 - worstCaseSeconds).toBeGreaterThanOrEqual(300);
    expect(smoke).toContain("exit 1");
    expect(y).not.toContain("continue-on-error");
  });
});
