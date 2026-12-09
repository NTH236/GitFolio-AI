# Task Report: TASK-07 — Public Portfolio Editor, Dual-Theme SSR Page (/u/[username]) & Public CV PDF Download

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-07` |
| **Date Completed** | `2026-12-09` |
| **Related Requirements** | `FR-07`, `NFR-01`, `NFR-04`, `NFR-06` |
| **Task Category** | `UI/CRUD` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/fr07-public-portfolio` |
| **Pull Request** | `PR #17` (Target: `develop`; First-Pass CI `PASS` in `2m16s`, run `48294922449`; Milestone tag `v0.9.0` upon merge) |
| **Commit SHAs** | `b464020`, `ebd0640`, `0599d3d`, `1004582`, `bc8ec7c`, `14da0df` |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
[TASK-07] Implement Public Portfolio Editor (/dashboard/portfolio), Dual-Theme SSR Public Page (/u/[username]) & Public CV PDF Download (FR-07 — Milestone v0.9.0)

Role & Mandatory Context:
You are the Coding Agent working in `/home/alpha/My_Projects/DoAn`.
Before writing or modifying ANY file, you MUST read these authoritative files in order:
1. `agent/AGENTS.md` (especially Section 2 Canonical Paths, Section 3 API Contracts, Section 4 Rules, Section 5 Automated OpenCode QA Trigger + Living Update Rule, and Section 6 Watchlist)
2. `agent/TASK_BACKLOG.md` (`TASK-07` scope, deliverables & pass criteria; Milestone `v0.9.0` due upon merge)
3. `doc/en/SRS.md` (`FR-07`, `NFR-01`, `NFR-04`, `NFR-06`)
4. `doc/en/DIAGRAM.md` (Diagrams 2, 3, and 5 Part B Portfolio State Machine: `DRAFT` -> `PUBLISHED` -> `DRAFT`)
5. `agent/ui_references/INDEX.md` and ALL 3 Stitch UI references for `TASK-07`:
   - `agent/ui_references/stitch_ui_stitch_design_system/05_portfolio_editor/code.html`
   - `agent/ui_references/stitch_ui_stitch_design_system/06a_public_portfolio_light/code.html`
   - `agent/ui_references/stitch_ui_stitch_design_system/06b_public_portfolio_dark/code.html`
6. Existing code: `prisma/schema.prisma`, `package.json`, `src/middleware.ts`, `src/services/portfolio.service.ts`, `src/app/api/portfolio/route.ts`, `src/app/api/portfolio/cv-pdf/route.ts`, `src/components/cv/AtsResumePdf.tsx`, `src/app/dashboard/layout.tsx`, `src/components/dashboard/DashboardSidebarNav.tsx`.

Hard Guardrails:
- NEVER read, inspect, or print `.env` or `.env.*` (only reference `.env.example`).
- NEVER modify `prisma/schema.prisma` or `package.json` (zero schema drift, zero unapproved packages).
- NEVER break ANY existing `TASK-05` tests (`tests/portfolio.service.test.ts`, `tests/portfolio.route.test.ts`, `tests/qa/task05.qa.test.ts`, especially `TC-05-09` and `TC-05-27` strict schema checks).
- NEVER duplicate the 240px left sidebar inside `/dashboard/portfolio/page.tsx` — it is ALREADY rendered by `src/app/dashboard/layout.tsx`.
- Scope is strictly `TASK-07` (`FR-07`): DO NOT build `TASK-08` (Production CD / Sentry / UptimeRobot), `TASK-09` (15-repo benchmark), or any `FUTURE_EXTENSIONS.md` items (e.g., analytics tracking `EXT-07`, custom domains or extra themes `EXT-08`).
- NEVER expose `accessToken`, internal DB `userId` / `githubId`, `DRAFT` portfolio data, or hidden (`visible: false`) projects on `/u/[username]` or its public PDF endpoint.
- In unit tests, NEVER write literal secret patterns (`AIza...`, `gsk_...`, `ghp_...`) as single string literals; NEVER run `gitleaks --no-git` locally (use `gitleaks git . --redact` and `gitleaks protect --staged --redact`).

Deliverables (Execute on a new GitFlow branch `feature/fr07-public-portfolio` branched from `develop`):

1. Extend Portfolio Service for Public SSR & Editor Settings (`src/services/portfolio.service.ts` + pure client-safe types/helpers if needed):
   - Keep 100% backward compatibility with all existing `TASK-05` `cvDataSchema` & `portfolioUpdateInputSchema` contracts:
     * Extend `portfolioUpdateInputSchema` with optional top-level fields:
       - `bio: z.string().trim().max(500).optional()` (persisted to `users.bio`, preserving existing bio when omitted)
       - `showCvDownload: z.boolean().optional()` (persisted cleanly inside `users.socialLinksJson` alongside any existing keys, defaulting to `true` when absent — zero schema changes!)
     * Update `getOrHydrateUserPortfolio(userId)` & `updateUserPortfolio(userId, input)` to return a clean `profile` object (`{ username, displayName, avatarUrl, bio, showCvDownload }`) in addition to existing `{ portfolio, cvData, analyzedRepoCount, isAutoHydrated }`, plus project repo metadata map (`stars`, `primaryLanguage`, `description`) so the Editor Live Preview matches the real public `/u/[username]` page 1:1.
     * Implement `getPublicPortfolioByUsername(username: string): Promise<PublicPortfolioData | null>`:
       - Trims and validates `username` (returns `null` if blank or > 100 chars).
       - Queries `prisma.portfolio.findFirst` matching `slug` (case-insensitive `mode: "insensitive"`) OR `user.username` (case-insensitive) WITH `status: "PUBLISHED"` (strictly returning `null` whenever absent OR `status !== "PUBLISHED"` — NEVER leaks `DRAFT` portfolios!).
       - Loads hydrated/normalized `CvData`, enriches ONLY `visible === true` projects (sorted by `order` asc) with synced `stars`, `primaryLanguage`, and `oneLineSummary`/description from user's repositories, and strips all private/internal fields (`userId`, `githubId`, hidden projects, raw email if blank).
       - Sanitizes external profile & project URLs (`http:`, `https:`, `mailto:` only; block `javascript:`, `data:`, `vbscript:`, `//`) so public SSR rendering is 100% XSS-safe.

2. Public Read-Only CV PDF Endpoint (`src/app/u/[username]/cv.pdf/route.ts` or `src/app/api/public/portfolio/[username]/cv-pdf/route.ts` — prefer `src/app/u/[username]/cv.pdf/route.ts` so the public download URL is cleanly `/u/${slug}/cv.pdf` and works for anonymous visitors without hitting `/dashboard` auth middleware!):
   - Remember Next.js 15 async route params: `context: { params: Promise<{ username: string }> }`.
   - Export `export const runtime = "nodejs";` and `export const dynamic = "force-dynamic";`.
   - Calls `getPublicPortfolioByUsername(username)`:
     * If `null` (not found or `DRAFT`) OR `!publicData.showCvDownload`: return `404` JSON `{ error: "Portfolio CV not found." }` with `Cache-Control: no-store`.
     * Otherwise renders the 1-page ATS PDF via `renderAtsResumePdfBuffer(publicData.cvData)` (filtering/preserving only visible projects as `AtsResumePdf` already does) and returns `200` binary `application/pdf` with `Content-Disposition: attachment; filename="GitFolio-CV-<sanitized-username>.pdf"`, `Content-Length`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.

3. Reusable Dual-Theme Public Portfolio Components (`src/components/portfolio/`):
   - Define a shared `PublicPortfolioViewModel` prop interface used by BOTH `/u/[username]` (full-page SSR) and `/dashboard/portfolio` (live preview canvas with optional `embedded?: boolean` prop so embedded preview doesn't force `min-h-screen` or break mobile `375px` frame width).
   - `src/components/portfolio/MinimalLightTheme.tsx` (matching Stitch `06a_public_portfolio_light/code.html` — Tailwind tokens + `lucide-react` icons, NO CDN Tailwind, NO `material-symbols-outlined`):
     * Light canvas (`bg-light-surface text-light-on-surface`), max-w-`[960px]`, clean hero with avatar (or initials fallback if `avatarUrl` absent), Display Name, Headline, Bio, safe icon links (GitHub, LinkedIn, Email `mailto:`), and conditional `"Download CV (PDF)"` link (`/u/${slug}/cv.pdf`) when `showCvDownload` is enabled.
     * `"Verified from GitHub Repositories"` tech stack bar (deduplicated stack pills).
     * `"Featured Projects"` 2-col responsive grid (`grid-cols-1 md:grid-cols-2`) showing ONLY visible projects: title, `primaryLanguage · ★ stars`, concise summary/highlights, tech stack chips, safe external `"View on GitHub"` link (`target="_blank" rel="noopener noreferrer"`).
     * Minimal footer (`"Generated & verified via GitFolio AI"` + `minimal-light` pill).
     * Zero horizontal overflow at `375px` (`min-w-0`, `break-words`, `overflow-x-hidden`).
   - `src/components/portfolio/DeveloperDarkTheme.tsx` (matching Stitch `06b_public_portfolio_dark/code.html` — Tailwind dark tokens `#0B1120` / `#111827` / `#38BDF8` / `#6366F1` + `lucide-react` icons):
     * Terminal-inspired top header bar (`~/u/${slug}` + conditional `"Download CV (PDF)"` link button).
     * Dark Hero Identity Card (`bg-dark-surface border-dark-outline rounded-lg`, electric-indigo avatar ring, `"Open to Internship / Fresher Roles"` status pill, `> ${headline}` monospace subtitle, bio, safe GitHub/LinkedIn/Email icon links).
     * `"Verified Tech Stack Matrix"` 3-column grid (`Languages` / `Frameworks` / `DevOps & DB`, graceful when any bucket is empty).
     * `"Featured Projects Showcase"` 2-column interactive dark cards (`hover:border-electric-indigo`, monospace repo name/title, cyan star count, summary & highlights, stack chips, `"Source Code"` external link).
     * Subtle dark footer (`"Built with GitFolio AI · Grounded in GitHub"` + `developer-dark`).
     * Zero horizontal overflow at `375px`.

4. Public SSR Portfolio Page (`src/app/u/[username]/page.tsx`):
   - `export const dynamic = "force-dynamic";` (ensures `DRAFT` <-> `PUBLISHED` toggle takes effect immediately on SSR).
   - `generateMetadata({ params })`:
     * Calls `getPublicPortfolioByUsername(username)`.
     * If `null` (absent or `DRAFT`), returns `{ title: "Portfolio Not Found — GitFolio AI", robots: { index: false, follow: false } }`.
     * If `PUBLISHED`, returns full SEO & OpenGraph metadata: `title`, `description`, `openGraph: { title, description, type: "profile", url, images }` (safe HTTPS avatar URL only), and `twitter: { card: "summary", title, description }`.
   - Page component:
     * Calls `getPublicPortfolioByUsername(username)`; if `null`, calls Next.js `notFound()` (guaranteed HTTP `404` when `DRAFT` or nonexistent!).
     * Renders `<DeveloperDarkTheme ... />` when `theme === "DEVELOPER_DARK"`, else `<MinimalLightTheme ... />`.

5. Interactive Portfolio Editor Page (`src/app/dashboard/portfolio/page.tsx` & `src/components/portfolio/PortfolioEditorClient.tsx`):
   - Server Component `src/app/dashboard/portfolio/page.tsx`: checks `auth()` (`redirect("/")` if unauthenticated), calls `getOrHydrateUserPortfolio(session.user.id)`, resolves public base URL cleanly from `NEXT_PUBLIC_APP_URL` (falling back to relative `/u/${slug}`), and renders `<PortfolioEditorClient ... />` inside shared `DashboardLayout` (NO duplicate sidebar).
   - Follow Stitch `05_portfolio_editor/code.html` layout & design tokens:
     * **Top Publishing Bar:**
       - `"Public Portfolio Editor"` heading + public URL pill (`/u/${slug}`) with **Copy URL** (`navigator.clipboard.writeText` + `"Copied!"` state) and **Open Public Page** link (`target="_blank" rel="noopener noreferrer"`, enabled when `PUBLISHED`).
       - Live Status Badge (`Published` emerald / `Draft` neutral) + accessible `role="switch"` **Publish Toggle** (`DRAFT` <-> `PUBLISHED`) persisting via `PUT /api/portfolio` (if publishing fails with `400` because 0 visible projects exist, cleanly revert switch state and show clear actionable error banner guiding user to enable a project or analyze repos on `/dashboard`!).
       - **`Save Changes`** primary button (`PUT /api/portfolio` saving `theme`, `status`, `bio`, `showCvDownload`, and `cvDataJson` with `Saved` / `Saving...` / `Unsaved changes` state).
     * **Split Layout (`xl:grid-cols-12`, 5 cols Left Config / 7 cols Right Live Preview):**
       - **Left Config Panel:**
         1. **Theme Selection:** 2 interactive visual theme cards (`Minimal Light` & `Developer Dark`, keyboard accessible `<button>`, active ring + `"Active"` badge) updating preview instantaneously.
         2. **Profile Bio & Links:** Headline (`maxLength={180}`), Bio (`maxLength={500}`), LinkedIn / Website (`maxLength={300}`), and `"Show 'Download CV (PDF)' button on public page"` checkbox (`showCvDownload`).
         3. **Visible Projects:** Project list with **Move Up**, **Move Down**, and **Show/Hide checkbox** (persisted via `cvDataJson.projects` order & `visible` flag; clean empty state linking to `/dashboard` if 0 projects).
       - **Right Live Preview Canvas:**
         * Preview toolbar with **Desktop (`1280px`)** / **Mobile (`375px`)** viewport switcher buttons + mock browser URL bar (`.../u/${slug}`).
         * Embedded browser frame rendering the REAL `<MinimalLightTheme embedded />` or `<DeveloperDarkTheme embedded />` live on every edit, constrained cleanly to `max-w-[375px] mx-auto` when Mobile preview is selected!

6. Comprehensive Unit, Integration, Visibility & SSR Tests (`tests/portfolio-visibility.test.ts`):
   - Achieve **>= 80% line coverage** on all new/updated `TASK-07` service & route code (and overall >= 75% CI gate).
   - Explicitly test:
     1. **Visibility & State Machine (`DIAGRAM.md` Diagram 5 Part B):** `DRAFT` portfolio returns `null` from `getPublicPortfolioByUsername` -> `/u/[username]` calls `notFound()` (`404`) and `/u/[username]/cv.pdf` returns `404` (`Cache-Control: no-store`); `PUBLISHED` portfolio returns `200` on `/u/[username]` and streams a valid `%PDF-` on `/u/[username]/cv.pdf` (and `404` when `showCvDownload: false`).
     2. **OpenGraph Metadata:** `generateMetadata` returns `noindex` for `DRAFT`/missing portfolios and full `openGraph` (`title`, `description`, `type: "profile"`) for `PUBLISHED` portfolios.
     3. **Dual Themes & Security:** SSR tests for `MinimalLightTheme`, `DeveloperDarkTheme`, and `PortfolioEditorClient` confirming hidden (`visible: false`) projects never appear on public themes, `javascript:`/`data:` URLs are stripped/neutralized, no internal `userId`/`accessToken` leaked, Desktop/Mobile viewport classes & zero `<aside>` duplicate sidebar or CDN/material-symbols.
     4. **Editor Persistence (`PUT /api/portfolio`):** Saving `bio`, `showCvDownload`, `theme` (`MINIMAL_LIGHT` <-> `DEVELOPER_DARK`), `status` (`DRAFT` <-> `PUBLISHED`), project reorder/visibility, and `400` publish guard when 0 visible projects exist — while confirming 100% of existing `TASK-05` tests (`tests/qa/task05.qa.test.ts` etc.) remain green.

7. Local Verification, Reports, Backlog Sync & Automated Pre-PR OpenCode QA Gate:
   - Run and confirm exit code `0` for:
     * `pnpm lint`
     * `pnpm typecheck`
     * `pnpm test:coverage`
     * `pnpm build`
     * `gitleaks git . --redact` & `gitleaks protect --staged --redact`
   - Create `agent/task_reports/TASK-07_public-portfolio.md` using `agent/TASK_REPORT_TEMPLATE.md` with THIS ENTIRE PROMPT pasted verbatim in Section 1 and real observed metrics.
   - Append the `TASK-07` row to `agent/AGENT_METRICS.csv` and update `agent/TASK_BACKLOG.md` (`TASK-07` status noting Milestone tag `v0.9.0` due upon merge + `TASK-08` NEXT).
   - Commit cleanly on `feature/fr07-public-portfolio` with atomic English Conventional Commits.
   - Trigger OpenCode Independent QA with **ZERO hints**:
     `opencode run --agent qa --auto "Run Independent QA for TASK-07 on current branch."`
   - If QA reports ANY defects (`BUG-07-*`, including Low defects!) or `FAIL (Blocked)` (max **2** automated fix loops per `agent/AGENTS.md` §5.6): fix ALL defects, add regression tests, append `### Update #N (YYYY-MM-DD)` to `agent/task_reports/TASK-07_public-portfolio.md`, update `agent/AGENT_METRICS.csv`, commit fixes, and re-trigger:
     `opencode run --agent qa --auto "Retest TASK-07 fixes and append Retest Update #N to TEST-TASK-07."`
   - If QA still fails after 2 loops, STOP and escalate to the human maintainer.
   - Once QA verdict is `PASS` with `0 OPEN` defects, commit `tests/qa/task07.qa.test.ts`, `agent/test_reports/TEST-TASK-07_*.md`, `agent/test_reports/BUG_TRACKER.csv`, and `agent/test_reports/BUG_TRACKER.xlsx`, push `feature/fr07-public-portfolio`, and open a Pull Request targeting `develop`.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/components/portfolio/portfolio-view.ts` — Client-safe `PublicPortfolioViewModel` contract, strict XSS-safe URL/avatar/email sanitizers, initials & flat verified skills helpers, and `buildPublicPortfolioViewModel` shared 1:1 between `/u/[username]` SSR and `/dashboard/portfolio` live preview.
  * `src/components/portfolio/MinimalLightTheme.tsx` — Stitch `06a_public_portfolio_light` dual-purpose theme component (full-page SSR & embedded editor preview with `forceSingleColumn` mobile support and defense-in-depth URL sanitization).
  * `src/components/portfolio/DeveloperDarkTheme.tsx` — Stitch `06b_public_portfolio_dark` dark terminal/indigo theme component with 3-column Verified Tech Stack Matrix, featured projects showcase, and mobile 375px overflow safety.
  * `src/app/u/[username]/cv.pdf/route.ts` — Public read-only Node.js PDF endpoint (`GET /u/[username]/cv.pdf`) enforcing `PUBLISHED` + `showCvDownload` visibility (`404` + `Cache-Control: no-store` when hidden/draft) and streaming ATS PDF with `Content-Disposition` sanitization & `X-Content-Type-Options: nosniff`.
  * `src/app/u/[username]/page.tsx` — Dynamic SSR public portfolio route with `generateMetadata` (OpenGraph `profile`, safe HTTPS avatar, Twitter card; `noindex` on `DRAFT`/missing) and `notFound()` guard on `DRAFT`/absent portfolios.
  * `src/components/portfolio/PortfolioEditorClient.tsx` — Interactive Stitch `05_portfolio_editor` workbench with top publishing bar, accessible `role="switch"` `DRAFT` ↔ `PUBLISHED` toggle (reverting cleanly on `400` publish guard), theme switcher cards, Bio/Links/`showCvDownload` settings, project reorder & visibility controls, and Desktop (`1280px`) / Mobile (`375px`) live preview canvas.
  * `src/app/dashboard/portfolio/page.tsx` — Authenticated Server Component loading user portfolio/profile/repo metadata inside shared `DashboardLayout` (zero duplicate sidebar).
  * `tests/portfolio-visibility.test.ts` — Comprehensive unit, integration, `pdftotext`, visibility state-machine, OpenGraph metadata, XSS, and SSR tests.
* **Files Modified:**
  * `src/services/portfolio.service.ts` — Extended `portfolioUpdateInputSchema` with `bio` (`<=500`) & `showCvDownload` (persisted cleanly in `users.bio` & `users.socialLinksJson` only when provided, keeping 100% backward compatibility with `TASK-05` tests), returned `profile` & `projectRepoMeta` from `getOrHydrateUserPortfolio` / `updateUserPortfolio`, and implemented privacy-stripped `getPublicPortfolioByUsername`.
  * `vitest.config.ts` — Added `src/app/u/**/route.ts` to coverage `include` so `/u/[username]/cv.pdf` is tracked directly in CI coverage reports.
  * `agent/AGENT_METRICS.csv` & `agent/TASK_BACKLOG.md` — Logged `TASK-07` metrics and milestone `v0.9.0` status.
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** Matches `FR-07`, `NFR-01`, `NFR-04`, `NFR-06`, and `DIAGRAM.md` Diagram 5 Part B (`DRAFT` ↔ `PUBLISHED` state transitions with `>= 1` visible project & valid slug guard). Zero edits to `prisma/schema.prisma` or `package.json`; zero `FUTURE_EXTENSIONS.md` items (`EXT-07` analytics, `EXT-08` custom domains/extra themes) introduced.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0` ESLint errors, `0` warnings |
| `pnpm typecheck` | `PASS` | `PASS` | `0` TypeScript strict errors on first pass |
| `pnpm test --coverage` | `PASS` | `PASS` | `441/441` tests (`26` files), Overall Coverage: `96.06%` Lines (`portfolio.service.ts`: `97.52%`, `api/portfolio/route.ts`: `100%`, `u/[username]/cv.pdf/route.ts`: `100%`) |
| `pnpm build` | `PASS` | `PASS` | Clean standalone build (`/dashboard/portfolio` `9.59 kB`, `/u/[username]` `1.81 kB`, `/u/[username]/cv.pdf` `143 B`) |
| `gitleaks` | `PASS` | `PASS` | `0` secrets across `97` commits (`gitleaks git . --redact`) |
| `docker build` | `PASS` | `PASS` | Verified on PR #17 CI (`Lint, Typecheck, Tests, Security & Docker Build` in `2m16s`, run `48294922449`) |

* **First-Pass CI Status:** `PASS` *(PR #17 passed all CI gates on first run in `2m16s`)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):** Initial test run caught 1 fixture bug in `tests/portfolio-visibility.test.ts` (`makeRepoRows()` supplied 1 `cvHighlights` bullet instead of `MIN_CV_HIGHLIGHTS = 3` required by `analysisResultSchema`). Fixed immediately; all `398/398` tests passed (`0` lint/TS errors).
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Sharing a pure, client-safe `buildPublicPortfolioViewModel` projection + dual-theme components (`MinimalLightTheme`, `DeveloperDarkTheme`) between `/u/[username]` SSR and `/dashboard/portfolio` live preview guarantees 1:1 visual parity while keeping Prisma strictly server-side and enforcing defense-in-depth URL sanitization at both service and component boundaries.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO` *(pending OpenCode QA & PR review; Milestone `v0.9.0` due upon merge)*
* **Staging Preview / `/api/health` Verified:** `NO` *(automatic Staging CD runs on merge to `develop`)*

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-09) — Resolve Independent QA Low Defects (`BUG-07-01`, `BUG-07-02`, `BUG-07-03`)
* **Branch / PR:** `feature/fr07-public-portfolio` → Target `develop`
* **Trigger:** Independent OpenCode QA Run #1 (`agent/test_reports/TEST-TASK-07_public-portfolio.md`) logged 3 Low defects (`BUG-07-01`, `BUG-07-02`, `BUG-07-03`); resolved proactively per `TASK-07` zero-open-defect gate before opening PR.
* **Issues / Risks Addressed:**
  * `BUG-07-01` (`src/services/portfolio.service.ts`): `getPublicPortfolioByUsername` threw an unclassified `TypeError` when called at runtime with a non-string input (`null`/`undefined`/number) instead of returning `null`. Added `if (typeof rawUsername !== "string") return null;` before trimming.
  * `BUG-07-02` (`src/services/portfolio.service.ts`): `updateUserPortfolio` validated only `bio`/`showCvDownload` when invoked directly outside the HTTP route, allowing invalid `theme`/`status` enums or crashing with raw `TypeError` on malformed `cvDataJson`. Added full `portfolioUpdateInputSchema.safeParse(input)` validation at function entry before any DB read/write, throwing typed `PortfolioValidationError` (`400`).
  * `BUG-07-03` (`src/components/portfolio/PortfolioEditorClient.tsx`): `persistPortfolio` discarded the per-field `issues[]` array from HTTP `400` responses, showing only a generic error banner on invalid fields (such as LinkedIn URL). Added exported `formatPortfolioSaveError(payload)` helper surfacing exact `path: message` issues in the editor error banner.
* **Changes Applied & Commit SHAs:**
  * `14da0df` (`fix(portfolio): resolve QA defects BUG-07-01, BUG-07-02 and BUG-07-03`): updated `src/services/portfolio.service.ts`, `src/components/portfolio/PortfolioEditorClient.tsx`, and added regression tests in `tests/portfolio-visibility.test.ts`.
* **Re-Verification Results (Pre-Retest):**
  * `pnpm lint`: `PASS` (`0` errors, `0` warnings) | `pnpm typecheck`: `PASS` (`0` errors) | `pnpm vitest run --coverage --exclude tests/qa/task07.qa.test.ts`: `PASS (400/400, portfolio.service.ts 97.52%, api/portfolio 100%, u/[username]/cv.pdf 100%)` | `pnpm build`: `PASS` (`11.4s`) | `gitleaks protect --staged --redact`: `PASS` (`0` leaks)

