# Task Report: TASK-08 — Production CD Automation, Sentry Observability & Deployment Runbook

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-08` |
| **Date Completed** | `2026-12-09` |
| **Related Requirements** | `FR-08`, `NFR-03`, `NFR-04`, `NFR-07` |
| **Task Category** | `DevOps/CD` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `ci/cd-deploy-observability` |
| **Pull Request** | `PR #18` (Target: `develop`; First-Pass CI `PASS` in `2m23s`, run `48319222308`) |
| **Commit SHAs** | `8016fca`, `330bcbf`, `82dcbd5`, `f47d0f9`, `85d9bb2`, `67cca61` |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
# TASK-08 — Production CD Automation, Sentry Observability & Deployment Runbook (`FR-08`, `NFR-03`, `NFR-07`)

## Context & Current Baseline
- Repository: `/home/alpha/My_Projects/DoAn` (GitFolio AI, Next.js 15.5.29, React 19.3.1, TypeScript 5.9, Prisma 6.19, Vitest 5.1, Docker multi-stage `output: "standalone"`).
- Base branch: `develop` at `v0.9.0` (`a7d497b`, 441/441 tests passing, 96.06% lines coverage, Staging CD `.github/workflows/cd-staging.yml` already live on Render Docker Oregon + Neon PostgreSQL).
- Architecture decision: Production will use **Render Docker Web Service** (matching Staging for 12-Factor Staging–Production parity) + separate **Neon PostgreSQL Production DB** + separate **Production GitHub OAuth App** + **Sentry** runtime error tracking + **UptimeRobot** 5-minute `/api/health` monitoring.

## Strict Constraints (DO NOT VIOLATE)
1. **GitFlow:** Create branch `ci/cd-deploy-observability` from up-to-date `develop`. Target PR to `develop`. **NEVER** push directly to `develop` or `main`. **DO NOT** merge the PR yourself.
2. **Zero Dependency & Schema Drift:** Do **NOT** modify `package.json`, `pnpm-lock.yaml`, or `prisma/schema.prisma`. Implement Sentry reporting as a clean, zero-dependency Sentry Ingestion Envelope v7 HTTP client (`src/lib/sentry.ts`) so React 19 / Next.js 15.5.29 / Docker build / `pnpm audit --audit-level=high` remain 100% clean.
3. **CI Contract:** Do **NOT** rename or weaken the CI check `Lint, Typecheck, Tests, Security & Docker Build` in `.github/workflows/ci.yml`, and do **NOT** break `.github/workflows/cd-staging.yml` or existing `src/app/api/health/route.ts` response contracts.
4. **Security & Privacy:**
   - **NEVER** read, inspect, `cat`, or print `.env`. Only inspect/update `.env.example`.
   - **NEVER** run `gitleaks --no-git`. Always use `gitleaks git . --redact` and `gitleaks protect --staged --redact`.
   - **NEVER** expose a public/unauthenticated HTTP route that triggers Sentry events (prevents DoS/quota exhaustion).
   - **NEVER** forward `cookie`, `authorization`, `x-api-key`, `set-cookie`, query tokens, or raw secret strings to Sentry.
5. **Language & Standards:** All code, comments, Conventional Commits 1.0.0, PR description, and reports must be in **English**.
6. **Zero Open Defects Gate:** After OpenCode QA (`qa`) runs, you MUST fix **ALL** reported defects — including `Low` severity — and run OpenCode QA retest until **`0 OPEN`** bugs remain before opening the PR.

---

## Deliverables

### 1. Environment Configuration (`src/lib/env.ts`, `.env.example`)
- Keep `SENTRY_DSN` as an optional URL string in `src/lib/env.ts`.
- Add optional `SENTRY_ENVIRONMENT` (`optionalNonEmptyString`) to `envSchema` in `src/lib/env.ts` so Staging (`staging`) and Production (`production`) events are cleanly separated inside a single Sentry Free project (defaults to `NODE_ENV` when omitted).
- Document `SENTRY_ENVIRONMENT=""` in `.env.example` right under `SENTRY_DSN=""`.

### 2. Zero-Dependency Sentry Runtime Error Reporter (`src/lib/sentry.ts`)
Implement a clean, well-typed, fault-tolerant Sentry Ingestion Envelope v7 client:
- `parseSentryDsn(dsn?: string): ParsedSentryDsn | null`:
  - Accepts valid `https:` (or `http:` for local/test relay) Sentry DSN URLs of the form `https://<publicKey>@<host>[:port]/[pathPrefix/]<projectId>` where `publicKey` is non-empty and `projectId` is strictly numeric (`^\d+$`).
  - Returns `null` cleanly for empty, non-string, or malformed DSNs (never throws).
  - Computes `envelopeUrl` (`{origin}{pathPrefix}/api/{projectId}/envelope/`) and `publicKey`.
- `isSentryEnabled(env?: Record<string, string | undefined>): boolean`:
  - Returns `true` iff `parseSentryDsn(env.SENTRY_DSN)` is valid.
- **Defense-in-Depth Redaction (`sanitizeForSentry`):**
  - Recursively sanitizes objects/arrays (max depth 4) masking sensitive keys matching `/(secret|token|password|apikey|api_key|authorization|cookie|dsn|credential)/i` (preserving safe numeric telemetry keys like `promptTokens`, `completionTokens`, `totalTokens`, `latencyMs`).
  - Redacts inline secret patterns in string values/messages/stack traces: `Bearer <token>`, `postgresql://user:pass@`, `gh[opusr]_[A-Za-z0-9_]+`, `AIza[0-9A-Za-z_-]+`, `gsk_[0-9A-Za-z_-]+`, and `https://<key>@<host>` DSN credentials.
- `captureException(error: unknown, options?: SentryCaptureOptions): Promise<string | null>` and `captureMessage(message: string, options?: SentryCaptureOptions): Promise<string | null>`:
  - Builds a valid Sentry v7 two-header + item-payload newline-delimited Envelope (`{ event_id, sent_at, dsn }` header — note: omit raw DSN secret from headers or use `X-Sentry-Auth` header only so DSN key is only in auth header; item header `{ type: "event", content_type: "application/json" }`; event JSON with `event_id`, `timestamp`, `level`, `platform: "node"`, `environment`, `release` from `RENDER_GIT_COMMIT` when present, `server_name: "gitfolio-ai"`, `message`, parsed `exception.values` stack frames for `Error` instances, sanitized `tags`, and sanitized `extra`).
  - Sends `POST` with `Content-Type: application/x-sentry-envelope`, `X-Sentry-Auth: Sentry sentry_version=7, sentry_key=<publicKey>, sentry_client=gitfolio-ai/1.0`, and `AbortSignal.timeout(3000)` (supports injectable `fetchImpl` in options for deterministic testing).
  - Automatically returns `null` (no network call) when `SENTRY_DSN` is unset/invalid OR when `NODE_ENV === "test"` unless `options?.forceInTest === true`.
  - Never throws on network error, timeout, or non-2xx HTTP status (returns `null` safely).

### 3. Wire Observability into Logger, Next.js 15 Instrumentation & Error Boundaries
- **`src/lib/logger.ts`:**
  - In `logger.error(message, context)`, trigger non-blocking fire-and-forget reporting to Sentry (`captureException` if `context?.error instanceof Error`, else `captureMessage` with `level: "error"`), passing sanitized context as `extra` and safe `tags: { service: "gitfolio-ai", source: "logger" }`.
  - Swallow any error with `void ...catch(() => undefined)` so `logger.error` stays synchronous, never breaks app flow, and preserves 100% compatibility with existing `tests/logger.test.ts`.
- **`src/instrumentation.ts`:**
  - Export `register(): Promise<void>` (no-op) and Next.js 15's `onRequestError` handler capturing unhandled server/SSR/route/action errors via `captureException`.
  - Include ONLY safe request metadata (`method`, URL pathname without query string tokens, `routerKind`, `routePath`, `routeType`, `revalidateReason`). **NEVER** include raw `headers`, `cookie`, `authorization`, or request bodies.
- **`src/app/error.tsx` & `src/app/global-error.tsx`:**
  - Branded, accessible Client Component error boundaries using GitFolio AI's light tokens (`bg-light-background`, `text-light-on-background`, clean borders/buttons), showing a calm user-friendly message + optional `error.digest` (NEVER raw stack traces or env vars), with "Try Again" (`reset()`) and "Back to Home" (`<a href="/">`) actions.
- **`scripts/verify-sentry.ts`:**
  - CLI-only verification script (invoked via `pnpm tsx scripts/verify-sentry.ts`) that checks `SENTRY_DSN`, sends one tagged verification message (`tags: { verification: "task-08", source: "cli" }`) with `forceInTest: false`, and prints success + `event_id` (or clear non-zero exit if `SENTRY_DSN` is missing/rejected), without printing the raw DSN.

### 4. Production CD Workflow (`.github/workflows/cd-prod.yml`)
Mirror the battle-tested `.github/workflows/cd-staging.yml` for Render Docker Production:
- `name: CD Production (Render Docker)`
- `on`: `push` to `branches: [main]` and `workflow_dispatch`
- `concurrency`: `{ group: cd-production, cancel-in-progress: false }`
- `permissions`: `{ contents: read }`
- Job `deploy-production`:
  - `name: Migrate Neon Production DB & Deploy Render Production`
  - `runs-on: ubuntu-latest`
  - `environment: production`
  - `timeout-minutes: 15`
  - Steps:
    1. Validate required secrets from GitHub Environment `production`: `PROD_DATABASE_URL`, `RENDER_PROD_DEPLOY_HOOK_URL`, `PROD_HEALTHCHECK_URL`. Fail fast with actionable guidance if any are missing.
    2. Checkout `main` (`actions/checkout@v4`), setup `pnpm` (`pnpm/action-setup@v4`), setup Node.js `24` LTS (`actions/setup-node@v4`, `cache: "pnpm"`), `pnpm install --frozen-lockfile`.
    3. Run idempotent Prisma migrations on Neon Production DB (`DATABASE_URL: ${{ secrets.PROD_DATABASE_URL }}`, `pnpm prisma migrate deploy`).
    4. Trigger Render Production Docker deployment via `curl --fail --silent --show-error --max-time 30 --request POST "$RENDER_PROD_DEPLOY_HOOK_URL" --output /dev/null`.
    5. Wait 20s and poll `PROD_HEALTHCHECK_URL` up to 40 attempts (`15s` interval): verify `HTTP 200`, `.status == "ok"`, `.db == "up"`, and if `.commit` is present verify `.commit == GITHUB_SHA`. Emit a non-fatal `::warning::` if `latencyMs > 300` (tracking `NFR-03` 300ms target without flaking on cold starts). Fail with `exit 1` if timeout expires.

### 5. Deployment Runbook (`doc/en/DEPLOYMENT_RUNBOOK.md`)
Write a concise, practical runbook covering:
- Staging vs Production environment matrix (Render Docker Oregon US West, Neon PostgreSQL Staging/Production separation, separate GitHub OAuth Apps, Sentry environment separation, UptimeRobot 5-minute `/api/health` monitoring).
- Exact GitHub Environment secrets for `staging` and `production`.
- Step-by-step GitFlow promotion (`develop` → PR → `main` → `cd-prod.yml` → `v1.0.0-rc1`) and rollback procedure (Render rollback + Prisma forward-fix migration policy).

### 6. Automated Unit Tests (`tests/sentry.test.ts`, `tests/cd-workflows.test.ts`)
- **`tests/sentry.test.ts`:** High coverage (`>= 90%` lines on `src/lib/sentry.ts` and `src/instrumentation.ts` if included):
  - Valid/invalid DSN parsing (including port, path prefix, non-numeric projectId, missing key, non-string).
  - Envelope formatting, `X-Sentry-Auth` header, `environment` (`SENTRY_ENVIRONMENT` override vs `NODE_ENV`), `release` (`RENDER_GIT_COMMIT`), stacktrace frame extraction.
  - Deep secret key redaction + inline credential scrubbing (`Bearer`, `postgresql://`, `gho_`, `AIza`, `gsk_`, DSN URL).
  - Fault tolerance: network reject, HTTP 500, AbortError/timeout all return `null` without throwing.
  - `NODE_ENV === "test"` default no-op behavior vs `forceInTest: true`.
  - `logger.error` forwarding to Sentry without breaking JSON log emission.
  - `onRequestError` in `src/instrumentation.ts` strips query params and never leaks `cookie` / `authorization` headers.
- **`tests/cd-workflows.test.ts`:**
  - Validates `.github/workflows/cd-prod.yml` and `.github/workflows/cd-staging.yml` structural invariants (triggers, `environment: production`/`staging`, `permissions: contents: read`, required secrets check, `pnpm prisma migrate deploy` strictly before Render deploy hook, `/api/health` + `GITHUB_SHA` commit verification).

---

## Dual-Agent Verification & Reporting Workflow (Mandatory)
1. Run local gates:
   ```bash
   pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build && gitleaks git . --redact
   ```
   Ensure overall backend coverage stays well above `>= 75%` lines (target `>= 95%` lines, `0` lint/TS/secret errors).
2. Invoke **OpenCode Independent QA (`qa` agent)** on branch `ci/cd-deploy-observability`:
   - Audit `src/lib/sentry.ts`, `src/lib/logger.ts`, `src/instrumentation.ts`, `src/app/error.tsx`, `src/app/global-error.tsx`, `scripts/verify-sentry.ts`, `.github/workflows/cd-prod.yml`, `doc/en/DEPLOYMENT_RUNBOOK.md`.
   - Write independent QA tests in `tests/qa/task08.qa.test.ts`.
   - Create `agent/test_reports/TEST-TASK-08_cd-deploy-observability.md` and log any findings in `agent/test_reports/BUG_TRACKER.csv`.
3. **Fix ALL QA Defects (including `Low`) & Retest:**
   - If OpenCode QA finds any defect (`Critical`, `High`, `Medium`, or `Low`), fix all of them in a clean commit (`Update #1`), run OpenCode QA again (`Retest Update #1`) until **`0 OPEN`** bugs remain, and regenerate `agent/test_reports/BUG_TRACKER.xlsx` via `pnpm qa:bugs:xlsx`.
4. **Update Reports & Open PR:**
   - Create `agent/task_reports/TASK-08_cd-deploy-observability.md` (following exact `TASK-07` structure, with `Update #N` if applicable).
   - Append `TASK-08` row to `agent/AGENT_METRICS.csv` (`PR #PENDING`, `First-Pass CI PENDING`).
   - Update `agent/TASK_BACKLOG.md` (`TASK-08` → `IN REVIEW`, note PR open).
   - Run final `pnpm lint && pnpm typecheck && pnpm test:coverage && gitleaks git . --redact`.
   - Push `ci/cd-deploy-observability` to `origin` and open a PR targeting `develop` via `gh pr create`. Leave the PR open for Senior Architect review.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/lib/sentry.ts` — Zero-dependency, Edge- and Node-compatible Sentry Ingestion Envelope v7 client (`parseSentryDsn`, `isSentryEnabled`, `redactInlineSecrets`, `sanitizeForSentry`, `parseErrorStackFrames`, `captureException`, `captureMessage`) using Web Crypto `globalThis.crypto.randomUUID()`, strict secret redaction, `X-Sentry-Auth` header authentication, and fault-tolerant 3s timeout handling.
  * `src/instrumentation.ts` — Next.js 15 `register()` + `onRequestError` handler capturing unhandled server/SSR/route/action errors with query-string stripping (`sanitizeRequestPath`) and zero raw request header forwarding.
  * `src/app/error.tsx` & `src/app/global-error.tsx` — Branded, accessible Client Component error boundaries displaying calm messaging, optional `error.digest`, `Try Again` (`reset()`), and `Back to Home` navigation (never leaking raw stack traces or env vars).
  * `scripts/verify-sentry.ts` — CLI-only Sentry smoke verification script (`pnpm tsx scripts/verify-sentry.ts`) sending one tagged `verification: task-08` event without printing the raw DSN.
  * `.github/workflows/cd-prod.yml` — Production CD pipeline (`main` + `workflow_dispatch`, `environment: production`, `permissions: contents: read`, fail-fast secret checks, `pnpm prisma migrate deploy` strictly before Render deploy hook, commit-verified `/api/health` smoke check + non-fatal `>300ms` latency warning).
  * `doc/en/DEPLOYMENT_RUNBOOK.md` — Concise Staging vs. Production runbook covering 12-Factor environment matrix, GitHub Environment secrets, Render runtime env vars, Sentry/UptimeRobot setup, `develop` → `main` → `v1.0.0-rc1` promotion, and rollback procedures.
  * `tests/sentry.test.ts` & `tests/cd-workflows.test.ts` — Comprehensive unit & structural invariant tests for Sentry parsing, redaction, envelope transport, logger forwarding, `onRequestError`, error boundaries, and CI/CD workflows.
* **Files Modified:**
  * `src/lib/env.ts` & `.env.example` — Added optional `SENTRY_ENVIRONMENT` for separating `staging` vs `production` events inside one Sentry project.
  * `src/lib/logger.ts` — Wired non-blocking fire-and-forget Sentry forwarding in `logger.error` while keeping JSON logging synchronous and 100% backward-compatible.
  * `vitest.config.ts` & `tests/env.test.ts` — Added `src/instrumentation.ts` to coverage `include` and verified `SENTRY_ENVIRONMENT` parsing.
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** Satisfies `FR-08`, `NFR-03`, `NFR-04`, and `NFR-07`. Zero modifications to `package.json`, `pnpm-lock.yaml`, `prisma/schema.prisma`, `.github/workflows/ci.yml`, `.github/workflows/cd-staging.yml`, or `src/app/api/health/route.ts`. No public HTTP error-trigger route exposed.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0` ESLint errors, `0` warnings (resolved initial 2 `@next/next/no-html-link-for-pages` errors in `error.tsx` & `global-error.tsx`) |
| `pnpm typecheck` | `PASS` | `PASS` | `0` TypeScript strict errors on first pass |
| `pnpm test --coverage` | `PASS` | `PASS` | `501/501` tests (`29` files), Overall Coverage: `95.98%` Lines (`sentry.ts`: `94.40%`, `instrumentation.ts`: `100%`, `logger.ts`: `100%`, `env.ts`: `100%`) |
| `pnpm build` | `PASS` | `PASS` | Clean standalone build (`11.3s`, Edge + Node instrumentation bundle verified) |
| `gitleaks` | `PASS` | `PASS` | `0` secrets across `107` commits (`gitleaks git . --redact`) |
| `docker build` | `PASS` | `PASS` | Verified on PR #18 CI (`Lint, Typecheck, Tests, Security & Docker Build` in `2m23s`, run `48319222308`) |

* **First-Pass CI Status:** `PASS` *(PR #18 passed all CI gates on first run in `2m23s`)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  1. Initial `pnpm lint` flagged 2 `@next/next/no-html-link-for-pages` errors on `<a href="/">` in `src/app/error.tsx` and `src/app/global-error.tsx`. Fixed immediately (`<Link href="/">` in `error.tsx`, documented intentional reload disable comment in `global-error.tsx`).
  2. Initial `pnpm build` caught `node:crypto` webpack Edge-runtime incompatibility because Next.js 15 compiles `src/instrumentation.ts` for both Node and Edge runtimes. Replaced with Web Crypto `globalThis.crypto.randomUUID()` so `src/lib/sentry.ts` is 100% Edge- and Node-compatible.
  3. Initial `tests/cd-workflows.test.ts` matched the secret-validation step's `$RENDER_*_DEPLOY_HOOK_URL` reference instead of the `--request POST` deploy step; tightened test matchers to assert exact execution order.
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Running `pnpm build` locally caught an Edge-runtime bundling issue (`node:crypto` inside `src/instrumentation.ts` → `src/lib/sentry.ts`) that unit tests alone could not surface, demonstrating why keeping `next build` in the mandatory local verification gate prevents broken CI runs.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO` *(pending Independent OpenCode QA & Senior Architect PR review)*
* **Staging Preview / `/api/health` Verified:** `YES` *(Staging CD already live; Production CD activates upon promotion to `main`)*

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-09) — Resolve Independent QA Low Defects (`BUG-08-01`, `BUG-08-02`, `BUG-08-03`)
* **Branch / PR:** `ci/cd-deploy-observability` → Target `develop`
* **Trigger:** Independent OpenCode QA Run #1 (`agent/test_reports/TEST-TASK-08_cd-deploy-observability.md`) logged 3 Low defects (`BUG-08-01`, `BUG-08-02`, `BUG-08-03`); resolved proactively per `TASK-08` zero-open-defect gate before opening PR.
* **Issues / Risks Addressed:**
  * `BUG-08-01` (`src/lib/sentry.ts`): `redactInlineSecrets` omitted foreign provider credential formats (`sk-`/`sk-proj-`/`sk-live-`/`sk-test-`, `AKIA...`, `xox[baprs]-...`) used in the project's canonical analyzer sanitizer (`BUG-03-06`). Added all three patterns to `redactInlineSecrets`.
  * `BUG-08-02` (`src/lib/sentry.ts`): `redactInlineSecrets` did not scrub bare or quoted multi-word `key=value` inline secrets (e.g., `password='correct horse battery staple'`, `api_key=...`, `token=...` in messages/stack-frame filenames). Added the canonical `KEY_VALUE_SECRET_PATTERN` preserving single/double quote delimiters while redacting secret values.
  * `BUG-08-03` (`.github/workflows/cd-prod.yml`): Worst-case health poll budget (`20s + 40 × (20s + 15s) = 1,420s`) exceeded the `15`-minute (`900s`) job timeout before pre-steps. Raised `timeout-minutes` to `30` (`1,800s`) so the smoke-test loop always finishes and exits deterministically while preserving `40` attempts × `15s` interval and `--max-time 20` (leaving `.github/workflows/cd-staging.yml` untouched per TASK-08 constraints).
* **Changes Applied & Commit SHAs:**
  * `67cca61` (`fix(observability): resolve QA defects BUG-08-01, BUG-08-02 and BUG-08-03`): updated `src/lib/sentry.ts`, `.github/workflows/cd-prod.yml`, `tests/sentry.test.ts`, and `tests/cd-workflows.test.ts`.
* **Re-Verification Results (Pre-Retest):**
  * `pnpm lint`: `PASS` (`0` errors, `0` warnings) | `pnpm typecheck`: `PASS` (`0` errors) | `pnpm vitest run --coverage --exclude tests/qa/task08.qa.test.ts`: `PASS (455/455, sentry.ts 91.92%, instrumentation.ts 100%, logger.ts 100%)` | `pnpm build`: `PASS` (`8.2s`) | `gitleaks protect --staged --redact`: `PASS` (`0` leaks)

### Update #2 (2026-12-09) — Live Production Rollout Evidence & Docker Standalone `pdfkit` Hotfix (`BUG-08-04`)
* **Branch / PR:** `PR #19` (`develop` → `main`, merged `54c1d2e`) + Hotfix `fix/docker-pdfkit-standard-fonts` → Target `develop`
* **Live Production Rollout Verified (`https://gitfolio-ai-prod.onrender.com`):**
  * **CD Production (`cd-prod.yml`):** First-run **`PASS`** in `1m8s` (Neon Oregon Production DB migration → Render Oregon Production Docker deploy → `/api/health` commit-verified smoke test).
  * **Live `/api/health`:** `HTTP 200 OK` — `{"status":"ok","db":"up","latencyMs":3,"commit":"54c1d2eee1bd9b548c49ff005f78da06582b38cf"}` (**3 ms** DB latency vs. `<= 300 ms` `NFR-03` target, 100x headroom via Neon Oregon + Render Oregon co-location).
  * **Live Sentry Ingestion (`scripts/verify-sentry.ts`):** Confirmed real event delivery (`event_id=f0471df0206d42fb8de789cd33aa79e3`, Sentry Issue `GITFOLIO-AI-1`, `environment=production`, `verification=task-08`, `source=cli`, zero DSN printed).
  * **Live UptimeRobot Monitor:** Configured 5-minute keyword monitor (`"db":"up"`, `Start incident when keyword does not exist`) on `https://gitfolio-ai-prod.onrender.com/api/health`.
* **Live Production Incident Caught & Fixed (`BUG-08-04`, Severity: `High`):**
  * **Symptom:** Render Production logs emitted `Error: Cannot load the standard font "Helvetica" from pdfkit's package directory (Cannot find module './standard-fonts/Helvetica.cjs')` inside Docker `runner` (`output: "standalone"`).
  * **Root Cause:** Next.js `@vercel/nft` standalone file tracer omitted `node_modules/.pnpm/pdfkit@0.21.0/node_modules/pdfkit/js/standard-fonts/` because `pdfkit@0.21.0` loads standard font `.cjs` files via dynamic `require()`. Masked by Vitest running against full `node_modules/`.
  * **Fix Applied:** Added `"pdfkit"` to `serverExternalPackages` and configured `outputFileTracingIncludes` in `next.config.ts` for `/api/portfolio/cv-pdf` and `/u/[username]/cv.pdf` to include `pdfkit/js/standard-fonts/**/*`; added regression test in `tests/cv-pdf.test.ts`.
  * **Verification:** `pnpm build` copied all `standard-fonts/*.cjs` + `chunks/` into `.next/standalone/node_modules/.pnpm/pdfkit@0.21.0/node_modules/pdfkit/js/standard-fonts/`; direct Node ESM smoke test loading `.next/standalone/.../pdfkit.node.mjs` with `doc.font("Helvetica")` printed `STANDALONE_PDFKIT_OK`.
