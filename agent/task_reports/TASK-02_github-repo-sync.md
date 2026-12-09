# Task Report: TASK-02 — GitHub Repository Discovery, Filtering, Relevance Ranking (FR-02) & Repo Selection Dashboard UI

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-02` |
| **Date Completed** | `2026-12-08` |
| **Related Requirements** | `FR-02`, `NFR-01`, `NFR-04`, `NFR-06` |
| **Task Category** | `GitHub API` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/fr02-github-repo-sync` |
| **Pull Request** | `PENDING` (Target: `develop`) |
| **Commit SHAs** | `ce1e804` (`feat(github): implement Octokit repo sync, filtering and relevance ranking service`), `f0c3f34` (`feat(github): add authenticated GET and POST /api/repos endpoints`), `3df3d10` (`feat(ui): build Repo Selection Dashboard with search, filters and 6-repo cap`), `bb758ec` (`test(github): add unit and integration tests for github service and /api/repos`) |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
[TASK-02] Implement GitHub Repository Discovery, Filtering, Relevance Ranking (FR-02) & Repo Selection Dashboard UI

Role & Mandatory Context:
You are the Coding Agent working in `/home/alpha/My_Projects/DoAn`.
Before writing or modifying ANY file, you MUST read these authoritative files in order:
1. `agent/AGENTS.md` (including Section 5 Living Update & Automated OpenCode QA Trigger and Section 6 Watchlist)
2. `agent/TASK_BACKLOG.md` (`TASK-02` scope & pass criteria)
3. `doc/en/SRS.md` (`FR-02`, `NFR-01`, `NFR-04`, `NFR-06`)
4. `doc/en/DIAGRAM.md` (Diagrams 1, 2, 3 — `Repository` & `RepoAnalysis`)
5. `doc/en/GIT_WORK_FLOW.md` & `doc/en/PROJECT_WORK_FLOW.md`
6. `agent/ui_references/INDEX.md` and `agent/ui_references/stitch_ui_stitch_design_system/02_repo_dashboard/code.html`
7. Existing code: `prisma/schema.prisma`, `src/lib/auth.ts`, `src/lib/auth.config.ts`, `src/lib/auth-guard.ts`, `src/app/dashboard/layout.tsx`, `src/app/dashboard/page.tsx`.

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*` (only reference `.env.example`).
- NEVER modify `handleSession` to expose `accessToken` to the client (`TC-01-17` MUST remain green). Read GitHub OAuth `accessToken` strictly server-side from the Auth.js JWT via `getToken` (`next-auth/jwt`) with safe fallback if absent.
- NEVER implement `FR-03`–`FR-07` AI analysis/CV/README/Portfolio backend logic or any `FUTURE_EXTENSIONS.md` items in this task.
- NEVER modify `prisma/schema.prisma` unless strictly necessary (represent empty GitHub repositories with `size === 0` or empty default branch cleanly via `lastCommitSha: ""` to avoid schema drift).
- NEVER rename the CI job `Lint, Typecheck, Tests, Security & Docker Build` or upgrade major package versions.
- NEVER run `gitleaks --no-git` locally (use `gitleaks git .` and `gitleaks protect --staged`).

Deliverables (Execute on a new GitFlow branch `feature/fr02-github-repo-sync` branched from `develop`):

1. GitHub Sync, Filtering & Heuristic Ranking Service (`src/services/github.service.ts`):
   - Use `@octokit/rest` (injectable factory/client for clean Vitest mocking) to fetch up to 100 public repositories owned by the authenticated user with pagination (`per_page=100`).
   - Identify empty repositories (`repo.size === 0` or GitHub `409 Git Repository is empty` when resolving branch HEAD) and persist them with `lastCommitSha: ""` so the UI flags and disables them for selection.
   - Resolve `lastCommitSha` (default branch HEAD SHA) and `languagesJson` efficiently using bounded concurrency (e.g., max 6 concurrent requests) and skip redundant language/branch fetches for empty repos or already-cached repos whose `pushedAt` timestamp is unchanged (to stay well within `FR-02` <= 4s for <= 50 repos).
   - Implement a deterministic pure function `calculateRelevanceScore(repo)` returning `0–100` based on stars, recency (`pushedAt`), presence of `primaryLanguage`, non-empty `description`, and penalties for forks/empty repos.
   - Upsert synced repositories into PostgreSQL (`repositories` table using `userId_githubRepoId` unique key) and remove stale deleted repos if appropriate or preserve existing `RepoAnalysis` links cleanly.
   - Handle GitHub API rate limits (`403`/`429` with `x-ratelimit-remaining: 0`) by throwing a typed `GithubRateLimitError` (with reset timestamp) without leaking tokens or raw stack traces.
   - Export `listUserRepositories(userId, { includeForks })` querying PostgreSQL ordered by `relevanceScore desc, pushedAt desc`, including each repo's latest cached `RepoAnalysis` summary (`providerUsed`, `commitSha`, `status`, `createdAt`) so the UI renders accurate analysis badges (`Cached · Gemini`, `Groq`, `Rule Fallback`, `Not Analyzed`).

2. Repository REST API Route (`src/app/api/repos/route.ts`):
   - Protect both handlers with `requireAuthSession()` (returning `401` on unauthenticated calls).
   - `GET /api/repos`: validate query param `?includeForks=true|false` (default `false`) via Zod; return `200 { repositories, lastSyncedAt }` with `Cache-Control: no-store`.
   - `POST /api/repos`: extract server-side GitHub OAuth `accessToken` via `getToken` from `next-auth/jwt` (using the matching Auth.js cookie name in dev/prod), invoke `syncUserRepositories()`, return `200 { syncedCount, repositories, syncedAt }`. Return `429` JSON on `GithubRateLimitError`, `502` JSON on upstream GitHub failure.

3. Repo Selection Dashboard UI (`src/app/dashboard/page.tsx` & `src/components/dashboard/*`):
   - Faithfully implement `02_repo_dashboard/code.html` following `agent/ui_references/INDEX.md` (Tailwind design tokens, `lucide-react` icons only, responsive desktop 1440px & mobile 375px, zero CDN links, zero hardcoded `@minhnguyen` demo data).
   - Server component `src/app/dashboard/page.tsx` loads initial cached repositories from DB (zero GitHub API calls on repeated page loads) and renders the interactive client workbench `RepoDashboardClient.tsx`:
     * Header: title, subtitle, relative `Last synced` timestamp, and `Sync GitHub` button (calls `POST /api/repos` with loading state and clear error/rate-limit banner).
     * Filter toolbar: search input (matches name/description/language), `Show forked repos` toggle (default OFF, triggers/filters cleanly), Sort select (`Relevance Score`, `Recently Updated`, `Stars`), and status filter pills (`All`, `Analyzed`, `Not Analyzed`).
     * 2-column Repository Cards grid: checkbox (strictly capped at max **6** selected repositories; disable unchecked boxes with clear helper message when 6 are selected), monospace `fullName`, relevance score badge, primary language dot + label, star count, short 7-char commit SHA (`#a4f8c12`), updated date, description, analysis badge (`Cached · Gemini`, `Groq`, `Rule Fallback`, `Not Analyzed`), and muted/disabled card state labeled `Empty repository` when `lastCommitSha === ""`.
     * Empty state when user has 0 synced repos yet (with prominent `Sync GitHub Repositories` CTA).
     * Sticky dark floating bottom bar (`#0F172A`) when >= 1 repo is selected: shows `"X of 6 repositories selected"`, `Clear` button, and `"Analyze Selected with AI"` CTA (displays a clear, graceful status notice explaining AI analysis activates in `TASK-04` without throwing errors).

4. Unit & Integration Tests (`tests/github.service.test.ts`, `tests/repos.route.test.ts`):
   - Test `calculateRelevanceScore` (stars, recency, description, language, fork/empty penalties).
   - Test `syncUserRepositories` with mocked Octokit: pagination, empty repo (`size === 0` and `409`), `pushedAt` cache reuse, fork handling, upsert persistence, and `GithubRateLimitError` (`403`/`429`).
   - Test `GET /api/repos` and `POST /api/repos`: `401` unauthenticated, Zod query parsing (`includeForks`), `200` DB read & sync payloads, `429` rate-limit mapping, `502` upstream error handling.
   - Achieve **>= 80% line coverage** on `src/services/github.service.ts` and `src/app/api/repos/route.ts` (and overall >= 75% CI gate).

5. Local Verification & Task Report:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm test:coverage`
     * `pnpm build`
     * `gitleaks git .` & `gitleaks protect --staged`
   - Create `agent/task_reports/TASK-02_github-repo-sync.md` using `agent/TASK_REPORT_TEMPLATE.md` with THIS ENTIRE PROMPT pasted verbatim in Section 1 and real observed metrics.
   - Append the `TASK-02` row to `agent/AGENT_METRICS.csv`.
   - Commit your implementation and initial report cleanly with atomic English Conventional Commits on `feature/fr02-github-repo-sync`.

6. Automated Pre-PR Independent QA Gate (OpenCode CLI — Mandatory per `agent/AGENTS.md` Section 5.6):
   - Trigger OpenCode Independent QA with **ZERO hints**:
     `opencode run --agent qa --auto "Run Independent QA for TASK-02 on current branch."`
   - If QA verdict is `FAIL (Blocked)` with `BUG-02-*` (up to max **2** fix loops): fix defects, add regression tests, append `### Update #N (YYYY-MM-DD)` to `agent/task_reports/TASK-02_github-repo-sync.md`, update `agent/AGENT_METRICS.csv`, commit fixes, and re-trigger:
     `opencode run --agent qa --auto "Retest TASK-02 fixes and append Retest Update #N to TEST-TASK-02."`
   - If QA still fails after 2 loops, STOP and escalate to the human maintainer.
   - Once QA verdict is `PASS`, commit `tests/qa/task02.qa.test.ts`, `agent/test_reports/TEST-TASK-02_*.md`, `agent/test_reports/BUG_TRACKER.csv`, and `agent/test_reports/BUG_TRACKER.xlsx`, push `feature/fr02-github-repo-sync`, and open a Pull Request targeting `develop` with the complete PR template.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/services/github.service.ts` — Octokit paginated public repository sync (up to 100 repos), empty-repo detection (`size === 0` & HTTP `409`), bounded concurrency (`6`), `pushedAt` incremental cache reuse, deterministic `calculateRelevanceScore` (`0–100`), Prisma upsert & stale cleanup, typed `GithubRateLimitError`/`GithubUpstreamError`, and `listUserRepositories` with latest `RepoAnalysis` summary.
  * `src/app/api/repos/route.ts` — Authenticated `GET /api/repos` (Zod `?includeForks=true|false`, `Cache-Control: no-store`) and `POST /api/repos` (server-side `getToken` JWT extraction with safe fallback, `429`/`502` error mapping).
  * `src/components/dashboard/RepoDashboardClient.tsx` — Interactive Repo Selection Dashboard workbench (header with sync CTA & relative timestamp, search, fork toggle, sort select, status filter pills, 6-repo cap helper, empty states, sticky dark floating action bar with graceful `TASK-04` notice).
  * `src/components/dashboard/RepoCard.tsx` — Repository card matching Stitch `02_repo_dashboard/code.html` with score badge, language dot, stars, 7-char SHA, analysis status badge (`Cached · Gemini`, `Groq`, `Rule Fallback`, `Not Analyzed`), and disabled `Empty repository` card state.
  * `src/components/dashboard/format-relative-time.ts` — Pure helpers for relative timestamps, 7-char short commit SHAs, and language indicator colors.
  * `tests/github.service.test.ts` — 11 unit tests covering `calculateRelevanceScore`, `listUserRepositories`, and `syncUserRepositories`.
  * `tests/repos.route.test.ts` — 10 integration tests covering `GET` and `POST /api/repos` auth, Zod validation, server-side JWT token resolution, and `429`/`502` handling.
  * `agent/task_reports/TASK-02_github-repo-sync.md` — This task report.
* **Files Modified:**
  * `src/app/dashboard/page.tsx` — Replaced TASK-01 placeholder with SSR DB-cached repository loader rendering `RepoDashboardClient`.
  * `agent/AGENT_METRICS.csv` — Appended the `TASK-02` quantitative evaluation row.
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** 100% aligned with `FR-02`, `DIAGRAM.md` Diagrams 1–3 (`Repository` & `RepoAnalysis` with zero schema changes), `AGENTS.md` API contracts, and Stitch `02_repo_dashboard/code.html`. `handleSession` remains untouched (`TC-01-17` green); zero `FR-03`–`FR-07` or `FUTURE_EXTENSIONS.md` features added.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PENDING` | `0 errors, 0 warnings` (`next lint`) |
| `pnpm typecheck` | `PASS` | `PENDING` | `0 errors` (`TypeScript 5.9.3 strict`) |
| `pnpm test:coverage` | `PASS` | `PENDING` | `76/76 tests passed` (8 files); Overall: `94.28% Lines` (`github.service.ts`: `91.44%`, `api/repos/route.ts`: `96.72%`) |
| `pnpm build` | `PASS` | `PENDING` | Next.js `15.5.29` production build compiled in `7.1s` |
| `gitleaks` (`git .` & `protect --staged`) | `PASS` | `PENDING` | `0 leaks found` across full repo history and all staged commits |
| `docker build` | `N/A` (no Dockerfile/dep changes) | `PENDING` | Verified on PR CI |

* **First-Pass CI Status:** `PENDING` *(Pending OpenCode Independent QA gate and PR creation)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  1. Initial `pnpm lint` reported 1 `jsx-a11y/role-supports-aria-props` warning on `aria-disabled="true"` placed on `<article>` in `src/components/dashboard/RepoCard.tsx` — replaced with `data-disabled="true"` (keeping native `disabled` on the checkbox) to achieve `0` warnings and `0` errors.
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Injectable Octokit client design and `pushedAt`-based incremental caching kept `github.service.ts` fast, deterministic, and cleanly testable at 91.44% line coverage without modifying `prisma/schema.prisma` or exposing OAuth tokens to client sessions.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO`
* **Staging Preview / `/api/health` Verified:** `NO`

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-08) — Fix Independent QA Low Defect `BUG-02-01`
* **Branch / PR:** `feature/fr02-github-repo-sync` → Target `develop`
* **Trigger / Source:** OpenCode Independent QA Run #1 (`agent/test_reports/TEST-TASK-02_github-repo-sync.md`, `BUG-02-01`, `TC-02-41`)
* **Issues / Risks Addressed:**
  * `BUG-02-01` (`Low`): `handleToggleForks` in `src/components/dashboard/RepoDashboardClient.tsx` mutated `showForks` optimistically before `GET /api/repos?includeForks=...` resolved and did not revert it on `!response.ok` or network error, leaving switch state, repository list, and selection count potentially inconsistent until the next successful fetch.
* **Changes Applied & Commit SHAs:**
  * `59b9217` (`fix(ui): avoid optimistic fork toggle drift on fetch failure`) — Updated `handleToggleForks` in `src/components/dashboard/RepoDashboardClient.tsx` to preserve `previousShowForks`, commit `setShowForks(nextShowForks)` atomically with refreshed `repositories` only after a successful response, explicitly restore `previousShowForks` on both `!response.ok` and `catch` error paths, and expose `aria-busy={isLoadingForks}` while loading.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm test:coverage`: `PASS` (`116/116` tests across 9 files; `97.36%` overall lines — `github.service.ts` `96.84%`, `api/repos/route.ts` `100%`)
  * `pnpm build`: `PASS` (`7.4s`)
  * `gitleaks protect --staged --redact`: `PASS` (`0 leaks`)

