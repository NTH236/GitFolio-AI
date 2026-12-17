import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Octokit } from "@octokit/rest";
import {
  AgentProviderError,
  AgentSchemaValidationError,
  analyzeRepositoryWithAgent,
  resolveDefaultModelId,
  sanitizeSensitiveText,
} from "@/agent/analyzer";
import { parseDeterministicRepositoryAnalysis } from "@/agent/fallback";
import { analysisResultSchema, type AnalysisResult } from "@/agent/schemas";
import { renderAtsResumePdfBuffer } from "@/components/cv/AtsResumePdf";
import {
  cvDataSchema,
  deduplicateAndCategorizeSkills,
  type CvData,
  type CvProjectItem,
} from "@/services/portfolio.service";
import {
  evaluateReadmeCompleteness,
  renderPolishedReadmeMarkdown,
} from "@/services/readme-template";
import {
  aggregateBenchmarkSummary,
  computeTechStackMetrics,
  renderBenchmarkCsv,
  renderRubricMarkdown,
  type BenchmarkDatasetEntry,
  type BenchmarkProviderOutcome,
  type PdfBenchmarkCheck,
  type RepoBenchmarkResult,
} from "./benchmark-metrics";

const MAX_ATS_PDF_SIZE_BYTES = 500 * 1024;
const MAX_ATS_PDF_LATENCY_MS = 3_000;
const DEFAULT_BENCHMARK_DELAY_MS = 7_000;

export interface BenchmarkCvProfileSpec {
  profileId: string;
  profileName: string;
  expectedMarkers: string[];
  cvData: CvData;
}

export function parseOptionalPositiveIntEnv(
  raw: string | undefined,
  maxAllowed?: number
): number | null {
  const trimmed = raw?.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return maxAllowed !== undefined ? Math.min(parsed, maxAllowed) : parsed;
}

export function parseNonNegativeIntEnv(raw: string | undefined, fallback: number): number {
  const trimmed = raw?.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}

function truncateText(value: string, maxLen: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLen) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(1, maxLen - 3)).trimEnd()}...`;
}

function toCvProjectItem(result: RepoBenchmarkResult, order: number): CvProjectItem {
  const highlights = (
    result.cvHighlights.length > 0
      ? result.cvHighlights
      : [result.oneLineSummary || `Engineered ${result.fullName} repository.`]
  )
    .map((h) => truncateText(h, 310))
    .filter((h) => h.length > 0)
    .slice(0, 4);

  const techStack = (
    result.predictedTech.length > 0 ? result.predictedTech : result.groundTruthTech
  )
    .map((t) => truncateText(t, 58))
    .filter((t) => t.length > 0)
    .slice(0, 12);

  const repoName = result.fullName.split("/")[1] || result.fullName;
  const providerUsed =
    result.providerUsed === "GEMINI" ||
    result.providerUsed === "GROQ" ||
    result.providerUsed === "RULE_FALLBACK"
      ? result.providerUsed
      : undefined;

  return {
    repositoryId: result.id,
    fullName: result.fullName,
    title: truncateText(repoName.replace(/[-_]+/g, " "), 150),
    repoUrl: `https://github.com/${result.fullName}`,
    techStack,
    highlights,
    ...(providerUsed ? { providerUsed } : {}),
    ...(result.confidenceScore !== null ? { confidenceScore: result.confidenceScore } : {}),
    visible: true,
    order,
  };
}

function selectReposForProfile(
  allResults: readonly RepoBenchmarkResult[],
  preferredCategories: readonly string[],
  maxProjects: number
): RepoBenchmarkResult[] {
  const primary = allResults.filter((r) => preferredCategories.includes(r.category));
  const fallback = allResults.filter((r) => !preferredCategories.includes(r.category));
  const combined = [...primary, ...fallback];
  const unique: RepoBenchmarkResult[] = [];
  const seen = new Set<string>();
  for (const item of combined) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
    if (unique.length >= maxProjects) {
      break;
    }
  }
  return unique;
}

/**
 * Builds 5 diverse, schema-valid CV profiles combining benchmarked repositories,
 * including Profile 1 with Vietnamese diacritics to verify Unicode ATS PDF rendering.
 */
export function buildFiveBenchmarkCvProfiles(
  results: readonly RepoBenchmarkResult[]
): BenchmarkCvProfileSpec[] {
  const definitions: Array<{
    profileId: string;
    profileName: string;
    header: CvData["header"];
    education: CvData["education"];
    experience: CvData["experience"];
    preferredCategories: readonly string[];
    maxProjects: number;
    expectedMarkers: string[];
  }> = [
    {
      profileId: "CV-01",
      profileName: "Vietnamese Full-Stack Student (Diacritics)",
      header: {
        fullName: "Nguyễn Văn Minh",
        headline: "Full-Stack TypeScript & Cloud Software Engineering Intern",
        email: "minh.nguyen@example.edu.vn",
        githubUrl: "https://github.com/NTH236",
        linkedinUrl: "https://linkedin.com/in/nguyen-van-minh-dev",
      },
      education: [
        {
          id: "edu-vn-1",
          institution: "Đại học Công nghệ Thông tin — ĐHQG TP.HCM",
          major: "Kỹ thuật Phần mềm (Software Engineering)",
          periodOrGpa: "2022 – 2026 | GPA: 3.68 / 4.0",
        },
      ],
      experience: [
        {
          id: "exp-vn-1",
          organization: "UIT Web & AI Lab",
          role: "Undergraduate Research Assistant",
          period: "Jun 2025 – Present",
          highlights: [
            "Built automated TypeScript and PostgreSQL developer tools with CI/CD quality gates.",
          ],
        },
      ],
      preferredCategories: ["TypeScript/JS", "Go/Rust/Docker"],
      maxProjects: 3,
      expectedMarkers: ["NGUYỄN VĂN MINH", "Đại học Công nghệ Thông tin"],
    },
    {
      profileId: "CV-02",
      profileName: "Python Backend & API Intern",
      header: {
        fullName: "Alex Tran",
        headline: "Python Backend Engineer (FastAPI, Flask, Django, PostgreSQL)",
        email: "alex.tran@example.com",
        githubUrl: "https://github.com/alex-tran-py",
        linkedinUrl: "https://linkedin.com/in/alex-tran-py",
      },
      education: [
        {
          id: "edu-py-1",
          institution: "Ho Chi Minh City University of Science",
          major: "B.S. in Computer Science",
          periodOrGpa: "2022 – 2026 | GPA: 3.55 / 4.0",
        },
      ],
      experience: [],
      preferredCategories: ["Python"],
      maxProjects: 3,
      expectedMarkers: ["ALEX TRAN", "University of Science"],
    },
    {
      profileId: "CV-03",
      profileName: "Java Enterprise & Microservices Fresher",
      header: {
        fullName: "Linh Pham",
        headline: "Java 21 & Spring Boot Backend Developer",
        email: "linh.pham@example.com",
        githubUrl: "https://github.com/linh-pham-java",
        linkedinUrl: "https://linkedin.com/in/linh-pham-java",
      },
      education: [
        {
          id: "edu-java-1",
          institution: "FPT University",
          major: "B.Eng. in Software Engineering",
          periodOrGpa: "2022 – 2026 | GPA: 3.60 / 4.0",
        },
      ],
      experience: [
        {
          id: "exp-java-1",
          organization: "Saigon FinTech Solutions",
          role: "Backend Java Intern",
          period: "Jan 2026 – Apr 2026",
          highlights: [
            "Implemented Spring Boot REST APIs with Spring Data JPA, JWT authentication, and Maven builds.",
          ],
        },
      ],
      preferredCategories: ["Java"],
      maxProjects: 3,
      expectedMarkers: ["LINH PHAM", "FPT University"],
    },
    {
      profileId: "CV-04",
      profileName: "Systems & DevOps Engineer",
      header: {
        fullName: "David Chen",
        headline: "Systems, Go/Rust & Container Infrastructure Engineer",
        email: "david.chen@example.com",
        githubUrl: "https://github.com/david-chen-sys",
        linkedinUrl: "https://linkedin.com/in/david-chen-sys",
      },
      education: [
        {
          id: "edu-sys-1",
          institution: "Hanoi University of Science and Technology",
          major: "B.Eng. in Computer Engineering",
          periodOrGpa: "2021 – 2025 | GPA: 3.72 / 4.0",
        },
      ],
      experience: [],
      preferredCategories: ["Go/Rust/Docker"],
      maxProjects: 3,
      expectedMarkers: ["DAVID CHEN", "Hanoi University"],
    },
    {
      profileId: "CV-05",
      profileName: "Polyglot 6-Project Stress Profile (1-Page Fit)",
      header: {
        fullName: "Hoàng Anh Tuấn",
        headline: "Polyglot Software Engineer — Full-Stack, Backend & DevOps",
        email: "tuan.hoang@example.edu.vn",
        githubUrl: "https://github.com/tuan-hoang-dev",
        linkedinUrl: "https://linkedin.com/in/tuan-hoang-dev",
      },
      education: [
        {
          id: "edu-poly-1",
          institution: "Ho Chi Minh City University of Technology (HCMUT)",
          major: "Computer Science & Engineering",
          periodOrGpa: "2022 – 2026 | GPA: 3.81 / 4.0",
        },
      ],
      experience: [
        {
          id: "exp-poly-1",
          organization: "CloudScale Vietnam",
          role: "Software Engineering Intern",
          period: "May 2025 – Sep 2025",
          highlights: [
            "Containerized polyglot TypeScript, Python, and Go services with Docker and automated CI checks.",
          ],
        },
      ],
      preferredCategories: ["TypeScript/JS", "Python", "Java", "Go/Rust/Docker"],
      maxProjects: 6,
      expectedMarkers: ["HOÀNG ANH TUẤN", "HCMUT"],
    },
  ];

  return definitions.map((def) => {
    const selected = selectReposForProfile(results, def.preferredCategories, def.maxProjects);
    const projects = selected.map((repo, idx) => toCvProjectItem(repo, idx));
    const skills = deduplicateAndCategorizeSkills(projects.map((p) => p.techStack));

    const cvData = cvDataSchema.parse({
      header: def.header,
      skills,
      projects,
      education: def.education,
      experience: def.experience,
    });

    return {
      profileId: def.profileId,
      profileName: def.profileName,
      expectedMarkers: def.expectedMarkers,
      cvData,
    };
  });
}

/**
 * Strictly validates a rendered ATS PDF buffer via magic header, size, latency,
 * and real `pdftotext` extraction (never fakes pass when `pdftotext` is unavailable).
 */
export function verifyAtsPdfBuffer(params: {
  profileId: string;
  profileName: string;
  repoIds: string[];
  pdfBuffer: Buffer;
  latencyMs: number;
  expectedMarkers: readonly string[];
  extractTextFn?: (pdfPath: string) => string;
}): PdfBenchmarkCheck {
  const sizeBytes = params.pdfBuffer.byteLength;
  const hasPdfMagicHeader =
    sizeBytes >= 5 && params.pdfBuffer.subarray(0, 5).toString("latin1") === "%PDF-";
  const withinSizeLimit = sizeBytes > 0 && sizeBytes <= MAX_ATS_PDF_SIZE_BYTES;
  const withinLatencyLimit = params.latencyMs <= MAX_ATS_PDF_LATENCY_MS;

  let pdftotextPassed = false;
  let extractedTextLength = 0;
  let pageCount: number | null = null;
  let expectedMarkersFound = false;
  let errorMessage: string | undefined;

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "gitfolio-eval-pdf-"));
  const tmpPdfPath = path.join(tmpDir, `${params.profileId}.pdf`);

  try {
    writeFileSync(tmpPdfPath, params.pdfBuffer);
    const extracted = params.extractTextFn
      ? params.extractTextFn(tmpPdfPath)
      : execFileSync("pdftotext", [tmpPdfPath, "-"], {
          encoding: "utf8",
          timeout: 10_000,
        });

    const normalizedText = extracted.replace(/\s+/g, " ").trim();
    extractedTextLength = normalizedText.length;

    // pdftotext emits a trailing form feed (\f) after each page
    const rawPages = extracted.split("\f").filter((segment) => segment.trim().length > 0);
    pageCount = rawPages.length;

    const lowerExtracted = normalizedText.toLowerCase();
    expectedMarkersFound = params.expectedMarkers.every((marker) =>
      lowerExtracted.includes(marker.toLowerCase())
    );

    pdftotextPassed =
      extractedTextLength > 0 && pageCount === 1 && expectedMarkersFound;

    if (!pdftotextPassed) {
      errorMessage = `pdftotext check failed (len=${extractedTextLength}, pages=${pageCount}, markersFound=${expectedMarkersFound})`;
    }
  } catch (error) {
    pdftotextPassed = false;
    errorMessage = sanitizeSensitiveText(
      `pdftotext execution failed: ${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  const passed =
    hasPdfMagicHeader &&
    withinSizeLimit &&
    withinLatencyLimit &&
    pdftotextPassed &&
    expectedMarkersFound;

  return {
    profileId: params.profileId,
    profileName: params.profileName,
    repoIds: params.repoIds,
    sizeBytes,
    latencyMs: params.latencyMs,
    hasPdfMagicHeader,
    withinSizeLimit,
    withinLatencyLimit,
    pdftotextPassed,
    extractedTextLength,
    pageCount,
    expectedMarkersFound,
    passed,
    ...(errorMessage ? { errorMessage } : {}),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function benchmarkSingleRepository(
  entry: BenchmarkDatasetEntry,
  octokit: Octokit,
  githubToken: string | undefined
): Promise<RepoBenchmarkResult> {
  const startedAt = performance.now();
  const fallbackReasons: string[] = [];

  try {
    const repoResponse = await octokit.repos.get({
      owner: entry.owner,
      repo: entry.repo,
    });
    const repoData = repoResponse.data;
    const defaultBranch = repoData.default_branch || entry.defaultBranch || "main";
    const description = repoData.description ?? null;
    const primaryLanguage = repoData.language ?? null;
    const stars = repoData.stargazers_count ?? 0;
    const htmlUrl = repoData.html_url || `https://github.com/${entry.fullName}`;

    const [branchResponse, languagesResponse] = await Promise.all([
      octokit.repos.getBranch({
        owner: entry.owner,
        repo: entry.repo,
        branch: defaultBranch,
      }),
      octokit.repos.listLanguages({
        owner: entry.owner,
        repo: entry.repo,
      }),
    ]);

    const commitSha = branchResponse.data.commit.sha;
    const languages: Record<string, number> = {};
    for (const [lang, bytes] of Object.entries(languagesResponse.data ?? {})) {
      if (typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0) {
        languages[lang] = bytes;
      }
    }

    let analysis: AnalysisResult | null = null;
    let providerUsed: BenchmarkProviderOutcome = "FAILED";
    let modelId: string | null = null;
    let fallbackTriggered = false;
    let latencyMs = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let toolCallsCount = 0;
    let ungroundedFilteredCount = 0;

    // Tier 1: Gemini primary
    const geminiModelId = resolveDefaultModelId("GEMINI");
    try {
      const geminiOutput = await analyzeRepositoryWithAgent({
        repositoryId: entry.id,
        owner: entry.owner,
        repo: entry.repo,
        branch: defaultBranch,
        description,
        primaryLanguage,
        initialLanguages: languages,
        provider: "GEMINI",
        modelId: geminiModelId,
        apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
        githubAccessToken: githubToken,
        octokit,
      });

      analysis = geminiOutput.result;
      providerUsed = "GEMINI";
      modelId = geminiModelId;
      latencyMs = geminiOutput.telemetry.latencyMs;
      promptTokens = geminiOutput.telemetry.promptTokens;
      completionTokens = geminiOutput.telemetry.completionTokens;
      totalTokens = geminiOutput.telemetry.totalTokens;
      toolCallsCount = geminiOutput.telemetry.toolCallsCount;
      ungroundedFilteredCount = geminiOutput.telemetry.ungroundedFilteredCount;
    } catch (geminiError) {
      if (
        !(geminiError instanceof AgentProviderError) &&
        !(geminiError instanceof AgentSchemaValidationError)
      ) {
        throw geminiError;
      }

      fallbackTriggered = true;
      fallbackReasons.push(
        sanitizeSensitiveText(`GEMINI failed: ${geminiError.message}`)
      );

      // Tier 2: Groq secondary
      const groqModelId = resolveDefaultModelId("GROQ");
      try {
        const groqOutput = await analyzeRepositoryWithAgent({
          repositoryId: entry.id,
          owner: entry.owner,
          repo: entry.repo,
          branch: defaultBranch,
          description,
          primaryLanguage,
          initialLanguages: languages,
          provider: "GROQ",
          modelId: groqModelId,
          apiKey: process.env.GROQ_API_KEY,
          githubAccessToken: githubToken,
          octokit,
        });

        analysis = groqOutput.result;
        providerUsed = "GROQ";
        modelId = groqModelId;
        latencyMs = groqOutput.telemetry.latencyMs;
        promptTokens = groqOutput.telemetry.promptTokens;
        completionTokens = groqOutput.telemetry.completionTokens;
        totalTokens = groqOutput.telemetry.totalTokens;
        toolCallsCount = groqOutput.telemetry.toolCallsCount;
        ungroundedFilteredCount = groqOutput.telemetry.ungroundedFilteredCount;
      } catch (groqError) {
        if (
          !(groqError instanceof AgentProviderError) &&
          !(groqError instanceof AgentSchemaValidationError)
        ) {
          throw groqError;
        }

        fallbackReasons.push(
          sanitizeSensitiveText(`GROQ failed: ${groqError.message}`)
        );

        // Tier 3: Deterministic Rule-Based Fallback
        const fallbackStarted = performance.now();
        analysis = await parseDeterministicRepositoryAnalysis({
          repo: {
            name: entry.repo,
            fullName: entry.fullName,
            description,
            primaryLanguage,
            languagesJson: languages,
            defaultBranch,
            stars,
            htmlUrl,
          },
          owner: entry.owner,
          repoName: entry.repo,
          octokit,
          githubAccessToken: githubToken,
        });
        providerUsed = "RULE_FALLBACK";
        modelId = "deterministic-rule-parser";
        latencyMs = Math.max(0, Math.round(performance.now() - fallbackStarted));
        promptTokens = 0;
        completionTokens = 0;
        totalTokens = 0;
        toolCallsCount = 1;
        ungroundedFilteredCount = 0;
      }
    }

    const parsed = analysisResultSchema.safeParse(analysis);
    const schemaValid = parsed.success;
    const validAnalysis = parsed.success ? parsed.data : analysis;

    const renderedReadme = renderPolishedReadmeMarkdown({
      repository: {
        name: entry.repo,
        fullName: entry.fullName,
        htmlUrl,
        defaultBranch,
        description,
        primaryLanguage,
      },
      analysis: validAnalysis,
    });
    const completeness = evaluateReadmeCompleteness(renderedReadme);
    const readmeCompletenessPct =
      Math.round((completeness.completedCount / completeness.totalCount) * 10000) / 100;

    const predictedTech = validAnalysis?.techStack ?? [];
    const techMetrics = computeTechStackMetrics(predictedTech, entry.groundTruthTech);

    return {
      id: entry.id,
      fullName: entry.fullName,
      category: entry.category,
      hasReadme: entry.hasReadme,
      defaultBranch,
      commitSha,
      providerUsed,
      modelId,
      fallbackTriggered,
      fallbackReasons,
      latencyMs,
      promptTokens,
      completionTokens,
      totalTokens,
      toolCallsCount,
      ungroundedFilteredCount,
      schemaValid,
      readmeCompletenessPct,
      readmeSectionsCompleted: completeness.completedCount,
      readmeSectionsTotal: completeness.totalCount,
      hasBalancedCodeFences: completeness.hasBalancedCodeFences,
      hasValidGfmTables: completeness.hasValidGfmTables,
      groundTruthTech: entry.groundTruthTech,
      predictedTech,
      techMetrics,
      oneLineSummary: validAnalysis?.oneLineSummary ?? "",
      cvHighlights: validAnalysis?.cvHighlights ?? [],
      evidenceFiles: validAnalysis?.evidenceFiles ?? [],
      confidenceScore: validAnalysis?.confidenceScore ?? null,
    };
  } catch (error) {
    const elapsedMs = Math.max(0, Math.round(performance.now() - startedAt));
    const safeError = sanitizeSensitiveText(
      error instanceof Error ? error.message : String(error)
    );
    return {
      id: entry.id,
      fullName: entry.fullName,
      category: entry.category,
      hasReadme: entry.hasReadme,
      defaultBranch: entry.defaultBranch,
      commitSha: "",
      providerUsed: "FAILED",
      modelId: null,
      fallbackTriggered: fallbackReasons.length > 0,
      fallbackReasons,
      latencyMs: elapsedMs,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      toolCallsCount: 0,
      ungroundedFilteredCount: 0,
      schemaValid: false,
      readmeCompletenessPct: 0,
      readmeSectionsCompleted: 0,
      readmeSectionsTotal: 5,
      hasBalancedCodeFences: false,
      hasValidGfmTables: false,
      groundTruthTech: entry.groundTruthTech,
      predictedTech: [],
      techMetrics: computeTechStackMetrics([], entry.groundTruthTech),
      oneLineSummary: "",
      cvHighlights: [],
      evidenceFiles: [],
      confidenceScore: null,
      errorMessage: safeError,
    };
  }
}

async function runBenchmarkCli(): Promise<void> {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const datasetPath = path.join(currentDir, "benchmark-dataset.json");
  const resultsDir = path.join(currentDir, "results");

  const rawDataset = JSON.parse(readFileSync(datasetPath, "utf8")) as BenchmarkDatasetEntry[];
  const limit = parseOptionalPositiveIntEnv(process.env.BENCHMARK_LIMIT, rawDataset.length);
  const delayMs = parseNonNegativeIntEnv(
    process.env.BENCHMARK_DELAY_MS,
    DEFAULT_BENCHMARK_DELAY_MS
  );
  const dataset = limit ? rawDataset.slice(0, limit) : rawDataset;

  const githubToken = process.env.GITHUB_TOKEN?.trim() || undefined;
  if (!githubToken) {
    console.warn(
      "[WARN] GITHUB_TOKEN is not set in process.env. Unauthenticated GitHub API requests are limited to 60 req/hr."
    );
  }

  const octokit = new Octokit(githubToken ? { auth: githubToken } : {});

  console.log(
    `[EVAL] Starting GitFolio AI benchmark on ${dataset.length} repositories (delay=${delayMs}ms, primary=${resolveDefaultModelId("GEMINI")}, secondary=${resolveDefaultModelId("GROQ")})`
  );

  const results: RepoBenchmarkResult[] = [];
  for (let i = 0; i < dataset.length; i += 1) {
    const entry = dataset[i]!;
    const result = await benchmarkSingleRepository(entry, octokit, githubToken);
    results.push(result);

    const idxLabel = `${String(i + 1).padStart(2, "0")}/${String(dataset.length).padStart(2, "0")}`;
    console.log(
      `[${idxLabel}] ${result.fullName} | provider=${result.providerUsed} | precision=${result.techMetrics.precisionPct.toFixed(2)}% | hallu=${result.techMetrics.hallucinationRatePct.toFixed(2)}% | readme=${result.readmeCompletenessPct.toFixed(0)}% | tokens=${result.totalTokens} | latency=${result.latencyMs}ms | valid=${result.schemaValid}`
    );

    if (i < dataset.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }

  // Render & verify 5 diverse ATS CV PDF profiles
  console.log("[EVAL] Generating and verifying 5 ATS CV PDF profiles via pdftotext...");
  const profiles = buildFiveBenchmarkCvProfiles(results);
  const pdfChecks: PdfBenchmarkCheck[] = [];

  for (const profile of profiles) {
    const pdfStart = performance.now();
    try {
      const pdfBuffer = await renderAtsResumePdfBuffer(profile.cvData);
      const pdfLatencyMs = Math.max(0, Math.round(performance.now() - pdfStart));
      const check = verifyAtsPdfBuffer({
        profileId: profile.profileId,
        profileName: profile.profileName,
        repoIds: profile.cvData.projects.map((p) => p.repositoryId),
        pdfBuffer,
        latencyMs: pdfLatencyMs,
        expectedMarkers: profile.expectedMarkers,
      });
      pdfChecks.push(check);
      console.log(
        `[PDF] ${check.profileId} (${check.profileName}) | passed=${check.passed} | size=${(check.sizeBytes / 1024).toFixed(1)}KB | latency=${check.latencyMs}ms | pages=${check.pageCount ?? "N/A"} | pdftotext=${check.pdftotextPassed}`
      );
    } catch (error) {
      const pdfLatencyMs = Math.max(0, Math.round(performance.now() - pdfStart));
      const safeError = sanitizeSensitiveText(
        error instanceof Error ? error.message : String(error)
      );
      const failedCheck: PdfBenchmarkCheck = {
        profileId: profile.profileId,
        profileName: profile.profileName,
        repoIds: profile.cvData.projects.map((p) => p.repositoryId),
        sizeBytes: 0,
        latencyMs: pdfLatencyMs,
        hasPdfMagicHeader: false,
        withinSizeLimit: false,
        withinLatencyLimit: pdfLatencyMs <= MAX_ATS_PDF_LATENCY_MS,
        pdftotextPassed: false,
        extractedTextLength: 0,
        pageCount: null,
        expectedMarkersFound: false,
        passed: false,
        errorMessage: safeError,
      };
      pdfChecks.push(failedCheck);
      console.log(`[PDF] ${failedCheck.profileId} FAILED: ${safeError}`);
    }
  }

  const summary = aggregateBenchmarkSummary(results, pdfChecks);

  mkdirSync(resultsDir, { recursive: true });
  const jsonOutputPath = path.join(resultsDir, "benchmark-15-repos-results.json");
  const csvOutputPath = path.join(resultsDir, "benchmark-15-repos-results.csv");
  const rubricOutputPath = path.join(resultsDir, "rubric-15-repos.md");

  const payload = {
    generatedAt: new Date().toISOString(),
    config: {
      repoCount: dataset.length,
      delayMs,
      geminiModelId: resolveDefaultModelId("GEMINI"),
      groqModelId: resolveDefaultModelId("GROQ"),
      githubAuthenticated: Boolean(githubToken),
    },
    summary,
    results,
    pdfChecks,
  };

  writeFileSync(jsonOutputPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  writeFileSync(csvOutputPath, renderBenchmarkCsv(results), "utf8");
  writeFileSync(rubricOutputPath, renderRubricMarkdown(results), "utf8");

  console.log("\n=== GitFolio AI Benchmark Scorecard (SRS §6 / NFR-01 / NFR-02) ===");
  for (const [gateName, gate] of Object.entries(summary.srsGateEvaluation)) {
    const obsLabel = gate.observed === null ? "N/A" : `${gate.observed} ${gate.unit}`;
    console.log(
      `  [${gate.passed ? "PASS" : "FAIL"}] ${gateName}: observed=${obsLabel} (target ${gate.target})`
    );
  }
  console.log(
    `  Providers: GEMINI=${summary.providerBreakdown.GEMINI}, GROQ=${summary.providerBreakdown.GROQ}, RULE_FALLBACK=${summary.providerBreakdown.RULE_FALLBACK}, FAILED=${summary.providerBreakdown.FAILED}`
  );
  console.log(`  Ungrounded tech claims filtered by grounding layer: ${summary.totalUngroundedFilteredCount}`);
  console.log(`  Results written to:`);
  console.log(`    - ${jsonOutputPath}`);
  console.log(`    - ${csvOutputPath}`);
  console.log(`    - ${rubricOutputPath}`);
}

function isDirectExecution(): boolean {
  const entryPath = process.argv[1];
  if (!entryPath) {
    return false;
  }
  return path.resolve(entryPath) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectExecution()) {
  void runBenchmarkCli().catch((error) => {
    console.error(
      `[EVAL] Benchmark runner terminated with error: ${sanitizeSensitiveText(
        error instanceof Error ? error.message : String(error)
      )}`
    );
    process.exit(1);
  });
}
