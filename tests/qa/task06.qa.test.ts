import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Independent QA suite for TASK-06 (FR-06 Automated README.md Studio).
 * Derived from SRS.md FR-06/NFR-01/NFR-04/NFR-06, DIAGRAM.md Diagrams 2-3
 * (ReadmeDraft), TASK_BACKLOG TASK-06 pass criteria, AGENTS.md API contracts,
 * agent/ui_references/INDEX.md screen 04 and the strengthened TASK-06 coding
 * prompt (100k limit, Shields escaping, IDOR, P2002 race, XSS-safe preview)
 * — NOT from the coding agent's own tests.
 * Prisma / auth-guard / next-auth `auth` / next/navigation are mocked at the
 * module boundary; the real readme service, real API route (with the real
 * service behind it), real template renderer and real React components run.
 * Retest Update #1: BUG-06-01/BUG-06-02 characterizations have been flipped to
 * assert the fixed behaviour (commit a4e4854) plus deeper parity/defense-in-
 * depth probes (TC-06-33..TC-06-35) independent of the coding agent's tests.
 */

const repoFindManyMock = vi.fn();
const repoFindFirstMock = vi.fn();
const draftFindUniqueMock = vi.fn();
const draftCreateMock = vi.fn();
const draftUpdateMock = vi.fn();
const draftUpsertMock = vi.fn();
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
import { GET, PUT } from "@/app/api/readme/[repoId]/route";
import { ReadmePreview, sanitizeMarkdownUrl } from "@/components/readme/ReadmePreview";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import IndexPage from "@/app/dashboard/readme/page";
import RepoPage from "@/app/dashboard/readme/[repoId]/page";
import { logger } from "@/lib/logger";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NOW = new Date("2026-12-09T10:00:00.000Z");
const REPO = {
  name: "qa-probe",
  fullName: "qauser/qa-probe",
  htmlUrl: "https://github.com/qauser/qa-probe",
  defaultBranch: "main",
  description: "QA probe repository",
  primaryLanguage: "TypeScript",
};

function makeAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "QA Probe Project",
    oneLineSummary: "A probe project for independent README QA.",
    problemSolved: "Manual README authoring is slow and error prone.",
    architectureSummary: "Layered service architecture with a pure template renderer.",
    techStack: ["TypeScript", "Next.js", "PostgreSQL", "Docker"],
    cvHighlights: [
      "Shipped a measured improvement for the probe.",
      "Reduced manual documentation time for the probe.",
      "Delivered reliable GFM output for the probe.",
    ],
    readmeDraft: {
      badges: ["TypeScript", "Next.js"],
      features: ["Deterministic GFM rendering", "Live completeness pills"],
      prerequisites: ["Node.js 24 LTS", "pnpm 12"],
      installationSteps: ["git clone https://github.com/qauser/qa-probe.git", "pnpm install"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "src/app/page.tsx", "Dockerfile"],
    confidenceScore: 0.91,
    ...overrides,
  };
}

function ownedRepoRow(analyses: unknown[] = []) {
  return { ...REPO, id: "repo_1", analyses };
}

function validAnalysisRow(id = "an_1", providerUsed = "GEMINI") {
  return { id, providerUsed, commitSha: "abc1234", resultJson: makeAnalysis(), createdAt: NOW };
}

function draftRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "draft_1",
    repositoryId: "repo_1",
    userId: "user_1",
    sourceAnalysisId: "an_1",
    markdownContent: "# Existing",
    updatedAt: NOW,
    ...overrides,
  };
}

function authedResult() {
  return {
    session: {
      user: { id: "user_1", username: "qauser", name: "QA User", email: null, image: null },
      expires: "2026-12-31T00:00:00.000Z",
    },
    response: null,
  };
}

function unauthedResult() {
  return {
    session: null,
    response: NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    ),
  };
}

function routeCtx(repoId: unknown) {
  return { params: Promise.resolve({ repoId }) } as never;
}

function readSrc(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Template rendering, Shields escaping, table/fence safety (FR-06)
// ---------------------------------------------------------------------------

describe("QA06 template: GFM generation across stacks & metadata fallback", () => {
  it("TC-06-01 renders all FR-06 sections with valid GFM for independent Rust/Kotlin/Ruby profiles", () => {
    const profiles = [
      {
        repo: { name: "axum-gateway", fullName: "qauser/axum-gateway", htmlUrl: "https://github.com/qauser/axum-gateway", defaultBranch: "main", description: "Rust gateway", primaryLanguage: "Rust" },
        analysis: makeAnalysis({
          projectTitle: "Axum Gateway",
          techStack: ["Rust", "Tokio", "Axum", "Docker"],
          readmeDraft: { badges: ["Rust", "Docker"], features: ["Tokio runtime", "Health probes"], prerequisites: ["Rust 1.85"], installationSteps: ["cargo build --release"], usageExample: "cargo run --release" },
          evidenceFiles: ["Cargo.toml", "src/main.rs", "Dockerfile"],
        }),
      },
      {
        repo: { name: "android-client", fullName: "qauser/android-client", htmlUrl: "https://github.com/qauser/android-client", defaultBranch: "develop", description: "Kotlin client", primaryLanguage: "Kotlin" },
        analysis: makeAnalysis({
          projectTitle: "Android Client",
          techStack: ["Kotlin", "Gradle", "SQLite"],
          readmeDraft: { badges: ["Kotlin"], features: ["Offline cache"], prerequisites: ["JDK 21"], installationSteps: ["./gradlew assembleDebug"], usageExample: "./gradlew connectedAndroidTest" },
          evidenceFiles: ["build.gradle.kts", "app/src/main/java/Main.kt"],
        }),
      },
      {
        repo: { name: "rails-portal", fullName: "qauser/rails-portal", htmlUrl: "https://github.com/qauser/rails-portal", defaultBranch: "main", description: "Rails portal", primaryLanguage: "Ruby" },
        analysis: makeAnalysis({
          projectTitle: "Rails Portal",
          techStack: ["Ruby", "PostgreSQL", "Docker"],
          readmeDraft: { badges: ["Ruby"], features: ["Role based access"], prerequisites: ["Ruby 3.4"], installationSteps: ["bundle install"], usageExample: "bin/rails server" },
          evidenceFiles: ["Gemfile", "config/routes.rb"],
        }),
      },
    ];

    for (const profile of profiles) {
      const md = renderPolishedReadmeMarkdown({ repository: profile.repo, analysis: profile.analysis });
      const stats = evaluateReadmeCompleteness(md);
      expect(stats.completedCount).toBe(5);
      expect(stats.hasBalancedCodeFences).toBe(true);
      expect(stats.hasValidGfmTables).toBe(true);
      expect(md).toContain("## Overview");
      expect(md).toContain("## Key Features");
      expect(md).toContain("## Tech Stack");
      expect(md).toContain("| Layer | Technology |");
      expect(md).toContain("## Project Structure");
      expect(md).toContain("## Getting Started");
      expect(md).toContain("### Prerequisites");
      expect(md).toContain("### Installation");
      expect(md).toContain("## Usage");
      expect(md).toContain("## License");
      expect(md).toContain("img.shields.io/badge/");
      for (const file of profile.analysis.evidenceFiles) {
        expect(md).toContain(path.basename(file));
      }
      expect(md).toContain(profile.analysis.readmeDraft.usageExample);
    }
  });

  it("TC-06-02 metadata fallback (no analysis) yields valid 5-section GFM with clone URL and branch info", () => {
    const noLang = renderPolishedReadmeMarkdown({
      repository: { name: "bare-tool", fullName: "qauser/bare-tool", htmlUrl: "https://github.com/qauser/bare-tool", defaultBranch: "dev", description: null, primaryLanguage: null },
      analysis: null,
    });
    const s1 = evaluateReadmeCompleteness(noLang);
    expect(s1.completedCount).toBe(5);
    expect(s1.hasBalancedCodeFences).toBe(true);
    expect(s1.hasValidGfmTables).toBe(true);
    expect(noLang).toContain("git clone https://github.com/qauser/bare-tool.git");
    expect(noLang).toContain("Default branch: `dev`");
    expect(noLang).toContain("## License");

    const withLang = renderPolishedReadmeMarkdown({
      repository: { ...REPO, description: "Has a description", primaryLanguage: "Go" },
      analysis: null,
    });
    expect(evaluateReadmeCompleteness(withLang).completedCount).toBe(5);
    expect(withLang).toContain("Has a description");
    expect(withLang).toContain("Go");
  });

  it("TC-06-03 escapes Shields.io labels (C++, C#, CI/CD, separators, %, ?, #, unicode) and sanitizes alt text/colors", () => {
    expect(buildShieldsBadgeUrl("C++")).toBe("https://img.shields.io/badge/C%2B%2B-00599C?style=flat-square");
    expect(buildShieldsBadgeUrl("C#")).toBe("https://img.shields.io/badge/C%23-512BD4?style=flat-square");
    expect(buildShieldsBadgeUrl("CI/CD")).toContain("CI%2FCD-4F46E5");
    expect(buildShieldsBadgeUrl("my-tech_stack")).toBe("https://img.shields.io/badge/my--tech__stack-4F46E5?style=flat-square");
    expect(buildShieldsBadgeUrl("100% sure? #1")).toBe("https://img.shields.io/badge/100%25%20sure%3F%20%231-4F46E5?style=flat-square");
    expect(buildShieldsBadgeUrl("Nguyễn Văn")).toBe("https://img.shields.io/badge/Nguy%E1%BB%85n%20V%C4%83n-4F46E5?style=flat-square");
    // Valid explicit color wins (with or without '#'); invalid/short colors fall back to indigo for unknown labels.
    expect(buildShieldsBadgeUrl("CustomThing", "#10B981")).toContain("-10B981?");
    expect(buildShieldsBadgeUrl("CustomThing", "10B981")).toContain("-10B981?");
    expect(buildShieldsBadgeUrl("CustomThing", "not-a-color")).toContain("-4F46E5?");
    expect(buildShieldsBadgeUrl("CustomThing", "FFF")).toContain("-4F46E5?");
    // Alt text: brackets/backslash/newlines cannot break the ![alt](url) syntax.
    expect(formatShieldsBadgeMarkdown("a/b\\c]d[e\nf")).toBe(
      "![a/b c d e f](https://img.shields.io/badge/a%2Fb%5Cc%5Dd%5Be%20f-4F46E5?style=flat-square)"
    );
    // Empty labels degrade to a placeholder badge instead of an empty URL segment.
    expect(buildShieldsBadgeUrl("")).toBe("https://img.shields.io/badge/Project-4F46E5?style=flat-square");
    expect(buildShieldsBadgeUrl("   ")).toContain("/badge/Project-");
  });

  it("TC-06-04 escapes table pipes/newlines safely; backslash-pipe renders intact (BUG-06-01 retest)", () => {
    expect(escapeMarkdownTableCell("React | Next.js\nTailwind")).toBe("React \\| Next.js Tailwind");
    expect(escapeMarkdownTableCell("")).toBe("—");
    expect(escapeMarkdownTableCell("   ")).toBe("—");
    expect(escapeMarkdownTableCell("`a|b`")).toBe("`a\\|b`");

    // BUG-06-01 FIXED (a4e4854): backslashes are escaped before pipes, so a
    // literal `\|` becomes `\\\|` (a,\,| escaped pair-wise) and stays in ONE
    // GFM cell; the evaluator parity logic (odd run = escaped pipe) agrees.
    expect(escapeMarkdownTableCell("a\\|b")).toBe("a\\\\\\|b");
    const md = renderPolishedReadmeMarkdown({
      repository: REPO,
      analysis: makeAnalysis({ techStack: ["TypeScript", "a\\|b"] }),
    });
    expect(evaluateReadmeCompleteness(md).hasValidGfmTables).toBe(true);
    expect(evaluateReadmeCompleteness(md).completedCount).toBe(5);
    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: md }));
    expect(html).toContain(">a\\|b</td>"); // full original cell text, no truncation
    expect(html).not.toContain(">a\\</td>");
  });

  it("TC-06-05 wrapCodeFence picks a fence longer than any inner run and sanitizes the language tag", () => {
    const triple = wrapCodeFence('echo "```hello```"\nnpm test', "bash");
    expect(triple.startsWith("````bash\n")).toBe(true);
    expect(triple.endsWith("\n````")).toBe(true);
    expect(evaluateReadmeCompleteness(triple).hasBalancedCodeFences).toBe(true);

    const quad = wrapCodeFence("````\ninner\n````", "md");
    expect(quad.startsWith("`````md\n")).toBe(true);
    expect(evaluateReadmeCompleteness(quad).hasBalancedCodeFences).toBe(true);

    const tilde = wrapCodeFence("~~~\n## Overview\n~~~", "md");
    expect(tilde.startsWith("```md\n")).toBe(true);
    expect(evaluateReadmeCompleteness(tilde).hasBalancedCodeFences).toBe(true);

    expect(wrapCodeFence("", "bash")).toBe("```bash\n\n```");
    expect(wrapCodeFence("echo hi\r\nthere", "bash")).toContain("echo hi\nthere");
    // Language injection attempt is stripped to safe tag characters.
    expect(wrapCodeFence("echo hi", "bash\nrm -rf")).toBe("```bashrm-rf\necho hi\n```");
  });

  it("TC-06-06 neutralizes newline/traversal/javascript-url injection in generated markdown", () => {
    const md = renderPolishedReadmeMarkdown({
      repository: { ...REPO, htmlUrl: "javascript:alert(1)" },
      analysis: makeAnalysis({
        projectTitle: "Evil\n## Injected Heading",
        oneLineSummary: "Summary\nmore text",
        techStack: ["TypeScript", "x|y\nz"],
        evidenceFiles: ["../etc/passwd", "src\\win\\file.ts", "https://evil.example.com/x.ts", "github:languages"],
        readmeDraft: {
          badges: ["TypeScript"],
          features: ["Feature one\n## Fake Heading"],
          prerequisites: ["Node.js"],
          installationSteps: ["echo ```\n## NotAHeading"],
          usageExample: "echo ````\nrun-it",
        },
      }),
    });

    const lines = md.split("\n");
    expect(lines[0]).toContain("Evil");
    expect(lines[0]).toContain("## Injected Heading"); // flattened onto the title line, not a real heading line
    expect(lines.some((l) => l.trim() === "## Injected Heading")).toBe(false);
    expect(lines.some((l) => l.includes("## Fake Heading") && l.startsWith("- "))).toBe(true);
    expect(md).not.toContain("javascript:");
    // With an analysis the Installation block comes from installationSteps (fenced
    // safely above); the clone-URL fallback applies on the metadata path:
    const metaMd = renderPolishedReadmeMarkdown({
      repository: { ...REPO, htmlUrl: "javascript:alert(1)" },
      analysis: null,
    });
    expect(metaMd).not.toContain("javascript:");
    expect(metaMd).toContain("git clone https://github.com/qauser/qa-probe.git");
    // Traversal segments are dropped from the structure tree; URL/github pseudo-evidence is excluded.
    const structure = md.slice(md.indexOf("## Project Structure"), md.indexOf("## Getting Started"));
    expect(structure).not.toContain("..");
    expect(structure).not.toContain("evil.example.com");
    expect(structure).toContain("etc");
    expect(structure).toContain("passwd");
    const stats = evaluateReadmeCompleteness(md);
    expect(stats.hasBalancedCodeFences).toBe(true);
    expect(stats.hasValidGfmTables).toBe(true);
    expect(stats.completedCount).toBe(5);
  });

  it("TC-06-07 evaluateReadmeCompleteness ignores fenced headings, flags unclosed fences and broken tables", () => {
    // Tilde fences hide headings too.
    const tildeHidden = ["# T", "~~~", "## Overview", "## Usage", "~~~", "## Tech Stack"].join("\n");
    const sTilde = evaluateReadmeCompleteness(tildeHidden);
    expect(sTilde.overview).toBe(false);
    expect(sTilde.usage).toBe(false);
    expect(sTilde.techStack).toBe(true);
    expect(sTilde.hasBalancedCodeFences).toBe(true);

    // A backtick info-string containing a backtick is NOT a fence opener (CommonMark rule in impl).
    const notAFence = ["```bash`x", "## Overview"].join("\n");
    expect(evaluateReadmeCompleteness(notAFence).overview).toBe(true);

    expect(evaluateReadmeCompleteness("# T\n```bash\necho hi\n").hasBalancedCodeFences).toBe(false);
    expect(evaluateReadmeCompleteness("").completedCount).toBe(0);
    expect(evaluateReadmeCompleteness("").totalCount).toBe(5);

    const badCols = ["| Layer | Tech |", "| :--- | :--- |", "| Frontend | Next.js | EXTRA |"].join("\n");
    expect(evaluateReadmeCompleteness(badCols).hasValidGfmTables).toBe(false);

    const badSep = ["| Layer | Tech |", "| :--- | :--- | :--- |", "| Frontend | Next.js |"].join("\n");
    expect(evaluateReadmeCompleteness(badSep).hasValidGfmTables).toBe(false);

    const goodEscaped = ["| Layer | Tech |", "| :--- | :--- |", "| Frontend | a \\| b |"].join("\n");
    expect(evaluateReadmeCompleteness(goodEscaped).hasValidGfmTables).toBe(true);

    expect(evaluateReadmeCompleteness("## TECH STACK\n## getting started\n## USAGE\n").techStack).toBe(true);
  });

  it("TC-06-08 preserves Vietnamese text, caps badges at 8 and structure evidence at 20 paths", () => {
    const md = renderPolishedReadmeMarkdown({
      repository: { ...REPO, name: "ung-dung", description: "Ứng dụng tiếng Việt" },
      analysis: makeAnalysis({
        projectTitle: "Ứng Dụng Tiếng Việt",
        techStack: ["TypeScript", "Nguyễn"],
        readmeDraft: {
          badges: ["Tiếng Việt"],
          features: ["Tính năng đặc biệt"],
          prerequisites: ["Node.js"],
          installationSteps: ["pnpm install"],
          usageExample: "pnpm dev",
        },
      }),
    });
    expect(md).toContain("Ứng Dụng Tiếng Việt");
    expect(md).toContain("Tính năng đặc biệt");
    expect(md.split("\n")[2]).toContain("Ti%E1%BA%BFng%20Vi%E1%BB%87t");

    const many = renderPolishedReadmeMarkdown({
      repository: REPO,
      analysis: makeAnalysis({
        techStack: Array.from({ length: 20 }, (_, i) => `Tech${i}`),
        readmeDraft: {
          badges: Array.from({ length: 20 }, (_, i) => `B${i}`),
          features: ["f"],
          prerequisites: ["p"],
          installationSteps: ["i"],
          usageExample: "u",
        },
        evidenceFiles: Array.from({ length: 30 }, (_, i) => `src/file${i}.ts`),
      }),
    });
    expect((many.match(/img\.shields\.io\/badge\//g) || []).length).toBe(8);
    expect(many).toContain("file0.ts");
    expect(many).not.toContain("file29.ts");
  });
});

// ---------------------------------------------------------------------------
// Service persistence, ordering, races, IDOR (FR-06 + NFR-04)
// ---------------------------------------------------------------------------

describe("QA06 service: listing, persistence, P2002 race, IDOR isolation", () => {
  it("TC-06-09 lists only the caller's repos, analyzed-first then relevance/pushed, with provider/draft flags", async () => {
    repoFindManyMock.mockResolvedValueOnce([
      {
        id: "r_unanalyzed_high", name: "u", fullName: "qauser/u", htmlUrl: "https://github.com/qauser/u",
        defaultBranch: "main", description: null, primaryLanguage: "Go", relevanceScore: 99,
        pushedAt: new Date("2026-12-09T00:00:00.000Z"), analyses: [], readmeDrafts: [],
      },
      {
        id: "r_analyzed_low", name: "a", fullName: "qauser/a", htmlUrl: "https://github.com/qauser/a",
        defaultBranch: "main", description: "d", primaryLanguage: "TypeScript", relevanceScore: 70,
        pushedAt: new Date("2026-12-08T00:00:00.000Z"), analyses: [{ providerUsed: "GEMINI" }], readmeDrafts: [{ id: "d1" }],
      },
      {
        id: "r_analyzed_high", name: "b", fullName: "qauser/b", htmlUrl: "https://github.com/qauser/b",
        defaultBranch: "main", description: "d", primaryLanguage: "Python", relevanceScore: 85,
        pushedAt: new Date("2026-12-07T00:00:00.000Z"), analyses: [{ providerUsed: "RULE_FALLBACK" }], readmeDrafts: [],
      },
    ]);

    const repos = await listUserReadmeRepositories("user_1");
    expect(repos.map((r) => r.id)).toEqual(["r_analyzed_high", "r_analyzed_low", "r_unanalyzed_high"]);
    expect(repos[0]?.providerUsed).toBe("RULE_FALLBACK");
    expect(repos[1]?.hasSavedDraft).toBe(true);
    expect(repos[2]?.hasAnalysis).toBe(false);

    // Prisma query must be user-scoped and only consider COMPLETED analyses.
    const arg = repoFindManyMock.mock.calls[0]?.[0] as {
      where: Record<string, unknown>;
      include: { analyses: { where: Record<string, unknown> }; readmeDrafts: { where: Record<string, unknown> } };
    };
    expect(arg.where).toEqual({ userId: "user_1" });
    expect(arg.include.analyses.where).toEqual({ status: "COMPLETED" });
    expect(arg.include.readmeDrafts.where).toEqual({ userId: "user_1" });
  });

  it("TC-06-10 preserves a non-empty saved draft verbatim on GET (no create/update) with its own completeness", async () => {
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(
      draftRow({ markdownContent: "# My Hand-Edited README\nDo not overwrite me." })
    );

    const result = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(result.draft.markdownContent).toContain("My Hand-Edited README");
    expect(result.completeness.badges).toBe(false); // incomplete hand-written draft is reported honestly
    expect(result.sourceAnalysis?.providerUsed).toBe("GEMINI");
    expect(draftCreateMock).not.toHaveBeenCalled();
    expect(draftUpdateMock).not.toHaveBeenCalled();

    const findFirstArg = repoFindFirstMock.mock.calls[0]?.[0] as { where: Record<string, unknown> };
    expect(findFirstArg.where).toEqual({ id: "repo_1", userId: "user_1" });
  });

  it("TC-06-11 creates drafts when missing: valid analysis, no analysis, invalid stored analysis, whitespace-only existing", async () => {
    const echoCreate = async (args: { data: Record<string, unknown> }) => ({
      id: "draft_created",
      ...args.data,
      updatedAt: NOW,
    });

    // Valid analysis -> GFM from analysis, sourceAnalysisId persisted.
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockImplementationOnce(echoCreate);
    const created = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(created.completeness.completedCount).toBe(5);
    expect(created.draft.sourceAnalysisId).toBe("an_1");
    expect(created.draft.markdownContent).toContain("QA Probe Project");

    // No analysis -> deterministic metadata fallback, no source analysis.
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([]));
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockImplementationOnce(echoCreate);
    const meta = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(meta.sourceAnalysis).toBeNull();
    expect(meta.draft.sourceAnalysisId).toBeNull();
    expect(meta.completeness.completedCount).toBe(5);

    // Latest stored analysis fails the Zod schema -> metadata fallback, never garbage-in.
    repoFindFirstMock.mockResolvedValueOnce(
      ownedRepoRow([{ id: "an_bad", providerUsed: "GEMINI", commitSha: "x", resultJson: { bogus: true }, createdAt: NOW }])
    );
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockImplementationOnce(echoCreate);
    const invalid = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(invalid.sourceAnalysis).toBeNull();
    expect(invalid.completeness.completedCount).toBe(5);

    // Whitespace-only existing draft is treated as empty and regenerated via UPDATE.
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(draftRow({ markdownContent: "   \n  " }));
    draftUpdateMock.mockImplementationOnce(async (args: { data: { markdownContent: string } }) => ({
      ...draftRow(),
      markdownContent: args.data.markdownContent,
    }));
    const regenerated = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(draftUpdateMock).toHaveBeenCalledTimes(1);
    expect(regenerated.completeness.completedCount).toBe(5);
    expect(regenerated.draft.markdownContent.trim().length).toBeGreaterThan(0);
  });

  it("TC-06-12 handles P2002 create race (winner returned), vanished winner rethrows, other errors propagate", async () => {
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(draftRow({ id: "draft_winner", markdownContent: "# Winner" }));
    draftCreateMock.mockRejectedValueOnce(Object.assign(new Error("Unique constraint"), { code: "P2002" }));
    const raced = await getOrCreateReadmeDraft("user_1", "repo_1");
    expect(raced.draft.id).toBe("draft_winner");

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    draftCreateMock.mockRejectedValueOnce(Object.assign(new Error("Unique constraint"), { code: "P2002" }));
    await expect(getOrCreateReadmeDraft("user_1", "repo_1")).rejects.toMatchObject({ code: "P2002" });

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockRejectedValueOnce(new Error("connection lost"));
    await expect(getOrCreateReadmeDraft("user_1", "repo_1")).rejects.toThrow("connection lost");
    expect(draftFindUniqueMock).toHaveBeenCalledTimes(5); // 2 (race winner) + 2 (vanished winner) + 1 (generic error)
  });

  it("TC-06-13 blocks cross-user IDOR at the service layer with a typed 404 for GET-equivalent and update", async () => {
    repoFindFirstMock.mockResolvedValueOnce(null);
    await expect(getOrCreateReadmeDraft("user_attacker", "repo_victim")).rejects.toBeInstanceOf(
      ReadmeRepositoryNotFoundError
    );
    repoFindFirstMock.mockResolvedValueOnce(null);
    const err = await updateReadmeDraft("user_attacker", "repo_victim", { regenerate: true }).then(
      () => null,
      (e: unknown) => e as ReadmeRepositoryNotFoundError
    );
    expect(err).toBeInstanceOf(ReadmeRepositoryNotFoundError);
    expect(err?.statusCode).toBe(404);
    expect(draftUpsertMock).not.toHaveBeenCalled();
    expect(draftCreateMock).not.toHaveBeenCalled();
  });

  it("TC-06-14 update paths: manual edit preserves provenance on update, regenerate rewrites it; direct oversize rejected (BUG-06-02 retest)", async () => {
    interface UpsertArgs {
      create: { markdownContent: string; sourceAnalysisId: string | null };
      update: { markdownContent: string; sourceAnalysisId?: string | null };
    }
    let captured: UpsertArgs | null = null;
    const echoUpsert = async (args: UpsertArgs) => {
      captured = args;
      return {
        id: "draft_1", repositoryId: "repo_1", userId: "user_1",
        sourceAnalysisId: args.update.sourceAnalysisId ?? args.create.sourceAnalysisId,
        markdownContent: args.update.markdownContent ?? args.create.markdownContent,
        updatedAt: NOW,
      };
    };

    // Manual markdownContent: UPDATE must not touch sourceAnalysisId.
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const saved = await updateReadmeDraft("user_1", "repo_1", { markdownContent: "# Edited\n\n## Overview\nCustom" });
    expect(saved.draft.markdownContent).toContain("Custom");
    expect(saved.completeness.overview).toBe(true);
    expect(captured).not.toBeNull();
    expect((captured as unknown as UpsertArgs).update).not.toHaveProperty("sourceAnalysisId");

    // Regenerate: UPDATE rewrites content and provenance from the latest analysis.
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow("an_new", "GROQ")]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const regen = await updateReadmeDraft("user_1", "repo_1", { regenerate: true });
    expect(regen.draft.sourceAnalysisId).toBe("an_new");
    expect(regen.completeness.completedCount).toBe(5);
    expect((captured as unknown as UpsertArgs).update.sourceAnalysisId).toBe("an_new");

    // BUG-06-02 FIXED (a4e4854): a type-valid but oversize markdownContent
    // (> MAX) passed DIRECTLY to the service (bypassing the HTTP Zod layer) is
    // now rejected with ReadmeValidationError (400) BEFORE any DB access.
    repoFindFirstMock.mockClear();
    draftUpsertMock.mockClear();
    const oversize = "x".repeat(MAX_README_MARKDOWN_LENGTH + 5000);
    const directErr = await updateReadmeDraft("user_1", "repo_1", { markdownContent: oversize }).then(
      () => null,
      (e: unknown) => e as ReadmeValidationError
    );
    expect(directErr).toBeInstanceOf(ReadmeValidationError);
    expect(directErr?.statusCode).toBe(400);
    expect(repoFindFirstMock).not.toHaveBeenCalled();
    expect(draftUpsertMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// API route with the REAL service behind mocked Prisma (FR-06 + NFR-04)
// ---------------------------------------------------------------------------

describe("QA06 route: GET/PUT /api/readme/[repoId] end-to-end (real service)", () => {
  it("TC-06-15 GET returns draft+repository+sourceAnalysis+completeness, creates when missing, preserves when present", async () => {
    requireAuthSessionMock.mockResolvedValue(authedResult());

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(null);
    draftCreateMock.mockImplementationOnce(async (args: { data: Record<string, unknown> }) => ({
      id: "draft_new",
      ...args.data,
      updatedAt: NOW,
    }));
    const createdRes = await GET(new NextRequest("http://localhost:3000/api/readme/repo_1"), routeCtx("repo_1"));
    expect(createdRes.status).toBe(200);
    expect(createdRes.headers.get("cache-control")).toBe("no-store");
    const createdBody = await createdRes.json();
    expect(createdBody.draft.id).toBe("draft_new");
    expect(createdBody.repository.id).toBe("repo_1");
    expect(createdBody.sourceAnalysis.providerUsed).toBe("GEMINI");
    expect(createdBody.completeness.completedCount).toBe(5);

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(draftRow({ markdownContent: "# Hand Edited\n\n## Overview\nKeep me" }));
    const preservedRes = await GET(new NextRequest("http://localhost:3000/api/readme/repo_1"), routeCtx("repo_1"));
    expect(preservedRes.status).toBe(200);
    const preservedBody = await preservedRes.json();
    expect(preservedBody.draft.markdownContent).toContain("Keep me");
    expect(draftCreateMock).toHaveBeenCalledTimes(1); // only the first (create) call above
  });

  it("TC-06-16 GET enforces 401 first, repoId validation (blank/number/121>120), generic 404 and safe 500", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);

    requireAuthSessionMock.mockResolvedValueOnce(unauthedResult());
    const unauth = await GET(new NextRequest("http://localhost:3000/api/readme/repo_1"), routeCtx("repo_1"));
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toBe("no-store");
    expect(repoFindFirstMock).not.toHaveBeenCalled();

    requireAuthSessionMock.mockResolvedValue(authedResult());
    expect((await GET(new NextRequest("http://localhost:3000/api/readme/%20"), routeCtx("   "))).status).toBe(400);
    expect((await GET(new NextRequest("http://localhost:3000/api/readme/12345"), routeCtx(12345))).status).toBe(400);
    expect((await GET(new NextRequest("http://localhost:3000/api/readme/x"), routeCtx("r".repeat(121)))).status).toBe(400);

    repoFindFirstMock.mockResolvedValueOnce(null);
    const notFoundRes = await GET(new NextRequest("http://localhost:3000/api/readme/repo_victim"), routeCtx("repo_victim"));
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get("cache-control")).toBe("no-store");
    const notFoundBody = await notFoundRes.json();
    expect(notFoundBody).toEqual({ error: "Repository not found." });
    expect(JSON.stringify(notFoundBody)).not.toContain("repo_victim");

    repoFindFirstMock.mockRejectedValueOnce(new Error("db timeout secret-host"));
    const errRes = await GET(new NextRequest("http://localhost:3000/api/readme/repo_1"), routeCtx("repo_1"));
    expect(errRes.status).toBe(500);
    const errText = JSON.stringify(await errRes.json());
    expect(errText).not.toContain("timeout");
    expect(errText).not.toContain("secret-host");
  });

  it("TC-06-17 PUT persists manual edits and regeneration through the real service (200, no-store, exact-max accepted)", async () => {
    requireAuthSessionMock.mockResolvedValue(authedResult());
    const echoUpsert = async (args: { update: { markdownContent: string }; create: { markdownContent: string } }) => ({
      id: "draft_1", repositoryId: "repo_1", userId: "user_1", sourceAnalysisId: "an_1",
      markdownContent: args.update.markdownContent ?? args.create.markdownContent, updatedAt: NOW,
    });

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const saveRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body: JSON.stringify({ markdownContent: "# Saved\n\n## Overview\nBody" }) }),
      routeCtx("repo_1")
    );
    expect(saveRes.status).toBe(200);
    expect(saveRes.headers.get("cache-control")).toBe("no-store");
    const saveBody = await saveRes.json();
    expect(saveBody.draft.markdownContent).toContain("Saved");
    expect(saveBody.completeness.overview).toBe(true);

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const regenRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body: JSON.stringify({ regenerate: true }) }),
      routeCtx("repo_1")
    );
    expect(regenRes.status).toBe(200);
    const regenBody = await regenRes.json();
    expect(regenBody.completeness.completedCount).toBe(5);

    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const maxRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body: JSON.stringify({ markdownContent: "y".repeat(MAX_README_MARKDOWN_LENGTH) }) }),
      routeCtx("repo_1")
    );
    expect(maxRes.status).toBe(200);
  });

  it("TC-06-18 PUT rejects malformed/strict/oversize payloads with 400+issues and never reaches persistence", async () => {
    requireAuthSessionMock.mockResolvedValue(authedResult());
    const invalidBodies: string[] = [
      "{not-json",
      JSON.stringify({}),
      "[]",
      '"hello"',
      "null",
      "42",
      JSON.stringify({ markdownContent: 123 }),
      JSON.stringify({ markdownContent: null }),
      JSON.stringify({ regenerate: false }),
      JSON.stringify({ regenerate: "true" }),
      JSON.stringify({ markdownContent: "# Hi", regenerate: true }),
      JSON.stringify({ markdownContent: "# Hi", extra: true }),
      JSON.stringify({ markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH + 1) }),
    ];
    for (const body of invalidBodies) {
      const res = await PUT(new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body }), routeCtx("repo_1"));
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(draftUpsertMock).not.toHaveBeenCalled();
    expect(repoFindFirstMock).not.toHaveBeenCalled();

    // Schema failures expose field issues (unlike the malformed-JSON branch).
    const schemaRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body: JSON.stringify({ markdownContent: 5 }) }),
      routeCtx("repo_1")
    );
    const schemaBody = await schemaRes.json();
    expect(Array.isArray(schemaBody.issues)).toBe(true);
    expect(schemaBody.issues.length).toBeGreaterThan(0);

    const malformedRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body: "{bad" }),
      routeCtx("repo_1")
    );
    expect(await malformedRes.json()).toEqual({ error: "Request body must be valid JSON." });

    // Unit-level schema mirror: empty string and exact-max are allowed by design.
    expect(readmeUpdateInputSchema.safeParse({ markdownContent: "" }).success).toBe(true);
    expect(readmeUpdateInputSchema.safeParse({ markdownContent: "x".repeat(MAX_README_MARKDOWN_LENGTH) }).success).toBe(true);
  });

  it("TC-06-19 PUT maps IDOR to generic 404, blank repoId to 400 before body handling, and DB failure to safe 500", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    requireAuthSessionMock.mockResolvedValue(authedResult());

    repoFindFirstMock.mockResolvedValueOnce(null);
    const idor = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_other", { method: "PUT", body: JSON.stringify({ regenerate: true }) }),
      routeCtx("repo_other")
    );
    expect(idor.status).toBe(404);
    expect(JSON.stringify(await idor.json())).not.toContain("repo_other");

    const blank = await PUT(
      new NextRequest("http://localhost:3000/api/readme/%20", { method: "PUT", body: JSON.stringify({ regenerate: true }) }),
      routeCtx("   ")
    );
    expect(blank.status).toBe(400);
    expect(draftUpsertMock).not.toHaveBeenCalled();

    repoFindFirstMock.mockRejectedValueOnce(new Error("unexpected crash detail"));
    const srv = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", { method: "PUT", body: JSON.stringify({ regenerate: true }) }),
      routeCtx("repo_1")
    );
    expect(srv.status).toBe(500);
    expect(JSON.stringify(await srv.json())).not.toContain("crash detail");
  });
});

// ---------------------------------------------------------------------------
// XSS-safe GFM preview (FR-06 + NFR-04)
// ---------------------------------------------------------------------------

describe("QA06 preview: URL sanitizer & XSS-safe GFM rendering", () => {
  it("TC-06-20 sanitizeMarkdownUrl allows http/https/mailto/#/(single-slash) and blocks script/data/protocol-relative schemes", () => {
    expect(sanitizeMarkdownUrl("https://github.com/qauser")).toBe("https://github.com/qauser");
    expect(sanitizeMarkdownUrl("http://example.com/a?b=1")).toBe("http://example.com/a?b=1");
    expect(sanitizeMarkdownUrl("mailto:dev@example.com")).toBe("mailto:dev@example.com");
    expect(sanitizeMarkdownUrl("#installation")).toBe("#installation");
    expect(sanitizeMarkdownUrl("/docs/guide")).toBe("/docs/guide");

    const blocked = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "java\u0000script:alert(1)",
      "java\u200bscript:alert(1)",
      "&Tab;javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "blob:https://example.com/123",
      "tel:+123456",
      "ftp://example.com/file",
      "//evil.example.com/phish",
      "///evil.example.com/phish",
      "docs/guide.md",
      "../secret",
      "",
      "   ",
    ];
    for (const url of blocked) {
      expect(sanitizeMarkdownUrl(url)).toBe("");
    }
    // Quote-breakout in an https URL is percent-encoded by URL serialization.
    expect(sanitizeMarkdownUrl('https://example.com/"onclick="alert(1)')).not.toContain('"');
  });

  it("TC-06-21 ReadmePreview renders GFM tables/fences/lists safely: XSS links/images/raw HTML neutralized, badges kept", () => {
    const md = [
      "# Title",
      "",
      "![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square)",
      "",
      "![Bad](data:image/svg+xml;base64,PHN2Zz4=)",
      "",
      "## Tech Stack",
      "",
      "| Layer | Technology |",
      "| :--- | :--- |",
      "| Frontend | Next.js |",
      "",
      "- Item with `inline code`",
      "",
      "> A quote",
      "",
      "```bash",
      "pnpm install",
      "```",
      "",
      "[Safe](https://github.com/qauser) [XSS](javascript:alert(1)) [Anchor](#tech-stack)",
      "",
      "<script>alert('raw')</script>",
      "",
      "<img src=x onerror=alert(1)>",
    ].join("\n");

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: md }));
    expect(html).toContain("<table");
    expect(html).toContain("Next.js");
    expect(html).toContain("img.shields.io/badge/TypeScript-3178C6");
    expect(html).toContain('href="https://github.com/qauser"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="#tech-stack"');
    expect(html).toContain("Copy code block");
    expect(html).not.toContain("javascript:alert");
    expect(html).not.toContain("data:image/svg");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("onerror=alert(1)>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    // The blocked javascript: link degrades to inert text, not an anchor.
    expect(html).not.toContain(">XSS</a>");
  });

  it("TC-06-22 ReadmePreview empty markdown shows guidance instead of an empty article", () => {
    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: "   \n  " }));
    expect(html).toContain("Start typing Markdown");
    expect(html).not.toContain("<article");
  });
});

// ---------------------------------------------------------------------------
// Studio client & dashboard pages (Stitch 04 contract, FR-06)
// ---------------------------------------------------------------------------

function clientHtml(provider: "GEMINI" | "GROQ" | "RULE_FALLBACK" | null, markdown: string) {
  return renderToStaticMarkup(
    React.createElement(ReadmeStudioClient, {
      repositories: [
        {
          id: "repo_1", name: "qa-probe", fullName: "qauser/qa-probe", htmlUrl: REPO.htmlUrl,
          defaultBranch: "main", description: "d", primaryLanguage: "TypeScript",
          hasAnalysis: provider !== null, providerUsed: provider, hasSavedDraft: true,
        },
      ],
      currentRepository: { id: "repo_1", name: "qa-probe", fullName: "qauser/qa-probe", htmlUrl: REPO.htmlUrl, defaultBranch: "main", description: "d", primaryLanguage: "TypeScript" },
      initialDraft: {
        id: "draft_1", repositoryId: "repo_1", userId: "user_1",
        sourceAnalysisId: provider ? "an_1" : null, markdownContent: markdown, updatedAt: "2026-12-09T10:00:00.000Z",
      },
      sourceAnalysis: provider
        ? { id: "an_1", providerUsed: provider, commitSha: "abc1234", evidenceFiles: ["github:languages", "package.json"], confidenceScore: 0.91, createdAt: "2026-12-09T10:00:00.000Z" }
        : null,
    })
  );
}

const FULL_MD = [
  "# QA Probe",
  "",
  "![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square)",
  "",
  "## Overview",
  "",
  "Text.",
  "",
  "## Tech Stack",
  "",
  "| Layer | Technology |",
  "| :--- | :--- |",
  "| Language | TypeScript |",
  "",
  "## Getting Started",
  "",
  "```bash",
  "pnpm install",
  "```",
  "",
  "## Usage",
  "",
  "pnpm dev",
].join("\n");

describe("QA06 studio UI: split-pane client contract & dashboard pages", () => {
  it("TC-06-23 renders the 50/50 split-pane Studio with toolbar, pills, counters and no duplicate sidebar/CDN", () => {
    const html = clientHtml("GEMINI", "# Title\n\nHello world\nsecond line");
    expect(html).toContain("lg:grid-cols-2");
    expect(html).toContain("grid-cols-1");
    expect(html).toContain("README.md (Raw Markdown)");
    expect(html).toContain("GitHub Preview (GFM)");
    expect(html).toContain("Live rendered");
    expect(html).toContain("Generated via Gemini · Verified against package.json");
    expect(html).toContain("Regenerate");
    expect(html).toContain("Copy Markdown");
    expect(html).toContain("Save Draft");
    expect(html).toContain("Download README.md");
    expect(html).toContain("Saved");
    expect(html).toContain("4 lines · 6 words");
    expect(html).toMatch(/<textarea[^>]*maxLength="100000"/i);
    expect(html).toMatch(/spellcheck="false"/i);
    expect(html).toContain('aria-label="Select repository"');
    expect(html).toContain("qauser/qa-probe");
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("material-symbols-outlined");
    expect(html).not.toContain("cdn.tailwindcss.com");
    expect(html).not.toContain("@minhnguyen");
  });

  it("TC-06-24 source badges for Groq/Rule/Metadata and live pill counts for full/empty/incomplete markdown", () => {
    expect(clientHtml("GROQ", FULL_MD)).toContain("Generated via Groq · Verified against package.json");
    expect(clientHtml("GROQ", FULL_MD)).toContain("5/5 sections");
    expect(clientHtml("RULE_FALLBACK", FULL_MD)).toContain("Rule Fallback · Verified against package.json");
    expect(clientHtml(null, FULL_MD)).toContain("Metadata Draft");

    const empty = clientHtml("GEMINI", "");
    expect(empty).toContain("0/5 sections");
    expect(empty).toContain("0 lines · 0 words");
    expect(empty).toContain("Badges");
    expect(empty).toContain("Tech Stack");
    expect(empty).toContain("Installation");

    const incomplete = clientHtml("GEMINI", "# Only a title\n\nSome text.");
    expect(incomplete).toContain("0/5 sections");
  });

  it("TC-06-25 index page: unauthenticated redirects to /, no repos shows empty state, repos redirect to analyzed-first (encoded)", async () => {
    authMock.mockResolvedValueOnce(null);
    await expect(IndexPage()).rejects.toThrow("NEXT_REDIRECT:/");

    authMock.mockResolvedValueOnce({ user: { id: "user_1", username: "qauser" } });
    repoFindManyMock.mockResolvedValueOnce([]);
    const emptyHtml = renderToStaticMarkup((await IndexPage()) as React.ReactElement);
    expect(emptyHtml).toContain("README Studio");
    expect(emptyHtml).toContain('href="/dashboard"');
    expect(emptyHtml).not.toContain("<aside");

    authMock.mockResolvedValueOnce({ user: { id: "user_1", username: "qauser" } });
    repoFindManyMock.mockResolvedValueOnce([
      {
        id: "repo b/1", name: "b", fullName: "qauser/b", htmlUrl: "https://github.com/qauser/b",
        defaultBranch: "main", description: null, primaryLanguage: "Go", relevanceScore: 99,
        pushedAt: NOW, analyses: [], readmeDrafts: [],
      },
      {
        id: "repo_a", name: "a", fullName: "qauser/a", htmlUrl: "https://github.com/qauser/a",
        defaultBranch: "main", description: null, primaryLanguage: "TypeScript", relevanceScore: 10,
        pushedAt: NOW, analyses: [{ providerUsed: "GROQ" }], readmeDrafts: [],
      },
    ]);
    await expect(IndexPage()).rejects.toThrow("NEXT_REDIRECT:/dashboard/readme/repo_a");
  });

  it("TC-06-26 repo page: unauthenticated redirects, blank/unowned ids 404, happy path renders Studio, other errors propagate", async () => {
    authMock.mockResolvedValueOnce(null);
    await expect(RepoPage({ params: Promise.resolve({ repoId: "repo_1" }) })).rejects.toThrow("NEXT_REDIRECT:/");

    authMock.mockResolvedValueOnce({ user: { id: "user_1", username: "qauser" } });
    await expect(RepoPage({ params: Promise.resolve({ repoId: "   " }) })).rejects.toThrow("NEXT_NOT_FOUND");

    authMock.mockResolvedValueOnce({ user: { id: "user_1", username: "qauser" } });
    repoFindFirstMock.mockResolvedValueOnce(null);
    await expect(RepoPage({ params: Promise.resolve({ repoId: "repo_victim" }) })).rejects.toThrow("NEXT_NOT_FOUND");

    authMock.mockResolvedValueOnce({ user: { id: "user_1", username: "qauser" } });
    repoFindFirstMock.mockRejectedValueOnce(new Error("db exploded"));
    await expect(RepoPage({ params: Promise.resolve({ repoId: "repo_1" }) })).rejects.toThrow("db exploded");

    authMock.mockResolvedValueOnce({ user: { id: "user_1", username: "qauser" } });
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftFindUniqueMock.mockResolvedValueOnce(draftRow({ markdownContent: "# Existing Draft\n\n## Overview\nBody" }));
    repoFindManyMock.mockResolvedValueOnce([
      {
        id: "repo_1", name: "qa-probe", fullName: "qauser/qa-probe", htmlUrl: REPO.htmlUrl,
        defaultBranch: "main", description: "d", primaryLanguage: "TypeScript", relevanceScore: 50,
        pushedAt: NOW, analyses: [{ providerUsed: "GEMINI" }], readmeDrafts: [{ id: "draft_1" }],
      },
    ]);
    const happyHtml = renderToStaticMarkup(
      (await RepoPage({ params: Promise.resolve({ repoId: "repo_1" }) })) as React.ReactElement
    );
    expect(happyHtml).toContain("Existing Draft");
    expect(happyHtml).toContain("lg:grid-cols-2");
    expect(happyHtml).not.toContain("<aside");
  });
});

// ---------------------------------------------------------------------------
// Retest Update #1 deep probes for BUG-06-01 / BUG-06-02 (independent of the
// coding agent's regression tests in tests/readme.service.test.ts)
// ---------------------------------------------------------------------------

describe("QA06 retest #1: backslash parity, service validation, hostile template", () => {
  it("TC-06-33 escape/evaluator backslash parity: odd runs escaped, even runs delimit; every input renders intact in one cell", () => {
    // Exact escaped forms (backslashes doubled first, then pipes escaped).
    const exact: Array<[string, string]> = [
      ["a\\|b", "a\\\\\\|b"],
      ["a\\\\|b", "a\\\\\\\\\\|b"],
      ["a\\b", "a\\\\b"],
      ["a\\\\b", "a\\\\\\\\b"],
      ["a|b", "a\\|b"],
      ["\\", "\\\\"],
      ["trail\\", "trail\\\\"],
      ["x\\|y|z", "x\\\\\\|y\\|z"],
      ["`|b`", "`\\|b`"],
    ];
    for (const [input, expected] of exact) {
      expect(escapeMarkdownTableCell(input)).toBe(expected);
    }

    // Evaluator parity on raw markdown rows: 1 backslash = escaped pipe (valid),
    // 2 = literal backslash + real delimiter (invalid), 3 = valid, 4 = invalid.
    const row = (cellMd: string) =>
      ["| Layer | Tech |", "| :--- | :--- |", `| Core | ${cellMd} |`].join("\n");
    expect(evaluateReadmeCompleteness(row("a\\|b")).hasValidGfmTables).toBe(true);
    expect(evaluateReadmeCompleteness(row("a\\\\|b")).hasValidGfmTables).toBe(false);
    expect(evaluateReadmeCompleteness(row("a\\\\\\|b")).hasValidGfmTables).toBe(true);
    expect(evaluateReadmeCompleteness(row("a\\\\\\\\|b")).hasValidGfmTables).toBe(false);
    expect(evaluateReadmeCompleteness(row("plain")).hasValidGfmTables).toBe(true);
    // The escaped form of every hostile input must evaluate valid.
    for (const [input] of exact) {
      expect(evaluateReadmeCompleteness(row(escapeMarkdownTableCell(input))).hasValidGfmTables).toBe(true);
    }
    // A trailing even backslash run before the closing pipe still closes the row.
    expect(
      evaluateReadmeCompleteness(["| L | T |", "| :--- | :--- |", "| Core | a\\\\|"].join("\n"))
        .hasValidGfmTables
    ).toBe(true);

    // Rendered GFM: the ORIGINAL input text survives intact inside a single <td>.
    for (const input of ["a\\|b", "a\\\\|b", "a\\b", "a\\\\b", "a|b", "x\\|y|z", "trail\\"]) {
      const html = renderToStaticMarkup(
        React.createElement(ReadmePreview, { markdown: row(escapeMarkdownTableCell(input)) })
      );
      expect(html).toContain(`>${input}</td>`);
      expect(html).not.toContain(">a\\</td>");
    }
    // Backtick code-span cell with backslash-pipe also survives as one cell
    // (inside a code span the doubled backslash displays literally, but the
    // pipe never becomes a cell delimiter / truncation).
    const codeHtml = renderToStaticMarkup(
      React.createElement(ReadmePreview, { markdown: row(escapeMarkdownTableCell("`a\\|b`")) })
    );
    expect(codeHtml).toContain("a\\\\|b");
    expect(codeHtml).not.toContain(">a\\</td>");
  });

  it("TC-06-34 service defense-in-depth: every invalid direct payload throws ReadmeValidationError(400) before DB; exact-max and empty still accepted", async () => {
    const invalidPayloads: unknown[] = [
      { markdownContent: "x".repeat(MAX_README_MARKDOWN_LENGTH + 1) },
      { markdownContent: 123 },
      { markdownContent: null },
      { regenerate: false },
      { regenerate: "true" },
      {},
      { markdownContent: "# ok", regenerate: true },
      { markdownContent: "# ok", extra: true },
      null,
      undefined,
      "markdown-as-string",
      [],
    ];
    repoFindFirstMock.mockClear();
    draftUpsertMock.mockClear();
    for (const payload of invalidPayloads) {
      const err = await updateReadmeDraft("user_1", "repo_1", payload as never).then(
        () => null,
        (e: unknown) => e as ReadmeValidationError
      );
      expect(err).toBeInstanceOf(ReadmeValidationError);
      expect(err?.statusCode).toBe(400);
      expect(typeof err?.message).toBe("string");
      expect(err!.message.length).toBeGreaterThan(0);
      // Error messages must not echo user markdown content back.
      expect(err!.message).not.toContain("# ok");
    }
    expect(repoFindFirstMock).not.toHaveBeenCalled();
    expect(draftUpsertMock).not.toHaveBeenCalled();

    // Validation precedes ownership lookup: oversize for a non-owned repo is
    // still 400 (never 404, never a DB call) — matching the HTTP route order.
    const crossErr = await updateReadmeDraft("user_attacker", "repo_victim", {
      markdownContent: "z".repeat(MAX_README_MARKDOWN_LENGTH + 1),
    }).then(() => null, (e: unknown) => e as ReadmeValidationError);
    expect(crossErr).toBeInstanceOf(ReadmeValidationError);
    expect(repoFindFirstMock).not.toHaveBeenCalled();

    // Exactly MAX chars is accepted through the direct service (boundary).
    const echoUpsert = async (args: { update: { markdownContent: string }; create: { markdownContent: string } }) => ({
      id: "draft_1", repositoryId: "repo_1", userId: "user_1", sourceAnalysisId: "an_1",
      markdownContent: args.update.markdownContent ?? args.create.markdownContent, updatedAt: NOW,
    });
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const atMax = await updateReadmeDraft("user_1", "repo_1", {
      markdownContent: "y".repeat(MAX_README_MARKDOWN_LENGTH),
    });
    expect(atMax.draft.markdownContent.length).toBe(MAX_README_MARKDOWN_LENGTH);

    // Empty string remains schema-valid by design (route mirror in TC-06-18).
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const empty = await updateReadmeDraft("user_1", "repo_1", { markdownContent: "" });
    expect(empty.draft.markdownContent).toBe("");
  });

  it("TC-06-35 full template with hostile backslash/pipe tech stack stays 5/5 valid and previews intact; hostile markdown round-trips the service verbatim", async () => {
    const md = renderPolishedReadmeMarkdown({
      repository: REPO,
      analysis: makeAnalysis({
        techStack: ["TypeScript", "a\\|b", "a\\\\|b", "C:\\path|pipe", "x|y\nz", "`code|span`"],
      }),
    });
    const stats = evaluateReadmeCompleteness(md);
    expect(stats.completedCount).toBe(5);
    expect(stats.hasValidGfmTables).toBe(true);
    expect(stats.hasBalancedCodeFences).toBe(true);

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: md }));
    // Categorized tech items are grouped into one "Libraries & Core" cell,
    // joined by ", " — every hostile value appears intact inside that cell.
    expect(html).toContain("a\\|b, a\\\\|b, C:\\path|pipe, x|y z"); // newline collapsed to a space
    expect(html).toContain("code|span");
    expect(html).not.toContain(">a\\</td>");

    // The generated doc (< MAX) is accepted by the direct service verbatim.
    const echoUpsert = async (args: { update: { markdownContent: string }; create: { markdownContent: string } }) => ({
      id: "draft_1", repositoryId: "repo_1", userId: "user_1", sourceAnalysisId: "an_1",
      markdownContent: args.update.markdownContent ?? args.create.markdownContent, updatedAt: NOW,
    });
    repoFindFirstMock.mockResolvedValueOnce(ownedRepoRow([validAnalysisRow()]));
    draftUpsertMock.mockImplementationOnce(echoUpsert);
    const saved = await updateReadmeDraft("user_1", "repo_1", { markdownContent: md });
    expect(saved.draft.markdownContent).toBe(md);
    expect(saved.completeness.hasValidGfmTables).toBe(true);
    expect(saved.completeness.completedCount).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// Static guardrails & performance smoke (NFR-04, NFR-06, NFR-01)
// ---------------------------------------------------------------------------

describe("QA06 static contract & performance smoke", () => {
  it("TC-06-27 source guardrails: no rehype-raw/dangerouslySetInnerHTML/CDN/material icons, approved deps, schema unique, no GitHub PR push", () => {
    const sources = [
      "src/services/readme.service.ts",
      "src/services/readme-template.ts",
      "src/app/api/readme/[repoId]/route.ts",
      "src/components/readme/ReadmePreview.tsx",
      "src/components/readme/ReadmeStudioClient.tsx",
      "src/app/dashboard/readme/page.tsx",
      "src/app/dashboard/readme/[repoId]/page.tsx",
    ].map(readSrc).join("\n");

    expect(sources).not.toContain("rehype-raw");
    expect(sources).not.toContain("dangerouslySetInnerHTML");
    expect(sources).not.toContain("cdn.tailwindcss.com");
    expect(sources).not.toContain("material-symbols-outlined");
    expect(sources).not.toContain("pulls.create");
    expect(sources).not.toContain("createPullRequest");

    const pkg = JSON.parse(readSrc("package.json")) as { dependencies: Record<string, string> };
    expect(pkg.dependencies["react-markdown"]).toBe("^10.1.0");
    expect(pkg.dependencies["remark-gfm"]).toBe("^4.0.1");
    expect(pkg.dependencies["rehype-raw"]).toBeUndefined();

    const schema = readSrc("prisma/schema.prisma");
    const draftModel = schema.slice(schema.indexOf("model ReadmeDraft"));
    expect(draftModel).toContain('@@unique([userId, repositoryId])');
    expect(draftModel).toContain("sourceAnalysisId String?");
    expect(draftModel).toContain("markdownContent  String   @db.Text");
  });

  it("TC-06-28 performance smoke: rendering and completeness evaluation stay fast on ~100k markdown (generous bound)", () => {
    const bigMd = ["# T", "", "## Overview", "", "lorem ipsum dolor sit amet ".repeat(3000), "", "## Usage", "", "```bash", "pnpm dev", "```"].join("\n");
    expect(bigMd.length).toBeGreaterThan(50_000);

    const start = Date.now();
    const stats = evaluateReadmeCompleteness(bigMd);
    const rendered = renderPolishedReadmeMarkdown({ repository: REPO, analysis: makeAnalysis() });
    const elapsed = Date.now() - start;

    expect(stats.hasBalancedCodeFences).toBe(true);
    expect(rendered.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(2000);
  });
});
