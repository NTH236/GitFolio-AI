# Master Task Backlog & Verification Matrix (`TASK-00` – `TASK-09`)
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `BACKLOG-GITFOLIO-EN-001` |
| **Version** | `1.2.0` (`v1.0.0` MVP Frozen + `v1.1.0` User-Driven Extensions) |
| **Created Date** | `2026-12-06` (Last Updated: `2026-12-24`) |
| **Sprint Window** | `2026-12-06` – `2026-12-19` |
| **Audience** | Coding Agents & Human Maintainers |
| **Related Documents** | [AGENTS.md](./AGENTS.md), [SRS.md](../doc/en/SRS.md), [DIAGRAM.md](../doc/en/DIAGRAM.md), [GIT_WORK_FLOW.md](../doc/en/GIT_WORK_FLOW.md) |

---

## 1. Sprint Roadmap & Release Milestones

| Task ID | GitFlow Branch | Target Dates | Release Tag | Status |
| :--- | :--- | :---: | :---: | :---: |
| `TASK-00` | `main` + `chore/task00-review-fixes` | `2026-12-06` | `v0.0.1-bootstrap` (Tagged) | **DONE (PR #1 Merged, CI PASS)** |
| `TASK-01` | `feature/fr01-auth-and-landing` | `2026-12-06` – `2026-12-08` | `v0.1.0` (Tagged `a6c34c7`) | **DONE (PR #7 Merged, QA + CI PASS, 55/55)** |
| `TASK-02` | `feature/fr02-github-repo-sync` | `2026-12-08` | — | **DONE (PR #8 Merged, QA + CI PASS, 117/117)** |
| `TASK-03` | `feature/fr03-ai-repo-analyzer` | `2026-12-08` | — | **DONE (PR #9 Merged, CI PASS `1m58s`, QA PASS 9/9 VERIFIED, 199/199)** |
| `TASK-04` | `feature/fr04-resilience-fallback` | `2026-12-08` | **`v0.5.0`** (Tagged `1c1b1c4`) | **DONE (PR #10 Merged, CI PASS `2m10s`, QA PASS 4/4 VERIFIED, 265/265)** |
| `CD-STAGING` | `ci/cd-staging-render` + `fix/llm-*` | `2026-12-08` – `2026-12-09` | — | **DONE (PR #11–#13 Merged, Render Oregon + Neon Staging LIVE, 3 live bugs VERIFIED, 268/268)** |
| `TASK-05` | `feature/fr05-cv-builder-pdf` | `2026-12-09` | — | **DONE (PR #15 Merged, CI PASS `2m13s`, QA PASS 7/7 VERIFIED, 342/342)** |
| `TASK-06` | `feature/fr06-readme-studio` | `2026-12-09` | — | **DONE (PR #16 Merged, CI PASS `2m13s`, QA PASS 2/2 VERIFIED, 0 OPEN, 386/386)** |
| `TASK-07` | `feature/fr07-public-portfolio` | `2026-12-09` | **`v0.9.0`** (Tagged `a7d497b`) | **DONE (PR #17 Merged, CI PASS `2m16s`, QA PASS 3/3 VERIFIED, 0 OPEN, 441/441)** |
| `TASK-08` | `ci/cd-deploy-observability` | `2026-12-09` – `2026-12-12` | **`v1.0.0-rc1`** (Tagged `ae183df` + PR #23 `6573161`) | **DONE (PR #18–#23 Merged, Live Render Prod `2ms` health, Sentry + UptimeRobot + 11/11 Strict Prod E2E PASS)** |
| `TASK-09` | `docs/eval-benchmark-release` | `2026-12-15` – `2026-12-17` | **`v1.0.0`** (Tagged `9682772`) | **DONE (PR #24–#25 Merged, GitHub Release `v1.0.0` LIVE, 539/539, QA PASS)** |

---

## 2. Detailed Task Specifications & Testing Criteria

### `TASK-00` — System Foundation, Prisma Schema, Healthcheck & DevOps CI *(COMPLETED)*
* **Scope:** Next.js 15 + TypeScript strict + Stitch Tailwind tokens, 5-table `prisma/schema.prisma`, `GET /api/health` (`FR-08`), multi-stage `Dockerfile` (`node:24-alpine`), `docker-compose.yml`, `.github/workflows/ci.yml`, GitFlow (`main`/`develop` + Ruleset).
* **Deliverables:** Repository scaffold, `v0.0.1-bootstrap`, PR #1 merged into `develop`, `agent/task_reports/TASK-00_bootstrap-foundation.md`.
* **Priority Tools:** `pnpm`, `Next.js 15`, `Prisma 6`, `Vitest`, `Docker`, `Gitleaks`, `GitHub Actions`.
* **Testing & Pass Criteria:** `0` ESLint/TS errors; `9/9` Vitest tests (`100% Lines >= 75%`); `0` Gitleaks findings; `0` high audit vulns; Docker build & PR #1 CI **PASSED** (`1m35s`).

---

### `TASK-01` — GitHub OAuth Authentication (`FR-01`), Initial DB Migration, Landing Page & Dashboard Shell *(COMPLETED — PR #7, `v0.1.0`)*
* **Scope:**
  * Run local PostgreSQL 16 via `docker compose up -d db` and generate initial Prisma SQL migration (`prisma/migrations/`).
  * Implement Auth.js v5 (`src/lib/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`) with GitHub OAuth (`read:user`, `user:email`), persisting `User` and auto-creating a default `Portfolio(DRAFT, slug=username)`.
  * Add route/API protection (`src/middleware.ts` + session helper returning `401` on protected APIs).
  * Build Landing Page (`src/app/page.tsx`) matching Stitch `01_landing_page/code.html` + shared authenticated sidebar shell (`src/app/dashboard/layout.tsx`) + core `shadcn/ui` primitives (`Button`, `Card`, `Badge`).
* **Deliverables:** `prisma/migrations/*`, `src/lib/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`, `src/middleware.ts`, `src/app/page.tsx`, `src/app/dashboard/layout.tsx`, `src/components/ui/*`, `tests/auth.test.ts`.
* **Priority Tools:** `next-auth@5.0.0-beta.32`, `Prisma ORM`, `Tailwind CSS`, `lucide-react`, `Docker Compose`, `Vitest`.
* **Testing Method:** Vitest unit/integration tests mocking OAuth callback (user upsert + default `DRAFT` portfolio creation + `401` unauthenticated guard) + local live GitHub OAuth login/logout check verified in PostgreSQL.
* **Pass Criteria:** `0` Lint/TS errors; **≥ 75% Lines** (target ≥ 80% on `src/lib/auth.ts`); OAuth login completes in **≤ 5s**; Landing Page responsive at 1440px & 375px; CI Quality Gate GREEN.

---

### `TASK-02` — GitHub Repository Sync, Filtering, Ranking (`FR-02`) & Repo Dashboard UI *(COMPLETED — PR #8)*
* **Scope:**
  * Implement `src/services/github.service.ts` via Octokit: paginated fetch (up to 100 public repos), `lastCommitSha` + `languagesJson`, default fork filter, empty repo flagging (`size === 0`), heuristic `relevanceScore` ranking, and PostgreSQL upsert.
  * Implement `GET /api/repos` (cached DB read with `?includeForks=true`) and `POST /api/repos` (trigger sync).
  * Build `/dashboard` (`src/app/dashboard/page.tsx`) matching Stitch `02_repo_dashboard/code.html` (search, fork toggle, sort, repo cards with status badges, sticky bottom bar capped at 6 selected repos).
* **Deliverables:** `src/services/github.service.ts`, `src/app/api/repos/route.ts`, `src/app/dashboard/page.tsx`, `src/components/dashboard/*`, `tests/github.service.test.ts`.
* **Priority Tools:** `@octokit/rest`, `Prisma ORM`, `Zod`, `Tailwind CSS`, `Vitest`.
* **Testing Method:** Vitest tests with mocked Octokit covering relevance scoring, fork filtering, empty repo handling, pagination, and HTTP 403 rate-limit errors + live sync test against `NTH236`.
* **Pass Criteria:** **≥ 80% Lines** on `github.service.ts` & `/api/repos`; sync of ≤ 50 repos completes in **≤ 4s**; selection strictly capped at 6 repos; CI GREEN.

---

### `TASK-03` — Core Repo Analyzer AI Agent (`FR-03`) & Structured Telemetry (`FR-08`) *(COMPLETED — PR #9 Merged)*
* **Scope:**
  * Define `src/agent/schemas.ts` (`AnalysisResultSchema`, `ReadmeStructuredData`) matching `DIAGRAM.md` Diagram 3.
  * Implement `src/agent/tools.ts`: 4 bounded Octokit tools (`get_repo_tree` max depth 3 / ≤ 150 entries excluding `node_modules`/`.git`/lockfiles; `read_key_files` max 5 files / ≤ 6,000 chars each; `get_repo_languages`; `get_recent_commits` limit 10).
  * Implement `src/agent/analyzer.ts` using installed `ai@7.1.1` + `@ai-sdk/google` (Gemini primary), bounded reasoning steps (≤ 5), grounding prompt constraints, Zod validation (1 retry on schema failure), and structured token/latency logging.
* **Deliverables:** `src/agent/schemas.ts`, `src/agent/tools.ts`, `src/agent/analyzer.ts`, `tests/agent/tools.test.ts`, `tests/agent/analyzer.test.ts`.
* **Priority Tools:** `ai@^7.1.1`, `@ai-sdk/google`, `zod@^4.6.7`, `@octokit/rest`, `src/lib/logger.ts`, `Vitest`.
* **Testing Method:** Vitest tests verifying 6,000-char truncation, lockfile/tree filtering, Zod schema enforcement, and retry behavior + local smoke test on 2–3 real repos using Gemini API.
* **Pass Criteria:** **≥ 85% Lines** on `src/agent/*`; **100%** stored outputs valid under Zod; average **≤ 3,000 tokens/repo**; latency **≤ 15s (p95)**; CI GREEN.

---

### `TASK-04` — 3-Tier Resilience, Rate Limiting (`FR-04`) & Live Analyze Flow *(COMPLETED — PR #10 Merged, Tagged `v0.5.0`)*
* **Scope:**
  * Implement `src/agent/fallback.ts` per `DIAGRAM.md` Diagrams 4–5: Tier-1 Commit-SHA DB cache (0 tokens), Tier-2 Groq fallback (`@ai-sdk/groq`) on Gemini `429`/`503`/timeout (>20s), Tier-3 deterministic rule-based parser (`RULE_FALLBACK`) using GitHub metadata + manifests + 500-char README snippet.
  * Implement `src/services/rate-limit.service.ts` enforcing **≤ 10 fresh AI analyses / user / 24h**.
  * Implement `POST /api/agent/analyze` and connect the Dashboard "Analyze Selected with AI" action bar with progress and provider badges (`Cached · Gemini`, `Groq`, `Rule Fallback`).
* **Deliverables:** `src/agent/fallback.ts`, `src/services/rate-limit.service.ts`, `src/app/api/agent/analyze/route.ts`, updated dashboard UI, `tests/agent/fallback.test.ts`, `tests/rate-limit.test.ts`.
* **Priority Tools:** `@ai-sdk/groq`, `Prisma ORM`, `Zod`, `Vitest`.
* **Testing Method:** Chaos/fault-injection Vitest tests simulating: (1) SHA cache hit (0 LLM calls), (2) Gemini 429 → Groq succeeds, (3) Gemini + Groq down → `RULE_FALLBACK` returns valid schema, (4) >10/24h quota → HTTP 429.
* **Pass Criteria:** **≥ 85% Lines** on `fallback.ts` & `rate-limit.service.ts`; **100%** graceful degradation in **≤ 3s** under simulated LLM outage; cache hit **≤ 200ms**; CI GREEN.

---

### `TASK-05` — Technical CV Builder & ATS PDF Export (`FR-05`) *(COMPLETED — PR #15)*
* **Scope:**
  * Implement `src/services/portfolio.service.ts` (auto-aggregate `cvDataJson` from analyzed repos, deduplicate tech stacks, persist edits & project order) and `GET/PUT /api/portfolio`.
  * Build `/dashboard/cv` matching Stitch `03_cv_builder/code.html` (left collapsible editor + right live A4 preview).
  * Build 1-page ATS PDF template using `@react-pdf/renderer` (`src/components/cv/AtsResumePdf.tsx`) with one-click export.
* **Deliverables:** `src/services/portfolio.service.ts`, `src/app/api/portfolio/route.ts`, `src/app/dashboard/cv/page.tsx`, `src/components/cv/*`, `tests/portfolio.service.test.ts`.
* **Priority Tools:** `@react-pdf/renderer`, `Zod`, `Tailwind CSS`, `Vitest`, `pdftotext`.
* **Testing Method:** Vitest tests for CV aggregation, deduplication, and Zod validation + CLI verification via `pdftotext` on 3–5 exported sample PDFs.
* **Pass Criteria:** **≥ 75% Lines**; **100%** exported PDFs text-selectable via `pdftotext`, size **≤ 500 KB**, generation time **≤ 3s**; CI GREEN.

---

### `TASK-06` — Automated `README.md` Studio & GFM Live Preview (`FR-06`) *(COMPLETED — PR #16 Ready to Merge)*
* **Scope:**
  * Implement `src/services/readme.service.ts` rendering polished GFM Markdown (title, shields.io badges, summary, features, tech stack table, folder structure, setup & usage, license) from `AnalysisResultSchema`.
  * Implement `GET/PUT /api/readme/[repoId]` backed by `readme_drafts`.
  * Build `/dashboard/readme/[repoId]` matching Stitch `04_readme_studio/code.html` (repo switcher, 5-section completeness pills, raw Markdown editor, live GFM preview, Regenerate, Copy, Download `README.md`, Save Draft).
* **Deliverables:** `src/services/readme.service.ts`, `src/app/api/readme/[repoId]/route.ts`, `src/app/dashboard/readme/[repoId]/page.tsx`, `src/components/readme/*`, `tests/readme.service.test.ts`.
* **Priority Tools:** `react-markdown`, `remark-gfm`, `Prisma ORM`, `Zod`, `Vitest`.
* **Testing Method:** Vitest tests verifying ≥ 5 required Markdown sections, valid tables/fences, special-character escaping in badge URLs, and draft persistence + manual paste verification on GitHub Markdown preview.
* **Pass Criteria:** **≥ 80% Lines** on `readme.service.ts` & API; **≥ 80%** sample repos generate valid GFM with ≥ 5 standard sections; CI GREEN.

---

### `TASK-07` — Portfolio Editor & Public SSR Portfolio `/u/[username]` (`FR-07`) *(COMPLETED — PR #17 Ready to Merge, Milestone `v0.9.0`)*
* **Scope:**
  * Build `/dashboard/portfolio` matching Stitch `05_portfolio_editor/code.html` (theme switcher `Minimal Light` / `Developer Dark`, `DRAFT` ↔ `PUBLISHED` toggle, copy public URL, desktop/mobile viewport preview).
  * Build `MinimalLightTheme.tsx` (`06a_public_portfolio_light/code.html`) and `DeveloperDarkTheme.tsx` (`06b_public_portfolio_dark/code.html`).
  * Build SSR page `src/app/u/[username]/page.tsx` (`404` when `DRAFT`, `200` + OpenGraph metadata + public CV PDF download when `PUBLISHED`).
* **Deliverables:** `src/app/dashboard/portfolio/page.tsx`, `src/app/u/[username]/page.tsx`, `src/components/portfolio/*`, `tests/portfolio-visibility.test.ts`.
* **Priority Tools:** `Next.js App Router (SSR & Metadata)`, `Tailwind CSS`, `@react-pdf/renderer`, `Vitest`.
* **Testing Method:** Vitest tests enforcing `DRAFT`/`PUBLISHED` state transitions (`DIAGRAM.md` Diagram 5) and `404` guard + incognito Desktop (1440px) & Mobile (375px) responsive and Lighthouse LCP check.
* **Pass Criteria:** **≥ 75% Lines**; `DRAFT` returns `404`, `PUBLISHED` returns `200`; zero horizontal overflow at `375px`; **LCP ≤ 2.5s**; CI GREEN.

---

### `TASK-08` — CD Automation, Production Deployment & Observability (`FR-08`, `NFR-03`, `NFR-07`) *(COMPLETED — Merged & Tagged `v1.0.0-rc1`)*
* **Scope:**
  * Provision Neon Staging & Production PostgreSQL databases and configure Production GitHub OAuth callback URL.
  * Add `.github/workflows/cd-staging.yml` (`push` → `develop`) and `.github/workflows/cd-prod.yml` (`push` → `main`: `prisma migrate deploy` + Vercel/Render deploy + `/api/health` smoke check).
  * Wire Sentry runtime error tracking and UptimeRobot 5-minute `/api/health` monitoring.
  * Promote `develop` → `main` via PR and verify live HTTPS production flow.
* **Deliverables:** `.github/workflows/cd-staging.yml`, `.github/workflows/cd-prod.yml`, Sentry integration, live HTTPS Production URL.
* **Priority Tools:** `GitHub Actions`, `Neon`, `Vercel` (or `Render`), `Sentry`, `UptimeRobot`, `Docker`.
* **Testing Method:** Automated CD `curl -f https://<prod>/api/health` check + live E2E production walkthrough (OAuth → Sync → Analyze → PDF → README → Publish `/u/NTH236`).
* **Pass Criteria:** CD pipeline GREEN; `/api/health` responds in **≤ 300ms** (`200 OK`); Sentry captures test exception; UptimeRobot tracks **≥ 99% uptime**.

---

### `TASK-09` — 15-Repo AI Accuracy Benchmark, A/B Coding Agent Experiment & User Trial *(COMPLETED — Ready for Final Release `v1.0.0`)*
* **Scope:**
  * Implement `tests/eval/benchmark-15-repos.ts` running Repo Analyzer Agent against **15 diverse real GitHub repositories** (TS/JS, Python, Java, Go; with & without READMEs) measuring tech stack precision, hallucination rate, Zod validity, tokens, latency, and rubric quality.
  * Execute controlled **A/B experiment** (2 Baseline unconstrained tasks vs. Spec-Driven DevOps tasks) and aggregate all `agent/AGENT_METRICS.csv` & `agent/task_reports/TASK-*.md` data.
  * Run live user trial with **10–15 IT students** measuring completion time and satisfaction (1–5 scale).
  * Write final quantitative evaluation reports (`doc/en/EVALUATION_REPORT.md` & `doc/vi/EVALUATION_REPORT.md`) and tag **`v1.0.0`** on `main`.
* **Deliverables:** `tests/eval/benchmark-15-repos.ts`, evaluation dataset results, `EVALUATION_REPORT.md` (EN/VI), release tag `v1.0.0`.
* **Priority Tools:** `Vitest / tsx`, `Gemini & Groq APIs`, `agent/AGENT_METRICS.csv`, user survey form.
* **Testing & Pass Criteria (`SRS.md` Section 6):**
  * Tech stack extraction precision **≥ 85%**, hallucination rate **≤ 5%**, Zod validity **≥ 98%** (`NFR-02`).
  * CV/README overall accuracy **70%–85% (rubric ≥ 3.8/5.0)**; `README.md` completeness **≥ 80%**.
  * End-to-end student completion time **≤ 5 min**, satisfaction **≥ 4.0/5.0** (`NFR-05`).
  * Core backend line coverage **≥ 75%** (`NFR-06`).

---

## 3. Post-MVP User-Driven Extensions (`v1.1.0` — Separated from Frozen `v1.0.0` MVP)

> Driven directly by live Production user trials (`n=9+` real users, including senior engineer feedback) and 15-repo benchmark qualitative findings ahead of mid-January defense. All reports live under `agent/task_reports/v1.1-extensions/` and `agent/test_reports/v1.1-extensions/` without modifying frozen `v1.0.0` files.

| Extension ID | GitFlow Branch | Source / Motivation | Target Release | Status |
| :--- | :--- | :--- | :---: | :---: |
| `EXT-UX` | `feature/ext-ux-onboarding-fixes` | Real user trial UX friction (User #5, #9, 10-yr senior dev) & 15-repo benchmark findings | `v1.1.0` | **DONE (PR #26–#27 Merged, QA PASS 33/33, 590/590)** |
| `EXT-03` | `feature/ext03-github-profile-readme` | `FUTURE_EXTENSIONS.md` `EXT-03` — GitHub Profile `README.md` (`username/username`) Generator | `v1.1.0` | **DONE (PR #28 Merged, CI PASS `2m20s`, QA PASS 24/24, 630/630)** |
| `EXT-04` | `feature/ext04-bilingual-vi-en` | `FUTURE_EXTENSIONS.md` `EXT-04` — Bilingual UI (`EN \| VI`, User #9 feedback) & `v1.1.0` Addendum | **`v1.1.0`** | **DONE (PR #29–#30 Merged, CI PASS, 663/663, EN/VI Addendum Ready)** |

### `EXT-UX` — User-Driven UX Polish, Onboarding Stepper & Live Feedback Bugfixes
* **Scope:**
  * **Dashboard Onboarding & Batch Error Fix:** Add 4-step `WorkflowStepper` on `/dashboard`; fix `RepoCard` stuck `"Queued for AI"` state on partial batch failures with per-card `Analysis failed` badge + `Retry` button (User #5).
  * **Sidebar & Unified Brand Logo:** Make desktop sidebar sticky viewport-height (`lg:sticky lg:top-0 lg:h-screen`) so user card + quota stay anchored bottom-left; unify `BrandLogo.tsx` & `src/app/icon.svg` with meaningful Git + Folio icon.
  * **Portfolio Editor & Public Page UX:** Add explicit `Draft` / `Published` callout banner + prominent `Publish Live` / `Open Live ↗` buttons; remove redundant `~/u/<slug>` from public theme header; replace cryptic `</>` icon with clear GitHub SVG + `"GitHub"` label + full URL hover tooltip for non-tech HR viewers.
  * **CV Skills & Unsaved-Changes Affordance:** Keep backward-compatible 3-key schema (`{ languages, frameworks, devopsAndDb }`) while relabeling clearly to **`Programming Languages`**, **`Frameworks & Libraries`**, **`Databases, Infrastructure & Tools`**; add per-row quick-add input with auto-hiding examples (10-yr senior engineer feedback); highlight `Save` button dynamically on unsaved edits + unsaved reminder banner / `beforeunload` guard on CV Builder & README Studio.
  * **Agent & Fallback Quality Polish:** Add `.NET` (`*.csproj` / `C#`) detection & eliminate duplicate `git clone` between `Installation` and `Usage` in `src/agent/fallback.ts`; strip raw Markdown badge links & emoji shortcodes in `cleanReadmeSnippet`; tighten `REPO_ANALYZER_SYSTEM_PROMPT` against parenthetical acronym expansion and fabricated `%` metrics.
* **Report Paths:** `agent/task_reports/v1.1-extensions/EXT-UX_onboarding-and-user-fixes.md`, `agent/test_reports/v1.1-extensions/TEST-EXT-UX_onboarding-and-user-fixes.md`, `tests/qa/v1.1/ext-ux.qa.test.ts`, `BUG_TRACKER.csv` (`task_id=Ext-UX`).

### `EXT-03` — GitHub Profile `README.md` (`username/username`) Generator
* **Scope:** Add a dedicated `"Profile README (username/username)"` tab in `/dashboard/readme` reusing existing synced/analyzed repos, verified tech badges, language distribution, featured projects, and XSS-safe `ReadmePreview` + Copy/Download + 1-minute GitHub setup instructions. Zero Prisma schema changes.

### `EXT-04` — Bilingual UI (`EN | VI`) & Post-Release Addendum (`v1.1.0`)
* **Scope:** Add lightweight client-side `EN | VI` dictionary toggle (`src/lib/i18n.ts`, `localStorage`, zero URL breaking changes) across Landing, Dashboard, CV Builder, README Studio, and Portfolio Editor; aggregate final `n >= 9+` user trial survey + 3-week UptimeRobot uptime proof into `doc/en/V1.1_POST_RELEASE_ADDENDUM.md` & `doc/vi/V1.1_POST_RELEASE_ADDENDUM.md`; release **`v1.1.0`** on `main`.
