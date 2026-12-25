import type { AnalysisProvider } from "@prisma/client";
import { z } from "zod";
import type { AnalysisResult } from "@/agent/schemas";

export const MAX_README_MARKDOWN_LENGTH = 100_000;
export const MAX_REPO_ID_LENGTH = 120;

export const readmeUpdateInputSchema = z.union([
  z
    .object({
      markdownContent: z.string().max(MAX_README_MARKDOWN_LENGTH),
    })
    .strict(),
  z
    .object({
      regenerate: z.literal(true),
    })
    .strict(),
]);

export type ReadmeUpdateInput = z.infer<typeof readmeUpdateInputSchema>;

export interface ReadmeCompleteness {
  badges: boolean;
  overview: boolean;
  techStack: boolean;
  installation: boolean;
  usage: boolean;
  completedCount: number;
  totalCount: 5;
  hasBalancedCodeFences: boolean;
  hasValidGfmTables: boolean;
}

export interface ReadmeRepositorySummary {
  id: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  description: string | null;
  primaryLanguage: string | null;
  hasAnalysis: boolean;
  providerUsed: AnalysisProvider | null;
  hasSavedDraft: boolean;
}

export interface SerializedReadmeDraft {
  id: string;
  repositoryId: string;
  userId: string;
  sourceAnalysisId: string | null;
  markdownContent: string;
  updatedAt: string;
}

export interface ReadmeSourceAnalysisSummary {
  id: string;
  providerUsed: AnalysisProvider;
  commitSha: string;
  evidenceFiles: string[];
  confidenceScore: number;
  createdAt: string;
}

export interface ReadmeDraftResult {
  draft: SerializedReadmeDraft;
  repository: {
    id: string;
    name: string;
    fullName: string;
    htmlUrl: string;
    defaultBranch: string;
    description: string | null;
    primaryLanguage: string | null;
  };
  sourceAnalysis: ReadmeSourceAnalysisSummary | null;
  completeness: ReadmeCompleteness;
}

export interface RenderPolishedReadmeParams {
  repository: {
    name: string;
    fullName: string;
    htmlUrl: string;
    defaultBranch: string;
    description: string | null;
    primaryLanguage: string | null;
  };
  analysis?: AnalysisResult | null;
}

const BADGE_COLOR_BY_TECH: Record<string, string> = {
  typescript: "3178C6",
  javascript: "F7DF1E",
  python: "3776AB",
  go: "00ADD8",
  rust: "000000",
  java: "EA2D2E",
  kotlin: "7F52FF",
  "c#": "512BD4",
  "c++": "00599C",
  "next.js": "0F172A",
  react: "0284C7",
  "tailwind css": "06B6D4",
  "node.js": "339933",
  fastapi: "009688",
  django: "092E20",
  flask: "0F172A",
  "spring boot": "6DB33F",
  nestjs: "E0234E",
  postgresql: "10B981",
  mysql: "4479A1",
  mongodb: "47A248",
  redis: "DC382D",
  prisma: "2D3748",
  docker: "2496ED",
  kubernetes: "326CE5",
  "github actions": "2088FF",
};

const HEX_COLOR_PATTERN = /^[0-9a-fA-F]{6}$/;
const IGNORED_TECH_LABELS = new Set(["source code", "unknown", "none", "n/a"]);

const TECH_LAYERS: ReadonlyArray<{ layer: string; keywords: readonly string[] }> = [
  {
    layer: "Language",
    keywords: [
      "typescript",
      "javascript",
      "python",
      "go",
      "golang",
      "rust",
      "java",
      "kotlin",
      "c#",
      "csharp",
      "c++",
      "cpp",
      "c",
      "ruby",
      "php",
      "swift",
      "dart",
      "sql",
      "html",
      "css",
      "shell",
      "bash",
      "scala",
      "elixir",
    ],
  },
  {
    layer: "Frontend",
    keywords: [
      "next.js",
      "nextjs",
      "react",
      "vue.js",
      "vue",
      "nuxt",
      "angular",
      "svelte",
      "sveltekit",
      "tailwind css",
      "tailwindcss",
      "flutter",
      "react native",
      "redux",
      "zustand",
      "lucide react",
      "react markdown",
      "react pdf",
    ],
  },
  {
    layer: "Backend",
    keywords: [
      "node.js",
      "nodejs",
      "express.js",
      "express",
      "nestjs",
      "fastify",
      "hono",
      "fastapi",
      "django",
      "flask",
      "spring boot",
      "gin",
      "fiber",
      "axum",
      "tokio",
      "auth.js",
      "nextauth",
      "zod",
      "graphql",
      "socket.io",
      "trpc",
      "vercel ai sdk",
      "google gemini api",
      "groq api",
      "openai api",
      "octokit",
      "asp.net",
    ],
  },
  {
    layer: "Database",
    keywords: [
      "postgresql",
      "postgres",
      "mysql",
      "mariadb",
      "sqlite",
      "mongodb",
      "redis",
      "prisma",
      "drizzle orm",
      "typeorm",
      "sequelize",
      "sqlalchemy",
      "supabase",
      "firebase",
      "neon",
    ],
  },
  {
    layer: "DevOps & Tools",
    keywords: [
      "docker",
      "docker compose",
      "kubernetes",
      "github actions",
      "ci/cd",
      "linux",
      "nginx",
      "aws",
      "gcp",
      "azure",
      "vercel",
      "render",
      "cloudflare",
      "terraform",
      "sentry",
      "git",
      "vitest",
      "jest",
      "junit",
      "pytest",
      "playwright",
      "eslint",
      "prettier",
      "vite",
      "maven",
      "gradle",
    ],
  },
];

function dedupeStrings(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = raw.replace(/[\r\n]+/g, " ").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function sanitizeAltText(label: string): string {
  const cleaned = label
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[[\]\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Badge";
}

/**
 * Builds a valid Shields.io static badge URL with proper escaping:
 * `-` -> `--`, `_` -> `__`, followed by `encodeURIComponent` so special characters
 * (`C++`, `C#`, `Next.js`, `Node.js`, `CI/CD`, spaces, `#`, `%`, `?`) always render.
 */
export function buildShieldsBadgeUrl(label: string, color?: string): string {
  const cleanedLabel = label.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim() || "Project";
  const shieldsEscaped = cleanedLabel.replace(/-/g, "--").replace(/_/g, "__");
  const encodedLabel = encodeURIComponent(shieldsEscaped);

  const rawColor = color?.trim().replace(/^#/, "");
  const fallbackColor = BADGE_COLOR_BY_TECH[cleanedLabel.toLowerCase()] ?? "4F46E5";
  const safeColor = rawColor && HEX_COLOR_PATTERN.test(rawColor) ? rawColor : fallbackColor;

  return `https://img.shields.io/badge/${encodedLabel}-${safeColor}?style=flat-square`;
}

export function formatShieldsBadgeMarkdown(label: string, color?: string): string {
  const alt = sanitizeAltText(label);
  const url = buildShieldsBadgeUrl(label, color);
  return `![${alt}](${url})`;
}

/**
 * Escapes literal pipe characters and collapses newlines so a value can never
 * break a GitHub-Flavored Markdown table row.
 */
export function escapeMarkdownTableCell(value: string): string {
  const cleaned = value
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) {
    return "—";
  }
  // Escape backslashes first, then pipes, so literal `\|` becomes `\\\|` and stays in one GFM cell.
  return cleaned.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
}

/**
 * Wraps code inside a Markdown code fence guaranteed to have strictly more
 * backticks than any contiguous backtick run inside `code`.
 */
export function wrapCodeFence(code: string, lang = ""): string {
  const safeLang = lang.replace(/[^a-zA-Z0-9_-]/g, "");
  const normalizedCode = code.replace(/\r\n/g, "\n").trim();

  let maxBackticks = 0;
  const matches = normalizedCode.match(/`+/g);
  if (matches) {
    for (const run of matches) {
      if (run.length > maxBackticks) {
        maxBackticks = run.length;
      }
    }
  }

  const fence = "`".repeat(Math.max(3, maxBackticks + 1));
  return `${fence}${safeLang}\n${normalizedCode}\n${fence}`;
}

function toSafeRepoHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function humanizeRepoName(name: string): string {
  const cleaned = name
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "GitHub Repository";
  return cleaned
    .split(" ")
    .map((word) => (word.length > 0 ? `${word[0]!.toUpperCase()}${word.slice(1)}` : ""))
    .join(" ");
}

function categorizeTechStackForTable(
  techStack: readonly string[],
  primaryLanguage: string | null
): Array<{ layer: string; technologies: string[] }> {
  const cleaned = dedupeStrings(techStack).filter(
    (item) => !IGNORED_TECH_LABELS.has(item.toLowerCase())
  );

  const buckets = new Map<string, string[]>();
  const layerOrder = [
    "Language",
    "Frontend",
    "Backend",
    "Database",
    "DevOps & Tools",
    "Libraries & Core",
  ];

  for (const item of cleaned) {
    const lower = item.toLowerCase();
    let matchedLayer = "Libraries & Core";
    for (const def of TECH_LAYERS) {
      if (def.keywords.includes(lower)) {
        matchedLayer = def.layer;
        break;
      }
    }
    const existing = buckets.get(matchedLayer) ?? [];
    existing.push(item);
    buckets.set(matchedLayer, existing);
  }

  const rows: Array<{ layer: string; technologies: string[] }> = [];
  for (const layer of layerOrder) {
    const list = buckets.get(layer);
    if (list && list.length > 0) {
      rows.push({ layer, technologies: list });
    }
  }

  if (rows.length === 0) {
    rows.push({
      layer: "Language",
      technologies: [primaryLanguage?.trim() || "See repository source"],
    });
  }

  return rows;
}

interface TreeNode {
  name: string;
  children: Map<string, TreeNode>;
}

function buildProjectStructureTree(repoName: string, evidenceFiles: readonly string[]): string {
  const rootName = repoName.replace(/[\r\n/\\]+/g, "").trim() || "repository";
  const realPaths = dedupeStrings(evidenceFiles)
    .filter((entry) => !entry.startsWith("github:") && !entry.includes("://"))
    .map((entry) =>
      entry
        .replace(/\\/g, "/")
        .replace(/^\/+|\/+$/g, "")
        .split("/")
        .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..")
    )
    .filter((segments) => segments.length > 0)
    .slice(0, 20);

  if (realPaths.length === 0) {
    return `${rootName}/\n└── README.md`;
  }

  const root: TreeNode = { name: rootName, children: new Map() };
  for (const segments of realPaths) {
    let cursor = root;
    for (const segment of segments) {
      let child = cursor.children.get(segment);
      if (!child) {
        child = { name: segment, children: new Map() };
        cursor.children.set(segment, child);
      }
      cursor = child;
    }
  }

  const lines: string[] = [`${root.name}/`];
  const renderChildren = (node: TreeNode, prefix: string) => {
    const entries = [...node.children.values()].sort((a, b) => {
      const aIsDir = a.children.size > 0;
      const bIsDir = b.children.size > 0;
      if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    entries.forEach((child, idx) => {
      const isLast = idx === entries.length - 1;
      const connector = isLast ? "└── " : "├── ";
      const suffix = child.children.size > 0 ? "/" : "";
      lines.push(`${prefix}${connector}${child.name}${suffix}`);
      if (child.children.size > 0) {
        renderChildren(child, `${prefix}${isLast ? "    " : "│   "}`);
      }
    });
  };

  renderChildren(root, "");
  return lines.join("\n");
}

export function renderPolishedReadmeMarkdown(params: RenderPolishedReadmeParams): string {
  const { repository, analysis } = params;
  const safeRepoUrl = toSafeRepoHttpUrl(repository.htmlUrl);
  const cloneUrl = safeRepoUrl
    ? `${safeRepoUrl.replace(/\/+$/, "")}.git`
    : `https://github.com/${repository.fullName}.git`;

  if (!analysis) {
    const title = humanizeRepoName(repository.name);
    const language = repository.primaryLanguage?.trim() || null;
    const badgeLabels = language ? [language, "GitHub"] : ["GitHub", "Open Source"];
    const badgesLine = badgeLabels.map((label) => formatShieldsBadgeMarkdown(label)).join(" ");
    const summary =
      repository.description?.trim() ||
      `${title} — public repository maintained at ${repository.fullName}.`;
    const techRows = categorizeTechStackForTable(language ? [language] : [], language);
    const tableLines = [
      "| Layer | Technology |",
      "| :--- | :--- |",
      ...techRows.map(
        (row) =>
          `| ${escapeMarkdownTableCell(row.layer)} | ${escapeMarkdownTableCell(row.technologies.join(", "))} |`
      ),
    ];
    const installBlock = wrapCodeFence(
      `git clone ${cloneUrl}\ncd ${repository.name || "project"}`,
      "bash"
    );
    const usageBlock = wrapCodeFence(
      `# Inspect the repository files and follow project scripts\nls -la`,
      "bash"
    );
    const structureBlock = wrapCodeFence(buildProjectStructureTree(repository.name, []), "text");
    const repoLink = safeRepoUrl
      ? `[${repository.fullName}](${safeRepoUrl})`
      : `\`${repository.fullName}\``;

    return [
      `# ${title}`,
      "",
      badgesLine,
      "",
      summary,
      "",
      "## Overview",
      "",
      `${summary} Default branch: \`${repository.defaultBranch || "main"}\`.`,
      "",
      "## Key Features",
      "",
      `- Source repository hosted at ${repoLink}`,
      language
        ? `- Built primarily with ${language}`
        : "- Modular source layout ready for documentation",
      "- Ready for AI-assisted analysis and customization in GitFolio AI",
      "",
      "## Tech Stack",
      "",
      ...tableLines,
      "",
      "## Project Structure",
      "",
      structureBlock,
      "",
      "## Getting Started",
      "",
      "### Prerequisites",
      "",
      "- Git installed locally",
      ...(language ? [`- ${language} runtime / toolchain`] : []),
      "",
      "### Installation",
      "",
      installBlock,
      "",
      "## Usage",
      "",
      usageBlock,
      "",
      "## License",
      "",
      `Distributed under the MIT License. See \`LICENSE\` in ${repoLink} for details.`,
      "",
    ].join("\n");
  }

  const badgeCandidates = dedupeStrings([
    ...analysis.readmeDraft.badges,
    ...analysis.techStack,
  ]).filter((item) => !IGNORED_TECH_LABELS.has(item.toLowerCase()));
  const finalBadges = (
    badgeCandidates.length > 0 ? badgeCandidates : [repository.primaryLanguage || "Project"]
  ).slice(0, 8);
  const badgesLine = finalBadges.map((label) => formatShieldsBadgeMarkdown(label)).join(" ");

  const techRows = categorizeTechStackForTable(analysis.techStack, repository.primaryLanguage);
  const tableLines = [
    "| Layer | Technology |",
    "| :--- | :--- |",
    ...techRows.map(
      (row) =>
        `| ${escapeMarkdownTableCell(row.layer)} | ${escapeMarkdownTableCell(row.technologies.join(", "))} |`
    ),
  ];

  const structureBlock = wrapCodeFence(
    buildProjectStructureTree(repository.name, analysis.evidenceFiles),
    "text"
  );

  const prerequisites =
    analysis.readmeDraft.prerequisites.length > 0
      ? analysis.readmeDraft.prerequisites
      : ["Git installed locally"];

  const installationCommands =
    analysis.readmeDraft.installationSteps.length > 0
      ? analysis.readmeDraft.installationSteps.join("\n")
      : `git clone ${cloneUrl}\ncd ${repository.name || "project"}`;
  const installBlock = wrapCodeFence(installationCommands, "bash");
  const usageBlock = wrapCodeFence(analysis.readmeDraft.usageExample, "bash");

  const repoLink = safeRepoUrl
    ? `[${repository.fullName}](${safeRepoUrl})`
    : `\`${repository.fullName}\``;

  const featuresLines = analysis.readmeDraft.features.map(
    (feature) => `- ${feature.replace(/[\r\n]+/g, " ").trim()}`
  );

  return [
    `# ${analysis.projectTitle.replace(/[\r\n]+/g, " ").trim()}`,
    "",
    badgesLine,
    "",
    analysis.oneLineSummary.replace(/[\r\n]+/g, " ").trim(),
    "",
    "## Overview",
    "",
    analysis.problemSolved.trim(),
    "",
    `**Architecture:** ${analysis.architectureSummary.trim()}`,
    "",
    "## Key Features",
    "",
    ...featuresLines,
    "",
    "## Tech Stack",
    "",
    ...tableLines,
    "",
    "## Project Structure",
    "",
    structureBlock,
    "",
    "## Getting Started",
    "",
    "### Prerequisites",
    "",
    ...prerequisites.map((prereq) => `- ${prereq.replace(/[\r\n]+/g, " ").trim()}`),
    "",
    "### Installation",
    "",
    installBlock,
    "",
    "## Usage",
    "",
    usageBlock,
    "",
    "## License",
    "",
    `Distributed under the MIT License. See \`LICENSE\` in ${repoLink} for details.`,
    "",
  ].join("\n");
}

function isEscapedByBackslashes(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function countTableRowCells(line: string): number {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|") && !isEscapedByBackslashes(trimmed, trimmed.length - 1)) {
    trimmed = trimmed.slice(0, -1);
  }
  let count = 1;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === "|" && !isEscapedByBackslashes(trimmed, i)) {
      count += 1;
    }
  }
  return count;
}

const GFM_TABLE_SEPARATOR_PATTERN = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;

/**
 * Strips fenced code blocks and validates code-fence balance and GFM table column
 * parity using backslash-aware pipe counting (prevents BUG-06-01 regressions).
 */
export function validateGfmTablesAndFences(markdown: string): {
  nonFenceLines: string[];
  hasBalancedCodeFences: boolean;
  hasValidGfmTables: boolean;
} {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");

  let inFence = false;
  let fenceChar = "";
  let fenceLength = 0;

  const nonFenceLines: string[] = [];

  for (const line of lines) {
    const openMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (!inFence && openMatch) {
      const marker = openMatch[1]!;
      const rest = line.slice(openMatch[0].length);
      if (marker[0] === "`" && rest.includes("`")) {
        nonFenceLines.push(line);
        continue;
      }
      inFence = true;
      fenceChar = marker[0]!;
      fenceLength = marker.length;
      continue;
    }

    if (inFence) {
      const trimmed = line.trim();
      if (trimmed.length >= fenceLength && trimmed.split("").every((ch) => ch === fenceChar)) {
        inFence = false;
        fenceChar = "";
        fenceLength = 0;
      }
      continue;
    }

    nonFenceLines.push(line);
  }

  const hasBalancedCodeFences = !inFence;

  let hasValidGfmTables = true;
  for (let i = 0; i < nonFenceLines.length; i += 1) {
    const line = nonFenceLines[i]!;
    if (GFM_TABLE_SEPARATOR_PATTERN.test(line)) {
      const headerLine = i > 0 ? nonFenceLines[i - 1]! : "";
      if (!headerLine.includes("|")) {
        hasValidGfmTables = false;
        break;
      }
      const expectedCols = countTableRowCells(headerLine);
      const separatorCols = countTableRowCells(line);
      if (expectedCols < 2 || expectedCols !== separatorCols) {
        hasValidGfmTables = false;
        break;
      }

      let rowIdx = i + 1;
      while (rowIdx < nonFenceLines.length) {
        const rowLine = nonFenceLines[rowIdx]!;
        if (rowLine.trim() === "" || !rowLine.includes("|")) {
          break;
        }
        if (countTableRowCells(rowLine) !== expectedCols) {
          hasValidGfmTables = false;
          break;
        }
        rowIdx += 1;
      }
      if (!hasValidGfmTables) {
        break;
      }
      i = rowIdx - 1;
    }
  }

  return {
    nonFenceLines,
    hasBalancedCodeFences,
    hasValidGfmTables,
  };
}

/**
 * Pure Markdown completeness & syntax evaluator used by both the live UI pills
 * and automated FR-06 quality checks. Ignores headings/tables inside code fences.
 */
export function evaluateReadmeCompleteness(markdown: string): ReadmeCompleteness {
  const { nonFenceLines, hasBalancedCodeFences, hasValidGfmTables } =
    validateGfmTablesAndFences(markdown);

  let badges = false;
  let overview = false;
  let techStack = false;
  let installation = false;
  let usage = false;

  for (const line of nonFenceLines) {
    if (!badges && /!\[[^\]]*\]\(https?:\/\/[^)\s]+\)/i.test(line)) {
      badges = true;
    }
    if (
      !overview &&
      /^#{2,3}\s+(overview|about|summary|introduction|key\s+features|features)\b/i.test(line)
    ) {
      overview = true;
    }
    if (
      !techStack &&
      /^#{2,3}\s+(tech\s*stack|technologies|built\s+with|stack|architecture)\b/i.test(line)
    ) {
      techStack = true;
    }
    if (
      !installation &&
      /^#{2,3}\s+(getting\s+started|installation|install|setup|quick\s*start|prerequisites)\b/i.test(
        line
      )
    ) {
      installation = true;
    }
    if (
      !usage &&
      /^#{2,3}\s+(usage|examples?|running|how\s+to\s+use|commands?|development)\b/i.test(line)
    ) {
      usage = true;
    }
  }

  const completedCount =
    Number(badges) +
    Number(overview) +
    Number(techStack) +
    Number(installation) +
    Number(usage);

  return {
    badges,
    overview,
    techStack,
    installation,
    usage,
    completedCount,
    totalCount: 5,
    hasBalancedCodeFences,
    hasValidGfmTables,
  };
}

