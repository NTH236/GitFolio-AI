import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { REPO_ANALYZER_SYSTEM_PROMPT } from "@/agent/analyzer";
import {
  README_SNIPPET_MAX_CHARS,
  cleanReadmeSnippet,
  inferSetupMetadata,
  parseDeterministicRepositoryAnalysis,
} from "@/agent/fallback";
import {
  analysisResultSchema,
  extractGroundedTechEvidence,
  groundAnalysisResult,
  type AnalysisResult,
} from "@/agent/schemas";
import type { RepoInspectorOctokit } from "@/agent/tools";
import { renderAtsResumePdfBuffer } from "@/components/cv/AtsResumePdf";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { RepoDashboardClient } from "@/components/dashboard/RepoDashboardClient";
import { WorkflowStepper } from "@/components/dashboard/WorkflowStepper";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import {
  PortfolioEditorClient,
  formatPortfolioSaveError,
} from "@/components/portfolio/PortfolioEditorClient";
import type { PublicPortfolioViewModel } from "@/components/portfolio/portfolio-view";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import { BrandLogo } from "@/components/ui/BrandLogo";
import type { DashboardRepository } from "@/services/github.service";
import type {
  CvData,
  SerializedPortfolio,
} from "@/services/portfolio.service";
import type {
  ReadmeRepositorySummary,
  ReadmeSourceAnalysisSummary,
  SerializedReadmeDraft,
} from "@/services/readme-template";

const ROOT = process.cwd();

function readProjectFile(relativePath: string): string {
  return readFileSync(path.resolve(ROOT, relativePath), "utf8");
}

const QA_REPO: DashboardRepository = {
  id: "repo_qa_campus_1",
  githubRepoId: 77001,
  name: "campus-service",
  fullName: "qa-org/campus-service",
  description: "Campus operations backend service",
  htmlUrl: "https://github.com/qa-org/campus-service",
  defaultBranch: "main",
  lastCommitSha: "9f8e7d6c5b4a3210",
  primaryLanguage: "C#",
  languages: { "C#": 24000 },
  stars: 18,
  isFork: false,
  isEmpty: false,
  relevanceScore: 91,
  pushedAt: "2026-12-22T00:00:00.000Z",
  syncedAt: "2026-12-22T00:00:00.000Z",
  latestAnalysis: null,
};

const QA_CV: CvData = {
  header: {
    fullName: "QA Candidate",
    headline: "Backend Engineering Intern",
    email: "qa.candidate@example.edu",
    githubUrl: "https://github.com/qa-org",
    linkedinUrl: "https://linkedin.com/in/qa-candidate",
  },
  skills: {
    languages: ["C#", "TypeScript"],
    frameworks: ["ASP.NET Core", "Next.js"],
    devopsAndDb: ["PostgreSQL", "Docker"],
  },
  projects: [
    {
      repositoryId: QA_REPO.id,
      fullName: QA_REPO.fullName,
      title: "Campus Service",
      repoUrl: QA_REPO.htmlUrl,
      techStack: ["C#", "ASP.NET Core", "PostgreSQL"],
      highlights: [
        "Built REST endpoints grounded in repository manifests.",
        "Modeled relational data with Entity Framework Core.",
      ],
      providerUsed: "GEMINI",
      confidenceScore: 0.91,
      visible: true,
      order: 0,
    },
  ],
  education: [
    {
      id: "edu-qa-1",
      institution: "QA University of Technology",
      major: "B.Sc. Software Engineering",
      periodOrGpa: "2022 - 2026 | GPA 3.6/4.0",
    },
  ],
  experience: [],
};

const QA_EMPTY_SKILLS_CV: CvData = {
  ...QA_CV,
  skills: { languages: [], frameworks: [], devopsAndDb: [] },
};

const QA_PORTFOLIO: SerializedPortfolio = {
  id: "port_qa_1",
  userId: "usr_qa_1",
  slug: "qa-alice",
  theme: "MINIMAL_LIGHT",
  status: "DRAFT",
  cvDataJson: QA_CV,
  publishedAt: null,
  updatedAt: "2026-12-24T00:00:00.000Z",
};

const QA_PROFILE = {
  username: "qa-alice",
  displayName: "QA Candidate",
  avatarUrl: null,
  bio: "Grounding developer portfolios in verified repository evidence.",
  showCvDownload: true,
};

const QA_PROJECT_META = {
  [QA_REPO.id]: {
    stars: 18,
    primaryLanguage: "C#",
    description: "Campus operations backend service",
    oneLineSummary: "Campus operations API built with ASP.NET Core.",
  },
};

const QA_PUBLIC_VM: PublicPortfolioViewModel = {
  slug: "qa-alice",
  username: "qa-alice",
  displayName: "QA Candidate",
  headline: "Backend Engineering Intern",
  bio: "Grounding developer portfolios in verified repository evidence.",
  avatarUrl: null,
  githubUrl: "https://github.com/qa-org",
  linkedinUrl: "https://linkedin.com/in/qa-candidate",
  email: "qa.candidate@example.edu",
  theme: "MINIMAL_LIGHT",
  showCvDownload: true,
  cvPdfUrl: "/u/qa-alice/cv.pdf",
  skills: QA_CV.skills,
  projects: [
    {
      repositoryId: QA_REPO.id,
      fullName: QA_REPO.fullName,
      title: "Campus Service",
      repoUrl: QA_REPO.htmlUrl,
      summary: "Campus operations backend service",
      primaryLanguage: "C#",
      stars: 18,
      techStack: ["C#", "ASP.NET Core", "PostgreSQL"],
      highlights: ["Built REST endpoints grounded in repository manifests."],
    },
  ],
};

const QA_README_REPO_SUMMARY: ReadmeRepositorySummary = {
  id: QA_REPO.id,
  name: QA_REPO.name,
  fullName: QA_REPO.fullName,
  htmlUrl: QA_REPO.htmlUrl,
  defaultBranch: QA_REPO.defaultBranch,
  description: QA_REPO.description,
  primaryLanguage: QA_REPO.primaryLanguage,
  hasAnalysis: true,
  providerUsed: "GEMINI",
  hasSavedDraft: true,
};

const QA_README_DRAFT: SerializedReadmeDraft = {
  id: "draft_qa_1",
  repositoryId: QA_REPO.id,
  userId: "usr_qa_1",
  sourceAnalysisId: "analysis_qa_1",
  markdownContent: "# Campus Service\n\nVerified ASP.NET Core API.\n",
  updatedAt: "2026-12-24T00:00:00.000Z",
};

const QA_SOURCE_ANALYSIS: ReadmeSourceAnalysisSummary = {
  id: "analysis_qa_1",
  providerUsed: "GEMINI",
  commitSha: QA_REPO.lastCommitSha,
  evidenceFiles: ["CampusApi/CampusApi.csproj"],
  confidenceScore: 0.91,
  createdAt: "2026-12-24T00:00:00.000Z",
};

const QA_CSPROJ = `<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" Version="8.0.0" />
    <PackageReference Include="Microsoft.AspNetCore.OpenApi" Version="8.0.0" />
    <PackageReference Include="Swashbuckle.AspNetCore" Version="6.5.0" />
  </ItemGroup>
</Project>`;

function renderWorkflowStepper(
  analyzedRepoCount: number,
  portfolioStatus: "DRAFT" | "PUBLISHED" = "DRAFT"
): string {
  return renderToStaticMarkup(
    React.createElement(WorkflowStepper, { analyzedRepoCount, portfolioStatus })
  );
}

function renderRepoCard(overrides: {
  isSelected?: boolean;
  isLimitReached?: boolean;
  isAnalyzing?: boolean;
  analysisError?: string | null;
  onRetry?: (repositoryId: string) => void;
  onReanalyze?: (repositoryId: string) => void;
  repository?: DashboardRepository;
} = {}): string {
  return renderToStaticMarkup(
    React.createElement(RepoCard, {
      repository: overrides.repository ?? QA_REPO,
      isSelected: overrides.isSelected ?? false,
      isLimitReached: overrides.isLimitReached ?? false,
      isAnalyzing: overrides.isAnalyzing ?? false,
      analysisError: overrides.analysisError ?? null,
      onToggleSelect: () => undefined,
      onReanalyze: overrides.onReanalyze,
      onRetry: overrides.onRetry,
    })
  );
}

describe("EXT-UX QA: Brand identity & sticky sidebar (TC-EXTUX-01..02)", () => {
  it("TC-EXTUX-01: BrandLogo SVG geometry and palette match src/app/icon.svg 1:1", () => {
    const iconSvg = readProjectFile("src/app/icon.svg");
    const brandHtml = renderToStaticMarkup(
      React.createElement(BrandLogo)
    );

    for (const expectedFragment of [
      'fill="#4F46E5"',
      'stroke="#C7D2FE"',
      'stroke="#FFFFFF"',
      'M8.5 6.5H18.5L23.5 11.5V24',
      'cx="18.5" cy="16"',
      'width="32" height="32"',
    ]) {
      expect(iconSvg).toContain(expectedFragment);
      expect(brandHtml).toContain(expectedFragment);
    }
  });

  it("TC-EXTUX-02: Landing/Dashboard use BrandLogo and sticky viewport sidebar classes", () => {
    const landingSource = readProjectFile("src/app/page.tsx");
    const layoutSource = readProjectFile("src/app/dashboard/layout.tsx");

    expect(landingSource).toContain('from "@/components/ui/BrandLogo"');
    expect(landingSource).toContain("<BrandLogo");
    expect(landingSource).not.toContain("<GitBranch");

    expect(layoutSource).toContain('from "@/components/ui/BrandLogo"');
    expect(layoutSource).toContain("<BrandLogo");
    expect(layoutSource).toContain("lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto");
    expect(layoutSource).not.toContain("lg:min-h-screen");
  });
});

describe("EXT-UX QA: Dashboard 4-step onboarding stepper & failure states (TC-EXTUX-03..08)", () => {
  it("TC-EXTUX-03: WorkflowStepper initial DRAFT state highlights step 1 and exposes direct links", () => {
    const html = renderWorkflowStepper(0, "DRAFT");

    expect((html.match(/<li\b/g) ?? []).length).toBe(4);
    expect(html).toContain("Sync &amp; Analyze Repos");
    expect(html).toContain("Build &amp; Export CV");
    expect(html).toContain("Polish README.md");
    expect(html).toContain("Publish Portfolio");
    expect(html).toContain('href="/dashboard/cv"');
    expect(html).toContain('href="/dashboard/readme"');
    expect(html).toContain('href="/dashboard/portfolio"');
    expect(html).toContain('aria-current="step"');
    expect(html).not.toContain("bg-success-container/40");
    expect(html).not.toContain("Open CV Builder");
    expect(html).not.toContain("Manage Portfolio");
  });

  it("TC-EXTUX-04: WorkflowStepper analyzed DRAFT state completes step 1, highlights step 2 and shows CV CTA", () => {
    const html = renderWorkflowStepper(3, "DRAFT");
    expect(html).toContain("3 repos analyzed");
    expect(html).toContain("Open CV Builder");
    expect(html).toContain('href="/dashboard/cv"');
    expect(html).toContain("bg-success-container/40");
    expect((html.match(/aria-current="step"/g) ?? []).length).toBe(1);
    expect(html).not.toContain("Manage Portfolio");

    const singular = renderWorkflowStepper(1, "DRAFT");
    expect(singular).toContain("1 repo analyzed");
  });

  it("TC-EXTUX-05: WorkflowStepper PUBLISHED state marks step 4 completed and shows portfolio CTA", () => {
    const html = renderWorkflowStepper(2, "PUBLISHED");
    expect(html).toContain("Live public page active");
    expect(html).toContain("Manage Portfolio");
    expect(html).toContain('href="/dashboard/portfolio"');
    expect(html).not.toContain('aria-current="step"');
    expect((html.match(/bg-success-container\/40/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("TC-EXTUX-06: RepoCard failure state shows Analysis failed + Retry and suppresses Queued for AI", () => {
    const failedHtml = renderRepoCard({
      isSelected: true,
      analysisError: "Daily AI analysis limit reached (10/10 used in 24h).",
      onRetry: () => undefined,
      onReanalyze: () => undefined,
    });

    expect(failedHtml).toContain("Analysis failed");
    expect(failedHtml).toContain('title="Daily AI analysis limit reached (10/10 used in 24h)."');
    expect(failedHtml).toContain('aria-label="Retry analysis for qa-org/campus-service"');
    expect(failedHtml).toContain(">Retry<");
    expect(failedHtml).not.toContain("Queued for AI");
    expect(failedHtml).not.toContain("Re-analyze");

    const retryingHtml = renderRepoCard({
      isSelected: true,
      isAnalyzing: true,
      analysisError: "Temporary provider error",
      onRetry: () => undefined,
    });
    expect(retryingHtml).toContain("Analyzing...");
    expect(retryingHtml).not.toContain("Analysis failed");
    expect(retryingHtml).not.toContain(">Retry<");
    expect(retryingHtml).not.toContain("Queued for AI");
  });

  it("TC-EXTUX-07: RepoCard keeps Queued for AI only for selected unanalyzed cards without errors", () => {
    const queuedHtml = renderRepoCard({ isSelected: true, analysisError: null });
    expect(queuedHtml).toContain("Queued for AI");
    expect(queuedHtml).not.toContain("Analysis failed");
    expect(queuedHtml).not.toContain("Re-analyze");

    const analyzedRepo: DashboardRepository = {
      ...QA_REPO,
      latestAnalysis: {
        id: "an_qa_1",
        commitSha: QA_REPO.lastCommitSha,
        providerUsed: "GROQ",
        status: "COMPLETED",
        createdAt: "2026-12-24T00:00:00.000Z",
      },
    };
    const analyzedHtml = renderRepoCard({
      repository: analyzedRepo,
      isSelected: false,
      onReanalyze: () => undefined,
    });
    expect(analyzedHtml).toContain(">Groq<");
    expect(analyzedHtml).toContain('aria-label="Re-analyze qa-org/campus-service"');
    expect(analyzedHtml).not.toContain("Queued for AI");

    const emptyRepo: DashboardRepository = {
      ...QA_REPO,
      isEmpty: true,
      lastCommitSha: "",
    };
    const emptyHtml = renderRepoCard({ repository: emptyRepo, isSelected: true });
    expect(emptyHtml).toContain("Empty repository");
    expect(emptyHtml).toContain("Excluded from AI analysis.");
    expect(emptyHtml).not.toContain("Queued for AI");
  });

  it("TC-EXTUX-08: Dashboard page passes portfolio status and RepoDashboardClient wires stepper + per-repo retry", () => {
    const pageSource = readProjectFile("src/app/dashboard/page.tsx");
    const clientSource = readProjectFile("src/components/dashboard/RepoDashboardClient.tsx");

    expect(pageSource).toContain("initialPortfolioStatus");
    expect(pageSource).toContain("portfolio");
    expect(pageSource).toContain("prisma.portfolio");
    expect(pageSource).toContain("status: true");

    expect(clientSource).toContain("<WorkflowStepper");
    expect(clientSource).toContain("failedRepoErrors");
    expect(clientSource).toContain("clearRepoError");
    expect(clientSource).toContain("onRetry={handleRetryRepo}");
    expect(clientSource).toContain("remainingSet");
    expect(clientSource).toContain("setSelectedIds((prev) => prev.filter((id) => !remainingSet.has(id)))");

    const dashboardHtml = renderToStaticMarkup(
      React.createElement(RepoDashboardClient, {
        initialRepositories: [{ ...QA_REPO, latestAnalysis: null }],
        initialLastSyncedAt: null,
        username: "qa-alice",
        initialPortfolioStatus: "PUBLISHED",
      })
    );
    expect(dashboardHtml).toContain("4-Step Workflow");
    expect(dashboardHtml).toContain("Live public page active");
    expect(dashboardHtml).toContain("Select qa-org/campus-service");
  });
});

describe("EXT-UX QA: Portfolio editor & public themes (TC-EXTUX-09..13)", () => {
  it("TC-EXTUX-09: PortfolioEditorClient DRAFT mode renders Draft callout, Publish label and Publish Live action", () => {
    const html = renderToStaticMarkup(
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: { ...QA_PORTFOLIO, status: "DRAFT" },
        initialCvData: QA_CV,
        initialProfile: QA_PROFILE,
        projectRepoMeta: QA_PROJECT_META,
        analyzedRepoCount: 1,
        appBaseUrl: "https://qa.example.app",
      })
    );

    expect(html).toContain('data-testid="portfolio-status-badge"');
    expect(html).toContain(">Draft<");
    expect(html).toContain(">Publish<");
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-label="Publish public portfolio"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Publish to Open ↗");
    expect(html).toContain("Publish Live");
    expect(html).toContain('data-testid="portfolio-draft-callout"');
    expect(html).toContain("private <strong>Draft</strong> (the public link returns 404)");
    expect(html).not.toContain('data-testid="portfolio-live-callout"');
    expect(html).not.toContain("Open Live ↗");
  });

  it("TC-EXTUX-10: PortfolioEditorClient PUBLISHED mode renders Open Live link and live callout", () => {
    const html = renderToStaticMarkup(
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: { ...QA_PORTFOLIO, status: "PUBLISHED", publishedAt: "2026-12-24T00:00:00.000Z" },
        initialCvData: QA_CV,
        initialProfile: QA_PROFILE,
        projectRepoMeta: QA_PROJECT_META,
        analyzedRepoCount: 1,
        appBaseUrl: "https://qa.example.app",
      })
    );

    expect(html).toContain('aria-label="Open public portfolio in new tab"');
    expect(html).toContain('href="/u/qa-alice"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Open Live ↗");
    expect(html).toContain('data-testid="portfolio-live-callout"');
    expect(html).toContain("Open Live Portfolio ↗");
    expect(html).toContain("Copy Public URL");
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain(">Published<");
    expect(html).not.toContain('data-testid="portfolio-draft-callout"');
    expect(html).not.toContain("Publish to Open ↗");
  });

  it("TC-EXTUX-11: formatPortfolioSaveError formats Zod-like issues and handles empty/missing payloads", () => {
    expect(
      formatPortfolioSaveError({
        error: "Invalid portfolio payload.",
        issues: [
          { path: "cvDataJson.header.email", message: "Invalid email address" },
          { message: "Missing required field" },
          { path: "theme", message: "   " },
        ],
      })
    ).toBe(
      "Invalid portfolio payload. (cvDataJson.header.email: Invalid email address; Missing required field)"
    );

    expect(formatPortfolioSaveError(null)).toBe(
      "Could not save portfolio settings. Please verify your inputs."
    );
    expect(formatPortfolioSaveError({ error: "   " })).toBe(
      "Could not save portfolio settings. Please verify your inputs."
    );
    expect(formatPortfolioSaveError({ issues: [] })).toBe(
      "Could not save portfolio settings. Please verify your inputs."
    );
    expect(
      formatPortfolioSaveError({
        error: "Validation failed",
        issues: [{ path: "  ", message: "Only pathless message" }],
      })
    ).toBe("Validation failed (Only pathless message)");
  });

  it("TC-EXTUX-12: Public themes remove ~/u path, show labeled social pills with URL tooltips and new skill labels", () => {
    const darkHtml = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, {
        portfolio: { ...QA_PUBLIC_VM, theme: "DEVELOPER_DARK" },
      })
    );
    const lightHtml = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, {
        portfolio: { ...QA_PUBLIC_VM, theme: "MINIMAL_LIGHT" },
      })
    );

    for (const html of [darkHtml, lightHtml]) {
      expect(html).not.toContain("~/u/qa-alice");
      expect(html).toContain(">Programming Languages<");
      expect(html).toContain("Frameworks &amp; Libraries");
      expect(html).toContain("Databases, Infrastructure &amp; Tools");
      expect(html).toContain("Download CV (PDF)");
      expect(html).toContain(">GitHub<");
      expect(html).toContain(">LinkedIn<");
      expect(html).toContain(">Email<");
      expect(html).toContain('title="https://github.com/qa-org"');
      expect(html).toContain('title="https://linkedin.com/in/qa-candidate"');
      expect(html).toContain('title="qa.candidate@example.edu"');
      expect(html).toContain('viewBox="0 0 24 24"');
      expect(html).toContain('href="https://github.com/qa-org"');
      expect(html).toContain('rel="noopener noreferrer"');
    }

    const darkSource = readProjectFile("src/components/portfolio/DeveloperDarkTheme.tsx");
    const lightSource = readProjectFile("src/components/portfolio/MinimalLightTheme.tsx");
    expect(darkSource).not.toContain("Code2");
    expect(lightSource).not.toContain("Code2");
    expect(darkSource).not.toContain("~/u/");
    expect(lightSource).not.toContain("~/u/");
  });

  it("TC-EXTUX-13: Public themes sanitize malicious URLs/text and never render script or javascript links", () => {
    const unsafeVm: PublicPortfolioViewModel = {
      ...QA_PUBLIC_VM,
      displayName: "<script>alert('xss')</script>",
      headline: "Headline <img src=x onerror=alert(1)>",
      bio: "Bio <svg onload=alert(1)>",
      avatarUrl: "javascript:alert(1)",
      githubUrl: "javascript:alert(1)",
      linkedinUrl: "data:text/html,<script>alert(1)</script>",
      email: 'qa@example.edu" onmouseover="alert(1)',
      projects: [
        {
          ...QA_PUBLIC_VM.projects[0]!,
          repoUrl: "javascript:alert(1)",
          title: "Project <script>alert(2)</script>",
        },
      ],
    };

    for (const theme of ["DEVELOPER_DARK", "MINIMAL_LIGHT"] as const) {
      const component =
        theme === "DEVELOPER_DARK"
          ? React.createElement(DeveloperDarkTheme, { portfolio: { ...unsafeVm, theme } })
          : React.createElement(MinimalLightTheme, { portfolio: { ...unsafeVm, theme } });
      const html = renderToStaticMarkup(component);

      expect(html).not.toContain("javascript:");
      expect(html).not.toContain("data:text/html");
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<svg onload");
      expect(html).not.toContain("<script>alert");
      expect(html).not.toContain('href="data:');
      expect(html).not.toContain('onmouseover="alert(1)"');
      expect(html).not.toContain("mailto:");
      expect(html).toContain("&lt;script&gt;alert(&#x27;xss&#x27;)&lt;/script&gt;");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    }
  });
});

describe("EXT-UX QA: CV builder terminology, quick-add skills & unsaved affordance (TC-EXTUX-14..16)", () => {
  it("TC-EXTUX-14: CvBuilderClient empty-skills zero-repo state shows relabeled rows, examples, tip and clean Save label", () => {
    const html = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: QA_EMPTY_SKILLS_CV,
        initialAnalyzedRepoCount: 0,
        username: "qa-alice",
      })
    );

    expect(html).toContain("Programming Languages");
    expect(html).toContain("Frameworks &amp; Libraries");
    expect(html).toContain("Databases, Infrastructure &amp; Tools");
    expect(html).toContain('placeholder="e.g., TypeScript, Java, Python"');
    expect(html).toContain('placeholder="e.g., Next.js, Spring Boot, React"');
    expect(html).toContain('placeholder="e.g., PostgreSQL, Docker, Maven"');
    expect(html).toContain('aria-label="Add Programming Languages skill"');
    expect(html).toContain('aria-label="Add Frameworks &amp; Libraries skill"');
    expect(html).toContain('aria-label="Add Databases, Infrastructure &amp; Tools skill"');
    expect(html).toContain('data-testid="skill-examples-languages"');
    expect(html).toContain('data-testid="skill-examples-frameworks"');
    expect(html).toContain('data-testid="skill-examples-devopsAndDb"');
    expect(html).toContain("Analyze GitHub repositories");
    expect(html).toContain('<span>Save</span>');
    expect(html).not.toContain('data-testid="cv-unsaved-reminder"');
  });

  it("TC-EXTUX-15: CvBuilderClient hides examples when populated and preserves skill bucket compatibility", () => {
    const html = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: QA_CV,
        initialAnalyzedRepoCount: 2,
        username: "qa-alice",
      })
    );

    expect(html).toContain("Auto-filled from 2 GitHub repos");
    expect(html).toContain("C#");
    expect(html).toContain("ASP.NET Core");
    expect(html).toContain("PostgreSQL");
    expect(html).not.toContain('data-testid="skill-examples-languages"');
    expect(html).not.toContain('data-testid="skill-examples-frameworks"');
    expect(html).not.toContain('data-testid="skill-examples-devopsAndDb"');
    expect(html).not.toContain("Analyze GitHub repositories");
    expect(html).not.toContain('data-testid="cv-unsaved-reminder"');

    const oneRepoEmptyHtml = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: QA_EMPTY_SKILLS_CV,
        initialAnalyzedRepoCount: 1,
        username: "qa-alice",
      })
    );
    expect(oneRepoEmptyHtml).toContain("Auto-filled from 1 GitHub repo");
    expect(oneRepoEmptyHtml).not.toContain("Analyze GitHub repositories");
  });

  it("TC-EXTUX-16: CvPreviewSheet, AtsResumePdf labels and PDF output stay valid and <= 500KB", async () => {
    const previewHtml = renderToStaticMarkup(
      React.createElement(CvPreviewSheet, { cvData: QA_CV })
    );
    expect(previewHtml).toContain("Programming Languages:");
    expect(previewHtml).toContain("Frameworks &amp; Libraries:");
    expect(previewHtml).toContain("Databases, Infrastructure &amp; Tools:");
    expect(previewHtml).not.toContain("DevOps &amp; Databases:");

    const pdfSource = readProjectFile("src/components/cv/AtsResumePdf.tsx");
    expect(pdfSource).toContain("Programming Languages: ");
    expect(pdfSource).toContain("Frameworks &amp; Libraries: ");
    expect(pdfSource).toContain("Databases, Infrastructure &amp; Tools: ");
    expect(pdfSource).not.toContain("DevOps &amp; Databases:");

    const pdfBuffer = await renderAtsResumePdfBuffer(QA_CV);
    expect(pdfBuffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdfBuffer.byteLength).toBeGreaterThan(1000);
    expect(pdfBuffer.byteLength).toBeLessThanOrEqual(500 * 1024);
    expect(pdfBuffer.byteLength % 1).toBe(0);
  });
});

describe("EXT-UX QA: README Studio unsaved affordance & guards (TC-EXTUX-17)", () => {
  it("TC-EXTUX-17: ReadmeStudioClient renders saved baseline and wires beforeunload + unsaved reminder/save highlight", () => {
    const html = renderToStaticMarkup(
      React.createElement(ReadmeStudioClient, {
        repositories: [QA_README_REPO_SUMMARY],
        currentRepository: {
          id: QA_REPO.id,
          name: QA_REPO.name,
          fullName: QA_REPO.fullName,
          htmlUrl: QA_REPO.htmlUrl,
          defaultBranch: QA_REPO.defaultBranch,
          description: QA_REPO.description,
          primaryLanguage: QA_REPO.primaryLanguage,
        },
        initialDraft: QA_README_DRAFT,
        sourceAnalysis: QA_SOURCE_ANALYSIS,
      })
    );

    expect(html).toContain('aria-label="Save Draft"');
    expect(html).toContain("Save Draft");
    expect(html).not.toContain("Save Changes");
    expect(html).not.toContain("readme-unsaved-reminder");
    expect(html).toContain('aria-label="Select repository"');
    expect(html).toContain("qa-org/campus-service (C#)");
    expect(html).toContain("Generated via Gemini");

    const readmeSource = readProjectFile("src/components/readme/ReadmeStudioClient.tsx");
    expect(readmeSource).toContain('window.addEventListener("beforeunload"');
    expect(readmeSource).toContain('window.removeEventListener("beforeunload"');
    expect(readmeSource).toContain('data-testid="readme-unsaved-reminder"');
    expect(readmeSource).toMatch(/hasUnsavedChanges\s*\?\s*"Save Changes"\s*:\s*"Save Draft"/);
    expect(readmeSource).toContain("hasUnsavedChanges &&");

    const cvSource = readProjectFile("src/components/cv/CvBuilderClient.tsx");
    expect(cvSource).toContain('window.addEventListener("beforeunload"');
    expect(cvSource).toContain('window.removeEventListener("beforeunload"');
    expect(cvSource).toContain('data-testid="cv-unsaved-reminder"');
    expect(cvSource).toMatch(/saveState === "unsaved"\s*\?\s*"Save Changes"\s*:\s*"Save"/);
  });
});

describe("EXT-UX QA: Deterministic fallback, .NET/.csproj support & CV prompt (TC-EXTUX-18..24)", () => {
  it("TC-EXTUX-18: inferSetupMetadata detects .NET from .csproj/C# and never duplicates git clone", () => {
    const fromCsproj = inferSetupMetadata(
      ["src/CampusApi/CampusApi.csproj"],
      [],
      "https://github.com/qa-org/campus-service"
    );
    expect(fromCsproj.prerequisites).toContain(".NET 8+ SDK");
    expect(fromCsproj.installationSteps).toEqual([
      "git clone https://github.com/qa-org/campus-service",
      "dotnet restore",
    ]);
    expect(fromCsproj.usageExample).toBe("dotnet run");

    const fromCSharpStack = inferSetupMetadata(
      ["README.md"],
      ["C#"],
      "https://github.com/qa-org/campus-service"
    );
    expect(fromCSharpStack.prerequisites).toContain(".NET 8+ SDK");
    expect(fromCSharpStack.installationSteps).toEqual([
      "git clone https://github.com/qa-org/campus-service",
      "dotnet restore",
    ]);
    expect(fromCSharpStack.usageExample).toBe("dotnet run");

    const unknown = inferSetupMetadata(
      ["README.md"],
      ["Markdown"],
      "https://github.com/qa-org/notes"
    );
    expect(unknown.installationSteps).toEqual(["git clone https://github.com/qa-org/notes"]);
    expect(unknown.usageExample.trim().length).toBeGreaterThan(0);
    expect(unknown.usageExample).not.toContain("git clone");

    const nodeRepo = inferSetupMetadata(
      ["package.json"],
      ["Node.js"],
      "https://github.com/qa-org/web"
    );
    expect(nodeRepo.prerequisites).toContain("Node.js 20+ LTS");
    expect(nodeRepo.installationSteps).toEqual([
      "git clone https://github.com/qa-org/web",
      "npm install",
    ]);
    expect(nodeRepo.usageExample).toBe("npm run dev");
  });

  it("TC-EXTUX-19: extractGroundedTechEvidence & groundAnalysisResult parse .csproj dependencies and filter ungrounded stack", () => {
    const evidence = {
      languages: { "C#": 22000 },
      filesRead: [{ path: "CampusApi/CampusApi.csproj", content: QA_CSPROJ }],
      treePaths: ["CampusApi/CampusApi.csproj", "CampusApi/Program.cs"],
    };
    const groundedEvidence = extractGroundedTechEvidence(evidence);
    expect(groundedEvidence.detectedStack).toEqual(
      expect.arrayContaining(["C#", ".NET", "ASP.NET Core", "Entity Framework Core"])
    );
    expect(groundedEvidence.rawDependencies).toEqual(
      expect.arrayContaining([
        "Microsoft.EntityFrameworkCore.SqlServer",
        "Microsoft.AspNetCore.OpenApi",
        "Swashbuckle.AspNetCore",
      ])
    );

    const candidate: AnalysisResult = {
      projectTitle: "Campus Service",
      oneLineSummary: "ASP.NET Core service for campus operations.",
      problemSolved: "Provides campus APIs with grounded setup metadata.",
      architectureSummary: "Layered ASP.NET Core API with Entity Framework Core.",
      techStack: ["C#", ".NET", "ASP.NET Core", "Entity Framework Core", "Kubernetes"],
      cvHighlights: [
        "Built ASP.NET Core endpoints grounded in repository manifests.",
        "Modeled relational data with Entity Framework Core.",
        "Documented dotnet restore and dotnet run setup steps.",
      ],
      readmeDraft: {
        badges: ["C#", "ASP.NET Core", "Kubernetes"],
        features: ["Campus operations REST API"],
        prerequisites: [".NET 8+ SDK"],
        installationSteps: ["dotnet restore"],
        usageExample: "dotnet run",
      },
      evidenceFiles: ["CampusApi/CampusApi.csproj"],
      confidenceScore: 0.9,
    };
    expect(() => analysisResultSchema.parse(candidate)).not.toThrow();

    const grounding = groundAnalysisResult(candidate, evidence);
    expect(grounding.groundedResult.techStack).toEqual(
      expect.arrayContaining(["C#", ".NET", "ASP.NET Core", "Entity Framework Core"])
    );
    expect(grounding.groundedResult.techStack).not.toContain("Kubernetes");
    expect(grounding.groundedResult.readmeDraft.badges).not.toContain("Kubernetes");
    expect(grounding.groundedResult.evidenceFiles).toEqual(["CampusApi/CampusApi.csproj"]);
    expect(grounding.ungroundedItems).toEqual(expect.arrayContaining(["Kubernetes"]));
  });

  it("TC-EXTUX-20: Tier-3 parseDeterministicRepositoryAnalysis fetches and grounds .csproj dependencies", async () => {
    const requestedPaths: string[] = [];
    const mockOctokit: RepoInspectorOctokit = {
      git: {
        getTree: async () => ({
          data: {
            tree: [
              { path: "README.md", type: "blob" },
              { path: "CampusApi/CampusApi.csproj", type: "blob" },
              { path: "CampusApi/Program.cs", type: "blob" },
            ],
            truncated: false,
          },
        }),
      },
      repos: {
        getContent: async ({ path: requestedPath }) => {
          requestedPaths.push(requestedPath);
          if (requestedPath.toLowerCase() === "readme.md") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from("# Campus Service\nASP.NET Core API").toString("base64"),
              },
            };
          }
          if (requestedPath.toLowerCase().endsWith(".csproj")) {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from(QA_CSPROJ).toString("base64"),
              },
            };
          }
          const notFound = Object.assign(new Error("Not Found"), { status: 404 });
          throw notFound;
        },
        listLanguages: async () => ({ data: { "C#": 24000 } }),
        listCommits: async () => ({ data: [] }),
      },
    };

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "campus-service",
        fullName: "qa-org/campus-service",
        description: "Campus operations backend service",
        primaryLanguage: "C#",
        languagesJson: { "C#": 24000 },
        defaultBranch: "main",
        stars: 18,
        htmlUrl: "https://github.com/qa-org/campus-service",
      },
      owner: "qa-org",
      repoName: "campus-service",
      octokit: mockOctokit,
    });

    expect(requestedPaths.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
    expect(result.techStack).toEqual(
      expect.arrayContaining([".NET", "ASP.NET Core", "Entity Framework Core"])
    );
    expect(result.evidenceFiles.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
    expect(result.readmeDraft.prerequisites).toContain(".NET 8+ SDK");
    expect(result.readmeDraft.installationSteps).toContain("dotnet restore");
    expect(result.readmeDraft.usageExample).toBe("dotnet run");
  });

  it("TC-EXTUX-21: Tier-3 .csproj-only repo without primaryLanguage still infers .NET setup metadata", async () => {
    const mockOctokit: RepoInspectorOctokit = {
      git: {
        getTree: async () => ({
          data: {
            tree: [
              { path: "CampusApi/CampusApi.csproj", type: "blob" },
              { path: "CampusApi/Program.cs", type: "blob" },
            ],
            truncated: false,
          },
        }),
      },
      repos: {
        getContent: async ({ path: requestedPath }) => {
          if (requestedPath.toLowerCase().endsWith(".csproj")) {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from(QA_CSPROJ).toString("base64"),
              },
            };
          }
          const notFound = Object.assign(new Error("Not Found"), { status: 404 });
          throw notFound;
        },
        listLanguages: async () => ({ data: {} }),
        listCommits: async () => ({ data: [] }),
      },
    };

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "campus-service",
        fullName: "qa-org/campus-service",
        description: null,
        primaryLanguage: null,
        languagesJson: {},
        defaultBranch: "main",
        stars: 0,
        htmlUrl: "https://github.com/qa-org/campus-service",
      },
      owner: "qa-org",
      repoName: "campus-service",
      octokit: mockOctokit,
    });

    expect(result.readmeDraft.prerequisites).toContain(".NET 8+ SDK");
    expect(result.readmeDraft.installationSteps).toEqual(
      expect.arrayContaining(["dotnet restore"])
    );
    expect(result.techStack).toEqual(expect.arrayContaining([".NET", "ASP.NET Core"]));
  });

  it("TC-EXTUX-22: cleanReadmeSnippet strips badges, ref links, code fences, URLs and emoji shortcodes", () => {
    const rawReadme = [
      "<!-- internal note -->",
      "[![CI][ci-badge]][ci-url]",
      "[ci-badge]: https://img.shields.io/badge/ci-green",
      "[ci-url]: https://ci.example.com/build",
      "```bash",
      "npm test",
      "```",
      "# Campus Service :rocket:",
      "Read the [API Guide][guide] or visit https://campus.example.com/docs.",
      "[guide]: https://campus.example.com/guide",
    ].join("\n");

    const cleaned = cleanReadmeSnippet(rawReadme);
    expect(cleaned).toContain("Campus Service");
    expect(cleaned).toContain("API Guide");
    expect(cleaned).not.toContain("https://");
    expect(cleaned).not.toContain("shields.io");
    expect(cleaned).not.toContain("[ci-badge]");
    expect(cleaned).not.toContain(":rocket:");
    expect(cleaned).not.toContain("npm test");
    expect(cleaned).not.toContain("<!--");

    const longReadme = Array.from({ length: 220 }, (_, index) => `word${index}`).join(" ");
    const truncated = cleanReadmeSnippet(longReadme);
    expect(truncated.length).toBeLessThanOrEqual(README_SNIPPET_MAX_CHARS);
    expect(truncated.endsWith("word219")).toBe(false);
    expect(truncated.split(" ").every((token) => /^word\d+$/.test(token))).toBe(true);
  });

  it("TC-EXTUX-23: cleanReadmeSnippet preserves timestamps/ratios while stripping emoji shortcodes", () => {
    const cleaned = cleanReadmeSnippet(
      "Pipeline runs daily at 12:30:45 UTC (ratio 16:9:4) :rocket: and :coffee:."
    );
    expect(cleaned).toContain("12:30:45");
    expect(cleaned).toContain("16:9:4");
    expect(cleaned).not.toContain(":rocket:");
    expect(cleaned).not.toContain(":coffee:");
  });

  it("TC-EXTUX-24: REPO_ANALYZER_SYSTEM_PROMPT constrains bullet length, acronyms and fabricated metrics", () => {
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("<= 20 words");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("do NOT expand common acronyms");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("NEVER invent numeric performance percentages");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("STRICT GROUNDING");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("STRICT EVIDENCE");
  });
});

function createFallbackMockOctokit(files: Record<string, string>) {
  const requestedPaths: string[] = [];
  const treeCalls: string[] = [];
  const mockOctokit: RepoInspectorOctokit = {
    git: {
      getTree: async ({ tree_sha }) => {
        treeCalls.push(tree_sha);
        return {
          data: {
            tree: Object.keys(files).map((filePath) => ({
              path: filePath,
              type: "blob",
            })),
            truncated: false,
          },
        };
      },
    },
    repos: {
      getContent: async ({ path: requestedPath }) => {
        requestedPaths.push(requestedPath);
        const key = Object.keys(files).find(
          (candidate) => candidate.toLowerCase() === requestedPath.toLowerCase()
        );
        if (key) {
          return {
            data: {
              type: "file",
              encoding: "base64",
              content: Buffer.from(files[key] ?? "", "utf8").toString("base64"),
            },
          };
        }
        const notFound = Object.assign(new Error("Not Found"), { status: 404 });
        throw notFound;
      },
      listLanguages: async () => ({ data: { "C#": 24000 } }),
      listCommits: async () => ({ data: [] }),
    },
  };
  return { mockOctokit, requestedPaths, treeCalls };
}

const FALLBACK_CSPROJ_ONLY_FILES = {
  "README.md": "# Campus Service\nASP.NET Core API",
  "CampusApi/CampusApi.csproj": QA_CSPROJ,
};

function makeFallbackParams(octokit: RepoInspectorOctokit) {
  return {
    repo: {
      name: "campus-service",
      fullName: "qa-org/campus-service",
      description: "Campus operations backend service",
      primaryLanguage: "C#",
      languagesJson: { "C#": 24000 },
      defaultBranch: "main",
      stars: 18,
      htmlUrl: "https://github.com/qa-org/campus-service",
    },
    owner: "qa-org",
    repoName: "campus-service",
    octokit,
  };
}

describe("EXT-UX QA Retest #1: BUG-EXT-UX-01..03 fix probes", () => {
  it("TC-EXTUX-25: CV Builder quick-add rejection keeps input, surfaces inline feedback and triggers no no-op autosave (BUG-EXT-UX-03)", () => {
    const source = readProjectFile("src/components/cv/CvBuilderClient.tsx");
    const addStart = source.indexOf("const handleAddSkill = (category: SkillCategory) => {");
    expect(addStart).toBeGreaterThan(-1);

    const duplicateCheck = source.indexOf("is already listed in your skills.", addStart);
    const capCheck = source.indexOf("Maximum of 30 skills per category reached.", addStart);
    const applyCall = source.indexOf("applyCvUpdate((prev) => ({", addStart);
    const clearInputCall = source.indexOf(
      'setRowSkillInputs((prev) => ({ ...prev, [category]: "" }))',
      addStart
    );

    expect(duplicateCheck).toBeGreaterThan(addStart);
    expect(capCheck).toBeGreaterThan(addStart);
    expect(applyCall).toBeGreaterThan(duplicateCheck);
    expect(applyCall).toBeGreaterThan(capCheck);
    expect(clearInputCall).toBeGreaterThan(applyCall);
    expect(source).not.toContain("setCvData((prev) => {");
    expect(source).toMatch(/if \(next === prev\) \{\s*return;/);
    expect(source).toContain("rowSkillFeedback[key]");
    expect(source).toContain('role="status"');
  });

  it("TC-EXTUX-26: Tier-3 fallback still discovers and grounds .csproj when a Dockerfile is present (BUG-EXT-UX-01)", async () => {
    const files = {
      ...FALLBACK_CSPROJ_ONLY_FILES,
      Dockerfile:
        "FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime\nWORKDIR /app\nCOPY . .",
    };
    const { mockOctokit, requestedPaths } = createFallbackMockOctokit(files);

    const result = await parseDeterministicRepositoryAnalysis(
      makeFallbackParams(mockOctokit)
    );

    expect(requestedPaths.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
    expect(result.techStack).toEqual(
      expect.arrayContaining([".NET", "ASP.NET Core", "Entity Framework Core"])
    );
    expect(result.evidenceFiles.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
  });

  it("TC-EXTUX-27: cleanReadmeSnippet strips digit-leading and Markdown-wrapped emoji shortcodes without corrupting numeric text (BUG-EXT-UX-02)", () => {
    const digitLeading = cleanReadmeSnippet("Release :100: (:8ball:) at 12:30:45 ratio 16:9:4");
    expect(digitLeading).not.toContain(":100:");
    expect(digitLeading).not.toContain(":8ball:");
    expect(digitLeading).toContain("12:30:45");
    expect(digitLeading).toContain("16:9:4");

    const wrapped = cleanReadmeSnippet("Fast **:rocket:** build | :coffee: |");
    expect(wrapped).not.toContain(":rocket:");
    expect(wrapped).not.toContain(":coffee:");
  });

  it("TC-EXTUX-28: Tier-3 fallback discovers .csproj in a polyglot repo that also has package.json (BUG-EXT-UX-01)", async () => {
    const files = {
      "CampusApi/CampusApi.csproj": QA_CSPROJ,
      "package.json": JSON.stringify({
        name: "campus-frontend",
        dependencies: { next: "15.0.0", react: "19.0.0" },
      }),
    };
    const { mockOctokit, requestedPaths } = createFallbackMockOctokit(files);

    const result = await parseDeterministicRepositoryAnalysis(
      makeFallbackParams(mockOctokit)
    );

    expect(requestedPaths.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
    expect(result.techStack).toEqual(
      expect.arrayContaining(["ASP.NET Core", "Entity Framework Core"])
    );
  });
});

function createFlexibleFallbackOctokit(
  files: Record<string, string>,
  languages: Record<string, number> = { "C#": 24000 }
) {
  const requestedPaths: string[] = [];
  const treeCalls: string[] = [];
  const mockOctokit: RepoInspectorOctokit = {
    git: {
      getTree: async ({ tree_sha }) => {
        treeCalls.push(tree_sha);
        return {
          data: {
            tree: Object.keys(files).map((filePath) => ({
              path: filePath,
              type: "blob",
            })),
            truncated: false,
          },
        };
      },
    },
    repos: {
      getContent: async ({ path: requestedPath }) => {
        requestedPaths.push(requestedPath);
        const key = Object.keys(files).find(
          (candidate) => candidate.toLowerCase() === requestedPath.toLowerCase()
        );
        if (key) {
          return {
            data: {
              type: "file",
              encoding: "base64",
              content: Buffer.from(files[key] ?? "", "utf8").toString("base64"),
            },
          };
        }
        const notFound = Object.assign(new Error("Not Found"), { status: 404 });
        throw notFound;
      },
      listLanguages: async () => ({ data: languages }),
      listCommits: async () => ({ data: [] }),
    },
  };
  return { mockOctokit, requestedPaths, treeCalls };
}

describe("EXT-UX QA Retest #2: BUG-EXT-UX-01/02 fix probes", () => {
  it("TC-EXTUX-29: cleanReadmeSnippet strips underscore-containing GitHub emoji shortcodes without leaking or corrupting them (BUG-EXT-UX-02)", () => {
    const cleaned = cleanReadmeSnippet(
      "CI :white_check_mark: passed with :test_tube: and :heavy_plus_sign: at 12:30:45 ratio 16:9:4"
    );
    expect(cleaned).toContain("12:30:45");
    expect(cleaned).toContain("16:9:4");
    expect(cleaned).not.toContain("white_check_mark");
    expect(cleaned).not.toContain("white check mark");
    expect(cleaned).not.toContain(":test_tube:");
    expect(cleaned).not.toContain(":test tube:");
    expect(cleaned).not.toContain(":heavy_plus_sign:");
    expect(cleaned).not.toContain(":heavy plus sign:");
  });

  it("TC-EXTUX-30: Tier-3 fallback discovers .csproj in a C#/TypeScript polyglot repo with non-C# primaryLanguage (BUG-EXT-UX-01)", async () => {
    const files = {
      "package.json": JSON.stringify({
        name: "campus-web",
        dependencies: { next: "15.0.0" },
      }),
      "CampusApi/CampusApi.csproj": QA_CSPROJ,
    };
    const { mockOctokit, requestedPaths, treeCalls } = createFlexibleFallbackOctokit(files, {
      TypeScript: 9000,
      "C#": 2000,
    });

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "campus-polyglot",
        fullName: "qa-org/campus-polyglot",
        description: "Polyglot web and API workspace",
        primaryLanguage: "TypeScript",
        languagesJson: { TypeScript: 9000, "C#": 2000 },
        defaultBranch: "main",
        stars: 12,
        htmlUrl: "https://github.com/qa-org/campus-polyglot",
      },
      owner: "qa-org",
      repoName: "campus-polyglot",
      octokit: mockOctokit,
    });

    expect(treeCalls.length).toBe(1);
    expect(requestedPaths.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
    expect(result.techStack).toEqual(
      expect.arrayContaining([".NET", "ASP.NET Core", "Entity Framework Core"])
    );
    expect(result.evidenceFiles.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
  });

  it("TC-EXTUX-31: Tier-3 fallback discovers .csproj alongside Dockerfile even when language metadata is empty (BUG-EXT-UX-01)", async () => {
    const files = {
      "README.md": "# Campus Service\nASP.NET Core API",
      Dockerfile: "FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime",
      "CampusApi/CampusApi.csproj": QA_CSPROJ,
    };
    const { mockOctokit, requestedPaths, treeCalls } = createFlexibleFallbackOctokit(files, {});

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "campus-service",
        fullName: "qa-org/campus-service",
        description: "Campus operations backend service",
        primaryLanguage: null,
        languagesJson: {},
        defaultBranch: "main",
        stars: 0,
        htmlUrl: "https://github.com/qa-org/campus-service",
      },
      owner: "qa-org",
      repoName: "campus-service",
      octokit: mockOctokit,
    });

    expect(treeCalls.length).toBe(1);
    expect(requestedPaths.some((p) => p.toLowerCase().endsWith(".csproj"))).toBe(true);
    expect(result.techStack).toEqual(
      expect.arrayContaining(["ASP.NET Core", "Entity Framework Core"])
    );
    expect(result.readmeDraft.prerequisites).toContain(".NET 8+ SDK");
    expect(result.readmeDraft.installationSteps).toEqual(
      expect.arrayContaining(["dotnet restore"])
    );
    expect(result.readmeDraft.usageExample).toBe("dotnet run");
  });
});

describe("EXT-UX QA Retest #3: BUG-EXT-UX-02 final verification probes", () => {
  it("TC-EXTUX-32: cleanReadmeSnippet strips all shortcode forms after the c57aa2d reorder while preserving numeric/colon tokens and prose", () => {
    const cleaned = cleanReadmeSnippet(
      "CI :white_check_mark: (+1 :+1: / -1 :-1:) :test_tube: :heavy_plus_sign: :100: (:8ball:) **:rocket:** __:coffee:__"
    );
    for (const leaked of [
      ":white_check_mark:",
      "white_check_mark",
      "white check mark",
      ":test_tube:",
      ":heavy_plus_sign:",
      ":100:",
      ":8ball:",
      ":rocket:",
      ":coffee:",
      ":+1:",
      ":-1:",
    ]) {
      expect(cleaned).not.toContain(leaked);
    }
    expect(cleaned).toContain("CI");
    expect(cleaned).toContain("(+1");

    const numeric = cleanReadmeSnippet(
      "Runs at 12:30:45 and 09:05:00 UTC; ratio 16:9:4; port localhost:3000/api; foo:bar:baz"
    );
    expect(numeric).toContain("12:30:45");
    expect(numeric).toContain("09:05:00");
    expect(numeric).toContain("16:9:4");
    expect(numeric).toContain("localhost:3000/api");
    expect(numeric).toContain("foo:bar:baz");

    const punctuation = cleanReadmeSnippet("(:coffee:) and [:rocket:] :white_check_mark:!");
    expect(punctuation).not.toContain("coffee");
    expect(punctuation).not.toContain("rocket");
    expect(punctuation).not.toContain("white_check_mark");
    expect(punctuation).not.toContain("white check mark");
    expect(punctuation).toContain("!");
  });

  it("TC-EXTUX-33: cleanReadmeSnippet runs emoji sanitization before Markdown token stripping (source order)", () => {
    const source = readProjectFile("src/agent/fallback.ts");
    const emojiIndex = source.indexOf("const withoutEmojis = withoutHtml.replace(");
    const markdownIndex = source.indexOf(
      "const withoutMarkdownTokens = withoutEmojis.replace("
    );
    expect(emojiIndex).toBeGreaterThan(-1);
    expect(markdownIndex).toBeGreaterThan(emojiIndex);
    expect(source).toContain("(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])");
  });
});
