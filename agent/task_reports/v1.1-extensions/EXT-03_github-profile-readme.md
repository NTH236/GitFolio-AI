# Task Report: EXT-03 (v1.1.0) — GitHub Profile README.md (`username/username`) Generator

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `EXT-03` |
| **Date Completed** | `2026-12-24` |
| **Related Requirements** | `EXT-03` (`FUTURE_EXTENSIONS.md`), `FR-06`, `FR-07`, `NFR-02`, `NFR-04`, `NFR-05`, `NFR-06` (`v1.1.0` Post-MVP Extension) |
| **Task Category** | `UI/CRUD` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/ext03-github-profile-readme` |
| **Pull Request** | `PR #28` (Target: `develop`; First-Pass CI `PASS` in `2m20s`, run `51548684668`) |
| **Commit SHAs** | `ae0ce9c`, `37b7fc3`, `19864dc`, `7fe661d`, `54f0fa4` |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
````text
# EXT-03 (v1.1.0) — GitHub Profile README.md (`username/username`) Generator

## Context & Current Branch
- Repository: `/home/alpha/My_Projects/DoAn` — ALREADY checked out on branch **`feature/ext03-github-profile-readme`** (branched from `develop` at `ec121ff`, which includes `EXT-UX` PR #26 and PR #27).
- Do NOT create a new branch; work directly on `feature/ext03-github-profile-readme` and open a PR targeting `develop` once all quality & Independent QA gates pass.
- Before writing or modifying ANY file, read in order:
  1. `agent/AGENTS.md` (especially §4 Rules, §5 OpenCode QA & Living Update Rule, §7 `v1.1.0` Post-MVP Extension Rules)
  2. `agent/QA_AGENT.md` (§4 `v1.1.0` extension QA rules)
  3. `agent/TASK_BACKLOG.md` (§3 `EXT-03`)
  4. `doc/en/FUTURE_EXTENSIONS.md` (`EXT-03`)
  5. Existing code: `prisma/schema.prisma`, `src/services/readme-template.ts`, `src/services/readme.service.ts`, `src/app/api/readme/[repoId]/route.ts`, `src/services/portfolio.service.ts`, `src/components/readme/ReadmePreview.tsx`, `src/components/readme/ReadmeStudioClient.tsx`, `src/app/dashboard/readme/page.tsx`, `src/app/dashboard/readme/[repoId]/page.tsx`, `src/components/dashboard/UnsavedChangesContext.tsx`, `src/components/portfolio/portfolio-view.ts`.

## Strict Guardrails (DO NOT VIOLATE)
1. **Frozen `v1.0.0` Artifacts & Zero Drift:**
   - **NEVER** edit frozen `v1.0.0` reports (`agent/task_reports/TASK-00..09*.md`, `agent/test_reports/TEST-TASK-01..09*.md`, `doc/en/EVALUATION_REPORT.md`, `doc/vi/EVALUATION_REPORT.md`).
   - **NEVER** modify `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, or `vitest.config.ts`.
   - **NEVER** break ANY existing `590/590` tests (especially `TASK-06` `tests/readme.service.test.ts`, `tests/qa/task06.qa.test.ts`, `tests/ext-ux.test.ts`, and `tests/qa/v1.1/ext-ux.qa.test.ts`).
   - Scope is strictly **`EXT-03`** (GitHub Profile `README.md` Generator): DO NOT implement `EXT-04` (Vietnamese i18n — next task) or any `EXT-01/02/05..08` scope.
2. **Single Source of Truth & SRP Architecture:**
   - Do **NOT** create a duplicate profile/skills/projects input form inside Profile README Studio (editing profile/skills/projects belongs to CV Builder & Portfolio Editor).
   - Keep new code modular (dedicated pure template module, dedicated service module, dedicated API route, dedicated page & client component) rather than bloating `src/services/readme-template.ts` or `src/components/readme/ReadmeStudioClient.tsx`.
3. **Security & Privacy:**
   - NEVER read, inspect, or print `.env` or `.env.*`; NEVER run `gitleaks --no-git` (always use `gitleaks git . --redact` and `gitleaks protect --staged --redact`).
   - NEVER leak `userId`, `githubId`, `accessToken`, raw DB errors, invalid/unsafe URLs (`javascript:`, `data:`, `vbscript:`, `//`, CRLF), or a `DRAFT` portfolio link as if it were live.
   - Persist custom profile README drafts in `users.socialLinksJson` (`profileReadmeMarkdown`, `profileReadmeUpdatedAt`) while **strictly preserving `showCvDownload` and every other existing key** in `users.socialLinksJson`.
4. **Zero Open Defects Gate:** Invoke OpenCode Independent QA (`qa` agent) with ZERO hints following `agent/QA_AGENT.md` §4 (`tests/qa/v1.1/ext-03.qa.test.ts`, `agent/test_reports/v1.1-extensions/TEST-EXT-03_github-profile-readme.md`, `BUG_TRACKER.csv` with `task_id=Ext-03`). Fix **ALL** defects (including `Low`) within max 2 fix loops; if still failing after 2 loops, STOP and escalate to the human maintainer.
5. **Language:** All code, UI labels (English for `EXT-03`; Vietnamese comes in `EXT-04`), commits (Conventional Commits 1.0.0), PR text, and reports must be in **English**.

---

## Deliverables

### 1. Pure Grounded Profile README Template Engine (`src/services/profile-readme-template.ts` — NEW, client-safe)
- Export types & constants:
  - `PROFILE_README_SECTION_KEYS`, `ProfileReadmeCompleteness`, `ProfileReadmeLanguageStat`, `ProfileReadmeSourceSummary`, `SerializedProfileReadmeDraft`, `ProfileReadmeDraftResult`, `ProfileReadmeUpdateInput`.
  - Reuse `MAX_README_MARKDOWN_LENGTH` (`100_000`), `escapeMarkdownTableCell`, and backslash-parity GFM table validation helpers from `src/services/readme-template.ts` (avoiding `BUG-06-01` regressions).
- Export strict Zod schema `profileReadmeUpdateInputSchema`:
  - Accepts either `{ regenerate: true }` (strict) OR `{ markdownContent: z.string().max(MAX_README_MARKDOWN_LENGTH) }` (strict), rejecting empty `{}`, mixed union, extra unknown keys, or oversize payloads (`> 100_000` chars).
- Export `aggregateLanguageBreakdown(repositories)`:
  - Aggregates byte counts across non-fork synced repos' `languagesJson` (ignoring non-finite / `<= 0` values), returns top 5 languages sorted descending with percentage (1 decimal place) and a crisp deterministic 10-block Unicode progress bar (`█` / `░`, e.g. `████████░░ 78.4%`).
  - **Do NOT embed third-party image widgets** (like `github-readme-stats.vercel.app`) that frequently 503/rate-limit on GitHub.
- Export `renderGitHubProfileReadme(input)` implementing **3-Level Graceful Hydration** (never a blank page):
  - **Level 1 (Fresh OAuth user — 0 synced repos, 0 analyzed repos, empty CV):** Generates a clean, editable profile starter grounded in GitHub OAuth fields (`displayName`, `username`, optional `bio`, safe `GitHub` badge + optional safe `Email` badge) plus clean commented guidance placeholders for `Tech Stack` and `Featured Projects` so the user can edit manually right away or sync/fill CV and click **Regenerate**.
  - **Level 2 (Synced repos OR manually filled CV Builder — 0 AI analyses):** Automatically hydrates `headline`, `linkedinUrl`, and categorized `skills` from `cvDataJson`, plus grounded Top Languages GFM table + public repo/star totals + top synced repositories (`name`, `htmlUrl`, `description`, `primaryLanguage`, `stars`).
  - **Level 3 (AI-analyzed repos + optional `PUBLISHED` Portfolio):** Full 5-section grounded Profile `README.md`:
    1. **Intro & Bio** (`# Hi, I'm <Display Name>`, headline, bio).
    2. **Connect & Portfolio Badges** (`shields.io` badges for GitHub, optional sanitized LinkedIn, optional sanitized Email, and **Live Portfolio badge pointing to `/u/<slug>` or full `NEXT_PUBLIC_APP_URL/u/<slug>` ONLY when `portfolio.status === "PUBLISHED"`** — NEVER when `DRAFT`).
    3. **Verified Tech Stack** (`shields.io` badges safely escaped, grouped under **`Programming Languages`**, **`Frameworks & Libraries`**, and **`Databases, Infrastructure & Tools`** — consistent with `EXT-UX`).
    4. **Language Distribution & GitHub Snapshot** (valid GFM table with Unicode bars + total public repos, total stars, analyzed repo count).
    5. **Featured Projects** (valid GFM table of up to 6 visible/top projects linking to sanitized GitHub URLs with grounded summary/description, stack chips, stars; respects `visible: false` projects hidden in Portfolio/CV) + clean footer (`Generated & verified via GitFolio AI`).
- Export `evaluateProfileReadmeCompleteness(markdown)`:
  - Evaluates 5 Profile README sections (`Intro & Bio`, `Social Links`, `Tech Stack`, `Language Stats`, `Featured Projects`), balanced code fences (`hasBalancedCodeFences`), and valid GFM tables (`hasValidGfmTables`).

### 2. Profile README Persistence Service (`src/services/profile-readme.service.ts` — NEW)
- Export typed `ProfileReadmeValidationError` (`statusCode = 400`) and `ProfileReadmeUserNotFoundError` (`statusCode = 404`).
- Implement `getOrCreateProfileReadmeDraft(userId: string): Promise<ProfileReadmeDraftResult>`:
  - Validates `userId`, loads `User`, `Portfolio`, `Repository[]` (non-fork prioritized, ordered by `relevanceScore desc, pushedAt desc`), and each repo's latest `COMPLETED` `RepoAnalysis`.
  - Extracts existing `cvDataJson` safely via `cvDataSchema.safeParse` (never crashing on empty/malformed JSON) and respects hidden (`visible: false`) projects when building featured projects.
  - Builds `sourceSummary` (`syncedRepoCount`, `analyzedRepoCount`, `hasCvSkills`, `portfolioStatus`, `hydrationLevel: "starter" | "metadata" | "ai-grounded"`).
  - If `users.socialLinksJson.profileReadmeMarkdown` is a saved string, returns it alongside `profileReadmeUpdatedAt`; otherwise renders a fresh grounded profile README draft via `renderGitHubProfileReadme`.
- Implement `updateProfileReadmeDraft(userId: string, input: unknown): Promise<ProfileReadmeDraftResult>`:
  - **Defense-in-depth (`BUG-06-02` standard):** Always `profileReadmeUpdateInputSchema.safeParse(input)` at function entry BEFORE any DB call; throw `ProfileReadmeValidationError` with `path: message` details on invalid input.
  - Merges `{ ...existingSocialLinks, profileReadmeMarkdown, profileReadmeUpdatedAt }` into `users.socialLinksJson` **without dropping `showCvDownload` or any other keys**.

### 3. Authenticated Profile README API (`src/app/api/readme/profile/route.ts` — NEW)
- Export `export const dynamic = "force-dynamic";`.
- `GET /api/readme/profile`: `requireAuthSession()` (`401` + `Cache-Control: no-store` if unauthenticated) → `getOrCreateProfileReadmeDraft(session.user.id)` → `200` JSON `{ draft, completeness, sourceSummary, profile }` with `Cache-Control: no-store`.
- `PUT /api/readme/profile`: `requireAuthSession()` → parse JSON safely (`400` on invalid JSON) → `profileReadmeUpdateInputSchema.safeParse` (`400` with `{ error, issues }` on validation failure) → `updateProfileReadmeDraft` → `200` JSON `{ draft, completeness, sourceSummary }` with `Cache-Control: no-store`.
- Catch unexpected errors safely (`500` generic JSON, never leaking DB details or secrets).

### 4. Profile README Studio Page & Mode Tabs (`src/app/dashboard/readme/profile/page.tsx`, `src/components/readme/ProfileReadmeStudioClient.tsx`, `src/components/readme/ReadmeStudioClient.tsx`, `src/app/dashboard/readme/page.tsx`)
- **`src/app/dashboard/readme/profile/page.tsx` (NEW Server Component):**
  - `export const dynamic = "force-dynamic";`
  - Checks `auth()` (`redirect("/")` if unauthenticated), calls `getOrCreateProfileReadmeDraft(session.user.id)` and `listUserReadmeRepositories(session.user.id)` (to provide the return link to the first repository README if any exist), resolves `publicPortfolioUrl` cleanly from `NEXT_PUBLIC_APP_URL` when `portfolio.status === "PUBLISHED"`, and renders `<ProfileReadmeStudioClient ... />` inside shared `DashboardLayout` (NO duplicate sidebar!).
- **`src/components/readme/ProfileReadmeStudioClient.tsx` (NEW Client Component):**
  - **Mode Switcher Bar:** Clean 2-tab switcher (`Repository README` → `/dashboard/readme` or `/dashboard/readme/<firstRepoId>` vs. active `Profile README (@username)` → `/dashboard/readme/profile`) using `GuardedDashboardLink`.
  - **Top Action Bar:** Source hydration badge (`Grounded in X analyzed repos` / `Metadata & CV draft` / `Starter profile draft`), Save status indicator, `Regenerate` (confirm if unsaved), `Copy Markdown`, highlighted amber `Save Changes` / `Save Draft` (`aria-label="Save Draft"`), and `Download README.md` (`size="sm"` primary — crisp white text via `extendTailwindMerge`).
  - **5-Section Completeness Pills** + balanced code-fence / GFM-table warnings.
  - **Clean Unsaved Banner** (`data-testid="profile-readme-unsaved-reminder"`, NO duplicate Save button inside banner) + `useRegisterUnsavedGuard({ isDirty: hasUnsavedChanges, pageLabel: "Profile README", onSave: handleSaveDraft })` + `beforeunload` guard.
  - **Contextual Guidance Banner** (shown when `analyzedRepoCount === 0`): links cleanly via `GuardedDashboardLink` to `/dashboard` (*Sync & Analyze Repositories*) and `/dashboard/cv` (*CV Builder*) explaining users can auto-fill and click **Regenerate**.
  - **Collapsible 1-Minute Publish Guide (`<details>`):** Explains how to publish `<username>/<username>/README.md` on GitHub with a safe `target="_blank" rel="noopener noreferrer"` link to `https://github.com/new`.
  - **Split-Pane Workspace:** Left Raw Markdown `<textarea>` (with `maxLength={MAX_README_MARKDOWN_LENGTH}`, line/word counter) + Right live XSS-safe `<ReadmePreview markdown={markdown} />`. Zero horizontal overflow at `375px`.
- **Minimal Updates to Existing README Studio Files:**
  - `src/components/readme/ReadmeStudioClient.tsx`: Add the matching 2-tab mode switcher (`Repository README` active | `Profile README (@username)` via `GuardedDashboardLink` to `/dashboard/readme/profile`) without breaking any existing `TASK-06` or `EXT-UX` selectors/tests.
  - `src/app/dashboard/readme/page.tsx`: Keep redirect to `/dashboard/readme/<firstRepoId>` when repos exist; in the 0-repo empty state, add a secondary CTA button linking to `/dashboard/readme/profile` (*Create Profile README*) alongside *Sync & Analyze Repositories*.

---

## Testing, OpenCode QA & Reporting Workflow (Follow `AGENTS.md` §7 & `QA_AGENT.md` §4)
1. Write comprehensive unit/integration/SSR/security tests in **`tests/profile-readme.test.ts`** achieving **>= 85% line coverage** on `src/services/profile-readme-template.ts`, `src/services/profile-readme.service.ts`, and `src/app/api/readme/profile/route.ts`:
   - 3-level graceful hydration (Level 1 OAuth starter, Level 2 synced repos + manual CV, Level 3 AI-analyzed + PUBLISHED portfolio).
   - `DRAFT` portfolio link NEVER appears; `PUBLISHED` portfolio link appears safely; `visible: false` projects excluded.
   - `aggregateLanguageBreakdown` percentages, Unicode bars, empty/zero-byte/non-finite handling.
   - GFM table escaping (`a\|b` backslash+pipe parity) and `shields.io` badge escaping (`C#`, `C++`, `.NET`, `ASP.NET Core`).
   - XSS/URL sanitization (`javascript:`, `data:`, invalid email).
   - `updateProfileReadmeDraft` preserves `users.socialLinksJson.showCvDownload` and rejects invalid/oversize/extra-field direct inputs pre-DB.
   - `GET/PUT /api/readme/profile` `401`, `400`, `200`, `500` fail-closed tests.
   - SSR rendering of `ProfileReadmeStudioClient` (no duplicate `<aside>`, mode tabs, guidance banner when 0 analyzed repos, publish guide, clean unsaved banner wiring).
2. Run local gates (ALL must exit `0`):
   ```bash
   pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build && gitleaks git . --redact
   ```
3. Create Coding Agent report at **`agent/task_reports/v1.1-extensions/EXT-03_github-profile-readme.md`** using `agent/TASK_REPORT_TEMPLATE.md` (with THIS ENTIRE PROMPT pasted verbatim in Section 1) and append the `EXT-03` row to `agent/AGENT_METRICS.csv`.
4. Commit cleanly with Conventional Commits 1.0.0 (`gitleaks protect --staged --redact`).
5. Trigger **OpenCode Independent QA (`qa` agent)** with **ZERO hints**:
   ```bash
   opencode run --agent qa --auto "Run Independent QA for EXT-03 (v1.1.0 extension) on current branch feature/ext03-github-profile-readme."
   ```
   - QA writes `tests/qa/v1.1/ext-03.qa.test.ts` and `agent/test_reports/v1.1-extensions/TEST-EXT-03_github-profile-readme.md`, logging any defects with `task_id=Ext-03` in `BUG_TRACKER.csv` + regenerating `BUG_TRACKER.xlsx`.
6. Fix **ALL** QA defects (including `Low`) within max 2 fix loops and re-run OpenCode QA (`Retest EXT-03 fixes and append Retest Update #N to TEST-EXT-03.`) until **`0 OPEN`** defects remain for `Ext-03` (if still failing after 2 loops, STOP and escalate to the human maintainer).
7. Once QA verdict is `PASS` with `0 OPEN` defects: update `agent/TASK_BACKLOG.md` §3 (`EXT-03` status), commit QA artifacts, push `feature/ext03-github-profile-readme`, and open PR targeting `develop` via `gh pr create`. Leave PR open for Senior Architect review.
````

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/services/profile-readme-template.ts` — Pure client-safe grounded GitHub Profile `README.md` template engine (`aggregateLanguageBreakdown`, 3-level graceful hydration `renderGitHubProfileReadme`, `evaluateProfileReadmeCompleteness`, and strict `profileReadmeUpdateInputSchema`).
  * `src/services/profile-readme.service.ts` — Authenticated DB-backed persistence service (`getOrCreateProfileReadmeDraft`, `updateProfileReadmeDraft`) storing custom drafts in `users.socialLinksJson` (`profileReadmeMarkdown`, `profileReadmeUpdatedAt`) while strictly preserving `showCvDownload` and all other keys, excluding `visible: false` projects and `DRAFT` portfolio links.
  * `src/app/api/readme/profile/route.ts` — Protected `GET` / `PUT /api/readme/profile` route (`requireAuthSession`, `Cache-Control: no-store`, strict Zod `400` with `issues`, `404` on missing user, generic `500` without leaking internals).
  * `src/components/readme/ProfileReadmeStudioClient.tsx` — Dedicated Profile README Studio workbench with 2-tab mode switcher (`Repository README` | `Profile README (@username)`), hydration level badge, 5 completeness pills + fence/table warnings, amber `Save Changes` highlight (`aria-label="Save Draft"`), clean unsaved banner, `useRegisterUnsavedGuard` + `beforeunload`, collapsible 1-minute publish guide, contextual guidance banner when `analyzedRepoCount === 0`, and 50/50 split-pane editor + XSS-safe `ReadmePreview`.
  * `src/app/dashboard/readme/profile/page.tsx` — Authenticated `force-dynamic` Server Component inside shared `DashboardLayout` (zero duplicate `<aside>`).
  * `tests/profile-readme.test.ts` — 15 unit/integration/SSR/security tests covering all 3 hydration levels, `DRAFT` vs `PUBLISHED` badge gating, non-fork top-5 language aggregation, Shields.io escaping, `socialLinksJson` key preservation, pre-DB Zod validation, auth/error handling on `/api/readme/profile`, and SSR rendering/security checks.
* **Files Modified:**
  * `src/services/readme-template.ts` — Extracted and exported `validateGfmTablesAndFences` so both Repository README and Profile README evaluators share identical backslash-aware GFM pipe counting (`BUG-06-01` fix) and code-fence validation without duplication.
  * `src/components/readme/ReadmeStudioClient.tsx` — Added optional `username?: string` prop and matching 2-tab mode switcher (`Repository README` active | `Profile README (@username)` via `GuardedDashboardLink`).
  * `src/app/dashboard/readme/[repoId]/page.tsx` — Passes authenticated user `username` to `ReadmeStudioClient`.
  * `src/app/dashboard/readme/page.tsx` — Preserves redirect to `/dashboard/readme/<firstRepoId>` when synced repos exist; adds secondary `Create Profile README` CTA linking to `/dashboard/readme/profile` in the 0-repo empty state.
* **Alignment Check (`AGENTS.md` §7 / `FUTURE_EXTENSIONS.md` `EXT-03`):** Zero changes to `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, `vitest.config.ts`, or frozen `v1.0.0` reports; single source of truth maintained (no duplicate profile/skills form inside Profile README Studio); zero third-party image widgets embedded.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0` errors, `0` warnings |
| `pnpm typecheck` | `PASS` | `PASS` | `TypeScript strict` (`0` errors) |
| `pnpm test:coverage` | `PASS` | `PASS` | `630/630` tests (`35` files, incl. `24/24` in `tests/qa/v1.1/ext-03.qa.test.ts`), Coverage: `96.22%` overall lines (`profile-readme-template.ts`: `99.36%`, `profile-readme.service.ts`: `95.72%`, `api/readme/profile/route.ts`: `93.93%`, `readme-template.ts`: `98.69%`) |
| `pnpm build` | `PASS` | `PASS` | Production Next.js build succeeded (`ƒ /api/readme/profile`, `ƒ /dashboard/readme/profile`) |
| `gitleaks git . --redact` | `PASS` | `PASS` | `140` commits scanned, `0` secrets |
| `docker build` | `PASS` | `PASS` | Verified on PR #28 CI (`Lint, Typecheck, Tests, Security & Docker Build` in `2m20s`, run `51548684668`) |

* **First-Pass CI Status:** `PASS` *(PR #28 passed all CI gates on first run in `2m20s`, run `51548684668`; OpenCode Independent QA Retest #1 `PASS` — `1/1` defect `VERIFIED`, `0 OPEN`)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):** None (`0` lint errors, `0` TypeScript errors, `605/605` Vitest passing on first run).
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Reusing `validateGfmTablesAndFences`, `ReadmePreview`, and `useRegisterUnsavedGuard` kept the `EXT-03` implementation modular, XSS-safe, and free of schema or dependency changes while achieving `94.01%–97.26%` line coverage across all new backend/API modules.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO` *(awaiting OpenCode QA & Senior Architect PR review)*
* **Staging Preview / `/api/health` Verified:** `NO`

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-24) — Resolution of OpenCode QA Run #1 Defect (`BUG-EXT-03-01`)
* **Branch / PR:** `feature/ext03-github-profile-readme` → Target `develop`
* **Trigger:** OpenCode Independent QA Run #1 (`agent/test_reports/v1.1-extensions/TEST-EXT-03_github-profile-readme.md`) returned `FAIL (Blocked)` with 1 Low defect (`BUG-EXT-03-01`): unescaped `)` and `|` in Profile README Markdown link destinations truncated rendered `<a href>` links and broke GFM Featured Projects table column parity (`TC-EXT03-21`, `TC-EXT03-22`).
* **Issues Addressed:**
  * `BUG-EXT-03-01` (`src/services/profile-readme-template.ts`): Added exported `escapeMarkdownLinkDestination(href)` percent-encoding `(`, `)`, `|`, `<`, `>`, `\`, `"`, `'`, and whitespace in Markdown link destinations, and applied it across `formatLinkedBadge` (GitHub, LinkedIn, Email `mailto:`, and Live Portfolio badges), Featured Projects table row links, and the 0-project fallback link.
* **Changes Applied:**
  * `src/services/profile-readme-template.ts` — Exported `escapeMarkdownLinkDestination` and escaped all rendered Markdown link destinations without altering display labels or existing URL sanitization.
  * `tests/profile-readme.test.ts` — Added dedicated `BUG-EXT-03-01` regression test verifying `escapeMarkdownLinkDestination`, GFM table validity (`hasValidGfmTables === true`), and intact `ReadmePreview` `<a href>` destinations for `mailto:` and `https:` URLs containing `)` and `|`.
* **Re-Verification Results (Pre-Retest #1):**
  * `pnpm lint`: `PASS` (`0` errors, `0` warnings)
  * `pnpm typecheck`: `PASS` (`0` errors)
  * `pnpm test:coverage`: `PASS` (`35/35` files, `628/628` tests incl. `22/22` in `tests/qa/v1.1/ext-03.qa.test.ts`, `96.22%` overall lines; `profile-readme-template.ts` `99.36%`, `profile-readme.service.ts` `95.72%`, `api/readme/profile/route.ts` `93.93%`)
  * `pnpm build`: `PASS` (`Compiled successfully in 10.7s`)
