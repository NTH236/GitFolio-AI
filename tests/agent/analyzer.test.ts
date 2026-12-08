import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, type LanguageModel } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AgentProviderError,
  AgentSchemaValidationError,
  DEFAULT_GEMINI_MODEL_ID,
  DEFAULT_GROQ_MODEL_ID,
  analyzeRepositoryWithAgent,
  resolveDefaultModelId,
  sanitizeSensitiveText,
  type AgentGenerateFn,
} from "@/agent/analyzer";
import type { AnalysisResult } from "@/agent/schemas";
import type { RepoInspectorOctokit } from "@/agent/tools";
import { logger } from "@/lib/logger";

const FAKE_MODEL = { specificationVersion: "v3", provider: "google", modelId: "gemini-2.5-flash" } as unknown as LanguageModel;

function makeMockOctokit(): RepoInspectorOctokit {
  return {
    git: {
      getTree: vi.fn().mockResolvedValue({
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
      getContent: vi.fn().mockImplementation(async ({ path }: { path: string }) => {
        if (path === "package.json") {
          return {
            data: {
              type: "file",
              encoding: "base64",
              content: Buffer.from(
                JSON.stringify({
                  dependencies: { next: "^15.5.0", react: "^19.0.0", "@prisma/client": "^6.19.3" },
                }),
                "utf8"
              ).toString("base64"),
            },
          };
        }
        return {
          data: {
            type: "file",
            encoding: "base64",
            content: Buffer.from("# GitFolio AI\nAutomated developer portfolio.", "utf8").toString(
              "base64"
            ),
          },
        };
      }),
      listLanguages: vi.fn().mockResolvedValue({
        data: { TypeScript: 42000, CSS: 3000 },
      }),
      listCommits: vi.fn().mockResolvedValue({
        data: [
          {
            sha: "9e4a4c0111111111111111111111111111111111",
            commit: {
              message: "feat(github): implement FR-02 repository sync",
              author: { date: "2026-12-08T11:00:00Z" },
            },
          },
        ],
      }),
    },
  };
}

function makeRawOutput(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "GitFolio AI",
    oneLineSummary: "Automated developer CV, README, and portfolio generator grounded in GitHub repos.",
    problemSolved: "Eliminates manual CV and README authoring from scattered repositories.",
    architectureSummary: "Next.js App Router modular monolith with Prisma ORM and bounded AI tools.",
    techStack: ["Next.js", "React", "TypeScript", "Prisma", "Kubernetes"],
    cvHighlights: [
      "Built Next.js 15 App Router full-stack web application with strict TypeScript.",
      "Designed relational PostgreSQL data layer using Prisma ORM.",
      "Implemented bounded Octokit repository inspection for grounded summaries.",
    ],
    readmeDraft: {
      badges: ["Next.js", "TypeScript", "Prisma"],
      features: ["GitHub repository sync", "Automated CV highlights"],
      prerequisites: ["Node.js 24 LTS"],
      installationSteps: ["pnpm install", "pnpm dev"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "README.md", "src/hallucinated.ts"],
    confidenceScore: 0.91,
    ...overrides,
  };
}

describe("analyzeRepositoryWithAgent", () => {
  const originalGeminiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalGeminiKey === undefined) {
      delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    } else {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = originalGeminiKey;
    }
  });

  it("executes multi-step tool inspection, grounds techStack & evidenceFiles, and emits FR-08 structured telemetry", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const octokit = makeMockOctokit();

    const generateFn: AgentGenerateFn = vi.fn().mockImplementation(async (request) => {
      expect(request.maxRetries).toBe(0);
      expect(request.abortSignal).toBeInstanceOf(AbortSignal);
      expect(Object.keys(request.tools)).toEqual([
        "get_repo_tree",
        "read_key_files",
        "get_repo_languages",
        "get_recent_commits",
      ]);

      // Simulate agent invoking bounded tools during reasoning steps
      const execCtx = { toolCallId: "tc_sim", messages: [], context: {} };
      await request.tools.get_repo_tree.execute!({}, execCtx);
      await request.tools.get_repo_languages.execute!({}, execCtx);
      await request.tools.read_key_files.execute!(
        { paths: ["package.json", "README.md"] },
        execCtx
      );
      await request.tools.get_recent_commits.execute!({ limit: 5 }, execCtx);

      return {
        output: makeRawOutput(),
        usage: { inputTokens: 1400, outputTokens: 520, totalTokens: 1920 },
        toolCalls: [{}, {}, {}, {}],
      };
    });

    const analysis = await analyzeRepositoryWithAgent({
      repositoryId: "repo_1",
      owner: "NTH236",
      repo: "GitFolio-AI",
      branch: "develop",
      description: "Automated developer portfolio generator",
      primaryLanguage: "TypeScript",
      model: FAKE_MODEL,
      octokit,
      generateFn,
    });

    expect(analysis.providerUsed).toBe("GEMINI");
    // "Kubernetes" filtered out; verified stack kept
    expect(analysis.result.techStack).toEqual(["Next.js", "React", "TypeScript", "Prisma"]);
    // Fabricated file removed; only actually read files kept
    expect(analysis.result.evidenceFiles).toEqual(["package.json", "README.md"]);
    expect(analysis.telemetry).toMatchObject({
      promptTokens: 1400,
      completionTokens: 520,
      totalTokens: 1920,
      toolCallsCount: 4,
      schemaValid: true,
      ungroundedFilteredCount: 1,
    });

    expect(infoSpy).toHaveBeenCalledWith(
      "AI repository analysis completed",
      expect.objectContaining({
        repositoryId: "repo_1",
        repoFullName: "NTH236/GitFolio-AI",
        providerUsed: "GEMINI",
        fallbackTriggered: false,
        promptTokens: 1400,
        completionTokens: 520,
        totalTokens: 1920,
        toolCallsCount: 4,
        schemaValid: true,
        ungroundedFilteredCount: 1,
      })
    );
  });

  it("retries once automatically when attempt #1 fails Zod validation and succeeds on attempt #2", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);

    const generateFn = vi
      .fn<AgentGenerateFn>()
      .mockResolvedValueOnce({
        output: makeRawOutput({ oneLineSummary: "z".repeat(200) }),
        usage: { inputTokens: 800, outputTokens: 300, totalTokens: 1100 },
        steps: [{ toolCalls: [{}, {}] }],
      })
      .mockImplementationOnce(async (request) => {
        expect(request.prompt).toContain("Previous output failed schema validation");
        return {
          output: makeRawOutput({ techStack: ["TypeScript"] }),
          usage: { inputTokens: 900, outputTokens: 350, totalTokens: 1250 },
          steps: [{ toolCalls: [{}] }],
        };
      });

    const outcome = await analyzeRepositoryWithAgent({
      repositoryId: "repo_retry",
      owner: "NTH236",
      repo: "GitFolio-AI",
      initialLanguages: { TypeScript: 10000 },
      model: FAKE_MODEL,
      octokit: makeMockOctokit(),
      generateFn,
    });

    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(outcome.telemetry.promptTokens).toBe(1700);
    expect(outcome.telemetry.completionTokens).toBe(650);
    expect(outcome.telemetry.toolCallsCount).toBe(3);
    expect(outcome.telemetry.schemaValid).toBe(true);
  });

  it("retries once on NoObjectGeneratedError / NoOutputGeneratedError and throws AgentSchemaValidationError if both fail", async () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);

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
        get output() {
          throw new NoOutputGeneratedError({ message: "No structured output produced" });
        },
        usage: { inputTokens: 120, outputTokens: 30, totalTokens: 150 },
        toolCalls: [],
      });

    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo_fail_schema",
        owner: "NTH236",
        repo: "broken-output",
        model: FAKE_MODEL,
        octokit: makeMockOctokit(),
        generateFn,
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AgentSchemaValidationError);
      const schemaErr = error as AgentSchemaValidationError;
      expect(schemaErr.attempts).toBe(2);
      expect(schemaErr.issues.length).toBeGreaterThan(0);
      return true;
    });

    expect(generateFn).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("structured output"),
      expect.objectContaining({
        repositoryId: "repo_fail_schema",
        schemaValid: false,
        errorType: "AgentSchemaValidationError",
      })
    );
  });

  it("classifies HTTP 429 rate-limit, HTTP 503 service unavailable, and timeout errors into AgentProviderError without retrying", async () => {
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    // 429 Rate limit
    const fakeGoogleKey = ["AIza", "SyFakeSecretKey1234567890abcd"].join("");
    const rateLimitFn = vi.fn<AgentGenerateFn>().mockRejectedValueOnce(
      new APICallError({
        message: `Quota exceeded for key=${fakeGoogleKey}`,
        url: "https://generativelanguage.googleapis.com/v1beta/models",
        requestBodyValues: {},
        statusCode: 429,
        isRetryable: true,
      })
    );

    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo_429",
        owner: "NTH236",
        repo: "GitFolio-AI",
        model: FAKE_MODEL,
        octokit: makeMockOctokit(),
        generateFn: rateLimitFn,
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AgentProviderError);
      const err = error as AgentProviderError;
      expect(err.provider).toBe("GEMINI");
      expect(err.statusCode).toBe(429);
      expect(err.isRateLimit).toBe(true);
      expect(err.isTimeout).toBe(false);
      expect(err.message).not.toContain(fakeGoogleKey);
      return true;
    });
    expect(rateLimitFn).toHaveBeenCalledTimes(1);

    // 503 Service unavailable with secret scrubbing check
    const unavailableFn = vi.fn<AgentGenerateFn>().mockRejectedValueOnce(
      new APICallError({
        message: "Service Unavailable with Authorization Bearer super_secret_token_999",
        url: "https://generativelanguage.googleapis.com/v1beta/models",
        requestBodyValues: {},
        statusCode: 503,
        isRetryable: true,
      })
    );

    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo_503",
        owner: "NTH236",
        repo: "GitFolio-AI",
        model: FAKE_MODEL,
        octokit: makeMockOctokit(),
        generateFn: unavailableFn,
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AgentProviderError);
      const err = error as AgentProviderError;
      expect(err.statusCode).toBe(503);
      expect(err.isRateLimit).toBe(false);
      expect(err.isTimeout).toBe(false);
      expect(err.message).not.toContain("super_secret_token_999");
      expect(err.message).toContain("[REDACTED]");
      return true;
    });

    // Timeout / AbortError
    const timeoutErr = new Error("The operation was aborted due to timeout");
    timeoutErr.name = "TimeoutError";
    const timeoutFn = vi.fn<AgentGenerateFn>().mockRejectedValueOnce(timeoutErr);

    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo_timeout",
        owner: "NTH236",
        repo: "GitFolio-AI",
        provider: "GROQ",
        model: FAKE_MODEL,
        octokit: makeMockOctokit(),
        generateFn: timeoutFn,
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AgentProviderError);
      const err = error as AgentProviderError;
      expect(err.provider).toBe("GROQ");
      expect(err.isTimeout).toBe(true);
      expect(err.isRateLimit).toBe(false);
      return true;
    });

    expect(errorSpy).toHaveBeenCalledTimes(3);
  });

  it("fails fast with AgentProviderError (401) when GOOGLE_GENERATIVE_AI_API_KEY is missing and no model is injected", async () => {
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo_nokey",
        owner: "NTH236",
        repo: "GitFolio-AI",
        octokit: makeMockOctokit(),
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AgentProviderError);
      const err = error as AgentProviderError;
      expect(err.statusCode).toBe(401);
      expect(err.isRateLimit).toBe(false);
      return true;
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("scrubs API keys and tokens via sanitizeSensitiveText", () => {
    const fakeGoogle = ["AIza", "SyAbCdEfGhIjKlMnOpQrStUvWx"].join("");
    const fakePat = ["github_pat_", "11ABCDEFG0abcDEF1234567890token"].join("");
    const fakeOpenAi = ["sk-proj-", "abcdefghijklmnopqrstuvwxyz1234567890"].join("");
    const fakeAws = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
    const fakeSlack = ["xoxb-", "123456789012-abcdefghijklmnop"].join("");
    const raw = `api_key=secret_123 api_key="quoted_secret_1" token='single_secret_2' Bearer tok_abc ${fakeGoogle} ${fakePat} ${fakeOpenAi} ${fakeAws} ${fakeSlack}`;
    const cleaned = sanitizeSensitiveText(raw);

    expect(cleaned).not.toContain("secret_123");
    expect(cleaned).not.toContain("quoted_secret_1");
    expect(cleaned).not.toContain("single_secret_2");
    expect(cleaned).not.toContain("tok_abc");
    expect(cleaned).not.toContain(fakeGoogle);
    expect(cleaned).not.toContain(fakePat);
    expect(cleaned).not.toContain(fakeOpenAi);
    expect(cleaned).not.toContain(fakeAws);
    expect(cleaned).not.toContain(fakeSlack);
    expect(cleaned).toContain("[REDACTED]");
  });

  it("resolves Groq provider natively and rejects non-finite timeoutMs with AgentProviderError + telemetry", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);

    let capturedProvider = "";
    const groqFakeKey = ["gsk_", "unitTestGroqPlaceholderKey12345"].join("");
    const groqResult = await analyzeRepositoryWithAgent({
      repositoryId: "repo_groq_native",
      owner: "NTH236",
      repo: "GitFolio-AI",
      provider: "GROQ",
      apiKey: groqFakeKey,
      octokit: makeMockOctokit(),
      generateFn: async (request) => {
        capturedProvider = String((request.model as { provider?: unknown }).provider);
        return {
          output: makeRawOutput(),
          usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
        };
      },
    });

    expect(groqResult.providerUsed).toBe("GROQ");
    expect(capturedProvider).toContain("groq");
    expect(infoSpy).toHaveBeenCalled();

    await expect(
      analyzeRepositoryWithAgent({
        repositoryId: "repo_nan_timeout",
        owner: "NTH236",
        repo: "GitFolio-AI",
        timeoutMs: Number.NaN,
        model: FAKE_MODEL,
        octokit: makeMockOctokit(),
      })
    ).rejects.toBeInstanceOf(AgentProviderError);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("timeoutMs"),
      expect.objectContaining({ repositoryId: "repo_nan_timeout", schemaValid: false })
    );
  });

  it("BUG-03-06 regression: fully redacts quoted key=value secrets containing spaces", () => {
    const doubleQuoted = sanitizeSensitiveText(
      'login failed password="correct horse battery staple" next=ok'
    );
    expect(doubleQuoted).toBe('login failed password="[REDACTED]" next=ok');

    const singleQuoted = sanitizeSensitiveText(
      "auth error secret='my multi word secret' status=401"
    );
    expect(singleQuoted).toBe("auth error secret='[REDACTED]' status=401");

    const escaped = sanitizeSensitiveText('token="part1 \\"quoted\\" part2" done');
    expect(escaped).toBe('token="[REDACTED]" done');
    expect(escaped).not.toContain("part1");
    expect(escaped).not.toContain("part2");
  });

  it("uses updated Gemini & Groq default model IDs and honors GEMINI_MODEL_ID / GROQ_MODEL_ID env overrides", () => {
    const prevGemini = process.env.GEMINI_MODEL_ID;
    const prevGroq = process.env.GROQ_MODEL_ID;

    try {
      delete process.env.GEMINI_MODEL_ID;
      delete process.env.GROQ_MODEL_ID;

      expect(DEFAULT_GEMINI_MODEL_ID).toBe("gemini-3.5-flash-lite");
      expect(DEFAULT_GROQ_MODEL_ID).toBe("openai/gpt-oss-20b");
      expect(resolveDefaultModelId("GEMINI")).toBe("gemini-3.5-flash-lite");
      expect(resolveDefaultModelId("GROQ")).toBe("openai/gpt-oss-20b");

      process.env.GEMINI_MODEL_ID = "  gemini-3.5-flash  ";
      process.env.GROQ_MODEL_ID = "  openai/gpt-oss-120b  ";

      expect(resolveDefaultModelId("GEMINI")).toBe("gemini-3.5-flash");
      expect(resolveDefaultModelId("GROQ")).toBe("openai/gpt-oss-120b");

      process.env.GEMINI_MODEL_ID = "   ";
      process.env.GROQ_MODEL_ID = "";

      expect(resolveDefaultModelId("GEMINI")).toBe(DEFAULT_GEMINI_MODEL_ID);
      expect(resolveDefaultModelId("GROQ")).toBe(DEFAULT_GROQ_MODEL_ID);
    } finally {
      if (prevGemini === undefined) delete process.env.GEMINI_MODEL_ID;
      else process.env.GEMINI_MODEL_ID = prevGemini;
      if (prevGroq === undefined) delete process.env.GROQ_MODEL_ID;
      else process.env.GROQ_MODEL_ID = prevGroq;
    }
  });

  it("enforces prepareStep final-answer guarantee, low-latency providerOptions, and evidence-reusing retries", async () => {
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const capturedRequests: Parameters<AgentGenerateFn>[0][] = [];

    const generateFn = vi.fn<AgentGenerateFn>().mockImplementation(async (req) => {
      capturedRequests.push(req);
      if (capturedRequests.length === 1) {
        // Simulate step 0 reading tree & step 1 reading files before failing schema validation
        await req.tools.get_repo_tree.execute!({}, { toolCallId: "t1", messages: [], context: {} });
        await req.tools.read_key_files.execute!(
          { paths: ["package.json"] },
          { toolCallId: "t2", messages: [], context: {} }
        );
        throw new NoObjectGeneratedError({
          message: "No object generated: response did not match schema.",
          response: { id: "r1", timestamp: new Date(), modelId: DEFAULT_GEMINI_MODEL_ID },
          usage: {
            inputTokens: 1200,
            inputTokenDetails: { noCacheTokens: 1200, cacheReadTokens: 0, cacheWriteTokens: 0 },
            outputTokens: 200,
            outputTokenDetails: { textTokens: 200, reasoningTokens: 0 },
            totalTokens: 1400,
          },
          finishReason: "tool-calls",
          cause: new Error("Expected at least 3 cvHighlights"),
        });
      }
      return {
        output: makeRawOutput(),
        usage: { inputTokens: 700, outputTokens: 250, totalTokens: 950 },
      };
    });

    const result = await analyzeRepositoryWithAgent({
      repositoryId: "repo_opt",
      owner: "NTH236",
      repo: "GitFolio-AI",
      provider: "GEMINI",
      initialLanguages: { TypeScript: 9000 },
      model: FAKE_MODEL,
      octokit: makeMockOctokit(),
      generateFn,
    });

    expect(result.result.projectTitle).toBe("GitFolio AI");
    expect(capturedRequests).toHaveLength(2);

    // Attempt 1: skips redundant get_repo_languages when initialLanguages provided & uses minimal thinking
    const attempt1 = capturedRequests[0]!;
    expect(attempt1.activeTools).toEqual(["get_repo_tree", "read_key_files", "get_recent_commits"]);
    expect(attempt1.providerOptions).toEqual({
      google: { thinkingConfig: { thinkingLevel: "minimal" } },
    });
    // prepareStep disables tools once files are read at step >= 2 OR at final step (step 4)
    expect(attempt1.prepareStep?.({ stepNumber: 0 })).toEqual({
      activeTools: ["get_repo_tree", "read_key_files", "get_recent_commits"],
    });
    expect(attempt1.prepareStep?.({ stepNumber: 2 })).toEqual({ activeTools: [] });
    expect(attempt1.prepareStep?.({ stepNumber: 4 })).toEqual({ activeTools: [] });

    // Attempt 2: reuses already-collected evidence with zero tools (single fast JSON completion)
    const attempt2 = capturedRequests[1]!;
    expect(attempt2.activeTools).toEqual([]);
    expect(attempt2.prepareStep?.({ stepNumber: 0 })).toEqual({ activeTools: [] });
    expect(attempt2.prompt).toContain("Already-read key files");
    expect(attempt2.prompt).toContain("finishReason=tool-calls");
    expect(attempt2.prompt).toContain("Expected at least 3 cvHighlights");
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("retrying once"),
      expect.objectContaining({
        issues: expect.arrayContaining([
          expect.stringContaining("finishReason=tool-calls"),
          expect.stringContaining("Expected at least 3 cvHighlights"),
        ]),
      })
    );

    // Groq uses reasoningEffort: "low" to stay inside 8K TPM Free Tier
    const groqRequests: Parameters<AgentGenerateFn>[0][] = [];
    await analyzeRepositoryWithAgent({
      repositoryId: "repo_groq_opt",
      owner: "NTH236",
      repo: "GitFolio-AI",
      provider: "GROQ",
      model: FAKE_MODEL,
      octokit: makeMockOctokit(),
      generateFn: async (req) => {
        groqRequests.push(req);
        return { output: makeRawOutput(), usage: { inputTokens: 800, outputTokens: 200, totalTokens: 1000 } };
      },
    });
    expect(groqRequests[0]?.providerOptions).toEqual({
      groq: { reasoningEffort: "low" },
    });
  });
});
