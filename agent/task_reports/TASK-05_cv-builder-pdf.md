# Task Report: TASK-05 — Technical CV Builder (/dashboard/cv), Portfolio CV Persistence API (GET/PUT /api/portfolio) & 1-Page ATS PDF Export (FR-05)

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-05` |
| **Date Completed** | `2026-12-09` |
| **Related Requirements** | `FR-05`, `NFR-01`, `NFR-04`, `NFR-06` |
| **Task Category** | `UI` / `CRUD/DB` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/fr05-cv-builder-pdf` |
| **Pull Request** | `PR #15` (Target: `develop`) |
| **Commit SHAs** | `d86223d` (`feat(portfolio): add CV aggregation, skill deduplication and portfolio persistence service`), `f00448c` (`feat(cv): add 1-page ATS PDF renderer and authenticated /api/portfolio & /api/portfolio/cv-pdf routes`), `92de04a` (`feat(ui): build split-pane Technical CV Builder page and live A4 preview`), `1701a2c` (`test(cv): add portfolio service, API security and real pdftotext ATS PDF tests`), `5041a4e` (`fix(cv): resolve QA defects BUG-05-01 through BUG-05-06`), `ae46bbc` (`fix(portfolio): enforce unconditional repository ownership in updateUserPortfolio`) |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
[TASK-05] Implement Technical CV Builder (/dashboard/cv), Portfolio CV Persistence API (GET/PUT /api/portfolio) & 1-Page ATS PDF Export (FR-05)

Role & Mandatory Context:
You are the Coding Agent working in `/home/alpha/My_Projects/DoAn`.
Before writing or modifying ANY file, you MUST read these authoritative files in order:
1. `agent/AGENTS.md` (especially Section 2 Canonical Paths, Section 3 API Contracts, Section 4 Rules, Section 5 Automated OpenCode QA Trigger + Living Update Rule, and Section 6 Watchlist)
2. `agent/TASK_BACKLOG.md` (`TASK-05` scope, deliverables & pass criteria)
3. `doc/en/SRS.md` (`FR-05`, `NFR-01`, `NFR-04`, `NFR-06`, Section 6 ATS PDF Readability benchmark)
4. `doc/en/DIAGRAM.md` (Diagram 2 Component, Diagram 3 Prisma Class, Diagram 5 Part B Portfolio State Machine)
5. `agent/ui_references/INDEX.md` and `agent/ui_references/stitch_ui_stitch_design_system/03_cv_builder/code.html`
6. Existing code: `prisma/schema.prisma`, `package.json`, `next.config.ts`, `src/agent/schemas.ts`, `src/lib/auth-guard.ts`, `src/app/dashboard/layout.tsx`, `src/components/dashboard/DashboardSidebarNav.tsx`, `src/components/ui/button.tsx`.

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*` (only reference `.env.example`).
- NEVER modify `prisma/schema.prisma` or `package.json` (`@react-pdf/renderer@^4.9.2` is ALREADY installed; zero schema drift, zero unapproved packages).
- NEVER install or use Puppeteer, Playwright, or headless Chromium for PDF generation (`AGENTS.md` §4.4).
- NEVER fetch external fonts from CDNs inside `@react-pdf/renderer` (`Font.register({ src: "https://..." })`); use built-in PDF standard fonts (`Helvetica`, `Helvetica-Bold`, `Courier`) so PDF generation is 100% deterministic, offline/Docker-safe, fast (<= 3s), small (<= 500 KB), and 100% text-selectable via `pdftotext`.
- Scope is strictly `TASK-05` (`FR-05`): DO NOT build `FR-06` README Studio (`/dashboard/readme/*`), `FR-07` Portfolio Editor (`/dashboard/portfolio`), public SSR `/u/[username]`, or any `FUTURE_EXTENSIONS.md` items yet.
- NEVER duplicate the 240px left sidebar inside `/dashboard/cv/page.tsx` — it is ALREADY rendered by `src/app/dashboard/layout.tsx`.
- In unit tests, NEVER write literal secret patterns (`AIza...`, `gsk_...`, `ghp_...`) as single string literals; NEVER run `gitleaks --no-git` locally (use `gitleaks git .` and `gitleaks protect --staged`).

Deliverables (Execute on a new GitFlow branch `feature/fr05-cv-builder-pdf` branched from `develop`):

1. Portfolio & CV Aggregation Service (`src/services/portfolio.service.ts`):
   - Define strict Zod schemas (`cvHeaderSchema`, `cvSkillsSchema`, `cvProjectItemSchema`, `cvEducationItemSchema`, `cvExperienceItemSchema`, `cvDataSchema`, `portfolioUpdateInputSchema`) for `portfolios.cvDataJson`:
     * `header`: `{ fullName, headline, email, githubUrl, linkedinUrl }`
     * `skills`: `{ languages: string[], frameworks: string[], devopsAndDb: string[] }`
     * `projects`: array of `{ repositoryId, fullName, title, repoUrl, techStack: string[], highlights: string[], providerUsed?: "GEMINI" | "GROQ" | "RULE_FALLBACK", confidenceScore?: number, visible: boolean, order: number }`
     * `education`: array of `{ id, institution, major, periodOrGpa }`
     * `experience`: array of `{ id, organization, role, period, highlights: string[] }` (custom Experience section required by `SRS.md` `FR-05` req. 2)
   - Implement pure, well-tested helpers:
     * `deduplicateAndCategorizeSkills(techLists)` — case-insensitive deduplication into `languages`, `frameworks`, and `devopsAndDb` preserving clean canonical casing.
     * `aggregateCvFromRepositories(user, analyzedRepos)` — auto-fills header (`displayName`, `headline`, `email`, `https://github.com/${username}`), deduplicated skills, and top analyzed projects (matching latest `COMPLETED` `RepoAnalysis` per repo, ordered by `relevanceScore` desc, up to 6 projects, `visible: true`, sequential `order`).
     * `getOrHydrateUserPortfolio(userId)` — loads `User` + `Portfolio` (creating default `DRAFT`/`MINIMAL_LIGHT` portfolio if absent) + analyzed repos. If `portfolio.cvDataJson` is empty (`{}`) or invalid under `cvDataSchema`, auto-hydrates a fresh `CvData` draft from analyzed repos (NEVER overwriting valid saved user edits). Returns `{ portfolio, cvData, analyzedRepoCount, isAutoHydrated }`.
     * `updateUserPortfolio(userId, input)` — validates `{ theme?, status?, cvDataJson?, resetFromAi? }`:
       - If `resetFromAi: true`, re-aggregates `header`/`skills`/`projects` from latest `COMPLETED` analyses while preserving existing valid `education`/`experience` entries.
       - Handles `publishedAt` cleanly on `DRAFT` <-> `PUBLISHED` transitions (`DIAGRAM.md` Diagram 5 Part B).
       - Persists strictly scoped to authenticated `userId` (zero cross-user IDOR).

2. Authenticated Portfolio & ATS PDF API Routes:
   - `src/app/api/portfolio/route.ts`:
     * `GET /api/portfolio`: `requireAuthSession()` (`401` + `Cache-Control: no-store`) -> returns `200 { portfolio, cvData, analyzedRepoCount }` with `Cache-Control: no-store`.
     * `PUT /api/portfolio`: `requireAuthSession()` (`401` + `Cache-Control: no-store`) -> strict Zod validation (`400` on malformed JSON, extra fields, or invalid CV/theme/status payload) -> calls `updateUserPortfolio(session.user.id, parsed)` -> returns `200 { portfolio, cvData, analyzedRepoCount }` with `Cache-Control: no-store`.
   - `src/app/api/portfolio/cv-pdf/route.ts` (and add `serverExternalPackages: ["@react-pdf/renderer"]` to `next.config.ts` so Docker `next build` stays 100% clean):
     * Support BOTH `GET /api/portfolio/cv-pdf` (renders user's saved/hydrated CV from DB) and `POST /api/portfolio/cv-pdf` (validates `{ cvData }` with strict `cvDataSchema` so unsaved live edits can also export immediately).
     * Protected with `requireAuthSession()` (`401` + `Cache-Control: no-store`).
     * Renders PDF server-side via `renderToBuffer(<AtsResumePdf data={cvData} />)` (or `renderAtsResumePdfBuffer(cvData)` helper).
     * Returns binary PDF (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename="GitFolio-CV-<sanitized-username>.pdf"`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`) and logs generation `latencyMs` & `sizeBytes` via `logger.info`.

3. 1-Page ATS PDF Template (`src/components/cv/AtsResumePdf.tsx`):
   - Built strictly with `@react-pdf/renderer` (`Document`, `Page size="A4"`, `View`, `Text`, `Link`, `StyleSheet`) using built-in `Helvetica` / `Helvetica-Bold` / `Courier` fonts.
   - Clean single-column ATS hierarchy matching `03_cv_builder/code.html`:
     * Centered Header: Full Name (uppercase bold), Headline, contact line (`email • githubUrl • linkedinUrl`).
     * Education section (if non-empty).
     * Technical Skills section (`Languages:`, `Frameworks:`, `DevOps & Databases:`).
     * Featured Projects section: ONLY projects with `visible === true`, sorted by `order` ascending (title + repo URL, tech stack line, bulleted highlights).
     * Experience section (if non-empty).
   - Export `renderAtsResumePdfBuffer(data: CvData): Promise<Buffer>` for clean reuse by the API route and Vitest/`pdftotext` verification.

4. Interactive Technical CV Builder Page (`src/app/dashboard/cv/page.tsx` & `src/components/cv/*`):
   - Server Component `src/app/dashboard/cv/page.tsx` checks `auth()` (`redirect("/")` if unauthenticated), calls `getOrHydrateUserPortfolio(session.user.id)`, and renders `<CvBuilderClient ... />`.
   - Follow Stitch `03_cv_builder/code.html` design tokens (`Tailwind` tokens + `lucide-react` icons — NO CDN Tailwind, NO `material-symbols-outlined`, NO duplicate sidebar):
     * **Top Action Bar:** `"Technical CV Builder"`, pill `"Auto-filled from N GitHub repos"`, live Save status (`Saved` / `Saving...` / `Unsaved changes` + explicit `"Save"` button + debounced auto-save via `PUT /api/portfolio`), `"Reset from AI"` button (`PUT /api/portfolio { resetFromAi: true }`), and `"Export ATS PDF"` primary button (calls `POST /api/portfolio/cv-pdf` and triggers browser `.pdf` download with loading state & error handling).
     * **2-Column Split-Pane (`xl:grid-cols-12`, 5 cols Form Editor / 7 cols Live A4 Preview):**
       - Left Editor collapsible `<details>` sections:
         1. **Personal Header** (Full Name, Headline, Email, GitHub URL, LinkedIn URL)
         2. **Aggregated Technical Skills** (Languages, Frameworks, DevOps & DB removable chips + category selector + `+ Add skill (press Enter)` input)
         3. **Featured GitHub Projects** (Editable title, tech stack tags, highlights textarea, **Toggle Visibility** eye icon, **Move Up / Move Down** buttons, provider badge `Analyzed via Gemini` / `Groq` / `Rule Fallback`, and inline **Re-analyze** button calling `POST /api/agent/analyze` with `forceRefresh: true` and updating that project's title/stack/highlights)
         4. **Education** (University/Institution, Major, GPA/Grad period + Add/Remove entry)
         5. **Experience** (Organization, Role, Period, Highlights + Add/Remove entry)
       - Right Live A4 Preview (`xl:col-span-7`): `"100% · 1 Page ATS Ready"` pill + live white A4 resume sheet reflecting every edit, skill add/remove, visibility toggle, and project reorder instantaneously.
       - If `analyzedRepoCount === 0`, show a helpful info banner linking back to `/dashboard` to analyze repositories while keeping manual CV editing and PDF export fully functional.

5. Unit, Integration & `pdftotext` Verification Tests (`tests/portfolio.service.test.ts`, `tests/portfolio.route.test.ts`, `tests/cv-pdf.test.ts`):
   - Achieve **>= 80% line coverage** on `src/services/portfolio.service.ts`, `src/app/api/portfolio/route.ts`, and `src/app/api/portfolio/cv-pdf/route.ts` (and overall >= 75% CI gate).
   - Cover:
     1. Skill deduplication (case-insensitive) & categorization, auto-aggregation from analyzed repos, preserving saved user edits on subsequent loads, and `resetFromAi: true` behavior.
     2. Project reordering (move up/down) & visibility toggling persistence + `DRAFT`/`PUBLISHED` `publishedAt` transitions.
     3. Security: `401` unauthenticated on `GET/PUT /api/portfolio` and `GET/POST /api/portfolio/cv-pdf`, `400` strict Zod validation on malformed/extra-field payloads, zero cross-user IDOR, `Cache-Control: no-store`.
     4. Real `@react-pdf/renderer` ATS PDF generation test across **3+ diverse sample profiles** verifying: `%PDF-` header, size `<= 500 KB`, render time `<= 3,000 ms`, hidden (`visible: false`) projects excluded from PDF text, AND real `pdftotext` CLI extraction verification confirming **100% text-selectable** output (gracefully skipping only if `pdftotext` binary is unavailable in minimal CI containers, while running and asserting full text extraction on this Linux host!).

6. Local Verification, Reports, Backlog Sync & Automated Pre-PR OpenCode QA Gate:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm test:coverage`
     * `pnpm build`
     * `gitleaks git .` & `gitleaks protect --staged`
   - Also run a real `pdftotext` CLI check on generated sample PDF(s) and record the exact file sizes (KB), generation times (ms), and `pdftotext` results in the Task Report.
   - Create `agent/task_reports/TASK-05_cv-builder-pdf.md` using `agent/TASK_REPORT_TEMPLATE.md` with THIS ENTIRE PROMPT pasted verbatim in Section 1 and real observed metrics.
   - Append the `TASK-05` row to `agent/AGENT_METRICS.csv` and update `agent/TASK_BACKLOG.md` (`TASK-05` status + `TASK-06` NEXT).
   - Commit cleanly on `feature/fr05-cv-builder-pdf` with atomic English Conventional Commits.
   - Trigger OpenCode Independent QA with **ZERO hints**:
     `opencode run --agent qa --auto "Run Independent QA for TASK-05 on current branch."`
   - If QA reports defects (`BUG-05-*`) or `FAIL (Blocked)` (max **2** automated fix loops per `agent/AGENTS.md` §5.6): fix defects, add regression tests, append `### Update #N (YYYY-MM-DD)` to `agent/task_reports/TASK-05_cv-builder-pdf.md`, update `agent/AGENT_METRICS.csv`, commit fixes, and re-trigger:
     `opencode run --agent qa --auto "Retest TASK-05 fixes and append Retest Update #N to TEST-TASK-05."`
   - If QA still fails after 2 loops, STOP and escalate to the human maintainer.
   - Once QA verdict is `PASS`, commit `tests/qa/task05.qa.test.ts`, `agent/test_reports/TEST-TASK-05_*.md`, `agent/test_reports/BUG_TRACKER.csv`, and `agent/test_reports/BUG_TRACKER.xlsx`, push `feature/fr05-cv-builder-pdf`, and open a Pull Request targeting `develop`.
```

### Prompt #2 (Follow-Up Fix #2 — BUG-05-07 & PR #15 Metadata Sync)
```text
[TASK-05 — Follow-Up Fix #2] Resolve Open QA Defect BUG-05-07, Trigger OpenCode QA Retest Update #2 & Sync PR #15 Metadata

Context & Branch:
Continue working directly on the existing branch `feature/fr05-cv-builder-pdf` (PR #15 targeting `develop`).
Read `agent/AGENTS.md` (Living Update Rule §5.5 & Dual-Agent QA Loop §5.6), `agent/test_reports/TEST-TASK-05_cv-builder-pdf.md` (`Retest Update #1` -> `BUG-05-07`), and `src/services/portfolio.service.ts` lines 778-876.

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*`.
- NEVER modify `prisma/schema.prisma`, `package.json`, or `tests/qa/task05.qa.test.ts` (OpenCode QA owns `tests/qa/task05.qa.test.ts` and will update `TC-05-51` during Retest Update #2).
- NEVER create a second report file — strictly append `### Update #2 (2026-12-09)` inside Section 6 of `agent/task_reports/TASK-05_cv-builder-pdf.md` with THIS PROMPT pasted verbatim in Section 1 (`### Prompt #2`).

Deliverables:

1. Fix `BUG-05-07` (Unconditional Ownership Enforcement in `src/services/portfolio.service.ts`):
   - In `updateUserPortfolio` (`src/services/portfolio.service.ts:816-831`), remove the conditional bypass (`const enforceOwnership = ...`) that allowed arbitrary unowned/ghost `repositoryId`s when `ownedRepoIds.size === 0 && existingCv.projects.length > 0`.
   - Always validate every `project.repositoryId` in `input.cvDataJson.projects` against an explicit `allowedRepoIds` set:
     * When `ownedRepoIds.size > 0`: ONLY `ownedRepoIds` are allowed.
     * When `ownedRepoIds.size === 0` (e.g., user has not re-synced repositories yet or repos are empty): ONLY previously saved project `repositoryId`s already present in `existingCv.projects` (when `parsedExistingCv.success`) are allowed — any newly injected/unknown/ghost `repositoryId` (such as `"repo_ghost_when_no_repos"` in `TC-05-51`) MUST throw `PortfolioValidationError` (`400`) without persisting.
   - Add a dedicated regression test in `tests/portfolio.service.test.ts` verifying BOTH:
     (a) When `repository.findMany` returns `[]` and saved CV has projects, editing/reordering those existing saved projects still succeeds;
     (b) Attempting to inject a brand-new ghost `repositoryId` (`"repo_ghost_when_no_repos"`) throws `PortfolioValidationError` and never calls `prisma.portfolio.update`.

2. Pre-Retest Local Verification & Task Report Update #2:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm vitest run --coverage --exclude tests/qa/task05.qa.test.ts` (Note: `TC-05-51` in `tests/qa/task05.qa.test.ts` currently asserts the old buggy behavior and will be updated by OpenCode QA in Step 3)
     * `pnpm build`
     * `gitleaks protect --staged --redact`
   - Update `agent/task_reports/TASK-05_cv-builder-pdf.md`:
     * Paste THIS ENTIRE PROMPT verbatim under Section 1 (`### Prompt #2`) and increment `Total Prompt Iterations` to `2`.
     * Append `### Update #2 (2026-12-09)` under Section 6 documenting the `BUG-05-07` fix, commit SHA, regression test, and verification results.
   - Commit the code fix + regression test + report update with atomic English Conventional Commits.

3. Trigger Independent OpenCode QA Retest Update #2 (Zero-Hint Rule):
   - Invoke OpenCode QA with ZERO hints:
     `opencode run --agent qa --auto "Retest TASK-05 fixes and append Retest Update #2 to TEST-TASK-05."`
   - Confirm QA verdict is `PASS`, `BUG-05-07` is `VERIFIED` (`0 OPEN` defects in `agent/test_reports/BUG_TRACKER.csv` & `BUG_TRACKER.xlsx`), and the FULL test suite `pnpm test:coverage` (including `tests/qa/task05.qa.test.ts`) passes 100% with exit code `0`.

4. Final PR #15 Metadata Synchronization & Push:
   - Update `PENDING` metadata fields to reflect PR #15 (First-Pass CI `PASS` in `2m13s`, run `48269006852`) across:
     * `agent/AGENT_METRICS.csv` (`TASK-05` row: `pr_number=PR #15`, `first_pass_ci=PASS`, `prompt_iterations=2`, updated test count, coverage %, and `7/7 bugs VERIFIED, 0 OPEN` note)
     * `agent/task_reports/TASK-05_cv-builder-pdf.md` (Metadata `Pull Request: PR #15`, Section 3 CI column `PASS`, `First-Pass CI Status: PASS`)
     * `agent/TASK_BACKLOG.md` (`TASK-05` row -> `DONE (PR #15 CI PASS 2m13s, QA PASS 7/7 VERIFIED, <tests>/<tests>)` and `### TASK-05` heading)
   - Run `pnpm lint && pnpm typecheck && pnpm test:coverage && gitleaks git . --redact` to confirm everything is green.
   - Commit the QA artifacts (`tests/qa/task05.qa.test.ts`, `agent/test_reports/TEST-TASK-05_cv-builder-pdf.md`, `agent/test_reports/BUG_TRACKER.csv`, `agent/test_reports/BUG_TRACKER.xlsx`) and synchronized metadata cleanly, then push to `origin/feature/fr05-cv-builder-pdf` to update PR #15.
```

* **Total Prompt Iterations:** `2`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/services/portfolio.service.ts` — Strict Zod CV/portfolio contracts (`cvDataSchema`, `portfolioUpdateInputSchema`), pure `deduplicateAndCategorizeSkills` & `aggregateCvFromRepositories`, DB hydration (`getOrHydrateUserPortfolio` preserving valid user edits & handling missing portfolio creation/P2002 slug collisions), and `updateUserPortfolio` (`resetFromAi` preserving Education/Experience, `DRAFT` <-> `PUBLISHED` `publishedAt` transitions & Diagram 5 Part B publish guard).
  * `src/components/cv/AtsResumePdf.tsx` — Offline-safe 1-page A4 ATS PDF renderer using `@react-pdf/renderer` built-in fonts (`Helvetica`, `Helvetica-Bold`, `Courier`), URL sanitization (`toSafeHttpUrl`), filename sanitization (`sanitizePdfFilename`), and `renderAtsResumePdfBuffer`.
  * `src/app/api/portfolio/route.ts` — Authenticated `GET`/`PUT /api/portfolio` endpoints with strict Zod validation, `Cache-Control: no-store`, and `400`/`401`/`404`/`500` error mapping.
  * `src/app/api/portfolio/cv-pdf/route.ts` — Authenticated Node.js runtime `GET`/`POST /api/portfolio/cv-pdf` streaming binary `application/pdf` with `Content-Disposition`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, and `logger.info` telemetry.
  * `src/components/cv/CvPreviewSheet.tsx` — Live A4 ATS resume preview sheet (`100% · 1 Page ATS Ready`) matching Stitch `03_cv_builder/code.html`.
  * `src/components/cv/CvBuilderClient.tsx` — Split-pane (`5/7` cols) interactive CV Builder with debounced auto-save + manual Save, Reset from AI, Export ATS PDF, skill chip management, project edit/reorder/visibility/inline Re-analyze (`POST /api/agent/analyze` + `QUOTA_UPDATED_EVENT`), and Education & Experience CRUD.
  * `src/app/dashboard/cv/page.tsx` — Authenticated Server Component hydrating initial CV data inside the shared `DashboardLayout` shell (no duplicate sidebar).
  * `tests/portfolio.service.test.ts`, `tests/portfolio.route.test.ts`, `tests/cv-pdf.test.ts` — 13 unit, API security, SSR, and real `@react-pdf/renderer` + `pdftotext` CLI extraction tests.
  * `agent/task_reports/TASK-05_cv-builder-pdf.md` — This task report.
* **Files Modified:**
  * `next.config.ts` — Added `serverExternalPackages: ["@react-pdf/renderer"]` for clean standalone Docker builds.
  * `agent/AGENT_METRICS.csv` & `agent/TASK_BACKLOG.md` — Appended `TASK-05` row and updated sprint roadmap (`TASK-05` in review, `TASK-06` next).
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** 100% aligned with `FR-05`, `NFR-01`, `NFR-04`, `NFR-06`, `DIAGRAM.md` Diagrams 2, 3, and 5 Part B, and Stitch `03_cv_builder/code.html`. Zero changes to `prisma/schema.prisma` or `package.json`; zero Puppeteer/Chromium or CDN font fetches; zero `FR-06`, `FR-07`, or `FUTURE_EXTENSIONS.md` items added.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0 errors, 0 warnings` (`next lint`) |
| `pnpm typecheck` | `PASS` | `PASS` | `0 errors` (`TypeScript 5.9.3 strict`) |
| `pnpm test:coverage` | `PASS` | `PASS` | `342/342 tests passed` (21 files: `284` unit + `58` QA); Overall: `95.44% Lines`; `portfolio.service.ts`: **`96.91%`**, `api/portfolio/route.ts`: **`100%`**, `api/portfolio/cv-pdf/route.ts`: **`94.28%`** |
| `pnpm build` | `PASS` | `PASS` | Next.js `15.5.29` production build compiled in `6.2s` (`/dashboard/cv`: `9.61 kB`) |
| `pdftotext` CLI (`Poppler 26.11.0`) | `PASS` | `N/A` | 3/3 sample PDFs + Vietnamese & 6-project profiles 100% text-selectable, 1 page each (`3.28–34.8 KB`, `50–421 ms`) — all well within `<= 500 KB` & `<= 3,000 ms` |
| `gitleaks` (`git .` & `protect --staged`) | `PASS` | `PASS` | `0 leaks found` across 77 commits and all staged files |
| `docker build` | `N/A` (no Dockerfile/dep changes) | `PASS` | Verified on PR #15 CI (`run 48269006852`, `2m13s`) |

* **First-Pass CI Status:** `PASS` *(PR #15 `Lint, Typecheck, Tests, Security & Docker Build` passed in `2m13s`, run `48269006852`)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):** `None` (0 lint errors, 0 TypeScript errors, 281/281 tests passed on first run).
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Using `@react-pdf/renderer` with built-in PDF standard fonts (`Helvetica`, `Helvetica-Bold`, `Courier`) plus `serverExternalPackages: ["@react-pdf/renderer"]` delivered ~`3.3–5.0 KB` 1-page ATS PDFs in `50–421 ms` with 100% `pdftotext` extractability and zero headless browser or CDN font dependencies.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO`
* **Staging Preview / `/api/health` Verified:** `NO`

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-09)
* **Trigger:** OpenCode Independent QA Run #1 (`FAIL (Blocked)` — `37/47` QA tests passed; 6 defects logged: `BUG-05-01` Medium, `BUG-05-02` Medium, `BUG-05-03` Low, `BUG-05-04` Low, `BUG-05-05` Low, `BUG-05-06` Low in `agent/test_reports/TEST-TASK-05_cv-builder-pdf.md` and `agent/test_reports/BUG_TRACKER.csv`).
* **Fix Commit SHA:** `5041a4e` (`fix(cv): resolve QA defects BUG-05-01 through BUG-05-06`)
* **Defects Resolved:**
  1. **`BUG-05-01` (Medium — `TC-05-40`):** Bundled local offline SIL-OFL Liberation TrueType fonts (`public/fonts/LiberationSans-Regular.ttf`, `LiberationSans-Bold.ttf`, `LiberationMono-Regular.ttf` — copied automatically into Docker `runner` via `COPY /app/public ./public`, zero CDN/network fetches) and registered them in `src/components/cv/AtsResumePdf.tsx` with mid-word hyphenation disabled and built-in Helvetica/Courier fallback. Verified Vietnamese diacritics (`NGUYỄN`, `Đại học Công nghệ Thông tin`, `Kỹ thuật`) extract 100% accurately via `pdftotext` (`~34 KB`, `< 100 ms`).
  2. **`BUG-05-02` (Medium — `TC-05-46`):** Added matching React `maxLength` guards across all inputs/textareas in `src/components/cv/CvBuilderClient.tsx` (`fullName: 120`, `headline/email/institution: 180`, `githubUrl/linkedinUrl: 300`, `title/major/organization/role: 160`, `periodOrGpa/period: 120`, `skill/tag: 60`, highlights `<textarea maxLength={320}>`), clamped per-bullet lengths (`<= 320`) in `parseHighlightsTextarea` and inline Re-analyze handlers, and surfaced Zod `issues` from API `400` responses in the error banner.
  3. **`BUG-05-03` (Low — `TC-05-06`, `TC-05-07`, `TC-05-18`, `TC-05-44`):** Added `.superRefine` uniqueness validation for `projects[].repositoryId`, `education[].id`, and `experience[].id` in `cvDataSchema`; added defensive ID deduplication in `normalizeCvData`; enforced repository ownership verification in `updateUserPortfolio` rejecting unowned `repositoryId`s with `PortfolioValidationError` (`400`).
  4. **`BUG-05-04` (Low — `TC-05-05`):** Enforced global cross-category case-insensitive skill deduplication in `normalizeCvData` (`src/services/portfolio.service.ts`) and in `handleAddSkill` (`CvBuilderClient.tsx`).
  5. **`BUG-05-05` (Low — `TC-05-08`):** Added strict optional email (`isValidOptionalEmail`) and optional HTTP(S)/bare-domain URL (`isValidOptionalHttpUrl`) validation on `header.email`, `header.githubUrl`, `header.linkedinUrl`, and `projects[].repoUrl` in `cvDataSchema` (rejecting `not-an-email`, `javascript:`, `ftp:`, etc., while permitting empty draft strings).
  6. **`BUG-05-06` (Low — `TC-05-41`, `TC-05-42`):** Added 3-tier 1-page adaptive density & ATS line budgeting (`buildOnePageFitPlan`) in `src/components/cv/AtsResumePdf.tsx` so realistic 6-project CVs and dense maximal payloads fit cleanly on 1 A4 page (`<= 500 KB`), and updated `CvPreviewSheet.tsx` to display `"100% · 1 Page ATS Auto-Fit"` for dense layouts.
* **Regression Tests Added:** Expanded `tests/portfolio.service.test.ts` and `tests/cv-pdf.test.ts` covering all 6 defects.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm vitest run --coverage --exclude tests/qa/task05.qa.test.ts`: `PASS` (`283/283` passed across 20 files); Overall `95.24%` Lines (`portfolio.service.ts`: **`95.15%`**, `api/portfolio/route.ts`: **`100%`**, `api/portfolio/cv-pdf/route.ts`: **`94.28%`**)
  * `pnpm build`: `PASS` (`10.6s`, `/dashboard/cv`: `9.61 kB`)
  * `gitleaks protect --staged --redact`: `PASS` (`0 leaks found`)
* **Next Action:** Trigger OpenCode Independent QA Retest Update #1.

### Update #2 (2026-12-09)
* **Trigger:** Follow-up hardening for non-blocking `Low` QA defect `BUG-05-07` (`TC-05-51` in `TEST-TASK-05_cv-builder-pdf.md` Retest Update #1) to achieve zero open defects (`7/7 VERIFIED`) prior to merging PR #15.
* **Fix Commit SHA:** `ae46bbc` (`fix(portfolio): enforce unconditional repository ownership in updateUserPortfolio`)
* **Defect Resolved:**
  * **`BUG-05-07` (Low — `TC-05-51`):** Replaced the conditional `enforceOwnership` bypass in `updateUserPortfolio` (`src/services/portfolio.service.ts`) with an unconditional explicit `allowedRepoIds` check: when `ownedRepoIds.size > 0`, only synced owned `repositoryId`s are allowed; when `ownedRepoIds.size === 0`, only previously saved project `repositoryId`s already present in `existingCv.projects` (when `parsedExistingCv.success`) are allowed — any newly injected/ghost `repositoryId` throws `PortfolioValidationError` (`400`) without calling `prisma.portfolio.update`.
* **Regression Tests Added:** Added dedicated test in `tests/portfolio.service.test.ts` verifying both (a) editing/reordering existing saved projects succeeds when `repository.findMany` returns `[]` and (b) injecting a brand-new ghost `repositoryId` (`"repo_ghost_when_no_repos"`) throws `PortfolioValidationError` without persisting.
* **Pre-Retest Verification Results:**
  * `pnpm lint`: `PASS` (`0 errors, 0 warnings`)
  * `pnpm typecheck`: `PASS` (`0 errors`)
  * `pnpm vitest run --coverage --exclude tests/qa/task05.qa.test.ts`: `PASS` (`284/284` passed across 20 files); Overall `95.24%` Lines (`portfolio.service.ts`: **`95.15%`**, `api/portfolio/route.ts`: **`100%`**, `api/portfolio/cv-pdf/route.ts`: **`94.28%`**)
  * `pnpm build`: `PASS` (`6.2s`, `/dashboard/cv`: `9.61 kB`)
  * `gitleaks protect --staged --redact`: `PASS` (`0 leaks found`)
* **Next Action:** Trigger OpenCode Independent QA Retest Update #2 (Zero-Hint Rule).
* **OpenCode QA Retest Update #2 Outcome:** `PASS (Ready to Merge)` — `BUG-05-07` `VERIFIED` (`7/7` TASK-05 defects `VERIFIED`, `0 OPEN` in `BUG_TRACKER.csv`/`BUG_TRACKER.xlsx`); full suite **`342/342`** (`284` unit + `58` QA, **`95.44%`** lines).

