import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Independent QA suite for TASK-07 (FR-07 Public Portfolio Editor & SSR /u/[username]).
 * Derived from SRS.md FR-07/NFR-01/NFR-04/NFR-06, DIAGRAM.md Diagrams 2/3/5-Part-B,
 * TASK_BACKLOG TASK-07 pass criteria, AGENTS.md API contracts + Section 6 watchlist,
 * ui_references/INDEX.md screens 05/06a/06b, prisma/schema.prisma Portfolio model,
 * and the strengthened TASK-07 coding prompt — NOT from the coding agent's own tests.
 * Prisma / auth-guard / lib/auth / next/navigation are mocked at the module boundary;
 * the real portfolio service, real /api/portfolio route, real public CV PDF route,
 * real SSR page + generateMetadata, and real theme/editor React components run.
 * Fixtures/names/values are independently chosen (different slug, secrets, ordering).
 * Retest Update #1 (2026-12-09, fix commit 14da0df): the former CHARACTERIZATION
 * tests TC-07-05/31/32/33/34 are flipped to assert the FIXED behaviour of
 * BUG-07-01..03, plus new adversarial probes TC-07-42..45 (direct-service
 * validation matrix, valid-input regressions through the new safeParse gate,
 * formatPortfolioSaveError edge cases + real-route-issues integration, and
 * extended non-string username types).
 */

const userFindUniqueMock = vi.fn();
const userUpdateMock = vi.fn();
const portfolioFindUniqueMock = vi.fn();
const portfolioFindFirstMock = vi.fn();
const portfolioCreateMock = vi.fn();
const portfolioUpdateMock = vi.fn();
const repositoryFindManyMock = vi.fn();
const requireAuthSessionMock = vi.fn();
const authMock = vi.fn();
const redirectMock = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const notFoundMock = vi.fn((): never => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => userFindUniqueMock(...args),
      update: (...args: unknown[]) => userUpdateMock(...args),
    },
    portfolio: {
      findUnique: (...args: unknown[]) => portfolioFindUniqueMock(...args),
      findFirst: (...args: unknown[]) => portfolioFindFirstMock(...args),
      create: (...args: unknown[]) => portfolioCreateMock(...args),
      update: (...args: unknown[]) => portfolioUpdateMock(...args),
    },
    repository: {
      findMany: (...args: unknown[]) => repositoryFindManyMock(...args),
    },
  },
}));

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("@/lib/auth", () => ({
  auth: (...args: unknown[]) => authMock(...args),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
  notFound: () => notFoundMock(),
}));

import {
  PortfolioValidationError,
  buildPublicPortfolioViewModel,
  extractShowCvDownload,
  getPublicPortfolioByUsername,
  getOrHydrateUserPortfolio,
  portfolioUpdateInputSchema,
  sanitizePublicAvatarUrl,
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
  updateUserPortfolio,
  type CvData,
  type PortfolioUpdateInput,
} from "@/services/portfolio.service";
import { GET as getPortfolioRoute, PUT as putPortfolioRoute } from "@/app/api/portfolio/route";
import { GET as getPublicCvPdf } from "@/app/u/[username]/cv.pdf/route";
import PublicPortfolioPage, { generateMetadata } from "@/app/u/[username]/page";
import PortfolioEditorPage from "@/app/dashboard/portfolio/page";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import {
  PortfolioEditorClient,
  formatPortfolioSaveError,
} from "@/components/portfolio/PortfolioEditorClient";
import {
  getDisplayInitials,
  getFlatVerifiedSkills,
  type PublicPortfolioViewModel,
} from "@/components/portfolio/portfolio-view";
import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

// ---------------------------------------------------------------------------
// Independent fixtures
// ---------------------------------------------------------------------------

const NOW = new Date("2026-12-09T09:15:00.000Z");
const OLD_PUBLISHED_AT = new Date("2026-12-01T08:00:00.000Z");
const QA_SLUG = "mai-dev";
const QA_USERNAME = "maitran";
const QA_USER_ID = "qa_internal_user_777";
const QA_GITHUB_ID = "qa_github_secret_777";
const QA_ACCESS_TOKEN = "qa_access_token_should_never_leak";
const HIDDEN_TITLE = "QA_HIDDEN_TITLE_XYZ";
const HIDDEN_FULLNAME = "maitran/secret-lab-xyz";

function makeQaCvData(overrides: Partial<CvData> = {}): CvData {
  return {
    header: {
      fullName: "Trần Thị Mai",
      headline: "Backend Developer · Go & TypeScript",
      email: "mai.tran@example.edu",
      githubUrl: "https://github.com/maitran",
      linkedinUrl: "https://linkedin.com/in/maitran",
    },
    skills: {
      languages: ["Go", "TypeScript"],
      frameworks: ["Next.js"],
      devopsAndDb: ["PostgreSQL", "Docker"],
    },
    // Deliberately shuffled array order; `order` fields define display order.
    projects: [
      {
        repositoryId: "repo_qa_b",
        fullName: "maitran/metrics-link",
        title: "Metrics Link Shortener",
        repoUrl: "https://github.com/maitran/metrics-link",
        techStack: ["Go"],
        highlights: ["Cut redirect latency to 4ms at the edge."],
        providerUsed: "RULE_FALLBACK",
        confidenceScore: 0.52,
        visible: true,
        order: 2,
      },
      {
        repositoryId: "repo_qa_hidden",
        fullName: HIDDEN_FULLNAME,
        title: HIDDEN_TITLE,
        repoUrl: "https://github.com/maitran/secret-lab-xyz",
        techStack: ["Rust"],
        highlights: ["QA hidden bullet that must never be public."],
        providerUsed: "GROQ",
        confidenceScore: 0.61,
        visible: false,
        order: 1,
      },
      {
        repositoryId: "repo_qa_a",
        fullName: "maitran/qafolio",
        title: "QaFolio Analyzer",
        repoUrl: "https://github.com/maitran/qafolio",
        techStack: ["Go", "PostgreSQL"],
        highlights: ["Built deterministic fallback for outage drills."],
        providerUsed: "GEMINI",
        confidenceScore: 0.91,
        visible: true,
        order: 0,
      },
    ],
    education: [
      {
        id: "edu-qa-1",
        institution: "Đại học Bách Khoa Hà Nội",
        major: "Kỹ thuật phần mềm",
        periodOrGpa: "2023 — 2027",
      },
    ],
    experience: [],
    ...overrides,
  };
}

function makeQaUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: QA_USER_ID,
    username: QA_USERNAME,
    displayName: "Trần Thị Mai",
    email: "mai.tran@example.edu",
    avatarUrl: "https://avatars.githubusercontent.com/u/424242?v=4",
    headline: "Backend Developer",
    bio: "QA bio: resilient Go services and honest TypeScript.",
    // Extra secret-bearing fields a hostile/over-broad DB row might carry;
    // the public projection must never echo them.
    githubId: QA_GITHUB_ID,
    accessToken: QA_ACCESS_TOKEN,
    socialLinksJson: {
      linkedinUrl: "https://linkedin.com/in/maitran",
      showCvDownload: true,
    },
    ...overrides,
  };
}

function makePublishedRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "port_qa_pub",
    userId: QA_USER_ID,
    githubId: QA_GITHUB_ID,
    slug: QA_SLUG,
    theme: "MINIMAL_LIGHT",
    status: "PUBLISHED",
    cvDataJson: makeQaCvData(),
    publishedAt: OLD_PUBLISHED_AT,
    updatedAt: NOW,
    user: makeQaUserRow(),
    ...overrides,
  };
}

function makeRepoRows() {
  return [
    {
      id: "repo_qa_a",
      name: "qafolio",
      fullName: "maitran/qafolio",
      description: "Fallback description A (must lose to oneLineSummary).",
      htmlUrl: "https://github.com/maitran/qafolio",
      primaryLanguage: "Go",
      stars: 42,
      relevanceScore: 91,
      pushedAt: NOW,
      analyses: [
        {
          providerUsed: "GEMINI",
          resultJson: {
            projectTitle: "QaFolio Analyzer",
            oneLineSummary: "QA one-line summary alpha.",
            problemSolved: "Outage drills needed a safe fallback.",
            architectureSummary: "Layered Next.js service.",
            techStack: ["Go", "PostgreSQL"],
            cvHighlights: [
              "Built deterministic fallback for outage drills.",
              "Measured p95 latency under chaos tests.",
              "Kept schema-valid output on every path.",
            ],
            readmeDraft: {
              badges: ["Go"],
              features: ["Fallback drill"],
              prerequisites: ["Node 24"],
              installationSteps: ["pnpm install"],
              usageExample: "pnpm dev",
            },
            evidenceFiles: ["package.json"],
            confidenceScore: 0.91,
          },
        },
      ],
    },
    {
      id: "repo_qa_b",
      name: "metrics-link",
      fullName: "maitran/metrics-link",
      description: "QA description fallback for B.",
      htmlUrl: "https://github.com/maitran/metrics-link",
      primaryLanguage: "TypeScript",
      stars: 7,
      relevanceScore: 55,
      pushedAt: NOW,
      analyses: [],
    },
    {
      id: "repo_qa_hidden",
      name: "secret-lab-xyz",
      fullName: HIDDEN_FULLNAME,
      description: "Hidden repo description must not surface via a visible project.",
      htmlUrl: "https://github.com/maitran/secret-lab-xyz",
      primaryLanguage: "Rust",
      stars: 3,
      relevanceScore: 10,
      pushedAt: NOW,
      analyses: [],
    },
  ];
}

function mockPublicHappy(recordOverrides: Record<string, unknown> = {}) {
  portfolioFindFirstMock.mockResolvedValueOnce(makePublishedRecord(recordOverrides));
  repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
}

function hasPdftotext(): boolean {
  return !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;
}

function extractPdfText(pdfBuffer: Buffer): string {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "gitfolio-qa07-pdf-"));
  try {
    const pdfPath = path.join(tempDir, "public-cv.pdf");
    writeFileSync(pdfPath, pdfBuffer);
    const result = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    return result.stdout;
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function tagContaining(html: string, marker: string): string {
  const tags = html.match(/<(input|button|a)\b[^>]*>/g) ?? [];
  const found = tags.find((t) => t.includes(marker));
  if (!found) throw new Error(`tag containing ${marker} not found`);
  return found;
}

function mockAuthedSession() {
  requireAuthSessionMock.mockResolvedValue({
    session: {
      user: {
        id: "user_qa_1",
        username: QA_USERNAME,
        name: "Trần Thị Mai",
        email: "mai.tran@example.edu",
        image: null,
      },
      expires: "2026-12-31T00:00:00.000Z",
    },
    response: null,
  });
}

function mockExistingUserAndPortfolio(opts: {
  status?: string;
  cvDataJson?: unknown;
  publishedAt?: Date | null;
  theme?: string;
  userOverrides?: Record<string, unknown>;
}) {
  userFindUniqueMock.mockResolvedValueOnce({
    id: "user_qa_1",
    username: QA_USERNAME,
    displayName: "Trần Thị Mai",
    email: "mai.tran@example.edu",
    avatarUrl: "https://avatars.githubusercontent.com/u/424242?v=4",
    headline: "Backend Developer",
    bio: "Original QA bio",
    socialLinksJson: {
      linkedinUrl: "https://linkedin.com/in/maitran",
      showCvDownload: true,
      customKeepMe: "preserve-me",
    },
    ...(opts.userOverrides ?? {}),
  });
  portfolioFindUniqueMock.mockResolvedValueOnce({
    id: "port_qa_1",
    userId: "user_qa_1",
    slug: QA_SLUG,
    theme: opts.theme ?? "MINIMAL_LIGHT",
    status: opts.status ?? "DRAFT",
    cvDataJson: opts.cvDataJson !== undefined ? opts.cvDataJson : makeQaCvData(),
    publishedAt: opts.publishedAt === undefined ? null : opts.publishedAt,
    updatedAt: NOW,
  });
}

afterEach(() => {
  vi.clearAllMocks();
  delete process.env.NEXT_PUBLIC_APP_URL;
});

// ---------------------------------------------------------------------------
// TC-07-01..05: public visibility state machine (FR-07, DIAGRAM Diagram 5B)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: public visibility & privacy (TC-07-01..05)", () => {
  it("TC-07-01 PUBLISHED: visible-only, order-sorted, enriched, sanitized, no secrets", async () => {
    mockPublicHappy();
    const result = await getPublicPortfolioByUsername("MAITRAN");
    expect(result).not.toBeNull();
    expect(result!.slug).toBe(QA_SLUG);
    expect(result!.theme).toBe("MINIMAL_LIGHT");
    // Query must enforce PUBLISHED + case-insensitive slug-or-username (SRS FR-07/DIAGRAM 5B)
    expect(portfolioFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "PUBLISHED",
          OR: [
            { slug: { equals: "MAITRAN", mode: "insensitive" } },
            { user: { username: { equals: "MAITRAN", mode: "insensitive" } } },
          ],
        }),
      })
    );
    expect(result!.cvData.projects.map((p) => p.repositoryId)).toEqual(["repo_qa_a", "repo_qa_b"]);
    expect(result!.viewModel.projects.map((p) => p.title)).toEqual([
      "QaFolio Analyzer",
      "Metrics Link Shortener",
    ]);
    expect(result!.viewModel.projects[0]?.stars).toBe(42);
    expect(result!.viewModel.projects[0]?.primaryLanguage).toBe("Go");
    expect(result!.viewModel.projects[0]?.summary).toBe("QA one-line summary alpha.");
    expect(result!.viewModel.projects[1]?.summary).toBe("QA description fallback for B.");
    expect(result!.viewModel.cvPdfUrl).toBe(`/u/${QA_SLUG}/cv.pdf`);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(HIDDEN_TITLE);
    expect(serialized).not.toContain(HIDDEN_FULLNAME);
    expect(serialized).not.toContain(QA_USER_ID);
    expect(serialized).not.toContain(QA_GITHUB_ID);
    expect(serialized).not.toContain(QA_ACCESS_TOKEN);
    expect(serialized).not.toContain("secret-lab-xyz");
  });

  it("TC-07-02 DRAFT (defense-in-depth) and missing portfolios return null without repo loads", async () => {
    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedRecord({ status: "DRAFT", publishedAt: null })
    );
    expect(await getPublicPortfolioByUsername(QA_USERNAME)).toBeNull();
    expect(repositoryFindManyMock).not.toHaveBeenCalled();

    portfolioFindFirstMock.mockResolvedValueOnce(null);
    expect(await getPublicPortfolioByUsername("no-such-user-qa")).toBeNull();
    expect(repositoryFindManyMock).not.toHaveBeenCalled();
  });

  it("TC-07-03 invalid usernames short-circuit null with zero DB calls; 100 chars still queries", async () => {
    expect(await getPublicPortfolioByUsername("")).toBeNull();
    expect(await getPublicPortfolioByUsername("   ")).toBeNull();
    expect(await getPublicPortfolioByUsername("a/b")).toBeNull();
    expect(await getPublicPortfolioByUsername("a\\b")).toBeNull();
    expect(await getPublicPortfolioByUsername("../admin")).toBeNull();
    expect(await getPublicPortfolioByUsername("bad\u0000name")).toBeNull();
    expect(await getPublicPortfolioByUsername("bad\nname")).toBeNull();
    expect(await getPublicPortfolioByUsername("a".repeat(101))).toBeNull();
    expect(portfolioFindFirstMock).not.toHaveBeenCalled();

    portfolioFindFirstMock.mockResolvedValueOnce(null);
    expect(await getPublicPortfolioByUsername("a".repeat(100))).toBeNull();
    expect(portfolioFindFirstMock).toHaveBeenCalledTimes(1);
  });

  it("TC-07-04 SSR page calls notFound() and metadata is noindex for missing/DRAFT", async () => {
    portfolioFindFirstMock.mockResolvedValueOnce(null);
    const meta = await generateMetadata({ params: Promise.resolve({ username: "ghost-qa" }) });
    expect(meta.title).toContain("Not Found");
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(meta.openGraph).toBeUndefined();

    portfolioFindFirstMock.mockResolvedValueOnce(null);
    await expect(
      PublicPortfolioPage({ params: Promise.resolve({ username: "ghost-qa" }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("TC-07-05 (BUG-07-01 FIXED): runtime non-string username degrades to null with zero DB calls", async () => {
    // Spec: degrade to null -> 404 path. Fix 14da0df adds a typeof guard before trim.
    await expect(getPublicPortfolioByUsername(null as unknown as string)).resolves.toBeNull();
    await expect(getPublicPortfolioByUsername(undefined as unknown as string)).resolves.toBeNull();
    await expect(getPublicPortfolioByUsername(42 as unknown as string)).resolves.toBeNull();
    expect(portfolioFindFirstMock).not.toHaveBeenCalled();
    expect(repositoryFindManyMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// TC-07-06..08: OpenGraph metadata (FR-07 req.4)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: OpenGraph metadata (TC-07-06..08)", () => {
  it("TC-07-06 PUBLISHED metadata: OG profile + Twitter + HTTPS avatar + env canonical URL", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://gitfolio-qa.example.com///";
    mockPublicHappy();
    const meta = await generateMetadata({ params: Promise.resolve({ username: QA_USERNAME }) });
    expect(meta.title).toBe("Trần Thị Mai — Developer Portfolio | GitFolio AI");
    expect(meta.description).toContain("QA bio: resilient Go services");
    const og = meta.openGraph as unknown as Record<string, unknown>;
    expect(og.type).toBe("profile");
    expect(og.url).toBe(`https://gitfolio-qa.example.com/u/${QA_SLUG}`);
    expect(og.images).toEqual([
      {
        url: "https://avatars.githubusercontent.com/u/424242?v=4",
        alt: "Trần Thị Mai",
      },
    ]);
    const tw = meta.twitter as unknown as Record<string, unknown>;
    expect(tw.card).toBe("summary");
    expect(tw.title).toBe(meta.title);
  });

  it("TC-07-07 non-HTTPS avatar is omitted from OG; description falls back bio>headline>default; bad env falls back to relative", async () => {
    // http avatar -> no OG image (view-model HTTPS-only avatar rule)
    mockPublicHappy({
      user: makeQaUserRow({ avatarUrl: "http://insecure.example/avatar.png" }),
    });
    const m1 = await generateMetadata({ params: Promise.resolve({ username: QA_USERNAME }) });
    const og1 = m1.openGraph as unknown as Record<string, unknown>;
    expect(og1.images).toBeUndefined();
    // No env set -> relative canonical path
    expect(og1.url).toBe(`/u/${QA_SLUG}`);

    // bio empty -> headline description; invalid env scheme -> relative path
    process.env.NEXT_PUBLIC_APP_URL = "javascript:alert(1)";
    mockPublicHappy({ user: makeQaUserRow({ bio: "" }) });
    const m2 = await generateMetadata({ params: Promise.resolve({ username: QA_USERNAME }) });
    expect(m2.description).toBe("Backend Developer · Go & TypeScript");
    expect((m2.openGraph as unknown as Record<string, unknown>).url).toBe(`/u/${QA_SLUG}`);

    // bio + headline empty -> generated default mentioning username
    const cvNoHeadline = makeQaCvData({
      header: { ...makeQaCvData().header, headline: "" },
    });
    mockPublicHappy({ user: makeQaUserRow({ bio: "" }), cvDataJson: cvNoHeadline });
    const m3 = await generateMetadata({ params: Promise.resolve({ username: QA_USERNAME }) });
    expect(m3.description).toContain(`@${QA_USERNAME}`);
    expect(m3.description).toContain("GitFolio AI");
  });

  it("TC-07-08 SSR page selects theme component by stored theme (both branches)", async () => {
    mockPublicHappy({ theme: "MINIMAL_LIGHT" });
    const lightEl = await PublicPortfolioPage({
      params: Promise.resolve({ username: QA_USERNAME }),
    });
    const lightHtml = renderToStaticMarkup(lightEl);
    expect(lightHtml).toContain('data-portfolio-theme="minimal-light"');
    expect(lightHtml).toContain("Verified from GitHub Repositories");
    expect(lightHtml).not.toContain("Verified Tech Stack Matrix");
    expect(lightHtml).not.toContain(HIDDEN_TITLE);

    mockPublicHappy({ theme: "DEVELOPER_DARK" });
    const darkEl = await PublicPortfolioPage({
      params: Promise.resolve({ username: QA_USERNAME }),
    });
    const darkHtml = renderToStaticMarkup(darkEl);
    expect(darkHtml).toContain('data-portfolio-theme="developer-dark"');
    expect(darkHtml).toContain("Verified Tech Stack Matrix");
    expect(darkHtml).not.toContain(`~/u/${QA_SLUG}`);
    expect(darkHtml).not.toContain(HIDDEN_TITLE);
  });
});

// ---------------------------------------------------------------------------
// TC-07-09..11: public CV PDF route (FR-07 req.4 optional public CV download)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: public CV PDF (TC-07-09..11)", () => {
  it("TC-07-09 200 PDF: headers, %PDF, size<=500KB, visible+Vietnamese text, hidden absent, clean telemetry", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mockPublicHappy();
    const res = await getPublicCvPdf(new NextRequest(`http://localhost/ui/${QA_SLUG}/cv.pdf`), {
      params: Promise.resolve({ username: QA_USERNAME }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="GitFolio-CV-${QA_SLUG}.pdf"`
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect(bytes.byteLength).toBeLessThanOrEqual(500 * 1024);
    expect(res.headers.get("content-length")).toBe(String(bytes.byteLength));
    expect(infoSpy).toHaveBeenCalledWith(
      "Generated public portfolio CV PDF",
      expect.objectContaining({ slug: QA_SLUG, visibleProjectsCount: 2 })
    );
    const logged = JSON.stringify(infoSpy.mock.calls);
    expect(logged).not.toContain("mai.tran@example.edu");
    expect(logged).not.toContain(QA_USER_ID);

    if (hasPdftotext()) {
      const text = extractPdfText(bytes);
      expect(text).toContain("QaFolio Analyzer");
      expect(text).toContain("Metrics Link Shortener");
      // ATS template renders the name uppercased; diacritics must survive (cf. BUG-05-01 fix)
      expect(text).toContain("TRẦN THỊ MAI");
      expect(text).toContain("Đại học Bách Khoa");
      expect(text).not.toContain(HIDDEN_TITLE);
      expect(text).not.toContain("secret-lab-xyz");
    }
  });

  it("TC-07-10 404 no-store for blank/missing/showCvDownload=false; page stays published when CV hidden", async () => {
    const blank = await getPublicCvPdf(new NextRequest("http://localhost/u/%20/cv.pdf"), {
      params: Promise.resolve({ username: "   " }),
    });
    expect(blank.status).toBe(404);
    expect(blank.headers.get("cache-control")).toBe("no-store");
    expect((await blank.json()).error).toBe("Portfolio CV not found.");

    portfolioFindFirstMock.mockResolvedValueOnce(null);
    const missing = await getPublicCvPdf(new NextRequest("http://localhost/u/ghost/cv.pdf"), {
      params: Promise.resolve({ username: "ghost-qa" }),
    });
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");

    // Published but CV download disabled -> PDF 404, yet SSR page still 200 without the button
    const hiddenCvRecord = makePublishedRecord({
      user: makeQaUserRow({ socialLinksJson: { showCvDownload: false } }),
    });
    portfolioFindFirstMock.mockResolvedValueOnce(hiddenCvRecord);
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const disabled = await getPublicCvPdf(
      new NextRequest(`http://localhost/u/${QA_SLUG}/cv.pdf`),
      { params: Promise.resolve({ username: QA_USERNAME }) }
    );
    expect(disabled.status).toBe(404);
    expect(disabled.headers.get("cache-control")).toBe("no-store");

    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedRecord({ user: makeQaUserRow({ socialLinksJson: { showCvDownload: false } }) })
    );
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const pageEl = await PublicPortfolioPage({
      params: Promise.resolve({ username: QA_USERNAME }),
    });
    const html = renderToStaticMarkup(pageEl);
    expect(html).toContain('data-portfolio-theme="minimal-light"');
    expect(html).not.toContain("Download CV (PDF)");
    expect(html).not.toContain("/cv.pdf");
  });

  it("TC-07-11 hostile slug cannot inject PDF headers; DB failure is generic 500", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mockPublicHappy({ slug: 'evil"\r\nX-Injected: pwned' });
    const res = await getPublicCvPdf(new NextRequest("http://localhost/u/evil/cv.pdf"), {
      params: Promise.resolve({ username: QA_USERNAME }),
    });
    expect(res.status).toBe(200);
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toMatch(/^attachment; filename="GitFolio-CV-[A-Za-z0-9_-]+\.pdf"$/);
    // The token may appear as inert filename text, but never as a real header line:
    // no colon-space header separator and no CR/LF can break out of the quoted value.
    expect(disposition).not.toContain("X-Injected:");
    expect(disposition).not.toContain("\r");
    expect(disposition).not.toContain("\n");

    portfolioFindFirstMock.mockRejectedValueOnce(new Error("qa postgres socket exploded"));
    const err = await getPublicCvPdf(new NextRequest("http://localhost/u/x/cv.pdf"), {
      params: Promise.resolve({ username: QA_USERNAME }),
    });
    expect(err.status).toBe(500);
    expect(err.headers.get("cache-control")).toBe("no-store");
    const body = await err.json();
    expect(body.error).not.toContain("postgres");
    expect(body.error).not.toContain("qa postgres");
  });
});

// ---------------------------------------------------------------------------
// TC-07-12..14: XSS sanitizers & view-model projection (NFR-04)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: sanitizers & view model (TC-07-12..14)", () => {
  it("TC-07-12 sanitizePublicHttpUrl blocks script/data/vbscript/file/ftp/protocol-relative/control schemes", () => {
    const blocked = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "ftp://example.com/x",
      "//evil.example/phish",
      "\\\\evil.example\\phish",
      "https:evil.example",
      "https://example.com\u0000.evil",
      "https://github.com/user\r\nX-Injected: 1",
      "",
      "   ",
      "not a url",
      "/relative/path",
    ];
    for (const bad of blocked) {
      expect(sanitizePublicHttpUrl(bad), bad).toBeNull();
    }
    expect(sanitizePublicHttpUrl(null)).toBeNull();
    expect(sanitizePublicHttpUrl(undefined)).toBeNull();
    expect(sanitizePublicHttpUrl(42 as unknown as string)).toBeNull();

    expect(sanitizePublicHttpUrl("https://github.com/maitran")).toBe("https://github.com/maitran");
    expect(sanitizePublicHttpUrl("http://example.com/a?b=1")).toBe("http://example.com/a?b=1");
    expect(sanitizePublicHttpUrl("github.com/maitran")).toBe("https://github.com/maitran");
    expect(sanitizePublicHttpUrl("  https://github.com/maitran  ")).toBe(
      "https://github.com/maitran"
    );
    // Host without a dot (bare localhost) is not a public profile link
    expect(sanitizePublicHttpUrl("https://localhost/admin")).toBeNull();
  });

  it("TC-07-13 avatar HTTPS-only, email header-injection-safe, showCvDownload default, initials/flat-skills", () => {
    expect(sanitizePublicAvatarUrl("https://avatars.githubusercontent.com/u/1?v=4")).toBe(
      "https://avatars.githubusercontent.com/u/1?v=4"
    );
    for (const bad of [
      "http://insecure.example/a.png",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "//cdn.example/a.png",
      "javascript:alert(1)",
      "https://nodot/a.png",
      "https://example.com/a.png\r\nX: 1",
      "",
    ]) {
      expect(sanitizePublicAvatarUrl(bad), bad).toBeNull();
    }

    expect(sanitizePublicEmail("mai.tran@example.edu")).toBe("mai.tran@example.edu");
    expect(sanitizePublicEmail("mai+qa@example.edu")).toBe("mai+qa@example.edu");
    for (const bad of [
      "not-an-email",
      "mai@example.edu?subject=evil",
      "mai@example.edu\r\nBcc: victim@example.com",
      "mai@@example.edu",
      "mai @example.edu",
      "<script>@example.edu",
      "a".repeat(181) + "@example.edu",
      "",
    ]) {
      expect(sanitizePublicEmail(bad), bad).toBeNull();
    }

    expect(extractShowCvDownload(undefined)).toBe(true);
    expect(extractShowCvDownload(null)).toBe(true);
    expect(extractShowCvDownload("false")).toBe(true);
    expect(extractShowCvDownload([])).toBe(true);
    expect(extractShowCvDownload({ showCvDownload: "false" })).toBe(true);
    expect(extractShowCvDownload({ showCvDownload: false })).toBe(false);
    expect(extractShowCvDownload({ showCvDownload: true })).toBe(true);

    expect(getDisplayInitials("Trần Thị Mai", QA_USERNAME)).toBe("TM");
    expect(getDisplayInitials("", QA_USERNAME)).toBe("MA");
    expect(getDisplayInitials("  ", "  ")).toBe("GF");
    expect(
      getFlatVerifiedSkills({
        languages: ["Go", "go", " TypeScript "],
        frameworks: ["typescript", "Next.js", ""],
        devopsAndDb: ["Docker", "DOCKER"],
      })
    ).toEqual(["Go", "TypeScript", "Next.js", "Docker"]);
  });

  it("TC-07-14 view model: ordering, fallbacks, NaN/negative stars, slug encoding, no internal ids in HTML", () => {
    const vm = buildPublicPortfolioViewModel({
      slug: "a b/c?d#e",
      theme: "DEVELOPER_DARK",
      profile: {
        username: QA_USERNAME,
        displayName: "Trần Thị Mai",
        avatarUrl: "http://insecure.example/a.png",
        bio: "  QA bio with spaces  ",
        showCvDownload: true,
      },
      cvData: makeQaCvData(),
      projectRepoMeta: {
        repo_qa_a: { stars: Number.NaN, primaryLanguage: "  ", description: "desc A", oneLineSummary: "" },
        repo_qa_b: { stars: -12, primaryLanguage: "TypeScript", description: "desc B", oneLineSummary: "summary B wins" },
      },
    });
    expect(vm.projects.map((p) => p.repositoryId)).toEqual(["repo_qa_a", "repo_qa_b"]);
    expect(vm.projects[0]?.stars).toBe(0);
    expect(vm.projects[0]?.primaryLanguage).toBeNull();
    expect(vm.projects[0]?.summary).toBe("desc A");
    expect(vm.projects[1]?.stars).toBe(0);
    expect(vm.projects[1]?.summary).toBe("summary B wins");
    expect(vm.avatarUrl).toBeNull();
    expect(vm.bio).toBe("QA bio with spaces");
    expect(vm.cvPdfUrl).toBe("/u/a%20b%2Fc%3Fd%23e/cv.pdf");
    expect(Object.keys(vm).sort()).not.toContain("userId");
    expect(Object.keys(vm).sort()).not.toContain("githubId");

    const html = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, { portfolio: vm })
    );
    expect(html).not.toContain(QA_USER_ID);
    expect(html).not.toContain(HIDDEN_TITLE);
    // repositoryId is an internal DB id; it must not be rendered as page text
    expect(html).not.toContain(">repo_qa_a<");
  });
});

// ---------------------------------------------------------------------------
// TC-07-15..17: themes (FR-07 req.1/2, UI screens 06a/06b, 375px contract)
// ---------------------------------------------------------------------------

function makeHostileVm(overrides: Partial<PublicPortfolioViewModel> = {}): PublicPortfolioViewModel {
  return {
    slug: QA_SLUG,
    username: QA_USERNAME,
    displayName: "Trần Thị Mai",
    headline: "Full-Stack Developer",
    bio: "Safe text <script>alert(1)</script>",
    avatarUrl: "javascript:alert('avatar')",
    githubUrl: "javascript:alert('gh')",
    linkedinUrl: "data:text/html,<script>alert(1)</script>",
    email: "mai@example.edu?subject=injected",
    theme: "MINIMAL_LIGHT",
    showCvDownload: false,
    cvPdfUrl: "/u/maitran/cv.pdf",
    skills: { languages: ["Go"], frameworks: [], devopsAndDb: [] },
    projects: [
      {
        repositoryId: "repo_hostile",
        fullName: "maitran/safe-app",
        title: "Safe \"App\" <b>bold</b>",
        repoUrl: "JaVaScRiPt:alert('repo')",
        summary: "Clean app",
        primaryLanguage: "Go",
        stars: 3,
        techStack: ["Go"],
        highlights: ["Built securely <img onerror=alert(1)>"],
      },
    ],
    ...overrides,
  };
}

describe("TASK-07 QA: dual themes & responsive contract (TC-07-15..17)", () => {
  it("TC-07-15 both themes strip hostile URLs, escape text, hide CV button when disabled, initials fallback", () => {
    const light = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, { portfolio: makeHostileVm() })
    );
    const dark = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, { portfolio: makeHostileVm({ theme: "DEVELOPER_DARK" }) })
    );
    for (const html of [light, dark]) {
      expect(html).not.toContain("javascript:");
      expect(html.toLowerCase()).not.toContain("javascript:");
      expect(html).not.toContain("data:text/html");
      expect(html).not.toContain("mailto:");
      expect(html).not.toContain("Download CV (PDF)");
      expect(html).not.toContain("/cv.pdf");
      expect(html).not.toContain("<script>alert(1)</script>");
      expect(html).not.toContain("<img onerror");
      expect(html).not.toContain("cdn.tailwindcss.com");
      expect(html).not.toContain("material-symbols-outlined");
      // Avatar rejected -> initials fallback rendered
      expect(html).toContain("TM");
      // Hostile title text is escaped, not injected as markup
      expect(html).not.toContain("<b>bold</b>");
    }
  });

  it("TC-07-16 theme content: avatar img, safe external links, mailto, tech sections, empty states", () => {
    const vm = buildPublicPortfolioViewModel({
      slug: QA_SLUG,
      theme: "MINIMAL_LIGHT",
      profile: {
        username: QA_USERNAME,
        displayName: "Trần Thị Mai",
        avatarUrl: "https://avatars.githubusercontent.com/u/424242?v=4",
        bio: "Resilient services bio.",
        showCvDownload: true,
      },
      cvData: makeQaCvData(),
      projectRepoMeta: {},
    });
    const light = renderToStaticMarkup(React.createElement(MinimalLightTheme, { portfolio: vm }));
    expect(light).toContain("avatars.githubusercontent.com");
    expect(light).toContain("Verified from GitHub Repositories");
    expect(light).toContain("Featured Projects");
    expect(light).toContain("Generated &amp; verified via GitFolio AI");
    expect(light).toContain("minimal-light");
    expect(light).toContain("Download CV (PDF)");
    expect(light).toContain(`href="/u/${QA_SLUG}/cv.pdf"`);
    expect(light).toContain('href="mailto:mai.tran@example.edu"');
    expect(light).toContain('href="https://github.com/maitran"');
    expect(light).toContain('rel="noopener noreferrer"');
    expect(light).toContain('target="_blank"');
    expect(light).not.toContain(HIDDEN_TITLE);

    const darkVm: PublicPortfolioViewModel = { ...vm, theme: "DEVELOPER_DARK" };
    const dark = renderToStaticMarkup(React.createElement(DeveloperDarkTheme, { portfolio: darkVm }));
    expect(dark).toContain("Verified Tech Stack Matrix");
    expect(dark).toContain("Programming Languages");
    expect(dark).toContain("Frameworks &amp; Libraries");
    expect(dark).toContain("Databases, Infrastructure &amp; Tools");
    expect(dark).toContain("Open to Internship / Fresher Roles");
    expect(dark).toContain("Featured Projects Showcase");
    expect(dark).toContain("Source Code");
    expect(dark).toContain("hover:border-electric-indigo");
    expect(dark).toContain("developer-dark");

    const emptyVm: PublicPortfolioViewModel = {
      ...vm,
      skills: { languages: [], frameworks: [], devopsAndDb: [] },
      projects: [],
    };
    const emptyLight = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, { portfolio: emptyVm })
    );
    expect(emptyLight).toContain("No featured repositories selected yet.");
    expect(emptyLight).not.toContain("Verified from GitHub Repositories");
    const emptyDark = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, { portfolio: { ...emptyVm, theme: "DEVELOPER_DARK" } })
    );
    expect(emptyDark).toContain("No featured repositories selected yet.");
    expect(emptyDark).not.toContain("Verified Tech Stack Matrix");
  });

  it("TC-07-17 responsive classes: overflow guards, break-words, 2-col grids desktop, single-col forced mobile", () => {
    const vm = buildPublicPortfolioViewModel({
      slug: QA_SLUG,
      theme: "MINIMAL_LIGHT",
      profile: {
        username: QA_USERNAME,
        displayName: "A".repeat(80),
        avatarUrl: null,
        bio: "word ".repeat(40),
        showCvDownload: true,
      },
      cvData: makeQaCvData(),
      projectRepoMeta: {},
    });
    const light = renderToStaticMarkup(React.createElement(MinimalLightTheme, { portfolio: vm }));
    const dark = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, { portfolio: { ...vm, theme: "DEVELOPER_DARK" } })
    );
    for (const html of [light, dark]) {
      expect(html).toContain("overflow-x-hidden");
      expect(html).toContain("break-words");
      expect(html).toContain("min-w-0");
      expect(html).toContain("md:grid-cols-2");
    }
    expect(dark).toContain("md:grid-cols-3");

    const lightMobile = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, { portfolio: vm, embedded: true, forceSingleColumn: true })
    );
    expect(lightMobile).not.toContain("md:grid-cols-2");
    expect(lightMobile).toContain("grid-cols-1");
    // Embedded preview must not force full-screen height
    expect(lightMobile).not.toContain("min-h-screen");
    const darkMobile = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, {
        portfolio: { ...vm, theme: "DEVELOPER_DARK" },
        embedded: true,
        forceSingleColumn: true,
      })
    );
    expect(darkMobile).not.toContain("md:grid-cols-3");
    expect(darkMobile).not.toContain("min-h-screen");
  });
});

// ---------------------------------------------------------------------------
// TC-07-18..21: editor (FR-07 req.2/3, screen 05, DIAGRAM Diagram 5B)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: portfolio editor UI (TC-07-18..21)", () => {
  function renderEditor(opts: {
    status?: "DRAFT" | "PUBLISHED";
    theme?: "MINIMAL_LIGHT" | "DEVELOPER_DARK";
    cvData?: CvData;
    showCvDownload?: boolean;
    analyzedRepoCount?: number;
  }) {
    const cvData = opts.cvData ?? makeQaCvData();
    return renderToStaticMarkup(
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: {
          id: "port_qa_1",
          userId: "user_qa_1",
          slug: QA_SLUG,
          theme: opts.theme ?? "MINIMAL_LIGHT",
          status: opts.status ?? "DRAFT",
          cvDataJson: cvData,
          publishedAt: opts.status === "PUBLISHED" ? NOW.toISOString() : null,
          updatedAt: NOW.toISOString(),
        },
        initialCvData: cvData,
        initialProfile: {
          username: QA_USERNAME,
          displayName: "Trần Thị Mai",
          avatarUrl: "https://avatars.githubusercontent.com/u/424242?v=4",
          bio: "Original QA bio",
          showCvDownload: opts.showCvDownload ?? true,
        },
        projectRepoMeta: {
          repo_qa_a: { stars: 42, primaryLanguage: "Go", description: "d", oneLineSummary: "s" },
        },
        analyzedRepoCount: opts.analyzedRepoCount ?? 2,
        appBaseUrl: "https://gitfolio-qa.example.com",
      })
    );
  }

  it("TC-07-18 DRAFT editor: switch off, no public href, theme/viewport controls, maxlengths, project toggles", () => {
    const html = renderEditor({ status: "DRAFT" });
    expect(html).toContain("Public Portfolio Editor");
    expect(html).toContain(`gitfolio-qa.example.com/u/${QA_SLUG}`);
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain(">Draft<");
    expect(html).not.toContain(`href="/u/${QA_SLUG}"`);
    expect(html).toContain("Minimal Light");
    expect(html).toContain("Developer Dark");
    expect(html).toContain('aria-label="Desktop preview"');
    expect(html).toContain('aria-label="Mobile preview"');
    expect(html).toContain('data-preview-viewport="desktop"');
    expect(html).toContain("1280px");
    expect(html).toContain("Save Changes");
    expect(html).toContain('data-portfolio-theme="minimal-light"');
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("cdn.tailwindcss.com");
    expect(html).not.toContain("material-symbols-outlined");
    // Length guards must mirror server Zod maxima (headline 180 / bio 500 / linkedin 300)
    // React SSR spells the attribute `maxLength` (camelCase in static markup)
    expect(html).toContain('maxLength="180"');
    expect(html).toContain('maxLength="500"');
    expect(html).toContain('maxLength="300"');
    // Visible-project count in the shuffled fixture: 2 shown of 3
    expect(html).toContain("2 / 3 shown");
    // First project (array order) cannot move up; checkboxes reflect visible flags
    const sorted = [...makeQaCvData().projects];
    const moveUpFirst = tagContaining(html, `aria-label="Move ${sorted[0]!.fullName} up"`);
    expect(moveUpFirst).toContain("disabled");
    const hiddenToggle = tagContaining(html, `aria-label="Show ${HIDDEN_FULLNAME}"`);
    expect(hiddenToggle).not.toContain("checked");
    const visibleToggle = tagContaining(html, `aria-label="Show maitran/qafolio"`);
    expect(visibleToggle).toContain("checked");
  });

  it("TC-07-19 PUBLISHED editor: switch on, Published badge, public-page link enabled", () => {
    const html = renderEditor({ status: "PUBLISHED", theme: "DEVELOPER_DARK" });
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain(">Published<");
    expect(html).toContain(`href="/u/${QA_SLUG}"`);
    expect(html).toContain('aria-label="Open public portfolio in new tab"');
    expect(html).toContain('data-portfolio-theme="developer-dark"');
  });

  it("TC-07-20 empty-projects editor: guidance + dashboard link, live preview empty state", () => {
    const emptyCv = makeQaCvData({ projects: [] });
    const html = renderEditor({ cvData: emptyCv, analyzedRepoCount: 0 });
    expect(html).toContain("No analyzed repositories yet");
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain("No featured repositories selected yet.");
    expect(html).toContain("0 / 0 shown");
  });

  it("TC-07-21 dashboard portfolio page: unauthenticated redirects to /, authenticated renders editor", async () => {
    authMock.mockResolvedValueOnce(null);
    await expect(PortfolioEditorPage()).rejects.toThrow("NEXT_REDIRECT:/");

    authMock.mockResolvedValueOnce({
      user: { id: "user_qa_1", username: QA_USERNAME },
      expires: "2026-12-31T00:00:00.000Z",
    });
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const element = await PortfolioEditorPage();
    const html = renderToStaticMarkup(element);
    expect(html).toContain("Public Portfolio Editor");
    expect(html).not.toContain("<aside");
  });
});

// ---------------------------------------------------------------------------
// TC-07-22..26: PUT/GET /api/portfolio auth, Zod, publish guard (FR-04-style 401/400)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: /api/portfolio route (TC-07-22..26)", () => {
  it("TC-07-22 unauthenticated GET and PUT return 401 without touching the service", async () => {
    requireAuthSessionMock.mockResolvedValue({
      session: null,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    });
    const getRes = await getPortfolioRoute();
    expect(getRes.status).toBe(401);

    const putRes = await putPortfolioRoute(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: "DEVELOPER_DARK" }),
      })
    );
    expect(putRes.status).toBe(401);
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-07-23 malformed/invalid PUT payloads return 400 with zero service DB access", async () => {
    mockAuthedSession();
    const cases: Array<{ name: string; init: { method: string; body: string } }> = [
      { name: "not-json", init: { method: "PUT", body: "not-json{{{" } },
      { name: "empty-object", init: { method: "PUT", body: "{}" } },
      {
        name: "unknown-field",
        init: { method: "PUT", body: JSON.stringify({ theme: "MINIMAL_LIGHT", isAdmin: true }) },
      },
      {
        name: "bad-theme",
        init: { method: "PUT", body: JSON.stringify({ theme: "NEON" }) },
      },
      {
        name: "bad-status-lowercase",
        init: { method: "PUT", body: JSON.stringify({ status: "published" }) },
      },
      {
        name: "bio-501",
        init: { method: "PUT", body: JSON.stringify({ bio: "x".repeat(501) }) },
      },
      {
        name: "showCv-string",
        init: { method: "PUT", body: JSON.stringify({ showCvDownload: "yes" }) },
      },
      {
        name: "linkedin-javascript-scheme",
        init: {
          method: "PUT",
          body: JSON.stringify({
            cvDataJson: {
              ...makeQaCvData(),
              header: { ...makeQaCvData().header, linkedinUrl: "javascript:alert(1)" },
            },
          }),
        },
      },
    ];
    for (const c of cases) {
      const res = await putPortfolioRoute(
        new NextRequest("http://localhost/api/portfolio", c.init)
      );
      expect(res.status, c.name).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();

    // Zod issues are returned over HTTP (client surfacing is probed separately in TC-07-31)
    const res = await putPortfolioRoute(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ bio: "x".repeat(501) }),
      })
    );
    const body = (await res.json()) as { issues?: Array<{ path: string }> };
    expect(Array.isArray(body.issues)).toBe(true);
    expect(body.issues!.some((i) => i.path.includes("bio"))).toBe(true);
  });

  it("TC-07-24 valid PUT persists theme/status/bio/showCvDownload and preserves other socialLinks keys", async () => {
    mockAuthedSession();
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    userUpdateMock.mockResolvedValueOnce({});
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
      cvDataJson: makeQaCvData(),
      publishedAt: NOW,
      updatedAt: NOW,
    });
    const res = await putPortfolioRoute(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({
          theme: "DEVELOPER_DARK",
          status: "PUBLISHED",
          bio: "  Updated QA bio  ",
          showCvDownload: false,
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json.portfolio.theme).toBe("DEVELOPER_DARK");
    expect(json.portfolio.status).toBe("PUBLISHED");
    expect(json.portfolio.publishedAt).toBe(NOW.toISOString());
    expect(json.profile.bio).toBe("Updated QA bio");
    expect(json.profile.showCvDownload).toBe(false);
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: "user_qa_1" },
      data: {
        bio: "Updated QA bio",
        socialLinksJson: {
          linkedinUrl: "https://linkedin.com/in/maitran",
          showCvDownload: false,
          customKeepMe: "preserve-me",
        },
      },
    });
  });

  it("TC-07-25 publish guard: 0 visible projects -> 400 (route) / PortfolioValidationError, zero mutations", async () => {
    const noVisible = makeQaCvData({
      projects: makeQaCvData().projects.map((p) => ({ ...p, visible: false })),
    });
    // Route level
    mockAuthedSession();
    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: noVisible });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const res = await putPortfolioRoute(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ status: "PUBLISHED", bio: "must not persist" }),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(String(body.error)).toContain("at least one visible project");
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();

    // Service level (independent repeat with fresh mocks)
    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: noVisible });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    await expect(
      updateUserPortfolio("user_qa_1", { status: "PUBLISHED", bio: "must not persist" }, NOW)
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-07-26 hiding the last visible project while PUBLISHED is also blocked (status inherited)", async () => {
    const allHidden = makeQaCvData({
      projects: makeQaCvData().projects.map((p) => ({ ...p, visible: false })),
    });
    mockExistingUserAndPortfolio({ status: "PUBLISHED", publishedAt: OLD_PUBLISHED_AT });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    await expect(
      updateUserPortfolio(
        "user_qa_1",
        { cvDataJson: allHidden, bio: "must not persist either" },
        NOW
      )
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// TC-07-27..28: state transitions & profile semantics (DIAGRAM 5B, FR-07)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: state transitions & profile semantics (TC-07-27..28)", () => {
  it("TC-07-27 unpublish clears publishedAt; first publish stamps now; re-save while published preserves stamp", async () => {
    // Unpublish
    mockExistingUserAndPortfolio({ status: "PUBLISHED", publishedAt: OLD_PUBLISHED_AT });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: makeQaCvData(),
      publishedAt: null,
      updatedAt: NOW,
    });
    await updateUserPortfolio("user_qa_1", { status: "DRAFT" }, NOW);
    expect(portfolioUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "DRAFT", publishedAt: null }),
      })
    );

    // First publish stamps the injected now
    mockExistingUserAndPortfolio({ status: "DRAFT", publishedAt: null });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "MINIMAL_LIGHT",
      status: "PUBLISHED",
      cvDataJson: makeQaCvData(),
      publishedAt: NOW,
      updatedAt: NOW,
    });
    await updateUserPortfolio("user_qa_1", { status: "PUBLISHED" }, NOW);
    expect(portfolioUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "PUBLISHED", publishedAt: NOW }),
      })
    );

    // Edit while already published (no status field) preserves the original stamp
    mockExistingUserAndPortfolio({ status: "PUBLISHED", publishedAt: OLD_PUBLISHED_AT });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
      cvDataJson: makeQaCvData(),
      publishedAt: OLD_PUBLISHED_AT,
      updatedAt: NOW,
    });
    await updateUserPortfolio("user_qa_1", { theme: "DEVELOPER_DARK" }, NOW);
    expect(portfolioUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "PUBLISHED", publishedAt: OLD_PUBLISHED_AT }),
      })
    );
  });

  it("TC-07-28 omitted bio/showCvDownload preserve existing values (no user.update); whitespace bio clears", async () => {
    // Theme-only change: user record untouched, profile echoes stored values
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "DEVELOPER_DARK",
      status: "DRAFT",
      cvDataJson: makeQaCvData(),
      publishedAt: null,
      updatedAt: NOW,
    });
    const themed = await updateUserPortfolio("user_qa_1", { theme: "DEVELOPER_DARK" }, NOW);
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(themed.profile.bio).toBe("Original QA bio");
    expect(themed.profile.showCvDownload).toBe(true);

    // Whitespace-only bio clears to "" (trim semantics) and is persisted
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    userUpdateMock.mockResolvedValueOnce({});
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: makeQaCvData(),
      publishedAt: null,
      updatedAt: NOW,
    });
    const cleared = await updateUserPortfolio("user_qa_1", { bio: "   " }, NOW);
    expect(cleared.profile.bio).toBe("");
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: "user_qa_1" },
      data: { bio: "" },
    });

    // Schema boundary: exactly 500 chars accepted
    expect(portfolioUpdateInputSchema.safeParse({ bio: "y".repeat(500) }).success).toBe(true);
    expect(portfolioUpdateInputSchema.safeParse({ bio: "y".repeat(501) }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// TC-07-29..30: ownership regression (BUG-05-07 carryover) through TASK-07 save path
// ---------------------------------------------------------------------------

describe("TASK-07 QA: ownership on editor save path (TC-07-29..30)", () => {
  it("TC-07-29 ghost repositoryId rejected when user owns synced repos (no persistence)", async () => {
    const ghost = makeQaCvData({
      projects: [
        { ...makeQaCvData().projects[2]!, repositoryId: "repo_qa_ghost_owned_case" },
      ],
    });
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    await expect(
      updateUserPortfolio("user_qa_1", { cvDataJson: ghost, bio: "must not persist" }, NOW)
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-07-30 zero synced rows: previously-saved ids still editable, new ghost ids rejected", async () => {
    // Kept-id edit succeeds at zero synced rows (continuity after repo-row deletion)
    const edited = makeQaCvData();
    edited.projects = edited.projects.map((p) =>
      p.repositoryId === "repo_qa_a" ? { ...p, title: "QaFolio Analyzer v2" } : p
    );
    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: makeQaCvData() });
    repositoryFindManyMock.mockResolvedValueOnce([]);
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1",
      userId: "user_qa_1",
      slug: QA_SLUG,
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: edited,
      publishedAt: null,
      updatedAt: NOW,
    });
    const kept = await updateUserPortfolio("user_qa_1", { cvDataJson: edited }, NOW);
    expect(kept.cvData.projects[0]?.title).toBe("QaFolio Analyzer v2");
    expect(portfolioUpdateMock).toHaveBeenCalledTimes(1);

    // Ghost-only addition at zero synced rows is rejected wholesale
    const ghost = makeQaCvData({
      projects: [
        { ...makeQaCvData().projects[2]!, repositoryId: "repo_qa_ghost_when_no_repos" },
      ],
    });
    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: makeQaCvData() });
    repositoryFindManyMock.mockResolvedValueOnce([]);
    await expect(
      updateUserPortfolio("user_qa_1", { cvDataJson: ghost }, NOW)
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(portfolioUpdateMock).toHaveBeenCalledTimes(1); // unchanged from the kept-id success
  });
});

// ---------------------------------------------------------------------------
// TC-07-31..33: direct-service defense-in-depth & client error surfacing
// (service is exported and already runtime-checks bio/showCvDownload; the HTTP
//  route Zod is not the only caller contract — mirrors BUG-06-02 precedent)
// ---------------------------------------------------------------------------

describe("TASK-07 QA: direct-service validation probes (TC-07-31..33)", () => {
  it("TC-07-31 (BUG-07-02 FIXED): direct invalid theme enum rejected with PortfolioValidationError before any DB access", async () => {
    const invalid = { theme: "NEON_THEME" } as unknown as PortfolioUpdateInput;
    // Fix 14da0df: portfolioUpdateInputSchema.safeParse at service entry.
    // No DB mocks are queued on purpose: validation must precede every DB read.
    const err = await updateUserPortfolio("user_qa_1", invalid, NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PortfolioValidationError);
    expect((err as Error).message).toContain("theme");
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(portfolioFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-07-32 (BUG-07-02 FIXED): direct invalid status enum rejected pre-mutation; bio never persists", async () => {
    const invalid = { status: "ARCHIVED", bio: "must not persist" } as unknown as PortfolioUpdateInput;
    const err = await updateUserPortfolio("user_qa_1", invalid, NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PortfolioValidationError);
    expect((err as Error).message).toContain("status");
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-07-33 (BUG-07-02 FIXED): malformed cvDataJson is classified PortfolioValidationError, not raw TypeError", async () => {
    const malformed = {
      cvDataJson: { header: { fullName: "x" }, projects: "not-an-array" },
    } as unknown as PortfolioUpdateInput;
    const err = await updateUserPortfolio("user_qa_1", malformed, NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PortfolioValidationError);
    expect(err).not.toBeInstanceOf(TypeError);
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });
});

describe("TASK-07 QA: editor client error surfacing (TC-07-34)", () => {
  it("TC-07-34 (BUG-07-03 FIXED): PortfolioEditorClient surfaces per-field Zod issues via formatPortfolioSaveError", () => {
    // Behavioral: the exported helper formatPortfolioSaveError (fix 14da0df) must
    // render `path: message` for every issue in a 400 {error, issues[]} payload
    // (shape produced by PUT /api/portfolio, TC-07-23), and persistPortfolio must
    // actually route its error banner through that helper (source wiring check,
    // since the fetch path cannot run headlessly without a DOM).
    const formatted = formatPortfolioSaveError({
      error: "Invalid portfolio payload.",
      issues: [
        {
          path: "cvDataJson.header.linkedinUrl",
          message: "LinkedIn URL must be empty or a valid HTTP(S) URL.",
        },
      ],
    });
    expect(formatted).toBe(
      "Invalid portfolio payload. (cvDataJson.header.linkedinUrl: LinkedIn URL must be empty or a valid HTTP(S) URL.)"
    );
    expect(formatPortfolioSaveError({ error: "Generic error", issues: [] })).toBe("Generic error");
    expect(formatPortfolioSaveError(null)).toBe(
      "Could not save portfolio settings. Please verify your inputs."
    );

    const source = readFileSync(
      path.join(process.cwd(), "src/components/portfolio/PortfolioEditorClient.tsx"),
      "utf8"
    );
    expect(source).toContain("issues");
    expect(source).toContain("formatPortfolioSaveError(payload)");
    expect(source).toContain("Please verify your inputs");
  });
});

// ---------------------------------------------------------------------------
// TC-07-35: hydration regression + schema/watchlist guards
// ---------------------------------------------------------------------------

describe("TASK-07 QA: hydration & platform guards (TC-07-35..36)", () => {
  it("TC-07-35 getOrHydrateUserPortfolio returns profile + projectRepoMeta; empty stored CV auto-hydrates", async () => {
    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: makeQaCvData() });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const hydrated = await getOrHydrateUserPortfolio("user_qa_1");
    expect(hydrated.profile.username).toBe(QA_USERNAME);
    expect(hydrated.profile.bio).toBe("Original QA bio");
    expect(hydrated.profile.showCvDownload).toBe(true);
    expect(hydrated.projectRepoMeta["repo_qa_a"]?.stars).toBe(42);
    expect(hydrated.projectRepoMeta["repo_qa_a"]?.oneLineSummary).toBe("QA one-line summary alpha.");
    expect(hydrated.isAutoHydrated).toBe(false);

    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: {} });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const auto = await getOrHydrateUserPortfolio("user_qa_1");
    expect(auto.isAutoHydrated).toBe(true);
    expect(auto.cvData.projects.map((p) => p.title)).toContain("QaFolio Analyzer");
  });

  it("TC-07-36 schema/watchlist: Portfolio model intact, pinned majors, >=75% gate, no headless-PDF/local-LLM deps", () => {
    const schema = readFileSync(path.join(process.cwd(), "prisma/schema.prisma"), "utf8");
    expect(schema).toContain("enum PortfolioTheme");
    expect(schema).toContain("MINIMAL_LIGHT");
    expect(schema).toContain("DEVELOPER_DARK");
    expect(schema).toContain("enum PortfolioStatus");
    expect(schema).toMatch(/slug\s+String\s+@unique/);
    expect(schema).toMatch(/userId\s+String\s+@unique/);
    expect(schema).toMatch(/cvDataJson\s+Json/);
    expect(schema).toMatch(/publishedAt\s+DateTime\?/);

    const pkg = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(allDeps["next"]).toMatch(/15\.5/);
    expect(allDeps["prisma"]).toMatch(/6\.19/);
    expect(allDeps["tailwindcss"]).toMatch(/3\.4/);
    expect(allDeps["ai"]).toMatch(/7\.1\.1/);
    expect(allDeps["zod"]).toMatch(/4\.6\.7/);
    expect(allDeps["next-auth"]).toContain("beta.32");
    expect(allDeps["puppeteer"]).toBeUndefined();
    expect(allDeps["playwright"]).toBeUndefined();
    expect(allDeps["ollama"]).toBeUndefined();

    const vitestConfig = readFileSync(path.join(process.cwd(), "vitest.config.ts"), "utf8");
    expect(vitestConfig).toContain("lines: 75");
    expect(vitestConfig).toContain("src/app/u/**/route.ts");
  });

  it("TC-07-37 public routes are force-dynamic nodejs SSR (DRAFT<->PUBLISHED takes effect immediately)", () => {
    const page = readFileSync(
      path.join(process.cwd(), "src/app/u/[username]/page.tsx"),
      "utf8"
    );
    expect(page).toContain('export const dynamic = "force-dynamic"');
    expect(page).toContain("notFound()");
    expect(page).toContain("generateMetadata");
    const pdfRoute = readFileSync(
      path.join(process.cwd(), "src/app/u/[username]/cv.pdf/route.ts"),
      "utf8"
    );
    expect(pdfRoute).toContain('export const runtime = "nodejs"');
    expect(pdfRoute).toContain('export const dynamic = "force-dynamic"');
    const editorPage = readFileSync(
      path.join(process.cwd(), "src/app/dashboard/portfolio/page.tsx"),
      "utf8"
    );
    expect(editorPage).toContain('export const dynamic = "force-dynamic"');
    expect(editorPage).not.toContain("<aside");
    expect(editorPage).not.toContain("DashboardSidebar");
  });
});

// ---------------------------------------------------------------------------
// Retest Update #1 probes (fix commit 14da0df): TC-07-42..45
// Independent adversarial cases beyond the coding agent's regression tests.
// ---------------------------------------------------------------------------

describe("TASK-07 QA Retest #1: direct-service validation matrix (TC-07-42)", () => {
  it("TC-07-42 every malformed direct payload -> PortfolioValidationError with zero DB access", async () => {
    const cases: Array<{ name: string; input: unknown }> = [
      { name: "empty-object", input: {} },
      { name: "null-input", input: null },
      { name: "string-input", input: "theme=dark" },
      { name: "array-input", input: [] },
      { name: "resetFromAi-false-alone", input: { resetFromAi: false } },
      { name: "unknown-strict-field", input: { theme: "MINIMAL_LIGHT", isAdmin: true } },
      { name: "bio-501", input: { bio: "x".repeat(501) } },
      { name: "bio-number", input: { bio: 42 } },
      { name: "showCv-string", input: { showCvDownload: "yes" } },
      { name: "showCv-number", input: { showCvDownload: 1 } },
      { name: "theme-null", input: { theme: null } },
      { name: "theme-lowercase", input: { theme: "developer-dark" } },
      { name: "status-lowercase", input: { status: "published" } },
      { name: "status-archived", input: { status: "ARCHIVED" } },
      { name: "cvDataJson-null", input: { cvDataJson: null } },
      { name: "cvDataJson-projects-null", input: { cvDataJson: { projects: null } } },
      {
        name: "cvDataJson-linkedin-javascript",
        input: {
          cvDataJson: {
            ...makeQaCvData(),
            header: { ...makeQaCvData().header, linkedinUrl: "javascript:alert(1)" },
          },
        },
      },
    ];
    for (const c of cases) {
      const err = await updateUserPortfolio(
        "user_qa_1",
        c.input as PortfolioUpdateInput,
        NOW
      ).catch((e: unknown) => e);
      expect(err, c.name).toBeInstanceOf(PortfolioValidationError);
      expect(err, c.name).not.toBeInstanceOf(TypeError);
      expect((err as Error).message.length, c.name).toBeGreaterThan(0);
    }
    // Validation is at service entry (fix 14da0df): no DB read or write at all.
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(portfolioFindUniqueMock).not.toHaveBeenCalled();
    expect(repositoryFindManyMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
    expect(portfolioCreateMock).not.toHaveBeenCalled();
  });
});

describe("TASK-07 QA Retest #1: valid inputs still work through the safeParse gate (TC-07-43)", () => {
  it("TC-07-43 trimmed/whitespace bio, explicit-undefined fields, valid cvDataJson edit, showCvDownload:false", async () => {
    // (a) Spaced bio: schema trim + service trim persist the trimmed value.
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    userUpdateMock.mockResolvedValueOnce({});
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1", userId: "user_qa_1", slug: QA_SLUG,
      theme: "MINIMAL_LIGHT", status: "DRAFT", cvDataJson: makeQaCvData(),
      publishedAt: null, updatedAt: NOW,
    });
    const spaced = await updateUserPortfolio("user_qa_1", { bio: "  spaced QA bio  " }, NOW);
    expect(spaced.profile.bio).toBe("spaced QA bio");
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: "user_qa_1" },
      data: { bio: "spaced QA bio" },
    });

    // (b) Whitespace-only bio: schema trims to "" but the field stays DEFINED,
    // so the user record is still updated (clearing) rather than preserving.
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    userUpdateMock.mockResolvedValueOnce({});
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1", userId: "user_qa_1", slug: QA_SLUG,
      theme: "MINIMAL_LIGHT", status: "DRAFT", cvDataJson: makeQaCvData(),
      publishedAt: null, updatedAt: NOW,
    });
    const cleared = await updateUserPortfolio("user_qa_1", { bio: "   " }, NOW);
    expect(cleared.profile.bio).toBe("");
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: "user_qa_1" },
      data: { bio: "" },
    });

    // (c) Explicit undefined optional fields behave like omitted fields:
    // theme-only change, no user.update, stored bio/showCvDownload preserved.
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1", userId: "user_qa_1", slug: QA_SLUG,
      theme: "DEVELOPER_DARK", status: "DRAFT", cvDataJson: makeQaCvData(),
      publishedAt: null, updatedAt: NOW,
    });
    const themed = await updateUserPortfolio(
      "user_qa_1",
      { theme: "DEVELOPER_DARK", bio: undefined, showCvDownload: undefined },
      NOW
    );
    expect(themed.profile.bio).toBe("Original QA bio");
    expect(themed.profile.showCvDownload).toBe(true);
    expect(userUpdateMock).toHaveBeenCalledTimes(2); // only (a) and (b) above

    // (d) Valid cvDataJson edit (kept owned ids) persists through validatedInput.
    const edited = makeQaCvData();
    edited.projects = edited.projects.map((p) =>
      p.repositoryId === "repo_qa_a" ? { ...p, title: "QaFolio Analyzer v2" } : p
    );
    mockExistingUserAndPortfolio({ status: "DRAFT", cvDataJson: makeQaCvData() });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1", userId: "user_qa_1", slug: QA_SLUG,
      theme: "MINIMAL_LIGHT", status: "DRAFT", cvDataJson: edited,
      publishedAt: null, updatedAt: NOW,
    });
    const saved = await updateUserPortfolio("user_qa_1", { cvDataJson: edited }, NOW);
    expect(saved.cvData.projects.some((p) => p.title === "QaFolio Analyzer v2")).toBe(true);
    expect(portfolioUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cvDataJson: expect.objectContaining({
            projects: expect.arrayContaining([
              expect.objectContaining({ title: "QaFolio Analyzer v2" }),
            ]),
          }),
        }),
      })
    );

    // (e) showCvDownload:false valid direct save merges socialLinks, preserving keys.
    mockExistingUserAndPortfolio({ status: "DRAFT" });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    userUpdateMock.mockResolvedValueOnce({});
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_qa_1", userId: "user_qa_1", slug: QA_SLUG,
      theme: "MINIMAL_LIGHT", status: "DRAFT", cvDataJson: makeQaCvData(),
      publishedAt: null, updatedAt: NOW,
    });
    const hidden = await updateUserPortfolio("user_qa_1", { showCvDownload: false }, NOW);
    expect(hidden.profile.showCvDownload).toBe(false);
    expect(userUpdateMock).toHaveBeenLastCalledWith({
      where: { id: "user_qa_1" },
      data: {
        socialLinksJson: {
          linkedinUrl: "https://linkedin.com/in/maitran",
          showCvDownload: false,
          customKeepMe: "preserve-me",
        },
      },
    });
  });
});

describe("TASK-07 QA Retest #1: formatPortfolioSaveError adversarial + real route issues (TC-07-44)", () => {
  it("TC-07-44 helper edge cases never crash and never drop a usable issue", async () => {
    const asPayload = (v: unknown) =>
      v as unknown as Parameters<typeof formatPortfolioSaveError>[0];
    const DEFAULT = "Could not save portfolio settings. Please verify your inputs.";

    expect(formatPortfolioSaveError(asPayload(undefined))).toBe(DEFAULT);
    expect(formatPortfolioSaveError(asPayload({}))).toBe(DEFAULT);
    expect(formatPortfolioSaveError(asPayload({ error: "   " }))).toBe(DEFAULT);
    // Blank error falls back to default base, but issues still surface.
    expect(
      formatPortfolioSaveError({ error: "   ", issues: [{ path: "bio", message: "Too long." }] })
    ).toBe(`${DEFAULT} (bio: Too long.)`);
    // Message-only issue.
    expect(formatPortfolioSaveError({ error: "E", issues: [{ message: "only message" }] })).toBe(
      "E (only message)"
    );
    // Path-only / blank-message issues are omitted -> base only.
    expect(formatPortfolioSaveError({ error: "E", issues: [{ path: "bio" }] })).toBe("E");
    expect(formatPortfolioSaveError({ error: "E", issues: [{ path: "bio", message: "  " }] })).toBe("E");
    // Whitespace around path/message is trimmed.
    expect(
      formatPortfolioSaveError({ error: "E", issues: [{ path: "  bio  ", message: "  Msg  " }] })
    ).toBe("E (bio: Msg)");
    // Multiple issues joined with "; ".
    expect(
      formatPortfolioSaveError({
        error: "E",
        issues: [
          { path: "a", message: "m1" },
          { path: "b", message: "m2" },
        ],
      })
    ).toBe("E (a: m1; b: m2)");
    // Non-array issues payload is ignored safely.
    expect(formatPortfolioSaveError(asPayload({ error: "E", issues: "nope" }))).toBe("E");
    // Hostile entries (null, non-string fields) are skipped without throwing.
    expect(
      formatPortfolioSaveError(
        asPayload({
          error: "E",
          issues: [null, { path: 123, message: 456 }, { path: "x", message: "valid" }],
        })
      )
    ).toBe("E (x: valid)");

    // Integration: feed the REAL 400 body from PUT /api/portfolio (invalid
    // LinkedIn URL in cvDataJson) through the helper the editor banner uses.
    mockAuthedSession();
    const res = await putPortfolioRoute(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({
          cvDataJson: {
            ...makeQaCvData(),
            header: { ...makeQaCvData().header, linkedinUrl: "javascript:alert(1)" },
          },
        }),
      })
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      error: string;
      issues: Array<{ path: string; message: string }>;
    };
    expect(Array.isArray(body.issues)).toBe(true);
    expect(body.issues.length).toBeGreaterThan(0);
    const banner = formatPortfolioSaveError(body);
    expect(banner).toContain(body.error);
    for (const issue of body.issues) {
      expect(banner).toContain(issue.path);
      expect(banner).toContain(issue.message);
    }
  });
});

describe("TASK-07 QA Retest #1: extended non-string usernames (TC-07-45)", () => {
  it("TC-07-45 object/array/boolean/number/Symbol usernames -> null pre-DB; valid trimmed username still queries", async () => {
    const hostile: Array<{ name: string; value: unknown }> = [
      { name: "object", value: {} },
      { name: "array", value: ["maitran"] },
      { name: "boolean-true", value: true },
      { name: "number-zero", value: 0 },
      { name: "NaN", value: Number.NaN },
      { name: "symbol", value: Symbol("qa-user") },
    ];
    for (const c of hostile) {
      await expect(
        getPublicPortfolioByUsername(c.value as string),
        c.name
      ).resolves.toBeNull();
    }
    expect(portfolioFindFirstMock).not.toHaveBeenCalled();
    expect(repositoryFindManyMock).not.toHaveBeenCalled();

    // No state poisoning: a valid (whitespace-padded) username still queries trimmed.
    mockPublicHappy();
    const result = await getPublicPortfolioByUsername("  MAITRAN  ");
    expect(result).not.toBeNull();
    expect(result!.slug).toBe(QA_SLUG);
    expect(portfolioFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "PUBLISHED",
          OR: [
            { slug: { equals: "MAITRAN", mode: "insensitive" } },
            { user: { username: { equals: "MAITRAN", mode: "insensitive" } } },
          ],
        }),
      })
    );
  });
});
