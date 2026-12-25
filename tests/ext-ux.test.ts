import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { REPO_ANALYZER_SYSTEM_PROMPT } from "@/agent/analyzer";
import {
  cleanReadmeSnippet,
  inferSetupMetadata,
  parseDeterministicRepositoryAnalysis,
} from "@/agent/fallback";
import type { RepoInspectorOctokit } from "@/agent/tools";
import { extractGroundedTechEvidence } from "@/agent/schemas";
import { renderAtsResumePdfBuffer } from "@/components/cv/AtsResumePdf";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { WorkflowStepper } from "@/components/dashboard/WorkflowStepper";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import { PortfolioEditorClient } from "@/components/portfolio/PortfolioEditorClient";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DashboardRepository } from "@/services/github.service";
import type { CvData, PublicPortfolioViewModel, SerializedPortfolio } from "@/services/portfolio.service";

const SAMPLE_REPO: DashboardRepository = {
  id: "repo_ext_1",
  githubRepoId: 901,
  name: "smart-campus-api",
  fullName: "alpha/smart-campus-api",
  description: "Campus management backend API",
  htmlUrl: "https://github.com/alpha/smart-campus-api",
  defaultBranch: "main",
  lastCommitSha: "abcdef1234567890",
  primaryLanguage: "TypeScript",
  languages: { TypeScript: 42000 },
  stars: 12,
  isFork: false,
  isEmpty: false,
  relevanceScore: 88,
  pushedAt: "2026-12-20T00:00:00.000Z",
  syncedAt: "2026-12-20T00:00:00.000Z",
  latestAnalysis: null,
};

const SAMPLE_CV_DATA: CvData = {
  header: {
    fullName: "Nguyen Van Minh",
    headline: "Full-Stack Software Engineering Student",
    email: "minh@example.edu.vn",
    githubUrl: "https://github.com/alpha",
    linkedinUrl: "https://linkedin.com/in/alpha-dev",
  },
  skills: {
    languages: ["TypeScript", "Java"],
    frameworks: ["Next.js", "Spring Boot"],
    devopsAndDb: ["PostgreSQL", "Docker"],
  },
  projects: [
    {
      repositoryId: "repo_ext_1",
      fullName: "alpha/smart-campus-api",
      title: "Smart Campus API",
      repoUrl: "https://github.com/alpha/smart-campus-api",
      techStack: ["TypeScript", "Next.js", "PostgreSQL"],
      highlights: ["Built REST endpoints with Prisma ORM and PostgreSQL."],
      providerUsed: "GEMINI",
      confidenceScore: 0.95,
      visible: true,
      order: 0,
    },
  ],
  education: [
    {
      id: "edu-1",
      institution: "University of Information Technology",
      major: "Software Engineering",
      periodOrGpa: "2022 - 2026 | GPA: 3.7",
    },
  ],
  experience: [],
};

const SAMPLE_PORTFOLIO: SerializedPortfolio = {
  id: "port_1",
  userId: "usr_1",
  slug: "alpha",
  theme: "MINIMAL_LIGHT",
  status: "DRAFT",
  cvDataJson: SAMPLE_CV_DATA,
  publishedAt: null,
  updatedAt: "2026-12-20T00:00:00.000Z",
};

const SAMPLE_PUBLIC_VM: PublicPortfolioViewModel = {
  slug: "alpha",
  username: "alpha",
  displayName: "Nguyen Van Minh",
  avatarUrl: null,
  headline: "Full-Stack Software Engineering Student",
  bio: "Building developer tools with TypeScript and PostgreSQL.",
  email: "minh@example.edu.vn",
  githubUrl: "https://github.com/alpha",
  linkedinUrl: "https://linkedin.com/in/alpha-dev",
  theme: "DEVELOPER_DARK",
  showCvDownload: true,
  cvPdfUrl: "/u/alpha/cv.pdf",
  skills: SAMPLE_CV_DATA.skills,
  projects: [
    {
      repositoryId: "repo_ext_1",
      fullName: "alpha/smart-campus-api",
      title: "Smart Campus API",
      repoUrl: "https://github.com/alpha/smart-campus-api",
      summary: "Campus management backend API",
      primaryLanguage: "TypeScript",
      stars: 12,
      techStack: ["TypeScript", "Next.js", "PostgreSQL"],
      highlights: ["Built REST endpoints with Prisma ORM and PostgreSQL."],
    },
  ],
};

describe("EXT-UX Deliverable 1 & 2: BrandLogo, icon.svg consistency & sticky sidebar", () => {
  it("keeps BrandLogo SVG geometry and palette identical to src/app/icon.svg", () => {
    const iconSvg = readFileSync(path.resolve(process.cwd(), "src/app/icon.svg"), "utf8");
    const brandHtml = renderToStaticMarkup(React.createElement(BrandLogo, { size: 32 }));

    expect(iconSvg).toContain('fill="#4F46E5"');
    expect(brandHtml).toContain('fill="#4F46E5"');
    expect(iconSvg).toContain('stroke="#C7D2FE"');
    expect(brandHtml).toContain('stroke="#C7D2FE"');
    expect(iconSvg).toContain('cx="18.5" cy="16"');
    expect(brandHtml).toContain('cx="18.5" cy="16"');
    expect(iconSvg).toContain("M8.5 6.5H18.5L23.5 11.5V24");
    expect(brandHtml).toContain("M8.5 6.5H18.5L23.5 11.5V24");
  });

  it("wires sticky viewport-height desktop sidebar in dashboard layout", () => {
    const layoutSource = readFileSync(
      path.resolve(process.cwd(), "src/app/dashboard/layout.tsx"),
      "utf8"
    );
    expect(layoutSource).toContain("lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto");
    expect(layoutSource).toContain("<BrandLogo");
  });
});

describe("EXT-UX Deliverable 3: WorkflowStepper & RepoCard failure state", () => {
  it("renders all 4 workflow steps with accurate completion and next-step links", () => {
    const initialHtml = renderToStaticMarkup(
      React.createElement(WorkflowStepper, { analyzedRepoCount: 0, portfolioStatus: "DRAFT" })
    );
    expect(initialHtml).toContain("Sync &amp; Analyze Repos");
    expect(initialHtml).toContain("Build &amp; Export CV");
    expect(initialHtml).toContain("Polish README.md");
    expect(initialHtml).toContain("Publish Portfolio");
    expect(initialHtml).toContain('href="/dashboard/cv"');
    expect(initialHtml).toContain('href="/dashboard/readme"');
    expect(initialHtml).toContain('href="/dashboard/portfolio"');
    expect(initialHtml).toContain('aria-current="step"');

    const analyzedDraftHtml = renderToStaticMarkup(
      React.createElement(WorkflowStepper, { analyzedRepoCount: 3, portfolioStatus: "DRAFT" })
    );
    expect(analyzedDraftHtml).toContain("3 repos analyzed");
    expect(analyzedDraftHtml).toContain("Open CV Builder");

    const publishedHtml = renderToStaticMarkup(
      React.createElement(WorkflowStepper, { analyzedRepoCount: 3, portfolioStatus: "PUBLISHED" })
    );
    expect(publishedHtml).toContain("Live public page active");
    expect(publishedHtml).toContain("Manage Portfolio");
  });

  it("renders Analysis failed badge + Retry button and suppresses Queued for AI on failed RepoCard", () => {
    const failedHtml = renderToStaticMarkup(
      React.createElement(RepoCard, {
        repository: SAMPLE_REPO,
        isSelected: true,
        isLimitReached: false,
        isAnalyzing: false,
        analysisError: "Daily AI analysis limit reached (10/10 used in 24h).",
        onToggleSelect: vi.fn(),
        onRetry: vi.fn(),
      })
    );

    expect(failedHtml).toContain("Analysis failed");
    expect(failedHtml).toContain("Daily AI analysis limit reached");
    expect(failedHtml).toContain('aria-label="Retry analysis for alpha/smart-campus-api"');
    expect(failedHtml).toContain(">Retry<");
    expect(failedHtml).not.toContain("Queued for AI");
  });

  it("shows Queued for AI only when selected, unanalyzed, not analyzing, and without error", () => {
    const queuedHtml = renderToStaticMarkup(
      React.createElement(RepoCard, {
        repository: SAMPLE_REPO,
        isSelected: true,
        isLimitReached: false,
        isAnalyzing: false,
        analysisError: null,
        onToggleSelect: vi.fn(),
      })
    );
    expect(queuedHtml).toContain("Queued for AI");
    expect(queuedHtml).not.toContain("Analysis failed");
  });
});

describe("EXT-UX Deliverable 4: Portfolio Editor & Public Theme UX overhaul", () => {
  it("renders Draft callout, Publish label, and Publish to Open affordance in DRAFT mode", () => {
    const draftHtml = renderToStaticMarkup(
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: { ...SAMPLE_PORTFOLIO, status: "DRAFT" },
        initialCvData: SAMPLE_CV_DATA,
        initialProfile: {
          username: "alpha",
          displayName: "Nguyen Van Minh",
          avatarUrl: null,
          bio: "Student dev",
          showCvDownload: true,
        },
        projectRepoMeta: {},
        analyzedRepoCount: 1,
        appBaseUrl: "https://gitfolio-ai-prod.onrender.com",
      })
    );

    expect(draftHtml).toContain('data-testid="portfolio-status-badge"');
    expect(draftHtml).toContain('aria-label="Publish public portfolio"');
    expect(draftHtml).toContain(">Publish<");
    expect(draftHtml).toContain("Publish to Open ↗");
    expect(draftHtml).toContain('data-testid="portfolio-draft-callout"');
    expect(draftHtml).toContain("Publish Live");
    expect(draftHtml).not.toContain('data-testid="portfolio-live-callout"');
  });

  it("renders Open Live link and emerald live callout in PUBLISHED mode", () => {
    const liveHtml = renderToStaticMarkup(
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: { ...SAMPLE_PORTFOLIO, status: "PUBLISHED" },
        initialCvData: SAMPLE_CV_DATA,
        initialProfile: {
          username: "alpha",
          displayName: "Nguyen Van Minh",
          avatarUrl: null,
          bio: "Student dev",
          showCvDownload: true,
        },
        projectRepoMeta: {},
        analyzedRepoCount: 1,
        appBaseUrl: "https://gitfolio-ai-prod.onrender.com",
      })
    );

    expect(liveHtml).toContain('aria-label="Open public portfolio in new tab"');
    expect(liveHtml).toContain("Open Live ↗");
    expect(liveHtml).toContain('data-testid="portfolio-live-callout"');
    expect(liveHtml).toContain("Open Live Portfolio ↗");
    expect(liveHtml).toContain("Copy Public URL");
  });

  it("omits ~/u/<slug>, renders labeled GitHub/LinkedIn/Email pills with URL tooltips, and uses updated skill labels", () => {
    const darkHtml = renderToStaticMarkup(
      React.createElement(DeveloperDarkTheme, { portfolio: SAMPLE_PUBLIC_VM })
    );
    expect(darkHtml).not.toContain("~/u/alpha");
    expect(darkHtml).toContain("Download CV (PDF)");
    expect(darkHtml).toContain('title="https://github.com/alpha"');
    expect(darkHtml).toContain(">GitHub<");
    expect(darkHtml).toContain('title="https://linkedin.com/in/alpha-dev"');
    expect(darkHtml).toContain(">LinkedIn<");
    expect(darkHtml).toContain('title="minh@example.edu.vn"');
    expect(darkHtml).toContain(">Email<");
    expect(darkHtml).toContain("Programming Languages");
    expect(darkHtml).toContain("Frameworks &amp; Libraries");
    expect(darkHtml).toContain("Databases, Infrastructure &amp; Tools");

    const lightHtml = renderToStaticMarkup(
      React.createElement(MinimalLightTheme, {
        portfolio: { ...SAMPLE_PUBLIC_VM, theme: "MINIMAL_LIGHT" },
      })
    );
    expect(lightHtml).toContain('title="https://github.com/alpha"');
    expect(lightHtml).toContain(">GitHub<");
    expect(lightHtml).toContain("Programming Languages");
    expect(lightHtml).toContain("Frameworks &amp; Libraries");
    expect(lightHtml).toContain("Databases, Infrastructure &amp; Tools");
  });
});

describe("EXT-UX Deliverable 5: CV Skills per-row quick-add, terminology & unsaved guards", () => {
  it("renders per-row skill inputs with auto-hiding examples when empty and hides examples when populated", () => {
    const emptySkillsCv: CvData = {
      ...SAMPLE_CV_DATA,
      skills: { languages: [], frameworks: [], devopsAndDb: [] },
    };
    const emptyHtml = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: emptySkillsCv,
        initialAnalyzedRepoCount: 0,
        username: "alpha",
      })
    );

    expect(emptyHtml).toContain("Programming Languages");
    expect(emptyHtml).toContain("Frameworks &amp; Libraries");
    expect(emptyHtml).toContain("Databases, Infrastructure &amp; Tools");
    expect(emptyHtml).toContain('placeholder="e.g., TypeScript, Java, Python"');
    expect(emptyHtml).toContain('placeholder="e.g., Next.js, Spring Boot, React"');
    expect(emptyHtml).toContain('placeholder="e.g., PostgreSQL, Docker, Maven"');
    expect(emptyHtml).toContain('data-testid="skill-examples-languages"');
    expect(emptyHtml).toContain('data-testid="skill-examples-frameworks"');
    expect(emptyHtml).toContain('data-testid="skill-examples-devopsAndDb"');
    expect(emptyHtml).toContain("Analyze GitHub repositories");

    const populatedHtml = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: SAMPLE_CV_DATA,
        initialAnalyzedRepoCount: 2,
        username: "alpha",
      })
    );
    expect(populatedHtml).not.toContain('data-testid="skill-examples-languages"');
    expect(populatedHtml).not.toContain('data-testid="skill-examples-frameworks"');
    expect(populatedHtml).not.toContain('data-testid="skill-examples-devopsAndDb"');
  });

  it("uses updated skill bucket labels in CvPreviewSheet and renders valid ATS PDF", async () => {
    const previewHtml = renderToStaticMarkup(
      React.createElement(CvPreviewSheet, { cvData: SAMPLE_CV_DATA })
    );
    expect(previewHtml).toContain("Programming Languages:");
    expect(previewHtml).toContain("Frameworks &amp; Libraries:");
    expect(previewHtml).toContain("Databases, Infrastructure &amp; Tools:");

    const pdfBuf = await renderAtsResumePdfBuffer(SAMPLE_CV_DATA);
    expect(pdfBuf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdfBuf.byteLength).toBeLessThanOrEqual(500 * 1024);
  });

  it("wires beforeunload guard and Save Draft accessibility contract in ReadmeStudioClient & CvBuilderClient", () => {
    const readmeHtml = renderToStaticMarkup(
      React.createElement(ReadmeStudioClient, {
        repositories: [
          {
            id: "repo_ext_1",
            name: "smart-campus-api",
            fullName: "alpha/smart-campus-api",
            htmlUrl: "https://github.com/alpha/smart-campus-api",
            defaultBranch: "main",
            description: "API",
            primaryLanguage: "TypeScript",
            hasAnalysis: true,
            providerUsed: "GEMINI",
            hasSavedDraft: true,
          },
        ],
        currentRepository: {
          id: "repo_ext_1",
          name: "smart-campus-api",
          fullName: "alpha/smart-campus-api",
          htmlUrl: "https://github.com/alpha/smart-campus-api",
          defaultBranch: "main",
          description: "API",
          primaryLanguage: "TypeScript",
        },
        initialDraft: {
          id: "draft_1",
          repositoryId: "repo_ext_1",
          userId: "usr_1",
          sourceAnalysisId: null,
          markdownContent: "# Smart Campus API\n",
          updatedAt: "2026-12-20T00:00:00.000Z",
        },
        sourceAnalysis: null,
      })
    );
    expect(readmeHtml).toContain('aria-label="Save Draft"');
    expect(readmeHtml).toContain("Save Draft");

    const cvSource = readFileSync(
      path.resolve(process.cwd(), "src/components/cv/CvBuilderClient.tsx"),
      "utf8"
    );
    const readmeSource = readFileSync(
      path.resolve(process.cwd(), "src/components/readme/ReadmeStudioClient.tsx"),
      "utf8"
    );
    expect(cvSource).toContain('window.addEventListener("beforeunload"');
    expect(readmeSource).toContain('window.addEventListener("beforeunload"');
  });
});

describe("EXT-UX Deliverable 6: Agent .csproj grounding, fallback cleanliness & tighter CV prompt", () => {
  it("extracts C#, .NET, ASP.NET Core, and Entity Framework Core from .csproj files", () => {
    const csproj = `
      <Project Sdk="Microsoft.NET.Sdk.Web">
        <PropertyGroup>
          <TargetFramework>net8.0</TargetFramework>
        </PropertyGroup>
        <ItemGroup>
          <PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" Version="8.0.0" />
          <PackageReference Include="Swashbuckle.AspNetCore" Version="6.5.0" />
        </ItemGroup>
      </Project>
    `;

    const grounded = extractGroundedTechEvidence({
      languages: { "C#": 25000 },
      filesRead: [{ path: "TestAPI/TestAPI.csproj", content: csproj }],
      treePaths: ["TestAPI/TestAPI.csproj", "TestAPI/Program.cs"],
    });

    expect(grounded.detectedStack).toContain("C#");
    expect(grounded.detectedStack).toContain(".NET");
    expect(grounded.detectedStack).toContain("ASP.NET Core");
    expect(grounded.detectedStack).toContain("Entity Framework Core");
  });

  it("infers .NET setup metadata for .csproj/C# repos and never duplicates git clone in usageExample", () => {
    const dotnetFromFile = inferSetupMetadata(
      ["TestAPI/TestAPI.csproj"],
      ["C#"],
      "https://github.com/NTH236/TestAPI"
    );
    expect(dotnetFromFile.prerequisites).toContain(".NET 8+ SDK");
    expect(dotnetFromFile.installationSteps).toEqual([
      "git clone https://github.com/NTH236/TestAPI",
      "dotnet restore",
    ]);
    expect(dotnetFromFile.usageExample).toBe("dotnet run");

    const unknownRepo = inferSetupMetadata(
      ["README.md"],
      ["Markdown"],
      "https://github.com/alpha/notes"
    );
    expect(unknownRepo.installationSteps).toEqual(["git clone https://github.com/alpha/notes"]);
    expect(unknownRepo.usageExample).not.toContain("git clone");
    expect(unknownRepo.usageExample.length).toBeGreaterThan(5);
  });

  it("strips Markdown reference links, badge definitions, raw URLs, and emoji shortcodes cleanly", () => {
    const messyReadme = [
      "[![Build Status][build-img]][build-url]",
      "[build-img]: https://img.shields.io/badge/build-passing-green",
      "[build-url]: https://github.com/alpha/demo/actions",
      "# Starter App :coffee: :rocket:",
      "See https://example.com/docs for details and [API Guide][api-ref].",
      "[api-ref]: https://example.com/api",
    ].join("\n");

    const cleaned = cleanReadmeSnippet(messyReadme);
    expect(cleaned).not.toContain("https://");
    expect(cleaned).not.toContain("[build-img]");
    expect(cleaned).not.toContain(":coffee:");
    expect(cleaned).not.toContain(":rocket:");
    expect(cleaned).toContain("Starter App");
    expect(cleaned).toContain("API Guide");

    // BUG-EXT-UX-02 regression: preserve numeric colon ratios & timestamps while stripping digit-leading, underscore, & Markdown-wrapped emoji shortcodes
    const withTimestamps = cleanReadmeSnippet(
      "Release :100: (:8ball:) **:rocket:** __:white_check_mark:__ :test_tube: :heavy_plus_sign: at 12:30:45 UTC with 16:9:4 ratio | :coffee: | :+1:."
    );
    expect(withTimestamps).toContain("12:30:45");
    expect(withTimestamps).toContain("16:9:4");
    expect(withTimestamps).not.toContain(":100:");
    expect(withTimestamps).not.toContain(":8ball:");
    expect(withTimestamps).not.toContain(":rocket:");
    expect(withTimestamps).not.toContain(":coffee:");
    expect(withTimestamps).not.toContain(":+1:");
    expect(withTimestamps).not.toContain("white_check_mark");
    expect(withTimestamps).not.toContain("white check mark");
    expect(withTimestamps).not.toContain("test_tube");
    expect(withTimestamps).not.toContain("test tube");
    expect(withTimestamps).not.toContain("heavy_plus_sign");
    expect(withTimestamps).not.toContain("heavy plus sign");
  });

  it("discovers and reads .csproj in Tier-3 deterministic fallback even when primaryLanguage is null (BUG-EXT-UX-01 regression)", async () => {
    const csproj = `<Project Sdk="Microsoft.NET.Sdk.Web"><ItemGroup><PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" Version="8.0.0" /></ItemGroup></Project>`;
    const mockOctokit: RepoInspectorOctokit = {
      git: {
        getTree: vi.fn().mockResolvedValue({
          data: {
            tree: [
              { path: "Api/Api.csproj", type: "blob" },
              { path: "Api/Program.cs", type: "blob" },
            ],
            truncated: false,
          },
        }),
      },
      repos: {
        getContent: vi.fn().mockImplementation(async ({ path: reqPath }: { path: string }) => {
          if (reqPath === "Api/Api.csproj") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from(csproj, "utf8").toString("base64"),
              },
            };
          }
          throw Object.assign(new Error("Not Found"), { status: 404 });
        }),
        listLanguages: vi.fn().mockResolvedValue({ data: {} }),
        listCommits: vi.fn().mockResolvedValue({ data: [] }),
      },
    };

    const result = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "campus-api",
        fullName: "alpha/campus-api",
        description: null,
        primaryLanguage: null,
        languagesJson: {},
        defaultBranch: "main",
        stars: 0,
        htmlUrl: "https://github.com/alpha/campus-api",
      },
      owner: "alpha",
      repoName: "campus-api",
      octokit: mockOctokit,
    });

    expect(result.evidenceFiles).toContain("Api/Api.csproj");
    expect(result.techStack).toEqual(
      expect.arrayContaining(["C#", ".NET", "ASP.NET Core", "Entity Framework Core"])
    );
    expect(result.readmeDraft.prerequisites).toContain(".NET 8+ SDK");
    expect(result.readmeDraft.installationSteps).toContain("dotnet restore");
    expect(result.readmeDraft.usageExample).toBe("dotnet run");

    // Also verify polyglot (package.json + .csproj) and Dockerized (Dockerfile + .csproj) repos
    const polyglotOctokit: RepoInspectorOctokit = {
      git: {
        getTree: vi.fn().mockResolvedValue({
          data: {
            tree: [
              { path: "package.json", type: "blob" },
              { path: "Dockerfile", type: "blob" },
              { path: "Api/Api.csproj", type: "blob" },
            ],
            truncated: false,
          },
        }),
      },
      repos: {
        getContent: vi.fn().mockImplementation(async ({ path: reqPath }: { path: string }) => {
          if (reqPath === "package.json") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from('{"dependencies":{"next":"15.0.0"}}', "utf8").toString("base64"),
              },
            };
          }
          if (reqPath === "Dockerfile") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from("FROM mcr.microsoft.com/dotnet/aspnet:8.0", "utf8").toString("base64"),
              },
            };
          }
          if (reqPath === "Api/Api.csproj") {
            return {
              data: {
                type: "file",
                encoding: "base64",
                content: Buffer.from(csproj, "utf8").toString("base64"),
              },
            };
          }
          throw Object.assign(new Error("Not Found"), { status: 404 });
        }),
        listLanguages: vi.fn().mockResolvedValue({ data: { "C#": 24000, TypeScript: 8000 } }),
        listCommits: vi.fn().mockResolvedValue({ data: [] }),
      },
    };
    const polyglotResult = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: "campus-polyglot",
        fullName: "alpha/campus-polyglot",
        description: null,
        primaryLanguage: "C#",
        languagesJson: { "C#": 24000, TypeScript: 8000 },
        defaultBranch: "main",
        stars: 0,
        htmlUrl: "https://github.com/alpha/campus-polyglot",
      },
      owner: "alpha",
      repoName: "campus-polyglot",
      octokit: polyglotOctokit,
    });
    expect(polyglotResult.evidenceFiles).toContain("Api/Api.csproj");
    expect(polyglotResult.techStack).toEqual(
      expect.arrayContaining(["ASP.NET Core", "Entity Framework Core"])
    );
  });

  it("enforces concise bullets, no acronym expansion, and no fabricated performance claims in prompt", () => {
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("<= 20 words");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("do NOT expand common acronyms");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("NEVER invent numeric performance percentages");
  });
});

describe("EXT-UX Live Staging Polish: tailwind-merge contrast, Manual Save CV & Navigation Guard", () => {
  it("preserves text-light-on-primary alongside custom Stitch font-size tokens in cn() and small primary Buttons", () => {
    const merged = cn("bg-light-primary text-light-on-primary", "px-md py-xs text-label-sm");
    expect(merged).toContain("bg-light-primary");
    expect(merged).toContain("text-light-on-primary");
    expect(merged).toContain("text-label-sm");

    // Color overrides still deduplicate properly while preserving font-size tokens
    const colorOverride = cn(
      "text-light-on-primary text-label-sm",
      "text-light-on-surface"
    );
    expect(colorOverride).toContain("text-light-on-surface");
    expect(colorOverride).not.toContain("text-light-on-primary");
    expect(colorOverride).toContain("text-label-sm");

    const smPrimaryHtml = renderToStaticMarkup(
      React.createElement(Button, { variant: "primary", size: "sm" }, "Publish Live")
    );
    expect(smPrimaryHtml).toContain("bg-light-primary");
    expect(smPrimaryHtml).toContain("text-light-on-primary");
    expect(smPrimaryHtml).toContain("text-label-sm");
  });

  it("enforces manual save (no auto-save), clean unsaved banners without duplicate buttons, and 3-action navigation guard for CV Builder & README Studio only", () => {
    const cvSource = readFileSync(
      path.resolve(process.cwd(), "src/components/cv/CvBuilderClient.tsx"),
      "utf8"
    );
    const readmeSource = readFileSync(
      path.resolve(process.cwd(), "src/components/readme/ReadmeStudioClient.tsx"),
      "utf8"
    );
    const portfolioSource = readFileSync(
      path.resolve(process.cwd(), "src/components/portfolio/PortfolioEditorClient.tsx"),
      "utf8"
    );
    const layoutSource = readFileSync(
      path.resolve(process.cwd(), "src/app/dashboard/layout.tsx"),
      "utf8"
    );
    const sidebarSource = readFileSync(
      path.resolve(process.cwd(), "src/components/dashboard/DashboardSidebarNav.tsx"),
      "utf8"
    );
    const guardSource = readFileSync(
      path.resolve(process.cwd(), "src/components/dashboard/UnsavedChangesContext.tsx"),
      "utf8"
    );

    // CV Builder: manual save only (no 1.2s autosave timer) + registered navigation guard + no duplicate button inside warning banner
    expect(cvSource).not.toContain("scheduleAutoSave");
    expect(cvSource).not.toContain("autoSaveTimerRef");
    expect(cvSource).toContain("useRegisterUnsavedGuard");
    const cvBannerStart = cvSource.indexOf('data-testid="cv-unsaved-reminder"');
    const cvBannerEnd = cvSource.indexOf(") : null}", cvBannerStart);
    expect(cvSource.slice(cvBannerStart, cvBannerEnd)).not.toContain("<Button");

    // README Studio: registered navigation guard + no duplicate button inside warning banner
    expect(readmeSource).toContain("useRegisterUnsavedGuard");
    const readmeBannerStart = readmeSource.indexOf('data-testid="readme-unsaved-reminder"');
    const readmeBannerEnd = readmeSource.indexOf(") : null}", readmeBannerStart);
    expect(readmeSource.slice(readmeBannerStart, readmeBannerEnd)).not.toContain("<Button");

    // Portfolio Editor: explicitly excluded from navigation lock
    expect(portfolioSource).not.toContain("useRegisterUnsavedGuard");

    // Dashboard layout & sidebar nav wire UnsavedChangesProvider + GuardedDashboardLink + 3-action dialog
    expect(layoutSource).toContain("UnsavedChangesProvider");
    expect(layoutSource).toContain("GuardedDashboardLink");
    expect(sidebarSource).toContain("GuardedDashboardLink");
    expect(guardSource).toContain('role="dialog"');
    expect(guardSource).toContain("Save &amp; Leave".replace("&amp;", "&"));
    expect(guardSource).toContain("Discard Changes");
    expect(guardSource).toContain("Stay on Page");
  });

  it("prevents stale Next.js router cache across dashboard editors and keeps GitFolio AI logo untruncated in sidebar", () => {
    const guardSource = readFileSync(
      path.resolve(process.cwd(), "src/components/dashboard/UnsavedChangesContext.tsx"),
      "utf8"
    );
    const layoutSource = readFileSync(
      path.resolve(process.cwd(), "src/app/dashboard/layout.tsx"),
      "utf8"
    );
    const profileReadmeSource = readFileSync(
      path.resolve(process.cwd(), "src/components/readme/ProfileReadmeStudioClient.tsx"),
      "utf8"
    );
    const repoReadmeSource = readFileSync(
      path.resolve(process.cwd(), "src/components/readme/ReadmeStudioClient.tsx"),
      "utf8"
    );
    const cvSource = readFileSync(
      path.resolve(process.cwd(), "src/components/cv/CvBuilderClient.tsx"),
      "utf8"
    );
    const portfolioSource = readFileSync(
      path.resolve(process.cwd(), "src/components/portfolio/PortfolioEditorClient.tsx"),
      "utf8"
    );

    // Router cache invalidation: prefetch=false by default + refreshRouter() wired into all 4 dashboard editors
    expect(guardSource).toContain("prefetch = false");
    expect(guardSource).toContain("refreshRouter");
    expect(guardSource).toContain("router.refresh()");
    expect(profileReadmeSource).toContain("refreshRouter()");
    expect(repoReadmeSource).toContain("refreshRouter()");
    expect(cvSource).toContain("refreshRouter()");
    expect(portfolioSource).toContain("refreshRouter()");
    // Portfolio Editor must STILL never register unsaved navigation lock
    expect(portfolioSource).not.toContain("useRegisterUnsavedGuard");

    // Sidebar layout: BrandLogo has its own full-width row (whitespace-nowrap) and LanguageToggle sits cleanly above user card
    expect(layoutSource).toContain("text-title-md text-light-on-surface whitespace-nowrap");
    const brandIndex = layoutSource.indexOf("<BrandLogo");
    const navIndex = layoutSource.indexOf("<DashboardSidebarNav");
    const toggleIndex = layoutSource.indexOf("<LanguageToggle");
    expect(brandIndex).toBeGreaterThan(-1);
    expect(navIndex).toBeGreaterThan(brandIndex);
    expect(toggleIndex).toBeGreaterThan(navIndex);
  });
});
