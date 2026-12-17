import { normalizeToken } from "@/agent/schemas";

export type BenchmarkCategory = "TypeScript/JS" | "Python" | "Java" | "Go/Rust/Docker";

export interface BenchmarkDatasetEntry {
  id: string;
  owner: string;
  repo: string;
  fullName: string;
  category: BenchmarkCategory;
  hasReadme: boolean;
  defaultBranch: string;
  groundTruthTech: string[];
  groundTruthEvidence: string[];
  notes: string;
}

export interface TechStackMetrics {
  predictedCount: number;
  groundTruthCount: number;
  matched: string[];
  hallucinated: string[];
  missing: string[];
  precisionPct: number;
  recallPct: number;
  hallucinationRatePct: number;
}

export type BenchmarkProviderOutcome = "GEMINI" | "GROQ" | "RULE_FALLBACK" | "FAILED";

export interface RepoBenchmarkResult {
  id: string;
  fullName: string;
  category: BenchmarkCategory;
  hasReadme: boolean;
  defaultBranch: string;
  commitSha: string;
  providerUsed: BenchmarkProviderOutcome;
  modelId: string | null;
  fallbackTriggered: boolean;
  fallbackReasons: string[];
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  toolCallsCount: number;
  ungroundedFilteredCount: number;
  schemaValid: boolean;
  readmeCompletenessPct: number;
  readmeSectionsCompleted: number;
  readmeSectionsTotal: number;
  hasBalancedCodeFences: boolean;
  hasValidGfmTables: boolean;
  groundTruthTech: string[];
  predictedTech: string[];
  techMetrics: TechStackMetrics;
  oneLineSummary: string;
  cvHighlights: string[];
  evidenceFiles: string[];
  confidenceScore: number | null;
  errorMessage?: string;
}

export interface PdfBenchmarkCheck {
  profileId: string;
  profileName: string;
  repoIds: string[];
  sizeBytes: number;
  latencyMs: number;
  hasPdfMagicHeader: boolean;
  withinSizeLimit: boolean;
  withinLatencyLimit: boolean;
  pdftotextPassed: boolean;
  extractedTextLength: number;
  pageCount: number | null;
  expectedMarkersFound: boolean;
  passed: boolean;
  errorMessage?: string;
}

export interface SrsGateStatus {
  target: string;
  observed: number | null;
  unit: string;
  passed: boolean;
}

export interface BenchmarkSummary {
  totalRepos: number;
  llmRunCount: number;
  avgPrecisionPct: number;
  medianPrecisionPct: number;
  avgRecallPct: number;
  avgHallucinationRatePct: number;
  zodValidityPct: number;
  avgReadmeCompletenessPct: number;
  avgTotalTokens: number | null;
  avgLatencyMs: number | null;
  medianLatencyMs: number | null;
  p95LatencyMs: number | null;
  providerBreakdown: {
    GEMINI: number;
    GROQ: number;
    RULE_FALLBACK: number;
    FAILED: number;
  };
  totalUngroundedFilteredCount: number;
  atsPdfTotal: number;
  atsPdfPassed: number;
  atsPdfPassRatePct: number;
  srsGateEvaluation: {
    techStackPrecision: SrsGateStatus;
    hallucinationRate: SrsGateStatus;
    zodValidity: SrsGateStatus;
    readmeCompleteness: SrsGateStatus;
    avgTotalTokens: SrsGateStatus;
    p95LatencyMs: SrsGateStatus;
    avgLatencyMs: SrsGateStatus;
    atsPdfReadability: SrsGateStatus;
  };
}

export const SRS_BENCHMARK_THRESHOLDS = {
  minPrecisionPct: 85,
  maxHallucinationRatePct: 5,
  minZodValidityPct: 98,
  minReadmeCompletenessPct: 80,
  maxAvgTotalTokens: 3000,
  maxP95LatencyMs: 15_000,
  maxAvgLatencyMs: 15_000,
  minAtsPdfPassRatePct: 100,
} as const;

/**
 * Exact canonical alias table aligned strictly with src/agent/schemas.ts TECH_DEFINITIONS
 * plus manifest dependency names observed in benchmark-dataset.json.
 * No substring matching is ever performed.
 */
const CANONICAL_ALIAS_MAP: ReadonlyMap<string, string> = new Map<string, string>([
  // Languages & runtimes
  ["ts", "typescript"],
  ["tsx", "typescript"],
  ["js", "javascript"],
  ["jsx", "javascript"],
  ["ecmascript", "javascript"],
  ["es6", "javascript"],
  ["node", "node.js"],
  ["nodejs", "node.js"],
  ["python3", "python"],
  ["py", "python"],
  ["golang", "go"],
  ["rustlang", "rust"],
  ["jdk", "java"],
  ["openjdk", "java"],
  ["jvm", "java"],
  ["kt", "kotlin"],
  ["csharp", "c#"],
  ["dotnet", "c#"],
  [".net", "c#"],
  ["cpp", "c++"],
  ["rb", "ruby"],
  ["html5", "html"],
  ["css3", "css"],
  ["scss", "css"],
  ["sass", "css"],
  ["bash", "shell"],
  ["sh", "shell"],
  ["zsh", "shell"],

  // JS / TS ecosystem
  ["next", "next.js"],
  ["nextjs", "next.js"],
  ["reactjs", "react"],
  ["react.js", "react"],
  ["react-dom", "react"],
  ["vue", "vue.js"],
  ["vuejs", "vue.js"],
  ["nuxtjs", "nuxt"],
  ["nuxt.js", "nuxt"],
  ["express", "express.js"],
  ["expressjs", "express.js"],
  ["nest.js", "nestjs"],
  ["@nestjs/core", "nestjs"],
  ["@nestjs/common", "nestjs"],
  ["tailwindcss", "tailwind css"],
  ["tailwind", "tailwind css"],
  ["@prisma/client", "prisma"],
  ["prisma orm", "prisma"],
  ["drizzle", "drizzle orm"],
  ["drizzle-orm", "drizzle orm"],
  ["@playwright/test", "playwright"],
  ["playwright-core", "playwright"],
  ["next-auth", "auth.js"],
  ["authjs", "auth.js"],
  ["nextauth", "auth.js"],
  ["lucide", "lucide react"],
  ["lucide-react", "lucide react"],
  ["ai sdk", "vercel ai sdk"],
  ["@ai-sdk/google", "google gemini api"],
  ["@google/generative-ai", "google gemini api"],
  ["gemini", "google gemini api"],
  ["google gemini", "google gemini api"],
  ["@ai-sdk/groq", "groq api"],
  ["groq-sdk", "groq api"],
  ["groq", "groq api"],
  ["@octokit/rest", "octokit"],
  ["@react-pdf/renderer", "react pdf"],
  ["react-pdf", "react pdf"],
  ["react-markdown", "react markdown"],
  ["remark-gfm", "react markdown"],
  ["socketio", "socket.io"],
  ["socket.io-client", "socket.io"],
  ["eslint-config-next", "eslint"],
  ["class-variance-authority", "shadcn/ui"],
  ["tailwind-merge", "shadcn/ui"],

  // Python ecosystem
  ["djangorestframework", "django rest framework"],
  ["drf", "django rest framework"],
  ["sklearn", "scikit-learn"],
  ["torch", "pytorch"],
  ["flask-sqlalchemy", "sqlalchemy"],

  // Java ecosystem
  ["springboot", "spring boot"],
  ["spring-boot-starter", "spring boot"],
  ["spring-boot-starter-web", "spring boot"],
  ["spring-boot-starter-parent", "spring boot"],
  ["spring-boot-starter-data-jpa", "spring data jpa"],
  ["hibernate", "spring data jpa"],
  ["jpa", "spring data jpa"],
  ["pom.xml", "maven"],
  ["build.gradle", "gradle"],
  ["junit-jupiter", "junit"],
  ["springdoc", "springdoc openapi"],
  ["springdoc-openapi", "springdoc openapi"],
  ["springdoc-openapi-starter-webmvc-ui", "springdoc openapi"],
  ["h2 database", "h2"],
  ["h2database", "h2"],

  // Go / Rust / Auth tokens
  ["github.com/gin-gonic/gin", "gin"],
  ["gorm.io/gorm", "gorm"],
  ["jjwt", "jwt"],
  ["jjwt-api", "jwt"],
  ["pyjwt", "jwt"],
  ["jsonwebtoken", "jwt"],
  ["json web token", "jwt"],
  ["json web tokens", "jwt"],

  // Databases & Infrastructure
  ["postgres", "postgresql"],
  ["pg", "postgresql"],
  ["psycopg2", "postgresql"],
  ["psycopg2-binary", "postgresql"],
  ["asyncpg", "postgresql"],
  ["mysql2", "mysql"],
  ["mysql-connector-j", "mysql"],
  ["mysql-connector-java", "mysql"],
  ["pymysql", "mysql"],
  ["sqlite3", "sqlite"],
  ["better-sqlite3", "sqlite"],
  ["mongoose", "mongodb"],
  ["pymongo", "mongodb"],
  ["ioredis", "redis"],
  ["dockerfile", "docker"],
  ["docker compose", "docker"],
  ["docker-compose", "docker"],
  ["k8s", "kubernetes"],
]);

/**
 * Strips trailing version / parenthetical qualifiers identically to src/agent/schemas.ts.
 */
export function stripTechVersionSuffix(value: string): string {
  return value
    .trim()
    .replace(/\s*\([^)]*\)$/, "")
    .replace(/\s+v?\d+(?:\.(?:\d+|x|\*))*(?:-[a-z0-9.]+)?(?:\s+(?:lts|beta|alpha|rc\d*))?$/i, "")
    .replace(/\s+lts$/i, "")
    .trim();
}

/**
 * Normalizes a tech token consistently with production grounding (exact canonical map only).
 */
export function normalizeTechForEvaluation(raw: string): string {
  const stripped = stripTechVersionSuffix(raw);
  const normalized = normalizeToken(stripped);
  if (!normalized) {
    return "";
  }
  return CANONICAL_ALIAS_MAP.get(normalized) ?? normalized;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 100) / 100;
}

function computeMean(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const total = values.reduce((acc, item) => acc + item, 0);
  return round2(total / values.length);
}

export function computeMedian(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return round2(sorted[mid]!);
  }
  return round2((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/**
 * Nearest-rank percentile (p in 0..100). Returns 0 for empty input.
 */
export function computePercentile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const clampedP = Math.max(0, Math.min(100, p));
  const sorted = [...values].sort((a, b) => a - b);
  if (clampedP === 0) {
    return round2(sorted[0]!);
  }
  const rank = Math.ceil((clampedP / 100) * sorted.length);
  const index = Math.max(0, Math.min(sorted.length - 1, rank - 1));
  return round2(sorted[index]!);
}

/**
 * Computes exact, deduplicated precision, recall, and hallucination rate
 * comparing predicted techStack[] against curated groundTruthTech[].
 */
export function computeTechStackMetrics(
  predictedTech: readonly string[],
  groundTruthTech: readonly string[]
): TechStackMetrics {
  const predMap = new Map<string, string>();
  for (const raw of predictedTech) {
    const label = raw.trim();
    const norm = normalizeTechForEvaluation(label);
    if (norm && !predMap.has(norm)) {
      predMap.set(norm, label);
    }
  }

  const gtMap = new Map<string, string>();
  for (const raw of groundTruthTech) {
    const label = raw.trim();
    const norm = normalizeTechForEvaluation(label);
    if (norm && !gtMap.has(norm)) {
      gtMap.set(norm, label);
    }
  }

  const matched: string[] = [];
  const hallucinated: string[] = [];
  for (const [norm, label] of predMap.entries()) {
    if (gtMap.has(norm)) {
      matched.push(label);
    } else {
      hallucinated.push(label);
    }
  }

  const missing: string[] = [];
  for (const [norm, label] of gtMap.entries()) {
    if (!predMap.has(norm)) {
      missing.push(label);
    }
  }

  const predictedCount = predMap.size;
  const groundTruthCount = gtMap.size;

  const precisionPct =
    predictedCount === 0 ? 0 : round2((matched.length / predictedCount) * 100);
  const recallPct =
    groundTruthCount === 0 ? 0 : round2((matched.length / groundTruthCount) * 100);
  const hallucinationRatePct =
    predictedCount === 0 ? 0 : round2((hallucinated.length / predictedCount) * 100);

  return {
    predictedCount,
    groundTruthCount,
    matched,
    hallucinated,
    missing,
    precisionPct,
    recallPct,
    hallucinationRatePct,
  };
}

/**
 * Aggregates macro benchmark statistics and evaluates every SRS §6 / NFR-01 / NFR-02 gate.
 */
export function aggregateBenchmarkSummary(
  results: readonly RepoBenchmarkResult[],
  pdfChecks: readonly PdfBenchmarkCheck[]
): BenchmarkSummary {
  const totalRepos = results.length;

  const providerBreakdown = {
    GEMINI: 0,
    GROQ: 0,
    RULE_FALLBACK: 0,
    FAILED: 0,
  };

  for (const item of results) {
    providerBreakdown[item.providerUsed] += 1;
  }

  const precisions = results.map((r) => r.techMetrics.precisionPct);
  const recalls = results.map((r) => r.techMetrics.recallPct);
  const hallucinationRates = results.map((r) => r.techMetrics.hallucinationRatePct);
  const readmeScores = results.map((r) => r.readmeCompletenessPct);
  const validSchemaCount = results.filter((r) => r.schemaValid).length;

  const avgPrecisionPct = computeMean(precisions);
  const medianPrecisionPct = computeMedian(precisions);
  const avgRecallPct = computeMean(recalls);
  const avgHallucinationRatePct = computeMean(hallucinationRates);
  const zodValidityPct =
    totalRepos === 0 ? 0 : round2((validSchemaCount / totalRepos) * 100);
  const avgReadmeCompletenessPct = computeMean(readmeScores);

  const totalUngroundedFilteredCount = results.reduce(
    (sum, item) => sum + (Number.isFinite(item.ungroundedFilteredCount) ? item.ungroundedFilteredCount : 0),
    0
  );

  // LLM-only runs exclude RULE_FALLBACK and FAILED
  const llmRuns = results.filter(
    (r) => r.providerUsed === "GEMINI" || r.providerUsed === "GROQ"
  );
  const llmRunCount = llmRuns.length;

  const llmTokens = llmRuns.map((r) => r.totalTokens);
  const llmLatencies = llmRuns.map((r) => r.latencyMs);

  const avgTotalTokens = llmRunCount === 0 ? null : computeMean(llmTokens);
  const avgLatencyMs = llmRunCount === 0 ? null : computeMean(llmLatencies);
  const medianLatencyMs = llmRunCount === 0 ? null : computeMedian(llmLatencies);
  const p95LatencyMs = llmRunCount === 0 ? null : computePercentile(llmLatencies, 95);

  const atsPdfTotal = pdfChecks.length;
  const atsPdfPassed = pdfChecks.filter((c) => c.passed).length;
  const atsPdfPassRatePct =
    atsPdfTotal === 0 ? 0 : round2((atsPdfPassed / atsPdfTotal) * 100);

  return {
    totalRepos,
    llmRunCount,
    avgPrecisionPct,
    medianPrecisionPct,
    avgRecallPct,
    avgHallucinationRatePct,
    zodValidityPct,
    avgReadmeCompletenessPct,
    avgTotalTokens,
    avgLatencyMs,
    medianLatencyMs,
    p95LatencyMs,
    providerBreakdown,
    totalUngroundedFilteredCount,
    atsPdfTotal,
    atsPdfPassed,
    atsPdfPassRatePct,
    srsGateEvaluation: {
      techStackPrecision: {
        target: `>= ${SRS_BENCHMARK_THRESHOLDS.minPrecisionPct}%`,
        observed: totalRepos === 0 ? null : avgPrecisionPct,
        unit: "%",
        passed: totalRepos > 0 && avgPrecisionPct >= SRS_BENCHMARK_THRESHOLDS.minPrecisionPct,
      },
      hallucinationRate: {
        target: `<= ${SRS_BENCHMARK_THRESHOLDS.maxHallucinationRatePct}%`,
        observed: totalRepos === 0 ? null : avgHallucinationRatePct,
        unit: "%",
        passed:
          totalRepos > 0 &&
          avgHallucinationRatePct <= SRS_BENCHMARK_THRESHOLDS.maxHallucinationRatePct,
      },
      zodValidity: {
        target: `>= ${SRS_BENCHMARK_THRESHOLDS.minZodValidityPct}%`,
        observed: totalRepos === 0 ? null : zodValidityPct,
        unit: "%",
        passed: totalRepos > 0 && zodValidityPct >= SRS_BENCHMARK_THRESHOLDS.minZodValidityPct,
      },
      readmeCompleteness: {
        target: `>= ${SRS_BENCHMARK_THRESHOLDS.minReadmeCompletenessPct}%`,
        observed: totalRepos === 0 ? null : avgReadmeCompletenessPct,
        unit: "%",
        passed:
          totalRepos > 0 &&
          avgReadmeCompletenessPct >= SRS_BENCHMARK_THRESHOLDS.minReadmeCompletenessPct,
      },
      avgTotalTokens: {
        target: `<= ${SRS_BENCHMARK_THRESHOLDS.maxAvgTotalTokens} tokens`,
        observed: avgTotalTokens,
        unit: "tokens",
        passed:
          llmRunCount > 0 &&
          avgTotalTokens !== null &&
          avgTotalTokens <= SRS_BENCHMARK_THRESHOLDS.maxAvgTotalTokens,
      },
      p95LatencyMs: {
        target: `<= ${SRS_BENCHMARK_THRESHOLDS.maxP95LatencyMs} ms (p95)`,
        observed: p95LatencyMs,
        unit: "ms",
        passed:
          llmRunCount > 0 &&
          p95LatencyMs !== null &&
          p95LatencyMs <= SRS_BENCHMARK_THRESHOLDS.maxP95LatencyMs,
      },
      avgLatencyMs: {
        target: `<= ${SRS_BENCHMARK_THRESHOLDS.maxP95LatencyMs} ms (p95)`,
        observed: p95LatencyMs,
        unit: "ms",
        passed:
          llmRunCount > 0 &&
          p95LatencyMs !== null &&
          p95LatencyMs <= SRS_BENCHMARK_THRESHOLDS.maxP95LatencyMs,
      },
      atsPdfReadability: {
        target: `${SRS_BENCHMARK_THRESHOLDS.minAtsPdfPassRatePct}%`,
        observed: atsPdfTotal === 0 ? null : atsPdfPassRatePct,
        unit: "%",
        passed:
          atsPdfTotal > 0 &&
          atsPdfPassRatePct === SRS_BENCHMARK_THRESHOLDS.minAtsPdfPassRatePct,
      },
    },
  };
}

/**
 * RFC-4180 compliant CSV field escaping.
 */
export function escapeCsvField(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const BENCHMARK_CSV_HEADERS = [
  "id",
  "fullName",
  "category",
  "hasReadme",
  "defaultBranch",
  "commitSha",
  "providerUsed",
  "modelId",
  "fallbackTriggered",
  "latencyMs",
  "promptTokens",
  "completionTokens",
  "totalTokens",
  "toolCallsCount",
  "ungroundedFilteredCount",
  "schemaValid",
  "precisionPct",
  "recallPct",
  "hallucinationRatePct",
  "readmeCompletenessPct",
  "matchedTech",
  "hallucinatedTech",
  "missingTech",
  "errorMessage",
] as const;

export function renderBenchmarkCsv(results: readonly RepoBenchmarkResult[]): string {
  const lines: string[] = [BENCHMARK_CSV_HEADERS.join(",")];

  for (const item of results) {
    const row = [
      item.id,
      item.fullName,
      item.category,
      item.hasReadme,
      item.defaultBranch,
      item.commitSha,
      item.providerUsed,
      item.modelId ?? "",
      item.fallbackTriggered,
      item.latencyMs,
      item.promptTokens,
      item.completionTokens,
      item.totalTokens,
      item.toolCallsCount,
      item.ungroundedFilteredCount,
      item.schemaValid,
      item.techMetrics.precisionPct,
      item.techMetrics.recallPct,
      item.techMetrics.hallucinationRatePct,
      item.readmeCompletenessPct,
      item.techMetrics.matched.join("; "),
      item.techMetrics.hallucinated.join("; "),
      item.techMetrics.missing.join("; "),
      item.errorMessage ?? "",
    ];
    lines.push(row.map(escapeCsvField).join(","));
  }

  return `${lines.join("\n")}\n`;
}

function escapeMarkdownTableCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

/**
 * Generates a blank human-evaluation rubric worksheet for SRS §6 CV Project Bullet Quality.
 * Human score columns are ALWAYS intentionally left blank (never pre-filled or fabricated).
 */
export function renderRubricMarkdown(results: readonly RepoBenchmarkResult[]): string {
  const lines: string[] = [
    "# Human Evaluation Rubric — 15-Repository CV Project Bullet Quality (SRS §6)",
    "",
    "> **Instructions for Evaluator:** Score each repository's AI-generated CV highlights honestly on a **1–5** scale across **Relevance**, **Accuracy**, and **Clarity**. Leave NO fabricated scores; fill the blank columns below after reviewing each repository's real code and outputs.",
    ">",
    "> **SRS §6 Pass Threshold:** Macro average **>= 3.8 / 5.0 (76%)** across all evaluated repositories.",
    "",
    "## Scoring Guide",
    "",
    "- **Relevance (1–5):** Highlights capture meaningful engineering scope, architecture, and impact suitable for a software engineering CV.",
    "- **Accuracy (1–5):** Every technical claim, framework, and capability matches actual repository evidence without hallucination.",
    "- **Clarity (1–5):** Bullets are concise, action-oriented (STAR/impact style), grammatically clean, and immediately usable with minor edits.",
    "",
    "---",
    "",
    "## Per-Repository Evaluation Details",
    "",
  ];

  for (const item of results) {
    lines.push(`### ${item.id} — \`${item.fullName}\` (${item.category})`);
    lines.push("");
    lines.push(`- **Provider Used:** \`${item.providerUsed}\`${item.modelId ? ` (\`${item.modelId}\`)` : ""}`);
    lines.push(`- **One-Line Summary:** ${item.oneLineSummary || "_(none)_"}`);
    lines.push(
      `- **Predicted Tech Stack:** ${item.predictedTech.length > 0 ? item.predictedTech.map((t) => `\`${t}\``).join(", ") : "_(none)_"}`
    );
    lines.push(
      `- **Ground Truth Tech:** ${item.groundTruthTech.length > 0 ? item.groundTruthTech.map((t) => `\`${t}\``).join(", ") : "_(none)_"}`
    );
    lines.push("- **Generated CV Highlights:**");
    if (item.cvHighlights.length > 0) {
      for (const bullet of item.cvHighlights) {
        lines.push(`  - ${bullet}`);
      }
    } else {
      lines.push("  - _(no highlights generated)_");
    }
    lines.push("");
    lines.push("| Relevance (1-5) | Accuracy (1-5) | Clarity (1-5) | Average | Evaluator Notes |");
    lines.push("| :---: | :---: | :---: | :---: | :--- |");
    lines.push("| | | | | |");
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("## Summary Scorecard (Fill After Completing All Repositories)");
  lines.push("");
  lines.push("| Repo | Category | Provider | Relevance (1-5) | Accuracy (1-5) | Clarity (1-5) | Average |");
  lines.push("| :--- | :--- | :--- | :---: | :---: | :---: | :---: |");

  for (const item of results) {
    lines.push(
      `| ${escapeMarkdownTableCell(item.id)} (\`${escapeMarkdownTableCell(item.fullName)}\`) | ${escapeMarkdownTableCell(item.category)} | ${escapeMarkdownTableCell(item.providerUsed)} | | | | |`
    );
  }

  lines.push("| **Macro Average** | — | — | | | | |");
  lines.push("");
  lines.push("- **Evaluator Name:** ");
  lines.push("- **Evaluation Date:** ");
  lines.push("- **Overall SRS §6 Verdict (`>= 3.8 / 5.0`):** ");
  lines.push("");

  return lines.join("\n");
}

