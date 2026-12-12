import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { encode } from "next-auth/jwt";
import { chromium, type Browser, type Page, type Response } from "playwright-core";

export const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
export const MOBILE_VIEWPORT = { width: 375, height: 812 } as const;

export const DEFAULT_CHROMIUM_PATH =
  process.env.CHROMIUM_PATH?.trim() || "/usr/bin/chromium";

export type CaseStatus = "PASS" | "FAIL" | "SKIP";

export interface E2ECaseResult {
  id: string;
  title: string;
  status: CaseStatus;
  durationMs: number;
  detail?: string;
  error?: string;
}

export class SkipCaseError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "SkipCaseError";
  }
}

export function skipCase(reason: string): never {
  throw new SkipCaseError(reason);
}

export function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

export function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed (${label}): expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

export class E2ERunner {
  readonly suiteName: string;
  readonly results: E2ECaseResult[] = [];

  constructor(suiteName: string) {
    this.suiteName = suiteName;
  }

  async run(
    id: string,
    title: string,
    fn: () => Promise<string | void>
  ): Promise<void> {
    const startedAt = Date.now();
    try {
      const detail = await fn();
      const durationMs = Date.now() - startedAt;
      this.results.push({
        id,
        title,
        status: "PASS",
        durationMs,
        ...(detail ? { detail } : {}),
      });
      console.log(
        `[PASS] ${id} — ${title} (${durationMs}ms)${detail ? ` :: ${detail}` : ""}`
      );
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      if (error instanceof SkipCaseError) {
        this.results.push({
          id,
          title,
          status: "SKIP",
          durationMs,
          detail: error.message,
        });
        console.log(`[SKIP] ${id} — ${title} (${durationMs}ms) :: ${error.message}`);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.results.push({
        id,
        title,
        status: "FAIL",
        durationMs,
        error: message,
      });
      console.error(`[FAIL] ${id} — ${title} (${durationMs}ms) :: ${message}`);
    }
  }

  summarize(): { passed: number; failed: number; skipped: number; total: number } {
    const passed = this.results.filter((r) => r.status === "PASS").length;
    const failed = this.results.filter((r) => r.status === "FAIL").length;
    const skipped = this.results.filter((r) => r.status === "SKIP").length;
    const total = this.results.length;

    console.log("");
    console.log(`=== ${this.suiteName} Summary ===`);
    console.log(`Total: ${total} | PASS: ${passed} | FAIL: ${failed} | SKIP: ${skipped}`);
    return { passed, failed, skipped, total };
  }
}

export async function launchSystemChromium(): Promise<Browser> {
  return chromium.launch({
    executablePath: DEFAULT_CHROMIUM_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });
}

export interface PageDiagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  failedResponses: Array<{ url: string; status: number }>;
  reset(): void;
  assertClean(label: string, allowedStatusUrls?: RegExp[]): void;
}

export function attachPageDiagnostics(page: Page): PageDiagnostics {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedResponses: Array<{ url: string; status: number }> = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  page.on("response", (res: Response) => {
    if (res.status() >= 400) {
      failedResponses.push({ url: res.url(), status: res.status() });
    }
  });

  return {
    consoleErrors,
    pageErrors,
    failedResponses,
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      failedResponses.length = 0;
    },
    assertClean(label: string, allowedStatusUrls: RegExp[] = []) {
      const unexpectedFailures = failedResponses.filter(
        (entry) => !allowedStatusUrls.some((re) => re.test(entry.url))
      );
      const unexpectedConsole =
        allowedStatusUrls.length > 0
          ? consoleErrors.filter(
              (text) => !/Failed to load resource: the server responded with a status of 4\d\d/.test(text)
            )
          : consoleErrors;

      assertCondition(
        unexpectedConsole.length === 0,
        `${label}: expected 0 console.error, got: ${JSON.stringify(unexpectedConsole)}`
      );
      assertCondition(
        pageErrors.length === 0,
        `${label}: expected 0 uncaught pageerror, got: ${JSON.stringify(pageErrors)}`
      );
      assertCondition(
        unexpectedFailures.length === 0,
        `${label}: expected 0 failed HTTP>=400 assets, got: ${JSON.stringify(unexpectedFailures)}`
      );
    },
  };
}

export async function assertNoHorizontalOverflow(
  page: Page,
  label: string
): Promise<{ scrollWidth: number; innerWidth: number }> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assertCondition(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`
  );
  return metrics;
}

export async function assertNoExternalCdnOrMaterialSymbols(
  page: Page,
  label: string
): Promise<void> {
  const findings = await page.evaluate(() => {
    const scripts = Array.from(document.querySelectorAll("script[src]")).map(
      (el) => el.getAttribute("src") ?? ""
    );
    const links = Array.from(document.querySelectorAll("link[href]")).map(
      (el) => el.getAttribute("href") ?? ""
    );
    const hasMaterialSymbols =
      document.querySelector(".material-symbols-outlined") !== null;
    return {
      hasTailwindCdn: scripts.some((src) => src.includes("cdn.tailwindcss.com")),
      hasGoogleFontsCdn: links.some(
        (href) =>
          href.includes("fonts.googleapis.com") || href.includes("fonts.gstatic.com")
      ),
      hasMaterialSymbols,
    };
  });

  assertCondition(
    !findings.hasTailwindCdn,
    `${label}: prohibited cdn.tailwindcss.com script detected`
  );
  assertCondition(
    !findings.hasGoogleFontsCdn,
    `${label}: prohibited external Google Fonts CDN stylesheet detected`
  );
  assertCondition(
    !findings.hasMaterialSymbols,
    `${label}: prohibited material-symbols-outlined class detected`
  );
}

const SECRET_ONLY_PATTERNS: readonly { label: string; re: RegExp }[] = [
  { label: "PostgreSQL credentials", re: /postgresql:\/\/[^/\s@]+:[^/\s@]+@/i },
  { label: "Sentry DSN key", re: /https?:\/\/[a-f0-9]{16,}@[^\s/]+\.sentry\.io\/\d+/i },
  { label: "Gemini API key", re: /\bAIza[0-9A-Za-z_-]{16,}\b/ },
  { label: "Groq API key", re: /\bgsk_[0-9A-Za-z_-]{16,}\b/ },
  { label: "GitHub OAuth token", re: /\bgh[opusr]_[0-9A-Za-z_]{16,}\b/ },
];

const SECRET_OR_STACK_PATTERNS: readonly { label: string; re: RegExp }[] = [
  { label: "Node stack trace", re: /\bat\s+[A-Za-z0-9_$.]+\s+\([^)]+:\d+:\d+\)/ },
  { label: "node_modules path", re: /node_modules\/\.pnpm/ },
  ...SECRET_ONLY_PATTERNS,
];

export function assertNoSecretOrStackLeakage(body: string, label: string): void {
  for (const { label: patLabel, re } of SECRET_OR_STACK_PATTERNS) {
    assertCondition(!re.test(body), `${label}: leaked ${patLabel} in response body`);
  }
}

export function assertNoSecretsInLogs(
  logs: string,
  label: string,
  forbiddenLiterals: readonly string[] = []
): void {
  for (const { label: patLabel, re } of SECRET_ONLY_PATTERNS) {
    assertCondition(!re.test(logs), `${label}: leaked ${patLabel} in logs`);
  }
  for (const secret of forbiddenLiterals) {
    if (secret.length >= 8) {
      assertCondition(!logs.includes(secret), `${label}: leaked runtime secret value in logs`);
    }
  }
}

export function extractPdfTextWithPdftotext(pdfBuffer: Buffer): {
  text: string;
  pageCount: number;
} {
  assertCondition(
    pdfBuffer.subarray(0, 5).toString("utf8") === "%PDF-",
    "PDF payload does not start with %PDF- magic header"
  );
  assertCondition(
    pdfBuffer.byteLength > 1024 && pdfBuffer.byteLength <= 500 * 1024,
    `PDF byte length ${pdfBuffer.byteLength} out of expected (1KB..500KB) range`
  );

  // Never silently degrade PDF verification when pdftotext is absent (BUG-E2E-04).
  const probe = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
  if (probe.error) {
    if (process.env.E2E_REQUIRE_PDFTOTEXT === "1") {
      throw new Error("pdftotext CLI is required (E2E_REQUIRE_PDFTOTEXT=1) but unavailable");
    }
    skipCase("pdftotext CLI unavailable — cannot verify text-selectable ATS PDF (MANUAL CHECK REQUIRED)");
  }

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "gitfolio-e2e-pdf-"));
  try {
    const pdfPath = path.join(tmpDir, "resume.pdf");
    writeFileSync(pdfPath, pdfBuffer);
    const result = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
    assertCondition(
      !result.error && result.status === 0,
      `pdftotext exited with status ${result.status}: ${result.stderr}`
    );
    const text = result.stdout;
    const pageCount = (text.match(/\f/g) ?? []).length;
    return { text, pageCount };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * E2E test-only Auth.js v5 JWE session cookie generator.
 * Uses the exact `next-auth/jwt` `encode()` primitive with the test-only AUTH_SECRET
 * so zero auth backdoors or test routes are ever added to `src/`.
 */
export async function mintAuthSessionCookie(params: {
  secret: string;
  cookieName: string;
  userId: string;
  username: string;
  name: string;
  email: string;
}): Promise<string> {
  return encode({
    secret: params.secret,
    salt: params.cookieName,
    maxAge: 3600,
    token: {
      sub: params.userId,
      userId: params.userId,
      username: params.username,
      name: params.name,
      email: params.email,
      picture: null,
    },
  });
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 10) / 10;
}

