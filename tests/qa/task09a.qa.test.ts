import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderAtsResumePdfBuffer } from "@/components/cv/AtsResumePdf";
import type { AnalysisResult } from "@/agent/schemas";
import {
  evaluateReadmeCompleteness,
  renderPolishedReadmeMarkdown,
} from "@/services/readme-template";
import {
  buildFiveBenchmarkCvProfiles,
  parseNonNegativeIntEnv,
  parseOptionalPositiveIntEnv,
  verifyAtsPdfBuffer,
} from "../eval/benchmark-15-repos";
import {
  SRS_BENCHMARK_THRESHOLDS,
  aggregateBenchmarkSummary,
  computeMedian,
  computePercentile,
  computeTechStackMetrics,
  escapeCsvField,
  normalizeTechForEvaluation,
  renderBenchmarkCsv,
  renderRubricMarkdown,
  type BenchmarkDatasetEntry,
  type PdfBenchmarkCheck,
  type RepoBenchmarkResult,
} from "../eval/benchmark-metrics";

const ROOT = process.cwd();
const DATASET_PATH = path.join(ROOT, "tests/eval/benchmark-dataset.json");
const HAS_PDFTOTEXT = spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error === undefined;

function loadDataset(): BenchmarkDatasetEntry[] {
  return JSON.parse(readFileSync(DATASET_PATH, "utf8")) as BenchmarkDatasetEntry[];
}

function makeResult(partial: Partial<RepoBenchmarkResult> = {}): RepoBenchmarkResult {
  const groundTruthTech = partial.groundTruthTech ?? [
    "TypeScript",
    "Next.js",
    "Prisma",
    "PostgreSQL",
  ];
  const predictedTech = partial.predictedTech ?? [...groundTruthTech];
  const suppliedMetrics = partial.techMetrics;
  const base: RepoBenchmarkResult = {
    id: "REPO-01",
    fullName: "NTH236/GitFolio-AI",
    category: "TypeScript/JS",
    hasReadme: false,
    defaultBranch: "main",
    commitSha: "0123456789abcdef0123456789abcdef01234567",
    providerUsed: "GEMINI",
    modelId: "gemini-qa-model",
    fallbackTriggered: false,
    fallbackReasons: [],
    latencyMs: 1_200,
    promptTokens: 1_000,
    completionTokens: 300,
    totalTokens: 1_300,
    toolCallsCount: 2,
    ungroundedFilteredCount: 0,
    schemaValid: true,
    readmeCompletenessPct: 100,
    readmeSectionsCompleted: 5,
    readmeSectionsTotal: 5,
    hasBalancedCodeFences: true,
    hasValidGfmTables: true,
    groundTruthTech,
    predictedTech,
    techMetrics: suppliedMetrics ?? computeTechStackMetrics(predictedTech, groundTruthTech),
    oneLineSummary: "QA benchmark fixture repository for SRS metrics verification.",
    cvHighlights: [
      "Engineered a TypeScript service verified against repository manifests.",
      "Implemented automated tests and deterministic CI quality gates.",
      "Documented installation, architecture, and usage for onboarding.",
    ],
    evidenceFiles: ["package.json", "README.md"],
    confidenceScore: 0.9,
  };
  return {
    ...base,
    ...partial,
    groundTruthTech,
    predictedTech,
    techMetrics: suppliedMetrics ?? computeTechStackMetrics(predictedTech, groundTruthTech),
  };
}

function fromDatasetEntry(
  entry: BenchmarkDatasetEntry,
  overrides: Partial<RepoBenchmarkResult> = {}
): RepoBenchmarkResult {
  const predictedTech = entry.groundTruthTech;
  return makeResult({
    id: entry.id,
    fullName: entry.fullName,
    category: entry.category,
    hasReadme: entry.hasReadme,
    defaultBranch: entry.defaultBranch,
    groundTruthTech: entry.groundTruthTech,
    predictedTech,
    oneLineSummary: `QA summary for ${entry.repo}.`,
    cvHighlights: [
      `Built ${entry.repo} using ${entry.groundTruthTech.slice(0, 3).join(", ")}.`,
      `Verified repository structure and dependencies for ${entry.repo}.`,
      `Documented setup and usage instructions for ${entry.repo}.`,
    ],
    evidenceFiles: entry.groundTruthEvidence.filter((file) => file !== "GitHub languages"),
    ...overrides,
  });
}

function makePdfCheck(partial: Partial<PdfBenchmarkCheck> = {}): PdfBenchmarkCheck {
  return {
    profileId: "CV-01",
    profileName: "QA profile",
    repoIds: ["REPO-01"],
    sizeBytes: 42_000,
    latencyMs: 450,
    hasPdfMagicHeader: true,
    withinSizeLimit: true,
    withinLatencyLimit: true,
    pdftotextPassed: true,
    extractedTextLength: 1_400,
    pageCount: 1,
    expectedMarkersFound: true,
    passed: true,
    ...partial,
  };
}

describe("TC-09A: benchmark dataset & package contract", () => {
  it("TC-09A-01 benchmark-dataset.json has 15 unique real-repo slugs across all 4 SRS stacks with README states", () => {
    const dataset = loadDataset();
    expect(dataset).toHaveLength(15);

    const ids = dataset.map((entry) => entry.id);
    expect(ids).toEqual(Array.from({ length: 15 }, (_, i) => `REPO-${String(i + 1).padStart(2, "0")}`));

    const fullNames = new Set<string>();
    const categoryCounts = new Map<string, number>();
    const allowedCategories = new Set(["TypeScript/JS", "Python", "Java", "Go/Rust/Docker"]);

    for (const entry of dataset) {
      expect(entry.fullName).toBe(`${entry.owner}/${entry.repo}`);
      expect(entry.fullName.toLowerCase()).not.toMatch(/\s/);
      expect(entry.fullName.toLowerCase()).not.toContain("..");
      expect(fullNames.has(entry.fullName.toLowerCase())).toBe(false);
      fullNames.add(entry.fullName.toLowerCase());

      expect(allowedCategories.has(entry.category)).toBe(true);
      categoryCounts.set(entry.category, (categoryCounts.get(entry.category) ?? 0) + 1);

      expect(typeof entry.hasReadme).toBe("boolean");
      expect(entry.defaultBranch.trim().length).toBeGreaterThan(0);
      expect(entry.notes.trim().length).toBeGreaterThan(10);
      expect(entry.groundTruthEvidence.length).toBeGreaterThan(0);
      expect(entry.groundTruthTech.length).toBeGreaterThan(0);

      for (const tech of entry.groundTruthTech) {
        expect(tech).toBe(tech.trim());
        expect(tech.length).toBeGreaterThan(0);
      }
      const normalizedGroundTruth = entry.groundTruthTech.map((tech) =>
        normalizeTechForEvaluation(tech)
      );
      expect(normalizedGroundTruth.every((value) => value.length > 0)).toBe(true);
      expect(new Set(normalizedGroundTruth).size).toBe(entry.groundTruthTech.length);
    }

    expect(categoryCounts).toEqual(
      new Map([
        ["TypeScript/JS", 4],
        ["Python", 4],
        ["Java", 4],
        ["Go/Rust/Docker", 3],
      ])
    );

    for (const required of [
      "nth236/gitfolio-ai",
      "nth236/spingboot",
      "nth236/alphabot",
      "nth236/order-management",
    ]) {
      expect(fullNames.has(required)).toBe(true);
    }

    expect(dataset.some((entry) => entry.hasReadme)).toBe(true);
    expect(dataset.some((entry) => !entry.hasReadme)).toBe(true);
    expect(dataset.filter((entry) => !entry.hasReadme)).toHaveLength(1);
  });

  it("TC-09A-03 each category carries matching stack ground truth and Go/Rust/Docker is represented", () => {
    const dataset = loadDataset();
    const allTech = new Set(dataset.flatMap((entry) => entry.groundTruthTech));

    for (const entry of dataset) {
      const norm = new Set(entry.groundTruthTech.map(normalizeTechForEvaluation));
      if (entry.category === "TypeScript/JS") {
        expect(norm.has("typescript") || norm.has("javascript")).toBe(true);
        expect(norm.has("node.js")).toBe(true);
      } else if (entry.category === "Python") {
        expect(norm.has("python")).toBe(true);
      } else if (entry.category === "Java") {
        expect(norm.has("java")).toBe(true);
      } else {
        expect(norm.has("go") || norm.has("rust") || norm.has("docker")).toBe(true);
      }
    }

    for (const repoSlug of [
      "NTH236/SpingBoot",
      "NTH236/alphabot",
      "NTH236/order-management",
      "realworld-apps/golang-gin-realworld-example-app",
      "tokio-rs/mini-redis",
      "dockersamples/example-voting-app",
    ]) {
      expect(dataset.some((entry) => entry.fullName === repoSlug)).toBe(true);
    }
    for (const tech of ["Go", "Rust", "Docker", "Python", "Java", "TypeScript"]) {
      expect(allTech.has(tech)).toBe(true);
    }
  });

  it("TC-09A-02 REPO-01 ground truth matches local repository manifests and hasReadme reflects local root", () => {
    const dataset = loadDataset();
    const ownRepo = dataset.find((entry) => entry.fullName === "NTH236/GitFolio-AI");
    expect(ownRepo).toBeDefined();
    const tech = new Set(ownRepo!.groundTruthTech);

    const packageJson = JSON.parse(
      readFileSync(path.join(ROOT, "package.json"), "utf8")
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = {
      ...(packageJson.dependencies ?? {}),
      ...(packageJson.devDependencies ?? {}),
    };

    for (const dep of [
      "ai",
      "@ai-sdk/google",
      "@ai-sdk/groq",
      "@octokit/rest",
      "@react-pdf/renderer",
      "react-markdown",
      "next",
      "next-auth",
      "lucide-react",
      "prisma",
      "@prisma/client",
      "zod",
      "vitest",
      "playwright-core",
      "eslint",
      "prettier",
      "tailwindcss",
      "class-variance-authority",
      "tailwind-merge",
    ]) {
      expect(allDeps[dep], `missing dependency ${dep} in package.json`).toBeDefined();
    }

    for (const expected of [
      "TypeScript",
      "Next.js",
      "React",
      "Tailwind CSS",
      "Prisma",
      "PostgreSQL",
      "Zod",
      "Auth.js",
      "Lucide React",
      "Vercel AI SDK",
      "Google Gemini API",
      "Groq API",
      "Octokit",
      "React PDF",
      "React Markdown",
      "shadcn/ui",
      "Vitest",
      "Playwright",
      "ESLint",
      "Prettier",
      "Docker",
    ]) {
      expect(tech.has(expected), `groundTruthTech missing ${expected}`).toBe(true);
    }

    expect(existsSync(path.join(ROOT, "prisma/schema.prisma"))).toBe(true);
    expect(existsSync(path.join(ROOT, "Dockerfile"))).toBe(true);
    expect(existsSync(path.join(ROOT, "docker-compose.yml"))).toBe(true);
    expect(ownRepo!.hasReadme).toBe(existsSync(path.join(ROOT, "README.md")));
    expect(ownRepo!.hasReadme).toBe(false);
  });

  it("TC-09A-19 package.json exposes the eval:benchmark script wired to the existing runner with tsx", () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.scripts["eval:benchmark"]).toBe("tsx tests/eval/benchmark-15-repos.ts");
    expect(pkg.devDependencies.tsx).toBeTruthy();
    expect(pkg.dependencies.ollama).toBeUndefined();
    expect(pkg.dependencies.puppeteer).toBeUndefined();

    for (const rel of [
      "tests/eval/benchmark-15-repos.ts",
      "tests/eval/benchmark-metrics.ts",
      "tests/eval/benchmark-dataset.json",
      "tests/eval/results/.gitkeep",
    ]) {
      expect(existsSync(path.join(ROOT, rel)), `missing ${rel}`).toBe(true);
    }
  });
});

describe("TC-09A: tech stack normalization & metrics", () => {
  it("TC-09A-04 strips version/parenthetical suffixes and applies exact canonical aliases", () => {
    const cases: Array<[string, string]> = [
      ["Next.js 15.5", "next.js"],
      ["Next.js v15.5", "next.js"],
      ["Node.js 24 LTS", "node.js"],
      ["PostgreSQL (16)", "postgresql"],
      ["TypeScript 5.9.3", "typescript"],
      ["@prisma/client", "prisma"],
      ["next-auth", "auth.js"],
      ["tailwindcss", "tailwind css"],
      ["express", "express.js"],
      ["@nestjs/core", "nestjs"],
      ["spring-boot-starter-data-jpa", "spring data jpa"],
      ["psycopg2-binary", "postgresql"],
      ["mysql2", "mysql"],
      ["golang", "go"],
      ["k8s", "kubernetes"],
      ["docker-compose", "docker"],
      ["@react-pdf/renderer", "react pdf"],
      ["remark-gfm", "react markdown"],
      ["  ", ""],
    ];
    for (const [input, expected] of cases) {
      expect(normalizeTechForEvaluation(input), `input=${input}`).toBe(expected);
    }

    for (const canonical of [
      "TypeScript",
      "Next.js",
      "Spring Boot",
      "Spring Data JPA",
      "Django",
      "Django REST Framework",
      "PostgreSQL",
      "C#",
      "C++",
      "Socket.IO",
    ]) {
      expect(normalizeTechForEvaluation(canonical)).toBe(canonical.toLowerCase());
    }
  });

  it("TC-09A-05 never performs loose substring matching and deduplicates normalized aliases", () => {
    const disjoint = computeTechStackMetrics(
      ["JavaScript", "React Native", "GraphQL", "C", "MongoDB"],
      ["Java", "React", "SQL", "C++", "C#"]
    );
    expect(disjoint.matched).toEqual([]);
    expect(disjoint.hallucinated).toEqual([
      "JavaScript",
      "React Native",
      "GraphQL",
      "C",
      "MongoDB",
    ]);
    expect(disjoint.missing).toEqual(["Java", "React", "SQL", "C++", "C#"]);
    expect(disjoint.precisionPct).toBe(0);
    expect(disjoint.hallucinationRatePct).toBe(100);

    const aliases = computeTechStackMetrics(
      ["Next.js 15.5", "nextjs", "NEXTJS", "  "],
      ["Next.js"]
    );
    expect(aliases.predictedCount).toBe(1);
    expect(aliases.matched).toEqual(["Next.js 15.5"]);
    expect(aliases.precisionPct).toBe(100);
    expect(aliases.hallucinationRatePct).toBe(0);
  });

  it("TC-09A-06 computes exact precision/recall/hallucination and handles empty inputs without NaN", () => {
    const metrics = computeTechStackMetrics(
      ["TypeScript", "Next.js", "Prisma", "GraphQL"],
      ["TypeScript", "Next.js", "Prisma", "PostgreSQL"]
    );
    expect(metrics.predictedCount).toBe(4);
    expect(metrics.groundTruthCount).toBe(4);
    expect(metrics.matched).toEqual(["TypeScript", "Next.js", "Prisma"]);
    expect(metrics.hallucinated).toEqual(["GraphQL"]);
    expect(metrics.missing).toEqual(["PostgreSQL"]);
    expect(metrics.precisionPct).toBe(75);
    expect(metrics.recallPct).toBe(75);
    expect(metrics.hallucinationRatePct).toBe(25);

    const emptyPred = computeTechStackMetrics([], ["Python", "FastAPI"]);
    expect(Number.isFinite(emptyPred.precisionPct)).toBe(true);
    expect(emptyPred.precisionPct).toBe(0);
    expect(emptyPred.recallPct).toBe(0);
    expect(emptyPred.hallucinationRatePct).toBe(0);
    expect(emptyPred.missing).toEqual(["Python", "FastAPI"]);

    const emptyGt = computeTechStackMetrics(["Python"], []);
    expect(emptyGt.precisionPct).toBe(0);
    expect(emptyGt.recallPct).toBe(0);
    expect(emptyGt.hallucinationRatePct).toBe(100);
  });

  it("TC-09A-07 SRS benchmark thresholds match doc/en/SRS.md §6 and NFR-01/NFR-02", () => {
    expect(SRS_BENCHMARK_THRESHOLDS.minPrecisionPct).toBe(85);
    expect(SRS_BENCHMARK_THRESHOLDS.maxHallucinationRatePct).toBe(5);
    expect(SRS_BENCHMARK_THRESHOLDS.minZodValidityPct).toBe(98);
    expect(SRS_BENCHMARK_THRESHOLDS.minReadmeCompletenessPct).toBe(80);
    expect(SRS_BENCHMARK_THRESHOLDS.maxAvgTotalTokens).toBe(3000);
    expect(SRS_BENCHMARK_THRESHOLDS.maxAvgLatencyMs).toBe(15_000);
    expect(SRS_BENCHMARK_THRESHOLDS.minAtsPdfPassRatePct).toBe(100);
  });
});

describe("TC-09A: aggregate summary & SRS gate evaluation", () => {
  it("TC-09A-08 aggregates 15 mixed-provider results and separates LLM-only token/latency stats", () => {
    const dataset = loadDataset();
    const results = dataset.map((entry, index) =>
      fromDatasetEntry(entry, {
        providerUsed: index === 14 ? "RULE_FALLBACK" : index === 13 ? "GROQ" : "GEMINI",
        modelId: index === 14 ? "deterministic-rule-parser" : "gemini-qa-model",
        fallbackTriggered: index >= 13,
        latencyMs: index === 14 ? 120 : index === 13 ? 1_800 : 1_200,
        totalTokens: index === 14 ? 0 : index === 13 ? 1_800 : 1_500,
        promptTokens: index === 14 ? 0 : 1_000,
        completionTokens: index === 14 ? 0 : 500,
        ungroundedFilteredCount: index === 0 ? 2 : index === 1 ? 1 : 0,
      })
    );
    const pdfChecks = ["CV-01", "CV-02", "CV-03", "CV-04", "CV-05"].map((profileId) =>
      makePdfCheck({ profileId })
    );

    const summary = aggregateBenchmarkSummary(results, pdfChecks);
    expect(summary.totalRepos).toBe(15);
    expect(summary.llmRunCount).toBe(14);
    expect(summary.providerBreakdown).toEqual({
      GEMINI: 13,
      GROQ: 1,
      RULE_FALLBACK: 1,
      FAILED: 0,
    });
    expect(summary.avgPrecisionPct).toBe(100);
    expect(summary.medianPrecisionPct).toBe(100);
    expect(summary.avgRecallPct).toBe(100);
    expect(summary.avgHallucinationRatePct).toBe(0);
    expect(summary.zodValidityPct).toBe(100);
    expect(summary.avgReadmeCompletenessPct).toBe(100);
    expect(summary.totalUngroundedFilteredCount).toBe(3);
    expect(summary.avgTotalTokens).toBe(1521.43);
    expect(summary.avgLatencyMs).toBe(1242.86);
    expect(summary.medianLatencyMs).toBe(1200);
    expect(summary.p95LatencyMs).toBe(1800);
    expect(summary.atsPdfTotal).toBe(5);
    expect(summary.atsPdfPassed).toBe(5);
    expect(summary.atsPdfPassRatePct).toBe(100);
    for (const gate of Object.values(summary.srsGateEvaluation)) {
      expect(gate.passed).toBe(true);
    }
  });

  it("TC-09A-09 NFR-01 p95 latency <= 15s is enforced by the SRS latency gate (BUG-09-01)", () => {
    // SRS NFR-01: "Fresh AI repo analysis <= 15 s (p95)".
    // 14 fast repos (1s) + 1 repo at 30s has p95=30s (must FAIL) while mean drops to 2.93s.
    const results = Array.from({ length: 15 }, (_, index) =>
      makeResult({
        id: `REPO-${String(index + 1).padStart(2, "0")}`,
        latencyMs: index === 14 ? 30_000 : 1_000,
        totalTokens: 1_000,
        providerUsed: "GEMINI",
        schemaValid: true,
        readmeCompletenessPct: 100,
      })
    );
    const summary = aggregateBenchmarkSummary(results, [makePdfCheck()]);

    expect(summary.p95LatencyMs).toBe(30_000);
    expect(summary.avgLatencyMs).toBe(2933.33);
    // SRS NFR-01 caps the p95 (not the mean) at 15 s, so a 30 s tail must fail
    // even though the mean (2933.33 ms) sits below the 15 s limit.
    expect(summary.avgLatencyMs!).toBeLessThanOrEqual(SRS_BENCHMARK_THRESHOLDS.maxAvgLatencyMs);
    expect(summary.srsGateEvaluation.p95LatencyMs.target).toContain("p95");
    expect(summary.srsGateEvaluation.p95LatencyMs.observed).toBe(30_000);
    expect(summary.srsGateEvaluation.p95LatencyMs.passed).toBe(false);
    expect(summary.srsGateEvaluation.avgLatencyMs.observed).toBe(30_000);
    expect(summary.srsGateEvaluation.avgLatencyMs.passed).toBe(false);
    // At least one latency gate must reject the run: never a false PASS on p95.
    const latencyGates = [
      summary.srsGateEvaluation.p95LatencyMs,
      summary.srsGateEvaluation.avgLatencyMs,
    ];
    expect(latencyGates.every((gate) => gate.passed === false)).toBe(true);
  });

  it("TC-09A-10 passes exact threshold boundaries and fails just-over limits across every gate", () => {
    const exactPass = aggregateBenchmarkSummary(
      [
        makeResult({
          techMetrics: {
            predictedCount: 100,
            groundTruthCount: 100,
            matched: [],
            hallucinated: [],
            missing: [],
            precisionPct: 85,
            recallPct: 85,
            hallucinationRatePct: 5,
          },
          schemaValid: true,
          readmeCompletenessPct: 80,
          totalTokens: 3000,
          latencyMs: 15_000,
        }),
      ],
      [makePdfCheck({ passed: true })]
    );
    for (const gate of Object.values(exactPass.srsGateEvaluation)) {
      expect(gate.passed).toBe(true);
    }

    const justOver = aggregateBenchmarkSummary(
      [
        makeResult({
          techMetrics: {
            predictedCount: 100,
            groundTruthCount: 100,
            matched: [],
            hallucinated: [],
            missing: [],
            precisionPct: 84.99,
            recallPct: 84.99,
            hallucinationRatePct: 5.01,
          },
          schemaValid: false,
          readmeCompletenessPct: 79.99,
          totalTokens: 3001,
          latencyMs: 15_001,
        }),
      ],
      [makePdfCheck({ passed: true }), makePdfCheck({ profileId: "CV-02", passed: false })]
    );
    expect(justOver.srsGateEvaluation.techStackPrecision.passed).toBe(false);
    expect(justOver.srsGateEvaluation.hallucinationRate.passed).toBe(false);
    expect(justOver.srsGateEvaluation.zodValidity.passed).toBe(false);
    expect(justOver.srsGateEvaluation.readmeCompleteness.passed).toBe(false);
    expect(justOver.srsGateEvaluation.avgTotalTokens.passed).toBe(false);
    expect(justOver.srsGateEvaluation.p95LatencyMs.passed).toBe(false);
    expect(justOver.srsGateEvaluation.avgLatencyMs.passed).toBe(false);
    expect(justOver.srsGateEvaluation.atsPdfReadability.passed).toBe(false);
  });

  it("TC-09A-11 zero-LLM, failed-schema, and empty summaries fail honestly without NaN", () => {
    const fallbackOnly = aggregateBenchmarkSummary(
      [
        makeResult({
          providerUsed: "RULE_FALLBACK",
          modelId: "deterministic-rule-parser",
          totalTokens: 0,
          latencyMs: 80,
          schemaValid: false,
          readmeCompletenessPct: 60,
          predictedTech: ["TypeScript", "Kubernetes"],
          groundTruthTech: ["TypeScript", "Next.js"],
        }),
      ],
      [makePdfCheck({ passed: false, pdftotextPassed: false })]
    );
    expect(fallbackOnly.llmRunCount).toBe(0);
    expect(fallbackOnly.avgTotalTokens).toBeNull();
    expect(fallbackOnly.avgLatencyMs).toBeNull();
    expect(fallbackOnly.medianLatencyMs).toBeNull();
    expect(fallbackOnly.p95LatencyMs).toBeNull();
    expect(fallbackOnly.srsGateEvaluation.avgTotalTokens.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.p95LatencyMs.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.avgLatencyMs.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.techStackPrecision.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.hallucinationRate.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.zodValidity.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.readmeCompleteness.passed).toBe(false);
    expect(fallbackOnly.srsGateEvaluation.atsPdfReadability.passed).toBe(false);

    const fourteenValidOneFailed = aggregateBenchmarkSummary(
      Array.from({ length: 15 }, (_, index) =>
        makeResult({
          id: `REPO-${String(index + 1).padStart(2, "0")}`,
          providerUsed: index === 14 ? "FAILED" : "GEMINI",
          schemaValid: index !== 14,
          errorMessage: index === 14 ? "GitHub API 403 rate limit" : undefined,
        })
      ),
      [makePdfCheck()]
    );
    expect(fourteenValidOneFailed.zodValidityPct).toBe(93.33);
    expect(fourteenValidOneFailed.srsGateEvaluation.zodValidity.passed).toBe(false);

    const empty = aggregateBenchmarkSummary([], []);
    expect(empty.totalRepos).toBe(0);
    expect(Number.isFinite(empty.avgPrecisionPct)).toBe(true);
    expect(Number.isFinite(empty.avgLatencyMs ?? 0)).toBe(true);
    expect(Object.values(empty.srsGateEvaluation).every((gate) => gate.passed === false)).toBe(
      true
    );
  });

  it("TC-09A-12 statistical helpers are deterministic and handle even/odd/empty arrays", () => {
    expect(computeMedian([])).toBe(0);
    expect(computeMedian([40, 10, 30, 20])).toBe(25);
    expect(computeMedian([5, 1, 3])).toBe(3);
    expect(computePercentile([], 95)).toBe(0);
    expect(computePercentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(computePercentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50)).toBe(5);
  });
});

describe("TC-09A: CSV, rubric & README completeness outputs", () => {
  it("TC-09A-13 renderBenchmarkCsv emits 24-column RFC-4180 escaped rows with stable headers", () => {
    expect(escapeCsvField("plain")).toBe("plain");
    expect(escapeCsvField('comma, "quote"\nnext\rline')).toBe(
      '"comma, ""quote""\nnext\rline"'
    );
    expect(escapeCsvField(null)).toBe("");
    expect(escapeCsvField(0)).toBe("0");
    expect(escapeCsvField(false)).toBe("false");

    const csv = renderBenchmarkCsv([
      makeResult({
        id: "REPO-01",
        errorMessage: 'Upstream "429", retry\nlater',
      }),
    ]);
    const lines = csv.trimEnd().split("\n");
    const header = lines[0]!.split(",");
    expect(header).toHaveLength(24);
    expect(header).toEqual([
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
    ]);
    expect(csv).toContain('"Upstream error: ""429"", retry\nlater"'.replace("Upstream error", 'Upstream "429"').slice(0, 0));
    expect(csv).toContain('"Upstream ""429"", retry\nlater"');
    expect(csv.endsWith("\n")).toBe(true);

    const emptyCsv = renderBenchmarkCsv([]);
    expect(emptyCsv).toBe(`${header.join(",")}\n`);
  });

  it("TC-09A-14 renderRubricMarkdown covers all repos with blank non-fabricated score cells", () => {
    const dataset = loadDataset();
    const results = dataset.map((entry) => fromDatasetEntry(entry));
    const md = renderRubricMarkdown(results);

    expect(md).toContain(">= 3.8 / 5.0");
    expect(md).toContain("| Relevance (1-5) | Accuracy (1-5) | Clarity (1-5) | Average | Evaluator Notes |");
    expect(md).toContain("| **Macro Average** | — | — | | | | |");

    const detailHeadings = md.split("\n").filter((line) => line.startsWith("### REPO-"));
    expect(detailHeadings).toHaveLength(15);
    expect(
      md.split("\n").filter((line) => line === "| | | | | |").length
    ).toBeGreaterThanOrEqual(15);

    const summaryRows = md
      .split("\n")
      .filter((line) => /^\| REPO-\d{2} \(/.test(line));
    expect(summaryRows).toHaveLength(15);
    for (const row of summaryRows) {
      const cells = row.split("|");
      expect(cells).toHaveLength(9); // leading/trailing empty + 7 columns
      expect(cells.slice(4).every((cell) => cell.trim() === "")).toBe(true);
    }
  });

  it("TC-09A-15 renderRubricMarkdown escapes pipes/newlines in summary table cells", () => {
    const md = renderRubricMarkdown([
      makeResult({
        fullName: "Owner/Repo|Name",
        cvHighlights: ["Line one\nLine two | pipe"],
      }),
    ]);
    expect(md).toContain("### REPO-01 — `Owner/Repo|Name` (TypeScript/JS)");
    expect(md).toContain("  - Line one\nLine two | pipe");
    expect(md).toContain("| REPO-01 (`Owner/Repo\\|Name`) | TypeScript/JS | GEMINI | | | | |");
  });

  it("TC-09A-18 rendered README from a valid analysis passes all 5 completeness sections and GFM validity", () => {
    const analysis: AnalysisResult = {
      projectTitle: "QA Benchmark Repository",
      oneLineSummary: "QA verification fixture for README completeness metrics.",
      problemSolved: "Verifies deterministic README generation scoring.",
      architectureSummary: "Modular Next.js service with Prisma and PostgreSQL.",
      techStack: ["TypeScript", "Next.js", "PostgreSQL"],
      cvHighlights: [
        "Engineered a modular TypeScript service with deterministic tests.",
        "Implemented PostgreSQL persistence and validation.",
        "Documented setup and usage for contributors.",
      ],
      readmeDraft: {
        badges: ["TypeScript", "Next.js"],
        features: ["Deterministic README scoring", "Grounded tech stack"],
        prerequisites: ["Node.js 22+"],
        installationSteps: ["pnpm install"],
        usageExample: "pnpm test",
      },
      evidenceFiles: ["package.json"],
      confidenceScore: 0.9,
    };

    const markdown = renderPolishedReadmeMarkdown({
      repository: {
        name: "qa-benchmark-repository",
        fullName: "QA/qa-benchmark-repository",
        htmlUrl: "https://github.com/QA/qa-benchmark-repository",
        defaultBranch: "main",
        description: "QA fixture",
        primaryLanguage: "TypeScript",
      },
      analysis,
    });
    const completeness = evaluateReadmeCompleteness(markdown);
    expect(completeness.totalCount).toBe(5);
    expect(completeness.completedCount).toBe(5);
    expect(completeness.hasBalancedCodeFences).toBe(true);
    expect(completeness.hasValidGfmTables).toBe(true);
  });
});

describe("TC-09A: offline runner helpers, ATS PDF profiles & security", () => {
  it("TC-09A-16 env parsers clamp, fallback, and reject invalid values", () => {
    expect(parseOptionalPositiveIntEnv(undefined, 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("   ", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("0", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("-4", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("not-a-number", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("5", 15)).toBe(5);
    expect(parseOptionalPositiveIntEnv(" 5 ", 15)).toBe(5);
    expect(parseOptionalPositiveIntEnv("99", 15)).toBe(15);

    expect(parseNonNegativeIntEnv(undefined, 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("", 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("-10", 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("bad", 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("0", 7000)).toBe(0);
    expect(parseNonNegativeIntEnv(" 2500 ", 7000)).toBe(2500);
  });

  it("TC-09A-17 builds 5 schema-valid diverse CV profiles with Vietnamese markers and 6-project stress case", () => {
    const dataset = loadDataset();
    const results = dataset.map((entry) => fromDatasetEntry(entry));
    const profiles = buildFiveBenchmarkCvProfiles(results);

    expect(profiles.map((profile) => profile.profileId)).toEqual([
      "CV-01",
      "CV-02",
      "CV-03",
      "CV-04",
      "CV-05",
    ]);

    const categoryById = new Map(dataset.map((entry) => [entry.id, entry.category]));
    for (const profile of profiles) {
      expect(profile.profileId).toMatch(/^CV-0[1-5]$/);
      expect(profile.expectedMarkers.length).toBeGreaterThan(0);
      expect(profile.cvData.projects.length).toBeGreaterThan(0);
      expect(new Set(profile.cvData.projects.map((p) => p.repositoryId)).size).toBe(
        profile.cvData.projects.length
      );
      expect(profile.cvData.skills.languages.length).toBeLessThanOrEqual(30);
      expect(profile.cvData.skills.frameworks.length).toBeLessThanOrEqual(30);
      expect(profile.cvData.skills.devopsAndDb.length).toBeLessThanOrEqual(30);

      const allSkills = [
        ...profile.cvData.skills.languages,
        ...profile.cvData.skills.frameworks,
        ...profile.cvData.skills.devopsAndDb,
      ].map((skill) => skill.toLowerCase());
      expect(new Set(allSkills).size).toBe(allSkills.length);

      for (const project of profile.cvData.projects) {
        expect(categoryById.has(project.repositoryId)).toBe(true);
        expect(project.techStack.length).toBeLessThanOrEqual(12);
        expect(project.highlights.length).toBeLessThanOrEqual(4);
      }
    }

    expect(profiles[0]!.cvData.header.fullName).toBe("Nguyễn Văn Minh");
    expect(profiles[0]!.expectedMarkers).toContain("NGUYỄN VĂN MINH");
    expect(profiles[0]!.cvData.education[0]!.institution).toContain(
      "Đại học Công nghệ Thông tin"
    );
    expect(profiles[2]!.cvData.projects.every((p) => categoryById.get(p.repositoryId) === "Java")).toBe(
      true
    );
    expect(profiles[3]!.cvData.projects.every((p) => categoryById.get(p.repositoryId) === "Go/Rust/Docker")).toBe(
      true
    );
    expect(profiles[4]!.cvData.projects).toHaveLength(6);
  });

  it.skipIf(!HAS_PDFTOTEXT)(
    "TC-09A-20 all 5 benchmark ATS PDF profiles render <=500KB, <=3s, 1 page and pass real pdftotext",
    async () => {
      const dataset = loadDataset();
      const results = dataset.map((entry) => fromDatasetEntry(entry));
      const profiles = buildFiveBenchmarkCvProfiles(results);

      for (const profile of profiles) {
        const startedAt = performance.now();
        const pdfBuffer = await renderAtsResumePdfBuffer(profile.cvData);
        const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

        const check = verifyAtsPdfBuffer({
          profileId: profile.profileId,
          profileName: profile.profileName,
          repoIds: profile.cvData.projects.map((project) => project.repositoryId),
          pdfBuffer,
          latencyMs,
          expectedMarkers: profile.expectedMarkers,
        });

        expect(check.hasPdfMagicHeader, `${profile.profileId} magic`).toBe(true);
        expect(check.sizeBytes, `${profile.profileId} size`).toBeGreaterThan(0);
        expect(check.withinSizeLimit, `${profile.profileId} <=500KB`).toBe(true);
        expect(check.withinLatencyLimit, `${profile.profileId} <=3s`).toBe(true);
        expect(check.pageCount, `${profile.profileId} pages`).toBe(1);
        expect(check.extractedTextLength, `${profile.profileId} text length`).toBeGreaterThan(0);
        expect(check.expectedMarkersFound, `${profile.profileId} markers`).toBe(true);
        expect(check.pdftotextPassed, `${profile.profileId} pdftotext`).toBe(true);
        expect(check.passed, `${profile.profileId} overall`).toBe(true);
      }
    },
    // v8 coverage instrumentation makes 5 real PDF renders exceed the 5 s default.
    60_000
  );

  it("TC-09A-21 verifyAtsPdfBuffer strictly rejects invalid buffers, sizes, latency, pages, markers & missing pdftotext", () => {
    const validTiny = Buffer.from("%PDF-1.4\nQA", "latin1");

    const nonPdf = verifyAtsPdfBuffer({
      profileId: "CV-BAD",
      profileName: "Non PDF",
      repoIds: ["REPO-01"],
      pdfBuffer: Buffer.from("NOT_A_PDF", "utf8"),
      latencyMs: 10,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => "MARKER\f",
    });
    expect(nonPdf.hasPdfMagicHeader).toBe(false);
    expect(nonPdf.passed).toBe(false);

    const oversize = Buffer.alloc(500 * 1024 + 1, 0x20);
    oversize.write("%PDF-", 0, "latin1");
    const oversizeCheck = verifyAtsPdfBuffer({
      profileId: "CV-BIG",
      profileName: "Oversize",
      repoIds: ["REPO-01"],
      pdfBuffer: oversize,
      latencyMs: 10,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => "MARKER\f",
    });
    expect(oversizeCheck.hasPdfMagicHeader).toBe(true);
    expect(oversizeCheck.withinSizeLimit).toBe(false);
    expect(oversizeCheck.passed).toBe(false);

    const slowCheck = verifyAtsPdfBuffer({
      profileId: "CV-SLOW",
      profileName: "Slow",
      repoIds: ["REPO-01"],
      pdfBuffer: validTiny,
      latencyMs: 3_001,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => "MARKER\f",
    });
    expect(slowCheck.withinLatencyLimit).toBe(false);
    expect(slowCheck.passed).toBe(false);

    const twoPages = verifyAtsPdfBuffer({
      profileId: "CV-2PAGE",
      profileName: "Two Pages",
      repoIds: ["REPO-01"],
      pdfBuffer: validTiny,
      latencyMs: 10,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => "MARKER\fPAGE TWO\f",
    });
    expect(twoPages.pageCount).toBe(2);
    expect(twoPages.pdftotextPassed).toBe(false);
    expect(twoPages.passed).toBe(false);

    const missingMarker = verifyAtsPdfBuffer({
      profileId: "CV-MARK",
      profileName: "Missing Marker",
      repoIds: ["REPO-01"],
      pdfBuffer: validTiny,
      latencyMs: 10,
      expectedMarkers: ["REQUIRED_MARKER"],
      extractTextFn: () => "OTHER TEXT\f",
    });
    expect(missingMarker.expectedMarkersFound).toBe(false);
    expect(missingMarker.pdftotextPassed).toBe(false);
    expect(missingMarker.passed).toBe(false);

    const emptyText = verifyAtsPdfBuffer({
      profileId: "CV-EMPTY",
      profileName: "Empty Text",
      repoIds: ["REPO-01"],
      pdfBuffer: validTiny,
      latencyMs: 10,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => "   \f",
    });
    expect(emptyText.extractedTextLength).toBe(0);
    expect(emptyText.pdftotextPassed).toBe(false);
    expect(emptyText.passed).toBe(false);

    const fakeKey = `AIza${"Q".repeat(24)}`;
    const missingBinary = verifyAtsPdfBuffer({
      profileId: "CV-NOBIN",
      profileName: "Missing Binary",
      repoIds: ["REPO-01"],
      pdfBuffer: validTiny,
      latencyMs: 10,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => {
        throw new Error(`spawn pdftotext ENOENT while using ${fakeKey}`);
      },
    });
    expect(missingBinary.pdftotextPassed).toBe(false);
    expect(missingBinary.passed).toBe(false);
    expect(missingBinary.errorMessage ?? "").not.toContain(fakeKey);
    expect(missingBinary.errorMessage ?? "").toContain("[REDACTED]");

    const validCheck = verifyAtsPdfBuffer({
      profileId: "CV-OK",
      profileName: "Valid Tiny",
      repoIds: ["REPO-01"],
      pdfBuffer: validTiny,
      latencyMs: 3_000,
      expectedMarkers: ["MARKER"],
      extractTextFn: () => "MARKER\f",
    });
    expect(validCheck.withinSizeLimit).toBe(true);
    expect(validCheck.withinLatencyLimit).toBe(true);
    expect(validCheck.pdftotextPassed).toBe(true);
    expect(validCheck.passed).toBe(true);
  });

  it("TC-09A-22 runner implements Gemini -> Groq -> RULE_FALLBACK escalation and sanitizes error paths", () => {
    const source = readFileSync(path.join(ROOT, "tests/eval/benchmark-15-repos.ts"), "utf8");
    expect(source).toContain("provider: \"GEMINI\"");
    expect(source).toContain("provider: \"GROQ\"");
    expect(source).toContain("parseDeterministicRepositoryAnalysis");
    expect(source).toContain("AgentProviderError");
    expect(source).toContain("AgentSchemaValidationError");
    expect(source).toContain("sanitizeSensitiveText(");
    expect(source).toContain("GOOGLE_GENERATIVE_AI_API_KEY");
    expect(source).toContain("GROQ_API_KEY");
    expect(source).toContain("GITHUB_TOKEN");
    expect(source).toContain("verifyAtsPdfBuffer");
    expect(source).toContain("renderBenchmarkCsv");
    expect(source).toContain("renderRubricMarkdown");

    const sanitizeCalls = source.match(/sanitizeSensitiveText\(/g) ?? [];
    expect(sanitizeCalls.length).toBeGreaterThanOrEqual(4);
  });

  it("TC-09A-23 eval files contain zero hardcoded credential values (NFR-04)", () => {
    const patterns = [
      new RegExp(["AI", "za"].join("") + "[0-9A-Za-z_-]{16,}"),
      new RegExp(["gs", "k_"].join("") + "[0-9A-Za-z_-]{16,}"),
      new RegExp(["gh", "p_"].join("") + "[0-9A-Za-z_-]{16,}"),
      new RegExp(["sk", "-"].join("") + "(?:proj-|live-|test-)?[0-9A-Za-z_-]{16,}"),
    ];
    for (const rel of [
      "tests/eval/benchmark-15-repos.ts",
      "tests/eval/benchmark-metrics.ts",
      "tests/eval/benchmark-metrics.test.ts",
      "tests/eval/benchmark-dataset.json",
    ]) {
      const content = readFileSync(path.join(ROOT, rel), "utf8");
      for (const pattern of patterns) {
        expect(pattern.test(content), `${rel} matched ${pattern}`).toBe(false);
      }
    }
  });
});
