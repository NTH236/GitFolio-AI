import type { AnalysisProvider, Prisma } from "@prisma/client";
import {
  DEFAULT_AGENT_TIMEOUT_MS,
  analyzeRepositoryWithAgent,
  sanitizeSensitiveText,
  type AgentAnalysisOutput,
  type AnalyzeRepositoryWithAgentParams,
} from "@/agent/analyzer";
import {
  MAX_ONE_LINE_SUMMARY_LENGTH,
  MAX_PROJECT_TITLE_LENGTH,
  analysisResultSchema,
  extractGroundedTechEvidence,
  type AnalysisResult,
} from "@/agent/schemas";
import {
  EvidenceCollector,
  createRepoInspectionTools,
  createRepoInspectorOctokit,
  type RepoInspectorOctokit,
} from "@/agent/tools";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import {
  AnalysisRateLimitError,
  DAILY_AI_ANALYSIS_LIMIT,
  RATE_LIMIT_WINDOW_MS,
  checkDailyAnalysisQuota,
  recordAnalysisRowUpdate,
  type DailyAnalysisQuota,
} from "@/services/rate-limit.service";

export const README_SNIPPET_MAX_CHARS = 500;
export const RULE_FALLBACK_CONFIDENCE = 0.5;

const PRIMARY_MANIFEST_FILES = [
  "README.md",
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "go.mod",
] as const;

const SECONDARY_MANIFEST_FILES = [
  "Cargo.toml",
  "pom.xml",
  "Dockerfile",
  "docker-compose.yml",
  "prisma/schema.prisma",
] as const;

export class RepositoryNotFoundError extends Error {
  readonly statusCode = 404;

  constructor(repositoryId: string) {
    super(`Repository not found: ${repositoryId}`);
    this.name = "RepositoryNotFoundError";
  }
}

export class EmptyRepositoryError extends Error {
  readonly statusCode = 400;

  constructor(repoFullName: string) {
    super(`Repository "${repoFullName}" is empty and cannot be analyzed.`);
    this.name = "EmptyRepositoryError";
  }
}

export interface DeterministicFallbackRepoInput {
  name: string;
  fullName: string;
  description: string | null;
  primaryLanguage: string | null;
  languagesJson: unknown;
  defaultBranch: string;
  stars: number;
  htmlUrl: string;
}

export interface DeterministicFallbackParams {
  repo: DeterministicFallbackRepoInput;
  owner: string;
  repoName?: string;
  octokit?: RepoInspectorOctokit;
  githubAccessToken?: string;
}

export interface AnalyzeRepositoryWithResilienceParams {
  userId: string;
  repositoryId: string;
  forceRefresh?: boolean;
  githubAccessToken?: string;
  geminiApiKey?: string;
  groqApiKey?: string;
  timeoutMs?: number;
  octokit?: RepoInspectorOctokit;
  agentRunner?: (params: AnalyzeRepositoryWithAgentParams) => Promise<AgentAnalysisOutput>;
  quotaChecker?: (userId: string, now?: Date) => Promise<DailyAnalysisQuota>;
  now?: Date;
}

export interface ResilientAnalysisResponse {
  analysis: AnalysisResult;
  providerUsed: AnalysisProvider;
  cached: boolean;
  fallbackTriggered: boolean;
  latencyMs: number;
  quota: DailyAnalysisQuota;
}

function normalizeLanguagesMap(value: unknown): Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  const normalized: Record<string, number> = {};
  for (const [lang, bytes] of Object.entries(value as Record<string, unknown>)) {
    const trimmed = lang.trim();
    if (trimmed && typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0) {
      normalized[trimmed] = bytes;
    }
  }
  return normalized;
}

function humanizeRepoTitle(repoName: string): string {
  const cleaned = repoName
    .trim()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ");
  if (!cleaned) {
    return "GitHub Repository";
  }
  const titled = cleaned
    .split(" ")
    .map((word) => (word.length <= 3 && word === word.toUpperCase() ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
  return titled.slice(0, MAX_PROJECT_TITLE_LENGTH).trim() || "GitHub Repository";
}

function truncateOnWordBoundary(text: string, maxChars: number, appendEllipsis: boolean): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  const budget = appendEllipsis ? Math.max(1, maxChars - 3) : Math.max(1, maxChars);
  const slice = trimmed.slice(0, budget);
  const lastSpace = slice.lastIndexOf(" ");
  const minBoundary = Math.floor(budget * 0.6);
  const cut = lastSpace >= minBoundary ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd();
  return appendEllipsis ? `${cut}...` : cut;
}

export function cleanReadmeSnippet(rawReadme: string): string {
  const withoutComments = rawReadme.replace(/<!--[\s\S]*?-->/g, " ");
  const withoutCodeFences = withoutComments.replace(/```[\s\S]*?```/g, " ");
  // Strip Markdown reference-style link definitions (e.g. [badge-url]: https://...)
  const withoutRefDefs = withoutCodeFences.replace(/^\s*\[[^\]]+\]:\s*https?:\/\/\S+.*$/gim, " ");
  // Strip reference-style badge images [![alt][img]][link] and ![alt][img]
  const withoutRefImages = withoutRefDefs
    .replace(/\[!\[[^\]]*\]\[[^\]]*\]\]\[[^\]]*\]/g, " ")
    .replace(/!\[[^\]]*\]\[[^\]]*\]/g, " ");
  // Strip inline images (including nested clickable badge images)
  const withoutImages = withoutRefImages
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  // Unwrap inline and reference-style links to readable anchor text
  const withoutLinks = withoutImages
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  // Strip remaining raw URLs, HTML tags, emoji shortcodes (:white_check_mark:, :100:), then Markdown punctuation
  const withoutRawUrls = withoutLinks.replace(/https?:\/\/\S+/gi, " ");
  const withoutHtml = withoutRawUrls.replace(/<[^>]+>/g, " ");
  const withoutEmojis = withoutHtml.replace(
    /(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])/gi,
    " "
  );
  const withoutMarkdownTokens = withoutEmojis.replace(/[#>*_`~|]+/g, " ");
  const collapsed = withoutMarkdownTokens.replace(/\s+/g, " ").trim();
  return truncateOnWordBoundary(collapsed, README_SNIPPET_MAX_CHARS, false);
}

function truncateAtLimit(text: string, maxChars: number): string {
  return truncateOnWordBoundary(text, maxChars, true);
}

function parseOwnerAndRepo(fullName: string, fallbackName: string): { owner: string; repoName: string } {
  const parts = fullName.split("/").map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { owner: parts[0], repoName: parts[1] };
  }
  return { owner: parts[0] ?? "unknown", repoName: fallbackName.trim() || "repository" };
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  return (error as { code?: unknown }).code === "P2002";
}

export function inferSetupMetadata(
  readPaths: readonly string[],
  techStack: readonly string[],
  htmlUrl: string
): {
  prerequisites: string[];
  installationSteps: string[];
  usageExample: string;
} {
  const lowerFiles = new Set(readPaths.map((p) => p.toLowerCase()));
  const lowerStack = new Set(techStack.map((t) => t.toLowerCase()));
  const hasCsproj = readPaths.some((p) => p.toLowerCase().endsWith(".csproj"));
  const isDotnetStack =
    hasCsproj ||
    lowerStack.has("c#") ||
    lowerStack.has(".net") ||
    lowerStack.has("asp.net core");

  const prerequisites: string[] = [];
  if (lowerFiles.has("package.json") || lowerStack.has("node.js") || lowerStack.has("typescript")) {
    prerequisites.push("Node.js 20+ LTS");
  }
  if (
    lowerFiles.has("requirements.txt") ||
    lowerFiles.has("pyproject.toml") ||
    lowerStack.has("python")
  ) {
    prerequisites.push("Python 3.10+");
  }
  if (lowerFiles.has("go.mod") || lowerStack.has("go")) {
    prerequisites.push("Go 1.21+");
  }
  if (lowerFiles.has("cargo.toml") || lowerStack.has("rust")) {
    prerequisites.push("Rust & Cargo");
  }
  if (lowerFiles.has("pom.xml") || lowerStack.has("java")) {
    prerequisites.push("Java 17+ & Maven");
  }
  if (isDotnetStack) {
    prerequisites.push(".NET 8+ SDK");
  }
  if (lowerFiles.has("dockerfile") || lowerFiles.has("docker-compose.yml") || lowerStack.has("docker")) {
    prerequisites.push("Docker");
  }
  if (prerequisites.length === 0) {
    prerequisites.push("Git");
  }

  const cloneStep = `git clone ${htmlUrl}`;
  const installationSteps: string[] = [cloneStep];
  let usageExample = "# See repository README for run instructions";

  if (lowerFiles.has("package.json")) {
    installationSteps.push("npm install");
    usageExample = "npm run dev";
  } else if (lowerFiles.has("requirements.txt")) {
    installationSteps.push("pip install -r requirements.txt");
    usageExample = "python main.py";
  } else if (lowerFiles.has("pyproject.toml")) {
    installationSteps.push("pip install -e .");
    usageExample = "python -m app";
  } else if (lowerFiles.has("go.mod")) {
    installationSteps.push("go mod download");
    usageExample = "go run .";
  } else if (lowerFiles.has("cargo.toml")) {
    installationSteps.push("cargo build");
    usageExample = "cargo run";
  } else if (lowerFiles.has("pom.xml")) {
    installationSteps.push("mvn clean install");
    usageExample = lowerStack.has("spring boot") ? "mvn spring-boot:run" : "mvn test";
  } else if (isDotnetStack) {
    installationSteps.push("dotnet restore");
    usageExample = "dotnet run";
  } else if (lowerFiles.has("docker-compose.yml")) {
    installationSteps.push("docker compose up --build");
    usageExample = "docker compose up";
  }

  return { prerequisites, installationSteps, usageExample };
}

export function renderInitialReadmeMarkdown(analysis: AnalysisResult): string {
  const lines: string[] = [`# ${analysis.projectTitle}`, "", analysis.oneLineSummary, ""];

  if (analysis.readmeDraft.badges.length > 0) {
    const badges = analysis.readmeDraft.badges.map((badge) => `\`${badge}\``).join(" · ");
    lines.push(badges, "");
  }

  lines.push("## Overview", "", analysis.problemSolved, "", analysis.architectureSummary, "");

  lines.push("## Key Features", "");
  for (const feature of analysis.readmeDraft.features) {
    lines.push(`- ${feature}`);
  }
  lines.push("");

  lines.push("## Tech Stack", "");
  for (const tech of analysis.techStack) {
    lines.push(`- ${tech}`);
  }
  lines.push("");

  if (analysis.readmeDraft.prerequisites.length > 0) {
    lines.push("## Prerequisites", "");
    for (const prereq of analysis.readmeDraft.prerequisites) {
      lines.push(`- ${prereq}`);
    }
    lines.push("");
  }

  lines.push("## Installation", "", "```bash");
  for (const step of analysis.readmeDraft.installationSteps) {
    lines.push(step);
  }
  lines.push("```", "");

  lines.push("## Usage", "", "```bash", analysis.readmeDraft.usageExample, "```", "");

  return lines.join("\n");
}

export async function parseDeterministicRepositoryAnalysis(
  params: DeterministicFallbackParams
): Promise<AnalysisResult> {
  const { repo, owner, githubAccessToken } = params;
  const repoName = params.repoName ?? repo.name;
  const normalizedLanguages = normalizeLanguagesMap(repo.languagesJson);

  const evidence = new EvidenceCollector({
    languages: normalizedLanguages,
    primaryLanguage: repo.primaryLanguage,
  });

  const octokit = params.octokit ?? createRepoInspectorOctokit(githubAccessToken);
  const tools = createRepoInspectionTools({
    octokit,
    evidence,
    defaultOwner: owner,
    defaultRepo: repoName,
    defaultBranch: repo.defaultBranch || "main",
  });

  const execCtx = { toolCallId: "tc_rule_fallback", messages: [], context: {} };

  try {
    await tools.read_key_files.execute!({ paths: [...PRIMARY_MANIFEST_FILES] }, execCtx);
  } catch {
    // Graceful degradation when GitHub API is unreachable during Tier-3 fallback
  }

  const afterPrimary = evidence.getSnapshot();
  const hasPrimaryManifest = afterPrimary.filesRead.some(
    (f) => f.path.toLowerCase() !== "readme.md"
  );
  if (!hasPrimaryManifest) {
    try {
      await tools.read_key_files.execute!({ paths: [...SECONDARY_MANIFEST_FILES] }, execCtx);
    } catch {
      // Graceful degradation when secondary manifest check fails
    }
  }

  const afterSecondary = evidence.getSnapshot();
  const hasCsproj = afterSecondary.filesRead.some((f) =>
    f.path.toLowerCase().endsWith(".csproj")
  );
  const hasLanguageManifest = afterSecondary.filesRead.some((f) => {
    const lower = f.path.toLowerCase();
    return (
      lower !== "readme.md" &&
      lower !== "dockerfile" &&
      lower !== "docker-compose.yml" &&
      lower !== "prisma/schema.prisma"
    );
  });
  const hasDotnetHint =
    repo.primaryLanguage?.toLowerCase() === "c#" ||
    Object.keys(normalizedLanguages).some((lang) => {
      const lower = lang.toLowerCase();
      return lower === "c#" || lower === ".net";
    });
  if (!hasCsproj && (!hasLanguageManifest || hasDotnetHint)) {
    try {
      const treeResult = await tools.get_repo_tree.execute!(
        { branch: repo.defaultBranch || "main" },
        execCtx
      );
      const treeEntries =
        treeResult && typeof treeResult === "object" && "entries" in treeResult
          ? treeResult.entries
          : [];
      const csprojPaths = treeEntries
        .filter((entry) => entry.type === "blob" && entry.path.toLowerCase().endsWith(".csproj"))
        .map((entry) => entry.path)
        .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
        .slice(0, 3);
      if (csprojPaths.length > 0) {
        await tools.read_key_files.execute!({ paths: csprojPaths }, execCtx);
      }
    } catch {
      // Graceful degradation when tree/csproj discovery is unavailable during Tier-3 fallback
    }
  }

  const snapshot = evidence.getSnapshot();
  const grounded = extractGroundedTechEvidence(snapshot);

  const readmeFile = snapshot.filesRead.find((file) => file.path.toLowerCase() === "readme.md");
  const readmeSnippet = readmeFile ? cleanReadmeSnippet(readmeFile.content) : "";

  const verifiedStack = grounded.detectedStack.slice(0, 10);
  const techStack =
    verifiedStack.length > 0
      ? verifiedStack
      : repo.primaryLanguage?.trim()
        ? [repo.primaryLanguage.trim()]
        : ["Source Code"];

  const projectTitle = humanizeRepoTitle(repo.name);
  const stackSummary = techStack.slice(0, 4).join(", ");
  const rawDescription = repo.description?.trim() ?? "";

  const oneLineSource =
    rawDescription ||
    readmeSnippet ||
    `${projectTitle} built with ${stackSummary} (${repo.fullName}).`;
  const oneLineSummary = truncateAtLimit(oneLineSource, MAX_ONE_LINE_SUMMARY_LENGTH);

  const problemSolved =
    rawDescription && readmeSnippet && !readmeSnippet.startsWith(rawDescription)
      ? `${rawDescription} ${readmeSnippet}`.trim()
      : rawDescription ||
        readmeSnippet ||
        `Provides a ${stackSummary} software implementation maintained in ${repo.fullName}.`;

  const inspectedPaths = snapshot.filesRead.map((file) => file.path);
  const evidenceFiles =
    inspectedPaths.length > 0 ? inspectedPaths : ["github:repository-metadata"];

  const manifestSummary =
    inspectedPaths.length > 0
      ? `Verified from inspected repository files (${inspectedPaths.join(", ")})`
      : "Derived deterministically from GitHub repository metadata and language breakdown";

  const architectureSummary = `${projectTitle} is built on ${stackSummary} (default branch: ${repo.defaultBranch || "main"}). ${manifestSummary}.`;

  const cvHighlights = [
    `Engineered ${projectTitle} using ${stackSummary} with verified dependencies grounded in repository source manifests.`,
    rawDescription
      ? `Delivered core project functionality: ${truncateAtLimit(rawDescription, 140)}`
      : `Structured codebase on branch ${repo.defaultBranch || "main"} supporting maintainable development and reproducible setup.`,
    readmeSnippet
      ? `Documented project scope and workflows (${truncateAtLimit(readmeSnippet, 120)}) for developer onboarding.`
      : `Published open-source repository ${repo.fullName}${repo.stars > 0 ? ` (${repo.stars} GitHub stars)` : ""} with automated metadata extraction.`,
  ];

  const { prerequisites, installationSteps, usageExample } = inferSetupMetadata(
    inspectedPaths,
    techStack,
    repo.htmlUrl
  );

  const features: string[] = [];
  if (rawDescription) {
    features.push(rawDescription);
  }
  features.push(`Grounded ${stackSummary} implementation`);
  if (readmeSnippet) {
    features.push(truncateAtLimit(readmeSnippet, 140));
  }

  const candidate: AnalysisResult = {
    projectTitle,
    oneLineSummary,
    problemSolved,
    architectureSummary,
    techStack,
    cvHighlights,
    readmeDraft: {
      badges: techStack.slice(0, 6),
      features,
      prerequisites,
      installationSteps,
      usageExample,
    },
    evidenceFiles,
    confidenceScore: RULE_FALLBACK_CONFIDENCE,
  };

  return analysisResultSchema.parse(candidate);
}

export async function analyzeRepositoryWithResilience(
  params: AnalyzeRepositoryWithResilienceParams
): Promise<ResilientAnalysisResponse> {
  const startedAt = performance.now();
  const forceRefresh = params.forceRefresh ?? false;
  const timeoutMs = params.timeoutMs ?? DEFAULT_AGENT_TIMEOUT_MS;
  const now = params.now ?? new Date();
  const agentRunner = params.agentRunner ?? analyzeRepositoryWithAgent;
  const quotaChecker = params.quotaChecker ?? checkDailyAnalysisQuota;

  const computeLatency = () => Math.max(0, Math.round(performance.now() - startedAt));

  // Ownership & Empty Guard (prevents cross-user IDOR)
  const repo = await prisma.repository.findFirst({
    where: {
      id: params.repositoryId,
      userId: params.userId,
    },
  });

  if (!repo) {
    throw new RepositoryNotFoundError(params.repositoryId);
  }

  if (repo.lastCommitSha.trim() === "") {
    throw new EmptyRepositoryError(repo.fullName);
  }

  // Tier 1: Commit-SHA Cache (<= 200ms, 0 tokens, 0 quota consumed)
  if (!forceRefresh) {
    const cachedRecord = await prisma.repoAnalysis.findUnique({
      where: {
        repositoryId_commitSha: {
          repositoryId: repo.id,
          commitSha: repo.lastCommitSha,
        },
      },
    });

    if (cachedRecord && cachedRecord.status === "COMPLETED") {
      const parsedCache = analysisResultSchema.safeParse(cachedRecord.resultJson);
      if (parsedCache.success) {
        let quota: DailyAnalysisQuota;
        try {
          quota = await quotaChecker(params.userId, now);
        } catch (quotaError) {
          logger.warn("Quota lookup failed during Tier-1 cache hit; serving cached analysis", {
            repositoryId: repo.id,
            userId: params.userId,
            error: quotaError,
          });
          quota = {
            allowed: true,
            used: 0,
            limit: DAILY_AI_ANALYSIS_LIMIT,
            remaining: DAILY_AI_ANALYSIS_LIMIT,
            resetAt: null,
          };
        }
        const latencyMs = computeLatency();

        logger.info("Repository analysis served from Tier-1 commit-SHA cache", {
          repositoryId: repo.id,
          repoFullName: repo.fullName,
          commitSha: repo.lastCommitSha,
          providerUsed: cachedRecord.providerUsed,
          cached: true,
          fallbackTriggered: false,
          latencyMs,
          promptTokens: 0,
          completionTokens: 0,
          schemaValid: true,
        });

        return {
          analysis: parsedCache.data,
          providerUsed: cachedRecord.providerUsed,
          cached: true,
          fallbackTriggered: false,
          latencyMs,
          quota,
        };
      }
    }
  }

  // Daily Rate Limit Gate (only checked on cache miss or forceRefresh, BEFORE any LLM call)
  const quotaBefore = await quotaChecker(params.userId, now);
  if (!quotaBefore.allowed) {
    const latencyMs = computeLatency();
    logger.warn("Repository analysis blocked by daily AI rate limit", {
      repositoryId: repo.id,
      repoFullName: repo.fullName,
      userId: params.userId,
      used: quotaBefore.used,
      limit: quotaBefore.limit,
      resetAt: quotaBefore.resetAt,
      latencyMs,
    });
    throw new AnalysisRateLimitError(quotaBefore, now);
  }

  const { owner, repoName } = parseOwnerAndRepo(repo.fullName, repo.name);
  const initialLanguages = normalizeLanguagesMap(repo.languagesJson);

  let finalAnalysis: AnalysisResult | null = null;
  let providerUsed: AnalysisProvider = "GEMINI";
  let fallbackTriggered = false;
  let promptTokens = 0;
  let completionTokens = 0;

  // Tier 2A: Primary Cloud LLM (Gemini)
  try {
    const geminiOutput = await agentRunner({
      repositoryId: repo.id,
      owner,
      repo: repoName,
      branch: repo.defaultBranch,
      description: repo.description,
      primaryLanguage: repo.primaryLanguage,
      initialLanguages,
      provider: "GEMINI",
      apiKey: params.geminiApiKey,
      githubAccessToken: params.githubAccessToken,
      timeoutMs,
      octokit: params.octokit,
    });

    finalAnalysis = geminiOutput.result;
    providerUsed = "GEMINI";
    fallbackTriggered = false;
    promptTokens = geminiOutput.telemetry.promptTokens;
    completionTokens = geminiOutput.telemetry.completionTokens;
  } catch (geminiError) {
    fallbackTriggered = true;
    const geminiErrorMessage = sanitizeSensitiveText(
      geminiError instanceof Error ? geminiError.message : String(geminiError)
    );

    logger.warn("Primary Gemini provider failed; triggering Tier-2 Groq fallback", {
      repositoryId: repo.id,
      repoFullName: repo.fullName,
      reason: geminiErrorMessage,
    });

    // Tier 2B: Secondary Cloud LLM (Groq)
    try {
      const groqOutput = await agentRunner({
        repositoryId: repo.id,
        owner,
        repo: repoName,
        branch: repo.defaultBranch,
        description: repo.description,
        primaryLanguage: repo.primaryLanguage,
        initialLanguages,
        provider: "GROQ",
        apiKey: params.groqApiKey,
        githubAccessToken: params.githubAccessToken,
        timeoutMs,
        octokit: params.octokit,
      });

      finalAnalysis = groqOutput.result;
      providerUsed = "GROQ";
      promptTokens = groqOutput.telemetry.promptTokens;
      completionTokens = groqOutput.telemetry.completionTokens;
    } catch (groqError) {
      const groqErrorMessage = sanitizeSensitiveText(
        groqError instanceof Error ? groqError.message : String(groqError)
      );

      logger.warn("Secondary Groq provider failed; executing Tier-3 deterministic rule fallback", {
        repositoryId: repo.id,
        repoFullName: repo.fullName,
        reason: groqErrorMessage,
      });
    }
  }

  // Tier 3: Deterministic Rule-Based Parser (100% graceful degradation)
  if (!finalAnalysis) {
    finalAnalysis = await parseDeterministicRepositoryAnalysis({
      repo: {
        name: repo.name,
        fullName: repo.fullName,
        description: repo.description,
        primaryLanguage: repo.primaryLanguage,
        languagesJson: repo.languagesJson,
        defaultBranch: repo.defaultBranch,
        stars: repo.stars,
        htmlUrl: repo.htmlUrl,
      },
      owner,
      repoName,
      octokit: params.octokit,
      githubAccessToken: params.githubAccessToken,
    });
    providerUsed = "RULE_FALLBACK";
    fallbackTriggered = true;
    promptTokens = 0;
    completionTokens = 0;
  }

  const latencyMs = computeLatency();
  const resultJson = finalAnalysis as unknown as Prisma.InputJsonValue;

  // Inspect any existing row before upsert so overwriting an in-window GEMINI/GROQ
  // row (by another AI run OR by RULE_FALLBACK) never erases performed AI quota usage.
  const existingForQuota = await prisma.repoAnalysis.findUnique({
    where: {
      repositoryId_commitSha: {
        repositoryId: repo.id,
        commitSha: repo.lastCommitSha,
      },
    },
    select: {
      providerUsed: true,
      createdAt: true,
    },
  });
  const windowStartMs = now.getTime() - RATE_LIMIT_WINDOW_MS;
  const displacedAiCreatedAt =
    existingForQuota &&
    (existingForQuota.providerUsed === "GEMINI" || existingForQuota.providerUsed === "GROQ") &&
    existingForQuota.createdAt instanceof Date &&
    existingForQuota.createdAt.getTime() >= windowStartMs
      ? existingForQuota.createdAt
      : null;

  // Persist analysis in repo_analyses (updating createdAt so forceRefresh counts in 24h window)
  const persisted = await prisma.repoAnalysis.upsert({
    where: {
      repositoryId_commitSha: {
        repositoryId: repo.id,
        commitSha: repo.lastCommitSha,
      },
    },
    create: {
      repositoryId: repo.id,
      commitSha: repo.lastCommitSha,
      providerUsed,
      resultJson,
      promptTokens,
      completionTokens,
      latencyMs,
      status: "COMPLETED",
      createdAt: now,
    },
    update: {
      providerUsed,
      resultJson,
      promptTokens,
      completionTokens,
      latencyMs,
      status: "COMPLETED",
      createdAt: now,
    },
  });

  recordAnalysisRowUpdate({
    userId: params.userId,
    repositoryId: repo.id,
    commitSha: repo.lastCommitSha,
    newRowProvider: providerUsed,
    newRowCreatedAt: now,
    displacedAiCreatedAt,
    now,
  });

  // Seed initial readme_drafts ONLY if absent (never overwrite user edits)
  const existingDraft = await prisma.readmeDraft.findUnique({
    where: {
      userId_repositoryId: {
        userId: params.userId,
        repositoryId: repo.id,
      },
    },
    select: { id: true },
  });

  if (!existingDraft) {
    try {
      await prisma.readmeDraft.create({
        data: {
          userId: params.userId,
          repositoryId: repo.id,
          sourceAnalysisId: persisted.id,
          markdownContent: renderInitialReadmeMarkdown(finalAnalysis),
        },
      });
    } catch (draftError) {
      if (!isPrismaUniqueConstraintError(draftError)) {
        logger.warn("Failed to seed initial README draft", {
          repositoryId: repo.id,
          error: draftError,
        });
      }
    }
  }

  const quota = await quotaChecker(params.userId, now);

  logger.info("Resilient repository analysis completed", {
    repositoryId: repo.id,
    repoFullName: repo.fullName,
    commitSha: repo.lastCommitSha,
    providerUsed,
    cached: false,
    fallbackTriggered,
    latencyMs,
    promptTokens,
    completionTokens,
    schemaValid: true,
    quotaRemaining: quota.remaining,
  });

  return {
    analysis: finalAnalysis,
    providerUsed,
    cached: false,
    fallbackTriggered,
    latencyMs,
    quota,
  };
}

