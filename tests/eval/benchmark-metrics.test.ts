import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderAtsResumePdfBuffer } from "@/components/cv/AtsResumePdf";
import {
  buildFiveBenchmarkCvProfiles,
  parseNonNegativeIntEnv,
  parseOptionalPositiveIntEnv,
  verifyAtsPdfBuffer,
} from "./benchmark-15-repos";
import {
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
} from "./benchmark-metrics";

function loadDataset(): BenchmarkDatasetEntry[] {
  const datasetPath = path.resolve(process.cwd(), "tests/eval/benchmark-dataset.json");
  return JSON.parse(readFileSync(datasetPath, "utf8")) as BenchmarkDatasetEntry[];
}

function makeRepoResult(overrides: Partial<RepoBenchmarkResult> = {}): RepoBenchmarkResult {
  const groundTruthTech = overrides.groundTruthTech ?? ["TypeScript", "Next.js", "Prisma", "PostgreSQL"];
  const predictedTech = overrides.predictedTech ?? ["TypeScript", "Next.js", "Prisma", "PostgreSQL"];
  return {
    id: "REPO-01",
    fullName: "NTH236/GitFolio-AI",
    category: "TypeScript/JS",
    hasReadme: false,
    defaultBranch: "main",
    commitSha: "abcdef1234567890",
    providerUsed: "GEMINI",
    modelId: "gemini-2.5-flash",
    fallbackTriggered: false,
    fallbackReasons: [],
    latencyMs: 3200,
    promptTokens: 1200,
    completionTokens: 450,
    totalTokens: 1650,
    toolCallsCount: 2,
    ungroundedFilteredCount: 1,
    schemaValid: true,
    readmeCompletenessPct: 100,
    readmeSectionsCompleted: 5,
    readmeSectionsTotal: 5,
    hasBalancedCodeFences: true,
    hasValidGfmTables: true,
    groundTruthTech,
    predictedTech,
    techMetrics: overrides.techMetrics ?? computeTechStackMetrics(predictedTech, groundTruthTech),
    oneLineSummary: "AI-powered GitHub portfolio and ATS CV generator.",
    cvHighlights: [
      "Built Next.js 15 App Router platform with Prisma and PostgreSQL.",
      "Implemented bounded multi-step GitHub repository inspection agent.",
      "Delivered 1-page ATS PDF export with Vietnamese typography support.",
    ],
    evidenceFiles: ["package.json", "prisma/schema.prisma", "Dockerfile"],
    confidenceScore: 0.92,
    ...overrides,
  };
}

function makePdfCheck(overrides: Partial<PdfBenchmarkCheck> = {}): PdfBenchmarkCheck {
  return {
    profileId: "CV-01",
    profileName: "Vietnamese Full-Stack Student",
    repoIds: ["REPO-01"],
    sizeBytes: 42_000,
    latencyMs: 480,
    hasPdfMagicHeader: true,
    withinSizeLimit: true,
    withinLatencyLimit: true,
    pdftotextPassed: true,
    extractedTextLength: 1400,
    pageCount: 1,
    expectedMarkersFound: true,
    passed: true,
    ...overrides,
  };
}

describe("benchmark-dataset.json integrity", () => {
  it("contains exactly 15 unique public repos across all 4 categories and README states", () => {
    const dataset = loadDataset();
    expect(dataset).toHaveLength(15);

    const ids = new Set<string>();
    const fullNames = new Set<string>();
    const categoryCounts: Record<string, number> = {
      "TypeScript/JS": 0,
      Python: 0,
      Java: 0,
      "Go/Rust/Docker": 0,
    };

    for (const entry of dataset) {
      expect(entry.id).toMatch(/^REPO-\d{2}$/);
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);

      const lowerFullName = entry.fullName.toLowerCase();
      expect(fullNames.has(lowerFullName)).toBe(false);
      fullNames.add(lowerFullName);

      expect(entry.fullName).toBe(`${entry.owner}/${entry.repo}`);
      expect(entry.defaultBranch.trim().length).toBeGreaterThan(0);
      expect(entry.notes.trim().length).toBeGreaterThan(10);
      expect(entry.groundTruthTech.length).toBeGreaterThan(0);
      expect(entry.groundTruthEvidence.length).toBeGreaterThan(0);

      // No duplicate canonical tech entries inside a repo's groundTruthTech
      const normalizedSet = new Set(entry.groundTruthTech.map(normalizeTechForEvaluation));
      expect(normalizedSet.size).toBe(entry.groundTruthTech.length);

      categoryCounts[entry.category] = (categoryCounts[entry.category] ?? 0) + 1;
    }

    expect(categoryCounts).toEqual({
      "TypeScript/JS": 4,
      Python: 4,
      Java: 4,
      "Go/Rust/Docker": 3,
    });

    // Mandatory repos specified in TASK-09 Part A
    expect(fullNames.has("nth236/gitfolio-ai")).toBe(true);
    expect(fullNames.has("nth236/spingboot")).toBe(true);
    expect(fullNames.has("nth236/alphabot")).toBe(true);
    expect(fullNames.has("nth236/order-management")).toBe(true);

    // Both hasReadme: true and hasReadme: false must be represented
    expect(dataset.some((d) => d.hasReadme)).toBe(true);
    expect(dataset.some((d) => !d.hasReadme)).toBe(true);
  });
});

describe("computeTechStackMetrics", () => {
  it("normalizes casing, trailing version numbers, and exact canonical aliases without substring inflation", () => {
    const metrics = computeTechStackMetrics(
      ["Next.js 15.5", "Node.js 24 LTS", "PostgreSQL (16)", "TypeScript 5.9.3", "tailwind"],
      ["Next.js", "Node.js", "PostgreSQL", "TypeScript", "Tailwind CSS", "Docker"]
    );

    expect(metrics.predictedCount).toBe(5);
    expect(metrics.groundTruthCount).toBe(6);
    expect(metrics.matched).toHaveLength(5);
    expect(metrics.hallucinated).toEqual([]);
    expect(metrics.missing).toEqual(["Docker"]);
    expect(metrics.precisionPct).toBe(100);
    expect(metrics.hallucinationRatePct).toBe(0);
    expect(metrics.recallPct).toBe(83.33);
  });

  it("refuses loose substring matches (JavaScript != Java, React Native != React, GraphQL != SQL)", () => {
    const metrics = computeTechStackMetrics(
      ["JavaScript", "React Native", "GraphQL", "TypeScript"],
      ["Java", "React", "SQL"]
    );

    expect(metrics.matched).toEqual([]);
    expect(metrics.hallucinated).toEqual(["JavaScript", "React Native", "GraphQL", "TypeScript"]);
    expect(metrics.missing).toEqual(["Java", "React", "SQL"]);
    expect(metrics.precisionPct).toBe(0);
    expect(metrics.recallPct).toBe(0);
    expect(metrics.hallucinationRatePct).toBe(100);
  });

  it("deduplicates repeated normalized predictions and penalizes hallucinations accurately", () => {
    const metrics = computeTechStackMetrics(
      ["Next.js", "next.js 15.5", "NEXTJS", "Kubernetes", "GraphQL"],
      ["Next.js", "TypeScript"]
    );

    expect(metrics.predictedCount).toBe(3);
    expect(metrics.matched).toEqual(["Next.js"]);
    expect(metrics.hallucinated).toEqual(["Kubernetes", "GraphQL"]);
    expect(metrics.missing).toEqual(["TypeScript"]);
    expect(metrics.precisionPct).toBe(33.33);
    expect(metrics.hallucinationRatePct).toBe(66.67);
    expect(metrics.recallPct).toBe(50);
  });

  it("handles empty predictions and empty ground truth without NaN", () => {
    const emptyPred = computeTechStackMetrics([], ["Python", "FastAPI"]);
    expect(emptyPred.precisionPct).toBe(0);
    expect(emptyPred.recallPct).toBe(0);
    expect(emptyPred.hallucinationRatePct).toBe(0);
    expect(emptyPred.missing).toEqual(["Python", "FastAPI"]);

    const emptyGt = computeTechStackMetrics(["Python"], []);
    expect(emptyGt.precisionPct).toBe(0);
    expect(emptyGt.recallPct).toBe(0);
    expect(emptyGt.hallucinationRatePct).toBe(100);
    expect(emptyGt.hallucinated).toEqual(["Python"]);
  });
});

describe("aggregateBenchmarkSummary & statistical helpers", () => {
  it("computes median and nearest-rank percentiles deterministically", () => {
    expect(computeMedian([])).toBe(0);
    expect(computeMedian([10, 30, 20])).toBe(20);
    expect(computeMedian([10, 40, 20, 30])).toBe(25);
    expect(computePercentile([], 95)).toBe(0);
    expect(computePercentile([100, 200, 300, 400, 500], 95)).toBe(500);
    expect(computePercentile([100, 200, 300, 400, 500], 50)).toBe(300);
  });

  it("aggregates LLM-only tokens/latencies separately from RULE_FALLBACK and evaluates SRS gates", () => {
    const results: RepoBenchmarkResult[] = [
      makeRepoResult({
        id: "REPO-01",
        providerUsed: "GEMINI",
        latencyMs: 4000,
        totalTokens: 2000,
        ungroundedFilteredCount: 2,
      }),
      makeRepoResult({
        id: "REPO-02",
        providerUsed: "GROQ",
        latencyMs: 6000,
        totalTokens: 2800,
        ungroundedFilteredCount: 1,
      }),
      makeRepoResult({
        id: "REPO-03",
        providerUsed: "RULE_FALLBACK",
        latencyMs: 120,
        totalTokens: 0,
        ungroundedFilteredCount: 0,
        readmeCompletenessPct: 80,
      }),
    ];
    const pdfChecks = [makePdfCheck({ profileId: "CV-01" }), makePdfCheck({ profileId: "CV-02" })];

    const summary = aggregateBenchmarkSummary(results, pdfChecks);

    expect(summary.totalRepos).toBe(3);
    expect(summary.llmRunCount).toBe(2);
    expect(summary.providerBreakdown).toEqual({
      GEMINI: 1,
      GROQ: 1,
      RULE_FALLBACK: 1,
      FAILED: 0,
    });
    expect(summary.avgTotalTokens).toBe(2400);
    expect(summary.avgLatencyMs).toBe(5000);
    expect(summary.medianLatencyMs).toBe(5000);
    expect(summary.p95LatencyMs).toBe(6000);
    expect(summary.totalUngroundedFilteredCount).toBe(3);
    expect(summary.avgPrecisionPct).toBe(100);
    expect(summary.avgHallucinationRatePct).toBe(0);
    expect(summary.zodValidityPct).toBe(100);
    expect(summary.avgReadmeCompletenessPct).toBe(93.33);
    expect(summary.atsPdfPassRatePct).toBe(100);

    expect(summary.srsGateEvaluation.techStackPrecision.passed).toBe(true);
    expect(summary.srsGateEvaluation.hallucinationRate.passed).toBe(true);
    expect(summary.srsGateEvaluation.zodValidity.passed).toBe(true);
    expect(summary.srsGateEvaluation.readmeCompleteness.passed).toBe(true);
    expect(summary.srsGateEvaluation.avgTotalTokens.passed).toBe(true);
    expect(summary.srsGateEvaluation.avgLatencyMs.passed).toBe(true);
    expect(summary.srsGateEvaluation.atsPdfReadability.passed).toBe(true);
  });

  it("handles zero-LLM-run and boundary failure scenarios honestly without false PASS", () => {
    const fallbackOnly = [
      makeRepoResult({
        providerUsed: "RULE_FALLBACK",
        totalTokens: 0,
        latencyMs: 50,
        predictedTech: ["TypeScript", "Kubernetes"],
        groundTruthTech: ["TypeScript", "Next.js"],
        schemaValid: false,
        readmeCompletenessPct: 60,
      }),
    ];
    const failedPdf = [makePdfCheck({ passed: false, pdftotextPassed: false })];

    const summary = aggregateBenchmarkSummary(fallbackOnly, failedPdf);

    expect(summary.llmRunCount).toBe(0);
    expect(summary.avgTotalTokens).toBeNull();
    expect(summary.avgLatencyMs).toBeNull();
    expect(summary.medianLatencyMs).toBeNull();
    expect(summary.p95LatencyMs).toBeNull();
    expect(summary.srsGateEvaluation.avgTotalTokens.passed).toBe(false);
    expect(summary.srsGateEvaluation.avgLatencyMs.passed).toBe(false);
    expect(summary.srsGateEvaluation.techStackPrecision.passed).toBe(false);
    expect(summary.srsGateEvaluation.hallucinationRate.passed).toBe(false);
    expect(summary.srsGateEvaluation.zodValidity.passed).toBe(false);
    expect(summary.srsGateEvaluation.readmeCompleteness.passed).toBe(false);
    expect(summary.srsGateEvaluation.atsPdfReadability.passed).toBe(false);

    // Empty run must fail all gates cleanly without NaN
    const emptySummary = aggregateBenchmarkSummary([], []);
    expect(emptySummary.totalRepos).toBe(0);
    expect(emptySummary.avgPrecisionPct).toBe(0);
    expect(
      Object.values(emptySummary.srsGateEvaluation).every((gate) => gate.passed === false)
    ).toBe(true);
  });

  it("enforces exact SRS threshold boundaries", () => {
    const failingBoundary = aggregateBenchmarkSummary(
      [
        makeRepoResult({
          latencyMs: 15_001,
          totalTokens: 3001,
          readmeCompletenessPct: 79.99,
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
        }),
      ],
      [makePdfCheck({ passed: true }), makePdfCheck({ profileId: "CV-02", passed: false })]
    );

    expect(failingBoundary.srsGateEvaluation.techStackPrecision.passed).toBe(false);
    expect(failingBoundary.srsGateEvaluation.hallucinationRate.passed).toBe(false);
    expect(failingBoundary.srsGateEvaluation.readmeCompleteness.passed).toBe(false);
    expect(failingBoundary.srsGateEvaluation.avgTotalTokens.passed).toBe(false);
    expect(failingBoundary.srsGateEvaluation.p95LatencyMs.passed).toBe(false);
    expect(failingBoundary.srsGateEvaluation.avgLatencyMs.passed).toBe(false);
    expect(failingBoundary.srsGateEvaluation.atsPdfReadability.passed).toBe(false);
  });

  it("enforces SRS NFR-01 p95 latency <= 15000ms even when mean latency is below 15000ms (BUG-09-01 regression)", () => {
    const tailSpikeResults = Array.from({ length: 15 }, (_, index) =>
      makeRepoResult({
        id: `REPO-${String(index + 1).padStart(2, "0")}`,
        providerUsed: "GEMINI",
        latencyMs: index === 14 ? 30_000 : 1_000,
        totalTokens: 1_200,
      })
    );
    const summary = aggregateBenchmarkSummary(tailSpikeResults, [makePdfCheck()]);

    expect(summary.avgLatencyMs).toBe(2933.33);
    expect(summary.p95LatencyMs).toBe(30_000);
    expect(summary.srsGateEvaluation.p95LatencyMs.observed).toBe(30_000);
    expect(summary.srsGateEvaluation.p95LatencyMs.passed).toBe(false);
    expect(summary.srsGateEvaluation.avgLatencyMs.observed).toBe(30_000);
    expect(summary.srsGateEvaluation.avgLatencyMs.passed).toBe(false);
  });
});

describe("renderBenchmarkCsv & renderRubricMarkdown", () => {
  it("escapes commas, double quotes, and newlines per RFC-4180", () => {
    expect(escapeCsvField("plain")).toBe("plain");
    expect(escapeCsvField('has, "quote"\nline2')).toBe('"has, ""quote""\nline2"');

    const csv = renderBenchmarkCsv([
      makeRepoResult({
        id: "REPO-01",
        errorMessage: 'Upstream error: "429", retry\nlater',
      }),
    ]);

    expect(csv.startsWith("id,fullName,category,")).toBe(true);
    expect(csv).toContain('"Upstream error: ""429"", retry\nlater"');
  });

  it("generates a human rubric markdown worksheet with strictly blank score cells", () => {
    const md = renderRubricMarkdown([
      makeRepoResult({ id: "REPO-01", fullName: "NTH236/GitFolio-AI" }),
      makeRepoResult({ id: "REPO-09", fullName: "NTH236/SpingBoot", category: "Java" }),
    ]);

    expect(md).toContain("### REPO-01 — `NTH236/GitFolio-AI`");
    expect(md).toContain("### REPO-09 — `NTH236/SpingBoot`");
    expect(md).toContain("| Relevance (1-5) | Accuracy (1-5) | Clarity (1-5) | Average | Evaluator Notes |");
    expect(md).toContain("| | | | | |");
    expect(md).toContain("| REPO-01 (`NTH236/GitFolio-AI`) | TypeScript/JS | GEMINI | | | | |");
    expect(md).toContain("| **Macro Average** | — | — | | | | |");
  });
});

describe("benchmark runner offline helpers & strict PDF verification", () => {
  it("parses env integer options safely", () => {
    expect(parseOptionalPositiveIntEnv(undefined, 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("0", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("-3", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("5", 15)).toBe(5);
    expect(parseOptionalPositiveIntEnv("5abc", 15)).toBeNull();
    expect(parseOptionalPositiveIntEnv("99", 15)).toBe(15);

    expect(parseNonNegativeIntEnv(undefined, 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("0", 7000)).toBe(0);
    expect(parseNonNegativeIntEnv("-10", 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("2500ms", 7000)).toBe(7000);
    expect(parseNonNegativeIntEnv("2500", 7000)).toBe(2500);
  });

  it(
    "builds 5 valid CV profiles including Vietnamese diacritics and verifies real offline ATS PDF",
    async () => {
      const sampleResults = [
        makeRepoResult({ id: "REPO-01", fullName: "NTH236/GitFolio-AI", category: "TypeScript/JS" }),
        makeRepoResult({
          id: "REPO-05",
          fullName: "testdrivenio/fastapi-crud-async",
          category: "Python",
          predictedTech: ["Python", "FastAPI", "PostgreSQL", "Docker"],
        }),
        makeRepoResult({
          id: "REPO-09",
          fullName: "NTH236/SpingBoot",
          category: "Java",
          predictedTech: ["Java", "Spring Boot", "Maven", "MySQL"],
        }),
        makeRepoResult({
          id: "REPO-14",
          fullName: "tokio-rs/mini-redis",
          category: "Go/Rust/Docker",
          predictedTech: ["Rust", "Tokio", "Clap"],
        }),
      ];

      const profiles = buildFiveBenchmarkCvProfiles(sampleResults);
      expect(profiles).toHaveLength(5);
      expect(profiles[0]?.cvData.header.fullName).toBe("Nguyễn Văn Minh");
      expect(profiles[0]?.cvData.education[0]?.institution).toContain(
        "Đại học Công nghệ Thông tin"
      );

      // Reject non-PDF buffer strictly (never false PASS)
      const invalidCheck = verifyAtsPdfBuffer({
        profileId: "CV-BAD",
        profileName: "Invalid Buffer",
        repoIds: ["REPO-01"],
        pdfBuffer: Buffer.from("NOT_A_PDF", "utf8"),
        latencyMs: 10,
        expectedMarkers: ["NGUYỄN VĂN MINH"],
        extractTextFn: () => "NGUYỄN VĂN MINH\f",
      });
      expect(invalidCheck.hasPdfMagicHeader).toBe(false);
      expect(invalidCheck.passed).toBe(false);

      // Render Profile 1 offline and verify strict checks
      const pdfBuffer = await renderAtsResumePdfBuffer(profiles[0]!.cvData);

      // Missing pdftotext binary must NEVER fake PASS
      const missingBinCheck = verifyAtsPdfBuffer({
        profileId: "CV-NOBIN",
        profileName: "Missing Binary Check",
        repoIds: ["REPO-01"],
        pdfBuffer,
        latencyMs: 450,
        expectedMarkers: profiles[0]!.expectedMarkers,
        extractTextFn: () => {
          throw new Error("spawnSync pdftotext ENOENT");
        },
      });
      expect(missingBinCheck.pdftotextPassed).toBe(false);
      expect(missingBinCheck.passed).toBe(false);

      // Latency > 3000ms must fail strict ATS latency limit
      const slowCheck = verifyAtsPdfBuffer({
        profileId: "CV-SLOW",
        profileName: "Slow Render Check",
        repoIds: ["REPO-01"],
        pdfBuffer,
        latencyMs: 3_001,
        expectedMarkers: profiles[0]!.expectedMarkers,
        extractTextFn: () => "NGUYỄN VĂN MINH Đại học Công nghệ Thông tin\f",
      });
      expect(slowCheck.withinLatencyLimit).toBe(false);
      expect(slowCheck.passed).toBe(false);

      // 2-page PDF must fail strict 1-page ATS gate
      const twoPageCheck = verifyAtsPdfBuffer({
        profileId: "CV-2PAGE",
        profileName: "Two Page Check",
        repoIds: ["REPO-01"],
        pdfBuffer,
        latencyMs: 450,
        expectedMarkers: profiles[0]!.expectedMarkers,
        extractTextFn: () => "NGUYỄN VĂN MINH Đại học Công nghệ Thông tin\fPage 2 overflow\f",
      });
      expect(twoPageCheck.pageCount).toBe(2);
      expect(twoPageCheck.pdftotextPassed).toBe(false);
      expect(twoPageCheck.passed).toBe(false);

      // Real pdftotext verification when poppler-utils is installed on host
      const hasPdftotext = !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;
      const validCheck = verifyAtsPdfBuffer({
        profileId: profiles[0]!.profileId,
        profileName: profiles[0]!.profileName,
        repoIds: profiles[0]!.cvData.projects.map((p) => p.repositoryId),
        pdfBuffer,
        latencyMs: 450,
        expectedMarkers: profiles[0]!.expectedMarkers,
        ...(hasPdftotext
          ? {}
          : { extractTextFn: () => "NGUYỄN VĂN MINH Đại học Công nghệ Thông tin\f" }),
      });

      expect(validCheck.hasPdfMagicHeader).toBe(true);
      expect(validCheck.withinSizeLimit).toBe(true);
      expect(validCheck.withinLatencyLimit).toBe(true);
      expect(validCheck.pdftotextPassed).toBe(true);
      expect(validCheck.pageCount).toBe(1);
      expect(validCheck.expectedMarkersFound).toBe(true);
      expect(validCheck.passed).toBe(true);
    },
    15_000
  );
});
