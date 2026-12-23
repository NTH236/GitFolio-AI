import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const userFindUniqueMock = vi.fn();
const userUpdateMock = vi.fn();
const portfolioFindUniqueMock = vi.fn();
const portfolioFindFirstMock = vi.fn();
const portfolioCreateMock = vi.fn();
const portfolioUpdateMock = vi.fn();
const repositoryFindManyMock = vi.fn();
const requireAuthSessionMock = vi.fn();
const notFoundMock = vi.fn(() => {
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

vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
}));

import {
  PortfolioValidationError,
  buildPublicPortfolioViewModel,
  extractShowCvDownload,
  getOrHydrateUserPortfolio,
  getPublicPortfolioByUsername,
  portfolioUpdateInputSchema,
  sanitizePublicAvatarUrl,
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
  updateUserPortfolio,
  type CvData,
} from "@/services/portfolio.service";
import {
  getDisplayInitials,
  getFlatVerifiedSkills,
  type PublicPortfolioViewModel,
} from "@/components/portfolio/portfolio-view";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import {
  PortfolioEditorClient,
  formatPortfolioSaveError,
} from "@/components/portfolio/PortfolioEditorClient";
import { PUT as putPortfolio } from "@/app/api/portfolio/route";
import { GET as getPublicCvPdf } from "@/app/u/[username]/cv.pdf/route";
import PublicPortfolioPage, { generateMetadata } from "@/app/u/[username]/page";
import { logger } from "@/lib/logger";

const FIXED_NOW = new Date("2026-12-09T10:30:00.000Z");

function makeSampleCvData(overrides: Partial<CvData> = {}): CvData {
  return {
    header: {
      fullName: "Nguyen Thanh Hai",
      headline: "Software Engineering Senior · Full-Stack & DevOps",
      email: "hai@example.edu",
      githubUrl: "https://github.com/nth236",
      linkedinUrl: "https://linkedin.com/in/nth236",
    },
    skills: {
      languages: ["TypeScript", "Go"],
      frameworks: ["Next.js", "React"],
      devopsAndDb: ["PostgreSQL", "Docker"],
    },
    projects: [
      {
        repositoryId: "repo_visible_1",
        fullName: "nth236/gitfolio-ai",
        title: "GitFolio AI",
        repoUrl: "https://github.com/nth236/gitfolio-ai",
        techStack: ["TypeScript", "Next.js", "PostgreSQL"],
        highlights: [
          "Engineered 3-tier AI resilience pipeline with zero unhandled failures.",
          "Built 1-page ATS PDF resume export in under 2 seconds.",
        ],
        providerUsed: "GEMINI",
        confidenceScore: 0.94,
        visible: true,
        order: 0,
      },
      {
        repositoryId: "repo_hidden_secret",
        fullName: "nth236/private-draft-experiment",
        title: "HIDDEN_SECRET_PROJECT_DO_NOT_LEAK",
        repoUrl: "https://github.com/nth236/private-draft-experiment",
        techStack: ["Rust"],
        highlights: ["Hidden project bullet that must never appear publicly."],
        providerUsed: "GROQ",
        confidenceScore: 0.81,
        visible: false,
        order: 1,
      },
      {
        repositoryId: "repo_visible_2",
        fullName: "nth236/dev-metrics-cli",
        title: "Dev Metrics CLI",
        repoUrl: "https://github.com/nth236/dev-metrics-cli",
        techStack: ["Go", "Docker"],
        highlights: ["Analyzed 50,000+ commits in 120ms using worker pools."],
        providerUsed: "RULE_FALLBACK",
        confidenceScore: 0.5,
        visible: true,
        order: 2,
      },
    ],
    education: [
      {
        id: "edu-1",
        institution: "University of Information Technology",
        major: "B.Eng. Software Engineering",
        periodOrGpa: "3.80 / 4.0 · 2027",
      },
    ],
    experience: [],
    ...overrides,
  };
}

function makePublishedPortfolioRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "port_pub_1",
    userId: "internal_user_secret_id_999",
    slug: "nth236",
    theme: "MINIMAL_LIGHT",
    status: "PUBLISHED",
    cvDataJson: makeSampleCvData(),
    publishedAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
    user: {
      id: "internal_user_secret_id_999",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      avatarUrl: "https://avatars.githubusercontent.com/u/123456?v=4",
      headline: "Software Engineering Senior",
      bio: "Building grounded developer tools and resilient TypeScript web apps.",
      socialLinksJson: {
        linkedinUrl: "https://linkedin.com/in/nth236",
        showCvDownload: true,
      },
    },
    ...overrides,
  };
}

function makeRepoRows() {
  return [
    {
      id: "repo_visible_1",
      name: "gitfolio-ai",
      fullName: "nth236/gitfolio-ai",
      description: "Automated technical CV, portfolio & README studio.",
      htmlUrl: "https://github.com/nth236/gitfolio-ai",
      primaryLanguage: "TypeScript",
      stars: 128,
      relevanceScore: 96,
      pushedAt: FIXED_NOW,
      analyses: [
        {
          providerUsed: "GEMINI",
          resultJson: {
            projectTitle: "GitFolio AI",
            oneLineSummary: "AST-grounded GitHub portfolio, README.md, and ATS CV generator.",
            problemSolved: "Eliminates manual CV authoring.",
            architectureSummary: "Next.js modular monolith backed by Prisma.",
            techStack: ["TypeScript", "Next.js", "PostgreSQL"],
            cvHighlights: [
              "Engineered 3-tier resilience pipeline with commit-SHA cache and Groq fallback.",
              "Implemented 1-page ATS PDF resume generator with deterministic local fonts.",
              "Built split-pane README Studio with live XSS-safe GFM rendering.",
            ],
            readmeDraft: {
              badges: ["TypeScript"],
              features: ["ATS PDF"],
              prerequisites: ["Node 24"],
              installationSteps: ["pnpm install"],
              usageExample: "pnpm dev",
            },
            evidenceFiles: ["package.json"],
            confidenceScore: 0.94,
          },
        },
      ],
    },
    {
      id: "repo_visible_2",
      name: "dev-metrics-cli",
      fullName: "nth236/dev-metrics-cli",
      description: "Zero-dependency Go CLI analyzing git commit logs.",
      htmlUrl: "https://github.com/nth236/dev-metrics-cli",
      primaryLanguage: "Go",
      stars: 19,
      relevanceScore: 82,
      pushedAt: FIXED_NOW,
      analyses: [],
    },
    {
      id: "repo_hidden_secret",
      name: "private-draft-experiment",
      fullName: "nth236/private-draft-experiment",
      description: "Internal draft.",
      htmlUrl: "https://github.com/nth236/private-draft-experiment",
      primaryLanguage: "Rust",
      stars: 0,
      relevanceScore: 20,
      pushedAt: FIXED_NOW,
      analyses: [],
    },
  ];
}

function hasPdftotext(): boolean {
  return !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;
}

function extractPdfText(pdfBuffer: Buffer): string {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "gitfolio-pub-pdf-"));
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

describe("TASK-07: URL sanitization, view model helpers & socialLinks extraction", () => {
  it("sanitizes HTTP(S), avatar HTTPS, and email values while rejecting XSS/protocol-relative schemes", () => {
    expect(sanitizePublicHttpUrl("https://github.com/nth236")).toBe("https://github.com/nth236");
    expect(sanitizePublicHttpUrl("github.com/nth236")).toBe("https://github.com/nth236");
    expect(sanitizePublicHttpUrl("http://example.com/path")).toBe("http://example.com/path");
    expect(sanitizePublicHttpUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizePublicHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizePublicHttpUrl("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizePublicHttpUrl("//evil.example/phish")).toBeNull();
    expect(sanitizePublicHttpUrl("https://github.com/user\r\nX-Injected: 1")).toBeNull();
    expect(sanitizePublicHttpUrl("")).toBeNull();

    expect(sanitizePublicAvatarUrl("https://avatars.githubusercontent.com/u/1?v=4")).toBe(
      "https://avatars.githubusercontent.com/u/1?v=4"
    );
    expect(sanitizePublicAvatarUrl("http://insecure.example/a.png")).toBeNull();
    expect(sanitizePublicAvatarUrl("data:image/svg+xml,<svg/>")).toBeNull();
    expect(sanitizePublicAvatarUrl("//cdn.example/a.png")).toBeNull();

    expect(sanitizePublicEmail("hai@example.edu")).toBe("hai@example.edu");
    expect(sanitizePublicEmail("hai@example.edu?subject=evil")).toBeNull();
    expect(sanitizePublicEmail("not-an-email")).toBeNull();
    expect(sanitizePublicEmail("hai@example.edu\r\nBcc:evil@x.com")).toBeNull();

    expect(extractShowCvDownload(null)).toBe(true);
    expect(extractShowCvDownload({})).toBe(true);
    expect(extractShowCvDownload({ showCvDownload: false })).toBe(false);
    expect(extractShowCvDownload({ showCvDownload: true })).toBe(true);

    expect(getDisplayInitials("Nguyen Thanh Hai", "nth236")).toBe("NH");
    expect(getDisplayInitials("   ", "nth236")).toBe("NT");
    expect(
      getFlatVerifiedSkills({
        languages: ["TypeScript", "Go"],
        frameworks: ["typescript", "Next.js"],
        devopsAndDb: ["Docker"],
      })
    ).toEqual(["TypeScript", "Go", "Next.js", "Docker"]);
  });

  it("buildPublicPortfolioViewModel excludes hidden projects and orders visible projects ascending", () => {
    const cvData = makeSampleCvData();
    const vm = buildPublicPortfolioViewModel({
      slug: "nth236",
      theme: "DEVELOPER_DARK",
      profile: {
        username: "nth236",
        displayName: "Nguyen Thanh Hai",
        avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
        bio: "Developer bio",
        showCvDownload: true,
      },
      cvData,
      projectRepoMeta: {
        repo_visible_1: {
          stars: 128,
          primaryLanguage: "TypeScript",
          description: "Fallback description",
          oneLineSummary: "AST-grounded generator.",
        },
        repo_visible_2: {
          stars: 19,
          primaryLanguage: "Go",
          description: "Go CLI tool.",
          oneLineSummary: "",
        },
      },
    });

    expect(vm.projects).toHaveLength(2);
    expect(vm.projects.map((p) => p.repositoryId)).toEqual(["repo_visible_1", "repo_visible_2"]);
    expect(vm.projects[0]?.stars).toBe(128);
    expect(vm.projects[0]?.summary).toBe("AST-grounded generator.");
    expect(vm.projects[1]?.summary).toBe("Go CLI tool.");
    expect(vm.cvPdfUrl).toBe("/u/nth236/cv.pdf");
  });
});

describe("TASK-07: Public visibility state machine (DRAFT -> 404, PUBLISHED -> 200) & privacy stripping", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    delete process.env.NEXT_PUBLIC_APP_URL;
  });

  it("returns null for invalid, missing, or DRAFT portfolios without leaking private fields", async () => {
    // Blank / invalid / oversize / non-string username -> null with 0 DB calls (BUG-07-01)
    expect(await getPublicPortfolioByUsername("   ")).toBeNull();
    expect(await getPublicPortfolioByUsername("../admin")).toBeNull();
    expect(await getPublicPortfolioByUsername("a".repeat(101))).toBeNull();
    expect(await getPublicPortfolioByUsername(null as unknown as string)).toBeNull();
    expect(await getPublicPortfolioByUsername(undefined as unknown as string)).toBeNull();
    expect(await getPublicPortfolioByUsername(42 as unknown as string)).toBeNull();
    expect(portfolioFindFirstMock).not.toHaveBeenCalled();

    // Missing portfolio -> null
    portfolioFindFirstMock.mockResolvedValueOnce(null);
    expect(await getPublicPortfolioByUsername("unknownuser")).toBeNull();

    // Defense-in-depth: even if DB mock returns a DRAFT row, service rejects it as null
    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedPortfolioRecord({ status: "DRAFT", publishedAt: null })
    );
    expect(await getPublicPortfolioByUsername("nth236")).toBeNull();
    expect(repositoryFindManyMock).not.toHaveBeenCalled();
  });

  it("returns sanitized PUBLISHED portfolio stripping userId, hidden projects, and unsafe links", async () => {
    portfolioFindFirstMock.mockResolvedValueOnce(makePublishedPortfolioRecord());
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());

    const result = await getPublicPortfolioByUsername("NTH236");
    expect(result).not.toBeNull();
    expect(result!.slug).toBe("nth236");
    expect(result!.theme).toBe("MINIMAL_LIGHT");
    expect(result!.showCvDownload).toBe(true);
    expect(result!.cvData.projects).toHaveLength(2);
    expect(result!.viewModel.projects).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain("HIDDEN_SECRET_PROJECT_DO_NOT_LEAK");
    expect(JSON.stringify(result)).not.toContain("internal_user_secret_id_999");

    // Verify Prisma query enforced status: "PUBLISHED" and case-insensitive slug/username lookup
    expect(portfolioFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "PUBLISHED",
          OR: [
            { slug: { equals: "NTH236", mode: "insensitive" } },
            { user: { username: { equals: "NTH236", mode: "insensitive" } } },
          ],
        }),
      })
    );
  });

  it("auto-hydrates empty cvDataJson for a PUBLISHED portfolio gracefully", async () => {
    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedPortfolioRecord({ cvDataJson: {} })
    );
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());

    const result = await getPublicPortfolioByUsername("nth236");
    expect(result).not.toBeNull();
    expect(result!.viewModel.projects).toHaveLength(1);
    expect(result!.viewModel.projects[0]?.title).toBe("GitFolio AI");
  });

  it("GET /u/[username]/cv.pdf returns 404 when DRAFT, missing, or showCvDownload is false, and 200 PDF when PUBLISHED", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    // 1. Blank username -> 404 no-store
    const blankRes = await getPublicCvPdf(
      new NextRequest("http://localhost:3000/u/%20/cv.pdf"),
      { params: Promise.resolve({ username: "   " }) }
    );
    expect(blankRes.status).toBe(404);
    expect(blankRes.headers.get("cache-control")).toBe("no-store");

    // 2. DRAFT / missing -> 404 no-store
    portfolioFindFirstMock.mockResolvedValueOnce(null);
    const draftRes = await getPublicCvPdf(
      new NextRequest("http://localhost:3000/u/draftuser/cv.pdf"),
      { params: Promise.resolve({ username: "draftuser" }) }
    );
    expect(draftRes.status).toBe(404);
    expect(draftRes.headers.get("cache-control")).toBe("no-store");

    // 3. PUBLISHED with showCvDownload: false -> 404 no-store
    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedPortfolioRecord({
        user: {
          ...makePublishedPortfolioRecord().user,
          socialLinksJson: { showCvDownload: false },
        },
      })
    );
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const disabledRes = await getPublicCvPdf(
      new NextRequest("http://localhost:3000/u/nth236/cv.pdf"),
      { params: Promise.resolve({ username: "nth236" }) }
    );
    expect(disabledRes.status).toBe(404);
    expect(disabledRes.headers.get("cache-control")).toBe("no-store");

    // 4. PUBLISHED with showCvDownload: true -> 200 real PDF excluding hidden project
    portfolioFindFirstMock.mockResolvedValueOnce(makePublishedPortfolioRecord());
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const okRes = await getPublicCvPdf(
      new NextRequest("http://localhost:3000/u/nth236/cv.pdf"),
      { params: Promise.resolve({ username: "nth236" }) }
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("content-type")).toBe("application/pdf");
    expect(okRes.headers.get("content-disposition")).toBe(
      'attachment; filename="GitFolio-CV-nth236.pdf"'
    );
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    expect(okRes.headers.get("x-content-type-options")).toBe("nosniff");

    const bytes = Buffer.from(await okRes.arrayBuffer());
    expect(bytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(bytes.byteLength).toBeLessThanOrEqual(500 * 1024);
    expect(okRes.headers.get("content-length")).toBe(String(bytes.byteLength));
    expect(infoSpy).toHaveBeenCalledWith(
      "Generated public portfolio CV PDF",
      expect.objectContaining({
        slug: "nth236",
        visibleProjectsCount: 2,
      })
    );

    if (hasPdftotext()) {
      const extracted = extractPdfText(bytes);
      expect(extracted).toContain("GitFolio AI");
      expect(extracted).toContain("Dev Metrics CLI");
      expect(extracted).not.toContain("HIDDEN_SECRET_PROJECT_DO_NOT_LEAK");
    }

    // 5. Unexpected DB failure -> 500 generic safe JSON
    portfolioFindFirstMock.mockRejectedValueOnce(new Error("postgres socket timeout"));
    const errRes = await getPublicCvPdf(
      new NextRequest("http://localhost:3000/u/nth236/cv.pdf"),
      { params: Promise.resolve({ username: "nth236" }) }
    );
    expect(errRes.status).toBe(500);
    expect(errRes.headers.get("cache-control")).toBe("no-store");
    const errBody = await errRes.json();
    expect(errBody.error).not.toContain("postgres");
  });

  it("SSR page /u/[username] calls notFound() on DRAFT and renders both themes + OpenGraph metadata when PUBLISHED", async () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://gitfolio.example.com/";

    // DRAFT / missing metadata -> noindex
    portfolioFindFirstMock.mockResolvedValueOnce(null);
    const missingMeta = await generateMetadata({
      params: Promise.resolve({ username: "draftuser" }),
    });
    expect(missingMeta.title).toContain("Not Found");
    expect(missingMeta.robots).toEqual({ index: false, follow: false });

    // DRAFT / missing page -> invokes notFound()
    portfolioFindFirstMock.mockResolvedValueOnce(null);
    await expect(
      PublicPortfolioPage({ params: Promise.resolve({ username: "draftuser" }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);

    // PUBLISHED metadata -> full OpenGraph + Twitter
    portfolioFindFirstMock.mockResolvedValueOnce(makePublishedPortfolioRecord());
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const pubMeta = await generateMetadata({
      params: Promise.resolve({ username: "nth236" }),
    });
    expect(pubMeta.title).toBe("Nguyen Thanh Hai — Developer Portfolio | GitFolio AI");
    expect(pubMeta.description).toContain("Building grounded developer tools");
    expect(pubMeta.openGraph).toMatchObject({
      type: "profile",
      url: "https://gitfolio.example.com/u/nth236",
      title: "Nguyen Thanh Hai — Developer Portfolio | GitFolio AI",
    });

    // PUBLISHED MINIMAL_LIGHT page SSR
    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedPortfolioRecord({ theme: "MINIMAL_LIGHT" })
    );
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const lightEl = await PublicPortfolioPage({
      params: Promise.resolve({ username: "nth236" }),
    });
    const lightHtml = renderToStaticMarkup(lightEl);
    expect(lightHtml).toContain('data-portfolio-theme="minimal-light"');
    expect(lightHtml).toContain("Nguyen Thanh Hai");
    expect(lightHtml).toContain("GitFolio AI");
    expect(lightHtml).toContain("/u/nth236/cv.pdf");
    expect(lightHtml).not.toContain("HIDDEN_SECRET_PROJECT_DO_NOT_LEAK");

    // PUBLISHED DEVELOPER_DARK page SSR
    portfolioFindFirstMock.mockResolvedValueOnce(
      makePublishedPortfolioRecord({ theme: "DEVELOPER_DARK" })
    );
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    const darkEl = await PublicPortfolioPage({
      params: Promise.resolve({ username: "nth236" }),
    });
    const darkHtml = renderToStaticMarkup(darkEl);
    expect(darkHtml).toContain('data-portfolio-theme="developer-dark"');
    expect(darkHtml).not.toContain("~/u/nth236");
    expect(darkHtml).toContain("Verified Tech Stack Matrix");
    expect(darkHtml).not.toContain("HIDDEN_SECRET_PROJECT_DO_NOT_LEAK");
  });
});

describe("TASK-07: Editor persistence (bio, showCvDownload, theme, status) via PUT /api/portfolio", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("validates bio/showCvDownload in portfolioUpdateInputSchema and persists via PUT /api/portfolio", async () => {
    expect(portfolioUpdateInputSchema.safeParse({ bio: "Hello world" }).success).toBe(true);
    expect(portfolioUpdateInputSchema.safeParse({ showCvDownload: false }).success).toBe(true);
    expect(portfolioUpdateInputSchema.safeParse({ bio: "x".repeat(501) }).success).toBe(false);
    expect(portfolioUpdateInputSchema.safeParse({ showCvDownload: "yes" }).success).toBe(false);

    requireAuthSessionMock.mockResolvedValue({
      session: {
        user: {
          id: "user_1",
          username: "nth236",
          name: "Nguyen Thanh Hai",
          email: "hai@example.edu",
          image: null,
        },
        expires: "2026-12-31T00:00:00.000Z",
      },
      response: null,
    });

    const savedCv = makeSampleCvData();
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      headline: "CS Senior",
      bio: "Old bio",
      socialLinksJson: { linkedinUrl: "https://linkedin.com/in/nth236", showCvDownload: true },
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());
    userUpdateMock.mockResolvedValueOnce({});
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
      cvDataJson: savedCv,
      publishedAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });

    const res = await putPortfolio(
      new NextRequest("http://localhost:3000/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({
          theme: "DEVELOPER_DARK",
          status: "PUBLISHED",
          bio: "Updated recruiter bio",
          showCvDownload: false,
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json.portfolio.theme).toBe("DEVELOPER_DARK");
    expect(json.portfolio.status).toBe("PUBLISHED");
    expect(json.profile.bio).toBe("Updated recruiter bio");
    expect(json.profile.showCvDownload).toBe(false);

    // Existing socialLinksJson keys (linkedinUrl) MUST be preserved alongside showCvDownload
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: "user_1" },
      data: {
        bio: "Updated recruiter bio",
        socialLinksJson: {
          linkedinUrl: "https://linkedin.com/in/nth236",
          showCvDownload: false,
        },
      },
    });
  });

  it("blocks publishing with 0 visible projects BEFORE mutating users.bio or portfolios", async () => {
    const noVisibleCv = makeSampleCvData({
      projects: [
        { ...makeSampleCvData().projects[0]!, visible: false },
      ],
    });

    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      avatarUrl: null,
      headline: "CS Senior",
      bio: "Original bio",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: noVisibleCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);

    await expect(
      updateUserPortfolio(
        "user_1",
        { status: "PUBLISHED", bio: "Should not persist", showCvDownload: false },
        FIXED_NOW
      )
    ).rejects.toBeInstanceOf(PortfolioValidationError);

    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("rejects direct invalid theme/status/cvDataJson in updateUserPortfolio before any DB call (BUG-07-02)", async () => {
    await expect(
      updateUserPortfolio(
        "user_1",
        { theme: "NEON_THEME" } as unknown as Parameters<typeof updateUserPortfolio>[1],
        FIXED_NOW
      )
    ).rejects.toBeInstanceOf(PortfolioValidationError);

    await expect(
      updateUserPortfolio(
        "user_1",
        { status: "ARCHIVED", bio: "Should never persist" } as unknown as Parameters<
          typeof updateUserPortfolio
        >[1],
        FIXED_NOW
      )
    ).rejects.toBeInstanceOf(PortfolioValidationError);

    await expect(
      updateUserPortfolio(
        "user_1",
        { cvDataJson: { projects: "not-an-array" } } as unknown as Parameters<
          typeof updateUserPortfolio
        >[1],
        FIXED_NOW
      )
    ).rejects.toBeInstanceOf(PortfolioValidationError);

    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("formats field-level Zod issues in PortfolioEditorClient error banner (BUG-07-03)", () => {
    expect(
      formatPortfolioSaveError({
        error: "Invalid portfolio payload.",
        issues: [
          {
            path: "cvDataJson.header.linkedinUrl",
            message: "LinkedIn URL must be empty or a valid HTTP(S) URL.",
          },
        ],
      })
    ).toBe(
      "Invalid portfolio payload. (cvDataJson.header.linkedinUrl: LinkedIn URL must be empty or a valid HTTP(S) URL.)"
    );

    expect(formatPortfolioSaveError({ error: "Generic error", issues: [] })).toBe("Generic error");
    expect(formatPortfolioSaveError(null)).toBe(
      "Could not save portfolio settings. Please verify your inputs."
    );
  });

  it("getOrHydrateUserPortfolio returns profile metadata and projectRepoMeta for 1:1 editor preview", async () => {
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      headline: "CS Senior",
      bio: "Hello from DB",
      socialLinksJson: { showCvDownload: false },
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: makeSampleCvData(),
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce(makeRepoRows());

    const hydrated = await getOrHydrateUserPortfolio("user_1");
    expect(hydrated.profile).toEqual({
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      bio: "Hello from DB",
      showCvDownload: false,
    });
    expect(hydrated.projectRepoMeta.repo_visible_1?.stars).toBe(128);
    expect(hydrated.projectRepoMeta.repo_visible_1?.primaryLanguage).toBe("TypeScript");
  });
});

describe("TASK-07: Dual-Theme & PortfolioEditorClient SSR safety and Stitch compliance", () => {
  it("strips javascript:/data: links directly inside MinimalLightTheme and DeveloperDarkTheme", () => {
    const hostileVm: PublicPortfolioViewModel = {
      slug: "nth236",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      headline: "Full-Stack Developer",
      bio: "Safe text <script>alert(1)</script>",
      avatarUrl: "javascript:alert('avatar')",
      githubUrl: "javascript:alert('gh')",
      linkedinUrl: "data:text/html,<script>alert(1)</script>",
      email: "hai@example.edu?subject=injected",
      theme: "MINIMAL_LIGHT",
      showCvDownload: false,
      cvPdfUrl: "/u/nth236/cv.pdf",
      skills: { languages: ["TypeScript"], frameworks: [], devopsAndDb: [] },
      projects: [
        {
          repositoryId: "repo_1",
          fullName: "nth236/safe-app",
          title: "Safe App",
          repoUrl: "javascript:alert('repo')",
          summary: "Clean app",
          primaryLanguage: "TypeScript",
          stars: 10,
          techStack: ["TypeScript"],
          highlights: ["Built securely"],
        },
      ],
    };

    const lightHtml = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, { portfolio: hostileVm, forceSingleColumn: true })
    );
    const darkHtml = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, { portfolio: hostileVm, forceSingleColumn: true })
    );

    for (const html of [lightHtml, darkHtml]) {
      expect(html).not.toContain("javascript:");
      expect(html).not.toContain("data:text/html");
      expect(html).not.toContain("mailto:");
      expect(html).not.toContain("Download CV (PDF)");
      expect(html).not.toContain("<script>");
      expect(html).not.toContain("cdn.tailwindcss.com");
      expect(html).not.toContain("material-symbols-outlined");
      // Initials fallback rendered when avatarUrl was sanitized to null
      expect(html).toContain("NH");
    }
  });

  it("renders PortfolioEditorClient cleanly with zero duplicate sidebar, no CDN, and live embedded preview", () => {
    const cvData = makeSampleCvData();
    const html = renderToStaticMarkup(
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: {
          id: "port_1",
          userId: "user_1",
          slug: "nth236",
          theme: "MINIMAL_LIGHT",
          status: "DRAFT",
          cvDataJson: cvData,
          publishedAt: null,
          updatedAt: FIXED_NOW.toISOString(),
        },
        initialCvData: cvData,
        initialProfile: {
          username: "nth236",
          displayName: "Nguyen Thanh Hai",
          avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
          bio: "Building grounded developer tools.",
          showCvDownload: true,
        },
        projectRepoMeta: {
          repo_visible_1: {
            stars: 128,
            primaryLanguage: "TypeScript",
            description: "GitFolio AI",
            oneLineSummary: "AST-grounded portfolio generator.",
          },
        },
        analyzedRepoCount: 2,
        appBaseUrl: "https://gitfolio.example.com",
      })
    );

    expect(html).toContain("Public Portfolio Editor");
    expect(html).toContain("gitfolio.example.com/u/nth236");
    expect(html).toContain('role="switch"');
    expect(html).toContain("Minimal Light");
    expect(html).toContain("Developer Dark");
    expect(html).toContain("Desktop preview");
    expect(html).toContain("Mobile preview");
    expect(html).toContain("Save Changes");
    expect(html).toContain('data-portfolio-theme="minimal-light"');
    // Must NOT duplicate DashboardLayout's <aside> sidebar
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("cdn.tailwindcss.com");
    expect(html).not.toContain("material-symbols-outlined");
  });
});

// Keep NextResponse referenced so TS unused-import check stays clean
void NextResponse;

