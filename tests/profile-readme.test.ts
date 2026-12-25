import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireAuthSessionMock,
  userFindUniqueMock,
  userUpdateMock,
  loggerErrorMock,
} = vi.hoisted(() => ({
  requireAuthSessionMock: vi.fn(),
  userFindUniqueMock: vi.fn(),
  userUpdateMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: requireAuthSessionMock,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: userFindUniqueMock,
      update: userUpdateMock,
    },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: loggerErrorMock,
  },
}));

import { GET, PUT } from "@/app/api/readme/profile/route";
import { LocaleProvider } from "@/components/i18n/LocaleProvider";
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
} from "@/services/profile-readme-template";
import {
  ProfileReadmeUserNotFoundError,
  ProfileReadmeValidationError,
  getOrCreateProfileReadmeDraft,
  getProfileReadmeStudioData,
  updateProfileReadmeDraft,
} from "@/services/profile-readme.service";

function makeValidAnalysisJson(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    projectTitle: "GitFolio AI",
    oneLineSummary: "AI-powered GitHub portfolio and ATS CV platform.",
    problemSolved: "Automates CV and README creation from real source repositories.",
    architectureSummary: "Next.js 15 App Router with Prisma and PostgreSQL.",
    techStack: ["TypeScript", "Next.js", "Prisma", "PostgreSQL"],
    cvHighlights: [
      "Built Next.js 15 platform with Prisma and PostgreSQL.",
      "Implemented bounded multi-step GitHub inspection agent.",
      "Delivered 1-page ATS PDF export with Vietnamese support.",
    ],
    readmeDraft: {
      badges: ["TypeScript", "Next.js"],
      features: ["Automated CV and README generation"],
      prerequisites: ["Node.js 24 LTS"],
      installationSteps: ["pnpm install"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "prisma/schema.prisma"],
    confidenceScore: 0.94,
    ...overrides,
  };
}

function makeMockUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "usr_ext03",
    githubId: "gh_9001",
    username: "alpha",
    displayName: "Nguyen Van Minh",
    email: "minh@example.edu.vn",
    avatarUrl: "https://avatars.githubusercontent.com/u/1",
    headline: "Full-Stack Software Engineering Student",
    bio: "Building developer tools with TypeScript and PostgreSQL.",
    socialLinksJson: {
      showCvDownload: false,
      linkedinUrl: "https://linkedin.com/in/alpha-dev",
    },
    portfolio: {
      id: "port_ext03",
      userId: "usr_ext03",
      slug: "alpha",
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
      cvDataJson: {
        header: {
          fullName: "Nguyen Van Minh",
          headline: "Full-Stack Software Engineering Student",
          email: "minh@example.edu.vn",
          githubUrl: "https://github.com/alpha",
          linkedinUrl: "https://linkedin.com/in/alpha-dev",
        },
        skills: {
          languages: ["TypeScript", "C#", "C++"],
          frameworks: ["Next.js", "ASP.NET Core"],
          devopsAndDb: ["PostgreSQL", "Docker", ".NET"],
        },
        projects: [
          {
            repositoryId: "repo_1",
            fullName: "alpha/gitfolio-ai",
            title: "GitFolio AI",
            repoUrl: "https://github.com/alpha/gitfolio-ai",
            techStack: ["TypeScript", "Next.js", "PostgreSQL"],
            highlights: ["Engineered grounded AI portfolio generator."],
            providerUsed: "GEMINI",
            confidenceScore: 0.94,
            visible: true,
            order: 0,
          },
          {
            repositoryId: "repo_hidden",
            fullName: "alpha/secret-draft",
            title: "HIDDEN_PROJECT_SHOULD_NOT_APPEAR",
            repoUrl: "https://github.com/alpha/secret-draft",
            techStack: ["Rust"],
            highlights: ["Hidden project bullet."],
            providerUsed: "GEMINI",
            confidenceScore: 0.88,
            visible: false,
            order: 1,
          },
        ],
        education: [],
        experience: [],
      },
      publishedAt: new Date("2026-12-20T00:00:00.000Z"),
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    },
    repositories: [
      {
        id: "repo_1",
        userId: "usr_ext03",
        githubRepoId: 101,
        name: "gitfolio-ai",
        fullName: "alpha/gitfolio-ai",
        description: "AI portfolio generator",
        htmlUrl: "https://github.com/alpha/gitfolio-ai",
        defaultBranch: "main",
        lastCommitSha: "abc1234",
        primaryLanguage: "TypeScript",
        languagesJson: { TypeScript: 80000, CSS: 20000 },
        stars: 24,
        isFork: false,
        relevanceScore: 95,
        pushedAt: new Date("2026-12-20T00:00:00.000Z"),
        syncedAt: new Date("2026-12-20T00:00:00.000Z"),
        analyses: [
          {
            id: "an_1",
            providerUsed: "GEMINI",
            resultJson: makeValidAnalysisJson(),
            createdAt: new Date("2026-12-20T00:00:00.000Z"),
          },
        ],
      },
      {
        id: "repo_hidden",
        userId: "usr_ext03",
        githubRepoId: 102,
        name: "secret-draft",
        fullName: "alpha/secret-draft",
        description: "Should remain hidden",
        htmlUrl: "https://github.com/alpha/secret-draft",
        defaultBranch: "main",
        lastCommitSha: "def5678",
        primaryLanguage: "Rust",
        languagesJson: { Rust: 10000 },
        stars: 2,
        isFork: false,
        relevanceScore: 60,
        pushedAt: new Date("2026-12-19T00:00:00.000Z"),
        syncedAt: new Date("2026-12-19T00:00:00.000Z"),
        analyses: [],
      },
      {
        id: "repo_fork",
        userId: "usr_ext03",
        githubRepoId: 103,
        name: "forked-lib",
        fullName: "alpha/forked-lib",
        description: "Forked repo excluded from language stats",
        htmlUrl: "https://github.com/alpha/forked-lib",
        defaultBranch: "main",
        lastCommitSha: "999aaaa",
        primaryLanguage: "PHP",
        languagesJson: { PHP: 999999 },
        stars: 500,
        isFork: true,
        relevanceScore: 10,
        pushedAt: new Date("2026-12-10T00:00:00.000Z"),
        syncedAt: new Date("2026-12-10T00:00:00.000Z"),
        analyses: [],
      },
    ],
    ...overrides,
  };
}

describe("EXT-03: aggregateLanguageBreakdown", () => {
  it("excludes forks, ignores invalid byte values, sorts descending top 5, and builds 10-block bars", () => {
    const stats = aggregateLanguageBreakdown([
      {
        isFork: false,
        languagesJson: {
          TypeScript: 78400,
          Python: 11600,
          Go: 5000,
          Rust: 3000,
          Java: 1500,
          Shell: 500,
          InvalidNeg: -50,
          InvalidZero: 0,
          InvalidNaN: Number.NaN,
          InvalidInf: Number.POSITIVE_INFINITY,
        },
      },
      {
        isFork: true,
        languagesJson: { PHP: 5_000_000 },
      },
      {
        isFork: false,
        languagesJson: null,
      },
    ]);

    expect(stats).toHaveLength(5);
    expect(stats[0]).toEqual({
      language: "TypeScript",
      bytes: 78400,
      percentage: 78.4,
      bar: "████████░░",
    });
    expect(stats[1]?.language).toBe("Python");
    expect(stats[1]?.percentage).toBe(11.6);
    expect(stats.some((s) => s.language === "PHP")).toBe(false);
    expect(stats.some((s) => s.language === "Shell")).toBe(false);
  });

  it("returns empty array when no valid bytes exist", () => {
    expect(aggregateLanguageBreakdown([])).toEqual([]);
    expect(
      aggregateLanguageBreakdown([{ isFork: false, languagesJson: { Go: 0, Rust: -10 } }])
    ).toEqual([]);
  });
});

describe("EXT-03: renderGitHubProfileReadme & evaluateProfileReadmeCompleteness", () => {
  it("renders Level 1 starter draft gracefully with 0 repos, 0 skills, and DRAFT portfolio (no portfolio link)", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: "newdev",
        displayName: "New Developer",
        email: "newdev@example.com",
      },
      portfolio: {
        slug: "newdev",
        status: "DRAFT",
        publicUrl: "https://gitfolio.example.com/u/newdev",
      },
      skills: { languages: [], frameworks: [], devopsAndDb: [] },
      languageStats: [],
      projects: [],
      stats: { totalPublicRepos: 0, totalStars: 0, analyzedRepoCount: 0 },
      hydrationLevel: "starter",
    });

    expect(md).toContain("# Hi, I'm New Developer");
    expect(md).toContain("https://github.com/newdev");
    expect(md).toContain("mailto:newdev@example.com");
    expect(md).not.toContain("Live Portfolio");
    expect(md).not.toContain("/u/newdev");
    expect(md).not.toContain("github-readme-stats");
    expect(md).toContain("<!-- Sync & analyze repositories on GitFolio AI");
    expect(md).toContain("*Generated & verified via GitFolio AI*");

    const check = evaluateProfileReadmeCompleteness(md);
    expect(check.completedCount).toBe(5);
    expect(check.hasBalancedCodeFences).toBe(true);
    expect(check.hasValidGfmTables).toBe(true);
  });

  it("renders Level 2/3 grounded README with escaped shields.io badges, PUBLISHED portfolio, and backslash-pipe safe GFM tables", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: "alpha",
        displayName: "Nguyen Van Minh",
        headline: "Full-Stack Developer",
        bio: "Passionate about clean backend engineering.",
        email: "minh@example.edu.vn",
        githubUrl: "https://github.com/alpha",
        linkedinUrl: "https://linkedin.com/in/alpha-dev",
      },
      portfolio: {
        slug: "alpha",
        status: "PUBLISHED",
        publicUrl: "https://gitfolio.example.com/u/alpha",
      },
      skills: {
        languages: ["TypeScript", "C#", "C++"],
        frameworks: ["Next.js", "ASP.NET Core"],
        devopsAndDb: ["PostgreSQL", ".NET", "Docker"],
      },
      languageStats: [
        { language: "TypeScript", bytes: 80000, percentage: 80.0, bar: "████████░░" },
        { language: "C#", bytes: 20000, percentage: 20.0, bar: "██░░░░░░░░" },
      ],
      projects: [
        {
          name: "pipe-demo",
          fullName: "alpha/pipe-demo",
          title: "Pipe\\|Demo [v1]",
          htmlUrl: "https://github.com/alpha/pipe-demo",
          summary: "Handles a\\|b and pipe | chars safely",
          techStack: ["C#", "ASP.NET Core", ".NET"],
          primaryLanguage: "C#",
          stars: 15,
        },
      ],
      stats: { totalPublicRepos: 4, totalStars: 31, analyzedRepoCount: 2 },
      hydrationLevel: "ai-grounded",
    });

    expect(md).toContain("### Programming Languages");
    expect(md).toContain("### Frameworks & Libraries");
    expect(md).toContain("### Databases, Infrastructure & Tools");
    // Escaped shields.io URLs for C#, C++, ASP.NET Core, .NET
    expect(md).toContain("https://img.shields.io/badge/C%23-");
    expect(md).toContain("https://img.shields.io/badge/C%2B%2B-");
    expect(md).toContain("https://img.shields.io/badge/ASP.NET%20Core-");
    expect(md).toContain("https://img.shields.io/badge/.NET-");
    // Published portfolio badge included
    expect(md).toContain("Live%20Portfolio");
    expect(md).toContain("](https://gitfolio.example.com/u/alpha)");
    // GFM table cells properly escape backslash + pipe (BUG-06-01 parity)
    expect(md).toContain("a\\\\\\|b and pipe \\| chars safely");
    expect(md).toContain("`████████░░`");

    const check = evaluateProfileReadmeCompleteness(md);
    expect(check.completedCount).toBe(5);
    expect(check.hasBalancedCodeFences).toBe(true);
    expect(check.hasValidGfmTables).toBe(true);
  });

  it("blocks unsafe javascript:/data:/CRLF URLs and invalid email addresses", () => {
    const md = renderGitHubProfileReadme({
      profile: {
        username: "alpha",
        displayName: "Alpha",
        email: "bad email\r\n@evil",
        githubUrl: "javascript:alert(1)",
        linkedinUrl: "data:text/html,<script>alert(1)</script>",
      },
      portfolio: {
        slug: "alpha",
        status: "PUBLISHED",
        publicUrl: "javascript:alert(2)",
      },
      skills: { languages: ["TypeScript"], frameworks: [], devopsAndDb: [] },
      languageStats: [],
      projects: [
        {
          name: "xss",
          fullName: "alpha/xss",
          title: "XSS Project",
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
    // Falls back to safe GitHub URL and safe relative /u/alpha path
    expect(md).toContain("https://github.com/alpha");
    expect(md).toContain("](/u/alpha)");
  });

  it("detects unclosed code fences, broken GFM tables, and ignores fenced headings", () => {
    const fencedOnly = [
      "```markdown",
      "# Fake Heading",
      "## Tech Stack",
      "## Featured Projects",
      "```",
    ].join("\n");
    const fencedResult = evaluateProfileReadmeCompleteness(fencedOnly);
    expect(fencedResult.completedCount).toBe(0);
    expect(fencedResult.hasBalancedCodeFences).toBe(true);

    const broken = [
      "# Real Heading",
      "```ts",
      "const unclosed = true;",
    ].join("\n");
    expect(evaluateProfileReadmeCompleteness(broken).hasBalancedCodeFences).toBe(false);

    const brokenTable = [
      "# Real Heading",
      "| A | B |",
      "| :--- | :--- |",
      "| only one cell |",
    ].join("\n");
    expect(evaluateProfileReadmeCompleteness(brokenTable).hasValidGfmTables).toBe(false);
  });
});

describe("EXT-03: profile-readme.service.ts persistence & validation", () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = "https://gitfolio-ai-prod.onrender.com";
  });

  afterEach(() => {
    if (originalAppUrl === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    }
  });

  it("hydrates grounded Profile README, excludes visible:false projects, and returns saved custom edits untouched", async () => {
    userFindUniqueMock.mockResolvedValueOnce(makeMockUserRow());

    const hydrated = await getOrCreateProfileReadmeDraft("usr_ext03");
    expect(hydrated.draft.isCustomSaved).toBe(false);
    expect(hydrated.sourceSummary.hydrationLevel).toBe("ai-grounded");
    expect(hydrated.sourceSummary.analyzedRepoCount).toBe(1);
    expect(hydrated.profile.publicPortfolioUrl).toBe(
      "https://gitfolio-ai-prod.onrender.com/u/alpha"
    );
    expect(hydrated.draft.markdownContent).toContain("GitFolio AI");
    expect(hydrated.draft.markdownContent).not.toContain("HIDDEN_PROJECT_SHOULD_NOT_APPEAR");
    expect(hydrated.draft.markdownContent).toContain("https://gitfolio-ai-prod.onrender.com/u/alpha");

    // When custom draft is already saved, return it without overwriting
    userFindUniqueMock.mockResolvedValueOnce(
      makeMockUserRow({
        socialLinksJson: {
          showCvDownload: false,
          profileReadmeMarkdown: "# Custom Saved Profile\n",
          profileReadmeUpdatedAt: "2026-12-23T10:00:00.000Z",
        },
      })
    );
    const saved = await getOrCreateProfileReadmeDraft("usr_ext03");
    expect(saved.draft.isCustomSaved).toBe(true);
    expect(saved.draft.markdownContent).toBe("# Custom Saved Profile\n");
    expect(saved.draft.updatedAt).toBe("2026-12-23T10:00:00.000Z");
  });

  it("omits portfolio URL when portfolio is DRAFT and handles malformed cvDataJson gracefully", async () => {
    userFindUniqueMock.mockResolvedValueOnce(
      makeMockUserRow({
        portfolio: {
          id: "port_draft",
          userId: "usr_ext03",
          slug: "alpha",
          theme: "MINIMAL_LIGHT",
          status: "DRAFT",
          cvDataJson: { malformed: true },
          publishedAt: null,
          updatedAt: new Date(),
        },
      })
    );

    const result = await getOrCreateProfileReadmeDraft("usr_ext03");
    expect(result.profile.publicPortfolioUrl).toBeNull();
    expect(result.draft.markdownContent).not.toContain("/u/alpha");
    expect(result.draft.markdownContent).not.toContain("Live%20Portfolio");
    expect(result.draft.markdownContent).toContain("GitFolio AI");
  });

  it("rejects invalid payloads pre-DB (BUG-06-02 defense-in-depth) and preserves showCvDownload on save/regenerate", async () => {
    const invalidPayloads: unknown[] = [
      {},
      { regenerate: false },
      { regenerate: true, markdownContent: "# Mixed" },
      { markdownContent: "# Extra", extraField: true },
      { markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH + 1) },
      { markdownContent: 12345 },
      null,
    ];

    for (const payload of invalidPayloads) {
      await expect(updateProfileReadmeDraft("usr_ext03", payload)).rejects.toThrow(
        ProfileReadmeValidationError
      );
    }
    await expect(updateProfileReadmeDraft("   ", { regenerate: true })).rejects.toThrow(
      ProfileReadmeValidationError
    );
    expect(userFindUniqueMock).not.toHaveBeenCalled();
    expect(userUpdateMock).not.toHaveBeenCalled();

    // Valid custom save preserves existing showCvDownload: false & linkedinUrl
    userFindUniqueMock.mockResolvedValueOnce(makeMockUserRow());
    userUpdateMock.mockResolvedValueOnce({});

    const updated = await updateProfileReadmeDraft("usr_ext03", {
      markdownContent: "# Updated Profile\n\n## Connect\n",
    });

    expect(updated.draft.markdownContent).toBe("# Updated Profile\n\n## Connect\n");
    expect(updated.draft.isCustomSaved).toBe(true);
    expect(userUpdateMock).toHaveBeenCalledTimes(1);
    const updateCall = userUpdateMock.mock.calls[0]?.[0] as {
      data: { socialLinksJson: Record<string, unknown> };
    };
    expect(updateCall.data.socialLinksJson.showCvDownload).toBe(false);
    expect(updateCall.data.socialLinksJson.linkedinUrl).toBe("https://linkedin.com/in/alpha-dev");
    expect(updateCall.data.socialLinksJson.profileReadmeMarkdown).toBe(
      "# Updated Profile\n\n## Connect\n"
    );
    expect(typeof updateCall.data.socialLinksJson.profileReadmeUpdatedAt).toBe("string");

    // Regenerate writes fresh grounded markdown while preserving existing socialLinksJson
    userFindUniqueMock.mockResolvedValueOnce(makeMockUserRow());
    userUpdateMock.mockResolvedValueOnce({});
    const regenerated = await updateProfileReadmeDraft("usr_ext03", { regenerate: true });
    expect(regenerated.draft.markdownContent).toContain("# Hi, I'm Nguyen Van Minh");
    expect(regenerated.completeness.completedCount).toBe(5);
  });

  it("throws ProfileReadmeUserNotFoundError when user does not exist", async () => {
    userFindUniqueMock.mockResolvedValueOnce(null);
    await expect(getOrCreateProfileReadmeDraft("usr_missing")).rejects.toThrow(
      ProfileReadmeUserNotFoundError
    );
  });
});

describe("EXT-03: GET & PUT /api/readme/profile route contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 with Cache-Control: no-store when unauthenticated", async () => {
    const unauthorized = new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
    });
    requireAuthSessionMock.mockResolvedValue({ session: null, response: unauthorized });

    const getRes = await GET();
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");

    const putRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(putRes.status).toBe(401);
  });

  it("handles GET 200, 404, and 500 cleanly without leaking internal errors", async () => {
    requireAuthSessionMock.mockResolvedValue({
      session: { user: { id: "usr_ext03", username: "alpha" } },
      response: null,
    });

    userFindUniqueMock.mockResolvedValueOnce(makeMockUserRow());
    const okRes = await GET();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const okJson = (await okRes.json()) as {
      draft: { markdownContent: string };
      completeness: { completedCount: number };
      sourceSummary: { hydrationLevel: string };
      profile: { username: string };
    };
    expect(okJson.profile.username).toBe("alpha");
    expect(okJson.completeness.completedCount).toBe(5);

    userFindUniqueMock.mockResolvedValueOnce(null);
    const notFoundRes = await GET();
    expect(notFoundRes.status).toBe(404);

    userFindUniqueMock.mockRejectedValueOnce(new Error("ECONNREFUSED secret_db_password"));
    const errRes = await GET();
    expect(errRes.status).toBe(500);
    const errBody = await errRes.text();
    expect(errBody).not.toContain("secret_db_password");
  });

  it("handles PUT 400 (bad JSON / strict schema), 200 (save & regenerate), 404, and 500", async () => {
    requireAuthSessionMock.mockResolvedValue({
      session: { user: { id: "usr_ext03", username: "alpha" } },
      response: null,
    });

    // Malformed JSON
    const badJsonRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: "{bad-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    // Extra field rejected by strict schema
    const extraFieldRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ markdownContent: "# Hi", evil: true }),
      })
    );
    expect(extraFieldRes.status).toBe(400);
    const extraJson = (await extraFieldRes.json()) as { issues?: unknown[] };
    expect(Array.isArray(extraJson.issues)).toBe(true);

    // Valid save -> 200
    userFindUniqueMock.mockResolvedValueOnce(makeMockUserRow());
    userUpdateMock.mockResolvedValueOnce({});
    const saveRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ markdownContent: "# Saved via API\n" }),
      })
    );
    expect(saveRes.status).toBe(200);
    expect(saveRes.headers.get("Cache-Control")).toBe("no-store");
    const saveJson = (await saveRes.json()) as { draft: { markdownContent: string } };
    expect(saveJson.draft.markdownContent).toBe("# Saved via API\n");

    // 404 when user absent
    userFindUniqueMock.mockResolvedValueOnce(null);
    const notFoundRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(notFoundRes.status).toBe(404);

    // 500 on DB error
    userFindUniqueMock.mockRejectedValueOnce(new Error("prisma internal failure"));
    const errRes = await PUT(
      new NextRequest("http://localhost/api/readme/profile", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      })
    );
    expect(errRes.status).toBe(500);
  });
});

describe("EXT-03: ProfileReadmeStudioClient & ReadmeStudioClient SSR contracts", () => {
  it("renders ProfileReadmeStudioClient with mode tabs, guidance banner, publish guide, and no duplicate sidebar", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProfileReadmeStudioClient, {
        initialDraft: {
          markdownContent: "# Hi, I'm Alpha\n\n## Connect\n\n## Tech Stack\n\n## Language Stats\n\n## Featured Projects\n",
          updatedAt: null,
          isCustomSaved: false,
        },
        initialSourceSummary: {
          syncedRepoCount: 0,
          analyzedRepoCount: 0,
          totalStars: 0,
          hasCvSkills: false,
          portfolioStatus: "DRAFT",
          hydrationLevel: "starter",
        },
        profile: {
          username: "alpha",
          displayName: "Alpha",
          portfolioSlug: "alpha",
          portfolioStatus: "DRAFT",
          publicPortfolioUrl: null,
        },
        firstRepositoryId: "repo_1",
      })
    );

    expect(html).not.toContain("<aside");
    expect(html).toContain("Repository README");
    expect(html).toContain('href="/dashboard/readme/repo_1"');
    expect(html).toContain("Profile README (@alpha)");
    expect(html).toContain("Starter profile draft");
    expect(html).toContain('data-testid="profile-readme-guidance-banner"');
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('href="/dashboard/cv"');
    expect(html).toContain('data-testid="profile-readme-publish-guide"');
    expect(html).toContain('href="https://github.com/new"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="Save Draft"');
    expect(html).toContain("Download README.md");
    expect(html).not.toContain('data-testid="profile-readme-unsaved-reminder"');

    // Verify unsaved navigation guard & beforeunload wiring in source
    const studioSource = readFileSync(
      path.resolve(process.cwd(), "src/components/readme/ProfileReadmeStudioClient.tsx"),
      "utf8"
    );
    expect(studioSource).toContain("useRegisterUnsavedGuard");
    expect(studioSource).toContain('window.addEventListener("beforeunload"');
    expect(studioSource).toContain('data-testid="profile-readme-unsaved-reminder"');
    expect(profileReadmeUpdateInputSchema.safeParse({ regenerate: true }).success).toBe(true);
  });

  it("hides guidance banner when analyzedRepoCount > 0 and wires 2-tab switcher in ReadmeStudioClient", () => {
    const profileHtml = renderToStaticMarkup(
      React.createElement(ProfileReadmeStudioClient, {
        initialDraft: {
          markdownContent: "# Hi, I'm Alpha\n",
          updatedAt: "2026-12-24T00:00:00.000Z",
          isCustomSaved: true,
        },
        initialSourceSummary: {
          syncedRepoCount: 3,
          analyzedRepoCount: 2,
          totalStars: 20,
          hasCvSkills: true,
          portfolioStatus: "PUBLISHED",
          hydrationLevel: "ai-grounded",
        },
        profile: {
          username: "alpha",
          displayName: "Alpha",
          portfolioSlug: "alpha",
          portfolioStatus: "PUBLISHED",
          publicPortfolioUrl: "https://gitfolio.example.com/u/alpha",
        },
        firstRepositoryId: null,
      })
    );
    expect(profileHtml).toContain("Grounded in 2 analyzed repos");
    expect(profileHtml).not.toContain('data-testid="profile-readme-guidance-banner"');
    expect(profileHtml).toContain('href="/dashboard/readme"');

    const repoStudioHtml = renderToStaticMarkup(
      React.createElement(ReadmeStudioClient, {
        repositories: [],
        currentRepository: {
          id: "repo_1",
          name: "gitfolio-ai",
          fullName: "alpha/gitfolio-ai",
          htmlUrl: "https://github.com/alpha/gitfolio-ai",
          defaultBranch: "main",
          description: "API",
          primaryLanguage: "TypeScript",
        },
        initialDraft: {
          id: "draft_1",
          repositoryId: "repo_1",
          userId: "usr_1",
          sourceAnalysisId: null,
          markdownContent: "# GitFolio AI\n",
          updatedAt: "2026-12-24T00:00:00.000Z",
        },
        sourceAnalysis: null,
        username: "alpha",
      })
    );
    expect(repoStudioHtml).toContain("Repository README");
    expect(repoStudioHtml).toContain("Profile README (@alpha)");
    expect(repoStudioHtml).toContain('href="/dashboard/readme/profile"');
  });

  it("BUG-EXT-03-01 regression: percent-encodes Markdown link destinations so ) and | never truncate links or break GFM tables", () => {
    expect(escapeMarkdownLinkDestination("https://example.com/a(b)c|d<e>\"'\\ f")).toBe(
      "https://example.com/a%28b%29c%7Cd%3Ce%3E%22%27%5C%20f"
    );

    const md = renderGitHubProfileReadme({
      profile: {
        username: "alpha(dev)",
        displayName: "Alpha Dev",
        email: "dev)ops@example.org",
        githubUrl: "https://example.com/alpha)profile",
        linkedinUrl: "https://example.com/in/alpha|dev",
      },
      portfolio: {
        slug: "alpha(dev)",
        status: "PUBLISHED",
        publicUrl: "https://example.com/u/alpha)dev",
      },
      skills: { languages: ["TypeScript"], frameworks: [], devopsAndDb: [] },
      languageStats: [],
      projects: [
        {
          name: "pipe-repo",
          fullName: "alpha/pipe-repo",
          title: "Pipe Repo",
          htmlUrl: "https://example.com/repo)v1|v2",
          summary: "Handles edge URLs safely",
          techStack: ["TypeScript"],
          primaryLanguage: "TypeScript",
          stars: 5,
        },
      ],
      stats: { totalPublicRepos: 1, totalStars: 5, analyzedRepoCount: 0 },
      hydrationLevel: "metadata",
    });

    const completeness = evaluateProfileReadmeCompleteness(md);
    expect(completeness.hasValidGfmTables).toBe(true);
    expect(completeness.completedCount).toBe(5);

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: md }));
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");

    expect(hrefs.some((href) => href === "mailto:dev%29ops@example.org")).toBe(true);
    expect(hrefs.some((href) => href === "https://example.com/alpha%29profile")).toBe(true);
    expect(hrefs.some((href) => href === "https://example.com/in/alpha%7Cdev")).toBe(true);
    expect(hrefs.some((href) => href === "https://example.com/u/alpha%29dev")).toBe(true);
    expect(hrefs.some((href) => href === "https://example.com/repo%29v1%7Cv2")).toBe(true);
  });

  it("supports Featured Projects selection via selectedProjectIds, persists in socialLinksJson preserving showCvDownload, and filters ghost IDs", async () => {
    const mockRepos = [
      {
        id: "repo_a",
        name: "GitFolio-AI",
        fullName: "alpha/GitFolio-AI",
        htmlUrl: "https://github.com/alpha/GitFolio-AI",
        description: "AI portfolio platform",
        primaryLanguage: "TypeScript",
        languagesJson: { TypeScript: 40000 },
        stars: 12,
        isFork: false,
        relevanceScore: 95,
        pushedAt: new Date("2026-12-20T00:00:00.000Z"),
        analyses: [{ id: "an_a", providerUsed: "GEMINI", resultJson: makeValidAnalysisJson(), createdAt: new Date() }],
      },
      {
        id: "repo_b",
        name: "alphabot",
        fullName: "alpha/alphabot",
        htmlUrl: "https://github.com/alpha/alphabot",
        description: "Local LLM Discord bot",
        primaryLanguage: "Java",
        languagesJson: { Java: 30000 },
        stars: 4,
        isFork: false,
        relevanceScore: 80,
        pushedAt: new Date("2026-12-18T00:00:00.000Z"),
        analyses: [],
      },
      {
        id: "repo_c",
        name: "payment-remake",
        fullName: "alpha/payment-remake",
        htmlUrl: "https://github.com/alpha/payment-remake",
        description: "Strategy pattern demo",
        primaryLanguage: "Java",
        languagesJson: { Java: 10000 },
        stars: 1,
        isFork: false,
        relevanceScore: 70,
        pushedAt: new Date("2026-12-15T00:00:00.000Z"),
        analyses: [],
      },
    ];

    // 1) Initial studio data exposes all 3 availableProjects & default selectedProjectIds
    userFindUniqueMock.mockResolvedValueOnce(
      makeMockUserRow({
        socialLinksJson: { showCvDownload: true, linkedinUrl: "https://linkedin.com/in/alpha" },
        portfolio: null,
        repositories: mockRepos,
      })
    );
    const initialStudio = await getProfileReadmeStudioData("usr_ext03");
    expect(initialStudio.availableProjects.map((p) => p.id)).toEqual([
      "repo_a",
      "repo_b",
      "repo_c",
    ]);
    expect(initialStudio.availableProjects[0]?.isAnalyzed).toBe(true);
    expect(initialStudio.selectedProjectIds).toEqual(["repo_a", "repo_b", "repo_c"]);

    // 2) Regenerate with subset [repo_a, repo_c] + ghost ID -> omits repo_b & ghost, persists profileReadmeProjectIds & preserves showCvDownload
    userFindUniqueMock.mockResolvedValueOnce(
      makeMockUserRow({
        socialLinksJson: { showCvDownload: true, linkedinUrl: "https://linkedin.com/in/alpha" },
        portfolio: null,
        repositories: mockRepos,
      })
    );
    userUpdateMock.mockResolvedValueOnce({});

    const subsetResult = await updateProfileReadmeDraft("usr_ext03", {
      regenerate: true,
      selectedProjectIds: ["repo_a", "ghost_unowned_repo", "repo_c", "repo_a"],
    });
    expect(subsetResult.draft.markdownContent).toContain("GitFolio-AI");
    expect(subsetResult.draft.markdownContent).toContain("payment-remake");
    expect(subsetResult.draft.markdownContent).not.toContain("alphabot");
    expect(subsetResult.draft.markdownContent).not.toContain("ghost_unowned_repo");

    const persistedSocial = userUpdateMock.mock.calls.at(-1)?.[0]?.data?.socialLinksJson as Record<
      string,
      unknown
    >;
    expect(persistedSocial.showCvDownload).toBe(true);
    expect(persistedSocial.linkedinUrl).toBe("https://linkedin.com/in/alpha");
    expect(persistedSocial.profileReadmeProjectIds).toEqual(["repo_a", "repo_c"]);

    // 3) Subsequent plain regenerate honors saved profileReadmeProjectIds from socialLinksJson
    userFindUniqueMock.mockResolvedValueOnce(
      makeMockUserRow({
        socialLinksJson: {
          showCvDownload: true,
          profileReadmeProjectIds: ["repo_b"],
        },
        portfolio: null,
        repositories: mockRepos,
      })
    );
    userUpdateMock.mockResolvedValueOnce({});
    const honoredResult = await updateProfileReadmeDraft("usr_ext03", { regenerate: true });
    expect(honoredResult.draft.markdownContent).toContain("alphabot");
    expect(honoredResult.draft.markdownContent).not.toContain("payment-remake");

    // 4) Clearing selection ([]) cleanly omits Featured Projects table rows
    userFindUniqueMock.mockResolvedValueOnce(
      makeMockUserRow({
        socialLinksJson: { showCvDownload: true },
        portfolio: null,
        repositories: mockRepos,
      })
    );
    userUpdateMock.mockResolvedValueOnce({});
    const emptyResult = await updateProfileReadmeDraft("usr_ext03", {
      regenerate: true,
      selectedProjectIds: [],
    });
    expect(emptyResult.draft.markdownContent).not.toContain("payment-remake");
    expect(emptyResult.draft.markdownContent).not.toContain("alphabot");

    // 5) Schema validation accepts selectedProjectIds and rejects empty strings or >20 items
    expect(
      profileReadmeUpdateInputSchema.safeParse({
        regenerate: true,
        selectedProjectIds: ["repo_a"],
      }).success
    ).toBe(true);
    expect(
      profileReadmeUpdateInputSchema.safeParse({
        regenerate: true,
        selectedProjectIds: [""],
      }).success
    ).toBe(false);
    expect(
      profileReadmeUpdateInputSchema.safeParse({
        regenerate: true,
        selectedProjectIds: Array.from({ length: 21 }, (_, idx) => `repo_${idx}`),
      }).success
    ).toBe(false);
  });

  it("renders ProfileReadmeStudioClient Featured Projects selector in both EN and VI locales", () => {
    const props = {
      initialDraft: {
        markdownContent: "# Hi, I'm Alpha\n",
        updatedAt: "2026-12-25T00:00:00.000Z",
        isCustomSaved: true,
      },
      initialSourceSummary: {
        syncedRepoCount: 2,
        analyzedRepoCount: 1,
        totalStars: 12,
        hasCvSkills: true,
        portfolioStatus: "PUBLISHED" as const,
        hydrationLevel: "ai-grounded" as const,
      },
      profile: {
        username: "alpha",
        displayName: "Alpha",
        portfolioSlug: "alpha",
        portfolioStatus: "PUBLISHED" as const,
        publicPortfolioUrl: "https://gitfolio.example.com/u/alpha",
      },
      firstRepositoryId: "repo_a",
      initialAvailableProjects: [
        {
          id: "repo_a",
          name: "GitFolio-AI",
          fullName: "alpha/GitFolio-AI",
          title: "GitFolio AI",
          primaryLanguage: "TypeScript",
          stars: 12,
          isAnalyzed: true,
        },
        {
          id: "repo_b",
          name: "alphabot",
          fullName: "alpha/alphabot",
          title: "AlphaBot",
          primaryLanguage: "Java",
          stars: 0,
          isAnalyzed: false,
        },
      ],
      initialSelectedProjectIds: ["repo_a"],
    };

    const enHtml = renderToStaticMarkup(
      React.createElement(LocaleProvider, {
        initialLocale: "en",
        children: React.createElement(ProfileReadmeStudioClient, props),
      })
    );
    expect(enHtml).toContain('data-testid="profile-readme-project-selector"');
    expect(enHtml).toContain("Select Featured Projects (1/2 selected)");
    expect(enHtml).toContain("Apply &amp; Regenerate");
    expect(enHtml).toContain("AI Analyzed");
    expect(enHtml).toContain("alpha/GitFolio-AI");
    expect(enHtml).toContain("alpha/alphabot");

    const viHtml = renderToStaticMarkup(
      React.createElement(LocaleProvider, {
        initialLocale: "vi",
        children: React.createElement(ProfileReadmeStudioClient, props),
      })
    );
    expect(viHtml).toContain('data-testid="profile-readme-project-selector"');
    expect(viHtml).toContain("Chọn Dự án Nổi bật (đã chọn 1/2)");
    expect(viHtml).toContain("Áp dụng &amp; Tạo lại");
    expect(viHtml).toContain("Đã phân tích AI");
  });
});

