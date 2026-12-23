# Task Report: EXT-UX (v1.1.0) — User-Driven UX Polish, Onboarding Stepper, Portfolio Publish Affordance & Live Feedback Bugfixes

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `EXT-UX` |
| **Date Completed** | `2026-12-24` |
| **Related Requirements** | `FR-02`, `FR-03`, `FR-04`, `FR-05`, `FR-06`, `FR-07`, `NFR-05`, `NFR-06` (`v1.1.0` Post-MVP Extension) |
| **Task Category** | `UI/UX` / `Fallback/Logic` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/ext-ux-onboarding-fixes` |
| **Pull Request** | `PR #26` (Merged `9e8b3b9` to `develop`; First-Pass CI `PASS` in `2m28s`, run `51418459201`) + Follow-up Polish `PR #27` |
| **Commit SHAs** | `1a7937e`, `d8a3d32`, `262622a`, `cd7a4af`, `7455ef5`, `fe59581`, `c57aa2d` |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
# EXT-UX (v1.1.0) — User-Driven UX Polish, Onboarding Stepper, Portfolio Publish Affordance & Live Feedback Bugfixes

## Context & Current Branch
- Repository: `/home/alpha/My_Projects/DoAn` — ALREADY checked out on branch **`feature/ext-ux-onboarding-fixes`** (contains commit `1a7937e` with `v1.1.0` rules in `agent/AGENTS.md` §7, `agent/QA_AGENT.md` §4, `.opencode/agents/qa.md`, and `agent/TASK_BACKLOG.md` §3).
- Do NOT create a new branch; work directly on `feature/ext-ux-onboarding-fixes` and open PR targeting `develop` when finished.

## Strict Constraints (DO NOT VIOLATE)
1. **Frozen `v1.0.0` Reports & Zero Breaking Changes:**
   - **NEVER** edit frozen `v1.0.0` reports (`agent/task_reports/TASK-00..09*.md`, `agent/test_reports/TEST-TASK-01..09*.md`, `doc/en/EVALUATION_REPORT.md`, `doc/vi/EVALUATION_REPORT.md`).
   - **NEVER** modify `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, or `.github/workflows/*`.
   - Keep `cvSkillsSchema` backward-compatible (`{ languages, frameworks, devopsAndDb }`) so existing Neon Production `cvDataJson` records and all existing `539` Vitest tests continue passing without migration errors.
   - Preserve key accessibility/E2E selectors (`role="switch"` with `aria-label="Publish public portfolio"`, `data-testid="portfolio-status-badge"`, `aria-label="Open public portfolio in new tab"`, `data-portfolio-theme`, etc.) so `tests/e2e/*` and existing QA tests do NOT regress.
2. **Security & Privacy:** NEVER read `.env`; NEVER run `gitleaks --no-git` (always use `gitleaks git . --redact` and `gitleaks protect --staged --redact`).
3. **Zero Open Defects Gate:** Invoke OpenCode Independent QA (`qa` agent) following `agent/QA_AGENT.md` §4 (`tests/qa/v1.1/ext-ux.qa.test.ts`, `agent/test_reports/v1.1-extensions/TEST-EXT-UX_onboarding-and-user-fixes.md`, `BUG_TRACKER.csv` with `task_id=Ext-UX`). Fix **ALL** defects (including `Low`) and retest until **`0 OPEN`** bugs remain before opening PR.
4. **Language:** All code, UI labels (English for `EXT-UX`; Vietnamese localization comes in `EXT-04`), commits (Conventional Commits 1.0.0), PR text, and reports must be in **English**.

---

## Deliverables

### 1. Unified Meaningful Brand Logo (`src/components/ui/BrandLogo.tsx`, `src/app/icon.svg`, `src/app/page.tsx`, `src/app/dashboard/layout.tsx`)
- Create a reusable `BrandLogo` SVG component representing **GitFolio AI** (e.g., clean Folio/document mark fused with a Git branch node inside the `#4F46E5` Indigo rounded badge).
- Update `src/app/icon.svg` to use the **exact same SVG geometry and colors** as `BrandLogo` so browser tab favicon, Landing Page, and Dashboard Sidebar are 100% visually identical.

### 2. Sticky Viewport Sidebar (`src/app/dashboard/layout.tsx`)
- Change the desktop `<aside>` from `lg:min-h-screen` to `lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto` so the bottom user account card (`@username`, Sign Out) and `SidebarQuotaIndicator` remain anchored at the **bottom-left of the viewport** even when main workspace pages scroll long, while keeping mobile stacked layout clean (`0` horizontal overflow at `375px`).

### 3. Dashboard 4-Step Onboarding Stepper & Batch Failure Fix (`src/components/dashboard/WorkflowStepper.tsx`, `src/components/dashboard/RepoDashboardClient.tsx`, `src/components/dashboard/RepoCard.tsx`, `src/app/dashboard/page.tsx`)
- **4-Step Onboarding Stepper (`WorkflowStepper.tsx`):**
  - Display a clean, compact horizontal (desktop) / stacked (mobile) 4-step progress strip near the top of `/dashboard`:
    1. **Sync & Analyze Repos** (completed when `analyzedRepoCount > 0`)
    2. **Build & Export CV** (direct link to `/dashboard/cv`)
    3. **Polish `README.md`** (direct link to `/dashboard/readme`)
    4. **Publish Portfolio** (direct link to `/dashboard/portfolio`; completed when `portfolioStatus === "PUBLISHED"` passed from `src/app/dashboard/page.tsx`)
  - Show clear current-step highlight and actionable next-step CTA so first-time users immediately understand the end-to-end flow.
- **Fix Stuck `"Queued for AI"` Card State (User #5 Bug):**
  - Track per-repo errors (`failedRepoErrors: Record<string, string>`) in `RepoDashboardClient.tsx` during `handleAnalyzeSelected` and `handleReanalyzeRepo`.
  - When a repository fails analysis (rate-limit or provider/network error), **clear** any `"Queued for AI"` display on that `RepoCard` and render a clear error badge **`Analysis failed`** (with safe error tooltip/title) + an inline **`Retry`** button (`onRetry` calling single-repo analysis and clearing that repo's error entry).
  - Deselect completed/failed cards cleanly or distinguish queued vs. failed clearly so a failed repo NEVER displays `"Queued for AI"`.

### 4. Public Portfolio & Editor UX Overhaul (`src/components/portfolio/PortfolioEditorClient.tsx`, `src/components/portfolio/DeveloperDarkTheme.tsx`, `src/components/portfolio/MinimalLightTheme.tsx`)
- **Portfolio Editor Draft/Publish Clarity (`PortfolioEditorClient.tsx`):**
  - Keep existing `data-testid="portfolio-status-badge"` and `role="switch"` (`aria-label="Publish public portfolio"`) intact, adding a clear visible label (`Publish`) next to the switch.
  - Replace the tiny icon-only `ExternalLink` next to the URL pill with a clear labeled button:
    - When `PUBLISHED`: prominent Indigo button **`Open Live ↗`** (`<a href={publicPath} target="_blank" rel="noopener noreferrer" aria-label="Open public portfolio in new tab">`).
    - When `DRAFT`: clear muted button **`Publish to Open ↗`** (`title="Publish your portfolio first to open the public page"`) that triggers a helpful inline hint/focuses Publish rather than silently doing nothing.
  - Add a calm contextual status callout banner right below the top bar:
    - When `DRAFT`: *"Your portfolio is currently a private **Draft** (the public link returns 404). Publish it to generate your shareable page."* with a primary **`Publish Live`** button right inside the banner.
    - When `PUBLISHED`: subtle emerald confirmation banner with **`Open Live Portfolio ↗`** and **`Copy Public URL`** quick actions.
- **Public Themes Clean Header & Trustworthy GitHub Link (`DeveloperDarkTheme.tsx` & `MinimalLightTheme.tsx`):**
  - Remove the redundant `~/u/{portfolio.slug}` text from the top-left of the public portfolio header bar (leave the top-left clean/empty while keeping the right-aligned `Download CV (PDF)` CTA when `showCvDownload` is enabled). *Check existing tests in `tests/portfolio-visibility.test.ts` and `tests/qa/task07.qa.test.ts` and update any brittle assertion if it specifically checked `~/u/`.*
  - Replace the cryptic `Code2` (`</>`) icon button with a clear pill button containing the recognizable **GitHub SVG mark + `"GitHub"` text label** (and similarly clear labeled pills for `LinkedIn` and `Email`) plus a visible hover tooltip / `title` displaying the exact full URL (`https://github.com/...`) so non-tech HR viewers immediately recognize and trust the link.
  - Update the 3 Verified Tech Stack Matrix labels to **`Programming Languages`**, **`Frameworks & Libraries`**, and **`Databases, Infrastructure & Tools`**.

### 5. CV Builder Skills Redesign & Unsaved-Changes Affordance (`src/components/cv/CvBuilderClient.tsx`, `src/components/cv/CvPreviewSheet.tsx`, `src/components/cv/AtsResumePdf.tsx`, `src/components/readme/ReadmeStudioClient.tsx`)
- **Clear Terminology (Option 6A — Zero DB Schema Break):**
  - Relabel the 3 skill buckets consistently across `CvBuilderClient.tsx`, `CvPreviewSheet.tsx`, `AtsResumePdf.tsx`, `DeveloperDarkTheme.tsx`, and `MinimalLightTheme.tsx`:
    - `languages` → **`Programming Languages`**
    - `frameworks` → **`Frameworks & Libraries`**
    - `devopsAndDb` → **`Databases, Infrastructure & Tools`**
- **Per-Row Quick-Add Skills with Auto-Hiding Examples (10-Year Senior Engineer Feedback):**
  - Under `Aggregated Technical Skills` in `CvBuilderClient.tsx`, render an inline `+ Add` input directly inside **each** of the 3 category rows (eliminating the confusing bottom category dropdown), with concrete placeholder examples (`e.g., TypeScript, Java, Python`; `e.g., Next.js, Spring Boot, React`; `e.g., PostgreSQL, Docker, Maven`).
  - When a category row is empty (`items.length === 0`), show subtle example chips/hint text (e.g., *"Examples: TypeScript, Java, Python"*) that **automatically disappear** once the user adds their first skill in that row.
  - When `analyzedRepoCount === 0` and all 3 skill rows are empty, show a brief helpful tip banner linking back to `/dashboard` to auto-fill from GitHub OR encouraging manual entry directly in the rows below.
- **High-Visibility Save Button & Unsaved Reminder (`CvBuilderClient.tsx` & `ReadmeStudioClient.tsx`):**
  - When `saveState === "unsaved"` (or `hasUnsavedChanges` in `ReadmeStudioClient.tsx`), visually highlight the **`Save` / `Save Draft`** button (distinct high-contrast Amber/Indigo styling with an unsaved indicator dot and clear label **`Save Changes`**) and display a compact non-intrusive reminder banner (*"You have unsaved changes — click Save Changes so your edits are not lost."*).
  - Add a standard `window.addEventListener("beforeunload", ...)` guard while unsaved changes exist in both `CvBuilderClient` and `ReadmeStudioClient` (cleaned up on unmount / once saved).

### 6. Agent & Deterministic Fallback Quality Fixes (`src/agent/fallback.ts`, `src/agent/schemas.ts`, `src/agent/analyzer.ts`)
- **`.NET` (`*.csproj` / `C#`) Support & Zero Duplicate `git clone` (`src/agent/fallback.ts`, `src/agent/schemas.ts`):**
  - Add `.NET` / `C#` detection in `inferSetupMetadata` (`*.csproj` or `C#` / `.NET` in stack → prerequisite `".NET 8+ SDK"`, install `"dotnet restore"`, usage `"dotnet run"`).
  - Ensure `usageExample` in `inferSetupMetadata` **NEVER duplicates** `installationSteps` (`git clone ...`): if no specific runtime manifest matched, fall back to a distinct safe usage guidance string (e.g., `"# See repository README for run instructions"`) instead of repeating `git clone <url>`.
  - Support inspecting/extracting `.csproj` dependencies in `schemas.ts` (`PackageReference Include="..."` → canonical tech aliases like `ASP.NET Core`, `Entity Framework Core`, `.NET`) without weakening existing grounding tests.
- **Clean Rule-Fallback README Snippets (`src/agent/fallback.ts`):**
  - Enhance `cleanReadmeSnippet` to strip Markdown reference link definitions (`^\s*\[[^\]]+\]:\s*https?:\/\/\S+.*$` multiline), emoji shortcodes (`:[a-z0-9_+-]+:`), and avoid awkward mid-word truncation so Tier-3 fallback bullets no longer leak raw badge URLs or `:coffee:`.
- **Tighter AI CV Prompt (`src/agent/analyzer.ts`):**
  - Update `REPO_ANALYZER_SYSTEM_PROMPT` Rule 5 to instruct the model: keep each bullet concise (`<= 20` words), do NOT expand common acronyms in parentheses (e.g., write `JWT` / `RQ`, not `JSON Web Tokens (JWT)`), and **NEVER invent numeric performance percentages or timing claims** (e.g., `"30% faster"`, `"under 2 minutes"`) unless explicitly present in inspected code/README evidence.

---

## Testing, OpenCode QA & Reporting Workflow (Follow `AGENTS.md` §7 & `QA_AGENT.md` §4)
1. Add/update unit tests covering every new behavior (`.csproj` grounding, non-duplicate `git clone`, `cleanReadmeSnippet` badge/emoji stripping, `WorkflowStepper`, failed `RepoCard` retry state, `PortfolioEditorClient` Draft/Publish controls, `CvBuilderClient` per-row skill add & unsaved highlight, `BrandLogo` consistency).
2. Run local gates:
   ```bash
   pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build && gitleaks git . --redact
   ```
3. Create Coding Agent report at **`agent/task_reports/v1.1-extensions/EXT-UX_onboarding-and-user-fixes.md`** and append `EXT-UX` row to `agent/AGENT_METRICS.csv`.
4. Invoke **OpenCode Independent QA (`qa` agent)** following `agent/QA_AGENT.md` §4:
   ```bash
   opencode run --agent qa --auto "Run Independent QA for EXT-UX (v1.1.0 extension) on current branch feature/ext-ux-onboarding-fixes."
   ```
   - QA writes `tests/qa/v1.1/ext-ux.qa.test.ts` and `agent/test_reports/v1.1-extensions/TEST-EXT-UX_onboarding-and-user-fixes.md`, logging any defects with `task_id=Ext-UX` in `BUG_TRACKER.csv` + regenerating `BUG_TRACKER.xlsx`.
5. Fix **ALL** QA defects (including `Low`) and re-run OpenCode QA until **`0 OPEN`** defects remain for `Ext-UX`.
6. Update `agent/TASK_BACKLOG.md` §3 (`EXT-UX` status), push `feature/ext-ux-onboarding-fixes`, and open PR targeting `develop` via `gh pr create`. Leave PR open for Senior Architect review.
```

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/components/ui/BrandLogo.tsx` — Unified GitFolio AI SVG brand mark (Folio document + Git branch topology on `#4F46E5` Indigo badge, identical geometry/colors to `src/app/icon.svg`).
  * `src/components/ui/GithubMark.tsx` — Clean inline GitHub octocat SVG mark for trustworthy labeled profile links on public portfolio themes.
  * `src/components/dashboard/WorkflowStepper.tsx` — Compact responsive 4-step onboarding progress strip (`Sync & Analyze Repos` → `Build & Export CV` → `Polish README.md` → `Publish Portfolio`) with completion badges and next-step CTA.
  * `tests/ext-ux.test.ts` — 15 unit tests verifying all 6 `EXT-UX` deliverables.
* **Files Modified:**
  * `src/app/icon.svg` — Updated to match `BrandLogo` SVG geometry & colors 1:1.
  * `src/app/page.tsx` — Replaced generic `GitBranch` navbar badge with `BrandLogo`.
  * `src/app/dashboard/layout.tsx` — Replaced generic `GitBranch` badge with `BrandLogo`; updated desktop `<aside>` to `lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto`.
  * `src/app/dashboard/page.tsx` — Queries authenticated user's `portfolio.status` and passes `initialPortfolioStatus` to `RepoDashboardClient`.
  * `src/components/dashboard/RepoCard.tsx` — Added `analysisError` & `onRetry` props, rendering `Analysis failed` badge + tooltip + inline `Retry` button while suppressing `Queued for AI` on failed cards.
  * `src/components/dashboard/RepoDashboardClient.tsx` — Integrated `WorkflowStepper`, per-repo `failedRepoErrors` tracking, clean deselection on completed/failed/rate-limited items, and `handleRetryRepo`.
  * `src/components/portfolio/PortfolioEditorClient.tsx` — Added visible `Publish` label next to `role="switch"`, prominent `Open Live ↗` / `Publish to Open ↗` button, and contextual `Draft` / `Published` callout banners below the top bar.
  * `src/components/portfolio/DeveloperDarkTheme.tsx` & `src/components/portfolio/MinimalLightTheme.tsx` — Removed redundant `~/u/<slug>` header text, replaced icon-only social links with labeled `GitHub` / `LinkedIn` / `Email` pills with full-URL hover `title` tooltips, and updated skill labels to `Programming Languages`, `Frameworks & Libraries`, `Databases, Infrastructure & Tools`.
  * `src/components/cv/CvBuilderClient.tsx`, `src/components/cv/CvPreviewSheet.tsx`, `src/components/cv/AtsResumePdf.tsx` — Relabeled the 3 skill buckets cleanly (preserving `{ languages, frameworks, devopsAndDb }` DB schema), added per-row quick-add inputs with auto-hiding example chips & empty-state tip banner, highlighted `Save Changes` + unsaved reminder banner + `beforeunload` guard.
  * `src/components/readme/ReadmeStudioClient.tsx` — Added high-visibility `Save Changes` highlight (`aria-label="Save Draft"` preserved), unsaved reminder banner, and `beforeunload` guard.
  * `src/agent/schemas.ts`, `src/agent/fallback.ts`, `src/agent/analyzer.ts` — Added `.csproj` / `.NET` / `ASP.NET Core` / `Entity Framework Core` grounding and setup inference, eliminated duplicate `git clone` in `usageExample`, hardened `cleanReadmeSnippet` (reference links, badge URLs, emoji shortcodes, word-boundary truncation), and tightened `REPO_ANALYZER_SYSTEM_PROMPT` Rule 5.
  * `tests/portfolio-visibility.test.ts`, `tests/qa/task07.qa.test.ts`, `tests/e2e/local-full.e2e.ts` — Updated brittle UI-string/selector assertions for removed `~/u/`, relabeled `Databases, Infrastructure & Tools`, and per-row skill quick-add input.
* **Alignment Check (`AGENTS.md` §7 / `TASK_BACKLOG.md` §3):** Zero changes to `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, or frozen `v1.0.0` reports; 100% backward-compatible with existing Neon Production `cvDataJson` records.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PENDING` | `0` errors, `0` warnings |
| `pnpm typecheck` | `PASS` | `PENDING` | `TypeScript strict` (`0` errors) |
| `pnpm test:coverage` | `PASS` | `PENDING` | `588/588` tests (`33` files, incl. `33/33` in `tests/qa/v1.1/ext-ux.qa.test.ts`), Coverage: `96.08%` lines (`>= 75%` gate) |
| `pnpm build` | `PASS` | `PENDING` | Production Next.js build succeeded (`17` routes) |
| `gitleaks git . --redact` | `PASS` | `PENDING` | `130` commits scanned, `0` secrets |

* **First-Pass CI Status:** `PENDING` *(OpenCode Independent QA Retest #3 `PASS (Ready for PR)` — `3/3` defects `VERIFIED`, `0 OPEN`; awaiting PR CI run)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  * Initial `tsc --noEmit` caught 1 test-fixture property typo (`languagesJson` → `languages`) in `tests/ext-ux.test.ts`.
  * Initial `vitest` caught 2 MVP regression checks (`TC-02-38` zero-repo wording matching `"Analyze Selected with AI"`, and `TC-04-36` static check for `requestRepoAnalysis(repositoryId, true)`); both fixed cleanly in `WorkflowStepper.tsx` and `RepoDashboardClient.tsx` without weakening MVP QA tests.
* **Human Intervention Severity:** `Minor tweak` *(Human-in-the-Loop circuit-breaker resolution `c57aa2d` for `BUG-EXT-UX-02` after 2 automated QA fix loops per `AGENTS.md` §5.6)*
* **Notes for Final Capstone Evaluation:** All 6 user-trial & 15-repo benchmark UX/quality improvements landed with zero schema/dependency drift and increased overall backend line coverage from `95.98%` to `96.01%`.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `YES` (`PR #26` squash-merged `9e8b3b9`; First-Pass CI `PASS` in `2m28s`, run `51418459201`)
* **Staging Preview / `/api/health` Verified:** `YES` (`https://gitfolio-ai-staging.onrender.com` visually audited by human maintainer — surfaced `Update #4` live Staging contrast & navigation guard improvements)

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-24) — Resolution of OpenCode QA Run #1 Defects (`BUG-EXT-UX-01..03`)
* **Branch / PR:** `feature/ext-ux-onboarding-fixes` → Target `develop`
* **Trigger:** OpenCode Independent QA Run #1 (`agent/test_reports/v1.1-extensions/TEST-EXT-UX_onboarding-and-user-fixes.md`) returned `FAIL (Blocked)` with 3 defects (`BUG-EXT-UX-01` Medium, `BUG-EXT-UX-02` Low, `BUG-EXT-UX-03` Low).
* **Issues Addressed:**
  * `BUG-EXT-UX-01` (`src/agent/fallback.ts`): Added fallback tree-based `.csproj` discovery (up to 3 shallowest `.csproj` blobs via `tools.get_repo_tree` + `tools.read_key_files`, wrapped in graceful `try/catch`) whenever no primary/secondary manifest other than `README.md` was read, ensuring `.NET`/`ASP.NET Core`/`Entity Framework Core` grounding and `.NET 8+ SDK`/`dotnet restore`/`dotnet run` setup inference work end-to-end in Tier-3 fallback even when `primaryLanguage` is `null`.
  * `BUG-EXT-UX-02` (`src/agent/fallback.ts`): Tightened `cleanReadmeSnippet` emoji shortcode regex to require leading boundary + ASCII letter or `±1` + trailing boundary so numeric colon sequences (`12:30:45`, `16:9:4`) are preserved intact while `:coffee:`, `:rocket:`, `:+1:` are stripped.
  * `BUG-EXT-UX-03` (`src/components/cv/CvBuilderClient.tsx`): Moved `scheduleAutoSave` out of the React `setCvData` updater and guarded `next === prev` no-ops; validated duplicate skills and 30-skill cap BEFORE updating state in `handleAddSkill`, keeping user input intact, rendering inline row feedback, keeping `saveState` unchanged, and preventing redundant `PUT /api/portfolio` calls.
* **Changes Applied:**
  * `src/agent/fallback.ts` — Tier-3 `.csproj` discovery + safe emoji regex.
  * `src/components/cv/CvBuilderClient.tsx` — Pure no-op duplicate/cap quick-add guard + inline row feedback.
  * `tests/ext-ux.test.ts` — Added regression tests for `BUG-EXT-UX-01` and `BUG-EXT-UX-02`.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0` errors)
  * `pnpm typecheck`: `PASS` (`0` errors)
  * `pnpm test:coverage`: `PASS` (`33/33` files, `579/579` tests including `24/24` in `tests/qa/v1.1/ext-ux.qa.test.ts`, `96.03%` lines; `fallback.ts` `95.31%`)
  * `gitleaks git . --redact`: `PASS` (`127` commits, `0` leaks)

### Update #2 (2026-12-24) — Complete Closure of `BUG-EXT-UX-01` & `BUG-EXT-UX-02` Edge Cases
* **Branch / PR:** `feature/ext-ux-onboarding-fixes` → Target `develop`
* **Trigger:** OpenCode Independent QA Retest Update #1 verified `BUG-EXT-UX-03` (`VERIFIED`) and surfaced two residual edge cases (`BUG-EXT-UX-01`: Dockerized/polyglot repos with `Dockerfile` or `package.json` alongside `.csproj`; `BUG-EXT-UX-02`: digit-leading `:100:`/`:8ball:` and Markdown-wrapped `**:rocket:**` shortcodes).
* **Issues Addressed:**
  * `BUG-EXT-UX-01` (`src/agent/fallback.ts`): Updated Tier-3 `.csproj` discovery gate from `!hasAnyManifest` to `!hasCsproj && (!hasLanguageManifest || hasDotnetHint)` so Dockerized .NET repos (`Dockerfile` + `.csproj`) and polyglot repos (`package.json` + `.csproj` with C#/.NET language hints) both discover and ground `.csproj` dependencies.
  * `BUG-EXT-UX-02` (`src/agent/fallback.ts`): Reordered `cleanReadmeSnippet` to strip Markdown punctuation tokens (`[#>*_\`~|]+`) before stripping emoji shortcodes using alphanumeric boundary lookarounds (`(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])`), stripping `:100:`, `:8ball:`, `**:rocket:**`, and `:coffee:` while preserving timestamps (`12:30:45`) and numeric ratios (`16:9:4`).
* **Changes Applied:**
  * `src/agent/fallback.ts` — Docker/polyglot `.csproj` discovery gate + Markdown-before-emoji lookaround sanitization.
  * `tests/ext-ux.test.ts` — Expanded regressions for polyglot/Dockerized `.csproj` discovery and digit-leading/Markdown-wrapped emoji shortcodes.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0` errors)
  * `pnpm typecheck`: `PASS` (`0` errors)
  * `pnpm test:coverage`: `PASS` (`33/33` files, `583/583` tests including `28/28` in `tests/qa/v1.1/ext-ux.qa.test.ts`, `96.08%` lines; `fallback.ts` `95.41%`, `schemas.ts` `97.11%`)
  * `gitleaks git . --redact`: `PASS` (`128` commits, `0` leaks)

### Update #3 (2026-12-24) — Human-in-the-Loop Circuit-Breaker Fix for `BUG-EXT-UX-02`
* **Branch / PR:** `feature/ext-ux-onboarding-fixes` → Target `develop`
* **Trigger:** OpenCode Independent QA Retest Update #2 verified `BUG-EXT-UX-01` (`VERIFIED`) and reached the 2-loop circuit breaker (`AGENTS.md` §5.6) on `BUG-EXT-UX-02` (`Low`, `TC-EXTUX-29`): stripping Markdown punctuation (`/[#>*_\`~|]+/g`) before emoji shortcodes broke underscore-bearing shortcodes (`:white_check_mark:` → `:white check mark:`).
* **Issues Addressed:**
  * `BUG-EXT-UX-02` (`src/agent/fallback.ts`): Reordered `cleanReadmeSnippet` to run the alphanumeric-lookaround emoji shortcode sanitizer (`/(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])/gi`) **before** stripping Markdown punctuation tokens (`/[#>*_\`~|]+/g`). This strips letter-leading (`:rocket:`, `:coffee:`), underscore-bearing (`:white_check_mark:`, `:test_tube:`, `:heavy_plus_sign:`), digit-leading (`:100:`, `:8ball:`), and Markdown-wrapped (`**:rocket:**`, `__:white_check_mark:__`) shortcodes while preserving numeric timestamps (`12:30:45`) and ratios (`16:9:4`).
* **Changes Applied:**
  * `c57aa2d` (`fix(ext-ux): strip emoji shortcodes before Markdown punctuation tokens (BUG-EXT-UX-02)`): updated `src/agent/fallback.ts` and expanded regression assertions in `tests/ext-ux.test.ts`.
* **Re-Verification Results (Pre-Retest #3):**
  * `pnpm lint`: `PASS` (`0` errors)
  * `pnpm typecheck`: `PASS` (`0` errors)
  * `pnpm test:coverage`: `PASS` (`33/33` files, `586/586` tests including `31/31` in `tests/qa/v1.1/ext-ux.qa.test.ts`, `96.08%` lines; `fallback.ts` `95.41%`, `schemas.ts` `97.11%`)
  * `gitleaks protect --staged --redact`: `PASS` (`0` leaks)

### Update #4 (2026-12-24) — Live Staging Visual Audit Fixes: `tailwind-merge` Button Contrast, CV Manual Save & 3-Action Navigation Guard Modal
* **Branch / PR:** `fix/ext-ux-contrast-and-nav-guard` → Target `develop` (`PR #27`)
* **Trigger:** Human maintainer live Staging visual review (`https://gitfolio-ai-staging.onrender.com` after PR #26 `cd-staging.yml` deploy) spotted low-contrast dark/brown text on small Indigo buttons (`Publish Live`, `Download README.md`, banner `Save Changes`), redundant `Save Changes` buttons inside amber banners, and CV Builder's 1.2s auto-save making the manual `Save Changes` affordance fleeting.
* **Root Cause & Issues Addressed:**
  * **Global `tailwind-merge` Contrast Bug (`src/lib/utils.ts`):** Default `twMerge` misclassified custom Stitch font-size tokens (`text-label-sm` in `button.tsx` `size="sm"`) as text colors, stripping `text-light-on-primary` (`#FFFFFF`) from every `<Button variant="primary" size="sm">` and causing dark brown (`#855300`) or dark slate (`#0F172A`) text to inherit onto `#4F46E5` Indigo backgrounds. Fixed globally via `extendTailwindMerge` registering all Stitch `fontSize` tokens from `tailwind.config.ts`.
  * **Clean Unsaved Banners & Manual-Save CV Builder (`CvBuilderClient.tsx`, `ReadmeStudioClient.tsx`):** Removed the redundant `Save Changes` button inside the amber warning banners on both pages, and removed the 1.2s auto-save timer in `CvBuilderClient.tsx` so CV Builder and README Studio share consistent explicit manual saving.
  * **3-Action Unsaved Navigation Guard (`UnsavedChangesContext.tsx`, `DashboardSidebarNav.tsx`, `src/app/dashboard/layout.tsx`):** Wrapped `DashboardLayout` in `UnsavedChangesProvider` and routed sidebar/brand/inline links through `GuardedDashboardLink`. Leaving `CV Builder` or `README Studio` with unsaved edits now opens an accessible confirmation modal (`Save & Leave` / `Discard Changes` / `Stay on Page`) while leaving `Portfolio Editor` unblocked as requested.
* **Verification:**
  * `pnpm lint`, `pnpm typecheck`, `pnpm test:coverage` (`590/590` tests, `33/33` files, `96.08%` lines), `pnpm build`, and `gitleaks git . --redact` — all `PASS`.

