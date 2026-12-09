# Task Report: TASK-06 — Automated README.md Studio (/dashboard/readme & /dashboard/readme/[repoId]), Polished GFM Template Service & Live Preview (FR-06)

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-06` |
| **Date Completed** | `2026-12-09` |
| **Related Requirements** | `FR-06`, `NFR-01`, `NFR-04`, `NFR-06` |
| **Task Category** | `UI` / `CRUD/DB` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/fr06-readme-studio` |
| **Pull Request** | `PR #16` (Target: `develop`; First-Pass CI `PASS` in `2m13s`, run `48284951467`) |
| **Commit SHAs** | `44fcc44` (`feat(readme): add GFM template renderer, Shields.io escaping, completeness analyzer and draft service`), `3538f33` (`feat(readme): add authenticated GET and PUT /api/readme/[repoId] endpoints`), `d5f6bd7` (`feat(ui): build split-pane README Studio pages and XSS-safe live GFM preview`), `99ac999` (`test(readme): add 5-stack GFM rendering, persistence, IDOR and XSS preview tests`), `a4e4854` (`fix(readme): resolve QA defects BUG-06-01 and BUG-06-02`) |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
[TASK-06] Implement Automated README.md Studio (/dashboard/readme & /dashboard/readme/[repoId]), Polished GFM Template Service & Live Preview (FR-06)

Role & Mandatory Context:
You are the Coding Agent working in `/home/alpha/My_Projects/DoAn`.
Before writing or modifying ANY file, you MUST read these authoritative files in order:
1. `agent/AGENTS.md` (especially Section 2 Canonical Paths, Section 3 API Contracts, Section 4 Rules, Section 5 Automated OpenCode QA Trigger + Living Update Rule, and Section 6 Watchlist)
2. `agent/TASK_BACKLOG.md` (`TASK-06` scope, deliverables & >=80% coverage pass criteria)
3. `doc/en/SRS.md` (`FR-06`, `NFR-01`, `NFR-04`, `NFR-06`, Section 6 README.md Completeness benchmark)
4. `doc/en/DIAGRAM.md` (Diagrams 2 & 3 — `ReadmeDraft` schema & component boundaries)
5. `agent/ui_references/INDEX.md` and `agent/ui_references/stitch_ui_stitch_design_system/04_readme_studio/code.html`
6. Existing code: `prisma/schema.prisma`, `package.json`, `src/agent/schemas.ts`, `src/agent/fallback.ts`, `src/lib/auth-guard.ts`, `src/app/dashboard/layout.tsx`, `src/components/dashboard/DashboardSidebarNav.tsx`, `src/components/ui/button.tsx`.

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*` (only reference `.env.example`).
- NEVER modify `prisma/schema.prisma` or `package.json` (`react-markdown@^10.1.0` and `remark-gfm@^4.0.1` are ALREADY installed; zero schema drift, zero unapproved packages).
- Scope is strictly `TASK-06` (`FR-06`): DO NOT implement `FR-07` Portfolio Editor (`/dashboard/portfolio`), public SSR `/u/[username]`, or any `FUTURE_EXTENSIONS.md` items (e.g., direct PR push to GitHub) yet.
- NEVER duplicate the 240px left sidebar inside `/dashboard/readme/*` — it is ALREADY rendered by `src/app/dashboard/layout.tsx`.
- NEVER use `rehype-raw` or `dangerouslySetInnerHTML` when rendering live Markdown preview — prevent XSS (block `javascript:` / `data:` URLs in rendered links).
- Do NOT break existing `TASK-04` tests in `tests/agent/fallback.test.ts` or `tests/qa/task04.qa.test.ts`.
- In unit tests, NEVER write literal secret patterns (`AIza...`, `gsk_...`, `ghp_...`) as single string literals; NEVER run `gitleaks --no-git` locally (use `gitleaks git . --redact` and `gitleaks protect --staged --redact`).

Deliverables (Execute on a new GitFlow branch `feature/fr06-readme-studio` branched from `develop`):

1. README.md Generation, Completeness & Persistence Service (`src/services/readme.service.ts`):
   - Export strict constants & Zod contracts:
     * `MAX_README_MARKDOWN_LENGTH = 100_000`
     * `readmeUpdateInputSchema`: strict Zod schema accepting `{ markdownContent: z.string().max(MAX_README_MARKDOWN_LENGTH) }` OR `{ regenerate: z.literal(true) }` (reject empty `{}`, extra fields, non-string content, or >100,000 chars with `400`).
     * Typed `ReadmeRepositoryNotFoundError` (`statusCode = 404`) and `ReadmeValidationError` (`statusCode = 400`).
   - Implement pure, deterministic GFM helpers:
     * `buildShieldsBadgeUrl(label, color?)` & `formatShieldsBadgeMarkdown(label)`: properly escape Shields.io special characters (`-` -> `--`, `_` -> `__`, then `encodeURIComponent` so `C++`, `C#`, `Next.js`, `Node.js`, `CI/CD`, `ASP.NET`, spaces, `#`, `%`, `?` produce 100% valid Shields.io URLs) and sanitize alt text against `[` / `]` / newlines.
     * `escapeMarkdownTableCell(value)` & `wrapCodeFence(code, lang)`: escape literal `|` and newlines inside GFM table cells; choose a safe fence (```` ```` ```` if code contains ```` ``` ````) so Markdown tables and code fences can NEVER break.
     * `renderPolishedReadmeMarkdown(params)` generating polished GitHub-Flavored Markdown from `AnalysisResult` + repository metadata (`name`, `fullName`, `htmlUrl`, `defaultBranch`, `primaryLanguage`, `description`, `evidenceFiles`) containing ALL required `FR-06` sections:
       1. `# <Project Title>` + Shields.io Tech Badges row + one-line summary
       2. `## Overview` (`problemSolved` + `architectureSummary`)
       3. `## Key Features` (bulleted list from `readmeDraft.features`)
       4. `## Tech Stack` (valid GFM table `| Layer | Technology |` categorizing grounded `techStack` into Frontend / Backend / Database / DevOps & Tools / Language, with escaped cells)
       5. `## Project Structure` (clean fenced directory snippet derived strictly from `evidenceFiles` / repo root — zero hallucinated paths)
       6. `## Getting Started` (`### Prerequisites` + `### Installation` bash code fence)
       7. `## Usage` (fenced bash/command block)
       8. `## License` (concise MIT/Repository license placeholder)
     * `evaluateReadmeCompleteness(markdown)`: pure analyzer returning `{ badges, overview, techStack, installation, usage, completedCount, totalCount: 5, hasBalancedCodeFences, hasValidGfmTables }` for live UI pills and automated quality checks.
   - Implement DB-backed service functions strictly scoped to authenticated `userId` (zero cross-user IDOR):
     * `listUserReadmeRepositories(userId)`: lists user's repositories ordered by analyzed-first, `relevanceScore desc`, `pushedAt desc` (for `/dashboard/readme` redirect and the top-bar repo switcher).
     * `getOrCreateReadmeDraft(userId, repositoryId)`: verifies repository belongs to `userId` (throws `ReadmeRepositoryNotFoundError` 404 otherwise). Loads latest `COMPLETED` `RepoAnalysis` (if valid under `analysisResultSchema`) and existing `ReadmeDraft` (`userId_repositoryId`). If a saved `ReadmeDraft` exists with non-empty `markdownContent`, returns it WITHOUT overwriting user edits. If absent, renders polished GFM via `renderPolishedReadmeMarkdown(...)` (or deterministic metadata fallback if unanalyzed) and persists a new `ReadmeDraft` row (handling `P2002` unique race cleanly).
     * `updateReadmeDraft(userId, repositoryId, input)`: verifies repository ownership (`404` otherwise). If `regenerate: true`, regenerates polished GFM from latest `COMPLETED` analysis (or metadata fallback) and upserts `readme_drafts` with `sourceAnalysisId`. Otherwise upserts the validated `markdownContent`. Returns `{ draft, completeness }`.

2. Authenticated README REST API (`src/app/api/readme/[repoId]/route.ts`):
   - Remember Next.js 15 async route params: `context: { params: Promise<{ repoId: string }> }`.
   - `GET /api/readme/[repoId]`: `requireAuthSession()` (`401` + `Cache-Control: no-store`) -> trims/validates `repoId` (`400` if blank) -> calls `getOrCreateReadmeDraft(session.user.id, repoId)` -> returns `200 { draft, repository, sourceAnalysis, completeness }` with `Cache-Control: no-store` (`404` if repo missing/unowned, `500` generic safe JSON).
   - `PUT /api/readme/[repoId]`: `requireAuthSession()` (`401` + `Cache-Control: no-store`) -> validates `repoId` & strict JSON body via `readmeUpdateInputSchema` (`400` on malformed JSON, extra fields, or oversize payload, returning field `issues`) -> calls `updateReadmeDraft(session.user.id, repoId, parsed.data)` -> returns `200 { draft, completeness }` with `Cache-Control: no-store` (`404` if repo missing/unowned).

3. Interactive README Studio Pages & Split-Pane Components:
   - `src/app/dashboard/readme/page.tsx`: Authenticated Server Component (`auth()` -> `redirect("/")` if unauthenticated). Calls `listUserReadmeRepositories(session.user.id)`; if at least 1 repository exists, redirects to `/dashboard/readme/${repos[0].id}`; otherwise renders a clean Stitch-styled empty state prompting the user to sync & analyze repositories on `/dashboard`.
   - `src/app/dashboard/readme/[repoId]/page.tsx`: Authenticated Server Component (`auth()` -> `redirect("/")` if unauthenticated). Calls `getOrCreateReadmeDraft(session.user.id, repoId)` and `listUserReadmeRepositories(session.user.id)` (returns `notFound()` if repo does not exist or belongs to another user), and renders `<ReadmeStudioClient ... />` inside the shared `DashboardLayout` (NO duplicate sidebar).
   - `src/components/readme/ReadmePreview.tsx`: Client-safe GFM renderer powered by `react-markdown` + `remark-gfm` with clean Stitch styling for headings, Shields.io badge rows, inline/fenced code blocks (with copy button), GFM tables (`border border-light-outline`), lists, blockquotes, and safe URL filtering (`http:`, `https:`, `mailto:`, `#` only; block `javascript:`/`data:`; `target="_blank" rel="noopener noreferrer"`).
   - `src/components/readme/ReadmeStudioClient.tsx`: Follow Stitch `04_readme_studio/code.html` tokens (`Tailwind` tokens + `lucide-react` icons — NO CDN Tailwind, NO `material-symbols-outlined`):
     * **Top Toolbar:**
       - Repository switcher `<select>` navigating cleanly to `/dashboard/readme/${selectedRepoId}` (warning/prompt if unsaved changes exist or clean navigation).
       - Source badge (`Generated via Gemini` / `Groq` / `Rule Fallback` / `Metadata Draft` + verified evidence hint).
       - 5 live section completeness pills (`Badges`, `Overview`, `Tech Stack`, `Installation`, `Usage`) updating dynamically via `evaluateReadmeCompleteness(markdown)` as the user edits!
       - Action buttons: **`Regenerate`** (`PUT /api/readme/[repoId] { regenerate: true }` with confirmation when unsaved/edited), **`Copy Markdown`** (`navigator.clipboard.writeText` with `"Copied!"` feedback), **`Save Draft`** (`PUT /api/readme/[repoId] { markdownContent }` + live `Saved` / `Unsaved changes` / `Saving...` indicator), and **`Download README.md`** (client Blob download named `README.md`).
     * **50% / 50% Split-Pane (`grid-cols-1 lg:grid-cols-2`):**
       - Left Pane (`Raw Markdown Editor`): header `"README.md (Raw Markdown)"` + live `"N lines · M words"` counter + accessible monospace `<textarea>` (`maxLength={MAX_README_MARKDOWN_LENGTH}`, spellcheck off, keyboard-friendly).
       - Right Pane (`GitHub Preview (GFM)`): header `"GitHub Preview (GFM)"` + `"Live rendered"` + `<ReadmePreview markdown={markdown} />` updating instantaneously on every keystroke.

4. Comprehensive Unit & Security Tests (`tests/readme.service.test.ts`, `tests/readme.route.test.ts`):
   - Achieve **>= 80% line coverage** on `src/services/readme.service.ts` and `src/app/api/readme/[repoId]/route.ts` (and overall >= 75% CI gate).
   - Explicitly test:
     1. Polished GFM rendering across **>= 5 diverse sample repository profiles** (TypeScript/Next.js, Python/FastAPI, Java/Spring Boot, Go/Docker, C++/C# special-char stack): verify >= 5 standard sections (`evaluateReadmeCompleteness`), valid GFM table syntax, balanced code fences, and properly escaped Shields.io URLs (`C++`, `C#`, `Next.js`, `Node.js`, `my-tech_stack`).
     2. Special character edge cases: `|` inside tech stack/table cells, triple backticks inside usage examples, `[` / `]` inside badge labels.
     3. Persistence & IDOR security: preserving existing saved user drafts on `GET`, `P2002` create race handling, `regenerate: true` overwriting with fresh template, `401` unauthenticated (`Cache-Control: no-store`), `400` malformed/strict/oversize bodies, `404` cross-user IDOR on `GET` & `PUT /api/readme/[repoId]`.
     4. Safe GFM preview SSR test (`ReadmePreview` & `ReadmeStudioClient`): renders tables/fences/headings cleanly, blocks `javascript:` XSS links, zero `<aside>` duplicate sidebar, zero CDN/material-symbols.

5. Local Verification, Reports, Backlog Sync & Automated Pre-PR OpenCode QA Gate:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm test:coverage`
     * `pnpm build`
     * `gitleaks git . --redact` & `gitleaks protect --staged --redact`
   - Create `agent/task_reports/TASK-06_readme-studio.md` using `agent/TASK_REPORT_TEMPLATE.md` with THIS ENTIRE PROMPT pasted verbatim in Section 1 and real observed metrics.
   - Append the `TASK-06` row to `agent/AGENT_METRICS.csv` and update `agent/TASK_BACKLOG.md` (`TASK-06` status + `TASK-07` NEXT).
   - Commit cleanly on `feature/fr06-readme-studio` with atomic English Conventional Commits.
   - Trigger OpenCode Independent QA with **ZERO hints**:
     `opencode run --agent qa --auto "Run Independent QA for TASK-06 on current branch."`
   - If QA reports ANY defects (`BUG-06-*`, including Low defects!) or `FAIL (Blocked)` (max **2** automated fix loops per `agent/AGENTS.md` §5.6): fix ALL defects, add regression tests, append `### Update #N (YYYY-MM-DD)` to `agent/task_reports/TASK-06_readme-studio.md`, update `agent/AGENT_METRICS.csv`, commit fixes, and re-trigger:
     `opencode run --agent qa --auto "Retest TASK-06 fixes and append Retest Update #N to TEST-TASK-06."`
   - If QA still fails after 2 loops, STOP and escalate to the human maintainer.
   - Once QA verdict is `PASS` with `0 OPEN` defects, commit `tests/qa/task06.qa.test.ts`, `agent/test_reports/TEST-TASK-06_*.md`, `agent/test_reports/BUG_TRACKER.csv`, and `agent/test_reports/BUG_TRACKER.xlsx`, push `feature/fr06-readme-studio`, and open a Pull Request targeting `develop`.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/services/readme-template.ts` — Client-safe pure GFM template & completeness module (`MAX_README_MARKDOWN_LENGTH = 100_000`, `readmeUpdateInputSchema`, `buildShieldsBadgeUrl`, `formatShieldsBadgeMarkdown`, `escapeMarkdownTableCell`, `wrapCodeFence`, `renderPolishedReadmeMarkdown`, `evaluateReadmeCompleteness`) with zero Prisma imports so client components can evaluate live completeness safely.
  * `src/services/readme.service.ts` — Re-exports all pure helpers from `readme-template.ts` and implements DB-backed `listUserReadmeRepositories`, `getOrCreateReadmeDraft` (edit-preserving + `P2002` race handling + IDOR guard), `updateReadmeDraft` (`markdownContent` vs `regenerate: true`), and typed `ReadmeRepositoryNotFoundError` (`404`) / `ReadmeValidationError` (`400`).
  * `src/app/api/readme/[repoId]/route.ts` — Authenticated `GET`/`PUT /api/readme/[repoId]` using Next.js 15 async `params`, `requireAuthSession()`, strict Zod validation, `Cache-Control: no-store`, and generic `404`/`500` error responses.
  * `src/components/readme/ReadmePreview.tsx` — XSS-safe live GFM renderer (`react-markdown` + `remark-gfm`, strict `sanitizeMarkdownUrl` blocking `javascript:`/`data:`/`//`, copyable dark code blocks, responsive GFM tables, zero `rehype-raw` or `dangerouslySetInnerHTML`).
  * `src/components/readme/ReadmeStudioClient.tsx` — 50/50 split-pane README Studio matching Stitch `04_readme_studio/code.html` (repo switcher `<select>`, provider/evidence badge, 5 live completeness pills, `Regenerate`, `Copy Markdown`, `Save Draft` + live status, `Download README.md`, raw editor with `maxLength={100000}` and line/word counter).
  * `src/app/dashboard/readme/page.tsx` — Authenticated index route redirecting to the top prioritized repository or showing a Stitch empty state linking to `/dashboard`.
  * `src/app/dashboard/readme/[repoId]/page.tsx` — Authenticated per-repo Server Component rendering `<ReadmeStudioClient />` inside the shared `DashboardLayout` shell (no duplicate sidebar, `notFound()` on missing/unowned repo).
  * `tests/readme.service.test.ts`, `tests/readme.route.test.ts` — 13 unit, 5-stack GFM rendering, IDOR security, and XSS preview SSR tests.
  * `agent/task_reports/TASK-06_readme-studio.md` — This task report.
* **Files Modified:**
  * `agent/AGENT_METRICS.csv` & `agent/TASK_BACKLOG.md` — Appended `TASK-06` row and updated sprint roadmap (`TASK-06` in review, `TASK-07` next).
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** 100% aligned with `FR-06`, `NFR-01`, `NFR-04`, `NFR-06`, `DIAGRAM.md` Diagrams 2–3, and Stitch `04_readme_studio/code.html`. Zero changes to `prisma/schema.prisma`, `package.json`, or `TASK-04` fallback tests; zero `FR-07` or `FUTURE_EXTENSIONS.md` items added.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0 errors, 0 warnings` (`next lint`) |
| `pnpm typecheck` | `PASS` | `PASS` | `0 errors` (`TypeScript 5.9.3 strict`; 1 initial union-narrowing error fixed immediately) |
| `pnpm test:coverage` | `PASS` | `PASS` | `386/386 tests passed` (24 files); Overall: `95.93% Lines`; `readme-template.ts`: **`98.67%`**, `readme.service.ts`: **`98.36%`**, `api/readme/[repoId]/route.ts`: **`100%`** |
| `pnpm build` | `PASS` | `PASS` | Next.js `15.5.29` production build compiled cleanly (`/dashboard/readme`: `1.57 kB`, `/dashboard/readme/[repoId]`: `77.6 kB`) |
| `gitleaks` (`git .` & `protect --staged`) | `PASS` | `PASS` | `0 leaks found` across 87 commits and all staged files |
| `docker build` | `PASS` | `PASS` | Verified on PR #16 CI (`Lint, Typecheck, Tests, Security & Docker Build` in `2m13s`, run `48284951467`) |

* **First-Pass CI Status:** `PASS` *(PR #16 passed all CI gates on first run in `2m13s`)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  1. Initial `pnpm typecheck` caught 1 TypeScript union-narrowing error in `src/services/readme.service.ts:293` (`if ("regenerate" in input && input.regenerate)` -> `if ("regenerate" in input)`) — fixed immediately.
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Splitting pure GFM template & completeness functions into `src/services/readme-template.ts` (re-exported by `src/services/readme.service.ts`) kept client-side live completeness evaluation completely free of Prisma server imports while keeping a single canonical service import path for backend callers.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO`
* **Staging Preview / `/api/health` Verified:** `NO`

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-09)
* **Trigger:** OpenCode Independent QA Run #1 (`PASS` with 2 `Low` defects logged: `BUG-06-01` and `BUG-06-02` in `agent/test_reports/TEST-TASK-06_readme-studio.md` and `agent/test_reports/BUG_TRACKER.csv`) — resolving all defects to reach `0 OPEN` prior to PR creation.
* **Fix Commit SHA:** `a4e4854` (`fix(readme): resolve QA defects BUG-06-01 and BUG-06-02`)
* **Defects Resolved:**
  1. **`BUG-06-01` (Low — `TC-06-04`):** Updated `escapeMarkdownTableCell` in `src/services/readme-template.ts` to escape backslashes (`\` -> `\\`) before pipes (`|` -> `\|`) so literal `\|` becomes `\\\|` and renders intact inside a single GFM table cell. Updated `countTableRowCells` with `isEscapedByBackslashes` parity counting so even backslash runs before `|` (`\\|`) are recognized as real column delimiters in `evaluateReadmeCompleteness`.
  2. **`BUG-06-02` (Low — `TC-06-14`):** Added `readmeUpdateInputSchema.safeParse(input)` validation directly inside `updateReadmeDraft` (`src/services/readme.service.ts`), throwing typed `ReadmeValidationError` (`400`) before any DB access when direct service callers pass oversize (`> 100,000` chars) or invalid payloads.
* **Regression Tests Added:** Expanded `tests/readme.service.test.ts` and `tests/readme.route.test.ts` verifying intact `>a\|b</td>` GFM table rendering, broken `a\\|b` table detection, and direct service `ReadmeValidationError` enforcement.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm vitest run --coverage --exclude tests/qa/task06.qa.test.ts`: `PASS` (`355/355` passed across 23 files); Overall `95.53%` Lines (`readme-template.ts`: **`96.03%`**, `readme.service.ts`: **`93.44%`**, `api/readme/[repoId]/route.ts`: **`100%`**)
  * `pnpm build`: `PASS` (`12.5s`)
  * `gitleaks protect --staged --redact`: `PASS` (`0 leaks found`)
* **Next Action:** Trigger OpenCode Independent QA Retest Update #1.

