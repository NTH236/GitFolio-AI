/**
 * Independent QA suite for TASK-03 (FR-03 Core Repo Analyzer AI Agent,
 * 4 bounded GitHub tools, Zod grounding; FR-08 structured telemetry).
 *
 * Derived strictly from doc/en/SRS.md (FR-03, FR-08, NFR-01/02/04/06),
 * doc/en/DIAGRAM.md (Diagrams 2-5: AnalysisResultSchema,
 * ReadmeStructuredData, bounded tool loop, cache/fallback states),
 * agent/AGENTS.md Sections 3/6 (ai@7.1.1 + zod@4.6.7 watchlist) and
 * agent/TASK_BACKLOG.md TASK-03 pass criteria — not from the Coding
 * Agent's own tests. Octokit and the AI SDK generate function are
 * injected fakes; no `.env`, network, PostgreSQL, or live LLM key is
 * required. Live Gemini smoke analysis on real repositories remain
 * MANUAL CHECK REQUIRED (see QA report).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { APICallError, NoObjectGeneratedError, Output, type LanguageModel } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AgentProviderError,
  AgentSchemaValidationError,
  DEFAULT_AGENT_TIMEOUT_MS,
  DEFAULT_GEMINI_MODEL_ID,
  DEFAULT_MAX_STEPS,
  REPO_ANALYZER_SYSTEM_PROMPT,
  analyzeRepositoryWithAgent,
  sanitizeSensitiveText,
  type AgentGenerateFn,
  type AgentGenerateResponse,
} from "@/agent/analyzer";
import {
  analysisResultSchema,
  extractGroundedTechEvidence,
  groundAnalysisResult,
  type AnalysisResult,
  type CollectedRepoEvidence,
} from "@/agent/schemas";
import {
  EvidenceCollector,
  MAX_FILE_CHARS,
  MAX_TREE_ENTRIES,
  createRepoInspectionTools,
  getBlockedFileReason,
  shouldIncludeTreePath,
  truncateFileContent,
  type RepoInspectorOctokit,
} from "@/agent/tools";
import { logger } from "@/lib/logger";

const FAKE_MODEL = {
  specificationVersion: "v3",
  provider: "google",
  modelId: "gemini-2.5-flash",
} as unknown as LanguageModel;

const execCtx = { toolCallId: "tc_qa", messages: [], context: {} };

function unwrap<T>(value: T | AsyncIterable<T>): T {
  if (value && typeof value === "object" && Symbol.asyncIterator in value) {
    throw new Error("Unexpected AsyncIterable tool result");
  }
  return value as T;
}

function validAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "Campus Shuttle API",
    oneLineSummary: "TypeScript service for live campus shuttle and occupancy tracking.",
    problemSolved: "Students cannot rely on static shuttle schedules or classroom availability.",
    architectureSummary: "Modular Next.js API backed by Prisma and PostgreSQL, containerised with Docker.",
    techStack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL", "Docker"],
    cvHighlights: [
      "Built REST APIs serving live shuttle ETAs for campus students.",
      "Modelled occupancy data in PostgreSQL via Prisma migrations.",
      "Containerised the stack with a multi-stage Alpine Docker build.",
    ],
    readmeDraft: {
      badges: ["Next.js", "TypeScript"],
      features: ["Live shuttle ETAs", "Classroom occupancy API"],
      prerequisites: ["Node.js 24 LTS", "PostgreSQL 16"],
      installationSteps: ["pnpm install", "pnpm dev"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "README.md"],
    confidenceScore: 0.9,
    ...overrides,
  };
}

function mockOctokit(
  overrides: Partial<{
    getTree: RepoInspectorOctokit["git"]["getTree"];
    getContent: RepoInspectorOctokit["repos"]["getContent"];
    listLanguages: RepoInspectorOctokit["repos"]["listLanguages"];
    listCommits: RepoInspectorOctokit["repos"]["listCommits"];
  }> = {}
): RepoInspectorOctokit {
  return {
    git: {
      getTree:
        overrides.getTree ??
        vi.fn().mockResolvedValue({
          data: {
            tree: [
              { path: "package.json", type: "blob", size: 320 },
              { path: "README.md", type: "blob", size: 500 },
            ],
            truncated: false,
          },
        }),
    },
    repos: {
      getContent:
        overrides.getContent ??
        vi.fn().mockImplementation(async ({ path: p }: { path: string }) => {
          const content =
            p === "package.json"
              ? JSON.stringify({
                  dependencies: { next: "^15.5.0", react: "^19.0.0", "@prisma/client": "^6.19.3" },
                })
              : "# Campus Shuttle API\nLive shuttle tracking service.";
          return {
            data: { type: "file", encoding: "base64", content: Buffer.from(content, "utf8").toString("base64") },
          };
        }),
      listLanguages:
        overrides.listLanguages ??
        vi.fn().mockResolvedValue({ data: { TypeScript: 42000, CSS: 3000 } }),
      listCommits:
        overrides.listCommits ??
        vi.fn().mockResolvedValue({
          data: [
            {
              sha: "9e4a4c0111111111111111111111111111111111",
              commit: {
                message: "feat(api): add shuttle ETA endpoint\n\nBody details omitted",
                author: { date: "2026-12-08T11:00:00Z" },
              },
            },
          ],
        }),
    },
  };
}

function makeTools(octokit = mockOctokit()) {
  const evidence = new EvidenceCollector();
  const tools = createRepoInspectionTools({
    octokit,
    evidence,
    defaultOwner: "qaowner",
    defaultRepo: "qa-repo",
    defaultBranch: "develop",
  });
  return { tools, evidence, octokit };
}

describe("TASK-03 QA — Zod schema contract (FR-03 / DIAGRAM Diagram 3)", () => {
  it("TC-03-01 accepts a well-formed result, trims strings, and builds ai@7.1.1 Output.object", () => {
    const parsed = analysisResultSchema.safeParse(
      validAnalysis({ projectTitle: "  Campus Shuttle API  ", oneLineSummary: "  Short summary.  " })
    );
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.projectTitle).toBe("Campus Shuttle API");
      expect(parsed.data.oneLineSummary).toBe("Short summary.");
    }
    expect(Output.object({ schema: analysisResultSchema })).toBeDefined();
  });

  it("TC-03-02 enforces exactly 120-char title and 160-char summary boundaries", () => {
    expect(analysisResultSchema.safeParse(validAnalysis({ projectTitle: "t".repeat(120) })).success).toBe(true);
    expect(analysisResultSchema.safeParse(validAnalysis({ projectTitle: "t".repeat(121) })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ oneLineSummary: "s".repeat(160) })).success).toBe(true);
    expect(analysisResultSchema.safeParse(validAnalysis({ oneLineSummary: "s".repeat(161) })).success).toBe(false);
  });

  it("TC-03-03 rejects blank fields, missing fields, wrong types, and out-of-range confidence", () => {
    expect(analysisResultSchema.safeParse(validAnalysis({ projectTitle: "   " })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ problemSolved: "" })).success).toBe(false);
    expect(analysisResultSchema.safeParse({ projectTitle: "Incomplete" }).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ confidenceScore: 1.01 })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ confidenceScore: -0.01 })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ confidenceScore: Number.NaN })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ confidenceScore: Number.POSITIVE_INFINITY })).success).toBe(false);
    expect(
      analysisResultSchema.safeParse({ ...validAnalysis(), confidenceScore: "0.9" }).success
    ).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ confidenceScore: 0 })).success).toBe(true);
    expect(analysisResultSchema.safeParse(validAnalysis({ confidenceScore: 1 })).success).toBe(true);
  });

  it("TC-03-04 requires 3-4 cvHighlights per SRS FR-03 (1, 2 or 5 must fail)", () => {
    expect(analysisResultSchema.safeParse(validAnalysis({ cvHighlights: ["a", "b", "c"] })).success).toBe(true);
    expect(analysisResultSchema.safeParse(validAnalysis({ cvHighlights: ["a", "b", "c", "d"] })).success).toBe(true);
    expect(analysisResultSchema.safeParse(validAnalysis({ cvHighlights: ["only"] })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ cvHighlights: ["a", "b"] })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ cvHighlights: ["a", "b", "c", "d", "e"] })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ cvHighlights: [] })).success).toBe(false);
  });

  it("TC-03-05 rejects empty techStack and empty evidenceFiles", () => {
    expect(analysisResultSchema.safeParse(validAnalysis({ techStack: [] })).success).toBe(false);
    expect(analysisResultSchema.safeParse(validAnalysis({ evidenceFiles: [] })).success).toBe(false);
  });

  it("TC-03-06 rejects an empty readmeDraft (all arrays empty and usageExample blank)", () => {
    const emptyDraft = validAnalysis({
      readmeDraft: { badges: [], features: [], prerequisites: [], installationSteps: [], usageExample: "   " },
    });
    expect(analysisResultSchema.safeParse(emptyDraft).success).toBe(false);
    const missingField = {
      ...validAnalysis(),
      readmeDraft: { badges: ["x"], features: ["y"], prerequisites: ["z"], installationSteps: ["i"] },
    };
    expect(analysisResultSchema.safeParse(missingField).success).toBe(false);
  });
});

describe("TASK-03 QA — manifest grounding engine (FR-03 strict grounding, NFR-02)", () => {
  it("TC-03-07 extracts JS/TS evidence from package.json, Dockerfile, Prisma schema and languages", () => {
    const ev = extractGroundedTechEvidence({
      languages: { TypeScript: 45000, CSS: 2000 },
      treePaths: ["Dockerfile"],
      filesRead: [
        {
          path: "package.json",
          content: JSON.stringify({
            dependencies: { next: "^15.5.0", react: "^19.0.0", "@prisma/client": "^6.19.3", zod: "^4.6.7" },
            devDependencies: { vitest: "^5.1.2" },
          }),
        },
        { path: "prisma/schema.prisma", content: 'datasource db { provider = "postgresql" }' },
        { path: "Dockerfile", content: "FROM node:24-alpine\n" },
      ],
    });
    expect(ev.detectedStack).toEqual(
      expect.arrayContaining(["TypeScript", "Next.js", "React", "Prisma", "Zod", "Vitest", "PostgreSQL", "Docker", "Node.js"])
    );
  });

  it("TC-03-08 extracts Python requirements/pyproject dependency evidence", () => {
    const ev = extractGroundedTechEvidence({
      languages: { Python: 9000 },
      treePaths: [],
      filesRead: [
        { path: "requirements.txt", content: "fastapi==0.115.0\nuvicorn>=0.30\n# comment\n-r other.txt\n" },
        { path: "pyproject.toml", content: '[project]\ndependencies = ["pydantic>=2.8", "psycopg2-binary==2.9"]\n' },
      ],
    });
    expect(ev.detectedStack).toEqual(expect.arrayContaining(["Python", "FastAPI", "Uvicorn", "Pydantic", "PostgreSQL"]));
  });

  it("TC-03-09 does not treat pyproject [project] metadata as dependencies (name/version/description)", () => {
    const ev = extractGroundedTechEvidence({
      languages: { Python: 5000 },
      treePaths: [],
      filesRead: [
        {
          path: "pyproject.toml",
          content:
            '[project]\nname = "kubernetes"\nversion = "0.1.0"\ndescription = "demo"\ndependencies = ["fastapi>=0.110"]\n',
        },
      ],
    });
    expect(ev.detectedStack).toContain("FastAPI");
    expect(ev.detectedStack).not.toContain("Kubernetes");
    expect(ev.rawDependencies).not.toEqual(expect.arrayContaining(["name", "version", "description", "demo", "0.1.0", "kubernetes"]));
  });

  it("TC-03-10 extracts Go, Rust and Maven evidence; detects Spring Boot from starter-parent POM", () => {
    const ev = extractGroundedTechEvidence({
      languages: { Go: 8000, Rust: 6000, Java: 7000 },
      treePaths: [],
      filesRead: [
        { path: "go.mod", content: "module example.com/app\nrequire github.com/gin-gonic/gin v1.10.0\n" },
        { path: "Cargo.toml", content: '[dependencies]\naxum = "0.8"\ntokio = "1"\n' },
        {
          path: "pom.xml",
          content:
            "<parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>3.3.0</version></parent><artifactId>my-app</artifactId>",
        },
      ],
    });
    expect(ev.detectedStack).toEqual(expect.arrayContaining(["Go", "Gin", "Rust", "Axum", "Tokio", "Java", "Maven"]));
    expect(ev.detectedStack).toContain("Spring Boot");
  });

  it("TC-03-11 extracts dependencies from a 6000-char-truncated package.json via fallback", () => {
    const ev = extractGroundedTechEvidence({
      languages: {},
      treePaths: [],
      filesRead: [
        {
          path: "package.json",
          content: '{"dependencies": {"express": "^4.21.0", "redis": "^4.7.0"\n...[TRUNCATED_AT_6000_CHARS]',
        },
      ],
    });
    expect(ev.detectedStack).toEqual(expect.arrayContaining(["Express.js", "Redis"]));
  });

  it("TC-03-12 filters hallucinated tech, canonicalises aliases and deduplicates the stack", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 20000 },
      treePaths: [],
      filesRead: [
        { path: "package.json", content: JSON.stringify({ dependencies: { next: "^15.5.0", "@prisma/client": "^6.19.3" } }) },
      ],
    };
    const out = groundAnalysisResult(
      validAnalysis({ techStack: ["NextJS 15", "next.js", "TypeScript", "@prisma/client", "Kubernetes", "MongoDB"] }),
      evidence
    );
    expect(out.groundedResult.techStack).toEqual(["Next.js", "TypeScript", "Prisma"]);
    expect(out.ungroundedFilteredCount).toBe(2);
    expect(out.ungroundedItems).toEqual(["Kubernetes", "MongoDB"]);
  });

  it("TC-03-13 canonicalises common version suffixes such as 'Node.js 24 LTS' and 'TypeScript 5.x'", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 10000, Python: 4000 },
      treePaths: [],
      filesRead: [
        { path: "package.json", content: '{"dependencies":{"next":"^15.5.0"}}' },
        { path: "Dockerfile", content: "FROM node:24-alpine\n" },
      ],
    };
    const out = groundAnalysisResult(
      validAnalysis({ techStack: ["Next.js 15.5", "Node.js 24 LTS", "TypeScript 5.x", "Python 3.12"] }),
      evidence
    );
    expect(out.groundedResult.techStack).toEqual(expect.arrayContaining(["Next.js", "Node.js", "TypeScript", "Python"]));
  });

  it("TC-03-14 restricts evidenceFiles to actually-read files and backfills when none match", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 1000 },
      treePaths: [],
      filesRead: [{ path: "package.json", content: '{"dependencies":{"next":"^15.5.0"}}' }],
    };
    const kept = groundAnalysisResult(
      validAnalysis({ evidenceFiles: ["./package.json", "src/fabricated.ts"] }),
      evidence
    );
    expect(kept.groundedResult.evidenceFiles).toEqual(["package.json"]);

    const backfilled = groundAnalysisResult(validAnalysis({ evidenceFiles: ["nope/missing.ts"] }), evidence);
    expect(backfilled.groundedResult.evidenceFiles).toEqual(["package.json"]);
  });

  it("TC-03-15 grounds readmeDraft.badges against verified evidence (unverified badges removed)", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 10000 },
      treePaths: [],
      filesRead: [{ path: "package.json", content: '{"dependencies":{"next":"^15.5.0"}}' }],
    };
    const out = groundAnalysisResult(
      validAnalysis({
        readmeDraft: {
          badges: ["Next.js", "Kubernetes"],
          features: ["x"],
          prerequisites: ["Node.js 24 LTS"],
          installationSteps: ["pnpm install"],
          usageExample: "pnpm dev",
        },
      }),
      evidence
    );
    expect(out.groundedResult.readmeDraft.badges).toEqual(["Next.js"]);
  });
});

describe("TASK-03 QA — 4 bounded tools (FR-03 tool bounds)", () => {
  it("TC-03-16 tree path filter enforces depth<=3 and excludes dirs, lockfiles, .env*, binaries", () => {
    expect(shouldIncludeTreePath("README.md")).toBe(true);
    expect(shouldIncludeTreePath("src/lib/logger.ts")).toBe(true);
    expect(shouldIncludeTreePath("src/app/api/health/route.ts")).toBe(false);
    expect(shouldIncludeTreePath("node_modules/react/index.js")).toBe(false);
    expect(shouldIncludeTreePath(".git/config")).toBe(false);
    expect(shouldIncludeTreePath("dist/bundle.js")).toBe(false);
    expect(shouldIncludeTreePath("pnpm-lock.yaml")).toBe(false);
    expect(shouldIncludeTreePath("Cargo.lock")).toBe(false);
    expect(shouldIncludeTreePath(".env.local")).toBe(false);
    expect(shouldIncludeTreePath("src/.env")).toBe(false);
    expect(shouldIncludeTreePath("assets/logo.PNG")).toBe(false);
    expect(shouldIncludeTreePath("fonts/inter.woff2")).toBe(false);
  });

  it("TC-03-17 get_repo_tree caps at 150 entries, reports truncation, records evidence, uses branch", async () => {
    const tree = [
      { path: "node_modules/x/index.js", type: "blob" },
      ...Array.from({ length: 170 }, (_, i) => ({ path: `src/f${i}.ts`, type: "blob", size: 10 })),
    ];
    const getTree = vi.fn().mockResolvedValue({ data: { tree, truncated: false } });
    const { tools, evidence } = makeTools(mockOctokit({ getTree }));
    const out = unwrap(await tools.get_repo_tree.execute!({}, execCtx));
    expect(getTree).toHaveBeenCalledWith(expect.objectContaining({ owner: "qaowner", repo: "qa-repo", tree_sha: "develop", recursive: "1" }));
    expect(out.entries).toHaveLength(MAX_TREE_ENTRIES);
    expect(out.totalFiltered).toBe(170);
    expect(out.truncated).toBe(true);
    expect(evidence.getSnapshot().treePaths).toHaveLength(MAX_TREE_ENTRIES);
  });

  it("TC-03-18 read_key_files caps at 5 paths and lists overflow paths without reading them", async () => {
    const { tools } = makeTools();
    const out = unwrap(
      await tools.read_key_files.execute!(
        { paths: ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts", "g.ts"] },
        execCtx
      )
    );
    expect(out.files).toHaveLength(5);
    expect(out.skippedOverflowPaths).toEqual(["f.ts", "g.ts"]);
  });

  it("TC-03-19 truncates file content strictly at 6000 chars with marker; exact-6000 untouched", async () => {
    expect(truncateFileContent("x".repeat(MAX_FILE_CHARS)).truncated).toBe(false);
    const over = truncateFileContent("y".repeat(9000));
    expect(over.truncated).toBe(true);
    expect(over.content.length).toBe(MAX_FILE_CHARS);
    expect(over.content).toContain("TRUNCATED_AT_6000_CHARS");

    const getContent = vi.fn().mockResolvedValue({
      data: { type: "file", encoding: "base64", content: Buffer.from("A".repeat(8000)).toString("base64") },
    });
    const { tools, evidence } = makeTools(mockOctokit({ getContent }));
    const out = unwrap(await tools.read_key_files.execute!({ paths: ["README.md"] }, execCtx));
    const file = out.files[0];
    expect(file?.status).toBe("ok");
    if (file?.status === "ok") {
      expect(file.content.length).toBe(MAX_FILE_CHARS);
      expect(file.truncated).toBe(true);
    }
    expect(evidence.getSnapshot().filesRead[0]?.content.length).toBe(MAX_FILE_CHARS);
  });

  it("TC-03-20 blocks .env*, lockfiles, binaries, key files and traversal without calling GitHub", async () => {
    const getContent = vi.fn().mockResolvedValue({
      data: { type: "file", encoding: "base64", content: Buffer.from("secret").toString("base64") },
    });
    const { tools } = makeTools(mockOctokit({ getContent }));
    const out = unwrap(
      await tools.read_key_files.execute!(
        { paths: [".env", "config/.env.production", "pnpm-lock.yaml", "logo.png", "certs/server.key"] },
        execCtx
      )
    );
    expect(getContent).not.toHaveBeenCalled();
    expect(out.files.every((f) => f.status === "skipped")).toBe(true);

    expect(getBlockedFileReason("../secrets.txt")).toMatch(/traversal/i);
    expect(getBlockedFileReason("src/../.env")).toMatch(/traversal|\.env/i);
    expect(getBlockedFileReason("src\\..\\.env.local")).not.toBeNull();
    expect(getBlockedFileReason("")).not.toBeNull();
  });

  it("TC-03-21 handles per-file 404, directory, binary content and HTTP 500 gracefully", async () => {
    const getContent = vi.fn().mockImplementation(async ({ path: p }: { path: string }) => {
      if (p === "missing.md") throw { status: 404, message: "Not Found" };
      if (p === "src") return { data: [{ name: "index.ts" }] };
      if (p === "boom.md") throw { status: 500, message: "Internal" };
      if (p === "binary.md") {
        return { data: { type: "file", encoding: "base64", content: Buffer.from("a\u0000b").toString("base64") } };
      }
      return { data: { type: "file", encoding: "base64", content: Buffer.from("ok").toString("base64") } };
    });
    const { tools, evidence } = makeTools(mockOctokit({ getContent }));
    const out = unwrap(
      await tools.read_key_files.execute!({ paths: ["missing.md", "src", "boom.md", "binary.md", "README.md"] }, execCtx)
    );
    expect(out.files.map((f) => f.status)).toEqual(["not_found", "skipped", "error", "skipped", "ok"]);
    expect(evidence.getSnapshot().filesRead.map((f) => f.path)).toEqual(["README.md"]);
  });

  it("TC-03-22 get_repo_languages sanitises counts, computes percentages, handles empty repo", async () => {
    const listLanguages = vi.fn().mockResolvedValue({
      data: { TypeScript: 7500, CSS: 2500, Bad: -5, NaNLang: Number.NaN, Inf: Number.POSITIVE_INFINITY },
    });
    const first = makeTools(mockOctokit({ listLanguages }));
    const out = unwrap(await first.tools.get_repo_languages.execute!({}, execCtx));
    expect(out.totalBytes).toBe(10000);
    expect(out.languages).toEqual({ TypeScript: 7500, CSS: 2500 });
    expect(out.breakdown).toEqual([
      { language: "TypeScript", bytes: 7500, percentage: 75 },
      { language: "CSS", bytes: 2500, percentage: 25 },
    ]);
    expect(first.evidence.getSnapshot().languages).toEqual({ TypeScript: 7500, CSS: 2500 });

    const empty = makeTools(mockOctokit({ listLanguages: vi.fn().mockResolvedValue({ data: {} }) }));
    const emptyOut = unwrap(await empty.tools.get_repo_languages.execute!({}, execCtx));
    expect(emptyOut).toMatchObject({ totalBytes: 0, languages: {}, breakdown: [] });
  });

  it("TC-03-23 get_recent_commits clamps limit 1..10 (default 10), compacts sha/message/date", async () => {
    const listCommits = vi.fn().mockResolvedValue({
      data: [
        {
          sha: "abcdef1234567890",
          commit: { message: `${"feat: ".repeat(1)}${"x".repeat(200)}\n\nbody`, author: { date: "2026-12-08T10:00:00.000Z" } },
        },
      ],
    });
    const { tools } = makeTools(mockOctokit({ listCommits }));
    unwrap(await tools.get_recent_commits.execute!({}, execCtx));
    expect(listCommits).toHaveBeenLastCalledWith(expect.objectContaining({ per_page: 10, sha: "develop" }));

    const capped = unwrap(await tools.get_recent_commits.execute!({ limit: 99 }, execCtx));
    expect(listCommits).toHaveBeenLastCalledWith(expect.objectContaining({ per_page: 10 }));
    expect(capped.commits[0]?.sha).toBe("abcdef1");
    expect(capped.commits[0]?.message.length).toBe(160);
    expect(capped.commits[0]?.date).toBe("2026-12-08T10:00:00.000Z");

    unwrap(await tools.get_recent_commits.execute!({ limit: 0 }, execCtx));
    expect(listCommits).toHaveBeenLastCalledWith(expect.objectContaining({ per_page: 1 }));
    unwrap(await tools.get_recent_commits.execute!({ limit: -3 }, execCtx));
    expect(listCommits).toHaveBeenLastCalledWith(expect.objectContaining({ per_page: 1 }));
  });
});

describe("TASK-03 QA — analyzer orchestrator (FR-03 agent loop, FR-08 telemetry)", () => {
  const originalKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  afterEach(() => {
    vi.restoreAllMocks();
    if (originalKey === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalKey;
  });

  it("TC-03-24 happy path: exactly 4 tools, no SDK retries, abort signal, grounding + FR-08 telemetry", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockImplementation(async (request) => {
      expect(Object.keys(request.tools)).toEqual(["get_repo_tree", "read_key_files", "get_repo_languages", "get_recent_commits"]);
      expect(request.maxRetries).toBe(0);
      expect(request.abortSignal).toBeInstanceOf(AbortSignal);
      expect(request.abortSignal.aborted).toBe(false);
      await request.tools.get_repo_tree.execute!({}, execCtx);
      await request.tools.read_key_files.execute!({ paths: ["package.json", "README.md"] }, execCtx);
      await request.tools.get_repo_languages.execute!({}, execCtx);
      return {
        output: validAnalysis({ techStack: ["Next.js", "Kubernetes"], evidenceFiles: ["package.json", "src/hallucinated.ts"] }),
        usage: { inputTokens: 1400, outputTokens: 520, totalTokens: 1920 },
        toolCalls: [{}, {}, {}],
      };
    });
    const out = await analyzeRepositoryWithAgent({
      repositoryId: "repo-happy",
      owner: "qaowner",
      repo: "qa-repo",
      branch: "develop",
      model: FAKE_MODEL,
      octokit: mockOctokit(),
      generateFn,
    });
    expect(out.providerUsed).toBe("GEMINI");
    expect(out.result.techStack).toEqual(["Next.js"]);
    // AI claimed only package.json (+ fabricated path); README was read but
    // not claimed, so grounding keeps exactly the verified claimed subset.
    expect(out.result.evidenceFiles).toEqual(["package.json"]);
    expect(out.telemetry).toMatchObject({
      promptTokens: 1400,
      completionTokens: 520,
      totalTokens: 1920,
      toolCallsCount: 3,
      schemaValid: true,
      ungroundedFilteredCount: 1,
    });
    expect(out.telemetry.latencyMs).toBeGreaterThanOrEqual(0);
    expect(infoSpy).toHaveBeenCalledWith(
      "AI repository analysis completed",
      expect.objectContaining({
        repositoryId: "repo-happy",
        repoFullName: "qaowner/qa-repo",
        providerUsed: "GEMINI",
        fallbackTriggered: false,
        schemaValid: true,
      })
    );
  });

  it("TC-03-25 enforces at most 5 reasoning steps even when caller requests more; defaults are spec values", async () => {
    expect(DEFAULT_MAX_STEPS).toBe(5);
    expect(DEFAULT_AGENT_TIMEOUT_MS).toBe(20000);
    // Updated after live staging verification: Google retired gemini-2.5-flash for new users in favor of gemini-3.5-flash-lite
    expect(DEFAULT_GEMINI_MODEL_ID).toBe("gemini-3.5-flash-lite");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("at most 5");
    expect(REPO_ANALYZER_SYSTEM_PROMPT).toContain("NEVER fabricate");

    const seen: Array<(arg: { steps: unknown[] }) => boolean> = [];
    const generateFn: AgentGenerateFn = vi.fn().mockImplementation(async (request) => {
      seen.push(request.stopWhen as unknown as (arg: { steps: unknown[] }) => boolean);
      return { output: validAnalysis(), usage: {} };
    });
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    await analyzeRepositoryWithAgent({
      repositoryId: "repo-steps",
      owner: "o",
      repo: "r",
      maxSteps: 99,
      model: FAKE_MODEL,
      octokit: mockOctokit(),
      generateFn,
    });
    const stop = seen[0];
    expect(stop).toBeDefined();
    expect(stop?.({ steps: [1, 2, 3, 4] })).toBe(false);
    expect(stop?.({ steps: [1, 2, 3, 4, 5] })).toBe(true);
  });

  it("TC-03-26 retries exactly once when returned output fails Zod, then succeeds and sums tokens", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const generateFn = vi
      .fn<AgentGenerateFn>()
      .mockResolvedValueOnce({
        output: validAnalysis({ oneLineSummary: "z".repeat(200) }),
        usage: { inputTokens: 800, outputTokens: 300, totalTokens: 1100 },
      })
      .mockImplementationOnce(async (request) => {
        expect(request.prompt).toContain("Previous output failed schema validation");
        return {
          output: validAnalysis({ techStack: ["TypeScript"] }),
          usage: { inputTokens: 900, outputTokens: 350, totalTokens: 1250 },
        };
      });
    const out = await analyzeRepositoryWithAgent({
      repositoryId: "repo-retry-returned",
      owner: "o",
      repo: "r",
      initialLanguages: { TypeScript: 10000 },
      model: FAKE_MODEL,
      octokit: mockOctokit(),
      generateFn,
    });
    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(out.telemetry).toMatchObject({ promptTokens: 1700, completionTokens: 650, totalTokens: 2350, schemaValid: true });
  });

  it("TC-03-27 FR-08 telemetry includes tokens from a thrown schema-error attempt when retry succeeds", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const generateFn = vi
      .fn<AgentGenerateFn>()
      .mockRejectedValueOnce(
        new NoObjectGeneratedError({
          message: "No object generated",
          response: { id: "r1", timestamp: new Date(), modelId: "gemini-2.5-flash" },
          usage: {
            inputTokens: 100,
            inputTokenDetails: { noCacheTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
            outputTokens: 20,
            outputTokenDetails: { textTokens: 20, reasoningTokens: 0 },
            totalTokens: 120,
          },
          finishReason: "stop",
        })
      )
      .mockResolvedValueOnce({
        output: validAnalysis({ techStack: ["TypeScript"] }),
        usage: { inputTokens: 900, outputTokens: 350, totalTokens: 1250 },
      });
    const out = await analyzeRepositoryWithAgent({
      repositoryId: "repo-retry-thrown",
      owner: "o",
      repo: "r",
      initialLanguages: { TypeScript: 10000 },
      model: FAKE_MODEL,
      octokit: mockOctokit(),
      generateFn,
    });
    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(out.telemetry.promptTokens).toBe(1000);
    expect(out.telemetry.completionTokens).toBe(370);
    expect(out.telemetry.totalTokens).toBe(1370);
  });

  it("TC-03-28 throws AgentSchemaValidationError after 2 failed attempts and logs error telemetry", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const generateFn = vi.fn<AgentGenerateFn>().mockResolvedValue({
      output: validAnalysis({ confidenceScore: 2 }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-schema-fail",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentSchemaValidationError);
      expect((e as AgentSchemaValidationError).attempts).toBe(2);
      expect((e as AgentSchemaValidationError).issues.join(" ")).toContain("confidenceScore");
      return true;
    });
    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ repositoryId: "repo-schema-fail", schemaValid: false, errorType: "AgentSchemaValidationError" })
    );
  });

  it("TC-03-29 still emits FR-08 error telemetry when accessing response.output throws a non-schema error", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const weird = {
      get output() {
        throw new Error("structured output accessor exploded");
      },
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    } as unknown as AgentGenerateResponse;
    const generateFn = vi.fn<AgentGenerateFn>().mockResolvedValue(weird);
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-getter",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toBeInstanceOf(AgentProviderError);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ repositoryId: "repo-getter", schemaValid: false })
    );
  });

  it("TC-03-30 classifies HTTP 429 as rate-limit AgentProviderError, no schema retry, scrubbed message", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const fakeKey = ["AIza", "SyQaFakeSecretKey1234567890"].join("");
    const generateFn = vi.fn<AgentGenerateFn>().mockRejectedValueOnce(
      new APICallError({
        message: `Quota exceeded for key=${fakeKey}`,
        url: "https://generativelanguage.googleapis.com/v1beta/models",
        requestBodyValues: {},
        statusCode: 429,
        isRetryable: true,
      })
    );
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-429",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentProviderError);
      const err = e as AgentProviderError;
      expect(err.statusCode).toBe(429);
      expect(err.isRateLimit).toBe(true);
      expect(err.isTimeout).toBe(false);
      expect(err.message).not.toContain(fakeKey);
      return true;
    });
    expect(generateFn).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("TC-03-31 classifies 503 as non-rate-limit provider error and 504/abort as timeout", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const mk = (statusCode: number) =>
      vi.fn<AgentGenerateFn>().mockRejectedValueOnce(
        new APICallError({
          message: `upstream ${statusCode}`,
          url: "https://generativelanguage.googleapis.com/v1beta/models",
          requestBodyValues: {},
          statusCode,
          isRetryable: true,
        })
      );

    await expect(
      analyzeRepositoryWithAgent({ repositoryId: "r503", owner: "o", repo: "r", model: FAKE_MODEL, octokit: mockOctokit(), generateFn: mk(503) })
    ).rejects.toSatisfy((e: unknown) => {
      const err = e as AgentProviderError;
      expect(err).toBeInstanceOf(AgentProviderError);
      expect(err.statusCode).toBe(503);
      expect(err.isRateLimit).toBe(false);
      expect(err.isTimeout).toBe(false);
      return true;
    });

    await expect(
      analyzeRepositoryWithAgent({ repositoryId: "r504", owner: "o", repo: "r", model: FAKE_MODEL, octokit: mockOctokit(), generateFn: mk(504) })
    ).rejects.toSatisfy((e: unknown) => {
      const err = e as AgentProviderError;
      expect(err.isTimeout).toBe(true);
      expect(err.statusCode).toBe(504);
      return true;
    });

    const abortErr = new Error("The operation was aborted");
    abortErr.name = "AbortError";
    const abortFn = vi.fn<AgentGenerateFn>().mockRejectedValueOnce(abortErr);
    await expect(
      analyzeRepositoryWithAgent({ repositoryId: "rabort", owner: "o", repo: "r", model: FAKE_MODEL, octokit: mockOctokit(), generateFn: abortFn })
    ).rejects.toSatisfy((e: unknown) => {
      expect((e as AgentProviderError).isTimeout).toBe(true);
      return true;
    });
  });

  it("TC-03-32 provider=GROQ must resolve a Groq model or fail fast — never silently use Google/Gemini", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    let seenModel: unknown;
    const generateFn: AgentGenerateFn = vi.fn().mockImplementation(async (request) => {
      seenModel = request.model;
      return { output: validAnalysis(), usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } };
    });
    let thrown: unknown;
    let providerUsed: string | undefined;
    try {
      const out = await analyzeRepositoryWithAgent({
        repositoryId: "repo-groq",
        owner: "o",
        repo: "r",
        provider: "GROQ",
        apiKey: "gsk_qaFakeGroqKey1234567890",
        octokit: mockOctokit(),
        generateFn,
      });
      providerUsed = out.providerUsed;
    } catch (e) {
      thrown = e;
    }
    if (thrown !== undefined) {
      expect(thrown).toBeInstanceOf(AgentProviderError);
      return;
    }
    expect(providerUsed).toBe("GROQ");
    const modelInfo = seenModel as { provider?: unknown; modelId?: unknown };
    expect(String(modelInfo.provider)).toContain("groq");
  });

  it("TC-03-33 fails fast with AgentProviderError 401 and telemetry when no model/key is available", async () => {
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    await expect(
      analyzeRepositoryWithAgent({ repositoryId: "repo-nokey", owner: "o", repo: "r", octokit: mockOctokit() })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentProviderError);
      expect((e as AgentProviderError).statusCode).toBe(401);
      return true;
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ repositoryId: "repo-nokey", schemaValid: false })
    );
  });

  it("TC-03-34 redacts Google/Groq/Bearer/url secrets and also github_pat_, sk-, bare api_key=, AKIA, xoxb", () => {
    const googleKey = ["AIza", "SyQaSecretKey1234567890ab"].join("");
    expect(sanitizeSensitiveText(`key=${googleKey}`)).not.toContain(googleKey);
    expect(sanitizeSensitiveText("Bearer abc.def.ghi")).toBe("[REDACTED]");
    expect(sanitizeSensitiveText("https://x.test/?api_key=supersecret1")).not.toContain("supersecret1");

    const samples = [
      ["failed with ", "github_pat_", "11ABCDEFG0abcDEF1234567890token"].join(""),
      ["sk-", "proj-", "abcdefghijklmnopqrstuvwxyz1234567890"].join(""),
      "api_key=supersecretvalue123 failed",
      ["AKIA", "IOSFODNN7EXAMPLE aws failure"].join(""),
      ["xoxb", "-123456789012-", "abcdefghijklmnop"].join(""),
    ];
    for (const sample of samples) {
      const cleaned = sanitizeSensitiveText(sample);
      expect(cleaned).toContain("[REDACTED]");
      expect(cleaned).not.toContain("github_pat_");
      expect(cleaned).not.toContain("sk-proj-");
      expect(cleaned).not.toContain("supersecretvalue123");
      expect(cleaned).not.toContain("AKIAIOSFODNN7EXAMPLE");
      expect(cleaned).not.toContain("xoxb-");
    }
  });

  it("TC-03-35 does not report schemaValid success with empty grounded stack/evidence when LLM used no tools", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis(),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    let thrown: unknown;
    let out: Awaited<ReturnType<typeof analyzeRepositoryWithAgent>> | undefined;
    try {
      out = await analyzeRepositoryWithAgent({
        repositoryId: "repo-no-tools",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      });
    } catch (e) {
      thrown = e;
    }
    if (thrown !== undefined) {
      // Failing fast on zero-evidence analysis is acceptable behaviour.
      expect(thrown).toBeInstanceOf(Error);
      return;
    }
    expect(out?.result.techStack.length).toBeGreaterThan(0);
    expect(out?.result.evidenceFiles.length).toBeGreaterThan(0);
    expect(out?.telemetry.schemaValid).toBe(true);
  });

  it("TC-03-36 invalid timeoutMs (NaN) is classified as AgentProviderError, not a raw RangeError", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({ output: validAnalysis(), usage: {} });
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-nan-timeout",
        owner: "o",
        repo: "r",
        timeoutMs: Number.NaN,
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toBeInstanceOf(AgentProviderError);
  });
});

describe("TASK-03 QA — dependency pins and TASK-04 scope boundary (AGENTS.md §6)", () => {
  it("TC-03-37 pins ai@7.1.1 / zod@4.6.7 / next-auth beta and installs no local-LLM or browser deps", () => {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.dependencies["ai"]).toMatch(/7\.1\.1/);
    expect(pkg.dependencies["zod"]).toMatch(/4\.6\.7/);
    expect(pkg.dependencies["next-auth"]).toContain("5.0.0-beta.32");
    expect(pkg.dependencies["@ai-sdk/google"]).toBeDefined();
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(allDeps).some((d) => /ollama|puppeteer|chromium/i.test(d))).toBe(false);
  });

  it("TC-03-38 keeps TASK-03 core agent modules decoupled from TASK-04 resilience/rate-limit layer", () => {
    // Updated in TASK-04: fallback.ts, rate-limit.service.ts, and /api/agent/analyze/route.ts
    // are now implemented in TASK-04; verify TASK-03 core modules remain strictly decoupled.
    const coreFiles = ["src/agent/schemas.ts", "src/agent/tools.ts", "src/agent/analyzer.ts"];
    for (const relPath of coreFiles) {
      const source = readFileSync(path.join(process.cwd(), relPath), "utf8");
      expect(source).not.toMatch(/agent\/fallback|rate-limit\.service|api\/agent\/analyze/);
    }
  });
});

describe("TASK-03 QA Retest #1 — BUG-03-01..09 fix verification variants", () => {
  const originalGroqKey = process.env.GROQ_API_KEY;
  const originalGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  afterEach(() => {
    vi.restoreAllMocks();
    if (originalGroqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = originalGroqKey;
    if (originalGoogleKey === undefined) delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    else process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGoogleKey;
  });

  it("TC-03-39 (BUG-03-01) pyproject variants: multiline PEP621, optional-deps, dependency-groups, Poetry tables; build-system/metadata ignored", () => {
    const pep621 = extractGroundedTechEvidence({
      languages: { Python: 9000 },
      treePaths: [],
      filesRead: [
        {
          path: "pyproject.toml",
          content: [
            "[build-system]",
            'requires = ["hatchling"]',
            "[project]",
            'name = "kubernetes"',
            'version = "1.0.0"',
            "dependencies = [",
            '  "fastapi>=0.110",',
            '  "pydantic[email]>=2.0",',
            "]",
            "[project.optional-dependencies]",
            'dev = ["pytest>=8"]',
            "",
          ].join("\n"),
        },
      ],
    });
    expect(pep621.detectedStack).toEqual(expect.arrayContaining(["FastAPI", "Pydantic"]));
    expect(pep621.rawDependencies).toEqual(expect.arrayContaining(["fastapi", "pydantic", "pytest"]));
    expect(pep621.rawDependencies).not.toEqual(
      expect.arrayContaining(["hatchling", "kubernetes", "1.0.0", "name", "version", "requires"])
    );

    const poetry = extractGroundedTechEvidence({
      languages: { Python: 9000 },
      treePaths: [],
      filesRead: [
        {
          path: "pyproject.toml",
          content: '[tool.poetry.dependencies]\npython = "^3.12"\nfastapi = "^0.110"\nredis = { version = "^5.0" }\n',
        },
      ],
    });
    expect(poetry.rawDependencies).toEqual(expect.arrayContaining(["fastapi", "redis", "python"]));
    expect(poetry.detectedStack).toEqual(expect.arrayContaining(["FastAPI", "Redis"]));

    const groups = extractGroundedTechEvidence({
      languages: { Python: 9000 },
      treePaths: [],
      filesRead: [
        { path: "pyproject.toml", content: '[project]\nname = "demo"\n[dependency-groups]\ntest = ["pytest>=8"]\n' },
      ],
    });
    expect(groups.rawDependencies).toEqual(expect.arrayContaining(["pytest"]));
    expect(groups.detectedStack).not.toContain("Kubernetes");
  });

  it("TC-03-40 (BUG-03-07) pom variants: dependency spring-boot-starter-web detected; own/parent/plugin artifactIds excluded", () => {
    const ev = extractGroundedTechEvidence({
      languages: { Java: 12000 },
      treePaths: [],
      filesRead: [
        {
          path: "pom.xml",
          content:
            "<project><parent><groupId>com.example</groupId><artifactId>my-parent</artifactId><version>1.0</version></parent>" +
            "<artifactId>my-app</artifactId>" +
            "<dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency>" +
            "<dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId></dependency></dependencies>" +
            "<build><plugins><plugin><artifactId>maven-compiler-plugin</artifactId></plugin></plugins></build></project>",
        },
      ],
    });
    expect(ev.detectedStack).toEqual(expect.arrayContaining(["Spring Boot", "Maven"]));
    expect(ev.rawDependencies).toEqual(expect.arrayContaining(["spring-boot-starter-web", "postgresql"]));
    expect(ev.rawDependencies).not.toEqual(expect.arrayContaining(["my-app", "my-parent", "maven-compiler-plugin"]));
  });

  it("TC-03-41 (BUG-03-05) canonicalises more version suffixes: Next.js 15.5.29, Java 21 LTS, Go 1.22, React 19", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { Java: 8000, Go: 6000 },
      treePaths: [],
      filesRead: [
        { path: "package.json", content: '{"dependencies":{"next":"^15.5.0","react":"^19.0.0"}}' },
      ],
    };
    const out = groundAnalysisResult(
      validAnalysis({ techStack: ["Next.js 15.5.29", "Java 21 LTS", "Go 1.22", "React 19"] }),
      evidence
    );
    expect(out.groundedResult.techStack).toEqual(expect.arrayContaining(["Next.js", "Java", "Go", "React"]));
  });

  it("TC-03-42 (BUG-03-03) badge grounding counts removals and canonicalises/deduplicates versioned badges", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 10000 },
      treePaths: [],
      filesRead: [{ path: "package.json", content: '{"dependencies":{"next":"^15.5.0"}}' }],
    };
    const out = groundAnalysisResult(
      validAnalysis({
        techStack: ["Next.js", "TypeScript"],
        readmeDraft: {
          badges: ["Next.js 15.5", "nextjs", "Kubernetes", "MongoDB"],
          features: ["x"],
          prerequisites: ["Node.js"],
          installationSteps: ["pnpm install"],
          usageExample: "pnpm dev",
        },
      }),
      evidence
    );
    expect(out.groundedResult.readmeDraft.badges).toEqual(["Next.js"]);
    expect(out.ungroundedFilteredCount).toBe(2);
    expect(out.ungroundedItems).toEqual(expect.arrayContaining(["Kubernetes", "MongoDB"]));
  });

  it("TC-03-43 (BUG-03-08) language-only evidence must not yield schemaValid success with empty evidenceFiles", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis({ techStack: ["TypeScript"], evidenceFiles: ["package.json"] }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    let thrown: unknown;
    let out: Awaited<ReturnType<typeof analyzeRepositoryWithAgent>> | undefined;
    try {
      out = await analyzeRepositoryWithAgent({
        repositoryId: "repo-lang-only",
        owner: "o",
        repo: "r",
        initialLanguages: { TypeScript: 10000 },
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      });
    } catch (e) {
      thrown = e;
    }
    if (thrown !== undefined) {
      expect(thrown).toBeInstanceOf(Error);
      return;
    }
    // Any successful return must conform to the tightened FR-03 schema
    // (evidenceFiles min 1) — schemaValid:true must not accompany [].
    expect(out?.result.evidenceFiles.length).toBeGreaterThan(0);
    expect(analysisResultSchema.safeParse(out?.result).success).toBe(true);
  });

  it("TC-03-44 (BUG-03-08) zero-evidence analysis (all 404 reads, no languages) is rejected with schemaValid=false telemetry", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const octokit = mockOctokit({
      getContent: vi.fn().mockRejectedValue({ status: 404, message: "Not Found" }),
      listLanguages: vi.fn().mockResolvedValue({ data: {} }),
    });
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis({ techStack: ["Next.js"], evidenceFiles: ["package.json"] }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-zero-evidence",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit,
        generateFn,
      })
    ).rejects.toBeInstanceOf(AgentSchemaValidationError);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ repositoryId: "repo-zero-evidence", schemaValid: false })
    );
  });

  it("TC-03-45 (BUG-03-02) provider=GROQ without any Groq key fails fast 401 AgentProviderError(GROQ) with telemetry", async () => {
    delete process.env.GROQ_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-groq-nokey",
        owner: "o",
        repo: "r",
        provider: "GROQ",
        octokit: mockOctokit(),
        generateFn: vi.fn().mockResolvedValue({ output: validAnalysis(), usage: {} }),
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentProviderError);
      const err = e as AgentProviderError;
      expect(err.provider).toBe("GROQ");
      expect(err.statusCode).toBe(401);
      return true;
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ repositoryId: "repo-groq-nokey", providerUsed: "GROQ", schemaValid: false })
    );
  });

  it("TC-03-46 (BUG-03-04) both attempts throwing NoObjectGeneratedError accumulate usage into final error telemetry", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const mkError = () =>
      new NoObjectGeneratedError({
        message: "No object generated",
        response: { id: "r1", timestamp: new Date(), modelId: "gemini-2.5-flash" },
        usage: {
          inputTokens: 100,
          inputTokenDetails: { noCacheTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
          outputTokens: 20,
          outputTokenDetails: { textTokens: 20, reasoningTokens: 0 },
          totalTokens: 120,
        },
        finishReason: "stop",
      });
    const generateFn = vi.fn<AgentGenerateFn>().mockImplementation(async () => {
      throw mkError();
    });
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-throw-twice",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toBeInstanceOf(AgentSchemaValidationError);
    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        repositoryId: "repo-throw-twice",
        schemaValid: false,
        promptTokens: 200,
        completionTokens: 40,
        totalTokens: 240,
      })
    );
  });

  it("TC-03-47 (BUG-03-06) sanitizer redacts spaced and quoted key=value assignments as well as bare forms", () => {
    expect(sanitizeSensitiveText("failed api_key = supersecretvalue123 end")).not.toContain("supersecretvalue123");
    expect(sanitizeSensitiveText('failed api_key="supersecretvalue123" end')).not.toContain("supersecretvalue123");
    expect(sanitizeSensitiveText("failed token='supersecretvalue123' end")).not.toContain("supersecretvalue123");
    expect(sanitizeSensitiveText("password=hunter2secret99 failed")).not.toContain("hunter2secret99");
    expect(sanitizeSensitiveText("secret = hunter2secret99 failed")).not.toContain("hunter2secret99");
  });

  it("TC-03-48 (BUG-03-09) invalid timeoutMs values (Infinity, 0, negative, >2^31-1) classified with telemetry, generateFn never called", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const invalidValues = [Number.POSITIVE_INFINITY, 0, -1000, 2_147_483_648];
    for (const [index, timeoutMs] of invalidValues.entries()) {
      const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({ output: validAnalysis(), usage: {} });
      await expect(
        analyzeRepositoryWithAgent({
          repositoryId: `repo-bad-timeout-${index}`,
          owner: "o",
          repo: "r",
          timeoutMs,
          model: FAKE_MODEL,
          octokit: mockOctokit(),
          generateFn,
        })
      ).rejects.toBeInstanceOf(AgentProviderError);
      expect(generateFn).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ repositoryId: `repo-bad-timeout-${index}`, schemaValid: false })
      );
    }
  });

  it("TC-03-49 (BUG-03-08) safety-net hydration generalises beyond package.json (go.mod repo, LLM calls no tools)", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const octokit = mockOctokit({
      getTree: vi.fn().mockResolvedValue({
        data: {
          tree: [
            { path: "go.mod", type: "blob", size: 120 },
            { path: "README.md", type: "blob", size: 200 },
          ],
          truncated: false,
        },
      }),
      getContent: vi.fn().mockImplementation(async ({ path: p }: { path: string }) => {
        const content =
          p === "go.mod"
            ? "module example.com/app\nrequire github.com/gin-gonic/gin v1.10.0\n"
            : "# Go API\nA small Go service.";
        return {
          data: { type: "file", encoding: "base64", content: Buffer.from(content, "utf8").toString("base64") },
        };
      }),
      listLanguages: vi.fn().mockResolvedValue({ data: { Go: 9000 } }),
    });
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis({ techStack: ["Go", "Gin"], evidenceFiles: ["go.mod"] }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    const out = await analyzeRepositoryWithAgent({
      repositoryId: "repo-go-hydrate",
      owner: "o",
      repo: "r",
      model: FAKE_MODEL,
      octokit,
      generateFn,
    });
    expect(out.result.techStack).toEqual(expect.arrayContaining(["Go", "Gin"]));
    expect(out.result.evidenceFiles).toEqual(["go.mod"]);
    expect(analysisResultSchema.safeParse(out.result).success).toBe(true);
    expect(out.telemetry.schemaValid).toBe(true);
  });

  it("TC-03-50 (BUG-03-08 retest#2) language-only evidence hydrates filesRead and backfills fabricated evidenceFiles", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis({ techStack: ["TypeScript"], evidenceFiles: ["fabricated/nope.ts"] }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    const out = await analyzeRepositoryWithAgent({
      repositoryId: "repo-lang-only-hydrate",
      owner: "o",
      repo: "r",
      initialLanguages: { TypeScript: 10000 },
      model: FAKE_MODEL,
      octokit: mockOctokit(),
      generateFn,
    });
    expect(out.result.evidenceFiles).not.toContain("fabricated/nope.ts");
    expect(out.result.evidenceFiles.length).toBeGreaterThan(0);
    expect(out.result.evidenceFiles).toEqual(
      expect.arrayContaining([expect.stringMatching(/^(package\.json|README\.md)$/)])
    );
    expect(analysisResultSchema.safeParse(out.result).success).toBe(true);
    expect(out.telemetry.schemaValid).toBe(true);
  });

  it("TC-03-51 (BUG-03-08 retest#2) language-only + all file reads 404 rejects with evidenceFiles schema issue and telemetry", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const octokit = mockOctokit({
      getContent: vi.fn().mockRejectedValue({ status: 404, message: "Not Found" }),
    });
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis({ techStack: ["TypeScript"], evidenceFiles: ["package.json"] }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-lang-only-404",
        owner: "o",
        repo: "r",
        initialLanguages: { TypeScript: 10000 },
        model: FAKE_MODEL,
        octokit,
        generateFn,
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentSchemaValidationError);
      expect((e as AgentSchemaValidationError).issues.join(" ")).toContain("evidenceFiles");
      return true;
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ repositoryId: "repo-lang-only-404", schemaValid: false })
    );
  });

  it("TC-03-52 (BUG-03-08 retest#2) final re-validation also catches grounded techStack emptied despite a read file", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const octokit = mockOctokit({
      getTree: vi.fn().mockResolvedValue({
        data: { tree: [{ path: "README.md", type: "blob", size: 200 }], truncated: false },
      }),
      getContent: vi.fn().mockImplementation(async () => ({
        data: {
          type: "file",
          encoding: "base64",
          content: Buffer.from("# Generic App\nA small service.\n", "utf8").toString("base64"),
        },
      })),
      listLanguages: vi.fn().mockResolvedValue({ data: {} }),
    });
    const generateFn: AgentGenerateFn = vi.fn().mockResolvedValue({
      output: validAnalysis({ techStack: ["Kubernetes"], evidenceFiles: ["README.md"] }),
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
    });
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-grounded-empty-stack",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit,
        generateFn,
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentSchemaValidationError);
      expect((e as AgentSchemaValidationError).issues.join(" ")).toContain("techStack");
      return true;
    });
  });

  it("TC-03-53 (BUG-03-06 retest#2) sanitizer redacts varied quoted assignments (case, spacing, mixed quotes, separators)", () => {
    const cases: Array<[string, string]> = [
      ['API_KEY="MixedCaseSecret99" failed', "MixedCaseSecret99"],
      ['api_key = "spacedquotedsecret1" failed', "spacedquotedsecret1"],
      ["token='singlequotedsecret2'; retry", "singlequotedsecret2"],
      ['secret="alpha-secret_3", password=\'bravo-secret_4\'', "alpha-secret_3"],
      ['secret="alpha-secret_3", password=\'bravo-secret_4\'', "bravo-secret_4"],
      ['access_token="tok_with-dashes_5" end', "tok_with-dashes_5"],
      ['key="abc==def-secret6" end', "abc==def-secret6"],
      [`api_key="firstsecret7" token='secondsecret8'`, "firstsecret7"],
      [`api_key="firstsecret7" token='secondsecret8'`, "secondsecret8"],
    ];
    for (const [raw, secret] of cases) {
      const cleaned = sanitizeSensitiveText(raw);
      expect(cleaned, raw).not.toContain(secret);
      expect(cleaned, raw).toContain("[REDACTED]");
    }
  });

  it("TC-03-54 (BUG-03-06 retest#2) quoted secrets in a thrown provider error do not leak into AgentProviderError message", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockRejectedValue(
      new Error('upstream failed api_key="quotedprosecret99" token=\'singleprosecret88\'')
    );
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-quoted-secret-error",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentProviderError);
      const msg = (e as Error).message;
      expect(msg).not.toContain("quotedprosecret99");
      expect(msg).not.toContain("singleprosecret88");
      return true;
    });
  });

  it("TC-03-55 (BUG-03-06 retest#2) sanitizer leaves ordinary words containing key/token substrings untouched", () => {
    const text = 'keynote="hello world" monkey=banana keyboard=standard token-based auth';
    expect(sanitizeSensitiveText(text)).toBe(text);
  });

  it("TC-03-56 (BUG-03-06 retest#2) quoted password containing spaces is fully redacted, not just its first word", () => {
    const phrase = "correct horse battery staple";
    const cleaned = sanitizeSensitiveText(`login failed password="${phrase}" end`);
    expect(cleaned).not.toContain(phrase);
    expect(cleaned).not.toContain("horse battery");
  });

  it("TC-03-57 (BUG-03-06 retest#3) single-quoted multi-word secret is fully redacted", () => {
    const cleaned = sanitizeSensitiveText(
      "auth error secret='my multi word secret' status=401"
    );
    expect(cleaned).not.toContain("my multi word secret");
    expect(cleaned).not.toContain("multi word");
    expect(cleaned).toContain("secret='[REDACTED]'");
    expect(cleaned).toContain("status=401");
  });

  it("TC-03-58 (BUG-03-06 retest#3) escaped quotes inside a double-quoted secret do not terminate redaction early", () => {
    const cleaned = sanitizeSensitiveText('token="part1 \\"quoted\\" part2" done');
    expect(cleaned).not.toContain("part1");
    expect(cleaned).not.toContain("quoted");
    expect(cleaned).not.toContain("part2");
    expect(cleaned).toBe('token="[REDACTED]" done');
  });

  it("TC-03-59 (BUG-03-06 retest#3) multi-word quoted secret in a thrown provider error does not leak into AgentProviderError message", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    const generateFn: AgentGenerateFn = vi.fn().mockRejectedValue(
      new Error('upstream 401 password="correct horse battery staple" retry=false')
    );
    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo-spaced-secret-error",
        owner: "o",
        repo: "r",
        model: FAKE_MODEL,
        octokit: mockOctokit(),
        generateFn,
      })
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(AgentProviderError);
      const msg = (e as Error).message;
      expect(msg).not.toContain("correct horse battery staple");
      expect(msg).not.toContain("horse");
      expect(msg).not.toContain("staple");
      return true;
    });
  });

  it("TC-03-60 (BUG-03-06 retest#3) non-secret quoted text and trailing context survive sanitization", () => {
    const text = 'label="hello world" status=401 next=ok';
    expect(sanitizeSensitiveText(text)).toBe(text);
    const cleaned = sanitizeSensitiveText(`login failed password="correct horse battery staple" end`);
    expect(cleaned).toContain("end");
    expect(cleaned).toContain('password="[REDACTED]"');
  });
});
