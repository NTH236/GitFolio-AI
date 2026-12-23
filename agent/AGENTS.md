# AGENTS.md — Coding Agent Operating Framework
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `AGENT-RULES-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Applies To** | All AI Coding Agents operating on `/home/alpha/My_Projects/DoAn` |

---

## 1. Mandatory Source-of-Truth Reading Order
Before planning or writing code for ANY task, you MUST read and obey these authoritative documents in strict priority order:
1. `doc/en/SRS.md` — Scoped functional (`FR-01`–`FR-08`) and non-functional (`NFR-01`–`NFR-07`) requirements.
2. `doc/en/DIAGRAM.md` — Exact Component boundaries, Prisma Class schema, Sequence flows, State transitions, and Deployment topology.
3. `doc/en/TECH_STACK.md` — Approved libraries and runtime versions. **NEVER** install unapproved packages without explicit human confirmation.
4. `doc/en/GIT_WORK_FLOW.md` — Branching rules, English Conventional Commits, and CI quality gates.
5. `doc/en/PROJECT_WORK_FLOW.md` — 6-step execution loop and evaluation protocol.
6. `agent/ui_references/INDEX.md` — Authoritative mapping & Tailwind/Lucide conversion rules for all 7 exported Google Stitch UI screens (`agent/ui_references/stitch_ui_stitch_design_system/*/code.html`).
7. `doc/en/FUTURE_EXTENSIONS.md` — **EXPLICIT DO-NOT-BUILD LIST** for MVP `v1.0.0`.

---

## 2. Canonical Directory Structure (Do Not Invent Random Paths)
Keep the codebase strictly organized as a clean Next.js Modular Monolith:

```text
/
├── .opencode/
│   └── agents/qa.md                # OpenCode custom primary QA agent (strictly scoped permissions)
├── opencode.json                   # OpenCode project instructions & hard .env/git deny rules
├── agent/                          # Coding Agent & Independent QA framework, reports, metrics & Stitch UI references
│   ├── AGENTS.md                   # This operating rulebook (Coding Agent)
│   ├── QA_AGENT.md                 # Independent QA Agent operating manual (OpenCode CLI)
│   ├── TASK_BACKLOG.md             # Master 10-task sprint plan & pass criteria (TASK-00..TASK-09)
│   ├── TASK_REPORT_TEMPLATE.md     # Required per-task Coding Agent report template
│   ├── TEST_REPORT_TEMPLATE.md     # Required per-task Independent QA Test Report template
│   ├── AGENT_METRICS.csv           # Cumulative quantitative evaluation log
│   ├── UI_STITCH_PROMPTS.md        # Standardized Google Stitch prompts per page
│   ├── task_reports/               # Auto-generated Coding Agent reports (TASK-XX_<slug>.md)
│   ├── test_reports/               # Independent QA system & bug-fix retest reports (TEST-TASK-XX_<slug>.md)
│   └── ui_references/              # Exported Stitch UI mockups / HTML references
├── doc/                            # Immutable project specification baseline (en/ & vi/)
├── prisma/
│   ├── schema.prisma               # Exact 5-table schema matching DIAGRAM.md
│   └── migrations/                 # Prisma SQL migrations
├── src/
│   ├── app/
│   │   ├── page.tsx                # Landing Page (/)
│   │   ├── dashboard/
│   │   │   ├── page.tsx            # Repo Selection Dashboard (FR-02)
│   │   │   ├── cv/page.tsx         # Technical CV Builder & PDF Preview (FR-05)
│   │   │   ├── readme/[repoId]/page.tsx  # README.md Generator & GFM Preview (FR-06)
│   │   │   └── portfolio/page.tsx  # Portfolio Theme & Publish Editor (FR-07)
│   │   ├── u/[username]/page.tsx   # Public SSR Portfolio Page (FR-07)
│   │   └── api/
│   │       ├── auth/[...nextauth]/route.ts
│   │       ├── repos/route.ts      # GET synced repos, POST sync from GitHub
│   │       ├── agent/analyze/route.ts   # POST analyze repo (FR-03, FR-04)
│   │       ├── portfolio/route.ts  # GET/PUT user portfolio & CV JSON
│   │       ├── readme/[repoId]/route.ts # GET/PUT README markdown draft
│   │       └── health/route.ts     # GET /api/health (FR-08)
│   ├── agent/                      # AI Agent logic ONLY (isolated from UI & routes)
│   │   ├── schemas.ts              # Zod AnalysisResultSchema & ReadmeStructuredData
│   │   ├── tools.ts                # 4 bounded Octokit tools (max depth 3, <=6000 chars)
│   │   ├── analyzer.ts             # Vercel AI SDK orchestrator (Gemini -> Groq)
│   │   └── fallback.ts             # Tier-1 SHA cache + Tier-3 deterministic rule parser
│   ├── services/                   # Pure business logic services
│   │   ├── github.service.ts       # Octokit sync, fork filter & relevance ranking
│   │   ├── portfolio.service.ts    # Portfolio & CV aggregation/persistence
│   │   ├── readme.service.ts       # Structured JSON -> polished GFM Markdown renderer
│   │   └── rate-limit.service.ts   # Daily per-user analysis quota (<=10/24h)
│   ├── components/
│   │   ├── ui/                     # shadcn/ui primitives
│   │   ├── dashboard/              # Repo picker components
│   │   ├── cv/                     # CV editor & @react-pdf/renderer ATS template
│   │   ├── readme/                 # Split Markdown editor + GFM preview
│   │   └── portfolio/              # MinimalLight & DeveloperDark theme components
│   └── lib/
│       ├── prisma.ts               # Singleton Prisma client
│       ├── auth.ts                 # Auth.js v5 config (GitHub OAuth)
│       ├── env.ts                  # Zod-validated environment variables
│       └── logger.ts               # Structured JSON logger
├── tests/                          # Vitest unit, integration, QA (tests/qa/) & 15-repo eval benchmark
├── .github/workflows/              # ci.yml, cd-staging.yml, cd-prod.yml
├── Dockerfile                      # Multi-stage Node 22/24 LTS Alpine build
└── docker-compose.yml              # Local Next.js + PostgreSQL 16-alpine
```

---

## 3. Canonical API Endpoint Contracts (Baseline)

| Method & Path | Auth | Request Payload / Params | Success Response |
| :--- | :---: | :--- | :--- |
| `GET /api/health` | Public | None | `200 { status: "ok", db: "up", latencyMs: number }` |
| `GET /api/repos` | Auth | `?includeForks=false` | `200 { repositories: Repository[] }` |
| `POST /api/repos` | Auth | `{}` (triggers GitHub sync) | `200 { syncedCount: number, repositories: Repository[] }` |
| `POST /api/agent/analyze` | Auth | `{ repositoryId: string, forceRefresh?: boolean }` | `200 { analysis: AnalysisResultSchema, providerUsed, cached: boolean, latencyMs: number }` |
| `GET /api/portfolio` | Auth | None | `200 { portfolio: Portfolio }` |
| `PUT /api/portfolio` | Auth | `{ theme?, status?, cvDataJson? }` (Zod validated) | `200 { portfolio: Portfolio }` |
| `GET /api/readme/[repoId]` | Auth | Path `repoId` | `200 { draft: ReadmeDraft }` |
| `PUT /api/readme/[repoId]` | Auth | `{ markdownContent: string }` | `200 { draft: ReadmeDraft }` |

---

## 4. Hard Engineering & Anti-Hallucination Rules
1. **Strict TypeScript:** Zero `any` unless strictly justified; `pnpm typecheck` MUST exit `0`.
2. **Strict Layer Separation:** API route handlers MUST remain thin (Auth → Zod validate → call `src/services/` or `src/agent/` → return JSON). Never place Prisma queries or LLM calls inside Client Components.
3. **No Local LLMs:** Never introduce Ollama or local model weights; use Vercel AI SDK (`@ai-sdk/google` primary, `@ai-sdk/groq` fallback).
4. **No Headless Browsers for PDF:** Use `@react-pdf/renderer` (never install Puppeteer/Chromium for CV export).
5. **Security & `.env` Privacy:** Never hardcode secrets, never commit `.env*`, **NEVER read, inspect, or print the contents of `.env`** (only reference `.env.example`), always validate inputs with Zod, never expose raw stack traces to clients. For local secret checks, ALWAYS run `gitleaks protect --staged --redact` and `gitleaks git . --redact` (never `--no-git` against local `.env`).
6. **Git Discipline:** Strictly obey `doc/en/GIT_WORK_FLOW.md`:
   * Never push to `main` or `develop`.
   * Always work on `feature/*`, `fix/*`, `chore/*`, `docs/*`, or `refactor/*`.
   * Write **English Conventional Commits** only.
   * Run `pnpm lint && pnpm typecheck && pnpm test` before every commit.

---

## 5. Mandatory Task Report, Verbatim Prompt Logging & Living Update Rule
At the end of **EVERY** assigned task (before opening the Pull Request):
1. Create `agent/task_reports/TASK-XX_<short-slug>.md` following `agent/TASK_REPORT_TEMPLATE.md`.
2. **Verbatim Prompt Rule:** Copy the user's exact prompt(s) word-for-word into Section 1 (`Prompt Log`), including BOTH the initial standardized prompt AND every subsequent fix/clarification prompt in that task session. **NEVER rewrite, polish, omit, or fabricate user prompts.**
3. Record actual command outputs for `pnpm lint`, `pnpm typecheck`, `pnpm test:coverage`, `gitleaks`, and `docker build` (do not guess or invent numbers).
4. Append exactly 1 corresponding row to `agent/AGENT_METRICS.csv`.
5. **Living Update Rule (Post-Review / Post-Commit & QA Bug Fixes):** Whenever a code review finding, Independent QA defect (`BUG-XX-YY` in `agent/test_reports/TEST-TASK-XX_<slug>.md`), CI failure, runtime bug, or follow-up adjustment occurs for an existing task `TASK-XX`, **NEVER create a second report file** (e.g., `TASK-XX_v2.md`). Instead:
   * Append a dated `### Update #N (YYYY-MM-DD)` entry inside **Section 6 (`Post-Review Updates & Incident Log`)** of the **SAME** `agent/task_reports/TASK-XX_<slug>.md` file (referencing any `BUG-XX-YY` IDs fixed).
   * The Independent QA Agent similarly appends `### Retest Update #N (YYYY-MM-DD)` inside **Section 4** of the **SAME** `agent/test_reports/TEST-TASK-XX_<slug>.md` file rather than creating a second test file.
   * Include the verbatim follow-up prompt (if any), root cause / issue description, exact files & commit SHAs changed, and re-verified quality gate results.
   * Update the existing `TASK-XX` row in `agent/AGENT_METRICS.csv` (`prompt_iterations`, `human_intervention`, `notes`) so cumulative metrics stay truthful.
6. **Automated Dual-Agent Pre-PR QA Trigger (OpenCode CLI — Zero-Hint Rule):**
   * After writing `agent/task_reports/TASK-XX_<slug>.md` and verifying local gates pass, invoke the Independent QA Agent (`opencode` CLI running an independent model) BEFORE opening the Pull Request:
     ```bash
     opencode run --agent qa --auto "Run Independent QA for TASK-XX on current branch."
     ```
   * **Zero-Hint Rule:** Pass ONLY the task ID trigger above. **NEVER** supply a test plan, hints, or suggested assertions to the QA Agent.
   * **Circuit Breaker (Max 2 Fix Loops):** If QA sets verdict `FAIL (Blocked)` with `BUG-XX-*` in `agent/test_reports/TEST-TASK-XX_<slug>.md`, fix the defects, append `Update #N` to `TASK-XX_<slug>.md`, and re-trigger:
     ```bash
     opencode run --agent qa --auto "Retest TASK-XX fixes and append Retest Update #N to TEST-TASK-XX."
     ```
     If QA still returns `FAIL` after **2 fix loops**, STOP immediately and escalate to the human maintainer.
   * Once QA returns `PASS`, update the task status row in `agent/TASK_BACKLOG.md` (and note any milestone SemVer tag due upon merge per `doc/en/GIT_WORK_FLOW.md` §6.1: `v0.1.0`, `v0.5.0`, `v0.9.0`, `v1.0.0`), commit `tests/qa/taskXX.qa.test.ts`, `agent/test_reports/TEST-TASK-XX_<slug>.md`, `agent/test_reports/BUG_TRACKER.csv`, `agent/test_reports/BUG_TRACKER.xlsx`, and `agent/TASK_BACKLOG.md` cleanly on the same `feature/*` branch, push, and open the Pull Request into `develop`.
7. Commit the task report and CSV update cleanly (e.g., `docs(eval): append Update #N to TASK-XX report and refresh agent metrics`).

---

## 6. Known Pitfalls & Future Risk Watchlist (Mandatory Pre-Task Checklist)
Coding Agents MUST account for these verified environment, DevOps, and dependency constraints on every upcoming task (`TASK-01+`):

1. **Active GitHub Branch Protection (`Protect main & develop`):**
   * Both `main` and `develop` block direct pushes and force-pushes, and require a Pull Request passing the exact required CI status check **`Lint, Typecheck, Tests, Security & Docker Build`** (the `quality-gate` job `name:` in `.github/workflows/ci.yml`). **NEVER rename that job `name:`** without updating the GitHub Ruleset simultaneously.
2. **Vercel AI SDK `ai@7.1.1` + `zod@4.6.7` API Compatibility (`TASK-03`):**
   * Do NOT assume legacy AI SDK v3/v4 APIs (e.g., `maxSteps` or old tool `parameters`). Always inspect installed TypeScript definitions in `node_modules/ai` and `node_modules/@ai-sdk/*` before implementing `src/agent/tools.ts` and `src/agent/analyzer.ts`.
3. **Auth.js `next-auth@5.0.0-beta.32` with Next.js 15 (`TASK-01`):**
   * Inspect installed `next-auth` TypeScript definitions and respect Next.js 15 async `cookies()`/`headers()` conventions when implementing `src/lib/auth.ts` and route protection.
4. **Vitest Line Coverage Gate (`>= 75%` Enforced):**
   * `vitest.config.ts` enforces `thresholds: { lines: 75 }`. Every PR adding code under `src/app/api/`, `src/lib/`, `src/services/`, or `src/agent/` MUST include unit/integration tests so CI stays green.
5. **Docker `runner` Stage Has No `prisma` CLI:**
   * `Dockerfile` builds Next.js `standalone` output without devDependencies (`prisma` CLI). Database migrations (`pnpm db:deploy`) MUST execute from GitHub Actions CD or a dedicated migration command—never inside the `runner` container `CMD`.
6. **`prisma validate` Requires `DATABASE_URL`:**
   * When running `pnpm prisma validate` without a `.env` file, supply a dummy connection string (e.g., `DATABASE_URL="postgresql://postgres:postgres@localhost:5432/gitfolio?schema=public"`).
7. **Pin Major Dependency Versions During Sprint:**
   * Do NOT upgrade `next` (stay on `15.5.x`), `prisma` (`6.19.x`), `tailwindcss` (`3.4.x`), or `node` (`24 LTS`) mid-sprint. Keep `pnpm-workspace.yaml` `allowBuilds` & security `overrides` intact. The `next lint` deprecation notice on Next.js 15.5 is expected and non-blocking.

---

## 7. Post-MVP `v1.1.0` Extension Operating Rules (Appended 2026-12-24)

The MVP baseline (**`TASK-00`–`TASK-09`**, released as **`v1.0.0`** on `2026-12-17`) is **frozen** for historical capstone auditability. Post-release improvements driven by real Production user trials are tracked separately as **`v1.1.0` Extensions**:

1. **Explicitly Approved `v1.1.0` Scope ONLY:**
   * `EXT-UX` — User-driven UX polish, 4-step Onboarding Stepper, Portfolio Draft/Publish affordance, CV Skills terminology & per-row input, brand logo unification, and live User #5 / Benchmark bugfixes.
   * `EXT-03` (promoted from `doc/en/FUTURE_EXTENSIONS.md`) — GitHub Profile `README.md` (`username/username`) Generator.
   * `EXT-04` (promoted from `doc/en/FUTURE_EXTENSIONS.md`) — Bilingual UI & Output Localization (`EN | VI`).
   * All other `FUTURE_EXTENSIONS.md` items (`EXT-01`, `EXT-02`, `EXT-05`–`EXT-08`) remain **FORBIDDEN** unless explicitly promoted by the human maintainer.
2. **Strict Separation of `v1.1.0` Reports & Artifacts:**
   * **NEVER** edit or overwrite frozen `v1.0.0` reports (`agent/task_reports/TASK-00..09*.md`, `agent/test_reports/TEST-TASK-01..09*.md`, `doc/en/EVALUATION_REPORT.md`, `doc/vi/EVALUATION_REPORT.md`).
   * Write Coding Agent extension reports under **`agent/task_reports/v1.1-extensions/EXT-<ID>_<short-slug>.md`**.
   * Append `EXT-UX`, `EXT-03`, `EXT-04` rows to `agent/AGENT_METRICS.csv` and update Section 3 of `agent/TASK_BACKLOG.md`.
   * Post-MVP evaluation updates belong in **`doc/en/V1.1_POST_RELEASE_ADDENDUM.md`** and **`doc/vi/V1.1_POST_RELEASE_ADDENDUM.md`**.
3. **Zero Breaking Changes & Same Quality Gates:**
   * Preserve 100% backward compatibility with existing Neon Production `cvDataJson` records and all `539` MVP Vitest tests + `22` System E2E checks.
   * Keep `prisma/schema.prisma`, `.github/workflows/*` job names, Vitest `lines >= 75%` threshold, `0` lint/TS/gitleaks errors, and the **0 OPEN defects (including `Low`)** OpenCode QA gate strictly enforced.
   * GitFlow branch naming: `feature/ext-ux-...`, `feature/ext03-...`, `feature/ext04-...` branched from `develop`, targeting `develop`, then promoted to `main` for release tag **`v1.1.0`**.
