import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Independent QA suite for EXT-03 (v1.1.0 — GitHub Profile README generator).
 * Derived strictly from:
 * - agent/TASK_BACKLOG.md §3 (EXT-UX/EXT-03/EXT-04 approved scope; EXT-03 deliverable)
 * - doc/en/FUTURE_EXTENSIONS.md EXT-03
 * - doc/en/SRS.md FR-06, FR-07, NFR-01, NFR-02, NFR-04, NFR-05, NFR-06
 * - doc/en/DIAGRAM.md modular monolith boundaries
 * - agent/AGENTS.md §3 API contracts, §7 post-MVP extension rules
 * - prisma/schema.prisma (User/Portfolio/Repository/RepoAnalysis models)
 *
 * Fixtures, names, URLs and test data below are independently chosen. Prisma,
 * auth-guard, lib/auth, logger and next/navigation are mocked at the module
 * boundary; the real template renderer, service, API route, README preview and
 * React components run.
 */

const {
  requireAuthSessionMock,
  authMock,
  userFindUniqueMock,
  userUpdateMock,
  loggerErrorMock,
  redirectMock,
  listUserReadmeRepositoriesMock,
} = vi.hoisted(() => ({
  requireAuthSessionMock: vi.fn(),
  authMock: vi.fn(),
  userFindUniqueMock: vi.fn(),
  userUpdateMock: vi.fn(),
  loggerErrorMock: vi.fn(),
  redirectMock: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  listUserReadmeRepositoriesMock: vi.fn(),
}));

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("@/lib/auth", () => ({
  auth: (...args: unknown[]) => authMock(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => userFindUniqueMock(...args),
      update: (...args: unknown[]) => userUpdateMock(...args),
    },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: (...args: unknown[]) => loggerErrorMock(...args),
  },
}));

vi.mock("@/services/readme.service", () => ({
  listUserReadmeRepositories: (...args: unknown[]) =>
    listUserReadmeRepositoriesMock(...args),
}));

vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => redirectMock(...(args as [string])),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { GET, PUT } from "@/app/api/readme/profile/route";
import ProfileReadmeStudioPage from "@/app/dashboard/readme/profile/page";
import ReadmeStudioIndexPage from "@/app/dashboard/readme/page";
import { ProfileReadmeStudioClient } from "@/components/readme/ProfileReadmeStudioClient";
import { ReadmePreview } from "@/components/readme/ReadmePreview";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import {
  MAX_README_MARKDOWN_LENGTH,
  aggregateLanguageBreakdown,
  escapeMarkdownLinkDestination,
  evaluateProfileReadmeCompleteness,
  profileReadmeUpdateInputSchema,
  renderGitHubProfileReadme,
  type ProfileReadmeSourceSummary,
  type SerializedProfileReadmeDraft,
} from "@/services/profile-readme-template";
import {
  ProfileReadmeUserNotFoundError,
  ProfileReadmeValidationError,
  getOrCreateProfileReadmeDraft,
  updateProfileReadmeDraft,
} from "@/services/profile-readme.service";
import type {
  ReadmeRepositorySummary,
  SerializedReadmeDraft,
} from "@/services/readme-template";

const QA_ID = "usr_ext03_qa";
const QA_USERNAME = "qaverity";
const QA_LEDGER_ID = "repo_ext03_ledger";
const QA_HIDDEN_ID = "repo_ext03_hidden";
const QA_FORK_ID = "repo_ext03_fork";
const QA_SAVED_AT = "2026-12-24T02:00:00.000Z";
const QA_NOW = new Date("2026-12-24T03:30:00.000Z");
const ORIGINAL_APP_URL = process.env.NEXT_PUBLIC_APP_URL;
const QA_APP_URL = "https://qa.gitfolio.test";

function makeEmptyCv() {
  return {
    header: {
      fullName: "",
      headline: "",
      email: "",
      githubUrl: "",
      linkedinUrl: "",
    },
    skills: {
      languages: [],
      frameworks: [],
      devopsAndDb: [],
    },
    projects: [],
    education: [],
    experience: [],
  };
}

function makeCv() {
  return {
    header: {
      fullName: "Quinn Avery",
      headline: "Platform Engineering Intern",
      email: "quinn.avery@example.org",
      githubUrl: "https://github.com/qaverity",
      linkedinUrl: "https://linkedin.com/in/quinnavery",
    },
    skills: {
      languages: ["TypeScript", "C#"],
      frameworks: ["Next.js", "ASP.NET Core"],
      devopsAndDb: ["PostgreSQL", "Docker", ".NET"],
    },
    projects: [
      {
        repositoryId: QA_LEDGER_ID,
        fullName: "qaverity/qa-ledger",
        title: "Pulse Ledger",
        repoUrl: "https://github.com/qaverity/qa-ledger",
        techStack: ["TypeScript", "Next.js", "PostgreSQL"],
        highlights: ["Built deterministic ledger endpoints with tested schedules."],
        providerUsed: "GEMINI" as const,
        confidenceScore: 0.92,
        visible: true,
        order: 0,
      },
      {
        repositoryId: QA_HIDDEN_ID,
        fullName: "qaverity/hidden-lab",
        title: "HIDDEN_LAB_SHOULD_NOT_APPEAR",
        repoUrl: "https://github.com/qaverity/hidden-lab",
        techStack: ["Rust"],
        highlights: ["This project is intentionally hidden from the public CV."],
        providerUsed: "GEMINI" as const,
        confidenceScore: 0.88,
        visible: false,
        order: 1,
      },
    ],
    education: [],
    experience: [],
  };
}

function makeAnalysis(overrides: Record<string, unknown> = {}) {
  return {
    projectTitle: "Pulse Ledger",
    oneLineSummary: "Deterministic accounting service for campus clubs.",
    problemSolved: "Clubs lacked a transparent way to track shared budgets.",
    architectureSummary:
      "Layered TypeScript service with PostgreSQL persistence and Dockerized deployment.",
    techStack: ["TypeScript", "Next.js", "PostgreSQL", "Docker"],
    cvHighlights: [
      "Built deterministic ledger endpoints with tested schedules.",
      "Modeled club budgets in PostgreSQL with Prisma migrations.",
      "Containerized the service for repeatable deployment.",
    ],
    readmeDraft: {
      badges: ["TypeScript", "Next.js"],
      features: ["Deterministic ledger reconciliation"],
      prerequisites: ["Node.js 24 LTS"],
      installationSteps: ["pnpm install"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "prisma/schema.prisma"],
    confidenceScore: 0.92,
    ...overrides,
  };
}

function makePortfolio(overrides: Record<string, unknown> = {}) {
  return {
    id: "port_ext03_qa",
    userId: QA_ID,
    slug: QA_USERNAME,
    theme: "MINIMAL_LIGHT",
    status: "PUBLISHED",
    cvDataJson: makeCv(),
    publishedAt: QA_NOW,
    updatedAt: QA_NOW,
    ...overrides,
  };
}

function makeRepositories() {
  return [
    {
      id: QA_LEDGER_ID,
      userId: QA_ID,
      githubRepoId: 91001,
      name: "qa-ledger",
      fullName: "qaverity/qa-ledger",
      description: "Club budget ledger service",
      htmlUrl: "https://github.com/qaverity/qa-ledger",
      defaultBranch: "main",
      lastCommitSha: "sha_ledger_ext03",
      primaryLanguage: "TypeScript",
      languagesJson: { TypeScript: 32000, SQL: 6000, CSS: 2000 },
      stars: 17,
      isFork: false,
      relevanceScore: 92,
      pushedAt: QA_NOW,
      syncedAt: QA_NOW,
      analyses: [
        {
          id: "analysis_ext03_ledger",
          providerUsed: "GEMINI",
          resultJson: makeAnalysis(),
          createdAt: QA_NOW,
        },
      ],
    },
    {
      id: QA_HIDDEN_ID,
      userId: QA_ID,
      githubRepoId: 91002,
      name: "hidden-lab",
      fullName: "qaverity/hidden-lab",
      description: "Hidden exploratory project",
      htmlUrl: "https://github.com/qaverity/hidden-lab",
      defaultBranch: "main",
      lastCommitSha: "sha_hidden_ext03",
      primaryLanguage: "Rust",
      languagesJson: { Rust: 40000 },
      stars: 3,
      isFork: false,
      relevanceScore: 40,
      pushedAt: QA_NOW,
      syncedAt: QA_NOW,
      analyses: [],
    },
    {
      id: QA_FORK_ID,
      userId: QA_ID,
      githubRepoId: 91003,
      name: "forked-php",
      fullName: "qaverity/forked-php",
      description: "Fork that must be excluded",
      htmlUrl: "https://github.com/qaverity/forked-php",
      defaultBranch: "main",
      lastCommitSha: "sha_fork_ext03",
      primaryLanguage: "PHP",
      languagesJson: { PHP: 999999 },
      stars: 900,
      isFork: true,
      relevanceScore: 5,
      pushedAt: QA_NOW,
      syncedAt: QA_NOW,
      analyses: [],
    },
  ];
}

function makeUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: QA_ID,
    githubId: "gh_ext03_qa",
    username: QA_USERNAME,
    displayName: "Quinn Avery",
    email: "quinn.avery@example.org",
    avatarUrl: "https://avatars.githubusercontent.com/u/98765",
    headline: "Platform Engineering Intern",
    bio: "Builds tested tooling for student teams.",
    socialLinksJson: {
      showCvDownload: false,
      linkedinUrl: "https://linkedin.com/in/quinnavery",
      note: "preserve-me",
    },
    portfolio: makePortfolio(),
    repositories: makeRepositories(),
    ...overrides,
  };
}

function makeStarterUserRow() {
  return makeUserRow({
    headline: null,
    bio: null,
    email: null,
    socialLinksJson: {},
    portfolio: makePortfolio({
      status: "DRAFT",
      publishedAt: null,
      cvDataJson: makeEmptyCv(),
    }),
    repositories: [],
  });
}

function authAsUser() {
  requireAuthSessionMock.mockResolvedValue({
    session: { user: { id: QA_ID, username: QA_USERNAME } },
    response: null,
  });
}

function renderProfileClient(
  summary: ProfileReadmeSourceSummary,
  firstRepositoryId: string | null,
  overrides: Partial<{
    markdownContent: string;
    updatedAt: string | null;
    isCustomSaved: boolean;
    profile: {
      username: string;
      displayName: string;
      portfolioSlug: string | null;
      portfolioStatus: "DRAFT" | "PUBLISHED";
      publicPortfolioUrl: string | null;
    };
  }> = {}
) {
  const draft: SerializedProfileReadmeDraft = {
    markdownContent:
      overrides.markdownContent ??
      "# Hi, I'm Quinn Avery\n\n## Connect\n\n## Tech Stack\n\n## Language Stats\n\n## Featured Projects\n",
    updatedAt: overrides.updatedAt ?? null,
    isCustomSaved: overrides.isCustomSaved ?? false,
  };
  const profile = overrides.profile ?? {
    username: QA_USERNAME,
    displayName: "Quinn Avery",
    portfolioSlug: QA_USERNAME,
    portfolioStatus: summary.portfolioStatus,
    publicPortfolioUrl:
      summary.portfolioStatus === "PUBLISHED"
        ? `${QA_APP_URL}/u/${QA_USERNAME}`
        : null,
  };
  return renderToStaticMarkup(
    React.createElement(ProfileReadmeStudioClient, {
      initialDraft: draft,
      initialSourceSummary: summary,
      profile,
      firstRepositoryId,
    })
  );
}

describe("EXT-03 QA: Profile README rendering, hydration and GFM safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = QA_APP_URL;
  });

  afterEach(() => {
    if (ORIGINAL_APP_URL === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
    }
  });

  it("TC-EXT03-01: fresh OAuth user with zero repos, zero skills and DRAFT portfolio gets a complete editable starter draft", async () => {
    userFindUniqueMock.mockResolvedValueOnce(makeStarterUserRow());

    const result = await getOrCreateProfileReadmeDraft(QA_ID);

    expect(result.sourceSummary).toEqual({
      syncedRepoCount: 0,
      analyzedRepoCount: 0,
      totalStars: 0,
      hasCvSkills: false,
      portfolioStatus: "DRAFT",
      hydrationLevel: "starter",
    });
    expect(result.profile.publicPortfolioUrl).toBeNull();
    expect(result.draft.isCustomSaved).toBe(false);
    expect(result.draft.updatedAt).toBeNull();

    const md = result.draft.markdownContent;
    expect(md).toContain("# Hi, I'm Quinn Avery");
    expect(md).toContain("Welcome to my GitHub profile (`@qaverity`)");
    expect(md).toContain("https://github.com/qaverity");
    expect(md).not.toContain("Live%20Portfolio");
    expect(md).not.toContain("/u/qaverity");
    expect(md).not.toContain("github-readme-stats");
    expect(md).toContain("Sync & analyze repositories on GitFolio AI");
    expect(md).toContain("Sync your public GitHub repositories in GitFolio AI");
    expect(md).toContain("Analyze repositories on GitFolio AI");
    expect(md).toContain("*Generated & verified via GitFolio AI*");

    expect(result.completeness.completedCount).toBe(5);
    expect(result.completeness.totalCount).toBe(5);
    expect(result.completeness.hasBalancedCodeFences).toBe(true);
    expect(result.completeness.hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-02: metadata hydration uses curated CV skills/projects, includes non-fork languages and hides visible:false projects", async () => {
    userFindUniqueMock.mockResolvedValueOnce(
      makeUserRow({
        portfolio: makePortfolio({ status: "DRAFT", cvDataJson: makeCv() }),
        repositories: makeRepositories().map((repo) => ({ ...repo, analyses: [] })),
      })
    );

    const result = await getOrCreateProfileReadmeDraft(QA_ID);

    expect(result.sourceSummary).toEqual({
      syncedRepoCount: 2,
      analyzedRepoCount: 0,
      totalStars: 20,
      hasCvSkills: true,
      portfolioStatus: "DRAFT",
      hydrationLevel: "metadata",
    });
    expect(result.profile.publicPortfolioUrl).toBeNull();
    expect(result.draft.isCustomSaved).toBe(false);

    const md = result.draft.markdownContent;
    expect(md).toContain("Pulse Ledger");
    expect(md).toContain("Next.js");
    expect(md).toContain("ASP.NET Core");
    expect(md).toContain("PostgreSQL");
    expect(md).toContain("Docker");
    expect(md).toContain("https://img.shields.io/badge/C%23-");
    expect(md).toContain("https://img.shields.io/badge/ASP.NET%20Core-");
    expect(md).not.toContain("HIDDEN_LAB_SHOULD_NOT_APPEAR");
    expect(md).not.toContain("hidden-lab");
    expect(md).not.toContain("Live%20Portfolio");
    expect(md).not.toContain("/u/qaverity");
    expect(md).not.toContain("PHP");
    expect(md).not.toContain("999999");

    expect(result.completeness.completedCount).toBe(5);
    expect(result.completeness.hasBalancedCodeFences).toBe(true);
    expect(result.completeness.hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-03: AI-analyzed Level 3 draft includes PUBLISHED portfolio link, grounded project metadata and non-fork language stats", async () => {
    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());

    const result = await getOrCreateProfileReadmeDraft(QA_ID);

    expect(result.sourceSummary).toEqual({
      syncedRepoCount: 2,
      analyzedRepoCount: 1,
      totalStars: 20,
      hasCvSkills: true,
      portfolioStatus: "PUBLISHED",
      hydrationLevel: "ai-grounded",
    });
    expect(result.profile.publicPortfolioUrl).toBe(`${QA_APP_URL}/u/${QA_USERNAME}`);

    const md = result.draft.markdownContent;
    expect(md).toContain("# Hi, I'm Quinn Avery");
    expect(md).toContain("**Platform Engineering Intern**");
    expect(md).toContain("Builds tested tooling for student teams.");
    expect(md).toContain("mailto:quinn.avery@example.org");
    expect(md).toContain("https://linkedin.com/in/quinnavery");
    expect(md).toContain("Live%20Portfolio");
    expect(md).toContain(`${QA_APP_URL}/u/${QA_USERNAME}`);
    expect(md).toContain("Pulse Ledger");
    expect(md).toContain("Deterministic accounting service for campus clubs.");
    expect(md).not.toContain("HIDDEN_LAB_SHOULD_NOT_APPEAR");
    expect(md).not.toContain("hidden-lab");
    expect(md).toContain("| Rust | `█████░░░░░` | 50.0% |");
    expect(md).toContain("| TypeScript | `████░░░░░░` | 40.0% |");
    expect(md).not.toContain("PHP");
    expect(md).not.toContain("999999");
    expect(md).toContain("**Public Repositories:** 2 · **Total Stars:** 20 · **AI-Analyzed Projects:** 1");

    expect(result.completeness.completedCount).toBe(5);
    expect(result.completeness.hasBalancedCodeFences).toBe(true);
    expect(result.completeness.hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-04: saved custom draft wins over regeneration and malformed cvDataJson degrades without crashing", async () => {
    const savedMarkdown = "# Saved by QA\n\n## Connect\n\nCustom draft content.\n";
    userFindUniqueMock.mockResolvedValueOnce(
      makeUserRow({
        socialLinksJson: {
          showCvDownload: false,
          linkedinUrl: "https://linkedin.com/in/quinnavery",
          profileReadmeMarkdown: savedMarkdown,
          profileReadmeUpdatedAt: QA_SAVED_AT,
        },
      })
    );

    const saved = await getOrCreateProfileReadmeDraft(QA_ID);
    expect(saved.draft).toEqual({
      markdownContent: savedMarkdown,
      updatedAt: QA_SAVED_AT,
      isCustomSaved: true,
    });
    expect(saved.completeness.intro).toBe(true);
    expect(saved.completeness.socialLinks).toBe(true);
    expect(saved.completeness.completedCount).toBe(2);
    expect(saved.sourceSummary.hydrationLevel).toBe("ai-grounded");

    userFindUniqueMock.mockResolvedValueOnce(
      makeUserRow({
        portfolio: makePortfolio({ cvDataJson: { broken: true } }),
        repositories: [makeRepositories()[0]],
      })
    );
    const malformed = await getOrCreateProfileReadmeDraft(QA_ID);
    expect(malformed.sourceSummary.hasCvSkills).toBe(false);
    expect(malformed.sourceSummary.hydrationLevel).toBe("ai-grounded");
    expect(malformed.draft.isCustomSaved).toBe(false);
    expect(malformed.draft.markdownContent).toContain("Pulse Ledger");
    expect(malformed.draft.markdownContent).toContain("Deterministic accounting service for campus clubs.");
    expect(malformed.completeness.hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-05: language aggregation excludes forks/invalid bytes, merges case variants, caps top-5 and builds 10-block bars", () => {
    const stats = aggregateLanguageBreakdown([
      {
        isFork: false,
        languagesJson: {
          TypeScript: 50000,
          Python: 30000,
          "C#": 10000,
          "c#": 5000,
          Go: 5000,
          Rust: -100,
          Ruby: 0,
          Shell: Number.NaN,
          Java: Number.POSITIVE_INFINITY,
          "": 123,
        },
      },
      {
        isFork: false,
        languagesJson: {
          Python: 10000,
          TypeScript: 0,
          HTML: 5000,
          CSS: 1000,
        },
      },
      {
        isFork: true,
        languagesJson: { PHP: 999999 },
      },
      { isFork: false, languagesJson: null },
    ]);

    expect(stats).toHaveLength(5);
    expect(stats.map((item) => item.language)).toEqual([
      "TypeScript",
      "Python",
      "C#",
      "Go",
      "HTML",
    ]);
    expect(stats.map((item) => item.bytes)).toEqual([50000, 40000, 15000, 5000, 5000]);
    expect(stats.map((item) => item.percentage)).toEqual([43.1, 34.5, 12.9, 4.3, 4.3]);
    expect(stats.map((item) => item.bar)).toEqual([
      "████░░░░░░",
      "███░░░░░░░",
      "█░░░░░░░░░",
      "░░░░░░░░░░",
      "░░░░░░░░░░",
    ]);
    expect(stats.every((item) => item.bar.length === 10)).toBe(true);
    expect(stats.some((item) => item.language === "PHP")).toBe(false);
    expect(stats.some((item) => item.language === "CSS")).toBe(false);

    expect(aggregateLanguageBreakdown([])).toEqual([]);
    expect(
      aggregateLanguageBreakdown([
        { isFork: false, languagesJson: { Go: 0, Rust: -1, Java: Number.NaN } },
      ])
    ).toEqual([]);
  });

  it("TC-EXT03-06: GFM cell escaping preserves backslash+pipe parity and Shields.io badges encode special characters", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: QA_USERNAME,
        displayName: "Quinn Avery",
        githubUrl: "https://github.com/qaverity",
      },
      portfolio: null,
      skills: {
        languages: ["C#", "C++"],
        frameworks: ["ASP.NET Core", ".NET"],
        devopsAndDb: [],
      },
      languageStats: [
        { language: "C#", bytes: 100, percentage: 100, bar: "██████████" },
      ],
      projects: [
        {
          name: "pipe-demo",
          fullName: "qaverity/pipe-demo",
          title: "Pipe\\|Demo [v2]",
          htmlUrl: "https://github.com/qaverity/pipe-demo",
          summary: "Handles a\\|b and pipe | chars safely",
          techStack: ["C#", "C++", "ASP.NET Core", ".NET"],
          primaryLanguage: "C#",
          stars: 7,
        },
      ],
      stats: { totalPublicRepos: 1, totalStars: 7, analyzedRepoCount: 0 },
      hydrationLevel: "metadata",
    });

    expect(md).toContain("a\\\\\\|b and pipe \\| chars safely");
    expect(md).toContain("Demo v2");
    expect(md).not.toContain("[v2]");
    expect(md).toContain("https://img.shields.io/badge/C%23-");
    expect(md).toContain("https://img.shields.io/badge/C%2B%2B-");
    expect(md).toContain("https://img.shields.io/badge/ASP.NET%20Core-");
    expect(md).toContain("https://img.shields.io/badge/.NET-");

    const completeness = evaluateProfileReadmeCompleteness(md);
    expect(completeness.completedCount).toBe(5);
    expect(completeness.hasBalancedCodeFences).toBe(true);
    expect(completeness.hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-07: unsafe URL schemes, CRLF payloads and invalid emails are stripped from rendered Markdown", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: QA_USERNAME,
        displayName: "Quinn Avery",
        email: "bad\r\n@example.org",
        githubUrl: "javascript:alert(1)",
        linkedinUrl: "data:text/html,<script>alert(1)</script>",
      },
      portfolio: {
        slug: QA_USERNAME,
        status: "PUBLISHED",
        publicUrl: "javascript:alert(2)",
      },
      skills: { languages: ["TypeScript"], frameworks: [], devopsAndDb: [] },
      languageStats: [],
      projects: [
        {
          name: "unsafe-repo",
          fullName: "qaverity/unsafe-repo",
          title: "QA Unsafe Repo",
          htmlUrl: "javascript:alert(3)",
          summary: "Safe summary",
          techStack: ["TypeScript"],
          primaryLanguage: "TypeScript",
          stars: 0,
        },
      ],
      stats: { totalPublicRepos: 1, totalStars: 0, analyzedRepoCount: 0 },
      hydrationLevel: "metadata",
    });

    expect(md).not.toContain("javascript:");
    expect(md).not.toContain("data:text/html");
    expect(md).not.toContain("mailto:");
    expect(md).toContain("https://github.com/qaverity");
    expect(md).toContain("](/u/qaverity)");
    expect(md).toContain("QA Unsafe Repo");
    expect(md).toContain("Safe summary");
    expect(evaluateProfileReadmeCompleteness(md).completedCount).toBe(5);
  });

  it("TC-EXT03-08: ReadmePreview sanitizes Markdown links/images and renders raw HTML payloads inertly", () => {
    const malicious = [
      "# Safe Title",
      "",
      "[bad](javascript:alert(1))",
      "",
      "[proto](//evil.example/path)",
      "",
      "[data](data:text/html,payload)",
      "",
      "![img](data:image/svg+xml;base64,PHN2Zz4=)",
      "",
      "<script>window.__pwned = true</script>",
      "",
      "<img src=x onerror=alert(1)>",
      "",
      "[safe](https://example.com/safe)",
    ].join("\n");

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: malicious }));

    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).not.toContain('href="//evil.example');
    expect(html).not.toContain('href="data:');
    expect(html).not.toContain('src="data:');
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/<img[^>]+onerror/i);
    expect(html).toContain('href="https://example.com/safe"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("TC-EXT03-09: completeness evaluator ignores fenced headings, detects unbalanced fences and broken GFM tables, and accepts escaped pipes", () => {
    const fencedOnly = [
      "```markdown",
      "# Fake Heading",
      "## Tech Stack",
      "## Featured Projects",
      "```",
    ].join("\n");
    const fenced = evaluateProfileReadmeCompleteness(fencedOnly);
    expect(fenced.completedCount).toBe(0);
    expect(fenced.hasBalancedCodeFences).toBe(true);

    expect(
      evaluateProfileReadmeCompleteness("# Real\n```ts\nconst unclosed = true;").hasBalancedCodeFences
    ).toBe(false);

    const brokenTable = [
      "# Real",
      "| A | B |",
      "| :--- | :--- |",
      "| only one cell |",
    ].join("\n");
    expect(evaluateProfileReadmeCompleteness(brokenTable).hasValidGfmTables).toBe(false);

    const escapedPipeTable = [
      "| A | B |",
      "| :--- | :--- |",
      "| x \\| y | z |",
    ].join("\n");
    expect(evaluateProfileReadmeCompleteness(escapedPipeTable).hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-10: profileReadmeUpdateInputSchema accepts only strict save/regenerate shapes up to the size cap", () => {
    expect(profileReadmeUpdateInputSchema.safeParse({ regenerate: true }).success).toBe(true);
    expect(profileReadmeUpdateInputSchema.safeParse({ markdownContent: "# QA" }).success).toBe(true);
    expect(
      profileReadmeUpdateInputSchema.safeParse({
        markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH),
      }).success
    ).toBe(true);

    const rejected: unknown[] = [
      {},
      { regenerate: false },
      { regenerate: true, markdownContent: "# Mixed" },
      { markdownContent: "# Extra", extraField: true },
      { markdownContent: 42 },
      { markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH + 1) },
      null,
      "# raw string",
    ];
    for (const payload of rejected) {
      expect(profileReadmeUpdateInputSchema.safeParse(payload).success).toBe(false);
    }
  });
});

describe("EXT-03 QA: service persistence and defense-in-depth validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = QA_APP_URL;
  });

  afterEach(() => {
    if (ORIGINAL_APP_URL === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
    }
  });

  it("TC-EXT03-11: updateProfileReadmeDraft rejects malformed input and blank userId before touching the database", async () => {
    const invalidPayloads: unknown[] = [
      {},
      { regenerate: false },
      { regenerate: true, markdownContent: "# Mixed" },
      { markdownContent: "# Extra", extraField: true },
      { markdownContent: 12345 },
      { markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH + 1) },
      null,
    ];

    for (const payload of invalidPayloads) {
      await expect(updateProfileReadmeDraft(QA_ID, payload)).rejects.toBeInstanceOf(
        ProfileReadmeValidationError
      );
    }
    await expect(updateProfileReadmeDraft("   ", { regenerate: true })).rejects.toBeInstanceOf(
      ProfileReadmeValidationError
    );

    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-EXT03-12: valid save/regenerate preserves socialLinksJson keys, stamps ISO time, and missing user/blank ID reject cleanly", async () => {
    const custom = "# QA Custom\n\n## Connect\n\nSaved body\n";
    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());
    userUpdateMock.mockResolvedValueOnce({});

    const saved = await updateProfileReadmeDraft(QA_ID, { markdownContent: custom });
    expect(saved.draft.markdownContent).toBe(custom);
    expect(saved.draft.isCustomSaved).toBe(true);
    expect(saved.draft.updatedAt).not.toBeNull();
    expect(Number.isNaN(Date.parse(saved.draft.updatedAt ?? ""))).toBe(false);
    expect(saved.completeness.intro).toBe(true);
    expect(saved.completeness.socialLinks).toBe(true);

    const saveCall = userUpdateMock.mock.calls[0]?.[0] as {
      where: { id: string };
      data: { socialLinksJson: Record<string, unknown> };
    };
    expect(saveCall.where.id).toBe(QA_ID);
    expect(saveCall.data.socialLinksJson.showCvDownload).toBe(false);
    expect(saveCall.data.socialLinksJson.linkedinUrl).toBe("https://linkedin.com/in/quinnavery");
    expect(saveCall.data.socialLinksJson.note).toBe("preserve-me");
    expect(saveCall.data.socialLinksJson.profileReadmeMarkdown).toBe(custom);
    expect(saveCall.data.socialLinksJson.profileReadmeUpdatedAt).toBe(saved.draft.updatedAt);

    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());
    userUpdateMock.mockResolvedValueOnce({});
    const regenerated = await updateProfileReadmeDraft(QA_ID, { regenerate: true });
    expect(regenerated.draft.markdownContent).toContain("# Hi, I'm Quinn Avery");
    expect(regenerated.draft.markdownContent).toContain("Pulse Ledger");
    expect(regenerated.draft.isCustomSaved).toBe(true);
    expect(regenerated.completeness.hasValidGfmTables).toBe(true);
    expect(userUpdateMock).toHaveBeenCalledTimes(2);

    const regenCall = userUpdateMock.mock.calls[1]?.[0] as {
      where: { id: string };
      data: { socialLinksJson: Record<string, unknown> };
    };
    expect(regenCall.data.socialLinksJson.showCvDownload).toBe(false);
    expect(regenCall.data.socialLinksJson.note).toBe("preserve-me");
    expect(regenCall.data.socialLinksJson.profileReadmeMarkdown).toContain("Pulse Ledger");

    userFindUniqueMock.mockResolvedValueOnce(null);
    await expect(getOrCreateProfileReadmeDraft(QA_ID)).rejects.toBeInstanceOf(
      ProfileReadmeUserNotFoundError
    );
    await expect(getOrCreateProfileReadmeDraft("   ")).rejects.toBeInstanceOf(
      ProfileReadmeValidationError
    );
    expect(userUpdateMock).toHaveBeenCalledTimes(2);
  });
});

describe("EXT-03 QA: /api/readme/profile route contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = QA_APP_URL;
  });

  afterEach(() => {
    if (ORIGINAL_APP_URL === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
    }
  });

  it("TC-EXT03-13: unauthenticated GET and PUT return 401 with no-store before any database call", async () => {
    const unauthorized = NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );

    requireAuthSessionMock.mockResolvedValueOnce({ session: null, response: unauthorized });
    const getRes = await GET();
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");

    requireAuthSessionMock.mockResolvedValueOnce({ session: null, response: unauthorized });
    const putRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(putRes.status).toBe(401);
    expect(putRes.headers.get("Cache-Control")).toBe("no-store");
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-EXT03-14: GET returns 200 shape, 404 for missing user, and a generic 500 without leaking DB secrets", async () => {
    authAsUser();

    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());
    const okRes = await GET();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const okJson = (await okRes.json()) as Record<string, unknown>;
    expect(Object.keys(okJson).sort()).toEqual([
      "completeness",
      "draft",
      "profile",
      "sourceSummary",
    ]);
    expect((okJson.sourceSummary as { hydrationLevel: string }).hydrationLevel).toBe(
      "ai-grounded"
    );

    userFindUniqueMock.mockResolvedValueOnce(null);
    const missingRes = await GET();
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get("Cache-Control")).toBe("no-store");
    expect(await missingRes.json()).toEqual({ error: "User profile not found." });

    userFindUniqueMock.mockRejectedValueOnce(new Error("ECONNREFUSED qa_db_secret_123"));
    const errorRes = await GET();
    expect(errorRes.status).toBe(500);
    expect(errorRes.headers.get("Cache-Control")).toBe("no-store");
    const errorBody = await errorRes.text();
    expect(errorBody).not.toContain("qa_db_secret_123");
    expect(errorBody).toContain("Unable to load profile README draft right now");
    expect(loggerErrorMock).toHaveBeenCalledTimes(1);
  });

  it("TC-EXT03-15: PUT rejects malformed JSON and strict-schema violations with 400 + no-store before DB calls", async () => {
    authAsUser();

    const badJsonRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: "{not-valid-json",
      })
    );
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get("Cache-Control")).toBe("no-store");
    expect(((await badJsonRes.json()) as { error: string }).error).toBe(
      "Request body must be valid JSON."
    );

    const invalidPayloads: unknown[] = [
      {},
      { regenerate: false },
      { regenerate: true, markdownContent: "# Mixed" },
      { markdownContent: "# Extra", unknownKey: true },
      { markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH + 1) },
      null,
    ];

    for (const payload of invalidPayloads) {
      const res = await PUT(
        new NextRequest("http://localhost/api/readme/profile", {
          method: "PUT",
          body: JSON.stringify(payload),
        })
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const json = (await res.json()) as { error: string; issues?: unknown[] };
      expect(json.error).toBe("Invalid profile README update payload.");
      expect(Array.isArray(json.issues)).toBe(true);
    }

    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();
  });

  it("TC-EXT03-16: PUT handles save/regenerate 200, 404, and generic 500 without leaking internals", async () => {
    authAsUser();
    const custom = "# API Custom\n\n## Connect\n\nSaved via route\n";

    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());
    userUpdateMock.mockResolvedValueOnce({});
    const saveRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ markdownContent: custom }),
      })
    );
    expect(saveRes.status).toBe(200);
    expect(saveRes.headers.get("Cache-Control")).toBe("no-store");
    const saveJson = (await saveRes.json()) as Record<string, unknown>;
    expect(Object.keys(saveJson).sort()).toEqual(["completeness", "draft", "sourceSummary"]);
    expect((saveJson.draft as { markdownContent: string }).markdownContent).toBe(custom);
    expect("profile" in saveJson).toBe(false);

    const saveCall = userUpdateMock.mock.calls[0]?.[0] as {
      data: { socialLinksJson: Record<string, unknown> };
    };
    expect(saveCall.data.socialLinksJson.note).toBe("preserve-me");
    expect(saveCall.data.socialLinksJson.showCvDownload).toBe(false);

    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());
    userUpdateMock.mockResolvedValueOnce({});
    const regenRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(regenRes.status).toBe(200);
    expect(regenRes.headers.get("Cache-Control")).toBe("no-store");
    const regenJson = (await regenRes.json()) as {
      draft: { markdownContent: string };
      completeness: { completedCount: number };
    };
    expect(regenJson.draft.markdownContent).toContain("# Hi, I'm Quinn Avery");
    expect(regenJson.draft.markdownContent).toContain("Pulse Ledger");
    expect(regenJson.completeness.completedCount).toBe(5);

    userFindUniqueMock.mockResolvedValueOnce(null);
    const missingRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get("Cache-Control")).toBe("no-store");
    const missingText = await missingRes.text();
    expect(missingText).not.toContain(QA_ID);

    userFindUniqueMock.mockRejectedValueOnce(new Error("prisma_internal_secret_token_456"));
    const errorRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(errorRes.status).toBe(500);
    expect(errorRes.headers.get("Cache-Control")).toBe("no-store");
    const errorBody = await errorRes.text();
    expect(errorBody).not.toContain("prisma_internal_secret_token_456");
    expect(errorBody).toContain("Unable to save profile README draft right now");
    expect(loggerErrorMock).toHaveBeenCalledTimes(1);
  });
});

describe("EXT-03 QA: server pages and SSR UI wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = QA_APP_URL;
  });

  afterEach(() => {
    if (ORIGINAL_APP_URL === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
    }
  });

  it("TC-EXT03-17: Profile README page redirects unauthenticated/missing-user sessions and passes firstRepositoryId on success", async () => {
    authMock.mockResolvedValueOnce(null);
    await expect(ProfileReadmeStudioPage()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(listUserReadmeRepositoriesMock).not.toHaveBeenCalled();

    authMock.mockResolvedValueOnce({ user: { id: QA_ID } });
    await expect(ProfileReadmeStudioPage()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(listUserReadmeRepositoriesMock).not.toHaveBeenCalled();

    authMock.mockResolvedValueOnce({ user: { id: QA_ID, username: QA_USERNAME } });
    userFindUniqueMock.mockResolvedValueOnce(null);
    await expect(ProfileReadmeStudioPage()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(listUserReadmeRepositoriesMock).not.toHaveBeenCalled();

    authMock.mockResolvedValueOnce({ user: { id: QA_ID, username: QA_USERNAME } });
    userFindUniqueMock.mockResolvedValueOnce(makeUserRow());
    listUserReadmeRepositoriesMock.mockResolvedValueOnce([{ id: "repo_first_ext03" }]);

    const element = (await ProfileReadmeStudioPage()) as React.ReactElement;
    const props = (
      element as unknown as {
        props: {
          firstRepositoryId: string | null;
          profile: { username: string };
          initialDraft: { markdownContent: string };
          initialSourceSummary: { hydrationLevel: string };
        };
      }
    ).props;
    expect(props.firstRepositoryId).toBe("repo_first_ext03");
    expect(props.profile.username).toBe(QA_USERNAME);
    expect(props.initialDraft.markdownContent).toContain("# Hi, I'm Quinn Avery");
    expect(props.initialSourceSummary.hydrationLevel).toBe("ai-grounded");

    const html = renderToStaticMarkup(element);
    expect(html).toContain('aria-label="README Studio modes"');
    expect(html).toContain('href="/dashboard/readme/repo_first_ext03"');
    expect(html).not.toContain("<aside");
    expect(listUserReadmeRepositoriesMock).toHaveBeenCalledWith(QA_ID);
  });

  it("TC-EXT03-18: README Studio index redirects to encoded first repo or renders empty-state profile CTA", async () => {
    authMock.mockResolvedValueOnce(null);
    await expect(ReadmeStudioIndexPage()).rejects.toThrow("NEXT_REDIRECT:/");

    authMock.mockResolvedValueOnce({ user: { id: QA_ID, username: QA_USERNAME } });
    listUserReadmeRepositoriesMock.mockResolvedValueOnce([{ id: "repo alpha/1" }]);
    await expect(ReadmeStudioIndexPage()).rejects.toThrow(
      "NEXT_REDIRECT:/dashboard/readme/repo%20alpha%2F1"
    );

    authMock.mockResolvedValueOnce({ user: { id: QA_ID, username: QA_USERNAME } });
    listUserReadmeRepositoriesMock.mockResolvedValueOnce([]);
    const html = renderToStaticMarkup((await ReadmeStudioIndexPage()) as React.ReactElement);
    expect(html).toContain("README Studio");
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('href="/dashboard/readme/profile"');
    expect(html).toContain("Create Profile README");
    expect(html).not.toContain("<aside");
  });

  it("TC-EXT03-19: ProfileReadmeStudioClient starter view renders mode tabs, guidance, publish guide, save/download controls and split-pane preview", () => {
    const html = renderProfileClient(
      {
        syncedRepoCount: 0,
        analyzedRepoCount: 0,
        totalStars: 0,
        hasCvSkills: false,
        portfolioStatus: "DRAFT",
        hydrationLevel: "starter",
      },
      "repo alpha/1"
    );

    expect(html).not.toContain("<aside");
    expect(html).toContain('aria-label="README Studio modes"');
    expect(html).toContain("Repository README");
    expect(html).toContain('href="/dashboard/readme/repo%20alpha%2F1"');
    expect(html).toContain("Profile README (@qaverity)");
    expect(html).toContain("qaverity/qaverity/README.md");
    expect(html).toContain('data-testid="profile-readme-hydration-badge"');
    expect(html).toContain("Starter profile draft");
    expect(html).toContain('data-testid="profile-readme-guidance-banner"');
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('href="/dashboard/cv"');
    expect(html).toContain("Sync &amp; Analyze Repositories");
    expect(html).toContain("CV Builder");
    expect(html).toContain('data-testid="profile-readme-publish-guide"');
    expect(html).toContain('href="https://github.com/new"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="Save Draft"');
    expect(html).toContain("Save Draft");
    expect(html).toContain("Regenerate");
    expect(html).toContain("Copy Markdown");
    expect(html).toContain("Download README.md");
    expect(html).toContain("5/5 sections");
    expect(html).toMatch(/aria-label="Raw Profile Markdown Editor"/);
    expect(html).toMatch(/maxlength="100000"/i);
    expect(html).toContain('aria-label="Rendered GitHub README Preview"');
    expect(html).not.toContain('data-testid="profile-readme-unsaved-reminder"');
  });

  it("TC-EXT03-20: hydration badges/guidance states and ReadmeStudioClient 2-tab switcher expose the expected labels and links", () => {
    const metadataHtml = renderProfileClient(
      {
        syncedRepoCount: 2,
        analyzedRepoCount: 0,
        totalStars: 20,
        hasCvSkills: true,
        portfolioStatus: "DRAFT",
        hydrationLevel: "metadata",
      },
      null
    );
    expect(metadataHtml).toContain("Metadata &amp; CV draft");
    expect(metadataHtml).toContain('data-testid="profile-readme-guidance-banner"');
    expect(metadataHtml).toContain('href="/dashboard/readme"');

    const groundedHtml = renderProfileClient(
      {
        syncedRepoCount: 2,
        analyzedRepoCount: 1,
        totalStars: 20,
        hasCvSkills: true,
        portfolioStatus: "PUBLISHED",
        hydrationLevel: "ai-grounded",
      },
      QA_LEDGER_ID
    );
    expect(groundedHtml).toContain("Grounded in 1 analyzed repo");
    expect(groundedHtml).not.toContain('data-testid="profile-readme-guidance-banner"');
    expect(groundedHtml).toContain('href="/dashboard/readme/repo_ext03_ledger"');

    const repositorySummary: ReadmeRepositorySummary = {
      id: QA_LEDGER_ID,
      name: "qa-ledger",
      fullName: "qaverity/qa-ledger",
      htmlUrl: "https://github.com/qaverity/qa-ledger",
      defaultBranch: "main",
      description: "Club budget ledger service",
      primaryLanguage: "TypeScript",
      hasAnalysis: true,
      providerUsed: "GEMINI",
      hasSavedDraft: true,
    };
    const repoDraft: SerializedReadmeDraft = {
      id: "draft_ext03_qa",
      repositoryId: QA_LEDGER_ID,
      userId: QA_ID,
      sourceAnalysisId: "analysis_ext03_ledger",
      markdownContent: "# QA Ledger\n",
      updatedAt: QA_NOW.toISOString(),
    };

    const withUsername = renderToStaticMarkup(
      React.createElement(ReadmeStudioClient, {
        repositories: [repositorySummary],
        currentRepository: {
          id: QA_LEDGER_ID,
          name: "qa-ledger",
          fullName: "qaverity/qa-ledger",
          htmlUrl: "https://github.com/qaverity/qa-ledger",
          defaultBranch: "main",
          description: "Club budget ledger service",
          primaryLanguage: "TypeScript",
        },
        initialDraft: repoDraft,
        sourceAnalysis: null,
        username: QA_USERNAME,
      })
    );
    expect(withUsername).toContain('aria-label="README Studio modes"');
    expect(withUsername).toContain('href="/dashboard/readme/profile"');
    expect(withUsername).toContain("Profile README (@qaverity)");
    expect(withUsername).toContain("Repository README");
    expect(withUsername).not.toContain("<aside");

    const withoutUsername = renderToStaticMarkup(
      React.createElement(ReadmeStudioClient, {
        repositories: [repositorySummary],
        currentRepository: {
          id: QA_LEDGER_ID,
          name: "qa-ledger",
          fullName: "qaverity/qa-ledger",
          htmlUrl: "https://github.com/qaverity/qa-ledger",
          defaultBranch: "main",
          description: "Club budget ledger service",
          primaryLanguage: "TypeScript",
        },
        initialDraft: repoDraft,
        sourceAnalysis: null,
      })
    );
    expect(withoutUsername).toContain("Profile README");
    expect(withoutUsername).not.toContain("Profile README (@");
  });
});

describe("EXT-03 QA: Markdown destination escaping probes (BUG-EXT-03-01)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = QA_APP_URL;
  });

  afterEach(() => {
    if (ORIGINAL_APP_URL === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_APP_URL;
    }
  });

  it("TC-EXT03-21: project URLs containing a pipe must not corrupt GFM table column parity", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: QA_USERNAME,
        displayName: "Quinn Avery",
        githubUrl: "https://github.com/qaverity",
      },
      portfolio: null,
      skills: { languages: ["TypeScript"], frameworks: [], devopsAndDb: [] },
      languageStats: [],
      projects: [
        {
          name: "qa-ledger",
          fullName: "qaverity/qa-ledger",
          title: "QA Ledger",
          htmlUrl: "https://example.com/qa)repo|v2",
          summary: "Safe summary",
          techStack: ["TypeScript"],
          primaryLanguage: "TypeScript",
          stars: 3,
        },
      ],
      stats: { totalPublicRepos: 1, totalStars: 3, analyzedRepoCount: 0 },
      hydrationLevel: "metadata",
    });

    // The renderer must escape/encode link destinations before embedding them in a GFM table row.
    expect(evaluateProfileReadmeCompleteness(md).hasValidGfmTables).toBe(true);
  });

  it("TC-EXT03-22: profile URLs and emails containing unmatched parentheses must remain intact in rendered links", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: QA_USERNAME,
        displayName: "Quinn Avery",
        email: "dev)ops@example.org",
        githubUrl: "https://example.com/qa)repo",
        linkedinUrl: "https://example.com/a|b",
      },
      portfolio: {
        slug: QA_USERNAME,
        status: "PUBLISHED",
        publicUrl: "https://example.com/u/qaverity",
      },
      skills: { languages: ["TypeScript"], frameworks: [], devopsAndDb: [] },
      languageStats: [],
      projects: [
        {
          name: "qa-ledger",
          fullName: "qaverity/qa-ledger",
          title: "QA Ledger",
          htmlUrl: "https://example.com/project)v2",
          summary: "Safe summary",
          techStack: ["TypeScript"],
          primaryLanguage: "TypeScript",
          stars: 3,
        },
      ],
      stats: { totalPublicRepos: 1, totalStars: 3, analyzedRepoCount: 0 },
      hydrationLevel: "metadata",
    });

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: md }));
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");
    const mailtoHrefs = hrefs.filter((href) => href.startsWith("mailto:"));
    expect(mailtoHrefs.length).toBeGreaterThan(0);
    for (const href of mailtoHrefs) {
      expect(href).toContain("dev");
      expect(href).toContain("ops@example.org");
    }
    expect(
      hrefs
        .filter((href) => href.includes("example.com/qa"))
        .every((href) => href.includes("repo"))
    ).toBe(true);
    expect(
      hrefs.some((href) => href.includes("example.com/project") && href.includes("v2"))
    ).toBe(true);
  });

  it("TC-EXT03-23: destination encoder escapes Markdown-hostile characters without altering ordinary URLs or pre-encoded paths", () => {
    expect(
      escapeMarkdownLinkDestination("https://example.com/a(b)|c<d>\\e\"f'g h\t\r\n")
    ).toBe(
      "https://example.com/a%28b%29%7Cc%3Cd%3E%5Ce%22f%27g%20h%20%20%20"
    );

    // Ordinary destinations must remain byte-for-byte unchanged; already
    // percent-encoded sequences must not be double-encoded.
    const ordinary = [
      "https://github.com/qaverity/qa-ledger",
      "https://example.com/path?ref=qa&v=2#readme",
      "https://example.com/proj%20one",
      "https://qa.gitfolio.test/u/qaverity%28dev%29",
      "mailto:qa+dev@example.org",
      "/u/qaverity%28dev%29",
    ];
    for (const href of ordinary) {
      expect(escapeMarkdownLinkDestination(href)).toBe(href);
    }
  });

  it("TC-EXT03-24: normal profile/project links stay exact in preview while special URLs are encoded and GFM tables remain valid", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: QA_USERNAME,
        displayName: "Quinn Avery",
        email: "qa+dev@example.org",
        githubUrl: "https://github.com/qaverity",
        linkedinUrl: "https://www.linkedin.com/in/qaverity",
      },
      portfolio: {
        slug: QA_USERNAME,
        status: "PUBLISHED",
        publicUrl: "https://qa.gitfolio.test/u/qaverity",
      },
      skills: { languages: ["TypeScript"], frameworks: ["Next.js"], devopsAndDb: ["Docker"] },
      languageStats: [{ language: "TypeScript", bytes: 1000, percentage: 100, bar: "██████████" }],
      projects: [
        {
          name: "qa-ledger",
          fullName: "qaverity/qa-ledger",
          title: "QA Ledger",
          htmlUrl: "https://example.com/proj%20one",
          summary: "Pre-encoded path stays intact",
          techStack: ["TypeScript"],
          primaryLanguage: "TypeScript",
          stars: 4,
        },
        {
          name: "qa-edge",
          fullName: "qaverity/qa-edge",
          title: "QA Edge",
          htmlUrl: "https://example.com/bad)url|v2",
          summary: "Special characters are encoded",
          techStack: ["TypeScript"],
          primaryLanguage: "TypeScript",
          stars: 1,
        },
      ],
      stats: { totalPublicRepos: 2, totalStars: 5, analyzedRepoCount: 2 },
      hydrationLevel: "ai-grounded",
    });

    const completeness = evaluateProfileReadmeCompleteness(md);
    expect(completeness.completedCount).toBe(5);
    expect(completeness.hasValidGfmTables).toBe(true);
    expect(md).not.toContain("bad)url|v2)");
    expect(md).toContain("https://example.com/proj%20one");

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: md }));
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");
    for (const expected of [
      "https://github.com/qaverity",
      "https://www.linkedin.com/in/qaverity",
      "mailto:qa+dev@example.org",
      "https://qa.gitfolio.test/u/qaverity",
      "https://example.com/proj%20one",
      "https://example.com/bad%29url%7Cv2",
    ]) {
      expect(hrefs).toContain(expected);
    }
    expect(html).not.toContain("javascript:");
  });
});
