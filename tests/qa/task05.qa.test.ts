import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Independent QA suite for TASK-05 (FR-05 Technical CV Builder, GET/PUT
 * /api/portfolio, GET/POST /api/portfolio/cv-pdf, 1-page ATS PDF).
 * Derived from SRS.md FR-05/NFR-01/NFR-04/NFR-06, DIAGRAM.md Diagrams 2/3/5,
 * TASK_BACKLOG TASK-05 pass criteria, AGENTS.md API contracts and the Stitch
 * 03_cv_builder reference — NOT from the coding agent's own tests.
 * Prisma and the auth guard are mocked at the module boundary; the real
 * portfolio service, real API routes and the real @react-pdf renderer run.
 */

const userFindUniqueMock = vi.fn();
const portfolioFindUniqueMock = vi.fn();
const portfolioCreateMock = vi.fn();
const portfolioUpdateMock = vi.fn();
const repositoryFindManyMock = vi.fn();
const requireAuthSessionMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: (...args: unknown[]) => userFindUniqueMock(...args) },
    portfolio: {
      findUnique: (...args: unknown[]) => portfolioFindUniqueMock(...args),
      create: (...args: unknown[]) => portfolioCreateMock(...args),
      update: (...args: unknown[]) => portfolioUpdateMock(...args),
    },
    repository: { findMany: (...args: unknown[]) => repositoryFindManyMock(...args) },
  },
}));

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

import {
  PortfolioUserNotFoundError,
  PortfolioValidationError,
  aggregateCvFromRepositories,
  cvDataSchema,
  deduplicateAndCategorizeSkills,
  getOrHydrateUserPortfolio,
  normalizeCvData,
  updateUserPortfolio,
  type AnalyzedRepositoryCandidate,
  type CvData,
} from "@/services/portfolio.service";
import {
  formatDisplayUrl,
  renderAtsResumePdfBuffer,
  sanitizePdfFilename,
  toSafeHttpUrl,
} from "@/components/cv/AtsResumePdf";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { GET as getPortfolio, PUT as putPortfolio } from "@/app/api/portfolio/route";
import { GET as getCvPdf, POST as postCvPdf } from "@/app/api/portfolio/cv-pdf/route";
import { logger } from "@/lib/logger";

const FIXED_NOW = new Date("2026-12-09T09:00:00.000Z");

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeAnalysis(overrides: Record<string, unknown> = {}) {
  return {
    projectTitle: "QA Sample Project",
    oneLineSummary: "Sample one line summary for QA aggregation checks.",
    problemSolved: "Solves a manual documentation problem.",
    architectureSummary: "Modular monolith with clear service boundaries.",
    techStack: ["TypeScript", "FastAPI", "PostgreSQL"],
    cvHighlights: [
      "Delivered measurable outcome one for the sample project.",
      "Delivered measurable outcome two for the sample project.",
      "Delivered measurable outcome three for the sample project.",
    ],
    readmeDraft: {
      badges: ["TypeScript"],
      features: ["Feature"],
      prerequisites: ["Node.js"],
      installationSteps: ["pnpm install"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json"],
    confidenceScore: 0.88,
    ...overrides,
  };
}

function makeCandidate(
  idx: number,
  overrides: Partial<AnalyzedRepositoryCandidate> = {},
): AnalyzedRepositoryCandidate {
  return {
    id: `repo_qa_${idx}`,
    name: `qa-project-${idx}`,
    fullName: `qauser/qa-project-${idx}`,
    htmlUrl: `https://github.com/qauser/qa-project-${idx}`,
    primaryLanguage: "TypeScript",
    relevanceScore: 90 - idx * 4,
    pushedAt: new Date(FIXED_NOW.getTime() - idx * 86_400_000),
    analysis: {
      providerUsed: "GEMINI",
      result: makeAnalysis({ projectTitle: `QA Project ${idx}` }) as never,
    },
    ...overrides,
  };
}

function makeRepoRow(idx: number, analysisOverrides: Record<string, unknown> = {}) {
  return {
    id: `repo_qa_${idx}`,
    name: `qa-project-${idx}`,
    fullName: `qauser/qa-project-${idx}`,
    htmlUrl: `https://github.com/qauser/qa-project-${idx}`,
    primaryLanguage: "TypeScript",
    relevanceScore: 90 - idx * 4,
    pushedAt: new Date(FIXED_NOW.getTime() - idx * 86_400_000),
    analyses: [
      {
        providerUsed: "GEMINI",
        resultJson: makeAnalysis({
          projectTitle: `QA Project ${idx}`,
          ...analysisOverrides,
        }),
      },
    ],
  };
}

function makeCvData(overrides: Partial<CvData> = {}): CvData {
  return {
    header: {
      fullName: "QA Tester",
      headline: "Software Engineering Student",
      email: "qa.tester@university.edu",
      githubUrl: "https://github.com/qauser",
      linkedinUrl: "https://linkedin.com/in/qauser",
    },
    skills: {
      languages: ["TypeScript", "Python"],
      frameworks: ["Next.js", "FastAPI"],
      devopsAndDb: ["PostgreSQL", "Docker"],
    },
    projects: [
      {
        repositoryId: "repo_qa_1",
        fullName: "qauser/qa-project-1",
        title: "QA Project One",
        repoUrl: "https://github.com/qauser/qa-project-1",
        techStack: ["TypeScript", "Next.js"],
        highlights: ["Shipped QA project one with measurable impact."],
        providerUsed: "GEMINI",
        confidenceScore: 0.9,
        visible: true,
        order: 0,
      },
      {
        repositoryId: "repo_qa_2",
        fullName: "qauser/qa-project-2",
        title: "QA Project Two",
        repoUrl: "https://github.com/qauser/qa-project-2",
        techStack: ["Python", "FastAPI"],
        highlights: ["Built QA project two service layer."],
        providerUsed: "GROQ",
        confidenceScore: 0.8,
        visible: true,
        order: 1,
      },
    ],
    education: [
      {
        id: "edu_qa_1",
        institution: "QA University",
        major: "B.Eng. Software Engineering",
        periodOrGpa: "3.8 / 4.0 · 2027",
      },
    ],
    experience: [
      {
        id: "exp_qa_1",
        organization: "QA Labs",
        role: "QA Intern",
        period: "Jun 2026 – Sep 2026",
        highlights: ["Automated regression checks for QA Labs services."],
      },
    ],
    ...overrides,
  };
}

const USER_ROW = {
  id: "user_qa",
  username: "qauser",
  displayName: "QA Tester",
  email: "qa.tester@university.edu",
  headline: "Software Engineering Student",
  socialLinksJson: {},
};

function portfolioRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "port_qa",
    userId: "user_qa",
    slug: "qauser",
    theme: "MINIMAL_LIGHT",
    status: "DRAFT",
    cvDataJson: {},
    publishedAt: null,
    updatedAt: FIXED_NOW,
    ...overrides,
  };
}

function echoPortfolioUpdate() {
  portfolioUpdateMock.mockImplementation(
    async (args: { where: unknown; data: Record<string, unknown> }) => ({
      id: "port_qa",
      userId: "user_qa",
      slug: "qauser",
      theme: args.data.theme ?? "MINIMAL_LIGHT",
      status: args.data.status ?? "DRAFT",
      cvDataJson: args.data.cvDataJson ?? {},
      publishedAt: args.data.publishedAt ?? null,
      updatedAt: FIXED_NOW,
    }),
  );
}

function unauthenticatedResult() {
  return {
    session: null,
    response: NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    ),
  };
}

function authenticatedResult(username = "qauser") {
  return {
    session: {
      user: {
        id: "user_qa",
        username,
        name: "QA Tester",
        email: "qa.tester@university.edu",
        image: null,
      },
      expires: "2026-12-31T00:00:00.000Z",
    },
    response: null,
  };
}

function hasPdftotext(): boolean {
  return !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;
}

function extractPdfText(pdfBuffer: Buffer): { text: string; pages: number } {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "gitfolio-qa-pdf-"));
  try {
    const pdfPath = path.join(tempDir, "resume.pdf");
    writeFileSync(pdfPath, pdfBuffer);
    const result = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    const text = result.stdout;
    return { text, pages: (text.match(/\f/g) ?? []).length };
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Pure helpers: aggregation, deduplication, normalization (FR-05 req. 1-2)
// ---------------------------------------------------------------------------

describe("QA TASK-05 pure CV helpers", () => {
  it("TC-05-01 auto-aggregates top 6 by relevance then pushedAt, autofills header, valid schema", () => {
    const candidates = [
      makeCandidate(1, { relevanceScore: 55 }),
      makeCandidate(2, { relevanceScore: 97 }),
      makeCandidate(3, { relevanceScore: 97, pushedAt: new Date("2026-12-09T08:00:00.000Z") }),
      makeCandidate(4, { relevanceScore: 88 }),
      makeCandidate(5, { relevanceScore: 70 }),
      makeCandidate(6, { relevanceScore: 61 }),
      makeCandidate(7, { relevanceScore: 40 }),
      makeCandidate(8, { relevanceScore: 30 }),
    ];
    const cv = aggregateCvFromRepositories(
      {
        username: "qauser",
        displayName: "QA Tester",
        email: "qa.tester@university.edu",
        headline: "CS Senior",
        socialLinksJson: { linkedin: "https://linkedin.com/in/qauser" },
      },
      candidates,
    );
    expect(cvDataSchema.safeParse(cv).success).toBe(true);
    expect(cv.header.githubUrl).toBe("https://github.com/qauser");
    expect(cv.header.linkedinUrl).toBe("https://linkedin.com/in/qauser");
    expect(cv.projects).toHaveLength(6);
    expect(cv.projects[0]?.repositoryId).toBe("repo_qa_3"); // tie 97, newer pushedAt
    expect(cv.projects[1]?.repositoryId).toBe("repo_qa_2");
    expect(cv.projects.map((p) => p.order)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cv.projects.every((p) => p.visible)).toBe(true);
    expect(cv.skills.languages).toContain("TypeScript");
    expect(cv.skills.frameworks).toContain("FastAPI");
    expect(cv.skills.devopsAndDb).toContain("PostgreSQL");
  });

  it("TC-05-02 empty analysis set yields header-only valid CV and does not mutate inputs", () => {
    const candidates = [makeCandidate(2), makeCandidate(1)];
    const orderBefore = candidates.map((c) => c.id);
    const stackBefore = [...candidates[0]!.analysis.result.techStack];
    aggregateCvFromRepositories(
      { username: "qauser", displayName: "  ", email: null, headline: null },
      candidates,
    );
    expect(candidates.map((c) => c.id)).toEqual(orderBefore);
    expect(candidates[0]!.analysis.result.techStack).toEqual(stackBefore);

    const empty = aggregateCvFromRepositories(
      { username: "qauser", displayName: "  ", email: null, headline: null },
      [],
    );
    expect(empty.header.fullName).toBe("qauser");
    expect(empty.header.email).toBe("");
    expect(empty.header.headline).toBe("");
    expect(empty.projects).toEqual([]);
    expect(cvDataSchema.safeParse(empty).success).toBe(true);
  });

  it("TC-05-03 deduplicateAndCategorizeSkills canonicalizes aliases globally case-insensitively", () => {
    const skills = deduplicateAndCategorizeSkills([
      ["rust", "RUST", "axum", "tokio"],
      ["sqlite", "Postgres", "postgresql", "gin", "Unknown"],
    ]);
    expect(skills.languages).toEqual(["Rust"]);
    expect(skills.frameworks).toContain("Axum");
    expect(skills.frameworks).toContain("Tokio");
    expect(skills.frameworks).toContain("Gin");
    expect(skills.devopsAndDb).toEqual(["SQLite", "PostgreSQL"]);
    const flat = [...skills.languages, ...skills.frameworks, ...skills.devopsAndDb];
    expect(new Set(flat.map((s) => s.toLowerCase())).size).toBe(flat.length);
  });

  it("TC-05-04 normalizeCvData stable-sorts duplicate orders, reindexes, trims and dedupes within category", () => {
    const cv = makeCvData({
      skills: {
        languages: ["TypeScript", " typescript ", "Go"],
        frameworks: ["Next.js"],
        devopsAndDb: [],
      },
      projects: [
        { ...makeCvData().projects[0]!, title: "First Seven", order: 7, highlights: ["  Built x  ", "", "   "] },
        { ...makeCvData().projects[1]!, title: "Second Seven", order: 7 },
        { ...makeCvData().projects[0]!, repositoryId: "repo_qa_3", title: "Order Three", order: 3 },
      ],
    });
    const normalized = normalizeCvData(cv);
    expect(normalized.projects.map((p) => p.title)).toEqual([
      "Order Three",
      "First Seven",
      "Second Seven",
    ]);
    expect(normalized.projects.map((p) => p.order)).toEqual([0, 1, 2]);
    expect(normalized.projects[1]?.highlights).toEqual(["Built x"]);
    expect(normalized.skills.languages).toEqual(["TypeScript", "Go"]);
  });

  it("TC-05-05 normalizeCvData removes the same skill repeated across categories (FR-05 deduplicated skills)", () => {
    const normalized = normalizeCvData(
      makeCvData({
        skills: {
          languages: ["Docker"],
          frameworks: ["docker"],
          devopsAndDb: ["DOCKER"],
        },
      }),
    );
    const flat = [
      ...normalized.skills.languages,
      ...normalized.skills.frameworks,
      ...normalized.skills.devopsAndDb,
    ].map((s) => s.toLowerCase());
    expect(new Set(flat).size).toBe(flat.length);
  });
});

// ---------------------------------------------------------------------------
// Schema strictness (NFR-04 strict Zod on API inputs)
// ---------------------------------------------------------------------------

describe("QA TASK-05 cvDataSchema strictness", () => {
  it("TC-05-06 rejects duplicate project repositoryId identity values", () => {
    const dup = makeCvData();
    dup.projects.push({ ...dup.projects[0]!, title: "Duplicate Entry", order: 2 });
    expect(cvDataSchema.safeParse(dup).success).toBe(false);
  });

  it("TC-05-07 rejects duplicate education/experience item ids", () => {
    const dupEdu = makeCvData();
    dupEdu.education.push({ ...dupEdu.education[0]! });
    expect(cvDataSchema.safeParse(dupEdu).success).toBe(false);

    const dupExp = makeCvData();
    dupExp.experience.push({ ...dupExp.experience[0]! });
    expect(cvDataSchema.safeParse(dupExp).success).toBe(false);
  });

  it("TC-05-08 rejects malformed header email and non-HTTP(S) contact/repo URLs", () => {
    const badEmail = makeCvData();
    badEmail.header.email = "not-an-email";
    expect(cvDataSchema.safeParse(badEmail).success).toBe(false);

    const badGithub = makeCvData();
    badGithub.header.githubUrl = "javascript:alert(1)";
    expect(cvDataSchema.safeParse(badGithub).success).toBe(false);

    const badRepo = makeCvData();
    badRepo.projects[0]!.repoUrl = "ftp://example.com/repo";
    expect(cvDataSchema.safeParse(badRepo).success).toBe(false);

    // Empty optional contact fields remain valid (draft in progress).
    const emptyOk = makeCvData();
    emptyOk.header.email = "";
    emptyOk.header.githubUrl = "";
    emptyOk.header.linkedinUrl = "";
    emptyOk.projects[0]!.repoUrl = "";
    expect(cvDataSchema.safeParse(emptyOk).success).toBe(true);
  });

  it("TC-05-09 enforces server length/range maxima (name, highlight, skill, score, order, extra fields)", () => {
    const longName = makeCvData();
    longName.header.fullName = "N".repeat(121);
    expect(cvDataSchema.safeParse(longName).success).toBe(false);

    const longHighlight = makeCvData();
    longHighlight.projects[0]!.highlights = ["x".repeat(321)];
    expect(cvDataSchema.safeParse(longHighlight).success).toBe(false);

    const longSkill = makeCvData();
    longSkill.skills.frameworks = ["s".repeat(61)];
    expect(cvDataSchema.safeParse(longSkill).success).toBe(false);

    const badScore = makeCvData();
    badScore.projects[0]!.confidenceScore = 1.5;
    expect(cvDataSchema.safeParse(badScore).success).toBe(false);

    const badOrder = makeCvData();
    badOrder.projects[0]!.order = 1.5;
    expect(cvDataSchema.safeParse(badOrder).success).toBe(false);

    const extra = makeCvData() as unknown as Record<string, unknown>;
    (extra.header as Record<string, unknown>).adminOverride = true;
    expect(cvDataSchema.safeParse(extra).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Portfolio service: hydration, persistence, publish lifecycle (Diagram 5B)
// ---------------------------------------------------------------------------

describe("QA TASK-05 portfolio service persistence", () => {
  it("TC-05-10 auto-hydrates empty cvDataJson from latest COMPLETED analyses", async () => {
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow());
    repositoryFindManyMock.mockResolvedValueOnce([
      makeRepoRow(1),
      { ...makeRepoRow(2), analyses: [] },
    ]);
    const result = await getOrHydrateUserPortfolio("user_qa");
    expect(result.isAutoHydrated).toBe(true);
    expect(result.analyzedRepoCount).toBe(1);
    expect(result.cvData.projects).toHaveLength(1);
    expect(result.cvData.projects[0]?.title).toBe("QA Project 1");
    expect(result.portfolio.status).toBe("DRAFT");
  });

  it("TC-05-11 auto-hydrates invalid saved cvDataJson instead of crashing", async () => {
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(
      portfolioRow({ cvDataJson: { header: { fullName: "Broken" } } }),
    );
    repositoryFindManyMock.mockResolvedValueOnce([makeRepoRow(3)]);
    const result = await getOrHydrateUserPortfolio("user_qa");
    expect(result.isAutoHydrated).toBe(true);
    expect(result.cvData.projects[0]?.title).toBe("QA Project 3");
    expect(result.cvData.header.fullName).toBe("QA Tester");
  });

  it("TC-05-12 preserves valid saved user edits and normalizes project order on load", async () => {
    const saved = makeCvData();
    saved.projects = [
      { ...saved.projects[1]!, order: 9 },
      { ...saved.projects[0]!, order: 4 },
    ];
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    const result = await getOrHydrateUserPortfolio("user_qa");
    expect(result.isAutoHydrated).toBe(false);
    expect(result.cvData.header.fullName).toBe("QA Tester");
    expect(result.cvData.projects.map((p) => p.repositoryId)).toEqual(["repo_qa_1", "repo_qa_2"]);
    expect(result.cvData.projects.map((p) => p.order)).toEqual([0, 1]);
  });

  it("TC-05-13 skips repositories whose stored analysis fails the AnalysisResult schema", async () => {
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow());
    repositoryFindManyMock.mockResolvedValueOnce([
      {
        ...makeRepoRow(1),
        analyses: [{ providerUsed: "GEMINI", resultJson: { bogus: true } }],
      },
    ]);
    const result = await getOrHydrateUserPortfolio("user_qa");
    expect(result.analyzedRepoCount).toBe(0);
    expect(result.cvData.projects).toEqual([]);
    expect(result.cvData.header.fullName).toBe("QA Tester");
  });

  it("TC-05-14 throws typed 404 PortfolioUserNotFoundError for a missing user", async () => {
    userFindUniqueMock.mockResolvedValueOnce(null);
    await expect(getOrHydrateUserPortfolio("user_missing")).rejects.toBeInstanceOf(
      PortfolioUserNotFoundError,
    );
    await userFindUniqueMock.mockResolvedValueOnce(null);
    await expect(
      getOrHydrateUserPortfolio("user_missing").catch((e: unknown) => e),
    ).resolves.toMatchObject({ statusCode: 404 });
  });

  it("TC-05-15 slug P2002 race returns the winning portfolio instead of failing", async () => {
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(portfolioRow({ slug: "qauser" }));
    portfolioCreateMock.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint"), { code: "P2002" }),
    );
    repositoryFindManyMock.mockResolvedValueOnce([]);
    const result = await getOrHydrateUserPortfolio("user_qa");
    expect(result.portfolio.slug).toBe("qauser");
    expect(result.portfolio.status).toBe("DRAFT");
  });

  it("TC-05-16 caps auto projects at 6 while analyzedRepoCount reports all analyzed repos", async () => {
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow());
    repositoryFindManyMock.mockResolvedValueOnce(
      Array.from({ length: 8 }, (_, i) => makeRepoRow(i + 1)),
    );
    const result = await getOrHydrateUserPortfolio("user_qa");
    expect(result.cvData.projects).toHaveLength(6);
    expect(result.analyzedRepoCount).toBe(8);
  });

  it("TC-05-17 persists reordered/visibility-toggled projects scoped by userId with sequential orders", async () => {
    const saved = makeCvData();
    const edited = makeCvData({
      projects: [
        { ...saved.projects[1]!, order: 5, visible: true },
        { ...saved.projects[0]!, order: 3, visible: false },
      ],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();

    const result = await updateUserPortfolio("user_qa", { cvDataJson: edited }, FIXED_NOW);
    expect(result.cvData.projects.map((p) => p.repositoryId)).toEqual(["repo_qa_1", "repo_qa_2"]);
    expect(result.cvData.projects.map((p) => p.order)).toEqual([0, 1]);
    expect(result.cvData.projects[0]?.visible).toBe(false);
    const updateArg = portfolioUpdateMock.mock.calls[0][0] as {
      where: unknown;
      data: { cvDataJson: CvData };
    };
    expect(updateArg.where).toEqual({ userId: "user_qa" });
    expect(updateArg.data.cvDataJson.projects.map((p) => p.order)).toEqual([0, 1]);
  });

  it("TC-05-18 rejects cvDataJson projects whose repositoryId is not owned by the user", async () => {
    const saved = makeCvData();
    const ghost = makeCvData({
      projects: [{ ...saved.projects[0]!, repositoryId: "repo_ghost_not_owned" }],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([makeRepoRow(1)]);
    echoPortfolioUpdate();
    await expect(updateUserPortfolio("user_qa", { cvDataJson: ghost }, FIXED_NOW)).rejects.toBeInstanceOf(
      PortfolioValidationError,
    );
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-05-19 resetFromAi re-aggregates from AI while preserving education, experience and LinkedIn", async () => {
    const saved = makeCvData();
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([
      makeRepoRow(9, { projectTitle: "Fresh Aggregated Title", techStack: ["Go", "Gin"] }),
    ]);
    echoPortfolioUpdate();
    const result = await updateUserPortfolio("user_qa", { resetFromAi: true }, FIXED_NOW);
    expect(result.cvData.projects).toHaveLength(1);
    expect(result.cvData.projects[0]?.title).toBe("Fresh Aggregated Title");
    expect(result.cvData.education).toEqual(saved.education);
    expect(result.cvData.experience).toEqual(saved.experience);
    expect(result.cvData.header.linkedinUrl).toBe("https://linkedin.com/in/qauser");
  });

  it("TC-05-20 resetFromAi takes precedence when combined with cvDataJson (documented characterization)", async () => {
    const saved = makeCvData();
    const conflicting = makeCvData();
    conflicting.header.fullName = "Conflicting Custom Name";
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([makeRepoRow(4)]);
    echoPortfolioUpdate();
    const result = await updateUserPortfolio(
      "user_qa",
      { resetFromAi: true, cvDataJson: conflicting },
      FIXED_NOW,
    );
    // Characterization: reset wins over cvDataJson and re-aggregates the header.
    expect(result.cvData.header.fullName).toBe("QA Tester");
    expect(result.cvData.projects[0]?.title).toBe("QA Project 4");
  });

  it("TC-05-21 PUBLISHED->publishedAt set once, preserved on re-publish/edits, cleared on DRAFT (Diagram 5B)", async () => {
    const saved = makeCvData();
    const T1 = new Date("2026-12-09T10:00:00.000Z");
    const T2 = new Date("2026-12-09T11:00:00.000Z");

    async function runOnce(
      existing: Record<string, unknown>,
      input: Parameters<typeof updateUserPortfolio>[1],
      now: Date,
    ) {
      userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
      portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow(existing));
      repositoryFindManyMock.mockResolvedValueOnce([]);
      echoPortfolioUpdate();
      const before = portfolioUpdateMock.mock.calls.length;
      const out = await updateUserPortfolio("user_qa", input, now);
      const data = (portfolioUpdateMock.mock.calls[before][0] as { data: Record<string, unknown> }).data;
      return { out, data };
    }

    const first = await runOnce(
      { cvDataJson: saved, status: "DRAFT", publishedAt: null },
      { status: "PUBLISHED" },
      T1,
    );
    expect(first.data.publishedAt).toEqual(T1);
    expect(first.out.portfolio.publishedAt).toBe(T1.toISOString());

    const republish = await runOnce(
      { cvDataJson: saved, status: "PUBLISHED", publishedAt: T1 },
      { status: "PUBLISHED" },
      T2,
    );
    expect(republish.data.publishedAt).toEqual(T1);

    const editPublished = await runOnce(
      { cvDataJson: saved, status: "PUBLISHED", publishedAt: T1 },
      { theme: "DEVELOPER_DARK" },
      T2,
    );
    expect(editPublished.data.publishedAt).toEqual(T1);
    expect(editPublished.data.theme).toBe("DEVELOPER_DARK");

    const unpublish = await runOnce(
      { cvDataJson: saved, status: "PUBLISHED", publishedAt: T1 },
      { status: "DRAFT" },
      T2,
    );
    expect(unpublish.data.publishedAt).toBeNull();
    expect(unpublish.out.portfolio.publishedAt).toBeNull();
  });

  it("TC-05-22 publish guard: zero visible projects rejected; visible project in same PUT publishes", async () => {
    const noVisible = makeCvData({
      projects: [{ ...makeCvData().projects[0]!, visible: false }],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: noVisible }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    await expect(
      updateUserPortfolio("user_qa", { status: "PUBLISHED" }, FIXED_NOW),
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(portfolioUpdateMock).not.toHaveBeenCalled();

    // Retest #2 fixture correction: the visible payload must be the SAME
    // previously saved project made visible. The original fixture added a
    // second never-saved project (repo_qa_2) with zero synced rows, which
    // only passed via the BUG-05-07 conditional bypass; the CvBuilderClient
    // has no add-project path (handlers only map/sort existing projects),
    // so that payload is now correctly rejected (see TC-05-55/TC-05-57).
    const visible = makeCvData({
      projects: [{ ...makeCvData().projects[0]!, visible: true }],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: noVisible }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    const published = await updateUserPortfolio(
      "user_qa",
      { status: "PUBLISHED", cvDataJson: visible },
      FIXED_NOW,
    );
    expect(published.portfolio.status).toBe("PUBLISHED");
  });
});

// ---------------------------------------------------------------------------
// API routes: auth, validation, scoping (NFR-04) — real service underneath
// ---------------------------------------------------------------------------

describe("QA TASK-05 API routes security & validation", () => {
  it("TC-05-23 returns 401 no-store on all four endpoints, auth checked before body parsing", async () => {
    requireAuthSessionMock.mockResolvedValue(unauthenticatedResult());
    const responses = [
      await getPortfolio(),
      await putPortfolio(
        new NextRequest("http://localhost/api/portfolio", {
          method: "PUT",
          body: JSON.stringify({ resetFromAi: true }),
        }),
      ),
      await getCvPdf(),
      await postCvPdf(
        new NextRequest("http://localhost/api/portfolio/cv-pdf", {
          method: "POST",
          body: JSON.stringify({ cvData: makeCvData() }),
        }),
      ),
      // Malformed JSON while unauthenticated must still be 401, never 400.
      await postCvPdf(
        new NextRequest("http://localhost/api/portfolio/cv-pdf", {
          method: "POST",
          body: "{broken",
        }),
      ),
    ];
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.clone().json()).toEqual({ error: "Unauthorized" });
    }
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-05-24 GET /api/portfolio returns hydrated shape with no-store", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(
      portfolioRow({ cvDataJson: makeCvData() }),
    );
    repositoryFindManyMock.mockResolvedValueOnce([]);
    const res = await getPortfolio();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.portfolio.slug).toBe("qauser");
    expect(body.portfolio.cvDataJson.header.fullName).toBe("QA Tester");
    expect(body.cvData.header.fullName).toBe("QA Tester");
    expect(body.analyzedRepoCount).toBe(0);
    expect(body.isAutoHydrated).toBe(false);
  });

  it("TC-05-25 GET /api/portfolio maps missing user to generic 404 without leaking the id", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    userFindUniqueMock.mockResolvedValueOnce(null);
    const res = await getPortfolio();
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.error).toBe("Portfolio user record not found.");
    expect(JSON.stringify(body)).not.toContain("user_qa");
  });

  it("TC-05-26 PUT /api/portfolio saves normalized CV scoped to the session user", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    const input = makeCvData({
      projects: [
        { ...makeCvData().projects[1]!, order: 5 },
        { ...makeCvData().projects[0]!, order: 3 },
      ],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(
      portfolioRow({ cvDataJson: makeCvData() }),
    );
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    const res = await putPortfolio(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ cvDataJson: input }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.cvData.projects.map((p: CvData["projects"][number]) => p.order)).toEqual([0, 1]);
    expect(body.cvData.projects[0].repositoryId).toBe("repo_qa_1");
    const updateArg = portfolioUpdateMock.mock.calls[0][0] as { where: unknown };
    expect(updateArg.where).toEqual({ userId: "user_qa" });
  });

  it("TC-05-27 PUT /api/portfolio rejects malformed/extra/enum/null/over-limit payloads with 400 no-store", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    const bodies: string[] = [
      "{broken-json",
      JSON.stringify({}),
      JSON.stringify({ resetFromAi: false }),
      JSON.stringify({ userId: "victim_user", resetFromAi: true }),
      JSON.stringify({ theme: "DARK_MODE" }),
      JSON.stringify({ status: "published" }),
      JSON.stringify({ cvDataJson: null }),
      JSON.stringify({
        cvDataJson: { ...makeCvData(), header: { ...makeCvData().header, extra: 1 } },
      }),
      JSON.stringify({
        cvDataJson: {
          ...makeCvData(),
          projects: [
            { ...makeCvData().projects[0]!, highlights: ["x".repeat(321)] },
          ],
        },
      }),
    ];
    for (const body of bodies) {
      const res = await putPortfolio(
        new NextRequest("http://localhost/api/portfolio", { method: "PUT", body }),
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const json = await res.json();
      expect(String(json.error)).not.toContain("at Object");
    }
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-05-28 PUT /api/portfolio publish without visible projects returns 400", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    const noVisible = makeCvData({
      projects: [{ ...makeCvData().projects[0]!, visible: false }],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: noVisible }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    const res = await putPortfolio(
      new NextRequest("http://localhost/api/portfolio", {
        method: "PUT",
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("visible project");
  });

  it("TC-05-29 POST /api/portfolio/cv-pdf streams a real PDF with security headers and telemetry log", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    const cvData = makeCvData();
    const res = await postCvPdf(
      new NextRequest("http://localhost/api/portfolio/cv-pdf", {
        method: "POST",
        body: JSON.stringify({ cvData }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="GitFolio-CV-qauser.pdf"',
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(res.headers.get("content-length")).toBe(String(bytes.byteLength));
    expect(infoSpy).toHaveBeenCalledWith(
      "Generated ATS CV PDF export",
      expect.objectContaining({
        userId: "user_qa",
        source: "POST",
        sizeBytes: bytes.byteLength,
        latencyMs: expect.any(Number),
        visibleProjectsCount: 2,
      }),
    );
    infoSpy.mockRestore();
  });

  it("TC-05-30 GET /api/portfolio/cv-pdf renders the saved CV from the DB", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    const saved = makeCvData();
    saved.projects[0]!.title = "SAVED_CV_TITLE_QA";
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    const res = await getCvPdf();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    if (hasPdftotext()) {
      expect(extractPdfText(bytes).text).toContain("SAVED_CV_TITLE_QA");
    }
  });

  it("TC-05-31 POST /api/portfolio/cv-pdf rejects invalid payloads with 400", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    const cases = [
      "not-json",
      JSON.stringify({}),
      JSON.stringify({ cvData: makeCvData(), extra: 123 }),
      JSON.stringify({
        cvData: { ...makeCvData(), header: { ...makeCvData().header, isAdmin: true } },
      }),
      JSON.stringify({
        cvData: {
          ...makeCvData(),
          projects: [{ ...makeCvData().projects[0]!, confidenceScore: 2 }],
        },
      }),
    ];
    for (const body of cases) {
      const res = await postCvPdf(
        new NextRequest("http://localhost/api/portfolio/cv-pdf", { method: "POST", body }),
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("TC-05-32 GET /api/portfolio/cv-pdf maps missing DB user to 404", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());
    userFindUniqueMock.mockResolvedValueOnce(null);
    const res = await getCvPdf();
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("TC-05-33 POST cv-pdf sanitizes a malicious session username in Content-Disposition", async () => {
    requireAuthSessionMock.mockResolvedValue(authenticatedResult('qa"\r\nEvil: 1'));
    const res = await postCvPdf(
      new NextRequest("http://localhost/api/portfolio/cv-pdf", {
        method: "POST",
        body: JSON.stringify({ cvData: makeCvData() }),
      }),
    );
    expect(res.status).toBe(200);
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition).toBe('attachment; filename="GitFolio-CV-qa-Evil-1.pdf"');
    expect(disposition).not.toMatch(/[\r\n]/);
    const inner = disposition.match(/filename="([^"]*)"/)?.[1] ?? "";
    expect(inner).not.toMatch(/[\r\n"]/);
    expect(inner).not.toContain("..");
  });
});

// ---------------------------------------------------------------------------
// PDF helpers and rendering (FR-05 req. 3, NFR-01, pdftotext benchmark)
// ---------------------------------------------------------------------------

describe("QA TASK-05 ATS PDF helpers (toSafeHttpUrl / sanitizePdfFilename)", () => {
  it("TC-05-34 only allows HTTP(S) or bare-domain URLs; rejects script/data/protocol-relative schemes", () => {
    expect(toSafeHttpUrl("https://github.com/qauser")).toBe("https://github.com/qauser");
    expect(toSafeHttpUrl("github.com/qauser/repo")).toBe("https://github.com/qauser/repo");
    expect(toSafeHttpUrl("HTTPS://GITHUB.COM/QaUser")).toBe("https://github.com/QaUser");
    expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("java\nscript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("data:text/html,boom")).toBeNull();
    expect(toSafeHttpUrl("//evil.example/phish")).toBeNull();
    expect(toSafeHttpUrl("ftp://github.com/qauser")).toBeNull();
    expect(toSafeHttpUrl("")).toBeNull();
    expect(formatDisplayUrl("https://github.com/qauser/")).toBe("github.com/qauser");
  });

  it("TC-05-35 sanitizePdfFilename neutralizes traversal, quotes and CRLF header injection", () => {
    expect(sanitizePdfFilename("qauser")).toBe("GitFolio-CV-qauser.pdf");
    expect(sanitizePdfFilename("../../etc/passwd")).toBe("GitFolio-CV-etc-passwd.pdf");
    expect(sanitizePdfFilename('qa"\r\nEvil: 1')).toBe("GitFolio-CV-qa-Evil-1.pdf");
    expect(sanitizePdfFilename("   ")).toBe("GitFolio-CV-resume.pdf");
    const long = sanitizePdfFilename("a".repeat(200));
    expect(long.startsWith("GitFolio-CV-")).toBe(true);
    expect(long.endsWith(".pdf")).toBe(true);
    expect(long).not.toMatch(/[\r\n"\/\\]/);
    expect(long.slice("GitFolio-CV-".length, -".pdf".length)).not.toContain(".");
  });
});

describe("QA TASK-05 ATS PDF rendering", () => {
  it.skipIf(!hasPdftotext())(
    "TC-05-36 empty profile renders a valid selectable PDF with fallback title and no empty sections",
    async () => {
      const empty = makeCvData({
        header: { fullName: "", headline: "", email: "", githubUrl: "", linkedinUrl: "" },
        skills: { languages: [], frameworks: [], devopsAndDb: [] },
        projects: [],
        education: [],
        experience: [],
      });
      const buffer = await renderAtsResumePdfBuffer(empty);
      expect(buffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");
      const { text, pages } = extractPdfText(buffer);
      expect(text).toContain("TECHNICAL RESUME");
      expect(text).not.toContain("FEATURED PROJECTS");
      expect(text).not.toContain("TECHNICAL SKILLS");
      expect(pages).toBe(1);
    },
  );

  it.skipIf(!hasPdftotext())(
    "TC-05-37 hidden projects are excluded and visible projects follow the order field",
    async () => {
      const cv = makeCvData({
        projects: [
          { ...makeCvData().projects[0]!, title: "ZZZ_SECOND_VISIBLE", order: 2 },
          {
            ...makeCvData().projects[1]!,
            title: "HIDDEN_QA_PROJECT_TITLE",
            visible: false,
            order: 1,
          },
          {
            ...makeCvData().projects[0]!,
            repositoryId: "repo_qa_9",
            title: "AAA_FIRST_VISIBLE",
            order: 0,
          },
        ],
      });
      const { text } = extractPdfText(await renderAtsResumePdfBuffer(cv));
      expect(text).not.toContain("HIDDEN_QA_PROJECT_TITLE");
      expect(text.indexOf("AAA_FIRST_VISIBLE")).toBeGreaterThanOrEqual(0);
      expect(text.indexOf("AAA_FIRST_VISIBLE")).toBeLessThan(
        text.indexOf("ZZZ_SECOND_VISIBLE"),
      );
    },
  );

  it.skipIf(!hasPdftotext())(
    "TC-05-38 Latin-1/special characters survive pdftotext extraction verbatim",
    async () => {
      const cv = makeCvData();
      cv.header.headline = "Café Engineer — R&D <Core>";
      cv.projects[0]!.highlights = ["Improved CI by 40% & cut <manual> steps"];
      const { text } = extractPdfText(await renderAtsResumePdfBuffer(cv));
      expect(text).toContain("Café");
      expect(text).toContain("40%");
      expect(text).toContain("<manual>");
    },
  );

  it("TC-05-39 small realistic profile: PDF ≤ 500 KB, renders ≤ 3s, exactly 1 page", async () => {
    const started = performance.now();
    const buffer = await renderAtsResumePdfBuffer(makeCvData());
    const elapsed = performance.now() - started;
    expect(buffer.byteLength).toBeGreaterThan(500);
    expect(buffer.byteLength).toBeLessThanOrEqual(500 * 1024);
    expect(elapsed).toBeLessThanOrEqual(3000);
    if (hasPdftotext()) {
      expect(extractPdfText(buffer).pages).toBe(1);
    }
  });

  it.skipIf(!hasPdftotext())(
    "TC-05-40 Vietnamese diacritics in name/headline/institution are preserved in extracted PDF text",
    async () => {
      const cv = makeCvData();
      cv.header.fullName = "Nguyễn Văn Đức";
      cv.header.headline = "Sinh viên Kỹ thuật Phần mềm";
      cv.education[0]!.institution = "Đại học Công nghệ Thông tin";
      cv.education[0]!.major = "Kỹ thuật phần mềm";
      const { text } = extractPdfText(await renderAtsResumePdfBuffer(cv));
      expect(text).toContain("NGUYỄN");
      expect(text).toContain("Đại học Công nghệ Thông tin");
      expect(text).toContain("Kỹ thuật");
    },
  );

  it.skipIf(!hasPdftotext())(
    "TC-05-41 realistic 6-project auto-filled CV fits the advertised single page",
    async () => {
      const highlights = [
        "Built a bounded agent reducing hallucinations in generated CV bullet points significantly.",
        "Implemented persistent caching and fallback layers for resilient analysis workflows.",
        "Shipped responsive split pane editor with live preview updating instantly on every keystroke.",
        "Added comprehensive automated tests covering edge cases across services and API routes.",
      ];
      const cv = makeCvData({
        projects: Array.from({ length: 6 }, (_, i) => ({
          repositoryId: `repo_real_${i}`,
          fullName: `qauser/real-${i}`,
          title: `Realistic Project ${i}`,
          repoUrl: `https://github.com/qauser/real-${i}`,
          techStack: ["TypeScript", "Next.js", "PostgreSQL", "Docker"],
          highlights,
          visible: true,
          order: i,
        })),
      });
      const { pages } = extractPdfText(await renderAtsResumePdfBuffer(cv));
      expect(pages).toBe(1);
    },
  );

  it.skipIf(!hasPdftotext())(
    "TC-05-42 schema-maximal CV still fits one page and stays ≤ 500 KB",
    async () => {
      const cv: CvData = {
        header: {
          fullName: "Max Content Person",
          headline: "x".repeat(180),
          email: "m@example.io",
          githubUrl: "https://github.com/max",
          linkedinUrl: "",
        },
        skills: {
          languages: Array.from({ length: 30 }, (_, i) => `Lang${i}`),
          frameworks: Array.from({ length: 30 }, (_, i) => `Frame${i}`),
          devopsAndDb: Array.from({ length: 30 }, (_, i) => `Dev${i}`),
        },
        projects: Array.from({ length: 20 }, (_, i) => ({
          repositoryId: `repo_max_${i}`,
          fullName: `max/p${i}`,
          title: `Project Title Number ${i} ${"T".repeat(140)}`,
          repoUrl: `https://github.com/max/p${i}`,
          techStack: Array.from({ length: 25 }, (_, j) => `Tech${j}`),
          highlights: Array.from({ length: 8 }, (_, j) =>
            `Highlight ${j} ${"word ".repeat(60)}`.trim(),
          ),
          visible: true,
          order: i,
        })),
        education: Array.from({ length: 10 }, (_, i) => ({
          id: `edu_max_${i}`,
          institution: `University ${i} ${"U".repeat(150)}`,
          major: `Major ${i}`,
          periodOrGpa: "2027",
        })),
        experience: Array.from({ length: 10 }, (_, i) => ({
          id: `exp_max_${i}`,
          organization: `Org ${i}`,
          role: `Role ${i}`,
          period: "2026",
          highlights: Array.from({ length: 8 }, (_, j) =>
            `Exp highlight ${j} ${"h ".repeat(150)}`.trim(),
          ),
        })),
      };
      const buffer = await renderAtsResumePdfBuffer(cv);
      expect(buffer.byteLength).toBeLessThanOrEqual(500 * 1024);
      expect(extractPdfText(buffer).pages).toBe(1);
    },
    30000,
  );
});

// ---------------------------------------------------------------------------
// UI contract: preview sheet & builder client (Stitch 03, INDEX rules)
// ---------------------------------------------------------------------------

describe("QA TASK-05 UI SSR contract", () => {
  it("TC-05-43 live preview shows only visible projects/skills and empty-state guidance", () => {
    const cv = makeCvData();
    cv.projects[1]!.visible = false;
    cv.projects[1]!.title = "HIDDEN_PREVIEW_TITLE";
    const html = renderToStaticMarkup(React.createElement(CvPreviewSheet, { cvData: cv }));
    expect(html).toContain("QA TESTER");
    expect(html).toContain("QA Project One");
    expect(html).not.toContain("HIDDEN_PREVIEW_TITLE");
    expect(html).toContain("Languages:");
    expect(html).toContain("TypeScript, Python");

    const noneVisible = renderToStaticMarkup(
      React.createElement(CvPreviewSheet, {
        cvData: makeCvData({
          projects: [{ ...makeCvData().projects[0]!, visible: false }],
        }),
      }),
    );
    expect(noneVisible).toContain("No visible projects yet");
  });

  it("TC-05-44 hydration never hands duplicate project repositoryIds to the editor", async () => {
    // CvBuilderClient addresses projects purely by repositoryId
    // (handleUpdateProject/handleToggleProjectVisibility rewrite ALL matches)
    // and keys rows by repositoryId, so the service layer must never return
    // duplicates to the client — even when stored DB JSON contains them.
    const dup = makeCvData();
    dup.projects.push({ ...dup.projects[0]!, title: "Duplicate Loaded Title", order: 2 });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: dup }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    const result = await getOrHydrateUserPortfolio("user_qa");
    const ids = result.cvData.projects.map((p) => p.repositoryId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("TC-05-45 builder SSR: split-pane contracts, controls, no sidebar/CDN/demo strings", () => {
    const html = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: makeCvData(),
        initialAnalyzedRepoCount: 2,
        username: "qauser",
      }),
    );
    expect(html).toContain("Technical CV Builder");
    expect(html).toContain("Auto-filled from 2 GitHub repos");
    expect(html).toContain("Reset from AI");
    expect(html).toContain("Export ATS PDF");
    expect(html).toContain("Personal Header");
    expect(html).toContain("Aggregated Technical Skills");
    expect(html).toContain("Featured GitHub Projects (2)");
    expect(html).toContain("Education (1)");
    expect(html).toContain("Experience (1)");
    expect(html).toContain('aria-label="Move QA Project One up"');
    expect(html).toContain('aria-label="Move QA Project Two down"');
    expect(html).toContain('aria-label="Hide project from CV"');
    expect(html).toContain("xl:grid-cols-12");
    expect(html).toContain("xl:col-span-5");
    expect(html).toContain("xl:col-span-7");
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("material-symbols-outlined");
    expect(html).not.toContain("@minhnguyen");
    expect(html).not.toContain("cdn.tailwindcss.com");
  });

  it("TC-05-46 builder inputs carry maxlength guards matching server Zod maxima (name 120 / highlight 320)", () => {
    const html = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: makeCvData(),
        initialAnalyzedRepoCount: 1,
        username: "qauser",
      }),
    );
    // React SSR emits the DOM property spelling `maxLength`; HTML attribute
    // names are case-insensitive in browsers, so the guard check is too
    // (Retest #1 correction of the Run #1 regex, which demanded lowercase).
    expect(html).toMatch(/<input[^>]*maxLength="120"/i);
    expect(html).toMatch(/<textarea[^>]*maxLength="320"/i);
  });

  it("TC-05-53 builder SSR carries maxlength guards on every bounded field family", () => {
    const html = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: makeCvData(),
        initialAnalyzedRepoCount: 1,
        username: "qauser",
      }),
    );
    const count = (value: string) =>
      (html.match(new RegExp(`maxLength="${value}"`, "gi")) ?? []).length;
    expect(count("120")).toBeGreaterThanOrEqual(3); // fullName + edu period + exp period
    expect(count("180")).toBeGreaterThanOrEqual(3); // headline + email + institution
    expect(count("300")).toBeGreaterThanOrEqual(2); // githubUrl + linkedinUrl
    expect(count("60")).toBeGreaterThanOrEqual(3); // skill input + per-project tag inputs
    expect(count("160")).toBeGreaterThanOrEqual(5); // project titles + major + org + role
    expect(count("320")).toBeGreaterThanOrEqual(2); // project + experience highlight textareas
  });
});

// ---------------------------------------------------------------------------
// Retest #1 probes (post BUG-05-01..06 fix): completeness beyond page count,
// mono-font Vietnamese, validator edges, ownership edge, maximal auto-fit audit
// ---------------------------------------------------------------------------

describe("QA TASK-05 retest probes (Retest #1)", () => {
  it("TC-05-48 realistic 6-project CV fits 1 page WITHOUT dropping any picker-visible content", async () => {
    if (!hasPdftotext()) return;
    const projects = Array.from({ length: 6 }, (_, i) => ({
      repositoryId: `repo_complete_${i}`,
      fullName: `qauser/complete-${i}`,
      title: `Complete Project ${i}`,
      repoUrl: `https://github.com/qauser/complete-${i}`,
      techStack: ["TypeScript", "Next.js"],
      highlights: [0, 1, 2, 3].map(
        (j) => `Marker${i}bullet${j} delivered measurable quality outcome number ${j}.`,
      ),
      visible: true,
      order: i,
    }));
    const cv = makeCvData({ projects });
    const { text, pages } = extractPdfText(await renderAtsResumePdfBuffer(cv));
    expect(pages).toBe(1);
    for (let i = 0; i < 6; i += 1) {
      expect(text).toContain(`Complete Project ${i}`);
      for (let j = 0; j < 4; j += 1) {
        expect(text).toContain(`Marker${i}bullet${j}`);
      }
    }
  });

  it("TC-05-49 Vietnamese diacritics survive in sans AND mono PDF fields (tech stack, periods)", async () => {
    if (!hasPdftotext()) return;
    const cv = makeCvData();
    cv.header.fullName = "Nguyễn Văn Đức";
    cv.education[0]!.institution = "Đại học Công nghệ Thông tin";
    cv.education[0]!.periodOrGpa = "Tháng 6 2026";
    cv.projects[0]!.title = "Hệ thống đề xuất";
    cv.projects[0]!.techStack = ["Máy học", "Cơ sở dữ liệu"];
    cv.projects[0]!.highlights = ["Xây dựng hệ thống đề xuất bằng học máy."];
    cv.experience[0]!.organization = "Công ty Phần mềm";
    cv.experience[0]!.role = "Thực tập sinh";
    cv.experience[0]!.period = "Tháng 1 — Tháng 6 2026";
    cv.experience[0]!.highlights = ["Kiểm thử tự động phần mềm."];
    cv.skills.languages = ["Lập trình"];
    const { text } = extractPdfText(await renderAtsResumePdfBuffer(cv));
    expect(text).toContain("NGUYỄN");
    expect(text).toContain("Đại học Công nghệ Thông tin");
    expect(text).toContain("Hệ thống đề xuất");
    expect(text).toContain("Máy học");
    expect(text).toContain("Cơ sở dữ liệu");
    expect(text).toContain("Xây dựng hệ thống");
    expect(text).toContain("Công ty Phần mềm");
    expect(text).toContain("Thực tập sinh");
    expect(text).toContain("Kiểm thử tự động");
    expect(text).toContain("Lập trình");
  });

  it("TC-05-50 email/URL validators reject malformed/scheme payloads, keep bare domains, normalize whitespace URLs safely", () => {
    const withEmail = (email: string) => {
      const cv = makeCvData();
      cv.header.email = email;
      return cvDataSchema.safeParse(cv).success;
    };
    const withGithub = (githubUrl: string) => {
      const cv = makeCvData();
      cv.header.githubUrl = githubUrl;
      return cvDataSchema.safeParse(cv).success;
    };
    expect(withEmail("qa.tester@university.edu")).toBe(true);
    expect(withEmail("not an email@university.edu")).toBe(false);
    expect(withEmail("qa@@university.edu")).toBe(false);
    expect(withGithub("github.com/qauser")).toBe(true);
    expect(withGithub("www.github.com/qauser")).toBe(true);
    expect(withGithub("//evil.example/phish")).toBe(false);
    expect(withGithub("java\nscript:alert(1)")).toBe(false);
    expect(withGithub(" data:text/html,boom ")).toBe(false);
    // Retest #1 correction: a literal space in an https path is accepted by the
    // WHATWG URL parser (as in Zod .url()) and percent-encoded downstream;
    // the safety property is that no raw space/control reaches the PDF href.
    const href = toSafeHttpUrl("https://github.com/a b");
    expect(href).not.toBeNull();
    expect(href).not.toContain(" ");
    expect(href).not.toMatch(/[\r\n]/);
  });

  it("TC-05-51 zero synced rows + existing projects: ghost repositoryId rejected unconditionally (BUG-05-07)", async () => {
    // Retest #2: BUG-05-07 fix (ae46bbc) replaced the conditional
    // `enforceOwnership` bypass with an unconditional allowedRepoIds check.
    // Original Retest #1 repro: zero repository rows AND pre-existing saved
    // projects used to persist a crafted ghost repositoryId. Now the ghost
    // must throw PortfolioValidationError and nothing may be persisted.
    const saved = makeCvData();
    const ghost = makeCvData({
      projects: [{ ...saved.projects[0]!, repositoryId: "repo_ghost_when_no_repos" }],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    await expect(updateUserPortfolio("user_qa", { cvDataJson: ghost }, FIXED_NOW)).rejects.toBeInstanceOf(
      PortfolioValidationError,
    );
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-05-55 zero synced rows: mixed payload (kept saved id + ghost id) is rejected wholesale, nothing persisted", async () => {
    const saved = makeCvData();
    const mixed = makeCvData({
      projects: [
        { ...saved.projects[0]! },
        { ...saved.projects[1]!, repositoryId: "repo_ghost_mixed_second" },
      ],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    await expect(updateUserPortfolio("user_qa", { cvDataJson: mixed }, FIXED_NOW)).rejects.toBeInstanceOf(
      PortfolioValidationError,
    );
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-05-56 zero synced rows: editing/deleting among previously saved projects still succeeds (continuity guard)", async () => {
    const saved = makeCvData();
    const edited = makeCvData({
      header: { ...saved.header, fullName: "QA Tester Edited" },
      projects: [{ ...saved.projects[0]!, title: "QA Project One Edited", order: 4 }],
    });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    const result = await updateUserPortfolio("user_qa", { cvDataJson: edited }, FIXED_NOW);
    expect(result.cvData.header.fullName).toBe("QA Tester Edited");
    expect(result.cvData.projects.map((p) => p.repositoryId)).toEqual(["repo_qa_1"]);
    expect(result.cvData.projects[0]?.title).toBe("QA Project One Edited");
    expect(result.cvData.projects.map((p) => p.order)).toEqual([0]);
    expect(portfolioUpdateMock).toHaveBeenCalledTimes(1);
  });

  it("TC-05-57 zero synced rows: fail-closed when saved CV has no projects or is invalid; empty-project edits still save", async () => {
    // (a) Valid saved CV with zero projects: adding any project is rejected,
    // because the allowed set (previously saved ids) is empty.
    const savedEmpty = makeCvData({ projects: [] });
    const withProject = makeCvData();
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: savedEmpty }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    await expect(
      updateUserPortfolio("user_qa", { cvDataJson: withProject }, FIXED_NOW),
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(portfolioUpdateMock).not.toHaveBeenCalled();

    // (b) Invalid saved CV ({}): empty-project edit succeeds and persists;
    // this is the legitimate first-save/no-analysis UI flow (no add-project
    // control exists in CvBuilderClient; projects only come from owned
    // analyzed repos).
    portfolioUpdateMock.mockClear();
    const headerOnly = makeCvData({ projects: [], header: { ...savedEmpty.header, fullName: "First Save Name" } });
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: {} }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    const result = await updateUserPortfolio("user_qa", { cvDataJson: headerOnly }, FIXED_NOW);
    expect(result.cvData.projects).toEqual([]);
    expect(result.cvData.header.fullName).toBe("First Save Name");
    expect(portfolioUpdateMock).toHaveBeenCalledTimes(1);
  });

  it("TC-05-58 zero synced rows: resetFromAi re-aggregates to empty projects without ownership rejection, preserves education/experience", async () => {
    const saved = makeCvData();
    userFindUniqueMock.mockResolvedValueOnce(USER_ROW);
    portfolioFindUniqueMock.mockResolvedValueOnce(portfolioRow({ cvDataJson: saved }));
    repositoryFindManyMock.mockResolvedValueOnce([]);
    echoPortfolioUpdate();
    const result = await updateUserPortfolio("user_qa", { resetFromAi: true }, FIXED_NOW);
    expect(result.cvData.projects).toEqual([]);
    expect(result.cvData.education).toEqual(saved.education);
    expect(result.cvData.experience).toEqual(saved.experience);
    expect(portfolioUpdateMock).toHaveBeenCalledTimes(1);
  });

  it("TC-05-52 schema-maximal CV auto-fit audit: 1 page, first projects retained (characterization of Tier-3 budget)", async () => {
    if (!hasPdftotext()) return;
    const cv: CvData = {
      header: {
        fullName: "Max Content Person",
        headline: "x".repeat(180),
        email: "m@example.io",
        githubUrl: "https://github.com/max",
        linkedinUrl: "",
      },
      skills: {
        languages: Array.from({ length: 30 }, (_, i) => `Lang${i}`),
        frameworks: Array.from({ length: 30 }, (_, i) => `Frame${i}`),
        devopsAndDb: Array.from({ length: 30 }, (_, i) => `Dev${i}`),
      },
      projects: Array.from({ length: 20 }, (_, i) => ({
        repositoryId: `repo_max_${i}`,
        fullName: `max/p${i}`,
        title: `Project Title Number ${i}`,
        repoUrl: `https://github.com/max/p${i}`,
        techStack: Array.from({ length: 8 }, (_, j) => `Tech${j}`),
        highlights: Array.from({ length: 8 }, (_, j) => `Highlight${i}mark${j} ${"word ".repeat(20)}`.trim()),
        visible: true,
        order: i,
      })),
      education: Array.from({ length: 10 }, (_, i) => ({
        id: `edu_max_${i}`,
        institution: `University ${i}`,
        major: `Major ${i}`,
        periodOrGpa: "2027",
      })),
      experience: Array.from({ length: 10 }, (_, i) => ({
        id: `exp_max_${i}`,
        organization: `Org ${i}`,
        role: `Role ${i}`,
        period: "2026",
        highlights: [`Expmark${i} ${"h ".repeat(20)}`.trim()],
      })),
    };
    const buffer = await renderAtsResumePdfBuffer(cv);
    expect(buffer.byteLength).toBeLessThanOrEqual(500 * 1024);
    const { text, pages } = extractPdfText(buffer);
    expect(pages).toBe(1);
    // Characterization (quantified in the Retest Update): Tier-3 keeps the
    // first 6 projects and truncates over-budget entries rather than paginating.
    expect(text).toContain("Project Title Number 0");
    const retained = Array.from({ length: 20 }, (_, i) =>
      text.includes(`Project Title Number ${i}`),
    ).filter(Boolean).length;
    expect(retained).toBeGreaterThanOrEqual(1);
    expect(retained).toBeLessThanOrEqual(6);
  }, 30000);

  it("TC-05-54 bundled Liberation fonts exist locally, are registered, and Docker copies public/", () => {
    const { existsSync, statSync } = require("node:fs") as typeof import("node:fs");
    for (const name of [
      "LiberationSans-Regular.ttf",
      "LiberationSans-Bold.ttf",
      "LiberationMono-Regular.ttf",
    ]) {
      const fontPath = path.join(process.cwd(), "public/fonts", name);
      expect(existsSync(fontPath)).toBe(true);
      expect(statSync(fontPath).size).toBeGreaterThan(100 * 1024);
    }
    const pdfSource = readFileSync(
      path.join(process.cwd(), "src/components/cv/AtsResumePdf.tsx"),
      "utf8",
    );
    expect(pdfSource).toContain("GitFolioSans");
    expect(pdfSource).toContain("GitFolioMono");
    expect(pdfSource).not.toMatch(/Font\.register\([^)]*https?:\/\//);
    const dockerfile = readFileSync(path.join(process.cwd(), "Dockerfile"), "utf8");
    expect(dockerfile).toContain("/app/public ./public");
  });
});

// ---------------------------------------------------------------------------
// Build config guard (AGENTS.md watchlist: standalone Docker build)
// ---------------------------------------------------------------------------

describe("QA TASK-05 build config", () => {
  it("TC-05-47 next.config keeps @react-pdf/renderer as a server external package", () => {
    const configPath = path.join(process.cwd(), "next.config.ts");
    const source = readFileSync(configPath, "utf8");
    expect(source).toContain("serverExternalPackages");
    expect(source).toContain("@react-pdf/renderer");
  });
});
