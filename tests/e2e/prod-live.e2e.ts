import { createHash } from "node:crypto";
import {
  DESKTOP_VIEWPORT,
  E2ERunner,
  MOBILE_VIEWPORT,
  assertCondition,
  assertEqual,
  assertNoExternalCdnOrMaterialSymbols,
  assertNoHorizontalOverflow,
  assertNoSecretOrStackLeakage,
  attachPageDiagnostics,
  extractPdfTextWithPdftotext,
  launchSystemChromium,
  median,
  skipCase,
} from "./helpers";

const PROD_BASE_URL = (
  process.env.E2E_PROD_URL?.trim() || "https://gitfolio-ai-prod.onrender.com"
).replace(/\/+$/, "");

const PUBLIC_USERNAME = process.env.E2E_PUBLIC_USERNAME?.trim() || "NTH236";
const EXPECTED_COMMIT_PREFIX = process.env.E2E_EXPECTED_COMMIT?.trim() || "";
const STRICT_PROD_PUBLISHED = process.env.E2E_STRICT_PROD_PUBLISHED === "1";

interface ProdMethodLogEntry {
  method: string;
  url: string;
  status: number;
}

const prodMethodAudit: ProdMethodLogEntry[] = [];

interface HealthPayload {
  status?: string;
  db?: string;
  latencyMs?: number;
  timestamp?: string;
  commit?: string;
}

async function fetchProdReadOnly(
  url: string,
  method: "GET" | "HEAD" = "GET"
): Promise<{ status: number; headers: Headers; bodyText: string; wallMs: number }> {
  const startedAt = Date.now();
  const res = await fetch(url, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  const bodyText = method === "HEAD" ? "" : await res.text();
  prodMethodAudit.push({ method, url, status: res.status });
  return {
    status: res.status,
    headers: res.headers,
    bodyText,
    wallMs: Date.now() - startedAt,
  };
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

async function main(): Promise<void> {
  const runner = new E2ERunner(`Tier 1 — Live Production Read-Only E2E (${PROD_BASE_URL})`);
  const browser = await launchSystemChromium();

  let firstCommitSha = "";
  let firstLandingHash = "";
  let publicPortfolioPublished = false;
  let publicShowCvDownload = false;

  try {
    // TC-E2E-02: Cold-start patient warm-up poll (Render free tier safe)
    await runner.run("TC-E2E-02", "Production cold-start warm-up & commit identity check", async () => {
      const maxAttempts = 8;
      let lastStatus = 0;
      const attemptLog: string[] = [];

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const res = await fetchProdReadOnly(`${PROD_BASE_URL}/api/health`);
        lastStatus = res.status;
        attemptLog.push(`#${attempt}:${res.status}(${res.wallMs}ms)`);

        if (res.status === 200) {
          const parsed = JSON.parse(res.bodyText) as HealthPayload;
          if (parsed.status === "ok" && parsed.db === "up") {
            assertCondition(
              typeof parsed.commit === "string" && parsed.commit.length >= 7,
              `Expected non-empty commit SHA in /api/health, got ${JSON.stringify(parsed)}`
            );
            if (EXPECTED_COMMIT_PREFIX) {
              assertCondition(
                parsed.commit.startsWith(EXPECTED_COMMIT_PREFIX),
                `Commit mismatch: expected prefix ${EXPECTED_COMMIT_PREFIX}, got ${parsed.commit}`
              );
            }
            firstCommitSha = parsed.commit;
            return `attempts=[${attemptLog.join(", ")}] commit=${parsed.commit.slice(0, 7)} dbLatency=${parsed.latencyMs}ms`;
          }
        }
        await new Promise((r) => setTimeout(r, 15_000));
      }

      throw new Error(
        `Production /api/health did not become healthy (last status=${lastStatus}, log=${attemptLog.join(", ")})`
      );
    });

    // TC-E2E-01: 10 warm /api/health samples (DB latencyMs <= 300ms, Cache-Control: no-store)
    await runner.run("TC-E2E-01", "Warm GET /api/health x10 latency & contract verification", async () => {
      const dbLatencies: number[] = [];
      const wallLatencies: number[] = [];

      for (let i = 0; i < 10; i += 1) {
        const res = await fetchProdReadOnly(`${PROD_BASE_URL}/api/health`);
        assertEqual(res.status, 200, `sample #${i + 1} status`);
        assertEqual(
          res.headers.get("cache-control"),
          "no-store",
          `sample #${i + 1} Cache-Control`
        );
        const parsed = JSON.parse(res.bodyText) as HealthPayload;
        assertEqual(parsed.status, "ok", `sample #${i + 1} status field`);
        assertEqual(parsed.db, "up", `sample #${i + 1} db field`);
        assertCondition(
          typeof parsed.latencyMs === "number" && parsed.latencyMs >= 0,
          `sample #${i + 1} numeric latencyMs`
        );
        assertEqual(parsed.commit, firstCommitSha, `sample #${i + 1} commit consistency`);
        dbLatencies.push(parsed.latencyMs);
        wallLatencies.push(res.wallMs);
      }

      const maxDb = Math.max(...dbLatencies);
      const medDb = median(dbLatencies);
      const medWall = median(wallLatencies);
      assertCondition(
        medDb <= 300 && maxDb <= 300,
        `Warm DB latencyMs exceeded 300ms threshold: median=${medDb}ms, max=${maxDb}ms`
      );
      return `n=10 dbLatency(median=${medDb}ms, max=${maxDb}ms) wall(median=${medWall}ms) commit=${firstCommitSha.slice(0, 7)}`;
    });

    // TC-E2E-03 & TC-E2E-13: Landing page (/) Desktop 1440x900
    await runner.run("TC-E2E-03", "Landing page (/) Desktop 1440x900 UI, fonts & zero console/asset errors", async () => {
      const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
      const page = await context.newPage();
      const diag = attachPageDiagnostics(page);
      try {
        const response = await page.goto(`${PROD_BASE_URL}/`, { waitUntil: "networkidle" });
        assertCondition(response !== null && response.status() === 200, "Expected HTTP 200 on /");
        const html = await page.content();
        firstLandingHash = sha256(html);
        assertNoSecretOrStackLeakage(html, "GET /");
        await assertNoExternalCdnOrMaterialSymbols(page, "Landing @1440px");
        const overflow = await assertNoHorizontalOverflow(page, "Landing @1440px");

        const cta = page.getByRole("button", { name: /GitHub/i }).first();
        assertCondition(await cta.isVisible(), "GitHub Sign-in CTA must be visible on /");
        // Production v1.0.0-rc1 predates src/app/icon.svg; allow only /favicon.ico 404 observation per TC-E2E-13
        const favicon404 = diag.failedResponses.some((r) => /\/favicon\.ico$/.test(r.url) && r.status === 404);
        diag.assertClean("Landing @1440px", [/\/favicon\.ico$/]);
        firstLandingHash = sha256(`${await page.title()}\n${await page.innerText("body")}`);
        return `200 OK, scrollWidth=${overflow.scrollWidth}/${overflow.innerWidth}, 0 non-favicon errors${favicon404 ? " (note: prod v1.0.0-rc1 missing /favicon.ico — fixed in src/app/icon.svg)" : ""}`;
      } finally {
        await context.close();
      }
    });

    // TC-E2E-04: Landing page (/) Mobile 375x812
    await runner.run("TC-E2E-04", "Landing page (/) Mobile 375x812 responsive & zero overflow", async () => {
      const context = await browser.newContext({ viewport: MOBILE_VIEWPORT });
      const page = await context.newPage();
      const diag = attachPageDiagnostics(page);
      try {
        const response = await page.goto(`${PROD_BASE_URL}/`, { waitUntil: "networkidle" });
        assertCondition(response !== null && response.status() === 200, "Expected HTTP 200 on / @375px");
        const overflow = await assertNoHorizontalOverflow(page, "Landing @375px");
        const cta = page.getByRole("button", { name: /Sign in|GitHub/i }).first();
        assertCondition(await cta.isVisible(), "Sign-in CTA must be visible on mobile @375px");
        const box = await cta.boundingBox();
        assertCondition(box !== null && box.height >= 32, "Sign-in CTA must be tappable on mobile");
        diag.assertClean("Landing @375px", [/\/favicon\.ico$/]);
        return `200 OK, scrollWidth=${overflow.scrollWidth}/${overflow.innerWidth}, ctaHeight=${Math.round(box.height)}px`;
      } finally {
        await context.close();
      }
    });

    // TC-E2E-05: Unauthenticated browser redirects on protected /dashboard/* routes
    await runner.run("TC-E2E-05", "Unauthenticated incognito visits to /dashboard/* redirect to /", async () => {
      const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
      const page = await context.newPage();
      const diag = attachPageDiagnostics(page);
      const protectedPaths = [
        "/dashboard",
        "/dashboard/cv",
        "/dashboard/portfolio",
        "/dashboard/readme",
      ];
      try {
        for (const routePath of protectedPaths) {
          await page.goto(`${PROD_BASE_URL}${routePath}`, { waitUntil: "networkidle" });
          const finalUrl = new URL(page.url());
          assertCondition(
            !finalUrl.pathname.startsWith("/dashboard"),
            `Expected redirect away from ${routePath}, stayed at ${finalUrl.pathname}`
          );
          const bodyText = await page.innerText("body");
          assertCondition(
            !bodyText.includes("Sign out") && !bodyText.includes("AI analyses left today"),
            `Private dashboard content leaked on unauthenticated redirect for ${routePath}`
          );
        }
        diag.assertClean("Unauthenticated /dashboard/* redirects", [/\/favicon\.ico$/]);
        return `All ${protectedPaths.length} protected routes redirected cleanly to /`;
      } finally {
        await context.close();
      }
    });

    // TC-E2E-06: Direct unauthenticated GET API calls return 401 + Cache-Control: no-store
    // Strictly GET-only on live Production per TEST-SYSTEM-E2E §4.1 (unauth POST/PUT probes run in Tier 2 TC-E2E-20).
    await runner.run("TC-E2E-06", "Unauthenticated GET API calls return 401 with Cache-Control: no-store (GET-only)", async () => {
      const getPaths = [
        "/api/repos",
        "/api/portfolio",
        "/api/portfolio/cv-pdf",
        "/api/readme/nonexistent-e2e-id",
      ];

      for (const apiPath of getPaths) {
        const res = await fetchProdReadOnly(`${PROD_BASE_URL}${apiPath}`, "GET");
        assertEqual(res.status, 401, `GET ${apiPath} status`);
        assertEqual(
          res.headers.get("cache-control"),
          "no-store",
          `GET ${apiPath} Cache-Control`
        );
        assertNoSecretOrStackLeakage(res.bodyText, `GET ${apiPath}`);
        assertCondition(
          res.headers.get("set-cookie") === null,
          `GET ${apiPath} must not issue a session cookie`
        );
      }
      return `All ${getPaths.length}/4 unauthenticated GET API endpoints returned 401 + no-store`;
    });

    // TC-E2E-08: Unknown public portfolio & PDF return 404
    await runner.run("TC-E2E-08", "Unknown public slug /u/nonexistent-e2e-user-999999 and cv.pdf return 404", async () => {
      const slug = "nonexistent-e2e-user-999999";
      const pageRes = await fetchProdReadOnly(`${PROD_BASE_URL}/u/${slug}`, "GET");
      assertEqual(pageRes.status, 404, `GET /u/${slug}`);
      assertNoSecretOrStackLeakage(pageRes.bodyText, `GET /u/${slug}`);

      const pdfRes = await fetchProdReadOnly(`${PROD_BASE_URL}/u/${slug}/cv.pdf`, "GET");
      assertEqual(pdfRes.status, 404, `GET /u/${slug}/cv.pdf`);
      assertEqual(pdfRes.headers.get("cache-control"), "no-store", "404 cv.pdf Cache-Control");
      assertNoSecretOrStackLeakage(pdfRes.bodyText, `GET /u/${slug}/cv.pdf`);
      return `GET /u/${slug} -> 404, GET /u/${slug}/cv.pdf -> 404 no-store`;
    });

    // TC-E2E-07, TC-E2E-09, TC-E2E-13, TC-E2E-14: Live published public portfolio (/u/NTH236)
    await runner.run(
      "TC-E2E-07/09/14",
      `Public SSR portfolio /u/${PUBLIC_USERNAME} (Desktop 1440px, Mobile 375px, OG meta, warm LCP <=2.5s, case routing)`,
      async () => {
        const probe = await fetchProdReadOnly(
          `${PROD_BASE_URL}/u/${encodeURIComponent(PUBLIC_USERNAME)}`,
          "GET"
        );
        if (probe.status === 404) {
          const msg = `Profile /u/${PUBLIC_USERNAME} is currently DRAFT (404) on Production — cannot execute live public SSR without mutating prod`;
          if (STRICT_PROD_PUBLISHED) {
            throw new Error(msg);
          }
          skipCase(msg);
        }
        assertEqual(probe.status, 200, `GET /u/${PUBLIC_USERNAME}`);
        assertNoSecretOrStackLeakage(probe.bodyText, `GET /u/${PUBLIC_USERNAME}`);
        publicPortfolioPublished = true;

        // Desktop 1440x900 + OpenGraph + diagnostics
        const desktopCtx = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
        const desktopPage = await desktopCtx.newPage();
        const desktopDiag = attachPageDiagnostics(desktopPage);
        let themeName = "unknown";
        let lcpMs = 0;

        try {
          await desktopPage.addInitScript(() => {
            (window as unknown as { __lcpMs?: number }).__lcpMs = 0;
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                (window as unknown as { __lcpMs?: number }).__lcpMs = Math.round(entry.startTime);
              }
            }).observe({ type: "largest-contentful-paint", buffered: true });
          });

          const res = await desktopPage.goto(
            `${PROD_BASE_URL}/u/${encodeURIComponent(PUBLIC_USERNAME)}`,
            { waitUntil: "networkidle" }
          );
          assertCondition(res !== null && res.status() === 200, "Desktop /u/<user> expected 200");
          await assertNoExternalCdnOrMaterialSymbols(desktopPage, `/u/${PUBLIC_USERNAME} @1440px`);
          await assertNoHorizontalOverflow(desktopPage, `/u/${PUBLIC_USERNAME} @1440px`);

          const meta = await desktopPage.evaluate(() => {
            const themeEl = document.querySelector("[data-portfolio-theme]");
            const cvLink = document.querySelector('a[href*="/cv.pdf"]');
            return {
              ogTitle:
                document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? "",
              ogDescription:
                document
                  .querySelector('meta[property="og:description"]')
                  ?.getAttribute("content") ?? "",
              ogType:
                document.querySelector('meta[property="og:type"]')?.getAttribute("content") ?? "",
              theme: themeEl?.getAttribute("data-portfolio-theme") ?? "",
              hasCvLink: cvLink !== null,
              lcpMs: (window as unknown as { __lcpMs?: number }).__lcpMs ?? 0,
            };
          });

          assertCondition(meta.ogTitle.length > 0, "Missing og:title metadata on published portfolio");
          assertCondition(meta.ogDescription.length > 0, "Missing og:description metadata");
          assertEqual(meta.ogType, "profile", "og:type");
          assertCondition(
            meta.theme === "minimal-light" || meta.theme === "developer-dark",
            `Unexpected theme attribute: ${meta.theme}`
          );
          themeName = meta.theme;
          publicShowCvDownload = meta.hasCvLink;
          lcpMs = meta.lcpMs;
          assertCondition(
            lcpMs > 0 && lcpMs <= 2500,
            `Warm LCP exceeded 2500ms threshold (NFR-01 Q13): observed ${lcpMs}ms`
          );
          desktopDiag.assertClean(`/u/${PUBLIC_USERNAME} @1440px`, [/\/favicon\.ico$/]);
        } finally {
          await desktopCtx.close();
        }

        // Mobile 375x812 check
        const mobileCtx = await browser.newContext({ viewport: MOBILE_VIEWPORT });
        const mobilePage = await mobileCtx.newPage();
        const mobileDiag = attachPageDiagnostics(mobilePage);
        let mobileOverflow = { scrollWidth: 0, innerWidth: 375 };
        try {
          const res = await mobilePage.goto(
            `${PROD_BASE_URL}/u/${encodeURIComponent(PUBLIC_USERNAME)}`,
            { waitUntil: "networkidle" }
          );
          assertCondition(res !== null && res.status() === 200, "Mobile /u/<user> expected 200");
          mobileOverflow = await assertNoHorizontalOverflow(
            mobilePage,
            `/u/${PUBLIC_USERNAME} @375px`
          );
          mobileDiag.assertClean(`/u/${PUBLIC_USERNAME} @375px`, [/\/favicon\.ico$/]);
        } finally {
          await mobileCtx.close();
        }

        // TC-E2E-14: Case-insensitive slug lookup resolves cleanly to the same owner
        const lowerRes = await fetchProdReadOnly(
          `${PROD_BASE_URL}/u/${encodeURIComponent(PUBLIC_USERNAME.toLowerCase())}`,
          "GET"
        );
        assertEqual(lowerRes.status, 200, "Lowercase slug variant status");

        return `200 OK theme=${themeName} showCv=${publicShowCvDownload} lcp=${lcpMs}ms (<=2500ms) mobile=${mobileOverflow.scrollWidth}/${mobileOverflow.innerWidth}`;
      }
    );

    // TC-E2E-10: Single live public PDF download (BUG-08-04 live production proof)
    await runner.run("TC-E2E-10", `Live public CV PDF GET /u/${PUBLIC_USERNAME}/cv.pdf (BUG-08-04 proof)`, async () => {
      if (!publicPortfolioPublished) {
        const msg = `Profile /u/${PUBLIC_USERNAME} is not PUBLISHED on Production — skipped`;
        if (STRICT_PROD_PUBLISHED) {
          throw new Error(msg);
        }
        skipCase(msg);
      }

      const startedAt = Date.now();
      const pdfUrl = `${PROD_BASE_URL}/u/${encodeURIComponent(PUBLIC_USERNAME)}/cv.pdf`;
      const res = await fetch(pdfUrl, {
        method: "GET",
        signal: AbortSignal.timeout(30_000),
      });
      prodMethodAudit.push({ method: "GET", url: pdfUrl, status: res.status });
      const wallMs = Date.now() - startedAt;

      if (!publicShowCvDownload && res.status === 404) {
        assertEqual(res.headers.get("cache-control"), "no-store", "Gated PDF Cache-Control");
        return `Correctly gated (showCvDownload=false -> 404 no-store)`;
      }

      assertEqual(res.status, 200, `GET /u/${PUBLIC_USERNAME}/cv.pdf status`);
      assertEqual(res.headers.get("content-type"), "application/pdf", "PDF Content-Type");
      assertEqual(res.headers.get("cache-control"), "no-store", "PDF Cache-Control");
      assertEqual(res.headers.get("x-content-type-options"), "nosniff", "PDF nosniff header");

      const pdfBuffer = Buffer.from(await res.arrayBuffer());
      const extracted = extractPdfTextWithPdftotext(pdfBuffer);
      const sizeKb = (pdfBuffer.byteLength / 1024).toFixed(1);
      assertCondition(
        extracted.text.trim().length > 40,
        "pdftotext extracted unexpectedly empty text from public PDF"
      );

      return `200 application/pdf size=${sizeKb}KB wall=${wallMs}ms pages=${extracted.pageCount} pdftotext=PASS`;
    });

    // TC-E2E-11 & TC-E2E-12: Unknown route 404 & security hygiene
    await runner.run("TC-E2E-11/12", "Unknown route returns safe 404 without stack trace or anonymous cookies", async () => {
      const res = await fetchProdReadOnly(`${PROD_BASE_URL}/nonexistent-e2e-route-999999`, "GET");
      assertEqual(res.status, 404, "Unknown route status");
      assertNoSecretOrStackLeakage(res.bodyText, "GET /nonexistent-e2e-route-999999");
      assertCondition(
        res.headers.get("set-cookie") === null,
        "Unknown route must not issue a session cookie"
      );
      return `404 clean branded not-found, 0 leaks, 0 anonymous cookies`;
    });

    // TC-E2E-15: Read-only audit (strict GET/HEAD allowlist + commit & landing visible text hash unchanged)
    await runner.run("TC-E2E-15", "Tier-1 read-only integrity & GET/HEAD method allowlist audit", async () => {
      const health = await fetchProdReadOnly(`${PROD_BASE_URL}/api/health`, "GET");
      assertEqual(health.status, 200, "End-of-run /api/health");
      const parsed = JSON.parse(health.bodyText) as HealthPayload;
      assertEqual(parsed.commit, firstCommitSha, "Commit SHA unchanged across Tier-1 run");

      const nonReadOnly = prodMethodAudit.filter(
        (entry) => entry.method !== "GET" && entry.method !== "HEAD"
      );
      assertEqual(
        nonReadOnly.length,
        0,
        `Tier-1 must issue GET/HEAD only, found: ${JSON.stringify(nonReadOnly)}`
      );

      const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
      const page = await context.newPage();
      try {
        await page.goto(`${PROD_BASE_URL}/`, { waitUntil: "networkidle" });
        const endHash = sha256(`${await page.title()}\n${await page.innerText("body")}`);
        assertEqual(endHash, firstLandingHash, "Landing visible text hash unchanged");
      } finally {
        await context.close();
      }
      return `audited=${prodMethodAudit.length} requests (100% GET/HEAD), commit=${firstCommitSha.slice(0, 7)}, landingHash=${firstLandingHash} unchanged`;
    });
  } finally {
    await browser.close();
  }

  const summary = runner.summarize();
  if (summary.failed > 0) {
    process.exit(1);
  }
}

void main();

