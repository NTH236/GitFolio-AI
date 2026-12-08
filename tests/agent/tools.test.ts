import { describe, expect, it, vi } from "vitest";
import {
  EvidenceCollector,
  FILE_TRUNCATION_MARKER,
  MAX_FILE_CHARS,
  MAX_TREE_ENTRIES,
  createRepoInspectionTools,
  getBlockedFileReason,
  shouldIncludeTreePath,
  truncateFileContent,
  type RepoInspectorOctokit,
} from "@/agent/tools";

function makeMockOctokit(overrides: Partial<{
  getTree: RepoInspectorOctokit["git"]["getTree"];
  getContent: RepoInspectorOctokit["repos"]["getContent"];
  listLanguages: RepoInspectorOctokit["repos"]["listLanguages"];
  listCommits: RepoInspectorOctokit["repos"]["listCommits"];
}> = {}): RepoInspectorOctokit {
  return {
    git: {
      getTree:
        overrides.getTree ??
        vi.fn().mockResolvedValue({
          data: { tree: [], truncated: false },
        }),
    },
    repos: {
      getContent:
        overrides.getContent ??
        vi.fn().mockResolvedValue({
          data: { type: "file", content: Buffer.from("hello").toString("base64"), encoding: "base64" },
        }),
      listLanguages:
        overrides.listLanguages ??
        vi.fn().mockResolvedValue({
          data: { TypeScript: 9000, CSS: 1000 },
        }),
      listCommits:
        overrides.listCommits ??
        vi.fn().mockResolvedValue({
          data: [],
        }),
    },
  };
}

const dummyToolOptions = {
  toolCallId: "tc_1",
  messages: [],
  context: {},
};

function unwrapToolResult<T>(value: T | AsyncIterable<T>): T {
  if (value && typeof value === "object" && Symbol.asyncIterator in value) {
    throw new Error("Unexpected AsyncIterable tool result");
  }
  return value as T;
}

describe("tools path filters & truncation helpers", () => {
  it("filters tree paths by depth <= 3, excluded dirs, lockfiles, .env*, and binaries", () => {
    expect(shouldIncludeTreePath("README.md")).toBe(true);
    expect(shouldIncludeTreePath("src/index.ts")).toBe(true);
    expect(shouldIncludeTreePath("src/lib/prisma.ts")).toBe(true);

    // Depth 4 excluded
    expect(shouldIncludeTreePath("src/app/api/health/route.ts")).toBe(false);
    // Excluded directories
    expect(shouldIncludeTreePath("node_modules/pkg/index.js")).toBe(false);
    expect(shouldIncludeTreePath(".git/HEAD")).toBe(false);
    expect(shouldIncludeTreePath("dist/bundle.js")).toBe(false);
    expect(shouldIncludeTreePath("build/output.js")).toBe(false);
    expect(shouldIncludeTreePath(".next/static/chunk.js")).toBe(false);
    expect(shouldIncludeTreePath("coverage/lcov.info")).toBe(false);
    expect(shouldIncludeTreePath("vendor/lib.go")).toBe(false);
    // Lockfiles & env & binaries
    expect(shouldIncludeTreePath("package-lock.json")).toBe(false);
    expect(shouldIncludeTreePath("pnpm-lock.yaml")).toBe(false);
    expect(shouldIncludeTreePath("yarn.lock")).toBe(false);
    expect(shouldIncludeTreePath("poetry.lock")).toBe(false);
    expect(shouldIncludeTreePath("Cargo.lock")).toBe(false);
    expect(shouldIncludeTreePath(".env")).toBe(false);
    expect(shouldIncludeTreePath(".env.local")).toBe(false);
    expect(shouldIncludeTreePath("assets/logo.png")).toBe(false);
    expect(shouldIncludeTreePath("fonts/inter.woff2")).toBe(false);
  });

  it("blocks .env*, lockfiles, binaries, key files, and path traversal in read_key_files", () => {
    expect(getBlockedFileReason("README.md")).toBeNull();
    expect(getBlockedFileReason("src/lib/logger.ts")).toBeNull();
    expect(getBlockedFileReason(".env")).toMatch(/\.env/i);
    expect(getBlockedFileReason(".env.production")).toMatch(/\.env/i);
    expect(getBlockedFileReason("config/.env.local")).toMatch(/\.env/i);
    expect(getBlockedFileReason("pnpm-lock.yaml")).toMatch(/lockfile/i);
    expect(getBlockedFileReason("assets/banner.png")).toMatch(/binary/i);
    expect(getBlockedFileReason("../secrets.txt")).toMatch(/traversal/i);
    expect(getBlockedFileReason("certs/private.pem")).toMatch(/key|certificate/i);
  });

  it("truncates content strictly at 6,000 characters with marker", () => {
    const exact = "x".repeat(MAX_FILE_CHARS);
    expect(truncateFileContent(exact)).toEqual({
      content: exact,
      truncated: false,
      originalLength: MAX_FILE_CHARS,
    });

    const oversized = "y".repeat(9_500);
    const result = truncateFileContent(oversized);
    expect(result.truncated).toBe(true);
    expect(result.originalLength).toBe(9_500);
    expect(result.content.length).toBe(MAX_FILE_CHARS);
    expect(result.content.endsWith(FILE_TRUNCATION_MARKER)).toBe(true);
  });
});

describe("createRepoInspectionTools (4 bounded tools)", () => {
  it("get_repo_tree enforces depth-3 cutoff, exclusions, 150-entry cap, and records treePaths", async () => {
    const manyEntries = [
      { path: "node_modules/react/index.js", type: "blob", size: 100 },
      { path: ".git/config", type: "blob", size: 50 },
      { path: "pnpm-lock.yaml", type: "blob", size: 50000 },
      { path: "a/b/c/d.ts", type: "blob", size: 10 },
      { path: "logo.png", type: "blob", size: 2048 },
      ...Array.from({ length: 170 }, (_, i) => ({
        path: `src/file-${i}.ts`,
        type: "blob",
        size: 120,
      })),
    ];

    const octokit = makeMockOctokit({
      getTree: vi.fn().mockResolvedValue({
        data: { tree: manyEntries, truncated: false },
      }),
    });
    const evidence = new EvidenceCollector();
    const tools = createRepoInspectionTools({
      octokit,
      evidence,
      defaultOwner: "nth236",
      defaultRepo: "gitfolio-ai",
      defaultBranch: "main",
    });

    const output = unwrapToolResult(await tools.get_repo_tree.execute!({}, dummyToolOptions));

    expect(output.entries).toHaveLength(MAX_TREE_ENTRIES);
    expect(output.totalFiltered).toBe(170);
    expect(output.truncated).toBe(true);
    expect(evidence.getSnapshot().treePaths).toHaveLength(MAX_TREE_ENTRIES);
  });

  it("read_key_files caps at 5 paths, blocks .env*/lockfiles, truncates at 6000 chars, handles 404 & dirs, and records EvidenceCollector", async () => {
    const hugeReadme = "A".repeat(8_000);
    const getContent = vi.fn().mockImplementation(async ({ path }: { path: string }) => {
      if (path === "README.md") {
        return {
          data: {
            type: "file",
            encoding: "base64",
            content: Buffer.from(hugeReadme, "utf8").toString("base64"),
          },
        };
      }
      if (path === "package.json") {
        return {
          data: {
            type: "file",
            encoding: "base64",
            content: Buffer.from('{"dependencies":{"next":"^15.5.0"}}', "utf8").toString("base64"),
          },
        };
      }
      if (path === "missing.md") {
        throw { status: 404, message: "Not Found" };
      }
      if (path === "src") {
        return { data: [{ name: "index.ts" }] };
      }
      return {
        data: {
          type: "file",
          encoding: "base64",
          content: Buffer.from("bin\u0000data", "utf8").toString("base64"),
        },
      };
    });

    const octokit = makeMockOctokit({ getContent });
    const evidence = new EvidenceCollector();
    const tools = createRepoInspectionTools({
      octokit,
      evidence,
      defaultOwner: "nth236",
      defaultRepo: "gitfolio-ai",
      defaultBranch: "main",
    });

    const output = unwrapToolResult(
      await tools.read_key_files.execute!(
        {
          paths: [
            "README.md",
            "package.json",
            ".env.local",
            "missing.md",
            "src",
            "sixth-overflow.ts",
            "seventh-overflow.ts",
          ],
        },
        dummyToolOptions
      )
    );

    expect(output.files).toHaveLength(5);
    expect(output.skippedOverflowPaths).toEqual(["sixth-overflow.ts", "seventh-overflow.ts"]);

    const readmeEntry = output.files[0];
    expect(readmeEntry?.status).toBe("ok");
    if (readmeEntry?.status === "ok") {
      expect(readmeEntry.truncated).toBe(true);
      expect(readmeEntry.content.length).toBe(MAX_FILE_CHARS);
    }

    const pkgEntry = output.files[1];
    expect(pkgEntry?.status).toBe("ok");

    const envEntry = output.files[2];
    expect(envEntry?.status).toBe("skipped");
    expect(getContent).not.toHaveBeenCalledWith(expect.objectContaining({ path: ".env.local" }));

    const missingEntry = output.files[3];
    expect(missingEntry?.status).toBe("not_found");

    const dirEntry = output.files[4];
    expect(dirEntry?.status).toBe("skipped");

    const snapshot = evidence.getSnapshot();
    expect(snapshot.filesRead.map((f) => f.path)).toEqual(["README.md", "package.json"]);
  });

  it("get_repo_languages sanitizes byte counts, calculates percentages, and populates EvidenceCollector", async () => {
    const octokit = makeMockOctokit({
      listLanguages: vi.fn().mockResolvedValue({
        data: {
          TypeScript: 7500,
          CSS: 2500,
          InvalidNeg: -10,
          InvalidNaN: Number.NaN,
        },
      }),
    });
    const evidence = new EvidenceCollector();
    const tools = createRepoInspectionTools({
      octokit,
      evidence,
      defaultOwner: "nth236",
      defaultRepo: "gitfolio-ai",
      defaultBranch: "main",
    });

    const output = unwrapToolResult(await tools.get_repo_languages.execute!({}, dummyToolOptions));

    expect(output.totalBytes).toBe(10000);
    expect(output.languages).toEqual({ TypeScript: 7500, CSS: 2500 });
    expect(output.breakdown).toEqual([
      { language: "TypeScript", bytes: 7500, percentage: 75 },
      { language: "CSS", bytes: 2500, percentage: 25 },
    ]);
    expect(evidence.getSnapshot().languages).toEqual({ TypeScript: 7500, CSS: 2500 });
  });

  it("get_recent_commits clamps limit to 1..10 and compacts SHA & first-line message", async () => {
    const listCommits = vi.fn().mockResolvedValue({
      data: [
        {
          sha: "a4f8c12999999999999999999999999999999999",
          commit: {
            message: `${"feat(agent): ".concat("x".repeat(180))}\n\nDetailed body omitted`,
            author: { date: "2026-12-08T10:00:00Z" },
          },
        },
      ],
    });

    const octokit = makeMockOctokit({ listCommits });
    const evidence = new EvidenceCollector();
    const tools = createRepoInspectionTools({
      octokit,
      evidence,
      defaultOwner: "nth236",
      defaultRepo: "gitfolio-ai",
      defaultBranch: "main",
    });

    const overCap = unwrapToolResult(
      await tools.get_recent_commits.execute!({ limit: 50 }, dummyToolOptions)
    );
    expect(listCommits).toHaveBeenCalledWith(expect.objectContaining({ per_page: 10 }));
    expect(overCap.commits[0]?.sha).toBe("a4f8c12");
    expect(overCap.commits[0]?.message.length).toBe(160);
    expect(overCap.commits[0]?.message.endsWith("...")).toBe(true);

    await tools.get_recent_commits.execute!({ limit: 0 }, dummyToolOptions);
    expect(listCommits).toHaveBeenLastCalledWith(expect.objectContaining({ per_page: 1 }));
  });
});
