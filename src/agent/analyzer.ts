import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import {
  APICallError,
  JSONParseError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  TypeValidationError,
  generateText,
  stepCountIs,
  type LanguageModel,
} from "ai";
import { z } from "zod";
import {
  analysisResultSchema,
  groundAnalysisResult,
  type AnalysisResult,
} from "@/agent/schemas";
import {
  EvidenceCollector,
  createRepoInspectionTools,
  createRepoInspectorOctokit,
  type RepoInspectionTools,
  type RepoInspectorOctokit,
} from "@/agent/tools";
import { logger } from "@/lib/logger";

export type AgentLLMProvider = "GEMINI" | "GROQ";

export const DEFAULT_GEMINI_MODEL_ID = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_MODEL_ID = "openai/gpt-oss-20b";

export function resolveDefaultModelId(provider: AgentLLMProvider): string {
  if (provider === "GROQ") {
    return process.env.GROQ_MODEL_ID?.trim() || DEFAULT_GROQ_MODEL_ID;
  }
  return process.env.GEMINI_MODEL_ID?.trim() || DEFAULT_GEMINI_MODEL_ID;
}
export const DEFAULT_AGENT_TIMEOUT_MS = 20_000;
export const MAX_AGENT_TIMEOUT_MS = 2_147_483_647;
export const DEFAULT_MAX_STEPS = 5;
export const DEFAULT_MAX_SCHEMA_ATTEMPTS = 2;

export const REPO_ANALYZER_SYSTEM_PROMPT = [
  "You are GitFolio AI's Repo Analyzer Agent, an expert staff software engineer creating job-ready technical CV highlights and structured README documentation from real GitHub repositories.",
  "Follow these strict engineering rules:",
  "1. Inspect the repository using the 4 bounded tools (get_repo_tree, read_key_files, get_repo_languages, get_recent_commits) within at most 5 reasoning steps total. Be token-efficient (target 2-3 steps): call get_repo_tree first, skip get_repo_languages if languages are already given in the prompt, read at most 2-3 highest-signal files in a single read_key_files call, then immediately output the final JSON object.",
  "2. Prioritize highest-signal manifest/documentation/entry files (README.md, package.json, pom.xml, build.gradle, requirements.txt, pyproject.toml, go.mod, Cargo.toml, Dockerfile, or main source entry files).",
  "3. STRICT GROUNDING: Only list technologies in techStack that are directly verified by repository manifest files, Dockerfiles, or GitHub language statistics. NEVER fabricate or guess frameworks, cloud services, databases, or tools absent from tool outputs.",
  "4. STRICT EVIDENCE: Only list file paths in evidenceFiles that you actually inspected with read_key_files (or repository tree/metadata if no files could be read).",
  "5. Produce 3 to 4 concise, action-oriented STAR/impact CV highlights (cvHighlights) grounded in real features and architecture observed in code and commits: keep each bullet concise (<= 20 words), do NOT expand common acronyms in parentheses (write JWT or RQ, not JSON Web Tokens (JWT)), and NEVER invent numeric performance percentages or timing claims (e.g., '30% faster' or 'under 2 minutes') unless explicitly present in inspected code or README evidence.",
  "6. Keep projectTitle <= 120 characters, oneLineSummary <= 160 characters, and confidenceScore between 0.0 and 1.0 reflecting evidence completeness.",
  "7. Populate readmeDraft with accurate badges, features, prerequisites, installationSteps, and a concise usageExample.",
].join("\n");

export interface AgentTelemetry {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  toolCallsCount: number;
  schemaValid: boolean;
  ungroundedFilteredCount: number;
}

export interface AgentAnalysisOutput {
  result: AnalysisResult;
  providerUsed: AgentLLMProvider;
  telemetry: AgentTelemetry;
}

export class AgentProviderError extends Error {
  readonly provider: AgentLLMProvider;
  readonly statusCode: number | null;
  readonly isRateLimit: boolean;
  readonly isTimeout: boolean;

  constructor(options: {
    provider: AgentLLMProvider;
    statusCode: number | null;
    isRateLimit: boolean;
    isTimeout: boolean;
    message: string;
  }) {
    super(sanitizeSensitiveText(options.message));
    this.name = "AgentProviderError";
    this.provider = options.provider;
    this.statusCode = options.statusCode;
    this.isRateLimit = options.isRateLimit;
    this.isTimeout = options.isTimeout;
  }
}

export class AgentSchemaValidationError extends Error {
  readonly attempts: number;
  readonly issues: string[];

  constructor(options: { attempts: number; issues: string[]; message?: string }) {
    const cleanIssues = options.issues.map(sanitizeSensitiveText);
    super(
      sanitizeSensitiveText(
        options.message ??
          `AI agent output failed schema validation after ${options.attempts} attempt(s): ${cleanIssues.join("; ")}`
      )
    );
    this.name = "AgentSchemaValidationError";
    this.attempts = options.attempts;
    this.issues = cleanIssues;
  }
}

export type RepoInspectionToolName = keyof RepoInspectionTools;

export interface AgentPrepareStepInput {
  stepNumber: number;
}

export interface AgentPrepareStepResult {
  activeTools?: RepoInspectionToolName[];
}

export type AgentProviderOptions = {
  google?: {
    thinkingConfig?: {
      thinkingLevel?: "minimal" | "low" | "medium" | "high";
    };
  };
  groq?: {
    reasoningEffort?: "none" | "default" | "low" | "medium" | "high";
  };
};

export interface AgentGenerateRequest {
  model: LanguageModel;
  system: string;
  prompt: string;
  tools: RepoInspectionTools;
  activeTools?: RepoInspectionToolName[];
  prepareStep?: (options: AgentPrepareStepInput) => AgentPrepareStepResult;
  providerOptions?: AgentProviderOptions;
  stopWhen: ReturnType<typeof stepCountIs>;
  output: ReturnType<typeof Output.object<AnalysisResult>>;
  abortSignal: AbortSignal;
  maxRetries: number;
}

export interface AgentGenerateResponse {
  readonly output?: unknown;
  readonly text?: string;
  readonly usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  readonly toolCalls?: ReadonlyArray<unknown>;
  readonly steps?: ReadonlyArray<{
    toolCalls?: ReadonlyArray<unknown>;
  }>;
}

export type AgentGenerateFn = (request: AgentGenerateRequest) => Promise<AgentGenerateResponse>;

export interface AnalyzeRepositoryWithAgentParams {
  repositoryId: string;
  owner: string;
  repo: string;
  branch?: string;
  description?: string | null;
  primaryLanguage?: string | null;
  initialLanguages?: Record<string, number>;
  provider?: AgentLLMProvider;
  modelId?: string;
  apiKey?: string;
  githubAccessToken?: string;
  timeoutMs?: number;
  maxSteps?: number;
  maxSchemaAttempts?: number;
  octokit?: RepoInspectorOctokit;
  model?: LanguageModel;
  generateFn?: AgentGenerateFn;
}

const SENSITIVE_TOKEN_PATTERNS: readonly RegExp[] = [
  /AIza[0-9A-Za-z_-]{16,}/g,
  /gsk_[0-9A-Za-z_-]{16,}/g,
  /gh[pousr]_[0-9A-Za-z_-]{16,}/g,
  /github_pat_[0-9A-Za-z_]{16,}/g,
  /sk-(?:proj-|live-|test-)?[0-9A-Za-z_-]{16,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /xox[baprs]-[0-9A-Za-z-]{10,}/g,
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
];

const KEY_VALUE_SECRET_PATTERN =
  /(\b(?:key|api_key|apikey|token|access_token|secret|password)\s*=\s*)(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|[^\s&'"]+)/gi;

export function sanitizeSensitiveText(input: string): string {
  let sanitized = input;
  for (const pattern of SENSITIVE_TOKEN_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  sanitized = sanitized.replace(KEY_VALUE_SECRET_PATTERN, (match, prefix: string) => {
    const value = match.slice(prefix.length);
    if (value.startsWith('"') && value.endsWith('"')) {
      return `${prefix}"[REDACTED]"`;
    }
    if (value.startsWith("'") && value.endsWith("'")) {
      return `${prefix}'[REDACTED]'`;
    }
    return `${prefix}[REDACTED]`;
  });
  return sanitized;
}

function defaultGenerateFn(request: AgentGenerateRequest): Promise<AgentGenerateResponse> {
  return generateText(request);
}

function getErrorStatusCode(error: unknown): number | null {
  if (APICallError.isInstance(error)) {
    return typeof error.statusCode === "number" ? error.statusCode : null;
  }
  if (typeof error === "object" && error !== null) {
    const raw = error as {
      statusCode?: unknown;
      status?: unknown;
      cause?: { statusCode?: unknown; status?: unknown };
    };
    if (typeof raw.statusCode === "number") return raw.statusCode;
    if (typeof raw.status === "number") return raw.status;
    if (typeof raw.cause?.statusCode === "number") return raw.cause.statusCode;
    if (typeof raw.cause?.status === "number") return raw.cause.status;
  }
  return null;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string") {
      return msg;
    }
  }
  return "Unknown error";
}

function isTimeoutError(error: unknown, signalAborted: boolean): boolean {
  if (signalAborted) {
    return true;
  }
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return true;
    }
    if (/timed?\s*out|aborted|deadline/i.test(error.message)) {
      return true;
    }
  }
  const msg = getErrorMessage(error);
  return /timed?\s*out|aborted|deadline/i.test(msg);
}

function isSchemaError(error: unknown): boolean {
  if (error instanceof z.ZodError) {
    return true;
  }
  if (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    TypeValidationError.isInstance(error) ||
    JSONParseError.isInstance(error)
  ) {
    return true;
  }
  return false;
}

function extractSchemaIssues(error: unknown): string[] {
  if (error instanceof z.ZodError) {
    return error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`);
  }
  if (NoObjectGeneratedError.isInstance(error)) {
    const details: string[] = [];
    const finishReason = error.finishReason ?? "unknown";
    const cause = error.cause;
    if (cause instanceof z.ZodError) {
      details.push(...cause.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`));
    } else if (TypeValidationError.isInstance(cause) && cause.cause instanceof z.ZodError) {
      details.push(...cause.cause.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`));
    } else if (cause instanceof Error && cause.message) {
      details.push(sanitizeSensitiveText(cause.message));
    }
    const base = `${sanitizeSensitiveText(error.message)} (finishReason=${finishReason})`;
    return details.length > 0 ? [base, ...details] : [base];
  }
  return [sanitizeSensitiveText(getErrorMessage(error))];
}

function classifyProviderError(
  error: unknown,
  provider: AgentLLMProvider,
  signalAborted: boolean
): AgentProviderError {
  if (error instanceof AgentProviderError) {
    return error;
  }

  const rawMessage = getErrorMessage(error);
  const statusCode = getErrorStatusCode(error);
  const timeout = isTimeoutError(error, signalAborted) || statusCode === 504 || statusCode === 408;
  const rateLimit =
    statusCode === 429 || /rate\s*limit|quota|resource_exhausted|too many requests/i.test(rawMessage);

  if (timeout) {
    return new AgentProviderError({
      provider,
      statusCode: statusCode ?? 408,
      isRateLimit: false,
      isTimeout: true,
      message: `${provider} request timed out before completion.`,
    });
  }

  if (rateLimit) {
    return new AgentProviderError({
      provider,
      statusCode: statusCode ?? 429,
      isRateLimit: true,
      isTimeout: false,
      message: `${provider} API rate limit or quota exceeded.`,
    });
  }

  return new AgentProviderError({
    provider,
    statusCode,
    isRateLimit: false,
    isTimeout: false,
    message: `${provider} provider request failed${statusCode ? ` (HTTP ${statusCode})` : ""}: ${sanitizeSensitiveText(rawMessage)}`,
  });
}

function resolveModel(params: {
  provider: AgentLLMProvider;
  modelId: string;
  apiKey?: string;
  model?: LanguageModel;
}): LanguageModel {
  if (params.model) {
    return params.model;
  }

  if (params.provider === "GROQ") {
    const groqKey = params.apiKey ?? process.env.GROQ_API_KEY;
    if (!groqKey || groqKey.trim().length === 0) {
      throw new AgentProviderError({
        provider: "GROQ",
        statusCode: 401,
        isRateLimit: false,
        isTimeout: false,
        message: "Missing GROQ_API_KEY for Groq provider.",
      });
    }
    const groqProvider = createGroq({ apiKey: groqKey.trim() });
    return groqProvider(params.modelId);
  }

  const apiKey = params.apiKey ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    throw new AgentProviderError({
      provider: params.provider,
      statusCode: 401,
      isRateLimit: false,
      isTimeout: false,
      message: "Missing GOOGLE_GENERATIVE_AI_API_KEY for primary Gemini provider.",
    });
  }

  const googleProvider = createGoogleGenerativeAI({ apiKey: apiKey.trim() });
  return googleProvider(params.modelId);
}

function buildProviderOptions(provider: AgentLLMProvider): AgentProviderOptions {
  if (provider === "GROQ") {
    return {
      groq: {
        reasoningEffort: "low",
      },
    };
  }
  return {
    google: {
      thinkingConfig: {
        thinkingLevel: "minimal",
      },
    },
  };
}

function buildCompactEvidenceDigest(snapshot: ReturnType<EvidenceCollector["getSnapshot"]>): string {
  const parts: string[] = [];
  if (snapshot.treePaths.length > 0) {
    parts.push(`Inspected tree paths: ${snapshot.treePaths.slice(0, 40).join(", ")}`);
  }
  if (snapshot.filesRead.length > 0) {
    const fileSummaries = snapshot.filesRead.slice(0, 3).map((file) => {
      const excerpt = file.content.slice(0, 600).replace(/\s+/g, " ").trim();
      return `[${file.path}]: ${excerpt}`;
    });
    parts.push(`Already-read key files:\n${fileSummaries.join("\n")}`);
  }
  return parts.join("\n");
}

function buildUserPrompt(params: {
  owner: string;
  repo: string;
  branch: string;
  description?: string | null;
  primaryLanguage?: string | null;
  initialLanguages?: Record<string, number>;
  previousIssues?: string[];
  collectedEvidenceDigest?: string;
}): string {
  const lines = [
    `Analyze the GitHub repository ${params.owner}/${params.repo} (default branch: ${params.branch}).`,
  ];

  if (params.description && params.description.trim().length > 0) {
    lines.push(`Repository description: ${params.description.trim()}`);
  }
  if (params.primaryLanguage && params.primaryLanguage.trim().length > 0) {
    lines.push(`Primary GitHub language: ${params.primaryLanguage.trim()}`);
  }
  const languageNames = Object.keys(params.initialLanguages ?? {}).filter((k) => k.trim().length > 0);
  if (languageNames.length > 0) {
    lines.push(`Known GitHub languages (already fetched, no need to call get_repo_languages): ${languageNames.join(", ")}`);
  }

  if (params.collectedEvidenceDigest && params.collectedEvidenceDigest.trim().length > 0) {
    lines.push(params.collectedEvidenceDigest);
    lines.push(
      "Using the already-collected repository evidence above, immediately return the strictly valid AnalysisResult JSON object without calling additional tools."
    );
  } else {
    lines.push(
      "Inspect the directory tree, read 2-3 key manifest/README/source files in one call, optionally check recent commits, then immediately return the grounded AnalysisResult JSON object."
    );
  }

  if (params.previousIssues && params.previousIssues.length > 0) {
    lines.push(
      `Previous output failed schema validation with these issues: ${params.previousIssues.join("; ")}. Fix every issue (projectTitle <= 120 chars, oneLineSummary <= 160 chars, 3-4 cvHighlights, non-empty techStack & evidenceFiles, complete readmeDraft) and return strictly valid JSON matching the schema.`
    );
  }

  return lines.join("\n");
}

function extractUsageTokens(usage: AgentGenerateResponse["usage"]): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
} {
  const promptTokens =
    typeof usage?.inputTokens === "number" && Number.isFinite(usage.inputTokens) && usage.inputTokens >= 0
      ? usage.inputTokens
      : 0;
  const completionTokens =
    typeof usage?.outputTokens === "number" &&
    Number.isFinite(usage.outputTokens) &&
    usage.outputTokens >= 0
      ? usage.outputTokens
      : 0;
  const totalTokens =
    typeof usage?.totalTokens === "number" && Number.isFinite(usage.totalTokens) && usage.totalTokens >= 0
      ? usage.totalTokens
      : promptTokens + completionTokens;

  return { promptTokens, completionTokens, totalTokens };
}

function extractErrorUsage(error: unknown): AgentGenerateResponse["usage"] | undefined {
  if (typeof error === "object" && error !== null && "usage" in error) {
    return (error as { usage?: AgentGenerateResponse["usage"] }).usage;
  }
  return undefined;
}

const SAFETY_NET_MANIFEST_CANDIDATES = [
  "package.json",
  "README.md",
  "requirements.txt",
  "pyproject.toml",
  "go.mod",
  "Cargo.toml",
  "pom.xml",
  "Dockerfile",
] as const;

async function hydrateMinimalEvidenceIfEmpty(
  tools: RepoInspectionTools,
  evidence: EvidenceCollector
): Promise<void> {
  const snapshot = evidence.getSnapshot();
  const needsLanguages = Object.keys(snapshot.languages).length === 0;
  const needsFiles = snapshot.filesRead.length === 0;
  if (!needsLanguages && !needsFiles) {
    return;
  }

  const execCtx = { toolCallId: "tc_grounding_safety_net", messages: [], context: {} };

  if (needsLanguages) {
    try {
      await tools.get_repo_languages.execute!({}, execCtx);
    } catch {
      // Best-effort safety-net hydration
    }
  }

  if (needsFiles) {
    let candidatePaths: string[] = [];
    try {
      const treeResult = await tools.get_repo_tree.execute!({}, execCtx);
      if (treeResult && typeof treeResult === "object" && "entries" in treeResult) {
        const treeEntries = (treeResult as { entries?: Array<{ path: string }> }).entries ?? [];
        const treeSet = new Set(treeEntries.map((e) => e.path));
        candidatePaths = SAFETY_NET_MANIFEST_CANDIDATES.filter((p) => treeSet.has(p)).slice(0, 5);
      }
    } catch {
      // Best-effort safety-net hydration
    }

    if (candidatePaths.length === 0) {
      candidatePaths = ["package.json", "README.md"];
    }

    try {
      await tools.read_key_files.execute!({ paths: candidatePaths }, execCtx);
    } catch {
      // Best-effort safety-net hydration
    }
  }
}

function countToolCalls(response: AgentGenerateResponse): number {
  if (Array.isArray(response.toolCalls)) {
    return response.toolCalls.length;
  }
  if (Array.isArray(response.steps)) {
    return response.steps.reduce(
      (sum, step) => sum + (Array.isArray(step.toolCalls) ? step.toolCalls.length : 0),
      0
    );
  }
  return 0;
}

function emitTelemetryLog(params: {
  level: "info" | "error";
  message: string;
  repositoryId: string;
  repoFullName: string;
  providerUsed: AgentLLMProvider;
  telemetry: AgentTelemetry;
  errorType?: string;
}): void {
  const context: Record<string, unknown> = {
    repositoryId: params.repositoryId,
    repoFullName: params.repoFullName,
    providerUsed: params.providerUsed,
    fallbackTriggered: false,
    latencyMs: params.telemetry.latencyMs,
    promptTokens: params.telemetry.promptTokens,
    completionTokens: params.telemetry.completionTokens,
    totalTokens: params.telemetry.totalTokens,
    toolCallsCount: params.telemetry.toolCallsCount,
    schemaValid: params.telemetry.schemaValid,
    ungroundedFilteredCount: params.telemetry.ungroundedFilteredCount,
  };

  if (params.errorType) {
    context.errorType = params.errorType;
  }

  if (params.level === "error") {
    logger.error(params.message, context);
  } else {
    logger.info(params.message, context);
  }
}

export async function analyzeRepositoryWithAgent(
  params: AnalyzeRepositoryWithAgentParams
): Promise<AgentAnalysisOutput> {
  const startedAt = performance.now();
  const provider: AgentLLMProvider = params.provider ?? "GEMINI";
  const modelId = params.modelId?.trim() || resolveDefaultModelId(provider);
  const branch = params.branch?.trim() || "main";
  const maxSteps = Math.max(1, Math.min(DEFAULT_MAX_STEPS, params.maxSteps ?? DEFAULT_MAX_STEPS));
  const maxSchemaAttempts = Math.max(1, params.maxSchemaAttempts ?? DEFAULT_MAX_SCHEMA_ATTEMPTS);
  const repoFullName = `${params.owner}/${params.repo}`;

  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let toolCallsCount = 0;

  const computeLatency = () => Math.max(0, Math.round(performance.now() - startedAt));

  if (
    params.timeoutMs !== undefined &&
    (!Number.isFinite(params.timeoutMs) ||
      params.timeoutMs <= 0 ||
      params.timeoutMs > MAX_AGENT_TIMEOUT_MS)
  ) {
    const timeoutConfigErr = new AgentProviderError({
      provider,
      statusCode: null,
      isRateLimit: false,
      isTimeout: false,
      message: "Invalid timeoutMs configuration: expected a positive finite millisecond duration.",
    });
    emitTelemetryLog({
      level: "error",
      message: "AI repository analysis rejected invalid timeoutMs configuration",
      repositoryId: params.repositoryId,
      repoFullName,
      providerUsed: provider,
      telemetry: {
        promptTokens,
        completionTokens,
        totalTokens,
        latencyMs: computeLatency(),
        toolCallsCount,
        schemaValid: false,
        ungroundedFilteredCount: 0,
      },
      errorType: timeoutConfigErr.name,
    });
    throw timeoutConfigErr;
  }

  const timeoutMs = params.timeoutMs ?? DEFAULT_AGENT_TIMEOUT_MS;

  let resolvedModel: LanguageModel;
  try {
    resolvedModel = resolveModel({
      provider,
      modelId,
      apiKey: params.apiKey,
      model: params.model,
    });
  } catch (error) {
    const providerErr = classifyProviderError(error, provider, false);
    emitTelemetryLog({
      level: "error",
      message: "AI repository analysis failed before provider invocation",
      repositoryId: params.repositoryId,
      repoFullName,
      providerUsed: provider,
      telemetry: {
        promptTokens,
        completionTokens,
        totalTokens,
        latencyMs: computeLatency(),
        toolCallsCount,
        schemaValid: false,
        ungroundedFilteredCount: 0,
      },
      errorType: providerErr.name,
    });
    throw providerErr;
  }

  const evidence = new EvidenceCollector({
    languages: params.initialLanguages,
    primaryLanguage: params.primaryLanguage,
  });
  const octokit = params.octokit ?? createRepoInspectorOctokit(params.githubAccessToken);
  const tools = createRepoInspectionTools({
    octokit,
    evidence,
    defaultOwner: params.owner,
    defaultRepo: params.repo,
    defaultBranch: branch,
  });
  const generateFn = params.generateFn ?? defaultGenerateFn;
  const outputSpec = Output.object({
    schema: analysisResultSchema,
    name: "AnalysisResult",
    description:
      "Grounded technical repository analysis including CV highlights, verified tech stack, and structured README data.",
  });

  const hasInitialLanguages =
    Object.keys(params.initialLanguages ?? {}).filter((k) => k.trim().length > 0).length > 0;
  const initialActiveTools: RepoInspectionToolName[] = hasInitialLanguages
    ? ["get_repo_tree", "read_key_files", "get_recent_commits"]
    : ["get_repo_tree", "read_key_files", "get_repo_languages", "get_recent_commits"];
  const providerOptions = buildProviderOptions(provider);

  let lastSchemaIssues: string[] = [];

  for (let attempt = 1; attempt <= maxSchemaAttempts; attempt += 1) {
    const abortSignal = AbortSignal.timeout(timeoutMs);
    const snapshotBeforeAttempt = evidence.getSnapshot();
    const isRetryWithEvidence =
      attempt > 1 &&
      (snapshotBeforeAttempt.filesRead.length > 0 || snapshotBeforeAttempt.treePaths.length > 0);
    const prompt = buildUserPrompt({
      owner: params.owner,
      repo: params.repo,
      branch,
      description: params.description,
      primaryLanguage: params.primaryLanguage,
      initialLanguages: params.initialLanguages,
      previousIssues: attempt > 1 ? lastSchemaIssues : undefined,
      collectedEvidenceDigest: isRetryWithEvidence
        ? buildCompactEvidenceDigest(snapshotBeforeAttempt)
        : undefined,
    });

    let response: AgentGenerateResponse;
    try {
      response = await generateFn({
        model: resolvedModel,
        system: REPO_ANALYZER_SYSTEM_PROMPT,
        prompt,
        tools,
        activeTools: isRetryWithEvidence ? [] : initialActiveTools,
        prepareStep: ({ stepNumber }) => {
          if (isRetryWithEvidence) {
            return { activeTools: [] };
          }
          // Guarantee the final step always produces the structured JSON object
          // instead of exhausting stepCountIs(maxSteps) on another tool call.
          if (stepNumber >= maxSteps - 1) {
            return { activeTools: [] };
          }
          // Once key files have been read by step 2, immediately synthesize JSON
          // to stay within NFR-01 <= 3,000 tokens/repo and Groq's 8K TPM cap.
          if (stepNumber >= 2 && evidence.getSnapshot().filesRead.length > 0) {
            return { activeTools: [] };
          }
          return { activeTools: initialActiveTools };
        },
        providerOptions,
        stopWhen: stepCountIs(maxSteps),
        output: outputSpec,
        abortSignal,
        maxRetries: 0,
      });
    } catch (error) {
      const errorUsage = extractUsageTokens(extractErrorUsage(error));
      promptTokens += errorUsage.promptTokens;
      completionTokens += errorUsage.completionTokens;
      totalTokens += errorUsage.totalTokens;

      if (isSchemaError(error)) {
        lastSchemaIssues = extractSchemaIssues(error);
        if (attempt < maxSchemaAttempts) {
          logger.warn("AI agent structured output failed validation; retrying once", {
            repositoryId: params.repositoryId,
            repoFullName,
            providerUsed: provider,
            attempt,
            issues: lastSchemaIssues,
          });
          continue;
        }

        const schemaErr = new AgentSchemaValidationError({
          attempts: attempt,
          issues: lastSchemaIssues,
        });
        emitTelemetryLog({
          level: "error",
          message: "AI repository analysis failed schema validation",
          repositoryId: params.repositoryId,
          repoFullName,
          providerUsed: provider,
          telemetry: {
            promptTokens,
            completionTokens,
            totalTokens,
            latencyMs: computeLatency(),
            toolCallsCount,
            schemaValid: false,
            ungroundedFilteredCount: 0,
          },
          errorType: schemaErr.name,
        });
        throw schemaErr;
      }

      const providerErr = classifyProviderError(error, provider, abortSignal.aborted);
      emitTelemetryLog({
        level: "error",
        message: "AI repository analysis failed due to provider error",
        repositoryId: params.repositoryId,
        repoFullName,
        providerUsed: provider,
        telemetry: {
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs: computeLatency(),
          toolCallsCount,
          schemaValid: false,
          ungroundedFilteredCount: 0,
        },
        errorType: providerErr.name,
      });
      throw providerErr;
    }

    const usage = extractUsageTokens(response.usage);
    promptTokens += usage.promptTokens;
    completionTokens += usage.completionTokens;
    totalTokens += usage.totalTokens;
    toolCallsCount += countToolCalls(response);

    let rawOutput: unknown;
    try {
      rawOutput = response.output;
    } catch (error) {
      if (isSchemaError(error)) {
        lastSchemaIssues = extractSchemaIssues(error);
        if (attempt < maxSchemaAttempts) {
          logger.warn("AI agent returned no structured output; retrying once", {
            repositoryId: params.repositoryId,
            repoFullName,
            providerUsed: provider,
            attempt,
            issues: lastSchemaIssues,
          });
          continue;
        }
        const schemaErr = new AgentSchemaValidationError({
          attempts: attempt,
          issues: lastSchemaIssues,
        });
        emitTelemetryLog({
          level: "error",
          message: "AI repository analysis failed to produce structured output",
          repositoryId: params.repositoryId,
          repoFullName,
          providerUsed: provider,
          telemetry: {
            promptTokens,
            completionTokens,
            totalTokens,
            latencyMs: computeLatency(),
            toolCallsCount,
            schemaValid: false,
            ungroundedFilteredCount: 0,
          },
          errorType: schemaErr.name,
        });
        throw schemaErr;
      }
      const providerErr = classifyProviderError(error, provider, abortSignal.aborted);
      emitTelemetryLog({
        level: "error",
        message: "AI repository analysis failed while accessing structured output",
        repositoryId: params.repositoryId,
        repoFullName,
        providerUsed: provider,
        telemetry: {
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs: computeLatency(),
          toolCallsCount,
          schemaValid: false,
          ungroundedFilteredCount: 0,
        },
        errorType: providerErr.name,
      });
      throw providerErr;
    }

    const parsed = analysisResultSchema.safeParse(rawOutput);
    if (!parsed.success) {
      lastSchemaIssues = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "root"}: ${issue.message}`
      );

      if (attempt < maxSchemaAttempts) {
        logger.warn("AI agent output failed Zod validation; retrying once", {
          repositoryId: params.repositoryId,
          repoFullName,
          providerUsed: provider,
          attempt,
          issues: lastSchemaIssues,
        });
        continue;
      }

      const schemaErr = new AgentSchemaValidationError({
        attempts: attempt,
        issues: lastSchemaIssues,
      });
      emitTelemetryLog({
        level: "error",
        message: "AI repository analysis failed Zod validation after retry",
        repositoryId: params.repositoryId,
        repoFullName,
        providerUsed: provider,
        telemetry: {
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs: computeLatency(),
          toolCallsCount,
          schemaValid: false,
          ungroundedFilteredCount: 0,
        },
        errorType: schemaErr.name,
      });
      throw schemaErr;
    }

    await hydrateMinimalEvidenceIfEmpty(tools, evidence);

    const { groundedResult, ungroundedFilteredCount } = groundAnalysisResult(
      parsed.data,
      evidence.getSnapshot()
    );

    const finalValidation = analysisResultSchema.safeParse(groundedResult);
    if (!finalValidation.success) {
      const zeroEvidenceErr = new AgentSchemaValidationError({
        attempts: attempt,
        issues: finalValidation.error.issues.map(
          (issue) => `${issue.path.join(".") || "root"}: ${issue.message}`
        ),
      });
      emitTelemetryLog({
        level: "error",
        message: "AI repository analysis rejected because grounded output violated schema",
        repositoryId: params.repositoryId,
        repoFullName,
        providerUsed: provider,
        telemetry: {
          promptTokens,
          completionTokens,
          totalTokens,
          latencyMs: computeLatency(),
          toolCallsCount,
          schemaValid: false,
          ungroundedFilteredCount,
        },
        errorType: zeroEvidenceErr.name,
      });
      throw zeroEvidenceErr;
    }

    const telemetry: AgentTelemetry = {
      promptTokens,
      completionTokens,
      totalTokens,
      latencyMs: computeLatency(),
      toolCallsCount,
      schemaValid: true,
      ungroundedFilteredCount,
    };

    emitTelemetryLog({
      level: "info",
      message: "AI repository analysis completed",
      repositoryId: params.repositoryId,
      repoFullName,
      providerUsed: provider,
      telemetry,
    });

    return {
      result: groundedResult,
      providerUsed: provider,
      telemetry,
    };
  }

  throw new AgentSchemaValidationError({
    attempts: maxSchemaAttempts,
    issues: lastSchemaIssues,
  });
}

