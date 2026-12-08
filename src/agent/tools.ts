import { Octokit } from "@octokit/rest";
import { tool } from "ai";
import { z } from "zod";
import {
  normalizeRepoPath,
  type CollectedRepoEvidence,
  type CollectedRepoFile,
} from "@/agent/schemas";

export const MAX_TREE_DEPTH = 3;
export const MAX_TREE_ENTRIES = 150;
export const MAX_FILES_PER_READ = 5;
export const MAX_FILE_CHARS = 6_000;
export const MIN_COMMITS_LIMIT = 1;
export const MAX_COMMITS_LIMIT = 10;
export const MAX_COMMIT_MESSAGE_CHARS = 160;
export const FILE_TRUNCATION_MARKER = "\n...[TRUNCATED_AT_6000_CHARS]";

const EXCLUDED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "coverage",
  "vendor",
  ".nuxt",
  ".svelte-kit",
  ".cache",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  ".idea",
  ".vscode",
]);

const EXCLUDED_LOCKFILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "poetry.lock",
  "cargo.lock",
  "composer.lock",
  "gemfile.lock",
  "pipfile.lock",
  "go.sum",
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".svg",
  ".bmp",
  ".tiff",
  ".avif",
  ".pdf",
  ".zip",
  ".tar",
  ".gz",
  ".tgz",
  ".7z",
  ".rar",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".otf",
  ".mp3",
  ".mp4",
  ".wav",
  ".avi",
  ".mov",
  ".webm",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".bin",
  ".class",
  ".jar",
  ".war",
  ".pyc",
  ".pyo",
  ".o",
  ".a",
  ".wasm",
  ".sqlite",
  ".db",
  ".xlsx",
  ".xls",
  ".docx",
  ".pptx",
]);

const SENSITIVE_FILE_EXTENSIONS = new Set([".pem", ".key", ".p12", ".pfx"]);
const SENSITIVE_BASENAMES = new Set(["id_rsa", "id_ed25519", "id_dsa", ".npmrc", ".netrc"]);

export interface RepoTreeEntry {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

export interface RepoInspectorOctokit {
  git: {
    getTree: (params: {
      owner: string;
      repo: string;
      tree_sha: string;
      recursive?: string;
    }) => Promise<{
      data: {
        tree: Array<{
          path?: string;
          type?: string;
          size?: number;
        }>;
        truncated?: boolean;
      };
    }>;
  };
  repos: {
    getContent: (params: {
      owner: string;
      repo: string;
      path: string;
      ref?: string;
    }) => Promise<{
      data:
        | {
            type?: string;
            path?: string;
            content?: string;
            encoding?: string;
            size?: number;
          }
        | Array<unknown>;
    }>;
    listLanguages: (params: {
      owner: string;
      repo: string;
    }) => Promise<{
      data: Record<string, number>;
    }>;
    listCommits: (params: {
      owner: string;
      repo: string;
      per_page?: number;
      sha?: string;
    }) => Promise<{
      data: Array<{
        sha?: string;
        commit?: {
          message?: string;
          author?: { date?: string } | null;
          committer?: { date?: string } | null;
        };
      }>;
    }>;
  };
}

export function createRepoInspectorOctokit(accessToken?: string): RepoInspectorOctokit {
  const octokit = new Octokit(accessToken ? { auth: accessToken } : {});
  return octokit as unknown as RepoInspectorOctokit;
}

export class EvidenceCollector {
  private readonly languages: Record<string, number> = {};
  private readonly filesByPath = new Map<string, CollectedRepoFile>();
  private readonly treePathSet = new Set<string>();

  constructor(initial?: {
    languages?: Record<string, number>;
    primaryLanguage?: string | null;
  }) {
    if (initial?.languages) {
      this.recordLanguages(initial.languages);
    }
    if (
      typeof initial?.primaryLanguage === "string" &&
      initial.primaryLanguage.trim().length > 0
    ) {
      const lang = initial.primaryLanguage.trim();
      if (!(lang in this.languages)) {
        this.languages[lang] = 0;
      }
    }
  }

  recordTreePaths(paths: readonly string[]): void {
    for (const raw of paths) {
      const normalized = normalizeRepoPath(raw);
      if (normalized) {
        this.treePathSet.add(normalized);
      }
    }
  }

  recordFileRead(path: string, content: string): void {
    const normalized = normalizeRepoPath(path);
    if (!normalized) {
      return;
    }
    this.filesByPath.set(normalized, { path: normalized, content });
  }

  recordLanguages(languages: Record<string, number>): void {
    for (const [lang, bytes] of Object.entries(languages)) {
      const trimmed = lang.trim();
      if (trimmed && typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0) {
        this.languages[trimmed] = bytes;
      }
    }
  }

  getSnapshot(): CollectedRepoEvidence {
    return {
      languages: { ...this.languages },
      filesRead: Array.from(this.filesByPath.values()),
      treePaths: Array.from(this.treePathSet.values()),
    };
  }
}

function getExtension(baseName: string): string {
  const dotIdx = baseName.lastIndexOf(".");
  if (dotIdx <= 0) {
    return "";
  }
  return baseName.slice(dotIdx).toLowerCase();
}

export function getBlockedFileReason(rawPath: string): string | null {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return "Empty file path";
  }

  const normalized = normalizeRepoPath(trimmed);
  if (!normalized) {
    return "Invalid file path";
  }

  const segments = normalized.split("/");
  if (segments.some((seg) => seg === "" || seg === "." || seg === "..")) {
    return "Path traversal or invalid segment is not allowed";
  }

  const baseName = (segments[segments.length - 1] ?? "").toLowerCase();

  if (baseName === ".env" || baseName.startsWith(".env.")) {
    return "Environment files (.env*) are blocked for security";
  }

  if (SENSITIVE_BASENAMES.has(baseName)) {
    return "Sensitive credential file is blocked";
  }

  const ext = getExtension(baseName);
  if (SENSITIVE_FILE_EXTENSIONS.has(ext)) {
    return "Private key/certificate files are blocked";
  }

  if (EXCLUDED_LOCKFILES.has(baseName)) {
    return "Lockfiles are excluded to preserve token budget";
  }

  if (BINARY_EXTENSIONS.has(ext)) {
    return "Binary/media files are excluded";
  }

  if (segments.slice(0, -1).some((seg) => EXCLUDED_DIRECTORIES.has(seg.toLowerCase()))) {
    return "Generated/vendor directory files are excluded";
  }

  return null;
}

export function shouldIncludeTreePath(rawPath: string): boolean {
  const normalized = normalizeRepoPath(rawPath);
  if (!normalized) {
    return false;
  }

  const segments = normalized.split("/");
  if (segments.length > MAX_TREE_DEPTH) {
    return false;
  }

  if (segments.some((seg) => EXCLUDED_DIRECTORIES.has(seg.toLowerCase()))) {
    return false;
  }

  const baseName = (segments[segments.length - 1] ?? "").toLowerCase();
  if (baseName === ".env" || baseName.startsWith(".env.")) {
    return false;
  }
  if (EXCLUDED_LOCKFILES.has(baseName) || SENSITIVE_BASENAMES.has(baseName)) {
    return false;
  }

  const ext = getExtension(baseName);
  if (BINARY_EXTENSIONS.has(ext) || SENSITIVE_FILE_EXTENSIONS.has(ext)) {
    return false;
  }

  return true;
}

export function truncateFileContent(content: string, maxChars: number = MAX_FILE_CHARS): {
  content: string;
  truncated: boolean;
  originalLength: number;
} {
  const originalLength = content.length;
  if (originalLength <= maxChars) {
    return { content, truncated: false, originalLength };
  }

  const sliceLength = Math.max(0, maxChars - FILE_TRUNCATION_MARKER.length);
  return {
    content: `${content.slice(0, sliceLength)}${FILE_TRUNCATION_MARKER}`,
    truncated: true,
    originalLength,
  };
}

function getHttpStatus(error: unknown): number | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const err = error as { status?: unknown; response?: { status?: unknown } };
  if (typeof err.status === "number") {
    return err.status;
  }
  if (typeof err.response?.status === "number") {
    return err.response.status;
  }
  return null;
}

export interface CreateRepoInspectionToolsParams {
  octokit: RepoInspectorOctokit;
  evidence: EvidenceCollector;
  defaultOwner: string;
  defaultRepo: string;
  defaultBranch: string;
}

export function createRepoInspectionTools(params: CreateRepoInspectionToolsParams) {
  const { octokit, evidence, defaultOwner, defaultRepo, defaultBranch } = params;

  const get_repo_tree = tool({
    description:
      "Inspect the repository directory tree up to depth 3 (max 150 entries), excluding node_modules, .git, build outputs, lockfiles, .env files, and binaries.",
    inputSchema: z.object({
      owner: z.string().trim().min(1).optional(),
      repo: z.string().trim().min(1).optional(),
      branch: z.string().trim().min(1).optional(),
    }),
    execute: async ({ owner, repo, branch }) => {
      const targetOwner = owner || defaultOwner;
      const targetRepo = repo || defaultRepo;
      const targetBranch = branch || defaultBranch;

      const response = await octokit.git.getTree({
        owner: targetOwner,
        repo: targetRepo,
        tree_sha: targetBranch,
        recursive: "1",
      });

      const rawTree = Array.isArray(response.data.tree) ? response.data.tree : [];
      const filtered: RepoTreeEntry[] = [];

      for (const item of rawTree) {
        if (typeof item.path !== "string" || !shouldIncludeTreePath(item.path)) {
          continue;
        }
        const entryType: "blob" | "tree" = item.type === "tree" ? "tree" : "blob";
        const entry: RepoTreeEntry = {
          path: normalizeRepoPath(item.path),
          type: entryType,
        };
        if (typeof item.size === "number" && Number.isFinite(item.size)) {
          entry.size = item.size;
        }
        filtered.push(entry);
      }

      const entries = filtered.slice(0, MAX_TREE_ENTRIES);
      evidence.recordTreePaths(entries.map((entry) => entry.path));

      return {
        entries,
        truncated: filtered.length > MAX_TREE_ENTRIES || Boolean(response.data.truncated),
        totalFiltered: filtered.length,
      };
    },
  });

  const read_key_files = tool({
    description:
      "Read up to 5 high-signal text files (e.g., README.md, package.json, requirements.txt, pyproject.toml, go.mod, Cargo.toml, pom.xml, Dockerfile, main entry files). Each file is truncated at 6,000 characters. Blocks .env*, lockfiles, and binaries.",
    inputSchema: z.object({
      owner: z.string().trim().min(1).optional(),
      repo: z.string().trim().min(1).optional(),
      paths: z.array(z.string().trim().min(1)).min(1),
    }),
    execute: async ({ owner, repo, paths }) => {
      const targetOwner = owner || defaultOwner;
      const targetRepo = repo || defaultRepo;

      const dedupedPaths: string[] = [];
      const seen = new Set<string>();
      for (const rawPath of paths) {
        const normalized = normalizeRepoPath(rawPath);
        const key = normalized || rawPath.trim();
        if (key && !seen.has(key)) {
          seen.add(key);
          dedupedPaths.push(rawPath);
        }
      }

      const selectedPaths = dedupedPaths.slice(0, MAX_FILES_PER_READ);
      const skippedOverflowPaths = dedupedPaths.slice(MAX_FILES_PER_READ);

      const files = await Promise.all(
        selectedPaths.map(async (rawPath) => {
          const blockedReason = getBlockedFileReason(rawPath);
          const cleanPath = normalizeRepoPath(rawPath) || rawPath.trim();

          if (blockedReason) {
            return {
              path: cleanPath,
              status: "skipped" as const,
              reason: blockedReason,
            };
          }

          try {
            const response = await octokit.repos.getContent({
              owner: targetOwner,
              repo: targetRepo,
              path: cleanPath,
              ref: defaultBranch,
            });

            if (Array.isArray(response.data)) {
              return {
                path: cleanPath,
                status: "skipped" as const,
                reason: "Path is a directory",
              };
            }

            if (response.data.type && response.data.type !== "file") {
              return {
                path: cleanPath,
                status: "skipped" as const,
                reason: `Unsupported GitHub content type: ${response.data.type}`,
              };
            }

            const rawContent = typeof response.data.content === "string" ? response.data.content : "";
            const decoded =
              response.data.encoding === "base64"
                ? Buffer.from(rawContent.replace(/\s+/g, ""), "base64").toString("utf8")
                : rawContent;

            if (decoded.includes("\u0000")) {
              return {
                path: cleanPath,
                status: "skipped" as const,
                reason: "Binary file content detected",
              };
            }

            const { content, truncated, originalLength } = truncateFileContent(
              decoded,
              MAX_FILE_CHARS
            );
            evidence.recordFileRead(cleanPath, content);

            return {
              path: cleanPath,
              status: "ok" as const,
              content,
              truncated,
              originalLength,
            };
          } catch (error) {
            const status = getHttpStatus(error);
            if (status === 404) {
              return {
                path: cleanPath,
                status: "not_found" as const,
                reason: "File not found in repository",
              };
            }
            return {
              path: cleanPath,
              status: "error" as const,
              reason: status ? `GitHub returned HTTP ${status}` : "Failed to read file",
            };
          }
        })
      );

      return {
        files,
        skippedOverflowPaths,
      };
    },
  });

  const get_repo_languages = tool({
    description:
      "Fetch the GitHub byte-count language breakdown and percentages for the repository.",
    inputSchema: z.object({
      owner: z.string().trim().min(1).optional(),
      repo: z.string().trim().min(1).optional(),
    }),
    execute: async ({ owner, repo }) => {
      const targetOwner = owner || defaultOwner;
      const targetRepo = repo || defaultRepo;

      const response = await octokit.repos.listLanguages({
        owner: targetOwner,
        repo: targetRepo,
      });

      const raw = response.data && typeof response.data === "object" ? response.data : {};
      const sanitized: Record<string, number> = {};
      let totalBytes = 0;

      for (const [language, bytes] of Object.entries(raw)) {
        const name = language.trim();
        if (name && typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0) {
          sanitized[name] = bytes;
          totalBytes += bytes;
        }
      }

      evidence.recordLanguages(sanitized);

      const breakdown = Object.entries(sanitized)
        .sort(([, a], [, b]) => b - a)
        .map(([language, bytes]) => ({
          language,
          bytes,
          percentage: totalBytes > 0 ? Math.round((bytes / totalBytes) * 1000) / 10 : 0,
        }));

      return {
        totalBytes,
        languages: sanitized,
        breakdown,
      };
    },
  });

  const get_recent_commits = tool({
    description:
      "Fetch up to 10 recent commit messages (7-char SHA, first-line summary, ISO date) to infer active features and engineering practices.",
    inputSchema: z.object({
      owner: z.string().trim().min(1).optional(),
      repo: z.string().trim().min(1).optional(),
      limit: z.number().int().optional(),
    }),
    execute: async ({ owner, repo, limit }) => {
      const targetOwner = owner || defaultOwner;
      const targetRepo = repo || defaultRepo;
      const clampedLimit = Math.min(
        MAX_COMMITS_LIMIT,
        Math.max(MIN_COMMITS_LIMIT, typeof limit === "number" && Number.isFinite(limit) ? limit : MAX_COMMITS_LIMIT)
      );

      const response = await octokit.repos.listCommits({
        owner: targetOwner,
        repo: targetRepo,
        per_page: clampedLimit,
        sha: defaultBranch,
      });

      const rawCommits = Array.isArray(response.data) ? response.data : [];
      const commits = rawCommits.slice(0, clampedLimit).map((item) => {
        const rawMessage = typeof item.commit?.message === "string" ? item.commit.message : "";
        const firstLine = (rawMessage.split(/\r?\n/)[0] ?? "").trim();
        const message =
          firstLine.length > MAX_COMMIT_MESSAGE_CHARS
            ? `${firstLine.slice(0, MAX_COMMIT_MESSAGE_CHARS - 3)}...`
            : firstLine;

        return {
          sha: typeof item.sha === "string" ? item.sha.slice(0, 7) : "",
          message,
          date: item.commit?.author?.date ?? item.commit?.committer?.date ?? "",
        };
      });

      return {
        count: commits.length,
        commits,
      };
    },
  });

  return {
    get_repo_tree,
    read_key_files,
    get_repo_languages,
    get_recent_commits,
  };
}

export type RepoInspectionTools = ReturnType<typeof createRepoInspectionTools>;

