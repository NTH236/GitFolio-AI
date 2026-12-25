import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  DESKTOP_VIEWPORT,
  E2ERunner,
  MOBILE_VIEWPORT,
  assertCondition,
  assertEqual,
  assertNoExternalCdnOrMaterialSymbols,
  assertNoHorizontalOverflow,
  assertNoSecretOrStackLeakage,
  assertNoSecretsInLogs,
  attachPageDiagnostics,
  extractPdfTextWithPdftotext,
  launchSystemChromium,
  mintAuthSessionCookie,
} from "./helpers";

const POSTGRES_CONTAINER = process.env.E2E_PG_CONTAINER?.trim() || "gitfolio-db";
const POSTGRES_USER = process.env.E2E_PG_USER?.trim() || "postgres";
const POSTGRES_PASSWORD = process.env.E2E_PG_PASSWORD?.trim() || "postgres";
const POSTGRES_HOST = process.env.E2E_PG_HOST?.trim() || "127.0.0.1";
const POSTGRES_PORT = process.env.E2E_PG_PORT?.trim() || "5432";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Failed to allocate free TCP port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function runPsqlAdmin(sql: string): void {
  const result = spawnSync(
    "docker",
    ["exec", POSTGRES_CONTAINER, "psql", "-U", POSTGRES_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
    { encoding: "utf8" }
  );
  if (result.error || result.status !== 0) {
    throw new Error(
      `psql admin command failed (${sql}): ${result.error?.message || result.stderr || result.stdout}`
    );
  }
}

function runCommandSync(cmd: string, args: string[], env: NodeJS.ProcessEnv): void {
  const result = spawnSync(cmd, args, {
    env,
    encoding: "utf8",
    stdio: "pipe",
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Command "${cmd} ${args.join(" ")}" failed (exit ${result.status}):\n${result.stderr}\n${result.stdout}`
    );
  }
}

async function waitForServerHealth(baseUrl: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`, {
        signal: AbortSignal.timeout(3_000),
      });
      if (res.status === 200) {
        const json = (await res.json()) as { status?: string; db?: string };
        if (json.status === "ok" && json.db === "up") {
          return;
        }
      }
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for local Next.js server at ${baseUrl}/api/health`);
}

async function seedSyntheticE2EData(prisma: PrismaClient) {
  const now = new Date();
  const userA = await prisma.user.create({
    data: {
      githubId: "e2e_gh_1001",
      username: "e2e-dev-alpha",
      displayName: "E2E Dev Alpha",
      email: "alpha@e2e.example.edu",
      avatarUrl: null,
      headline: "Software Engineering Senior · Full-Stack & DevOps",
      bio: "Initial seeded developer bio for local system E2E verification.",
      socialLinksJson: {
        linkedinUrl: "https://linkedin.com/in/e2e-dev-alpha",
        showCvDownload: true,
      },
    },
  });

  await prisma.portfolio.create({
    data: {
      userId: userA.id,
      slug: "e2e-dev-alpha",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: {},
    },
  });

  const repoA1 = await prisma.repository.create({
    data: {
      userId: userA.id,
      githubRepoId: 900101,
      name: "gitfolio-e2e-core",
      fullName: "e2e-dev-alpha/gitfolio-e2e-core",
      description: "Grounded developer CV and portfolio engine built with Next.js and Prisma.",
      htmlUrl: "https://github.com/e2e-dev-alpha/gitfolio-e2e-core",
      defaultBranch: "main",
      lastCommitSha: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
      primaryLanguage: "TypeScript",
      languagesJson: { TypeScript: 84000, CSS: 6000 },
      stars: 42,
      isFork: false,
      relevanceScore: 95,
      pushedAt: now,
    },
  });

  await prisma.repoAnalysis.create({
    data: {
      repositoryId: repoA1.id,
      commitSha: repoA1.lastCommitSha,
      providerUsed: "GEMINI",
      status: "COMPLETED",
      promptTokens: 1120,
      completionTokens: 340,
      latencyMs: 1450,
      resultJson: {
        projectTitle: "GitFolio E2E Core",
        oneLineSummary: "Grounded developer CV, README, and portfolio automation engine.",
        problemSolved: "Eliminates hours of manual resume authoring from scattered GitHub repos.",
        architectureSummary: "Next.js 15 App Router modular monolith backed by Prisma and PostgreSQL.",
        techStack: ["TypeScript", "Next.js", "PostgreSQL", "Prisma", "Docker"],
        cvHighlights: [
          "Engineered 3-tier AI analysis fallback pipeline achieving 100% uptime under LLM outages.",
          "Built 1-page ATS PDF resume generator with Vietnamese Unicode font support.",
          "Implemented split-pane README Studio with XSS-safe live GFM rendering.",
        ],
        readmeDraft: {
          badges: ["TypeScript", "Next.js", "PostgreSQL"],
          features: [
            "Automated repository sync and relevance ranking",
            "1-page ATS-friendly PDF CV export",
            "Split-pane GFM README Studio",
          ],
          prerequisites: ["Node.js 24 LTS", "PostgreSQL 16"],
          installationSteps: ["pnpm install", "pnpm db:deploy", "pnpm dev"],
          usageExample: "pnpm dev",
        },
        evidenceFiles: ["package.json", "prisma/schema.prisma", "Dockerfile"],
        confidenceScore: 0.94,
      },
    },
  });

  const repoA2 = await prisma.repository.create({
    data: {
      userId: userA.id,
      githubRepoId: 900102,
      name: "campus-telemetry-go",
      fullName: "e2e-dev-alpha/campus-telemetry-go",
      description: "High-throughput Go microservice ingesting live campus shuttle GPS feeds.",
      htmlUrl: "https://github.com/e2e-dev-alpha/campus-telemetry-go",
      defaultBranch: "main",
      lastCommitSha: "b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3",
      primaryLanguage: "Go",
      languagesJson: { Go: 52000, Dockerfile: 1200 },
      stars: 19,
      isFork: false,
      relevanceScore: 84,
      pushedAt: new Date(now.getTime() - 86_400_000),
    },
  });

  await prisma.repoAnalysis.create({
    data: {
      repositoryId: repoA2.id,
      commitSha: repoA2.lastCommitSha,
      providerUsed: "GROQ",
      status: "COMPLETED",
      promptTokens: 980,
      completionTokens: 290,
      latencyMs: 1180,
      resultJson: {
        projectTitle: "Campus Telemetry Go",
        oneLineSummary: "Concurrent Go microservice streaming live shuttle telemetry via Redis.",
        problemSolved: "Provides sub-second shuttle arrival predictions across university campuses.",
        architectureSummary: "Stateless Go worker pool publishing normalized protobuf frames to Redis.",
        techStack: ["Go", "Redis", "Docker", "PostgreSQL"],
        cvHighlights: [
          "Processed 50,000+ GPS telemetry frames/minute with Go worker pools.",
          "Cut API p95 latency by 45% using Redis pub/sub caching.",
          "Containerized multi-stage Docker build with GitHub Actions CI.",
        ],
        readmeDraft: {
          badges: ["Go", "Redis", "Docker"],
          features: ["Live GPS telemetry ingestion", "Redis pub/sub fan-out"],
          prerequisites: ["Go 1.23", "Docker"],
          installationSteps: ["go mod download", "go run ./cmd/server"],
          usageExample: "go test ./...",
        },
        evidenceFiles: ["go.mod", "Dockerfile"],
        confidenceScore: 0.89,
      },
    },
  });

  const repoA3Unanalyzed = await prisma.repository.create({
    data: {
      userId: userA.id,
      githubRepoId: 900103,
      name: "python-ml-notebook",
      fullName: "e2e-dev-alpha/python-ml-notebook",
      description: "Unanalyzed coursework repository for E2E filtering checks.",
      htmlUrl: "https://github.com/e2e-dev-alpha/python-ml-notebook",
      defaultBranch: "main",
      lastCommitSha: "c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4",
      primaryLanguage: "Python",
      languagesJson: { Python: 14000 },
      stars: 5,
      isFork: false,
      relevanceScore: 62,
      pushedAt: new Date(now.getTime() - 2 * 86_400_000),
    },
  });

  const repoA4Fork = await prisma.repository.create({
    data: {
      userId: userA.id,
      githubRepoId: 900104,
      name: "forked-demo-lib",
      fullName: "e2e-dev-alpha/forked-demo-lib",
      description: "Forked library hidden by default until Show forked repos is enabled.",
      htmlUrl: "https://github.com/e2e-dev-alpha/forked-demo-lib",
      defaultBranch: "main",
      lastCommitSha: "d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5",
      primaryLanguage: "JavaScript",
      languagesJson: { JavaScript: 9000 },
      stars: 2,
      isFork: true,
      relevanceScore: 28,
      pushedAt: new Date(now.getTime() - 5 * 86_400_000),
    },
  });

  const repoA5Empty = await prisma.repository.create({
    data: {
      userId: userA.id,
      githubRepoId: 900105,
      name: "empty-sandbox-repo",
      fullName: "e2e-dev-alpha/empty-sandbox-repo",
      description: null,
      htmlUrl: "https://github.com/e2e-dev-alpha/empty-sandbox-repo",
      defaultBranch: "main",
      lastCommitSha: "",
      primaryLanguage: null,
      languagesJson: {},
      stars: 0,
      isFork: false,
      relevanceScore: 5,
      pushedAt: new Date(now.getTime() - 10 * 86_400_000),
    },
  });

  // 4 extra selectable repos so User A has 7 selectable non-fork repos to prove max-6 selection cap (TC-E2E-24)
  const extraSelectableRepos = [
    { id: 900106, name: "rust-kv-store", lang: "Rust", score: 78, daysAgo: 3 },
    { id: 900107, name: "spring-order-service", lang: "Java", score: 74, daysAgo: 4 },
    { id: 900108, name: "react-kanban-ui", lang: "TypeScript", score: 70, daysAgo: 6 },
    { id: 900109, name: "docker-ci-templates", lang: "Shell", score: 58, daysAgo: 7 },
  ];
  for (const extra of extraSelectableRepos) {
    await prisma.repository.create({
      data: {
        userId: userA.id,
        githubRepoId: extra.id,
        name: extra.name,
        fullName: `e2e-dev-alpha/${extra.name}`,
        description: `Synthetic E2E repository ${extra.name} for relevance ordering and max-6 cap.`,
        htmlUrl: `https://github.com/e2e-dev-alpha/${extra.name}`,
        defaultBranch: "main",
        lastCommitSha: `e2e${extra.id}a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4`,
        primaryLanguage: extra.lang,
        languagesJson: { [extra.lang]: 12000 },
        stars: 3,
        isFork: false,
        relevanceScore: extra.score,
        pushedAt: new Date(now.getTime() - extra.daysAgo * 86_400_000),
      },
    });
  }

  // Second synthetic user B for cross-user isolation checks (TC-E2E-25 & TC-E2E-55)
  const userB = await prisma.user.create({
    data: {
      githubId: "e2e_gh_2002",
      username: "e2e-dev-beta",
      displayName: "E2E Dev Beta",
      email: "beta@e2e.example.edu",
      avatarUrl: null,
      headline: "Backend Engineer",
      bio: "Isolated second test user.",
      socialLinksJson: {},
    },
  });

  await prisma.portfolio.create({
    data: {
      userId: userB.id,
      slug: "e2e-dev-beta",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: {},
    },
  });

  return { userA, userB, repoA1, repoA2, repoA3Unanalyzed, repoA4Fork, repoA5Empty };
}

async function getDbRowCounts(prisma: PrismaClient): Promise<Record<string, number>> {
  const [users, repositories, repoAnalyses, portfolios, readmeDrafts] = await Promise.all([
    prisma.user.count(),
    prisma.repository.count(),
    prisma.repoAnalysis.count(),
    prisma.portfolio.count(),
    prisma.readmeDraft.count(),
  ]);
  return { users, repositories, repoAnalyses, portfolios, readmeDrafts };
}

async function main(): Promise<void> {
  const runner = new E2ERunner("Tier 2 — Full Authenticated Real Local Next.js + PostgreSQL E2E");
  const tempDbName = `gitfolio_e2e_${Date.now()}`;
  const tempDbUrl = `postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:${POSTGRES_PORT}/${tempDbName}?schema=public`;
  const testAuthSecret = randomBytes(32).toString("base64");
  const port = await getFreePort();
  const baseUrl = `http://localhost:${port}`;

  // Isolated production-mode env (NEVER reads .env, zero live LLM keys)
  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: tempDbUrl,
    AUTH_SECRET: testAuthSecret,
    AUTH_TRUST_HOST: "true",
    AUTH_URL: baseUrl,
    NEXT_PUBLIC_APP_URL: baseUrl,
    AUTH_GITHUB_ID: "e2e-dummy-client-id",
    AUTH_GITHUB_SECRET: "e2e-dummy-client-secret",
    GOOGLE_GENERATIVE_AI_API_KEY: "",
    GROQ_API_KEY: "",
    SENTRY_DSN: "",
    SENTRY_ENVIRONMENT: "test",
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
  };

  let prisma: PrismaClient | null = null;
  let serverProc: ChildProcess | null = null;
  let browser: Awaited<ReturnType<typeof launchSystemChromium>> | null = null;
  const serverLogs: string[] = [];

  try {
    console.log(`[SETUP] Creating temporary local Postgres DB "${tempDbName}"...`);
    runPsqlAdmin(`CREATE DATABASE "${tempDbName}";`);

    console.log(`[SETUP] Applying Prisma migrations via pnpm prisma migrate deploy...`);
    runCommandSync("pnpm", ["prisma", "migrate", "deploy"], serverEnv);

    prisma = new PrismaClient({ datasources: { db: { url: tempDbUrl } } });
    const seeded = await seedSyntheticE2EData(prisma);

    if (process.env.E2E_SKIP_BUILD !== "1") {
      console.log(`[SETUP] Building production Next.js standalone bundle via pnpm build...`);
      runCommandSync("pnpm", ["build"], serverEnv);
    }

    // Mirror Dockerfile runner stage: copy public/ and .next/static/ into .next/standalone/
    // so we test the EXACT standalone server + traced pdfkit standard-fonts (BUG-08-04 proof).
    const standaloneDir = path.join(process.cwd(), ".next/standalone");
    const staticSrc = path.join(process.cwd(), ".next/static");
    const publicSrc = path.join(process.cwd(), "public");
    assertCondition(
      existsSync(path.join(standaloneDir, "server.js")),
      "Missing .next/standalone/server.js after pnpm build"
    );
    if (existsSync(staticSrc)) {
      cpSync(staticSrc, path.join(standaloneDir, ".next/static"), { recursive: true });
    }
    if (existsSync(publicSrc)) {
      cpSync(publicSrc, path.join(standaloneDir, "public"), { recursive: true });
    }

    console.log(`[SETUP] Starting real standalone Next.js server (node .next/standalone/server.js -p ${port})...`);
    serverProc = spawn("node", ["server.js"], {
      cwd: standaloneDir,
      env: serverEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProc.stdout?.on("data", (chunk: Buffer) => serverLogs.push(chunk.toString("utf8")));
    serverProc.stderr?.on("data", (chunk: Buffer) => serverLogs.push(chunk.toString("utf8")));

    await waitForServerHealth(baseUrl);
    browser = await launchSystemChromium();

    // Production next start uses __Secure-authjs.session-token (src/lib/auth.config.ts)
    const sessionCookieName = "__Secure-authjs.session-token";
    const userAJwt = await mintAuthSessionCookie({
      secret: testAuthSecret,
      cookieName: sessionCookieName,
      userId: seeded.userA.id,
      username: seeded.userA.username,
      name: seeded.userA.displayName,
      email: seeded.userA.email ?? "alpha@e2e.example.edu",
    });
    const userBJwt = await mintAuthSessionCookie({
      secret: testAuthSecret,
      cookieName: sessionCookieName,
      userId: seeded.userB.id,
      username: seeded.userB.username,
      name: seeded.userB.displayName,
      email: seeded.userB.email ?? "beta@e2e.example.edu",
    });

    const authCookieHeaderA = `${sessionCookieName}=${userAJwt}`;
    const authCookieHeaderB = `${sessionCookieName}=${userBJwt}`;

    const createAuthedContext = async (
      viewport: { width: number; height: number },
      jwt = userAJwt
    ) => {
      const ctx = await browser!.newContext({ viewport, acceptDownloads: true });
      await ctx.addCookies([
        {
          name: sessionCookieName,
          value: jwt,
          domain: "localhost",
          path: "/",
          httpOnly: true,
          sameSite: "Lax",
          secure: true,
        },
      ]);
      return ctx;
    };

    // TC-E2E-17: Local production-mode health check + 5-table verification
    await runner.run("TC-E2E-17", "Local next start /api/health <=300ms & all 5 Prisma tables present", async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      assertEqual(res.status, 200, "GET /api/health status");
      assertEqual(res.headers.get("cache-control"), "no-store", "/api/health Cache-Control");
      const json = (await res.json()) as { status: string; db: string; latencyMs: number };
      assertEqual(json.status, "ok", "health status");
      assertEqual(json.db, "up", "health db");
      assertCondition(json.latencyMs <= 300, `Expected local DB latencyMs <= 300, got ${json.latencyMs}`);
      const counts = await getDbRowCounts(prisma!);
      assertEqual(counts.users, 2, "seeded users");
      assertEqual(counts.repositories, 9, "seeded repositories");
      assertEqual(counts.repoAnalyses, 2, "seeded repoAnalyses");
      return `200 OK mode=standalone dbLatency=${json.latencyMs}ms counts=${JSON.stringify(counts)}`;
    });

    // TC-E2E-57 (Screen 01 local standalone): verify Landing (/) + /icon.svg returns 200 with 0 console/asset errors
    await runner.run("TC-E2E-57-landing", "Local standalone Landing (/) & /icon.svg @1440px and @375px (0 failed assets)", async () => {
      const iconRes = await fetch(`${baseUrl}/icon.svg`);
      assertEqual(iconRes.status, 200, "GET /icon.svg status");
      const ctx = await browser!.newContext({ viewport: DESKTOP_VIEWPORT });
      const page = await ctx.newPage();
      const diag = attachPageDiagnostics(page);
      try {
        const res = await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
        assertCondition(res !== null && res.status() === 200, "Local / expected 200");
        await assertNoExternalCdnOrMaterialSymbols(page, "Local Landing @1440px");
        await assertNoHorizontalOverflow(page, "Local Landing @1440px");
        await page.setViewportSize(MOBILE_VIEWPORT);
        const mob = await assertNoHorizontalOverflow(page, "Local Landing @375px");
        diag.assertClean("Local Landing + icon.svg");
        return `200 OK, /icon.svg=200, 0 console/asset errors, mobile=${mob.scrollWidth}/${mob.innerWidth}`;
      } finally {
        await ctx.close();
      }
    });

    // TC-E2E-20 & TC-E2E-21: Full 9-endpoint unauthenticated API matrix + tampered cookie fail-closed
    await runner.run("TC-E2E-20/21", "Unauthenticated 9-endpoint API matrix (401 + 0 DB writes) & tampered cookie guard", async () => {
      const countsBefore = await getDbRowCounts(prisma!);
      const probes: Array<{ method: string; path: string; body?: string }> = [
        { method: "GET", path: "/api/repos" },
        { method: "POST", path: "/api/repos", body: "{}" },
        { method: "POST", path: "/api/agent/analyze", body: JSON.stringify({ repositoryId: seeded.repoA1.id }) },
        { method: "GET", path: "/api/portfolio" },
        { method: "PUT", path: "/api/portfolio", body: JSON.stringify({ theme: "DEVELOPER_DARK" }) },
        { method: "GET", path: "/api/portfolio/cv-pdf" },
        { method: "POST", path: "/api/portfolio/cv-pdf", body: JSON.stringify({}) },
        { method: "GET", path: `/api/readme/${seeded.repoA1.id}` },
        { method: "PUT", path: `/api/readme/${seeded.repoA1.id}`, body: JSON.stringify({ markdownContent: "# Hack" }) },
      ];

      for (const p of probes) {
        const res = await fetch(`${baseUrl}${p.path}`, {
          method: p.method,
          headers: p.body ? { "Content-Type": "application/json" } : undefined,
          body: p.body,
        });
        assertEqual(res.status, 401, `${p.method} ${p.path}`);
        assertEqual(res.headers.get("cache-control"), "no-store", `${p.method} ${p.path} no-store`);
        const text = await res.text();
        assertNoSecretOrStackLeakage(text, `${p.method} ${p.path}`);
      }

      // TC-E2E-21: Tampered session cookie must fail closed with 401 (never 500)
      const tampered = await fetch(`${baseUrl}/api/portfolio`, {
        headers: { cookie: `${sessionCookieName}=tampered.invalid.jwe.value` },
      });
      assertEqual(tampered.status, 401, "Tampered cookie GET /api/portfolio");

      const countsAfter = await getDbRowCounts(prisma!);
      assertEqual(JSON.stringify(countsAfter), JSON.stringify(countsBefore), "DB row counts unchanged");
      return `9/9 unauth endpoints -> 401 no-store, tampered cookie -> 401, DB writes=0`;
    });

    // TC-E2E-23 & TC-E2E-24: Authenticated Dashboard UI (Desktop 1440px & Mobile 375px)
    await runner.run("TC-E2E-23/24", "Dashboard (/dashboard): repos, badges, search, tabs, fork toggle, selection bar & 375px overflow", async () => {
      const ctx = await createAuthedContext(DESKTOP_VIEWPORT);
      const page = await ctx.newPage();
      const diag = attachPageDiagnostics(page);
      try {
        const res = await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
        assertCondition(res !== null && res.status() === 200, "Authenticated /dashboard expected 200");
        await assertNoExternalCdnOrMaterialSymbols(page, "Dashboard @1440px");
        await assertNoHorizontalOverflow(page, "Dashboard @1440px");

        // Verify seeded repos & quota indicator (2 fresh GEMINI+GROQ analyses -> 8 / 10 left)
        await page.getByText("e2e-dev-alpha/gitfolio-e2e-core").waitFor({ state: "visible" });
        await page.getByText("e2e-dev-alpha/campus-telemetry-go").waitFor({ state: "visible" });
        await page.getByText("8 / 10 AI analyses left today").waitFor({ state: "visible" });
        await page.getByText("Empty repository").waitFor({ state: "visible" });

        // Forked repo MUST be hidden by default
        assertEqual(
          await page.getByText("e2e-dev-alpha/forked-demo-lib").count(),
          0,
          "Forked repo hidden by default"
        );

        // Verify non-increasing relevanceScore ordering on default API & UI list (TC-E2E-23)
        const reposApiRes = await fetch(`${baseUrl}/api/repos?includeForks=false`, {
          headers: { cookie: authCookieHeaderA },
        });
        assertEqual(reposApiRes.status, 200, "GET /api/repos?includeForks=false");
        const reposApiJson = (await reposApiRes.json()) as {
          repositories: Array<{ fullName: string; relevanceScore: number; isFork: boolean }>;
        };
        assertCondition(
          reposApiJson.repositories.every((r) => !r.isFork),
          "Default /api/repos must exclude forked repositories"
        );
        for (let i = 1; i < reposApiJson.repositories.length; i += 1) {
          assertCondition(
            reposApiJson.repositories[i - 1]!.relevanceScore >=
              reposApiJson.repositories[i]!.relevanceScore,
            `Expected non-increasing relevanceScore order at index ${i}`
          );
        }

        // Toggle "Show forked repos" -> reveals forked repo via GET /api/repos?includeForks=true
        const forkToggle = page.getByRole("switch", { name: /Show forked repos/i });
        await Promise.all([
          page.waitForResponse((r) => r.url().includes("/api/repos?includeForks=true") && r.status() === 200),
          forkToggle.click(),
        ]);
        await page.getByText("e2e-dev-alpha/forked-demo-lib").waitFor({ state: "visible" });
        // Turn fork filter back OFF so we test the 7 non-fork selectable repos cap cleanly
        await Promise.all([
          page.waitForResponse((r) => r.url().includes("/api/repos?includeForks=false") && r.status() === 200),
          forkToggle.click(),
        ]);

        // Filter pills: Analyzed vs Not Analyzed
        await page.getByRole("button", { name: /^Analyzed/ }).click();
        assertEqual(await page.getByText("e2e-dev-alpha/python-ml-notebook").count(), 0, "Unanalyzed hidden on Analyzed pill");
        await page.getByRole("button", { name: /^Not Analyzed/ }).click();
        await page.getByText("e2e-dev-alpha/python-ml-notebook").waitFor({ state: "visible" });
        await page.getByRole("button", { name: /^All/ }).click();

        // Search input filtering
        const searchInput = page.getByLabel("Search repositories");
        await searchInput.fill("telemetry");
        await page.getByText("e2e-dev-alpha/campus-telemetry-go").waitFor({ state: "visible" });
        assertEqual(await page.getByText("e2e-dev-alpha/gitfolio-e2e-core").count(), 0, "Search filters non-matching repo");
        await searchInput.fill("");

        // Select 6 repos -> sticky bar shows 6 of 6 and 7th selectable repo checkbox MUST be disabled (TC-E2E-24)
        const sixRepos = [
          "e2e-dev-alpha/gitfolio-e2e-core",
          "e2e-dev-alpha/campus-telemetry-go",
          "e2e-dev-alpha/rust-kv-store",
          "e2e-dev-alpha/spring-order-service",
          "e2e-dev-alpha/react-kanban-ui",
          "e2e-dev-alpha/python-ml-notebook",
        ];
        for (const repoFullName of sixRepos) {
          await page.getByLabel(`Select ${repoFullName}`).check();
        }
        await page.getByText("6 of 6 repositories selected").waitFor({ state: "visible" });
        const seventhCheckbox = page.getByLabel("Select e2e-dev-alpha/docker-ci-templates");
        assertEqual(
          await seventhCheckbox.isDisabled(),
          true,
          "7th selectable repository checkbox MUST be disabled at max-6 cap"
        );

        // Mobile 375x812 check
        await page.setViewportSize(MOBILE_VIEWPORT);
        const mobileOverflow = await assertNoHorizontalOverflow(page, "Dashboard @375px");
        diag.assertClean("Dashboard");
        return `Relevance order, badges, quota(8/10), fork-toggle, search, tabs, max-6 cap (7th disabled) verified; mobile=${mobileOverflow.scrollWidth}/${mobileOverflow.innerWidth}`;
      } finally {
        await ctx.close();
      }
    });

    // TC-E2E-28 & TC-E2E-30: Tier-1 SHA Cache Hit (<=200ms, 0 LLM calls) & Analyze validation
    await runner.run("TC-E2E-28/30", "POST /api/agent/analyze Tier-1 SHA cache hit (<=200ms) & 400/404 guards", async () => {
      const startedAt = Date.now();
      const cacheRes = await fetch(`${baseUrl}/api/agent/analyze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: authCookieHeaderA,
        },
        body: JSON.stringify({ repositoryId: seeded.repoA1.id }),
      });
      const wallMs = Date.now() - startedAt;
      assertEqual(cacheRes.status, 200, "Tier-1 cache analyze status");
      const cacheBody = (await cacheRes.json()) as {
        cached: boolean;
        providerUsed: string;
        latencyMs: number;
      };
      assertEqual(cacheBody.cached, true, "Tier-1 cached flag");
      assertEqual(cacheBody.providerUsed, "GEMINI", "Cached providerUsed");
      assertCondition(cacheBody.latencyMs <= 200, `Expected cache latencyMs <= 200, got ${cacheBody.latencyMs}`);

      // Negative 400 malformed + extra field & 404 unknown repo
      const badRes = await fetch(`${baseUrl}/api/agent/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
        body: JSON.stringify({ repositoryId: seeded.repoA1.id, extraField: true }),
      });
      assertEqual(badRes.status, 400, "Extra field analyze -> 400");

      const emptyRepoRes = await fetch(`${baseUrl}/api/agent/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
        body: JSON.stringify({ repositoryId: seeded.repoA5Empty.id }),
      });
      assertEqual(emptyRepoRes.status, 400, "Empty repo analyze -> 400");

      const unknownRes = await fetch(`${baseUrl}/api/agent/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
        body: JSON.stringify({ repositoryId: "nonexistent-repo-id" }),
      });
      assertEqual(unknownRes.status, 404, "Unknown repo analyze -> 404");
      return `cached=true serverLatency=${cacheBody.latencyMs}ms wall=${wallMs}ms; 400/404 guards verified`;
    });

    // TC-E2E-36..40: CV Builder (/dashboard/cv) Vietnamese diacritics + PostgreSQL persistence + real PDF + pdftotext
    await runner.run(
      "TC-E2E-36/37/38/39/40",
      "CV Builder (/dashboard/cv): Vietnamese edit, skill+education, DB reload persistence & real ATS PDF + pdftotext",
      async () => {
        const ctx = await createAuthedContext(DESKTOP_VIEWPORT);
        const page = await ctx.newPage();
        const diag = attachPageDiagnostics(page);
        try {
          const res = await page.goto(`${baseUrl}/dashboard/cv`, { waitUntil: "networkidle" });
          assertCondition(res !== null && res.status() === 200, "GET /dashboard/cv expected 200");
          await assertNoExternalCdnOrMaterialSymbols(page, "CV Builder @1440px");
          await assertNoHorizontalOverflow(page, "CV Builder @1440px");

          // Verify auto-filled projects from 2 analyzed repos
          await page.getByText("Auto-filled from 2 GitHub repos").waitFor({ state: "visible" });

          // Edit Full Name & Headline with Vietnamese diacritics
          const fullNameInput = page.getByPlaceholder("e.g. Nguyen Thanh Hai");
          await fullNameInput.fill("Nguyễn Văn Minh");
          const headlineInput = page.getByPlaceholder("e.g. Final-Year Software Engineering Student");
          await headlineInput.fill("Kỹ sư Phần mềm · Full-Stack & DevOps");

          // Add a custom skill via per-row Databases, Infrastructure & Tools quick-add input
          const skillInput = page.getByLabel("Add Databases, Infrastructure & Tools skill");
          await skillInput.fill("Kubernetes");
          await skillInput.press("Enter");
          await page.getByLabel("Remove Kubernetes").waitFor({ state: "visible" });

          // Open Education accordion and add an entry with Vietnamese text
          const eduSummary = page.locator("summary", { hasText: "Education" });
          await eduSummary.click();
          await page.getByRole("button", { name: /Add Education/i }).click();
          await page.getByPlaceholder("e.g. University of Science").fill("Đại học Bách Khoa TP.HCM");
          await page.getByPlaceholder("e.g. B.Sc. Computer Science").fill("Kỹ thuật Phần mềm");
          await page.getByPlaceholder("e.g. 3.7 / 4.0 · 2027").fill("3.85 / 4.0 · 2027");

          // Click Save and wait for real PUT /api/portfolio 200
          const [saveRes] = await Promise.all([
            page.waitForResponse(
              (r) => r.url().endsWith("/api/portfolio") && r.request().method() === "PUT"
            ),
            page.getByRole("button", { name: /^Save( Changes)?$/ }).first().click(),
          ]);
          assertEqual(saveRes.status(), 200, "PUT /api/portfolio save");
          await page.getByText(/^Saved$/).waitFor({ state: "visible" });

          // Reload page and confirm PostgreSQL persistence
          await page.reload({ waitUntil: "networkidle" });
          assertEqual(
            await page.getByPlaceholder("e.g. Nguyen Thanh Hai").inputValue(),
            "Nguyễn Văn Minh",
            "Reloaded Full Name from PostgreSQL"
          );
          assertEqual(
            await page.getByLabel("Remove Kubernetes").count(),
            1,
            "Reloaded Kubernetes skill from PostgreSQL"
          );

          // Click "Export ATS PDF" and capture real downloaded PDF bytes
          const pdfStartedAt = Date.now();
          const [download] = await Promise.all([
            page.waitForEvent("download"),
            page.getByRole("button", { name: /Export ATS PDF/i }).click(),
          ]);
          const pdfLatencyMs = Date.now() - pdfStartedAt;
          const downloadPath = await download.path();
          assertCondition(downloadPath !== null, "Expected downloaded PDF temp file path");
          const { readFileSync } = await import("node:fs");
          const pdfBytes = readFileSync(downloadPath);
          const extracted = extractPdfTextWithPdftotext(pdfBytes);

          assertCondition(
            pdfLatencyMs <= 3000,
            `Expected ATS PDF export <= 3000ms, got ${pdfLatencyMs}ms`
          );
          assertEqual(extracted.pageCount, 1, "ATS PDF page count");
          assertCondition(
            extracted.text.includes("NGUYỄN VĂN MINH") || extracted.text.includes("Nguyễn Văn Minh"),
            `Expected Vietnamese name in pdftotext output`
          );
          assertCondition(
            extracted.text.includes("Đại học Bách Khoa TP.HCM"),
            "Expected Vietnamese university in pdftotext output"
          );
          assertCondition(
            extracted.text.includes("Kubernetes"),
            "Expected added skill Kubernetes in pdftotext output"
          );

          // Mobile 375px check on CV Builder
          await page.setViewportSize(MOBILE_VIEWPORT);
          const mobileOverflow = await assertNoHorizontalOverflow(page, "CV Builder @375px");
          diag.assertClean("CV Builder");

          // TC-E2E-40: Negative invalid POST /api/portfolio/cv-pdf -> 400
          const badPdfRes = await fetch(`${baseUrl}/api/portfolio/cv-pdf`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
            body: JSON.stringify({ cvData: { invalid: true } }),
          });
          assertEqual(badPdfRes.status, 400, "Invalid POST /api/portfolio/cv-pdf -> 400");

          return `Reload persisted, PDF=${(pdfBytes.byteLength / 1024).toFixed(1)}KB (${pdfLatencyMs}ms, ${extracted.pageCount}p, Vietnamese pdftotext=PASS), mobile=${mobileOverflow.scrollWidth}/${mobileOverflow.innerWidth}`;
        } finally {
          await ctx.close();
        }
      }
    );

    // TC-E2E-41..43: README Studio (/dashboard/readme -> /dashboard/readme/[repoId])
    await runner.run(
      "TC-E2E-41/42/43",
      "README Studio (/dashboard/readme): GFM table live preview, XSS block, DB reload persistence & 100k limit guard",
      async () => {
        const ctx = await createAuthedContext(DESKTOP_VIEWPORT);
        const page = await ctx.newPage();
        const diag = attachPageDiagnostics(page);
        let dialogFired = false;
        page.on("dialog", async (d) => {
          dialogFired = true;
          await d.dismiss();
        });

        try {
          await page.goto(`${baseUrl}/dashboard/readme`, { waitUntil: "networkidle" });
          assertCondition(
            page.url().includes(`/dashboard/readme/${seeded.repoA1.id}`),
            `Expected redirect to top analyzed repo README, got ${page.url()}`
          );
          await assertNoExternalCdnOrMaterialSymbols(page, "README Studio @1440px");
          await assertNoHorizontalOverflow(page, "README Studio @1440px");

          const editor = page.locator('textarea[aria-label="Raw Markdown Editor"]');
          const originalMd = await editor.inputValue();
          assertCondition(originalMd.includes("# GitFolio E2E Core"), "Seeded README title present");

          // TC-E2E-41: Assert >=5 standard GFM sections, Shields.io badges, GFM table, and balanced code fences
          const requiredSectionHeadings = [
            "## Overview",
            "## Key Features",
            "## Tech Stack",
            "## Getting Started",
            "## Usage",
            "## License",
          ];
          const presentSections = requiredSectionHeadings.filter((h) => originalMd.includes(h));
          assertCondition(
            presentSections.length >= 5,
            `Expected >=5 standard README sections, found ${presentSections.length}: ${presentSections.join(", ")}`
          );
          assertCondition(
            originalMd.includes("img.shields.io/badge/"),
            "Expected Shields.io badge URLs in seeded README"
          );
          const fenceMatches = originalMd.match(/^```/gm) ?? [];
          assertEqual(fenceMatches.length % 2, 0, "Seeded README code fences must be balanced");

          const customSection = [
            "",
            "## E2E Verification Table",
            "",
            "| Check | Status |",
            "| :--- | :---: |",
            "| Real GFM Table | PASS_E2E_TABLE |",
            "",
            "[XSS Probe](javascript:alert(1))",
          ].join("\n");

          await editor.fill(`${originalMd}${customSection}`);

          // Verify live GFM preview renders the table cell and blocks javascript: href
          const previewSection = page.locator('section[aria-label="GitHub Preview"]');
          await previewSection.getByText("PASS_E2E_TABLE").waitFor({ state: "visible" });
          const jsLinks = await previewSection.locator('a[href^="javascript:"]').count();
          assertEqual(jsLinks, 0, "javascript: XSS links must be neutralized in GFM preview");
          assertEqual(dialogFired, false, "No XSS alert dialog allowed");

          // Save Draft -> PUT /api/readme/[repoId] -> 200
          const [saveRes] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.url().includes(`/api/readme/${seeded.repoA1.id}`) &&
                r.request().method() === "PUT"
            ),
            page.getByRole("button", { name: /Save Draft/i }).click(),
          ]);
          assertEqual(saveRes.status(), 200, "PUT /api/readme/[repoId]");

          // Reload page and confirm persistence from PostgreSQL
          await page.reload({ waitUntil: "networkidle" });
          const reloadedMd = await editor.inputValue();
          assertCondition(
            reloadedMd.includes("PASS_E2E_TABLE"),
            "Reloaded README draft must retain saved GFM table from PostgreSQL"
          );

          // Mobile 375px check
          await page.setViewportSize(MOBILE_VIEWPORT);
          const mobileOverflow = await assertNoHorizontalOverflow(page, "README Studio @375px");
          diag.assertClean("README Studio");

          // TC-E2E-43: Oversize > 100,000 chars rejected with 400
          const oversizeRes = await fetch(`${baseUrl}/api/readme/${seeded.repoA1.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
            body: JSON.stringify({ markdownContent: "a".repeat(100_001) }),
          });
          assertEqual(oversizeRes.status, 400, "Oversize >100k README -> 400");

          return `GFM table live-rendered, 0 XSS links, reload persisted, oversize->400, mobile=${mobileOverflow.scrollWidth}/${mobileOverflow.innerWidth}`;
        } finally {
          await ctx.close();
        }
      }
    );

    // TC-E2E-45..50: Portfolio Editor + DRAFT(404) -> PUBLISHED(200) -> Themes -> Public PDF -> DRAFT(404) + Validation
    await runner.run(
      "TC-E2E-45/46/47/48/49/50",
      "Portfolio Editor & Public Visibility Lifecycle (DRAFT 404 <-> PUBLISHED 200, Dark/Light themes, XSS, PDF, invalid URL 400)",
      async () => {
        const publicPath = `/u/${seeded.userA.username}`;
        const publicPdfPath = `/u/${seeded.userA.username}/cv.pdf`;

        // 1. Verify initial DRAFT returns 404 in incognito context for both SSR page and public PDF
        const draftPageRes = await fetch(`${baseUrl}${publicPath}`);
        assertEqual(draftPageRes.status, 404, "Initial DRAFT /u/<user> -> 404");
        const draftPdfRes = await fetch(`${baseUrl}${publicPdfPath}`);
        assertEqual(draftPdfRes.status, 404, "Initial DRAFT /u/<user>/cv.pdf -> 404");

        const editorCtx = await createAuthedContext(DESKTOP_VIEWPORT);
        const editorPage = await editorCtx.newPage();
        const editorDiag = attachPageDiagnostics(editorPage);

        try {
          const res = await editorPage.goto(`${baseUrl}/dashboard/portfolio`, {
            waitUntil: "networkidle",
          });
          assertCondition(res !== null && res.status() === 200, "GET /dashboard/portfolio expected 200");
          await assertNoExternalCdnOrMaterialSymbols(editorPage, "Portfolio Editor @1440px");
          await assertNoHorizontalOverflow(editorPage, "Portfolio Editor @1440px");

          // 2. Test invalid LinkedIn URL (javascript:alert(1)) -> 400 actionable error banner, no mutation
          const linkedinInput = editorPage.getByPlaceholder("https://linkedin.com/in/your-handle");
          await linkedinInput.fill("javascript:alert(1)");
          const [badSaveRes] = await Promise.all([
            editorPage.waitForResponse(
              (r) => r.url().endsWith("/api/portfolio") && r.request().method() === "PUT"
            ),
            editorPage.getByRole("button", { name: /Save Changes/i }).click(),
          ]);
          assertEqual(badSaveRes.status(), 400, "Invalid LinkedIn URL PUT -> 400");
          const alertBanner = editorPage
            .getByRole("alert")
            .filter({ hasText: /Invalid portfolio payload/i });
          await alertBanner.waitFor({ state: "visible" });
          const alertText = await alertBanner.innerText();
          assertCondition(
            alertText.toLowerCase().includes("linkedin"),
            `Expected actionable field error referencing linkedinUrl, got: ${alertText}`
          );

          // 3. Restore valid LinkedIn URL, add XSS-probe bio, switch to Developer Dark, publish DRAFT -> PUBLISHED
          await linkedinInput.fill("https://linkedin.com/in/e2e-dev-alpha");
          await editorPage
            .getByPlaceholder("Write a concise developer bio for recruiters...")
            .fill('Grounded engineer <script>window.__xssFired=true</script>');
          await editorPage.getByRole("button", { name: /Developer Dark/i }).click();

          // Preview viewport toggle (Mobile 375px preview frame)
          await editorPage.getByRole("button", { name: "Mobile preview" }).click();
          await editorPage.getByText("375px").waitFor({ state: "visible" });
          await editorPage.getByRole("button", { name: "Desktop preview" }).click();

          const publishSwitch = editorPage.getByRole("switch", {
            name: "Publish public portfolio",
          });
          const [pubRes] = await Promise.all([
            editorPage.waitForResponse(
              (r) => r.url().endsWith("/api/portfolio") && r.request().method() === "PUT"
            ),
            publishSwitch.click(),
          ]);
          assertEqual(pubRes.status(), 200, "Publish toggle PUT -> 200");
          assertEqual(
            await publishSwitch.getAttribute("aria-checked"),
            "true",
            "Publish switch aria-checked=true"
          );

          // 4. Incognito Chromium verifies PUBLISHED Developer Dark @1440px & @375px + OG + LCP <=2.5s + XSS escape + public PDF
          const incogCtx = await browser!.newContext({ viewport: DESKTOP_VIEWPORT });
          const incogPage = await incogCtx.newPage();
          const incogDiag = attachPageDiagnostics(incogPage);
          let darkLcpMs = 0;
          try {
            await incogPage.addInitScript(() => {
              (window as unknown as { __lcpMs?: number }).__lcpMs = 0;
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  (window as unknown as { __lcpMs?: number }).__lcpMs = Math.round(entry.startTime);
                }
              }).observe({ type: "largest-contentful-paint", buffered: true });
            });
            const pubPageRes = await incogPage.goto(`${baseUrl}${publicPath}`, {
              waitUntil: "networkidle",
            });
            assertCondition(pubPageRes !== null && pubPageRes.status() === 200, "Published /u/<user> -> 200");
            await assertNoExternalCdnOrMaterialSymbols(incogPage, "Public Dark @1440px");
            await assertNoHorizontalOverflow(incogPage, "Public Dark @1440px");

            const darkCheck = await incogPage.evaluate(() => ({
              theme:
                document.querySelector("[data-portfolio-theme]")?.getAttribute("data-portfolio-theme") ??
                "",
              ogType:
                document.querySelector('meta[property="og:type"]')?.getAttribute("content") ?? "",
              ogTitle:
                document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? "",
              xssFired: Boolean((window as unknown as { __xssFired?: boolean }).__xssFired),
              bodyText: document.body.innerText,
              lcpMs: (window as unknown as { __lcpMs?: number }).__lcpMs ?? 0,
            }));
            assertEqual(darkCheck.theme, "developer-dark", "Public Developer Dark theme");
            assertEqual(darkCheck.ogType, "profile", "Public OpenGraph type");
            assertCondition(darkCheck.ogTitle.includes("Nguyễn Văn Minh"), "OG title reflects saved CV name");
            assertEqual(darkCheck.xssFired, false, "Bio <script> must NOT execute");
            assertCondition(
              darkCheck.bodyText.includes("<script>window.__xssFired=true</script>"),
              "Bio <script> text must render safely escaped"
            );
            darkLcpMs = darkCheck.lcpMs;
            assertCondition(
              darkLcpMs > 0 && darkLcpMs <= 2500,
              `Developer Dark warm LCP exceeded 2500ms (NFR-01 Q13): ${darkLcpMs}ms`
            );

            // Mobile 375px on Developer Dark
            await incogPage.setViewportSize(MOBILE_VIEWPORT);
            await assertNoHorizontalOverflow(incogPage, "Public Dark @375px");
            incogDiag.assertClean("Incognito Public Developer Dark");
          } finally {
            await incogCtx.close();
          }

          // Public CV PDF download while PUBLISHED
          const pubPdfRes = await fetch(`${baseUrl}${publicPdfPath}`);
          assertEqual(pubPdfRes.status, 200, "Published /u/<user>/cv.pdf -> 200");
          assertEqual(pubPdfRes.headers.get("content-type"), "application/pdf", "Public PDF Content-Type");
          const pubPdfBytes = Buffer.from(await pubPdfRes.arrayBuffer());
          const pubPdfExtracted = extractPdfTextWithPdftotext(pubPdfBytes);
          assertCondition(
            pubPdfExtracted.text.includes("NGUYỄN VĂN MINH") ||
              pubPdfExtracted.text.includes("Nguyễn Văn Minh"),
            "Public PDF contains Vietnamese candidate name"
          );

          // 5. Switch to Minimal Light + disable showCvDownload -> verify Minimal Light @375px, LCP <=2.5s & PDF 404
          await editorPage.getByRole("button", { name: /Minimal Light/i }).click();
          await editorPage
            .getByLabel("Show 'Download CV (PDF)' button on public page")
            .uncheck();
          const [lightSaveRes] = await Promise.all([
            editorPage.waitForResponse(
              (r) => r.url().endsWith("/api/portfolio") && r.request().method() === "PUT"
            ),
            editorPage.getByRole("button", { name: /Save Changes/i }).click(),
          ]);
          assertEqual(lightSaveRes.status(), 200, "Minimal Light + hide PDF save -> 200");

          const incogLightCtx = await browser!.newContext({ viewport: MOBILE_VIEWPORT });
          const incogLightPage = await incogLightCtx.newPage();
          const incogLightDiag = attachPageDiagnostics(incogLightPage);
          let lightLcpMs = 0;
          try {
            await incogLightPage.addInitScript(() => {
              (window as unknown as { __lcpMs?: number }).__lcpMs = 0;
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  (window as unknown as { __lcpMs?: number }).__lcpMs = Math.round(entry.startTime);
                }
              }).observe({ type: "largest-contentful-paint", buffered: true });
            });
            const lightRes = await incogLightPage.goto(`${baseUrl}${publicPath}`, {
              waitUntil: "networkidle",
            });
            assertCondition(lightRes !== null && lightRes.status() === 200, "Minimal Light -> 200");
            const lightTheme = await incogLightPage
              .locator("[data-portfolio-theme]")
              .getAttribute("data-portfolio-theme");
            assertEqual(lightTheme, "minimal-light", "Public Minimal Light theme");
            assertEqual(
              await incogLightPage.locator('a[href*="/cv.pdf"]').count(),
              0,
              "Download CV link hidden when showCvDownload=false"
            );
            lightLcpMs = await incogLightPage.evaluate(
              () => (window as unknown as { __lcpMs?: number }).__lcpMs ?? 0
            );
            assertCondition(
              lightLcpMs > 0 && lightLcpMs <= 2500,
              `Minimal Light warm LCP exceeded 2500ms (NFR-01 Q13): ${lightLcpMs}ms`
            );
            await assertNoHorizontalOverflow(incogLightPage, "Public Light @375px");
            incogLightDiag.assertClean("Incognito Public Minimal Light");
          } finally {
            await incogLightCtx.close();
          }

          const hiddenPdfRes = await fetch(`${baseUrl}${publicPdfPath}`);
          assertEqual(hiddenPdfRes.status, 404, "showCvDownload=false -> /cv.pdf returns 404");

          // 6. Unpublish PUBLISHED -> DRAFT -> incognito immediately gets 404 again
          const [unpubRes] = await Promise.all([
            editorPage.waitForResponse(
              (r) => r.url().endsWith("/api/portfolio") && r.request().method() === "PUT"
            ),
            publishSwitch.click(),
          ]);
          assertEqual(unpubRes.status(), 200, "Unpublish PUT -> 200");
          const afterUnpubRes = await fetch(`${baseUrl}${publicPath}`);
          assertEqual(afterUnpubRes.status, 404, "After unpublish /u/<user> -> 404");

          // Mobile 375px check on Portfolio Editor itself
          await editorPage.setViewportSize(MOBILE_VIEWPORT);
          await assertNoHorizontalOverflow(editorPage, "Portfolio Editor @375px");
          // Note: allow the intentional 400 from the invalid LinkedIn URL probe above
          editorDiag.assertClean("Portfolio Editor", [/\/api\/portfolio$/]);

          return `DRAFT(404)->Dark(200, LCP=${darkLcpMs}ms, PDF ${(pubPdfBytes.byteLength / 1024).toFixed(1)}KB)->Light(200, LCP=${lightLcpMs}ms, PDF 404)->DRAFT(404); XSS escaped; invalid LinkedIn->400 banner`;
        } finally {
          await editorCtx.close();
        }
      }
    );

    // TC-E2E-25 & TC-E2E-55: Cross-user isolation (User B cannot access User A's repos/readme/analyze)
    await runner.run("TC-E2E-25/55", "Cross-user isolation: User B gets 404 on User A repositoryId across analyze & readme APIs", async () => {
      const analyzeCross = await fetch(`${baseUrl}/api/agent/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderB },
        body: JSON.stringify({ repositoryId: seeded.repoA1.id }),
      });
      assertEqual(analyzeCross.status, 404, "User B analyze User A repo -> 404");

      const readmeGetCross = await fetch(`${baseUrl}/api/readme/${seeded.repoA1.id}`, {
        headers: { cookie: authCookieHeaderB },
      });
      assertEqual(readmeGetCross.status, 404, "User B GET User A readme -> 404");

      const readmePutCross = await fetch(`${baseUrl}/api/readme/${seeded.repoA1.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderB },
        body: JSON.stringify({ markdownContent: "# Tamper Attempt" }),
      });
      assertEqual(readmePutCross.status, 404, "User B PUT User A readme -> 404");

      const reposB = await fetch(`${baseUrl}/api/repos`, {
        headers: { cookie: authCookieHeaderB },
      });
      assertEqual(reposB.status, 200, "User B GET /api/repos");
      const reposBJson = (await reposB.json()) as { repositories: unknown[] };
      assertEqual(reposBJson.repositories.length, 0, "User B sees 0 of User A's repos");
      return `User B -> 404 on analyze/GET readme/PUT readme for User A repo; 0 repos leaked`;
    });

    // TC-E2E-52 & TC-E2E-54: Server telemetry log audit & strict Zod extra-field security sweep
    await runner.run("TC-E2E-52/54", "Structured telemetry JSON audit, zero secret leakage & strict Zod extra-field 400s", async () => {
      const combinedLogs = serverLogs.join("\n");
      assertNoSecretsInLogs(combinedLogs, "Next.js standalone server logs", [
        testAuthSecret,
        userAJwt,
        userBJwt,
        tempDbUrl,
      ]);
      const jsonLines = combinedLogs
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.startsWith("{") && line.endsWith("}"))
        .map((line) => {
          try {
            return JSON.parse(line) as { message?: string; context?: Record<string, unknown> };
          } catch {
            return null;
          }
        })
        .filter((x): x is { message?: string; context?: Record<string, unknown> } => x !== null);

      const cacheLog = jsonLines.find(
        (entry) =>
          entry.message === "Repository analysis served from Tier-1 commit-SHA cache" &&
          typeof entry.context?.promptTokens === "number" &&
          typeof entry.context?.completionTokens === "number" &&
          typeof entry.context?.latencyMs === "number"
      );
      assertCondition(
        cacheLog !== undefined,
        "Expected structured JSON telemetry log with numeric promptTokens/completionTokens/latencyMs"
      );

      // Strict Zod extra-field rejection on PUT /api/portfolio & PUT /api/readme/[repoId]
      const extraPortfolio = await fetch(`${baseUrl}/api/portfolio`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
        body: JSON.stringify({ theme: "MINIMAL_LIGHT", extraField: true }),
      });
      assertEqual(extraPortfolio.status, 400, "PUT /api/portfolio extraField -> 400");

      const extraReadme = await fetch(`${baseUrl}/api/readme/${seeded.repoA1.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
        body: JSON.stringify({ markdownContent: "# Ok", extraField: true }),
      });
      assertEqual(extraReadme.status, 400, "PUT /api/readme/[repoId] extraField -> 400");

      return `Structured JSON telemetry verified (${jsonLines.length} log entries, numeric tokens preserved, 0 leaks); extra-field 400s verified`;
    });

    // TC-E2E-59: Process restart durability (kill & respawn standalone server against same temp DB)
    await runner.run("TC-E2E-59", "Restart durability: CV, README & Tier-1 SHA cache persist across standalone server restart", async () => {
      const countsBeforeRestart = await getDbRowCounts(prisma!);
      if (serverProc && !serverProc.killed) {
        serverProc.kill("SIGTERM");
        await new Promise((r) => setTimeout(r, 800));
        if (!serverProc.killed) {
          serverProc.kill("SIGKILL");
        }
      }

      serverProc = spawn("node", ["server.js"], {
        cwd: standaloneDir,
        env: serverEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
      serverProc.stdout?.on("data", (chunk: Buffer) => serverLogs.push(chunk.toString("utf8")));
      serverProc.stderr?.on("data", (chunk: Buffer) => serverLogs.push(chunk.toString("utf8")));
      await waitForServerHealth(baseUrl);

      const countsAfterRestart = await getDbRowCounts(prisma!);
      assertEqual(
        JSON.stringify(countsAfterRestart),
        JSON.stringify(countsBeforeRestart),
        "DB counts unchanged across restart"
      );

      const portRes = await fetch(`${baseUrl}/api/portfolio`, {
        headers: { cookie: authCookieHeaderA },
      });
      assertEqual(portRes.status, 200, "Post-restart GET /api/portfolio");
      const portJson = (await portRes.json()) as { cvData: { header: { fullName: string } } };
      assertEqual(portJson.cvData.header.fullName, "Nguyễn Văn Minh", "Post-restart CV persists");

      const readmeRes = await fetch(`${baseUrl}/api/readme/${seeded.repoA1.id}`, {
        headers: { cookie: authCookieHeaderA },
      });
      assertEqual(readmeRes.status, 200, "Post-restart GET /api/readme/[repoId]");
      const readmeJson = (await readmeRes.json()) as { draft: { markdownContent: string } };
      assertCondition(
        readmeJson.draft.markdownContent.includes("PASS_E2E_TABLE"),
        "Post-restart README draft persists"
      );

      const cacheAfterRestart = await fetch(`${baseUrl}/api/agent/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: authCookieHeaderA },
        body: JSON.stringify({ repositoryId: seeded.repoA1.id }),
      });
      assertEqual(cacheAfterRestart.status, 200, "Post-restart Tier-1 SHA cache");
      const cacheJson = (await cacheAfterRestart.json()) as { cached: boolean; latencyMs: number };
      assertEqual(cacheJson.cached, true, "Post-restart Tier-1 cache hit");
      assertCondition(cacheJson.latencyMs <= 200, `Post-restart cache latency ${cacheJson.latencyMs}ms <= 200ms`);

      return `Restarted standalone server; counts=${JSON.stringify(countsAfterRestart)}, CV+README+Tier-1 cache(${cacheJson.latencyMs}ms) intact`;
    });
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 800));
      if (!serverProc.killed) {
        serverProc.kill("SIGKILL");
      }
    }
    if (prisma) {
      await prisma.$disconnect().catch(() => undefined);
    }
    try {
      runPsqlAdmin(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${tempDbName}' AND pid <> pg_backend_pid();`
      );
      runPsqlAdmin(`DROP DATABASE IF EXISTS "${tempDbName}";`);
      console.log(`[CLEANUP] Dropped temporary local DB "${tempDbName}".`);
    } catch (cleanupErr) {
      console.error(`[CLEANUP WARNING] Failed to drop "${tempDbName}":`, cleanupErr);
    }
  }

  const summary = runner.summarize();
  if (summary.failed > 0) {
    console.error("\n--- Recent Next.js Server Logs ---");
    console.error(serverLogs.slice(-20).join(""));
    process.exit(1);
  }
}

void main();

