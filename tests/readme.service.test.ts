import { afterEach, describe, expect, it, vi } from "vitest";

const repoFindManyMock = vi.fn();
const repoFindFirstMock = vi.fn();
const draftFindUniqueMock = vi.fn();
const draftCreateMock = vi.fn();
const draftUpdateMock = vi.fn();
const draftUpsertMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    repository: {
      findMany: (...args: unknown[]) => repoFindManyMock(...args),
      findFirst: (...args: unknown[]) => repoFindFirstMock(...args),
    },
    readmeDraft: {
      findUnique: (...args: unknown[]) => draftFindUniqueMock(...args),
      create: (...args: unknown[]) => draftCreateMock(...args),
      update: (...args: unknown[]) => draftUpdateMock(...args),
      upsert: (...args: unknown[]) => draftUpsertMock(...args),
    },
  },
}));

import type { AnalysisResult } from "@/agent/schemas";
import {
  MAX_README_MARKDOWN_LENGTH,
  ReadmeRepositoryNotFoundError,
  ReadmeValidationError,
  buildShieldsBadgeUrl,
  escapeMarkdownTableCell,
  evaluateReadmeCompleteness,
  formatShieldsBadgeMarkdown,
  getOrCreateReadmeDraft,
  listUserReadmeRepositories,
  readmeUpdateInputSchema,
  renderPolishedReadmeMarkdown,
  updateReadmeDraft,
  wrapCodeFence,
} from "@/services/readme.service";

const FIXED_NOW = new Date("2026-12-09T10:00:00.000Z");

function makeAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "GitFolio AI",
    oneLineSummary: "Turn GitHub repositories into an ATS CV, README.md, and developer portfolio.",
    problemSolved: "Automates technical CV and repository documentation authoring for IT students.",
    architectureSummary: "Next.js App Router modular monolith backed by Prisma and PostgreSQL.",
    techStack: ["TypeScript", "Next.js", "React", "Tailwind CSS", "Prisma", "PostgreSQL", "Docker"],
    cvHighlights: [
      "Built 4-tool GitHub inspection agent with strict Zod grounding.",
      "Implemented 3-tier Gemini to Groq to Rule fallback resilience.",
      "Created 1-page ATS PDF export using React PDF.",
    ],
    readmeDraft: {
      badges: ["TypeScript", "Next.js", "PostgreSQL", "Docker"],
      features: [
        "Grounded code inspection via package.json & commit history",
        "1-page ATS-compliant PDF export",
        "Live GFM README.md Studio",
      ],
      prerequisites: ["Node.js 24 LTS", "pnpm 12+", "PostgreSQL 16"],
      installationSteps: ["git clone https://github.com/NTH236/GitFolio-AI.git", "pnpm install", "pnpm db:migrate"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "prisma/schema.prisma", "src/app/page.tsx", "Dockerfile"],
    confidenceScore: 0.94,
    ...overrides,
  };
}

describe("readme.service: Shields.io escaping, table/fence safety & 5-profile GFM rendering", () => {
  it("properly escapes Shields.io special characters and sanitizes badge alt text and colors", () => {
    expect(buildShieldsBadgeUrl("C++")).toBe(
      "https://img.shields.io/badge/C%2B%2B-00599C?style=flat-square"
    );
    expect(buildShieldsBadgeUrl("C#")).toBe(
      "https://img.shields.io/badge/C%23-512BD4?style=flat-square"
    );
    expect(buildShieldsBadgeUrl("Next.js")).toBe(
      "https://img.shields.io/badge/Next.js-0F172A?style=flat-square"
    );
    expect(buildShieldsBadgeUrl("Node.js")).toBe(
      "https://img.shields.io/badge/Node.js-339933?style=flat-square"
    );
    expect(buildShieldsBadgeUrl("my-tech_stack")).toBe(
      "https://img.shields.io/badge/my--tech__stack-4F46E5?style=flat-square"
    );
    expect(buildShieldsBadgeUrl("CI/CD", "not-a-hex")).toBe(
      "https://img.shields.io/badge/CI%2FCD-4F46E5?style=flat-square"
    );

    const badgeMd = formatShieldsBadgeMarkdown("ASP.NET [Core]\n8?", "#10B981");
    expect(badgeMd).toBe(
      "![ASP.NET Core 8?](https://img.shields.io/badge/ASP.NET%20%5BCore%5D%208%3F-10B981?style=flat-square)"
    );
  });

  it("escapes GFM table pipes/newlines and selects safe code fences when code contains backticks", () => {
    expect(escapeMarkdownTableCell("React | Next.js\nTailwind")).toBe("React \\| Next.js Tailwind");
    expect(escapeMarkdownTableCell("a\\|b")).toBe("a\\\\\\|b");
    expect(escapeMarkdownTableCell("   ")).toBe("—");

    // BUG-06-01: even backslashes before pipe (`\\|`) is a real delimiter and must flag invalid GFM table
    const brokenBackslashPipeTable = [
      "| Layer | Tech |",
      "| :--- | :--- |",
      "| Core | a\\\\|b |",
    ].join("\n");
    expect(evaluateReadmeCompleteness(brokenBackslashPipeTable).hasValidGfmTables).toBe(false);

    // Properly escaped `\\\|` stays in one cell and evaluates valid
    const validBackslashPipeTable = [
      "| Layer | Tech |",
      "| :--- | :--- |",
      `| Core | ${escapeMarkdownTableCell("a\\|b")} |`,
    ].join("\n");
    expect(evaluateReadmeCompleteness(validBackslashPipeTable).hasValidGfmTables).toBe(true);

    const nestedFence = wrapCodeFence('echo "```hello```"\nnpm test', "bash");
    expect(nestedFence.startsWith("````bash\n")).toBe(true);
    expect(nestedFence.endsWith("\n````")).toBe(true);
    expect(evaluateReadmeCompleteness(nestedFence).hasBalancedCodeFences).toBe(true);
  });

  it("generates complete, valid GFM (>= 5 sections, balanced fences, valid tables) across 5 diverse stacks", () => {
    const profiles: Array<{
      name: string;
      repo: {
        name: string;
        fullName: string;
        htmlUrl: string;
        defaultBranch: string;
        description: string | null;
        primaryLanguage: string | null;
      };
      analysis: AnalysisResult;
    }> = [
      {
        name: "TypeScript / Next.js / PostgreSQL",
        repo: {
          name: "gitfolio-ai",
          fullName: "nth236/gitfolio-ai",
          htmlUrl: "https://github.com/nth236/gitfolio-ai",
          defaultBranch: "main",
          description: "AI developer portfolio engine",
          primaryLanguage: "TypeScript",
        },
        analysis: makeAnalysis(),
      },
      {
        name: "Python / FastAPI / Redis",
        repo: {
          name: "ml-inference-api",
          fullName: "nth236/ml-inference-api",
          htmlUrl: "https://github.com/nth236/ml-inference-api",
          defaultBranch: "main",
          description: "FastAPI inference gateway",
          primaryLanguage: "Python",
        },
        analysis: makeAnalysis({
          projectTitle: "ML Inference API",
          techStack: ["Python", "FastAPI", "SQLAlchemy", "Redis", "Docker"],
          readmeDraft: {
            badges: ["Python", "FastAPI", "Redis"],
            features: ["Async batch predictions", "Redis response caching"],
            prerequisites: ["Python 3.12+"],
            installationSteps: ["pip install -r requirements.txt"],
            usageExample: "uvicorn app.main:app --reload",
          },
          evidenceFiles: ["requirements.txt", "app/main.py", "Dockerfile"],
        }),
      },
      {
        name: "Java / Spring Boot / MySQL",
        repo: {
          name: "campus-booking-service",
          fullName: "nth236/campus-booking-service",
          htmlUrl: "https://github.com/nth236/campus-booking-service",
          defaultBranch: "main",
          description: "Spring Boot room scheduler",
          primaryLanguage: "Java",
        },
        analysis: makeAnalysis({
          projectTitle: "Campus Booking Service",
          techStack: ["Java", "Spring Boot", "MySQL", "Maven", "JUnit"],
          readmeDraft: {
            badges: ["Java", "Spring Boot", "MySQL"],
            features: ["Conflict-free room reservations", "Role-based approval workflow"],
            prerequisites: ["JDK 21", "Maven 3.9+"],
            installationSteps: ["mvn clean install"],
            usageExample: "mvn spring-boot:run",
          },
          evidenceFiles: ["pom.xml", "src/main/java/App.java"],
        }),
      },
      {
        name: "Go / Gin / Docker / Kubernetes",
        repo: {
          name: "rate-limiter-gateway",
          fullName: "nth236/rate-limiter-gateway",
          htmlUrl: "https://github.com/nth236/rate-limiter-gateway",
          defaultBranch: "main",
          description: "Distributed token bucket proxy",
          primaryLanguage: "Go",
        },
        analysis: makeAnalysis({
          projectTitle: "Rate Limiter Gateway",
          techStack: ["Go", "Gin", "Redis", "Docker", "Kubernetes"],
          readmeDraft: {
            badges: ["Go", "Gin", "Docker"],
            features: ["Sub-5ms sliding window limiter", "Prometheus metrics"],
            prerequisites: ["Go 1.23+"],
            installationSteps: ["go mod download", "go build ./..."],
            usageExample: "go run ./cmd/server",
          },
          evidenceFiles: ["go.mod", "cmd/server/main.go", "Dockerfile"],
        }),
      },
      {
        name: "C++ / C# / Special-Char Stack",
        repo: {
          name: "graphics-engine-bridge",
          fullName: "nth236/graphics-engine-bridge",
          htmlUrl: "https://github.com/nth236/graphics-engine-bridge",
          defaultBranch: "main",
          description: "C++ & C# interop bridge",
          primaryLanguage: "C++",
        },
        analysis: makeAnalysis({
          projectTitle: "Graphics Engine Bridge",
          techStack: ["C++", "C#", "ASP.NET", "CI/CD", "my-tech_stack", "Custom|PipeLib"],
          readmeDraft: {
            badges: ["C++", "C#", "my-tech_stack", "CI/CD"],
            features: ["Zero-copy interop", "Automated benchmark runner"],
            prerequisites: ["CMake 3.28", ".NET 8 SDK"],
            installationSteps: ["cmake -B build && cmake --build build"],
            usageExample: 'echo "```demo```"\n./build/bridge --run',
          },
          evidenceFiles: ["CMakeLists.txt", "src/bridge.cpp"],
        }),
      },
    ];

    for (const profile of profiles) {
      const md = renderPolishedReadmeMarkdown({
        repository: profile.repo,
        analysis: profile.analysis,
      });
      const stats = evaluateReadmeCompleteness(md);

      expect(stats).toEqual({
        badges: true,
        overview: true,
        techStack: true,
        installation: true,
        usage: true,
        completedCount: 5,
        totalCount: 5,
        hasBalancedCodeFences: true,
        hasValidGfmTables: true,
      });
      expect(md).toContain("## Project Structure");
      expect(md).toContain("## License");
    }

    // Verify metadata-only fallback (unanalyzed repo) also yields valid 5/5 GFM
    const fallbackMd = renderPolishedReadmeMarkdown({
      repository: {
        name: "bare-tool",
        fullName: "nth236/bare-tool",
        htmlUrl: "https://github.com/nth236/bare-tool",
        defaultBranch: "main",
        description: null,
        primaryLanguage: "Rust",
      },
      analysis: null,
    });
    const fallbackStats = evaluateReadmeCompleteness(fallbackMd);
    expect(fallbackStats.completedCount).toBe(5);
    expect(fallbackStats.hasBalancedCodeFences).toBe(true);
    expect(fallbackStats.hasValidGfmTables).toBe(true);
  });

  it("ignores headings inside code fences and flags unclosed fences or mismatched GFM tables", () => {
    const insideFenceOnly = [
      "# Title",
      "```markdown",
      "## Overview",
      "## Tech Stack",
      "## Installation",
      "## Usage",
      "```",
    ].join("\n");
    const stats = evaluateReadmeCompleteness(insideFenceOnly);
    expect(stats.completedCount).toBe(0);
    expect(stats.hasBalancedCodeFences).toBe(true);

    const brokenFence = "# Title\n```bash\necho hi\n";
    expect(evaluateReadmeCompleteness(brokenFence).hasBalancedCodeFences).toBe(false);

    const brokenTable = [
      "| Layer | Tech |",
      "| :--- | :--- |",
      "| Frontend | Next.js | EXTRA_COL |",
    ].join("\n");
    expect(evaluateReadmeCompleteness(brokenTable).hasValidGfmTables).toBe(false);
  });

  it("enforces strict Zod update schema for markdownContent vs regenerate", () => {
    expect(readmeUpdateInputSchema.safeParse({ markdownContent: "# Hello" }).success).toBe(true);
    expect(readmeUpdateInputSchema.safeParse({ regenerate: true }).success).toBe(true);
    expect(readmeUpdateInputSchema.safeParse({}).success).toBe(false);
    expect(readmeUpdateInputSchema.safeParse({ regenerate: false }).success).toBe(false);
    expect(
      readmeUpdateInputSchema.safeParse({ markdownContent: "# Hi", regenerate: true }).success
    ).toBe(false);
    expect(
      readmeUpdateInputSchema.safeParse({ markdownContent: "# Hi", extra: 1 }).success
    ).toBe(false);
    expect(
      readmeUpdateInputSchema.safeParse({
        markdownContent: "x".repeat(MAX_README_MARKDOWN_LENGTH + 1),
      }).success
    ).toBe(false);
  });
});

describe("readme.service: DB persistence, edit preservation, P2002 race & IDOR isolation", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("lists repositories ordered analyzed-first, then relevanceScore desc, then pushedAt desc", async () => {
    repoFindManyMock.mockResolvedValueOnce([
      {
        id: "r_unanalyzed_high",
        name: "unanalyzed",
        fullName: "nth236/unanalyzed",
        htmlUrl: "https://github.com/nth236/unanalyzed",
        defaultBranch: "main",
        description: null,
        primaryLanguage: "Go",
        relevanceScore: 99,
        pushedAt: new Date("2026-12-09T00:00:00.000Z"),
        analyses: [],
        readmeDrafts: [],
      },
      {
        id: "r_analyzed_low",
        name: "analyzed-low",
        fullName: "nth236/analyzed-low",
        htmlUrl: "https://github.com/nth236/analyzed-low",
        defaultBranch: "main",
        description: "desc",
        primaryLanguage: "TypeScript",
        relevanceScore: 70,
        pushedAt: new Date("2026-12-08T00:00:00.000Z"),
        analyses: [{ providerUsed: "GEMINI" }],
        readmeDrafts: [{ id: "d1" }],
      },
      {
        id: "r_analyzed_high",
        name: "analyzed-high",
        fullName: "nth236/analyzed-high",
        htmlUrl: "https://github.com/nth236/analyzed-high",
        defaultBranch: "main",
        description: "desc",
        primaryLanguage: "Python",
        relevanceScore: 85,
        pushedAt: new Date("2026-12-07T00:00:00.000Z"),
        analyses: [{ providerUsed: "GROQ" }],
        readmeDrafts: [],
      },
    ]);

    const repos = await listUserReadmeRepositories("user_1");
    expect(repos.map((r) => r.id)).toEqual([
      "r_analyzed_high",
      "r_analyzed_low",
      "r_unanalyzed_high",
    ]);
    expect(repos[1]?.hasSavedDraft).toBe(true);
    expect(repos[0]?.providerUsed).toBe("GROQ");
  });

  it("preserves saved user drafts on GET, creates polished draft when missing, handles P2002 race, and blocks IDOR", async () => {
    // 1. Cross-user IDOR / missing repo -> 404
    repoFindFirstMock.mockResolvedValueOnce(null);
    await expect(getOrCreateReadmeDraft("user_attacker", "repo_victim")).rejects.toBeInstanceOf(
      ReadmeRepositoryNotFoundError
    );

    const ownedRepo = {
      id: "repo_1",
      name: "gitfolio-ai",
      fullName: "nth236/gitfolio-ai",
      htmlUrl: "https://github.com/nth236/gitfolio-ai",
      defaultBranch: "main",
      description: "AI portfolio tool",
      primaryLanguage: "TypeScript",
      analyses: [
        {
          id: "an_1",
          providerUsed: "GEMINI",
          commitSha: "abc1234",
          resultJson: makeAnalysis(),
          createdAt: FIXED_NOW,
        },
      ],
    };

    // 2. Existing non-empty draft preserved verbatim without overwriting
    repoFindFirstMock.mockResolvedValueOnce(ownedRepo);
    draftFindUniqueMock.mockResolvedValueOnce({
      id: "draft_existing",
      repositoryId: "repo_1",
      userId: "user_1",
      sourceAnalysisId: "an_1",
      markdownContent: "# My Hand-Edited README\nDo not overwrite me.",
      updatedAt: FIXED_NOW,
    });

    const existing = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(existing.draft.markdownContent).toContain("My Hand-Edited README");
    expect(draftCreateMock).not.toHaveBeenCalled();

    // 3. Missing draft -> creates polished GFM
    repoFindFirstMock.mockResolvedValueOnce(ownedRepo);
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "draft_created",
      ...data,
      updatedAt: FIXED_NOW,
    }));

    const created = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(created.draft.id).toBe("draft_created");
    expect(created.completeness.completedCount).toBe(5);
    expect(created.sourceAnalysis?.providerUsed).toBe("GEMINI");

    // 4. P2002 concurrent create race -> returns winner cleanly
    repoFindFirstMock.mockResolvedValueOnce(ownedRepo);
    draftFindUniqueMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "draft_race_winner",
        repositoryId: "repo_1",
        userId: "user_1",
        sourceAnalysisId: "an_1",
        markdownContent: "# Winner Draft",
        updatedAt: FIXED_NOW,
      });
    draftCreateMock.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint"), { code: "P2002" })
    );

    const raced = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(raced.draft.id).toBe("draft_race_winner");
  });

  it("updates saved markdownContent and regenerates polished GFM when regenerate: true", async () => {
    const ownedRepo = {
      id: "repo_1",
      name: "gitfolio-ai",
      fullName: "nth236/gitfolio-ai",
      htmlUrl: "https://github.com/nth236/gitfolio-ai",
      defaultBranch: "main",
      description: "AI portfolio tool",
      primaryLanguage: "TypeScript",
      analyses: [
        {
          id: "an_2",
          providerUsed: "GROQ",
          commitSha: "def5678",
          resultJson: makeAnalysis(),
          createdAt: FIXED_NOW,
        },
      ],
    };

    // Save custom markdownContent
    repoFindFirstMock.mockResolvedValueOnce(ownedRepo);
    draftUpsertMock.mockImplementationOnce(async ({ update }: { update: { markdownContent: string } }) => ({
      id: "draft_1",
      repositoryId: "repo_1",
      userId: "user_1",
      sourceAnalysisId: "an_1",
      markdownContent: update.markdownContent,
      updatedAt: FIXED_NOW,
    }));

    const saved = await updateReadmeDraft("user_1", "repo_1", {
      markdownContent: "# Edited\n\n## Overview\nCustom docs",
    });
    expect(saved.draft.markdownContent).toContain("Custom docs");
    expect(saved.completeness.overview).toBe(true);

    // Regenerate fresh template from latest analysis
    repoFindFirstMock.mockResolvedValueOnce(ownedRepo);
    draftUpsertMock.mockImplementationOnce(
      async ({ update }: { update: { markdownContent: string; sourceAnalysisId: string | null } }) => ({
        id: "draft_1",
        repositoryId: "repo_1",
        userId: "user_1",
        sourceAnalysisId: update.sourceAnalysisId,
        markdownContent: update.markdownContent,
        updatedAt: FIXED_NOW,
      })
    );

    const regenerated = await updateReadmeDraft("user_1", "repo_1", { regenerate: true });
    expect(regenerated.draft.sourceAnalysisId).toBe("an_2");
    expect(regenerated.completeness.completedCount).toBe(5);
    expect(regenerated.draft.markdownContent).toContain("## Tech Stack");

    // BUG-06-02: direct service call with >100,000 chars throws ReadmeValidationError before DB access
    repoFindFirstMock.mockClear();
    draftUpsertMock.mockClear();
    await expect(
      updateReadmeDraft("user_1", "repo_1", {
        markdownContent: "x".repeat(MAX_README_MARKDOWN_LENGTH + 1),
      })
    ).rejects.toBeInstanceOf(ReadmeValidationError);
    expect(repoFindFirstMock).not.toHaveBeenCalled();
    expect(draftUpsertMock).not.toHaveBeenCalled();
  });
});

