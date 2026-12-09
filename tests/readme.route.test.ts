import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const requireAuthSessionMock = vi.fn();
const getOrCreateReadmeDraftMock = vi.fn();
const updateReadmeDraftMock = vi.fn();

vi.mock("@/lib/auth-guard", () => ({
  requireAuthSession: (...args: unknown[]) => requireAuthSessionMock(...args),
}));

vi.mock("@/services/readme.service", async () => {
  const actual = await vi.importActual<typeof import("@/services/readme.service")>(
    "@/services/readme.service"
  );
  return {
    ...actual,
    getOrCreateReadmeDraft: (...args: unknown[]) => getOrCreateReadmeDraftMock(...args),
    updateReadmeDraft: (...args: unknown[]) => updateReadmeDraftMock(...args),
  };
});

import { GET, PUT } from "@/app/api/readme/[repoId]/route";
import { ReadmePreview, sanitizeMarkdownUrl } from "@/components/readme/ReadmePreview";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import { logger } from "@/lib/logger";
import {
  MAX_README_MARKDOWN_LENGTH,
  ReadmeRepositoryNotFoundError,
  ReadmeValidationError,
  evaluateReadmeCompleteness,
} from "@/services/readme.service";

function unauthenticatedResult() {
  return {
    session: null,
    response: NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    ),
  };
}

function authenticatedResult() {
  return {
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
  };
}

function routeCtx(repoId: string) {
  return { params: Promise.resolve({ repoId }) };
}

const SAMPLE_MD = [
  "# GitFolio AI",
  "",
  "![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square)",
  "",
  "## Overview",
  "",
  "Automated README studio.",
  "",
  "## Tech Stack",
  "",
  "| Layer | Technology |",
  "| :--- | :--- |",
  "| Frontend | Next.js, Tailwind CSS |",
  "",
  "## Getting Started",
  "",
  "```bash",
  "pnpm install",
  "```",
  "",
  "## Usage",
  "",
  "```bash",
  "pnpm dev",
  "```",
].join("\n");

describe("API route: GET & PUT /api/readme/[repoId]", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("enforces 401 Unauthorized + Cache-Control: no-store before parsing params or body", async () => {
    requireAuthSessionMock.mockResolvedValue(unauthenticatedResult());

    const getRes = await GET(
      new NextRequest("http://localhost:3000/api/readme/repo_1"),
      routeCtx("repo_1")
    );
    const putRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", {
        method: "PUT",
        body: "{malformed",
      }),
      routeCtx("repo_1")
    );

    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("cache-control")).toBe("no-store");
    expect(putRes.status).toBe(401);
    expect(putRes.headers.get("cache-control")).toBe("no-store");
    expect(getOrCreateReadmeDraftMock).not.toHaveBeenCalled();
    expect(updateReadmeDraftMock).not.toHaveBeenCalled();
  });

  it("validates repoId (400) and maps GET 200, IDOR 404 (no ID echo), and 500 safely", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());

    const blankRes = await GET(
      new NextRequest("http://localhost:3000/api/readme/%20"),
      routeCtx("   ")
    );
    expect(blankRes.status).toBe(400);
    expect(blankRes.headers.get("cache-control")).toBe("no-store");

    getOrCreateReadmeDraftMock.mockResolvedValueOnce({
      draft: {
        id: "draft_1",
        repositoryId: "repo_1",
        userId: "user_1",
        sourceAnalysisId: "an_1",
        markdownContent: SAMPLE_MD,
        updatedAt: "2026-12-09T10:00:00.000Z",
      },
      repository: {
        id: "repo_1",
        name: "gitfolio-ai",
        fullName: "nth236/gitfolio-ai",
        htmlUrl: "https://github.com/nth236/gitfolio-ai",
        defaultBranch: "main",
        description: "AI tool",
        primaryLanguage: "TypeScript",
      },
      sourceAnalysis: null,
      completeness: evaluateReadmeCompleteness(SAMPLE_MD),
    });

    const okRes = await GET(
      new NextRequest("http://localhost:3000/api/readme/repo_1"),
      routeCtx("repo_1")
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    const okBody = await okRes.json();
    expect(okBody.draft.id).toBe("draft_1");
    expect(okBody.completeness.completedCount).toBe(5);
    expect(getOrCreateReadmeDraftMock).toHaveBeenCalledWith("user_1", "repo_1");

    // Cross-user IDOR -> generic 404 without echoing victim repoId
    getOrCreateReadmeDraftMock.mockRejectedValueOnce(
      new ReadmeRepositoryNotFoundError("repo_victim_secret")
    );
    const nfRes = await GET(
      new NextRequest("http://localhost:3000/api/readme/repo_victim_secret"),
      routeCtx("repo_victim_secret")
    );
    expect(nfRes.status).toBe(404);
    const nfBody = await nfRes.json();
    expect(nfBody).toEqual({ error: "Repository not found." });
    expect(JSON.stringify(nfBody)).not.toContain("repo_victim_secret");

    getOrCreateReadmeDraftMock.mockRejectedValueOnce(new Error("db timeout"));
    const errRes = await GET(
      new NextRequest("http://localhost:3000/api/readme/repo_1"),
      routeCtx("repo_1")
    );
    expect(errRes.status).toBe(500);
    expect(JSON.stringify(await errRes.json())).not.toContain("timeout");
  });

  it("PUT validates strict JSON payloads (400), persists edits/regenerate (200), and blocks cross-user IDOR (404)", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    requireAuthSessionMock.mockResolvedValue(authenticatedResult());

    const invalidPayloads = [
      "{not-json",
      JSON.stringify({}),
      JSON.stringify({ regenerate: false }),
      JSON.stringify({ markdownContent: "# Hi", extra: true }),
      JSON.stringify({ markdownContent: "# Hi", regenerate: true }),
      JSON.stringify({ markdownContent: "a".repeat(MAX_README_MARKDOWN_LENGTH + 1) }),
    ];

    for (const payload of invalidPayloads) {
      const res = await PUT(
        new NextRequest("http://localhost:3000/api/readme/repo_1", {
          method: "PUT",
          body: payload,
        }),
        routeCtx("repo_1")
      );
      expect(res.status).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(updateReadmeDraftMock).not.toHaveBeenCalled();

    // Blank repoId -> 400
    const badRepoId = await PUT(
      new NextRequest("http://localhost:3000/api/readme/%20", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      }),
      routeCtx("   ")
    );
    expect(badRepoId.status).toBe(400);

    // Valid PUT markdownContent -> 200
    updateReadmeDraftMock.mockResolvedValueOnce({
      draft: {
        id: "draft_1",
        repositoryId: "repo_1",
        userId: "user_1",
        sourceAnalysisId: "an_1",
        markdownContent: SAMPLE_MD,
        updatedAt: "2026-12-09T10:00:00.000Z",
      },
      completeness: evaluateReadmeCompleteness(SAMPLE_MD),
    });

    const saveRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", {
        method: "PUT",
        body: JSON.stringify({ markdownContent: SAMPLE_MD }),
      }),
      routeCtx("repo_1")
    );
    expect(saveRes.status).toBe(200);
    expect(saveRes.headers.get("cache-control")).toBe("no-store");
    expect(updateReadmeDraftMock).toHaveBeenCalledWith("user_1", "repo_1", {
      markdownContent: SAMPLE_MD,
    });

    // Cross-user IDOR -> 404
    updateReadmeDraftMock.mockRejectedValueOnce(new ReadmeRepositoryNotFoundError("repo_other"));
    const idorRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_other", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      }),
      routeCtx("repo_other")
    );
    expect(idorRes.status).toBe(404);

    // ValidationError -> 400 & unexpected -> 500
    updateReadmeDraftMock.mockRejectedValueOnce(new ReadmeValidationError("Invalid draft"));
    const valRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      }),
      routeCtx("repo_1")
    );
    expect(valRes.status).toBe(400);

    updateReadmeDraftMock.mockRejectedValueOnce(new Error("unexpected crash"));
    const srvRes = await PUT(
      new NextRequest("http://localhost:3000/api/readme/repo_1", {
        method: "PUT",
        body: JSON.stringify({ regenerate: true }),
      }),
      routeCtx("repo_1")
    );
    expect(srvRes.status).toBe(500);
  });
});

describe("ReadmePreview & ReadmeStudioClient: XSS safety & SSR Stitch contract", () => {
  it("sanitizes dangerous URLs and blocks javascript:/data: XSS links in GFM preview", () => {
    expect(sanitizeMarkdownUrl("https://github.com/NTH236")).toBe("https://github.com/NTH236");
    expect(sanitizeMarkdownUrl("mailto:dev@example.com")).toBe("mailto:dev@example.com");
    expect(sanitizeMarkdownUrl("#installation")).toBe("#installation");
    expect(sanitizeMarkdownUrl("/docs/guide")).toBe("/docs/guide");
    expect(sanitizeMarkdownUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeMarkdownUrl("java\tscript:alert(1)")).toBe("");
    expect(sanitizeMarkdownUrl("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(sanitizeMarkdownUrl("//evil.example.com/phish")).toBe("");

    const xssMarkdown = [
      SAMPLE_MD,
      "",
      "[Safe Link](https://github.com/NTH236)",
      "[XSS Link](javascript:alert(1))",
      "![Bad Img](data:image/svg+xml;base64,PHN2Zz4=)",
      "<script>alert('raw')</script>",
    ].join("\n");

    const html = renderToStaticMarkup(React.createElement(ReadmePreview, { markdown: xssMarkdown }));
    expect(html).toContain("<table");
    expect(html).toContain("Next.js, Tailwind CSS");
    expect(html).toContain('href="https://github.com/NTH236"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("javascript:alert");
    expect(html).not.toContain("data:image/svg");
    expect(html).not.toContain("<script>");

    // BUG-06-01: backslash+pipe escaped cell renders intact inside a single <td> without truncation
    const backslashPipeMd = [
      "| Layer | Technology |",
      "| :--- | :--- |",
      "| Core | a\\\\\\|b |",
    ].join("\n");
    const tableHtml = renderToStaticMarkup(
      React.createElement(ReadmePreview, { markdown: backslashPipeMd })
    );
    expect(tableHtml).toContain(">a\\|b</td>");
    expect(tableHtml).not.toContain(">a\\</td>");
  });

  it("renders ReadmeStudioClient cleanly with 50/50 split, completeness pills, maxLength guard, and zero duplicate sidebar", () => {
    const html = renderToStaticMarkup(
      React.createElement(ReadmeStudioClient, {
        repositories: [
          {
            id: "repo_1",
            name: "gitfolio-ai",
            fullName: "nth236/gitfolio-ai",
            htmlUrl: "https://github.com/nth236/gitfolio-ai",
            defaultBranch: "main",
            description: "AI portfolio engine",
            primaryLanguage: "TypeScript",
            hasAnalysis: true,
            providerUsed: "GEMINI",
            hasSavedDraft: true,
          },
        ],
        currentRepository: {
          id: "repo_1",
          name: "gitfolio-ai",
          fullName: "nth236/gitfolio-ai",
          htmlUrl: "https://github.com/nth236/gitfolio-ai",
          defaultBranch: "main",
          description: "AI portfolio engine",
          primaryLanguage: "TypeScript",
        },
        initialDraft: {
          id: "draft_1",
          repositoryId: "repo_1",
          userId: "user_1",
          sourceAnalysisId: "an_1",
          markdownContent: SAMPLE_MD,
          updatedAt: "2026-12-09T10:00:00.000Z",
        },
        sourceAnalysis: {
          id: "an_1",
          providerUsed: "GEMINI",
          commitSha: "abc1234",
          evidenceFiles: ["package.json"],
          confidenceScore: 0.94,
          createdAt: "2026-12-09T10:00:00.000Z",
        },
      })
    );

    expect(html).toContain("lg:grid-cols-2");
    expect(html).toContain("README.md (Raw Markdown)");
    expect(html).toContain("GitHub Preview (GFM)");
    expect(html).toContain("Generated via Gemini · Verified against package.json");
    expect(html).toContain("Regenerate");
    expect(html).toContain("Copy Markdown");
    expect(html).toContain("Save Draft");
    expect(html).toContain("Download README.md");
    expect(html).toContain("5/5 sections");
    expect(html).toMatch(/<textarea[^>]*maxLength="100000"/i);
    expect(html).not.toContain("<aside");
    expect(html).not.toContain("material-symbols-outlined");
    expect(html).not.toContain("@minhnguyen");
    expect(html).not.toContain("cdn.tailwindcss.com");
  });
});

