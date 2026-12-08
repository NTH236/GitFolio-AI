# Task Report: TASK-03 — Core Repo Analyzer AI Agent (FR-03), 4 Bounded GitHub Tools, Zod Grounding & Structured Telemetry (FR-08)

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-03` |
| **Date Completed** | `2026-12-08` |
| **Related Requirements** | `FR-03`, `FR-08`, `NFR-01`, `NFR-02`, `NFR-04`, `NFR-06` |
| **Task Category** | `AI Agent` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/fr03-ai-repo-analyzer` |
| **Pull Request** | `PENDING` (Target: `develop`) |
| **Commit SHAs** | `bc4e165` (`feat(agent): add Zod AnalysisResult schemas and manifest tech grounding engine`), `e320c10` (`feat(agent): implement 4 bounded Octokit repository inspection tools`), `e9d99ae` (`feat(agent): implement Repo Analyzer orchestrator with retry and FR-08 telemetry`), `19a8750` (`test(agent): add unit tests for schemas, bounded tools and analyzer orchestrator`) |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
[TASK-03] Implement Core Repo Analyzer AI Agent (FR-03), 4 Bounded GitHub Tools, Zod Grounding & Structured Telemetry (FR-08)

Role & Mandatory Context:
You are the Coding Agent working in `/home/alpha/My_Projects/DoAn`.
Before writing or modifying ANY file, you MUST read these authoritative files in order:
1. `agent/AGENTS.md` (especially Section 5 Automated OpenCode QA Trigger & Section 6 Watchlist)
2. `agent/TASK_BACKLOG.md` (`TASK-03` scope & >=85% coverage pass criteria)
3. `doc/en/SRS.md` (`FR-03`, `FR-08`, `NFR-01`, `NFR-02`, `NFR-04`, `NFR-06`)
4. `doc/en/DIAGRAM.md` (Diagrams 2, 3, 4, 5 — `AnalysisResultSchema`, `ReadmeStructuredData`, bounded tool loop)
5. `doc/en/GIT_WORK_FLOW.md` & `doc/en/PROJECT_WORK_FLOW.md`
6. Existing code: `src/services/github.service.ts`, `src/lib/logger.ts`, `src/lib/env.ts`, `prisma/schema.prisma`.
7. Installed AI SDK TypeScript definitions: inspect `node_modules/ai/dist/index.d.ts` and `node_modules/@ai-sdk/google/dist/index.d.ts` BEFORE writing any AI SDK code so you use exact `ai@7.1.1` + `zod@4.6.7` APIs (`tool` with `inputSchema`, `stopWhen: stepCountIs(5)`, `Output.object(...)` / `generateText`, `createGoogleGenerativeAI` — DO NOT use legacy v4 `maxSteps` or `parameters`).

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*` (only reference `.env.example`).
- NEVER introduce local LLMs (Ollama) or unapproved packages (`package.json` & `prisma/schema.prisma` MUST remain unchanged).
- Scope is strictly `TASK-03` (`src/agent/schemas.ts`, `src/agent/tools.ts`, `src/agent/analyzer.ts` + unit tests): DO NOT implement `src/agent/fallback.ts`, `src/services/rate-limit.service.ts`, `POST /api/agent/analyze`, or UI wiring yet (those belong to `TASK-04`).
- NEVER implement any `FUTURE_EXTENSIONS.md` items.
- NEVER run `gitleaks --no-git` locally (use `gitleaks git .` and `gitleaks protect --staged`).

Deliverables (Execute on a new GitFlow branch `feature/fr03-ai-repo-analyzer` branched from `develop`):

1. Zod Output Contracts & Grounding Engine (`src/agent/schemas.ts`):
   - Define `readmeStructuredDataSchema` and `analysisResultSchema` matching `DIAGRAM.md` Diagram 3 & `SRS.md` `FR-03`:
     * `projectTitle`: trimmed non-empty string (<= 120 chars)
     * `oneLineSummary`: trimmed non-empty string (<= 160 chars)
     * `problemSolved`: trimmed non-empty string
     * `architectureSummary`: trimmed non-empty string
     * `techStack`: array of trimmed non-empty strings (deduplicated)
     * `cvHighlights`: array of 1–5 (prompt target: 3–4) concise impact-oriented bullet strings
     * `readmeDraft`: `{ badges: string[], features: string[], prerequisites: string[], installationSteps: string[], usageExample: string }`
     * `evidenceFiles`: array of inspected file paths
     * `confidenceScore`: finite number clamped/validated in `[0, 1]`
   - Implement a deterministic manifest dependency extractor (`extractGroundedTechEvidence`) supporting `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, and `Dockerfile` plus GitHub language stats.
   - Implement `groundAnalysisResult(result, collectedEvidence)` to cross-check AI-returned `techStack` against verified GitHub languages & manifest dependencies (filtering unverified fabricated tech items while mapping canonical names cleanly, ensuring `evidenceFiles` only lists files actually read, and reporting `ungroundedFilteredCount` for evaluation telemetry — keeping hallucination rate <= 5% per `NFR-02`).

2. 4 Bounded Octokit Inspection Tools (`src/agent/tools.ts`):
   - Define an injectable `RepoInspectorOctokit` interface (for clean Vitest mocking without live network calls) and a `createRepoInspectorOctokit(accessToken?)` factory.
   - Implement the exact **4 bounded tools** (`SRS.md` `FR-03`):
     1. `get_repo_tree(owner, repo, branch)`: calls GitHub recursive Git Trees API; strictly filters to **max depth 3**, excludes `node_modules`, `.git`, `dist`, `build`, `.next`, `coverage`, `vendor`, lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `poetry.lock`, `Cargo.lock`), and binary/media extensions; caps output at **max 150 entries**; returns `{ entries, truncated, totalFiltered }`.
     2. `read_key_files(owner, repo, paths[])`: caps input to **max 5 paths** per call; blocks `.env` / `.env.*`, lockfiles, and binary extensions (returning a safe skipped reason); decodes GitHub base64 content safely; **truncates every file at max 6,000 characters** with an explicit truncation marker; handles per-file `404` gracefully without aborting other paths; records read files and extracted manifest signals into an injected `EvidenceCollector`.
     3. `get_repo_languages(owner, repo)`: calls `repos.listLanguages`, sanitizes finite non-negative byte counts, computes percentages, and records verified languages into `EvidenceCollector`.
     4. `get_recent_commits(owner, repo, limit = 10)`: clamps `limit` to `1..10`, calls `repos.listCommits`, returns compact `{ sha (7 chars), message (first line <= 160 chars), date }` entries.
   - Export `createRepoInspectionTools({ octokit, evidence, defaultOwner, defaultRepo, defaultBranch })` returning exact `ai@7.1.1` `tool({ description, inputSchema, execute })` definitions.

3. Core Repo Analyzer AI Agent Orchestrator (`src/agent/analyzer.ts`):
   - Export typed error classes ready for `TASK-04` Tier-2/Tier-3 fallback wiring:
     * `AgentProviderError` (`provider`, `statusCode`, `isRateLimit`, `isTimeout`, `message`)
     * `AgentSchemaValidationError` (`attempts`, `issues`, `message`)
   - Implement `analyzeRepositoryWithAgent(params)` using `ai@7.1.1` (`generateText`, `stopWhen: stepCountIs(5)`, `Output.object({ schema: analysisResultSchema })` — or verified `ai@7.1.1` equivalent) with `@ai-sdk/google` (`createGoogleGenerativeAI`) as the default primary provider (default model `gemini-2.5-flash`, injectable `model` / `generateFn` for deterministic unit tests).
   - Enforce a configurable per-attempt timeout (default `20_000` ms via `AbortSignal.timeout`) so `TASK-04` can fail over to Groq cleanly on >20s timeouts.
   - System prompt enforces: inspect repo tree + key manifest/README files + languages + commits within <= 5 steps, produce concise STAR/impact CV highlights (3–4 bullets), structured README draft, and STRICT grounding (never invent technologies absent from tool outputs).
   - Implement **1 automatic retry** on Zod schema validation / structured output failure (`maxSchemaAttempts = 2`); throw `AgentSchemaValidationError` if both attempts fail.
   - Classify upstream HTTP `429`, `503`, timeout/abort errors into `AgentProviderError` with accurate `isRateLimit` / `isTimeout` flags.
   - Post-process valid output with `groundAnalysisResult(output, evidence)`.
   - Log structured JSON telemetry via `src/lib/logger.ts` (`FR-08`) on EVERY invocation (success or failure): `{ repositoryId, repoFullName, providerUsed, fallbackTriggered: false, latencyMs, promptTokens, completionTokens, totalTokens, toolCallsCount, schemaValid, ungroundedFilteredCount }` (never logging API keys or raw secrets).
   - Return `{ result: AnalysisResult, providerUsed: "GEMINI" | "GROQ", telemetry: { promptTokens, completionTokens, totalTokens, latencyMs, toolCallsCount, schemaValid, ungroundedFilteredCount } }`.

4. Comprehensive Unit Tests (`tests/agent/schemas.test.ts`, `tests/agent/tools.test.ts`, `tests/agent/analyzer.test.ts`):
   - Test Zod schema validation (`oneLineSummary > 160`, invalid `confidenceScore`, missing fields) and `extractGroundedTechEvidence` + `groundAnalysisResult` (filtering hallucinated tech stacks, preserving manifest/language-backed stacks across JS/TS, Python, Go, Java, Rust, Docker).
   - Test all 4 tools in `src/agent/tools.ts`: depth-3 cutoff, exclusion of `node_modules`/`.git`/lockfiles/binaries, 150-entry cap, 5-file cap, 6,000-char truncation, `.env*` rejection, partial 404 handling, language sanitization, commit clamping (`1..10`), and `EvidenceCollector` population.
   - Test `src/agent/analyzer.ts` with mocked `ai@7.1.1` runner & mocked Octokit: happy path multi-step analysis + grounding + structured telemetry log; 1 automatic retry when attempt #1 fails Zod/schema validation; `AgentSchemaValidationError` when both attempts fail; `AgentProviderError` classification on `429` rate-limit, `503` service unavailable, and timeout/AbortError; zero API key leakage in errors/logs.
   - Achieve **>= 85% line coverage** on `src/agent/*` (and overall >= 75% CI gate).

5. Local Verification, Task Report & Metrics Sync:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm test:coverage`
     * `pnpm build`
     * `gitleaks git .` & `gitleaks protect --staged`
   - Create `agent/task_reports/TASK-03_ai-repo-analyzer.md` using `agent/TASK_REPORT_TEMPLATE.md` with THIS ENTIRE PROMPT pasted verbatim in Section 1 and real observed metrics.
   - In `agent/AGENT_METRICS.csv`: update `TASK-01` `first_pass_ci` to `PASS`, update `TASK-02` `pr_number` to `PR #8` & `first_pass_ci` to `PASS`, and append the new `TASK-03` row.
   - Commit cleanly with atomic English Conventional Commits on `feature/fr03-ai-repo-analyzer`.

6. Automated Pre-PR Independent QA Gate (OpenCode CLI — Mandatory per `agent/AGENTS.md` Section 5.6):
   - Trigger OpenCode Independent QA with **ZERO hints**:
     `opencode run --agent qa --auto "Run Independent QA for TASK-03 on current branch."`
   - If QA reports defects (`BUG-03-*`) or `FAIL (Blocked)` (up to max **2** fix loops): fix defects, add regression tests, append `### Update #N (YYYY-MM-DD)` to `agent/task_reports/TASK-03_ai-repo-analyzer.md`, update `agent/AGENT_METRICS.csv`, commit fixes, and re-trigger:
     `opencode run --agent qa --auto "Retest TASK-03 fixes and append Retest Update #N to TEST-TASK-03."`
   - Once QA verdict is `PASS`, commit `tests/qa/task03.qa.test.ts`, `agent/test_reports/TEST-TASK-03_*.md`, `agent/test_reports/BUG_TRACKER.csv`, and `agent/test_reports/BUG_TRACKER.xlsx`, push `feature/fr03-ai-repo-analyzer`, and open a Pull Request targeting `develop`.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/agent/schemas.ts` — Pure JSON-Schema-safe Zod v4 `readmeStructuredDataSchema` & `analysisResultSchema` matching `DIAGRAM.md` Diagram 3, deterministic manifest dependency extractor (`extractGroundedTechEvidence` supporting `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `Dockerfile`, `docker-compose.yml`, `prisma/schema.prisma`, and GitHub language stats), and `groundAnalysisResult` cross-checking AI tech stacks and `evidenceFiles` against verified evidence.
  * `src/agent/tools.ts` — Injectable `RepoInspectorOctokit`, `createRepoInspectorOctokit`, `EvidenceCollector`, path security/size guardrails, and the 4 `ai@7.1.1` `tool({ description, inputSchema, execute })` tools (`get_repo_tree` max depth 3 / 150 entries, `read_key_files` max 5 paths / 6,000-char truncation / `.env*` & lockfile & binary blocking / partial 404 handling, `get_repo_languages`, `get_recent_commits` clamped `1..10`).
  * `src/agent/analyzer.ts` — `AgentProviderError`, `AgentSchemaValidationError`, API-key sanitizer (`sanitizeSensitiveText`), and `analyzeRepositoryWithAgent` using `ai@7.1.1` (`generateText`, `stepCountIs(5)`, `Output.object`, `@ai-sdk/google` `createGoogleGenerativeAI`, 20s `AbortSignal.timeout`, `maxRetries: 0`, 1 automatic schema-validation retry, and structured `FR-08` JSON telemetry on every invocation).
  * `tests/agent/schemas.test.ts`, `tests/agent/tools.test.ts`, `tests/agent/analyzer.test.ts` — 19 comprehensive unit tests verifying Zod contracts, multi-stack grounding, all 4 bounded tool constraints, retry logic, provider error classification, telemetry, and secret scrubbing.
  * `agent/task_reports/TASK-03_ai-repo-analyzer.md` — This task report.
* **Files Modified:**
  * `agent/AGENT_METRICS.csv` — Synced `TASK-01` (`first_pass_ci=PASS`), `TASK-02` (`pr_number=PR #8`, `first_pass_ci=PASS`), and appended `TASK-03`.
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** 100% aligned with `FR-03`, `FR-08`, `DIAGRAM.md` Diagrams 2–5, and installed `ai@7.1.1` + `zod@4.6.7` TypeScript definitions. Zero changes to `package.json` or `prisma/schema.prisma`; strictly scoped to `TASK-03` (zero `TASK-04` fallback/rate-limit/route/UI or `FUTURE_EXTENSIONS.md` code added).

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PENDING` | `0 errors, 0 warnings` (`next lint`) |
| `pnpm typecheck` | `PASS` | `PENDING` | `0 errors` (`TypeScript 5.9.3 strict`) |
| `pnpm test:coverage` | `PASS` | `PENDING` | `136/136 tests passed` (12 files); Overall: `94.56% Lines`; `src/agent/*`: **`92.49% Lines`** (`schemas.ts`: `97.30%`, `tools.ts`: `91.66%`, `analyzer.ts`: `86.12%`) |
| `pnpm build` | `PASS` | `PENDING` | Next.js `15.5.29` production build compiled in `6.1s` |
| `gitleaks` (`git .` & `protect --staged`) | `PASS` | `PENDING` | `0 leaks found` across 32 commits and all staged files |
| `docker build` | `N/A` (no Dockerfile/dep changes) | `PENDING` | Verified on PR CI |

* **First-Pass CI Status:** `PENDING` *(Pending OpenCode Independent QA gate and PR creation)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  1. Initial `pnpm typecheck` caught 21 errors in `tests/agent/tools.test.ts` (0 in `src/agent/*`) because `ai@7.1.1`'s `ToolExecutionOptions` requires `context` and `tool.execute` return type is `T | AsyncIterable<T>` — resolved immediately with `context: {}` and a clean `unwrapToolResult` helper.
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Inspecting `node_modules/ai/dist/index-eqhP8EHS.d.ts` upfront avoided legacy AI SDK v4 API mismatches (`parameters`/`maxSteps`/`promptTokens`), kept `analysisResultSchema` pure JSON-Schema-safe for Zod v4 `Output.object`, and resulted in 0 source TypeScript/ESLint errors on first compile with 92.49% line coverage on `src/agent/*`.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO`
* **Staging Preview / `/api/health` Verified:** `NO`

---

## 6. Post-Review Updates & Incident Log (Append-Only)
*(Leave empty if no post-review changes occurred. Whenever review feedback, CI failures, or runtime bugs arise for this task, append `### Update #N (YYYY-MM-DD)` below — never create a duplicate report file.)*
