# Task Report: TASK-04 — 3-Tier Resilience Engine (SHA Cache -> Groq -> Rule Fallback), Daily Rate Limiting (FR-04), POST /api/agent/analyze & Live Dashboard Wiring

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-04` |
| **Date Completed** | `2026-12-08` |
| **Related Requirements** | `FR-04`, `FR-08`, `NFR-01`, `NFR-03`, `NFR-04`, `NFR-06` |
| **Task Category** | `Fallback/Logic` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/fr04-resilience-fallback` |
| **Pull Request** | `PR #10` (Target: `develop`; CI `PASS` in `2m10s`, run `48070375367`; Milestone tag `v0.5.0` upon merge) |
| **Commit SHAs** | `45409fb` (`feat(fallback): add rolling 24h daily AI rate limiter service`), `19ea25f` (`feat(fallback): implement 3-tier resilience engine with SHA cache, Groq and rule fallback`), `c35cacc` (`feat(agent): add authenticated POST /api/agent/analyze endpoint`), `a8a4580` (`feat(ui): wire live dashboard analysis progress, re-analyze and real sidebar quota`), `9600840` (`test(fallback): add chaos, rate-limit and /api/agent/analyze security tests`), `5b80a6a` (`fix(fallback): resolve QA defects BUG-04-01 through BUG-04-04`), `ccf92bc` (`fix(fallback): persist durable rate-limit overwrite ledger across restarts and rule fallbacks`) |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
[TASK-04] Implement 3-Tier Resilience Engine (SHA Cache -> Groq -> Rule Fallback), Daily Rate Limiting (FR-04), POST /api/agent/analyze & Live Dashboard Wiring

Role & Mandatory Context:
You are the Coding Agent working in `/home/alpha/My_Projects/DoAn`.
Before writing or modifying ANY file, you MUST read these authoritative files in order:
1. `agent/AGENTS.md` (especially Section 5 Automated OpenCode QA Trigger, Living Update Rule, TASK_BACKLOG sync & Section 6 Watchlist)
2. `agent/TASK_BACKLOG.md` (`TASK-04` scope, chaos test scenarios & >=85% coverage pass criteria)
3. `doc/en/SRS.md` (`FR-04`, `FR-08`, `NFR-01`, `NFR-03`, `NFR-04`, `NFR-06`)
4. `doc/en/DIAGRAM.md` (Diagrams 2, 3, 4 Sequence & 5 Part A State Machine)
5. `doc/en/GIT_WORK_FLOW.md` & `doc/en/PROJECT_WORK_FLOW.md`
6. Existing code: `prisma/schema.prisma`, `src/agent/schemas.ts`, `src/agent/tools.ts`, `src/agent/analyzer.ts`, `src/app/api/repos/route.ts`, `src/app/dashboard/layout.tsx`, `src/app/dashboard/page.tsx`, `src/components/dashboard/RepoDashboardClient.tsx`, `src/components/dashboard/RepoCard.tsx`.

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*` (only reference `.env.example`).
- NEVER modify `prisma/schema.prisma` or `package.json` (zero schema drift, zero unapproved packages).
- NEVER expose GitHub `accessToken` in client sessions, API responses, or logs (`TC-01-17` MUST remain green). Read `accessToken` strictly server-side from Auth.js JWT via `getToken` (`next-auth/jwt`).
- Scope is strictly `TASK-04` (`FR-04`, `POST /api/agent/analyze`, Dashboard live analyze & real sidebar quota): DO NOT implement `FR-05` CV Builder/PDF, `FR-06` README Studio page, `FR-07` Portfolio Editor/SSR page, or any `FUTURE_EXTENSIONS.md` items yet.
- In unit tests, NEVER write literal provider secret patterns (`AIza...`, `gsk_...`, `xoxb-...`, `ghp_...`) as single string literals — assemble synthetic test tokens via `.join("")` so GitHub Push Protection and Gitleaks never trigger false positives.
- NEVER run `gitleaks --no-git` locally (use `gitleaks git .` and `gitleaks protect --staged`).

Deliverables (Execute on a new GitFlow branch `feature/fr04-resilience-fallback` branched from `develop`):

1. Daily Per-User Rate Limiter (`src/services/rate-limit.service.ts`):
   - Enforce **max 10 fresh AI analyses (`GEMINI` | `GROQ`) per user per rolling 24-hour window** (`SRS.md` `FR-04`) backed by PostgreSQL `repo_analyses` (`repository.userId === userId`, `createdAt >= now - 24h`, `providerUsed: { in: ["GEMINI", "GROQ"] }`).
   - Tier-1 SHA cache hits and Tier-3 `RULE_FALLBACK` runs MUST NOT consume daily AI quota.
   - Export `DAILY_AI_ANALYSIS_LIMIT = 10`, `AnalysisRateLimitError` (`statusCode = 429`, `resetAt`, `retryAfterSeconds`, `quota`), and `checkDailyAnalysisQuota(userId, now?)` returning `{ allowed, used, limit, remaining, resetAt }`.

2. 3-Tier Resilience & Deterministic Rule-Based Fallback Engine (`src/agent/fallback.ts`):
   - Implement `RepositoryNotFoundError` (`404`) and `EmptyRepositoryError` (`400`) plus deterministic `parseDeterministicRepositoryAnalysis(...)` and orchestrator `analyzeRepositoryWithResilience(params)` following `DIAGRAM.md` Diagrams 4 & 5 Part A:
     * **Ownership & Empty Guard:** Fetch `Repository` matching `{ id: repositoryId, userId }` (prevents IDOR across users). Throw `RepositoryNotFoundError` if absent; throw `EmptyRepositoryError` if `lastCommitSha === ""`.
     * **Tier 1 — Commit-SHA Cache (`<= 200ms`, `0` tokens):** Query `repo_analyses` by unique `(repositoryId, commitSha = repo.lastCommitSha)`. If `!forceRefresh`, `status === "COMPLETED"`, and `analysisResultSchema.safeParse(cached.resultJson).success`, return immediately with `{ analysis, providerUsed: cached.providerUsed, cached: true, fallbackTriggered: false, latencyMs, quota }` without consuming quota or calling LLMs.
     * **Rate Limit Gate (Cache Miss or `forceRefresh`):** Call `checkDailyAnalysisQuota(userId)`. If `!quota.allowed`, throw `AnalysisRateLimitError` (`429`) BEFORE invoking any LLM.
     * **Tier 2 — Gemini Primary -> Groq Secondary Failover:**
       - Call `analyzeRepositoryWithAgent({ ..., provider: "GEMINI", timeoutMs: 20_000 })` (injectable runner for Vitest).
       - If Gemini throws `AgentProviderError` (`429`, `503`, timeout, missing key, upstream failure) OR `AgentSchemaValidationError`, log structured fallback warning and retry once with `provider: "GROQ"` (`timeoutMs: 20_000`).
     * **Tier 3 — Deterministic Rule-Based Parser (`RULE_FALLBACK`, `<= 3s`):**
       - If BOTH Gemini and Groq fail, execute `parseDeterministicRepositoryAnalysis(...)`: inspect up to 5 key files (`README.md`, `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `Dockerfile`) via bounded `readKeyFilesTool` (gracefully handling GitHub failures so even offline/404 repos still degrade safely), extract verified tech via `extractGroundedTechEvidence`, combine with `repo.description`, `repo.languagesJson`, and the first 500 chars of `README.md`, and construct a **100% `analysisResultSchema`-valid** object (`cvHighlights` strictly 3–4 items, non-empty grounded `techStack` & `evidenceFiles`, valid `readmeDraft`, `confidenceScore: 0.5`) with `providerUsed: "RULE_FALLBACK"`.
     * **Persistence & Initial README Seed (`DIAGRAM.md` Diagram 4):**
       - Upsert `repo_analyses` on `repositoryId_commitSha` with `providerUsed`, `resultJson`, `promptTokens`, `completionTokens`, `latencyMs`, `status: "COMPLETED"`.
       - Seed an initial `readme_drafts` row (`userId_repositoryId`) ONLY if none exists yet (never overwrite existing user edits in `readme_drafts`).
       - Emit structured `FR-08` telemetry JSON on every outcome (cache hit, Gemini, Groq Tier-2, Rule Tier-3, rate-limit).

3. Analysis REST API Endpoint (`src/app/api/agent/analyze/route.ts`):
   - Protect with `requireAuthSession()` (`401` + `Cache-Control: no-store` if unauthenticated).
   - Validate JSON body strictly with Zod: `z.object({ repositoryId: z.string().trim().min(1), forceRefresh: z.boolean().optional().default(false) }).strict()` (`400` on malformed JSON or extra fields).
   - Extract server-side GitHub OAuth `accessToken` via `getToken` (`next-auth/jwt`, matching `/api/repos/route.ts` dev/prod cookie handling).
   - Call `analyzeRepositoryWithResilience(...)` and return `200 { analysis, providerUsed, cached, fallbackTriggered, latencyMs, quota }` with `Cache-Control: no-store`.
   - Map errors cleanly without leaking secrets/stack traces: `400` (`EmptyRepositoryError`), `404` (`RepositoryNotFoundError`), `429` (`AnalysisRateLimitError` with `Retry-After` header & `resetAt`), `500` generic safe JSON.

4. Live Dashboard Wiring & Real Quota Indicator (`src/app/dashboard/layout.tsx`, `src/app/dashboard/page.tsx`, `src/components/dashboard/*`):
   - Replace the static `"10 / 10 AI analyses left today"` placeholder in `src/app/dashboard/layout.tsx` with real remaining daily quota from `checkDailyAnalysisQuota(session.user.id)`.
   - Wire the sticky bottom bar's **"Analyze Selected with AI"** button in `RepoDashboardClient.tsx` to invoke `POST /api/agent/analyze` sequentially (or bounded concurrency 2) for each selected repository:
     * Show clear live progress (e.g., `"Analyzing 2 of 4 repositories..."`), disable conflicting actions during run.
     * Immediately update each analyzed `RepoCard`'s live badge (`Cached · Gemini`, `Groq`, `Rule Fallback`) upon completion.
     * Display an informative amber notice banner whenever `RULE_FALLBACK` is used (explaining draft was generated deterministically due to AI quota/outage and remains editable).
     * Display a clear `429` quota banner when daily limit is reached, and stop remaining batch calls gracefully.
   - Add a **"Re-analyze"** action button on already-analyzed `RepoCard` items calling `POST /api/agent/analyze` with `{ repositoryId, forceRefresh: true }`.

5. Chaos / Fault-Injection Tests (`tests/agent/fallback.test.ts`, `tests/rate-limit.test.ts`, `tests/agent/analyze.route.test.ts`):
   - Achieve **>= 85% line coverage** on `src/agent/fallback.ts`, `src/services/rate-limit.service.ts`, and `src/app/api/agent/analyze/route.ts` (and overall >= 75% CI gate).
   - Explicitly test all 4 chaos scenarios + security boundaries:
     1. Tier-1 SHA cache hit → `0` LLM calls, `cached: true`, `0` quota consumed; `forceRefresh: true` bypasses cache.
     2. Gemini HTTP `429` / `503` / timeout → Tier-2 Groq succeeds (`providerUsed: "GROQ"`, `fallbackTriggered: true`).
     3. Both Gemini & Groq fail / keys missing → Tier-3 `RULE_FALLBACK` returns 100% `analysisResultSchema`-valid result with `0` unhandled exceptions and seeds `readme_drafts` only when absent.
     4. Quota >= 10 fresh analyses in 24h → `429 Too Many Requests` with `Retry-After` header before any LLM call; cache hits & `RULE_FALLBACK` rows do not count against the 10/24h quota.
     5. Security: `401` unauthenticated, `400` malformed/strict body & empty repo, `404` IDOR cross-user `repositoryId`, zero secret/token leakage.

6. Local Verification, Reports, Backlog Sync & Automated Pre-PR OpenCode QA Gate:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm test:coverage`
     * `pnpm build`
     * `gitleaks git .` & `gitleaks protect --staged`
   - Create `agent/task_reports/TASK-04_resilience-fallback.md` using `agent/TASK_REPORT_TEMPLATE.md` with THIS ENTIRE PROMPT pasted verbatim in Section 1 and real observed metrics.
   - Append the `TASK-04` row to `agent/AGENT_METRICS.csv` and update `agent/TASK_BACKLOG.md` (`TASK-04` status + `TASK-05` NEXT; note milestone tag `v0.5.0` due upon merge).
   - Commit cleanly on `feature/fr04-resilience-fallback` with atomic English Conventional Commits.
   - Trigger OpenCode Independent QA with **ZERO hints**:
     `opencode run --agent qa --auto "Run Independent QA for TASK-04 on current branch."`
   - If QA reports defects (`BUG-04-*`) or `FAIL (Blocked)` (max **2** automated fix loops per `agent/AGENTS.md` §5.6): fix defects, add regression tests, append `### Update #N (YYYY-MM-DD)` to `agent/task_reports/TASK-04_resilience-fallback.md`, update `agent/AGENT_METRICS.csv`, commit fixes, and re-trigger:
     `opencode run --agent qa --auto "Retest TASK-04 fixes and append Retest Update #N to TEST-TASK-04."`
   - If QA still fails after 2 loops, STOP and escalate to the human maintainer.
   - Once QA verdict is `PASS`, commit `tests/qa/task04.qa.test.ts`, `agent/test_reports/TEST-TASK-04_*.md`, `agent/test_reports/BUG_TRACKER.csv`, and `agent/test_reports/BUG_TRACKER.xlsx`, push `feature/fr04-resilience-fallback`, and open a Pull Request targeting `develop`.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/services/rate-limit.service.ts` — Rolling 24-hour daily quota service (`DAILY_AI_ANALYSIS_LIMIT = 10`, `checkDailyAnalysisQuota`, `computeRetryAfterSeconds`, `AnalysisRateLimitError`) counting only fresh `GEMINI` and `GROQ` analyses (excluding cache hits and `RULE_FALLBACK`).
  * `src/agent/fallback.ts` — 3-tier resilience orchestrator (`analyzeRepositoryWithResilience`), deterministic rule parser (`parseDeterministicRepositoryAnalysis`), initial GFM README seed renderer (`renderInitialReadmeMarkdown`), and typed `RepositoryNotFoundError` (`404`) / `EmptyRepositoryError` (`400`) following `DIAGRAM.md` Diagrams 4 & 5 Part A.
  * `src/app/api/agent/analyze/route.ts` — Authenticated `POST /api/agent/analyze` endpoint (`requireAuthSession`, strict Zod body validation, server-side `getToken` JWT extraction, `400`/`404`/`429`+`Retry-After`/`500` mapping, `Cache-Control: no-store`).
  * `src/components/dashboard/SidebarQuotaIndicator.tsx` — Live sidebar daily quota indicator hydrated from server DB state and refreshed immediately via `gitfolio:quota-updated` CustomEvent on analysis completion.
  * `tests/rate-limit.test.ts`, `tests/agent/fallback.test.ts`, `tests/agent/analyze.route.test.ts` — 14 chaos, fault-injection, and API security tests.
  * `agent/task_reports/TASK-04_resilience-fallback.md` — This task report.
* **Files Modified:**
  * `src/app/dashboard/layout.tsx` — Replaced static `"10 / 10"` placeholder with real `checkDailyAnalysisQuota(session.user.id)` passed to `SidebarQuotaIndicator`.
  * `src/components/dashboard/RepoCard.tsx` — Added `Analyzing...` spinner badge and `"Re-analyze"` button (`forceRefresh: true`) for completed cards.
  * `src/components/dashboard/RepoDashboardClient.tsx` — Wired sequential live `POST /api/agent/analyze` batch execution with live progress (`"Analyzing X of Y repositories..."`), live provider badge updates, amber `RULE_FALLBACK` banner, graceful `429` halt & banner, and `Re-analyze` handler.
  * `tests/qa/task01.qa.test.ts` & `tests/qa/task03.qa.test.ts` — Updated 2 historical pre-TASK-04 static assertions (`TC-01-25` static quota placeholder -> live `SidebarQuotaIndicator`, `TC-03-38` pre-TASK-04 absence check -> core module decoupling check).
  * `agent/AGENT_METRICS.csv` & `agent/TASK_BACKLOG.md` — Appended `TASK-04` metrics row and updated sprint roadmap (`TASK-04` pending merge / `v0.5.0` milestone, `TASK-05` next).
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** 100% aligned with `FR-04`, `FR-08`, `DIAGRAM.md` Diagrams 2–5 Part A, and `AGENTS.md` API contracts. Zero changes to `prisma/schema.prisma`, `package.json`, or `handleSession` (`TC-01-17` green); zero `FR-05`–`FR-07` or `FUTURE_EXTENSIONS.md` items added.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0 errors, 0 warnings` (`next lint`) |
| `pnpm typecheck` | `PASS` | `PASS` | `0 errors` (`TypeScript 5.9.3 strict`) |
| `pnpm test:coverage` | `PASS` | `PASS` | `265/265 tests passed` (17 files); Overall: `95.16% Lines`; `api/agent/analyze/route.ts`: **`97.43%`**, `fallback.ts`: **`94.69%`**, `rate-limit.service.ts`: **`89.36%`**, `logger.ts`: **`100%`** |
| `pnpm build` | `PASS` | `PASS` | Next.js `15.5.29` production build compiled cleanly |
| `gitleaks` (`git .` & `protect --staged`) | `PASS` | `PASS` | `0 leaks found` across 57 commits and all staged files |
| `docker build` | `PASS` | `PASS` | Verified on PR #10 CI (`Lint, Typecheck, Tests, Security & Docker Build` in `2m10s`, run `48070375367`) |

* **First-Pass CI Status:** `PASS` *(PR #10 passed all CI gates on first run in `2m10s`)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  1. Initial `pnpm test` flagged 2 historical static assertions from earlier tasks (`TC-01-25` checking the old static `"10 / 10 AI analyses left today"` string in `layout.tsx`, and `TC-02-41` checking `disabled={isLoadingForks}` in `RepoDashboardClient.tsx`) — resolved cleanly while preserving 100% of prior QA regression invariants.
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Separating `SidebarQuotaIndicator` via a browser `CustomEvent` instead of `useRouter().refresh()` kept SSR dashboard tests router-free while giving instant zero-latency sidebar quota updates after every `POST /api/agent/analyze` response.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `YES` (PR #10 squash-merged at `1c1b1c4`; milestone tag **`v0.5.0`** pushed to `origin`)
* **Staging Preview / `/api/health` Verified:** `YES` — Live Staging deployed automatically via `.github/workflows/cd-staging.yml` to **Render Docker Web Service (Oregon US West)** + **Neon PostgreSQL (Singapore)** at `https://gitfolio-ai-staging.onrender.com/api/health` (`HTTP 200`, `status: "ok"`, `db: "up"`, `latencyMs: 3ms`, `commit` SHA verified).

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-08)
* **Trigger:** OpenCode Independent QA Run #1 (`FAIL (Blocked)` — `34/38` QA tests passed; 4 defects logged: `BUG-04-01` Low, `BUG-04-02` Medium, `BUG-04-03` Low, `BUG-04-04` Medium in `agent/test_reports/TEST-TASK-04_resilience-fallback.md` and `agent/test_reports/BUG_TRACKER.csv`).
* **Fix Commit SHA:** `5b80a6a` (`fix(fallback): resolve QA defects BUG-04-01 through BUG-04-04`)
* **Defects Resolved:**
  1. **`BUG-04-01` (Low — `TC-04-17`):** Wrapped `quotaChecker` during Tier-1 SHA cache hits in `src/agent/fallback.ts` with `try/catch` so a quota-lookup failure degrades gracefully (logs a warning and returns a safe default quota snapshot) without blocking the cached response.
  2. **`BUG-04-02` (Medium — `TC-04-18`):** Prevented repeated `forceRefresh: true` analyses on the same `(repositoryId, commitSha)` from bypassing the 10/24h quota due to in-place `repo_analyses` upserts. Added an auto-reconciling rolling 24h overwrite ledger (`recordFreshAiAnalysisOverwrite`) in `src/services/rate-limit.service.ts` called prior to overwriting an existing in-window `GEMINI`/`GROQ` row in `src/agent/fallback.ts` (zero `prisma/schema.prisma` changes).
  3. **`BUG-04-03` (Low — `TC-04-26`):** Tightened Java Maven setup inference in `inferSetupMetadata` (`src/agent/fallback.ts`) to emit `"mvn spring-boot:run"` only when `"spring boot"` is grounded in `techStack`, defaulting non-Spring Maven projects to `"mvn test"`.
  4. **`BUG-04-04` (Medium — `TC-04-38`):** Added `SAFE_NUMERIC_TELEMETRY_KEYS` (`promptTokens`, `completionTokens`, `totalTokens`) in `src/lib/logger.ts` so numeric `FR-08` token usage counts are preserved in structured logs while all secret/string token fields remain `"[REDACTED]"`.
* **Regression Tests Added:** `tests/logger.test.ts`, `tests/rate-limit.test.ts`, and `tests/agent/fallback.test.ts` (all 4 defect scenarios covered).
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm vitest run tests/qa/task04.qa.test.ts`: `PASS` (`38/38` passed)
  * `pnpm test:coverage`: `PASS` (`254/254` passed across 17 test files); Overall `95.93%` Lines (`rate-limit.service.ts`: **`100%`**, `api/agent/analyze/route.ts`: **`97.43%`**, `fallback.ts`: **`94.80%`**, `logger.ts`: **`100%`**)
  * `pnpm build`: `PASS` (`8.9s`)
  * `gitleaks protect --staged --redact`: `PASS` (`0 leaks found`)
* **Next Action:** Trigger OpenCode Independent QA Retest Update #1.

### Update #2 (2026-12-08)
* **Trigger:** OpenCode Independent QA Retest Update #1 (`FAIL (Blocked)` — `40/42` QA tests passed; `BUG-04-01`, `BUG-04-03`, and `BUG-04-04` `VERIFIED`, while `BUG-04-02` remained `OPEN` due to two new probes: `TC-04-39` `RULE_FALLBACK` overwrite erasing prior AI quota and `TC-04-40` process restart resetting in-memory overwrite ledger).
* **Fix Commit SHA:** `ccf92bc` (`fix(fallback): persist durable rate-limit overwrite ledger across restarts and rule fallbacks`)
* **Root Causes & Fixes (Zero Schema/Package Drift):**
  1. **`TC-04-39` (`RULE_FALLBACK` overwrite):** Updated `src/agent/fallback.ts` to inspect `existingForQuota` before EVERY upsert (including `RULE_FALLBACK`) and call `recordAnalysisRowUpdate(...)`, recording the displaced in-window `GEMINI`/`GROQ` timestamp and updating the bucket's anchor `(latestRowCreatedAtMs, latestRowProvider)`. Updated `getReconciledOverwriteTimestamps` in `src/services/rate-limit.service.ts` to verify non-AI anchors against `prisma.repoAnalysis.findUnique` rather than assuming missing timestamps from the `GEMINI`/`GROQ`-filtered `findMany` mean the row was deleted.
  2. **`TC-04-40` (Process restart durability):** Replaced the process-memory-only `Map` in `src/services/rate-limit.service.ts` with an atomic temp-file-and-rename JSON ledger (`0o600`, configurable via `GITFOLIO_RATE_LIMIT_STORE_PATH`, default in `os.tmpdir()` with worker isolation under `VITEST`) that reloads directly from disk on every check/write and degrades gracefully to memory if the filesystem is read-only. Zero changes to `prisma/schema.prisma` or `package.json`.
* **Regression Tests Added:** Expanded `tests/rate-limit.test.ts` with restart-durability (`vi.resetModules()`), `RULE_FALLBACK` overwrite preservation, DB-reset eviction, and corrupt-ledger recovery tests.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm vitest run tests/qa/task04.qa.test.ts`: `PASS` (`42/42` passed, including `TC-04-39` & `TC-04-40`)
  * `pnpm test:coverage`: `PASS` (`259/259` passed across 17 test files); Overall `94.98%` Lines (`fallback.ts`: **`94.69%`**, `api/agent/analyze/route.ts`: **`97.43%`**, `rate-limit.service.ts`: **`87.23%`**, `logger.ts`: **`100%`**)
  * `pnpm build`: `PASS` (`8.3s`)
  * `gitleaks protect --staged --redact`: `PASS` (`0 leaks found`)
* **Next Action:** Trigger OpenCode Independent QA Retest Update #2 (Loop 2 of max 2).

### Update #3 (2026-12-08 – 2026-12-09) — Accelerated Render Docker Staging CD & Live Cloud Integration Hardening (`PR #11`, `PR #12`, `PR #13`)
* **Trigger:** Human Maintainer decision to accelerate Continuous Deployment (Staging CD) immediately after milestone `v0.5.0` (`1c1b1c4`) so every subsequent sprint (`TASK-05`–`TASK-07`) auto-deploys to a real HTTPS Staging environment on **Render Docker** + **Neon PostgreSQL**, rather than waiting until `TASK-08`.
* **Linked Commits & Pull Requests (All Merged to `develop`, First-Pass CI `PASS`):**
  1. **`PR #11` (`dbcc4d5` — `ci(cd): add Render Docker Staging CD workflow with Neon migrate and commit-verified health smoke test`):**
     * Added `.github/workflows/cd-staging.yml` triggered on `push` → `develop` (plus `workflow_dispatch`) inside isolated GitHub Environment `staging` (`STAGING_DATABASE_URL`, `RENDER_STAGING_DEPLOY_HOOK_URL`, `STAGING_HEALTHCHECK_URL`).
     * Enforced strict DevOps ordering: **Validate Secrets → Idempotent `pnpm prisma migrate deploy` on Neon Staging → Trigger Render Deploy Hook (Auto-Deploy OFF on Render) → Poll `/api/health` until `HTTP 200`, `status="ok"`, `db="up"`, and deployed `commit === GITHUB_SHA`**.
     * Updated `src/app/api/health/route.ts` (+ `tests/health.test.ts`, 100% lines) to expose optional `commit` from `RENDER_GIT_COMMIT` so post-deploy smoke tests never false-pass against a prior container while Docker builds.
  2. **`PR #12` (`2b2963e` — `fix(agent): update retired Gemini/Groq model IDs and add env overrides`):**
     * Replaced retired `gemini-2.5-flash` → `gemini-3.5-flash-lite` and `llama-3.3-70b-versatile` → active Groq model, and introduced 12-Factor optional env overrides (`GEMINI_MODEL_ID`, `GROQ_MODEL_ID` via `resolveDefaultModelId` in `src/agent/analyzer.ts` and `src/lib/env.ts`).
  3. **`PR #13` (`f556da9` — `fix(agent): enforce prepareStep final-answer guarantee, low-latency thinking/reasoning, and evidence-reusing retries`):**
     * Added `prepareStep` disabling tools (`activeTools: []`) on the final step (`stepNumber >= maxSteps - 1`) and once key files are read by step 2, eliminating `NoObjectGeneratedError` caused by exhausting `stepCountIs(5)` mid-tool-call.
     * Injected DB-known `initialLanguages` into the prompt (removing redundant `get_repo_languages`), configured low-latency `providerOptions` (`google.thinkingConfig.thinkingLevel = "minimal"`, `groq.reasoningEffort = "low"`), defaulted Groq to `openai/gpt-oss-20b` (~1,000 tok/s), reused collected evidence with `activeTools: []` on schema retry, and logged `finishReason` + root `cause` in `extractSchemaIssues`.
* **Live Staging Incident & Postmortem Log (Empirical Evidence: Mocked Unit Tests vs. Real Cloud Integration):**

| Incident / Defect ID | Observed on Live Staging (`gitfolio-ai-staging.onrender.com`) | Root Cause (Verified via Render Logs + Provider Dashboards) | Resolution & Verification |
| :--- | :--- | :--- | :--- |
| **`BUG-04-05`** *(High)* | Both Tier-2A Gemini & Tier-2B Groq failed with `HTTP 404` on first live analysis; system degraded to `RULE_FALLBACK` (`1.4s`, `0` quota used) | Hardcoded model IDs (`gemini-2.5-flash`, `llama-3.3-70b-versatile`) retired/unavailable as of Dec 2026 — invisible to mocked Vitest tests | Fixed in **`PR #12`** (`2b2963e`): updated defaults + added `GEMINI_MODEL_ID` / `GROQ_MODEL_ID` env overrides (`VERIFIED`) |
| **`BUG-04-06`** *(Medium)* | Gemini returned `HTTP 400: User location is not supported for the API use.` despite valid `gemini-3.5-flash-lite` model (`1,785` input tokens logged on AI Studio) | Render Singapore egress IPs geo-blocked by Google AI Studio Free Tier | Recreated Render Staging Web Service in **`Oregon (US West)`**; Google AI Studio confirmed live execution (`21,429` input / `1,148` output tokens) (`VERIFIED`) |
| **`BUG-04-07`** *(High)* | Gemini hit `NoObjectGeneratedError` after 5 tool steps (`6,227` tokens) then timed out (`20s`) on full retry; Groq (`openai/gpt-oss-120b`) succeeded on initial steps (`200 OK`) then hit `HTTP 429` at `9.9K` tokens | Sequential 5-step tool loop + default thinking/reasoning exceeded Groq Free Tier's `8K TPM` ceiling, exceeded `NFR-01` (`<= 3,000` tokens), and ran out of steps before final JSON | Fixed in **`PR #13`** (`f556da9`): `prepareStep` final-answer guarantee + low-latency `providerOptions` + evidence-reusing retry + `openai/gpt-oss-20b` (`VERIFIED`) |
| **Live Cloud Chaos Validation** *(Expected `FR-04` Resilience)* | During US peak load (`17:21`–`17:24 UTC`), Gemini Free Tier exhibited transient `HTTP 503` (*high demand*) / `20s` timeout; `NTH236/alphabot` also hit Groq `HTTP 400` (*tool-call parsing failed*) | Real-world Free Tier upstream instability (external to app code) | **End-to-end 3-tier resilience proven live:** (1) `NTH236/SpingBoot` failed over to **Tier-2 Groq** in **`2,856ms`** (`toolCallsCount: 2`, `schemaValid: true`, **`ungroundedFilteredCount: 7`** anti-hallucination proof, `quotaRemaining: 9/10`, emerald `Groq` badge); (2) `NTH236/alphabot` degraded safely to **Tier-3 `RULE_FALLBACK`** (`schemaValid: true`, `0` crashes, `quotaRemaining: 9/10` preserved) |

* **Automated Suite Status after `PR #13` (`f556da9`):**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm test:coverage`: `PASS` (**`268/268`** tests across 17 files; Overall **`95.18%`** Lines; `analyzer.ts`: **`93.06%`**, `api/health/route.ts`: **`100%`**)
  * `gitleaks git .`: `PASS` (`63` commits scanned, `0` leaks)
  * **Key Capstone Takeaway:** Accelerating Staging CD to milestone `v0.5.0` caught **3 high-impact real-world integration defects (`BUG-04-05`–`07`)** that 265 mocked tests could not detect, while providing live production-like proof of `FR-03` anti-hallucination filtering (`7` ungrounded claims stripped) and `FR-04` 3-tier graceful degradation.

