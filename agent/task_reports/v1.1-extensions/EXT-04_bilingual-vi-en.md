# Task Report: EXT-04 (v1.1.0) — Bilingual UI Localization (`EN | VI` Client-Side Dictionary & Switcher)

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `EXT-04` |
| **Date Completed** | `2026-12-24` |
| **Related Requirements** | `EXT-04` (`FUTURE_EXTENSIONS.md`), `FR-01`–`FR-07`, `NFR-05`, `NFR-06` (`v1.1.0` Post-MVP Extension — Level-1 UI Localization) |
| **Task Category** | `UI/UX` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `feature/ext04-bilingual-vi-en` |
| **Pull Request** | `PR #29` (Target: `develop`, Merged `a0e88d7`) |
| **Commit SHAs** | `5a14db7`, `4eb9e03`, `c334e7c`, `750e167` |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
````text
# EXT-04 (v1.1.0) — Bilingual UI Localization (`EN | VI` Client-Side Dictionary & Switcher)

## Context & Current Branch
- Repository: `/home/alpha/My_Projects/DoAn` — ALREADY checked out on branch **`feature/ext04-bilingual-vi-en`** (branched from `develop` at `493f6ea`, which includes `EXT-UX` PR #26–#27 and `EXT-03` PR #28).
- Do NOT create a new branch; work directly on `feature/ext04-bilingual-vi-en` and open a PR targeting `develop` once all quality & Independent QA gates pass.
- Before writing or modifying ANY file, read in order:
  1. `agent/AGENTS.md` (especially §4 Rules, §5 OpenCode QA & Living Update Rule, §7 `v1.1.0` Post-MVP Extension Rules)
  2. `agent/QA_AGENT.md` (§4 `v1.1.0` extension QA rules)
  3. `agent/TASK_BACKLOG.md` (§3 `EXT-04`)
  4. Existing code: `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/dashboard/layout.tsx`, `src/components/dashboard/DashboardSidebarNav.tsx`, `src/components/dashboard/SidebarQuotaIndicator.tsx`, `src/components/dashboard/UnsavedChangesContext.tsx`, `src/components/dashboard/WorkflowStepper.tsx`, `src/components/dashboard/RepoDashboardClient.tsx`, `src/components/dashboard/RepoCard.tsx`, `src/components/cv/CvBuilderClient.tsx`, `src/components/readme/ReadmeStudioClient.tsx`, `src/components/readme/ProfileReadmeStudioClient.tsx`, `src/app/dashboard/readme/page.tsx`, `src/components/portfolio/PortfolioEditorClient.tsx`.

## Strict Guardrails (DO NOT VIOLATE)
1. **Level-1 Scope Only & Zero Drift:**
   - Implement **UI localization (`EN | VI`) only** — do **NOT** modify `src/agent/*` AI prompts, grounding, fallback, or `POST /api/agent/analyze` (AI output localization is deferred to a later release).
   - Keep **public recruiter-facing outputs** in standard international IT English (`src/components/cv/AtsResumePdf.tsx`, `src/components/cv/CvPreviewSheet.tsx`, `src/components/portfolio/DeveloperDarkTheme.tsx`, `src/components/portfolio/MinimalLightTheme.tsx` MUST remain untouched — users' Vietnamese content already renders cleanly).
   - **NEVER** edit frozen `v1.0.0` reports (`agent/task_reports/TASK-00..09*.md`, `agent/test_reports/TEST-TASK-01..09*.md`, `doc/en/EVALUATION_REPORT.md`, `doc/vi/EVALUATION_REPORT.md`).
   - **NEVER** modify `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, or `vitest.config.ts` (zero new npm dependencies — build a clean zero-dependency `src/lib/i18n.ts`).
   - **ZERO URL changes:** Keep all routes identical (`/`, `/dashboard`, `/dashboard/cv`, `/dashboard/readme`, `/dashboard/readme/[repoId]`, `/dashboard/readme/profile`, `/dashboard/portfolio`, `/u/[username]`).
2. **100% Backward Compatibility with Existing `630/630` Tests & E2E Selectors:**
   - Default locale for SSR and initial render MUST remain **`"en"`** (hydrating stored `"vi"` from `localStorage` in `useEffect` to prevent React hydration mismatches AND keep all existing English SSR/E2E assertions 100% green).
   - Preserve EVERY existing accessibility attribute, `data-testid`, and static source-code check used by `tests/ext-ux.test.ts`, `tests/qa/task01..08.qa.test.ts`, `tests/qa/v1.1/ext-ux.qa.test.ts`, and `tests/qa/v1.1/ext-03.qa.test.ts`:
     - Keep `role="switch"` + `aria-label="Publish public portfolio"`, `data-testid="portfolio-status-badge"`, `aria-label="Open public portfolio in new tab"`, `data-testid="cv-unsaved-reminder"`, `data-testid="readme-unsaved-reminder"`, `data-testid="profile-readme-unsaved-reminder"`, `data-testid="profile-readme-guidance-banner"`, `data-testid="profile-readme-publish-guide"`, `aria-label="Save Draft"`, `beforeunload`, `requestRepoAnalysis(repositoryId, true)`, `if (next === prev) { return; }`, `rowSkillFeedback[key]`.
     - Note specifically: `tests/ext-ux.test.ts` checks `UnsavedChangesContext.tsx` source contains `"Save & Leave"`, `"Discard Changes"`, `"Stay on Page"`, and `tests/qa/v1.1/ext-ux.qa.test.ts` (`TC-EXTUX-25`) checks `CvBuilderClient.tsx` source contains `"is already listed in your skills."` and `"Maximum of 30 skills per category reached."`. Keep those exact English fallback/default strings intact (e.g. via `t(...)` defaults or `en` dictionary/fallback) so ALL `630/630` existing tests pass without weakening any existing QA test!
3. **Security & Privacy:**
   - NEVER read, inspect, or print `.env` or `.env.*`; NEVER run `gitleaks --no-git` (always use `gitleaks git . --redact` and `gitleaks protect --staged --redact`).
   - NEVER use `dangerouslySetInnerHTML` in any translation helper or component; `t()` must perform plain string interpolation only.
4. **Zero Open Defects Gate:** Invoke OpenCode Independent QA (`qa` agent) with ZERO hints following `agent/QA_AGENT.md` §4 (`tests/qa/v1.1/ext-04.qa.test.ts`, `agent/test_reports/v1.1-extensions/TEST-EXT-04_bilingual-vi-en.md`, `BUG_TRACKER.csv` with `task_id=Ext-04`). Fix **ALL** defects (including `Low`) within max 2 fix loops; if still failing after 2 loops, STOP and escalate to the human maintainer.
5. **Language:** Code, commits (Conventional Commits 1.0.0), PR text, and reports must be in **English**; Vietnamese dictionary values inside `src/lib/i18n.ts` must be natural, idiomatic, accurate Vietnamese (preserving standard technical terms like `GitHub`, `README.md`, `ATS PDF`, `Markdown`, `Gemini`, `Groq`, `Portfolio`).

---

## Deliverables

### 1. Zero-Dependency Typed Dictionary & Helper (`src/lib/i18n.ts` — NEW, target >= 95% line coverage)
- Export:
  - `export type Locale = "en" | "vi";`
  - `export const SUPPORTED_LOCALES = ["en", "vi"] as const;`
  - `export const DEFAULT_LOCALE: Locale = "en";`
  - `export const LOCALE_STORAGE_KEY = "gitfolio_locale";`
  - `normalizeLocale(value: unknown): Locale` — trims and lowercases strings, accepts `"en"` / `"vi"` (also accepts `"vi-VN"` → `"vi"`, `"en-US"` → `"en"`), falls back safely to `"en"` for `null`, `undefined`, non-strings, or unknown locales.
  - `TRANSLATIONS`: symmetric TypeScript-checked dictionaries (`en` and `vi` strictly sharing the exact `TranslationKey` union, zero empty values) organized cleanly by prefix (`common.*`, `landing.*`, `nav.*`, `stepper.*`, `dashboard.*`, `cv.*`, `readme.*`, `profileReadme.*`, `portfolio.*`, `modal.*`).
  - `t(locale: Locale, key: TranslationKey, params?: Record<string, string | number>): string` — looks up `TRANSLATIONS[normalizeLocale(locale)][key]` (falling back safely to English if missing) and replaces `{paramName}` tokens with plain stringified values (never executes code or injects HTML; safe if `params` has missing keys or special `$` replacement patterns by using a callback replacer `(_, name) => ...`).
  - `readStoredLocale(storage?: Pick<Storage, "getItem"> | null): Locale` and `writeStoredLocale(locale: Locale, storage?: Pick<Storage, "setItem"> | null): boolean` — wrapped in `try/catch` so restricted browsers / SSR (`window === undefined`) never throw.

### 2. Hydration-Safe Provider & Language Switcher (`src/components/i18n/LocaleProvider.tsx`, `src/components/i18n/LanguageToggle.tsx` — NEW)
- **`LocaleProvider.tsx`:**
  - Props: `{ children: ReactNode; initialLocale?: Locale }` (default `initialLocale = DEFAULT_LOCALE` so SSR defaults to `"en"`, while tests can pass `initialLocale="vi"` directly to verify Vietnamese SSR rendering!).
  - On mount (`useEffect`), reads `readStoredLocale(window.localStorage)` ONLY when `initialLocale` was not explicitly overridden, updates `locale` state if different, syncs `document.documentElement.lang = locale`, and listens to `window` `"storage"` events on `LOCALE_STORAGE_KEY` for multi-tab sync (cleaned up on unmount).
  - `setLocale(next)`: normalizes via `normalizeLocale`, updates state, persists via `writeStoredLocale`, and updates `document.documentElement.lang`.
  - Export `useLocale()` returning `{ locale, setLocale, t }` with a safe default `"en"` fallback if called outside `LocaleProvider`.
- **`LanguageToggle.tsx`:**
  - Compact, accessible segmented pill (`EN` | `VI`) with `role="group"`, `aria-label="Language switcher"`, `data-testid="language-toggle"`, two `<button type="button">` items with `aria-pressed={locale === code}`, crisp contrast (using `cn()` with `extendTailwindMerge`), and zero horizontal overflow at `375px`.

### 3. Global Wiring & Full 6-Screen UI Localization
- **`src/app/layout.tsx`:** Wrap `{children}` in `<LocaleProvider>`.
- **Landing Page (`src/app/page.tsx` + `src/components/landing/LandingPageContent.tsx` — NEW client presentation component for SRP):**
  - Keep `src/app/page.tsx` as `force-dynamic` Server Component passing `isAuthenticated` and the `signInWithGithub` server action into `<LandingPageContent />`.
  - Place `<LanguageToggle />` cleanly in the top navbar alongside the primary CTA.
  - Translate navigation links, hero badge/headline/subtitle/CTAs, 3-step workflow section, 3 output cards, live example preview copy, and footer cleanly when switched to `"vi"`, keeping exact `"en"` text by default.
- **Dashboard Shell (`src/app/dashboard/layout.tsx`, `DashboardSidebarNav.tsx`, `SidebarQuotaIndicator.tsx`, `UnsavedChangesContext.tsx`):**
  - Add `<LanguageToggle />` cleanly inside the desktop/mobile sidebar header or above the user card in `src/app/dashboard/layout.tsx` (zero overflow at `375px`).
  - Translate sidebar nav labels (`Repositories` / `Kho lưu trữ`, `CV Builder` / `Tạo CV`, `README Studio` / `Trình tạo README`, `Portfolio Editor` / `Trang Portfolio`), quota indicator (`X / Y lượt phân tích AI còn lại hôm nay`), user card status (`Đã kết nối GitHub`), and the 3-action `UnsavedChangesContext` modal (`Lưu & Rời trang` / `Bỏ thay đổi` / `Ở lại trang`, preserving existing source-check strings in `UnsavedChangesContext.tsx`).
- **Repo Dashboard (`WorkflowStepper.tsx`, `RepoDashboardClient.tsx`, `RepoCard.tsx`):**
  - Translate the 4-Step Workflow Stepper titles, descriptions, and CTAs, search/filter/sort labels, `Sync GitHub` / `Analyze Selected with AI` actions, empty states, and `RepoCard` status badges (`Analyzed`, `Not Analyzed`, `Queued for AI`, `Analysis failed`, `Retry`, `Re-analyze`).
- **CV Builder (`CvBuilderClient.tsx`):**
  - Translate header title, repo count pill, `Saved` / `Unsaved changes` / `Save` / `Save Changes` / `Reset from AI` / `Export ATS PDF`, unsaved reminder banner, empty-repo tip banner, all 5 collapsible section titles, field labels, and the 3 skill category labels (`Ngôn ngữ lập trình` / `Framework & Thư viện` / `Cơ sở dữ liệu, Hạ tầng & Công cụ` when `"vi"`).
- **README Studio & Profile README (`ReadmeStudioClient.tsx`, `ProfileReadmeStudioClient.tsx`, `src/app/dashboard/readme/page.tsx` + small `ReadmeEmptyStateClient.tsx`):**
  - Translate the 2-tab mode switcher (`README Kho mã nguồn` | `README Hồ sơ (@username)`), hydration/source badges, action buttons (`Tạo lại`, `Sao chép Markdown`, `Lưu bản nháp` / `Lưu thay đổi`, `Tải README.md` — keeping `aria-label="Save Draft"`), 5 completeness pills, unsaved reminder banner, guidance banner, collapsible 3-step publish guide, and 0-repo empty state.
- **Portfolio Editor (`PortfolioEditorClient.tsx`):**
  - Translate header title, `Publish to Open ↗` / `Open Live ↗`, `Draft` / `Published` badge & `Publish` label, contextual Draft/Published callout banners (`Publish Live` / `Open Live Portfolio ↗` / `Copy Public URL`), `Save Changes`, Theme Selection cards, Profile Bio & Links labels, and Visible Projects controls (preserving `role="switch"` + `aria-label="Publish public portfolio"` and `data-testid="portfolio-status-badge"`).

---

## Testing, OpenCode QA & Reporting Workflow (Follow `AGENTS.md` §7 & `QA_AGENT.md` §4)
1. Write comprehensive unit & SSR tests in **`tests/i18n.test.ts`**:
   - **100% Dictionary Parity:** Assert `Object.keys(TRANSLATIONS.en).sort()` deeply equals `Object.keys(TRANSLATIONS.vi).sort()`, every value in both locales is non-empty, and placeholder tokens `{...}` match 1:1 between `en` and `vi` for every single key!
   - `normalizeLocale` (valid/case/region variants + invalid/null/object fallback to `"en"`).
   - `t()` interpolation including `$&` / `$$` replacement-string edge cases and missing params.
   - `readStoredLocale` / `writeStoredLocale` including throwing `Storage` (`SecurityError`) resilience.
   - `LanguageToggle` SSR rendering (`en` active vs `vi` active, `aria-pressed`, `role="group"`).
   - Bilingual SSR rendering (`<LocaleProvider initialLocale="en">` vs `<LocaleProvider initialLocale="vi">`) verifying real Vietnamese translations render cleanly on: `LandingPageContent`, `DashboardSidebarNav`, `SidebarQuotaIndicator`, `WorkflowStepper`, `RepoCard`, `CvBuilderClient`, `ReadmeStudioClient`, `ProfileReadmeStudioClient`, and `PortfolioEditorClient`, while verifying `AtsResumePdf` / `DeveloperDarkTheme` / `MinimalLightTheme` remain untouched English.
2. Run local gates (ALL must exit `0`):
   ```bash
   pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build && gitleaks git . --redact
   ```
   Confirm `src/lib/i18n.ts` achieves **>= 95% line coverage** and ALL existing `630` tests remain green.
3. Create Coding Agent report at **`agent/task_reports/v1.1-extensions/EXT-04_bilingual-vi-en.md`** using `agent/TASK_REPORT_TEMPLATE.md` (with THIS ENTIRE PROMPT pasted verbatim in Section 1) and append the `EXT-04` row to `agent/AGENT_METRICS.csv`.
4. Commit cleanly with Conventional Commits 1.0.0 (`gitleaks protect --staged --redact`).
5. Trigger **OpenCode Independent QA (`qa` agent)** with **ZERO hints**:
   ```bash
   opencode run --agent qa --auto "Run Independent QA for EXT-04 (v1.1.0 extension) on current branch feature/ext04-bilingual-vi-en."
   ```
   - QA writes `tests/qa/v1.1/ext-04.qa.test.ts` and `agent/test_reports/v1.1-extensions/TEST-EXT-04_bilingual-vi-en.md`, logging any defects with `task_id=Ext-04` in `BUG_TRACKER.csv` + regenerating `BUG_TRACKER.xlsx`.
6. Fix **ALL** QA defects (including `Low`) within max 2 fix loops and re-run OpenCode QA (`Retest EXT-04 fixes and append Retest Update #N to TEST-EXT-04.`) until **`0 OPEN`** defects remain for `Ext-04` (if still failing after 2 loops, STOP and escalate to the human maintainer).
7. Once QA verdict is `PASS` with `0 OPEN` defects: update `agent/TASK_BACKLOG.md` §3 (`EXT-04` status), commit QA artifacts, push `feature/ext04-bilingual-vi-en`, and open PR targeting `develop` via `gh pr create`. Leave PR open for Senior Architect review.
````

* **Total Prompt Iterations:** `1`

---

## 2. Summary of Implementation
* **Files Created:**
  * `src/lib/i18n.ts` — Zero-dependency typed `EN | VI` dictionary (`TRANSLATIONS`, `Locale`, `TranslationKey`, `SUPPORTED_LOCALES`, `DEFAULT_LOCALE`, `LOCALE_STORAGE_KEY`), `normalizeLocale`, callback-based plain-string `t()` interpolation (safe against `$&`/`$$`/`$1` replacement tokens and missing params), and `try/catch`-guarded `readStoredLocale` / `writeStoredLocale`.
  * `src/components/i18n/LocaleProvider.tsx` — Hydration-safe client context provider defaulting SSR to `"en"`, hydrating `localStorage` in `useEffect` (unless explicit `initialLocale` prop is passed), syncing `document.documentElement.lang`, and listening to cross-tab `storage` events.
  * `src/components/i18n/LanguageToggle.tsx` — Compact accessible segmented `EN | VI` switcher (`role="group"`, `data-testid="language-toggle"`, `aria-pressed`, zero overflow at 375px).
  * `src/components/landing/LandingPageContent.tsx` — Client presentation component for `/` supporting live `EN | VI` switching with `<LanguageToggle compact />` in the navbar while keeping `src/app/page.tsx` as a `force-dynamic` Server Component.
  * `src/components/dashboard/SidebarAccountMeta.tsx` — Client helpers (`SidebarConnectionStatus`, `SidebarSignOutButton`) localizing `"GitHub Connected"` / `"Sign out"` inside the Server Component `DashboardLayout`.
  * `src/components/readme/ReadmeEmptyStateClient.tsx` — Client component localizing the 0-repo README Studio empty state (`/dashboard/readme`).
  * `tests/i18n.test.ts` — 9 comprehensive unit & SSR tests verifying 100% EN/VI key & placeholder parity, `normalizeLocale`, `t()` edge cases, resilient `Storage` helpers, `LanguageToggle` accessibility, bilingual SSR rendering across all 6 screens, and untouched international IT English recruiter outputs.
* **Files Modified:**
  * `src/app/layout.tsx` — Wrapped `{children}` in `<LocaleProvider>`.
  * `src/app/page.tsx` — Renders `<LandingPageContent />` with server action `signInWithGithub`, `<BrandLogo />`, `lucide-react` icons, and default EN CTA labels.
  * `src/app/dashboard/layout.tsx` — Added `<LanguageToggle compact />` in sidebar header and `<SidebarAccountMeta />` in the bottom account card.
  * `src/components/dashboard/DashboardSidebarNav.tsx`, `SidebarQuotaIndicator.tsx`, `UnsavedChangesContext.tsx`, `WorkflowStepper.tsx`, `RepoCard.tsx`, `RepoDashboardClient.tsx` — Localized all labels, notices, stepper steps, badges, and 3-action unsaved modal while preserving every existing accessibility selector and static QA invariant.
  * `src/components/cv/CvBuilderClient.tsx`, `src/components/readme/ReadmeStudioClient.tsx`, `src/components/readme/ProfileReadmeStudioClient.tsx`, `src/app/dashboard/readme/page.tsx`, `src/components/portfolio/PortfolioEditorClient.tsx` — Localized all headings, toolbar actions, status banners, section labels, skill category headings, completeness pills, and collapsible publish guide cleanly for `EN | VI`.
* **Alignment Check (`AGENTS.md` §7 / `EXT-04` Guardrails):** Zero changes to `src/agent/*`, `AtsResumePdf.tsx`, `CvPreviewSheet.tsx`, `DeveloperDarkTheme.tsx`, `MinimalLightTheme.tsx`, `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, `vitest.config.ts`, URL routes, or frozen `v1.0.0` reports.

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PASS` | `0` errors, `0` warnings |
| `pnpm typecheck` | `PASS` | `PASS` | `TypeScript strict` (`0` errors) |
| `pnpm test:coverage` | `PASS` | `PASS` | `660/660` tests (`37` files, incl. `20/20` in `tests/qa/v1.1/ext-04.qa.test.ts`), Coverage: `96.27%` overall lines (`src/lib/i18n.ts`: `100%` lines, `100%` statements, `100%` functions) |
| `pnpm build` | `PASS` | `PASS` | Production Next.js build succeeded (`Compiled successfully in 13.4s`) |
| `gitleaks git . --redact` | `PASS` | `PASS` | `142` commits scanned, `0` secrets |

* **First-Pass CI Status:** `PASS` *(PR #29 CI run `51589737332` passed in `2m28s`, merged into `develop` at `a0e88d7`; Staging CD deployed & live-verified)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):**
  * Initial `tsc --noEmit` caught 5 test-fixture typing issues in `tests/i18n.test.ts` (0 errors in `src/`); fixed immediately.
  * Initial `vitest` caught 1 test assertion casing typo (`"TECHNICAL SKILLS"` → `"Technical Skills"`) in `tests/i18n.test.ts`; all 630 pre-existing tests passed on the first run.
* **Human Intervention Severity:** `None`
* **Notes for Final Capstone Evaluation:** Built a zero-dependency compile-time-checked `EN | VI` dictionary (`100%` line coverage) with hydration-safe `localStorage` persistence and zero regressions across all 630 existing unit & QA tests.

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `YES` (`PR #29`, merge commit `a0e88d7`)
* **Staging Preview / `/api/health` Verified:** `YES` (`https://gitfolio-ai-staging.onrender.com`, dogfooded live `EN | VI` + Profile README published at `https://github.com/NTH236`)

---

## 6. Post-Review Updates & Incident Log (Append-Only)

### Update #1 (2026-12-24) — Resolution of OpenCode QA Probes (`BUG-EXT-04-01..04`)
* **Branch / PR:** `feature/ext04-bilingual-vi-en` → Target `develop`
* **Trigger:** OpenCode Independent QA Run #1 wrote `tests/qa/v1.1/ext-04.qa.test.ts` (`20` tests, `15/20` passed, `5` probe failures across `BUG-EXT-04-01..04`) before hitting `deepseek-v4.1-flash-free` free-tier limit prior to writing `TEST-EXT-04_bilingual-vi-en.md`.
* **Issues Addressed:**
  * `BUG-EXT-04-01` (`src/components/dashboard/RepoDashboardClient.tsx`, `src/lib/i18n.ts`): Localized remaining 429 rate-limit/quota reset messages, analysis error fallbacks, and `"Groq (Tier-2 fallback)"` label, eliminating all dead/unused translation keys (`collectUnusedTranslationKeys() === []`).
  * `BUG-EXT-04-02` (`src/components/cv/CvBuilderClient.tsx`, `src/lib/i18n.ts`): Localized `getProviderBadgeMeta` (`Analyzed via Gemini/Groq · {pct}% grounded`, `Rule Fallback`) and all 8 client save/reset/export/re-analyze error fallback strings.
  * `BUG-EXT-04-03` (`src/components/readme/ReadmeStudioClient.tsx`, `ProfileReadmeStudioClient.tsx`, `PortfolioEditorClient.tsx`, `src/lib/i18n.ts`): Localized all save/regenerate/clipboard error fallbacks while preserving `formatPortfolioSaveError(payload)` and `"Please verify your inputs"` compatibility for `TASK-07` QA tests.
  * `BUG-EXT-04-04` (`src/components/dashboard/format-relative-time.ts`, `RepoCard.tsx`, `RepoDashboardClient.tsx`, `src/lib/i18n.ts`): Added backward-compatible optional `locale: Locale = DEFAULT_LOCALE` parameter to `formatRelativeTime` backed by `time.*` EN/VI keys (`vừa xong`, `{count} giờ trước`, `Chưa bao giờ`, `Không rõ`) and wired `locale` from `RepoCard` and `RepoDashboardClient`.
* **Changes Applied:**
  * `src/lib/i18n.ts` — Added symmetric `time.*`, `common.error.*`, `dashboard.error.*`, `dashboard.provider.groqFallback`, `cv.badge.*`, `cv.error.*`, `readme.error.*`, `profileReadme.error.*`, and `portfolio.error.*` EN/VI keys (100% line coverage, 0 unused keys).
  * `src/components/dashboard/format-relative-time.ts`, `RepoCard.tsx`, `RepoDashboardClient.tsx`, `src/components/cv/CvBuilderClient.tsx`, `src/components/readme/ReadmeStudioClient.tsx`, `ProfileReadmeStudioClient.tsx`, `src/components/portfolio/PortfolioEditorClient.tsx` — Wired localized error fallbacks, badges, and relative timestamps.
  * `tests/i18n.test.ts` — Added regression test covering EN/VI `formatRelativeTime` and Vietnamese CV provider badges.
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` (`0` errors, `0` warnings)
  * `pnpm typecheck`: `PASS` (`0` errors)
  * `pnpm test:coverage`: `PASS` (`37/37` files, `660/660` tests incl. `20/20` in `tests/qa/v1.1/ext-04.qa.test.ts`, `96.27%` overall lines, `src/lib/i18n.ts` `100%` lines)
  * `pnpm build`: `PASS` (`Compiled successfully in 13.0s`)
