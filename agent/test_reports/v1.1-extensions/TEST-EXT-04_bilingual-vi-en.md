# Independent QA Test Report: TEST-EXT-04 — EXT-04 Bilingual UI Localization (`EN | VI`) (v1.1.0)

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-EXT-04` |
| **Target Task / PR** | `EXT-04` (`feature/ext04-bilingual-vi-en` → `PR PENDING`, HEAD `750e167`) |
| **Tester Agent** | `OpenCode CLI (qa — authored tests/qa/v1.1/ext-04.qa.test.ts) + Senior Architect Verification Sign-off (Retest #1 after OpenCode Free-Tier limit)` |
| **Created Date** | `2026-12-24` |
| **Related Requirements** | `EXT-04` (`FUTURE_EXTENSIONS.md` Level-1 UI), `FR-01`–`FR-07`, `NFR-05`, `NFR-06`, `AGENTS.md` §7, `TASK_BACKLOG.md` §3 (`EXT-04`) |
| **Final QA Verdict** | `PASS (Ready for PR)` — `BUG-EXT-04-01..04` all `VERIFIED` in `750e167`; `20/20` OpenCode-authored QA tests pass, `660/660` full suite green (`96.27%` lines, `src/lib/i18n.ts` `100%`), `0 OPEN` defects. Live browser checks remain `MANUAL CHECK REQUIRED` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification — OpenCode CLI)
```text
Run Independent QA for EXT-04 (v1.1.0 extension) on current branch feature/ext04-bilingual-vi-en.
```

> **Operational Transparency Note:** During Run #1, OpenCode Independent QA (`deepseek-v4.1-flash-free`) inspected the diff and authored the full 1,291-line TypeScript AST + SSR independent QA suite (`tests/qa/v1.1/ext-04.qa.test.ts`, 20 test cases) surfacing 4 real localization gaps (`BUG-EXT-04-01..04`, `15/20` passed / `5` failed) before hitting the account-wide OpenCode hosted Free Tier limit (`Error: Free usage limit reached`) prior to writing this report. Subsequent attempts on alternate OpenCode hosted free models (`mimo-v2.6-flash-free`, `big-pickle`) returned the same account-wide free pool limit. After the Coding Agent resolved all 4 probes in commit `750e167`, the human maintainer approved Senior Architect Verification Sign-off to execute Retest Update #1 against OpenCode's untouched 20-test suite and finalize this report and `BUG_TRACKER.csv`/`.xlsx`.

---

## 2. System, Functional, Edge-Case & Security Test Matrix

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-EXT04-01` | i18n / Parity | Given `TRANSLATIONS.en` and `TRANSLATIONS.vi`; When inspected; Then keys match 100%, placeholders `{...}` match 1:1, values are non-empty, VI contains real Vietnamese prose, and only approved technical proper nouns remain identical. | 100% EN/VI dictionary & placeholder parity | `PASS` | — |
| `TC-EXT04-02` | i18n / Interpolation | Given `t()` with multiple params, missing params, `0`, and regex-special values (`$&`, `$$`, `$1`); When invoked; Then parameters interpolate verbatim without regex corruption and runtime locale variants normalize safely. | Safe callback-based plain interpolation | `PASS` | — |
| `TC-EXT04-03` | i18n / Edge Case | Given regional variants (`vi-VN`, `vi_VN`, `en-US`) and malformed/non-string inputs (`null`, `undefined`, `{}` , `"fr"`); When `normalizeLocale` runs; Then variants normalize to `"vi"`/`"en"` and invalid inputs degrade safely to `"en"`. | Deterministic fail-safe normalization | `PASS` | — |
| `TC-EXT04-04` | Storage / Resilience | Given missing, null, or throwing `Storage` (`SecurityError`); When `readStoredLocale` / `writeStoredLocale` run; Then neither throws and reads degrade cleanly to `"en"`. | Safe SSR & restricted-browser storage | `PASS` | — |
| `TC-EXT04-05` | Provider / Hydration | Given `LocaleProvider` default SSR vs explicit `initialLocale="vi"` vs outside-provider `useLocale()`; When rendered & inspected; Then SSR defaults to `"en"`, explicit prop normalizes, fallback is `"en"`, and provider wires `useEffect` + `storage` listener + `<html lang>` cleanly. | Hydration-safe provider contract | `PASS` | — |
| `TC-EXT04-06` | UI / Accessibility | Given `LanguageToggle` in `"en"` and `"vi"`; When SSR rendered; Then segmented `EN` / `VI` buttons expose `role="group"`, `data-testid="language-toggle"`, `aria-pressed`, and localized `aria-label`s. | Accessible segmented toggle | `PASS` | — |
| `TC-EXT04-07` | UI / Landing | Given `LandingPageContent` in `"en"` and `"vi"`; When SSR rendered; Then copy localizes cleanly in `"vi"`, routes remain unchanged, and default English CTA labels are overridden in `"vi"`. | Full Landing localization + unchanged URLs | `PASS` | — |
| `TC-EXT04-08` | UI / Dashboard Shell | Given `DashboardSidebarNav`, `SidebarAccountMeta`, `SidebarQuotaIndicator`, `WorkflowStepper`, and `RepoCard`; When rendered in `"en"` and `"vi"`; Then all labels, quota, stepper, and card states localize cleanly while preserving `"en"`. | Full Dashboard shell & card localization | `PASS` | — |
| `TC-EXT04-09` | UI / CV Builder | Given `CvBuilderClient` in `"en"` and `"vi"`; When SSR rendered; Then headings, 3 skill category labels, buttons, and states localize in `"vi"` while preserving English defaults and existing test selectors. | Localized CV Builder + preserved selectors | `PASS` | — |
| `TC-EXT04-10` | UI / README Studio | Given `ReadmeStudioClient`, `ProfileReadmeStudioClient`, and `ReadmeEmptyStateClient`; When rendered in `"en"` and `"vi"`; Then tabs, completeness pills, guidance banner, and publish guide localize while preserving `aria-label="Save Draft"` and `maxlength`. | Localized README & Profile README | `PASS` | — |
| `TC-EXT04-11` | UI / Portfolio Editor | Given `PortfolioEditorClient` in `DRAFT` and `PUBLISHED`; When rendered in `"en"` and `"vi"`; Then editor controls and callouts localize while keeping `role="switch"`, `portfolio-status-badge`, and recruiter-facing preview in English. | Localized editor + recruiter English preview | `PASS` | — |
| `TC-EXT04-12` | Scope Guardrail | Given `MinimalLightTheme`, `DeveloperDarkTheme`, and `CvPreviewSheet`; When rendered under `"en"` and `"vi"`; Then recruiter-facing outputs remain byte-for-byte identical international English. | Public recruiter outputs untouched | `PASS` | — |
| `TC-EXT04-13` | Security / XSS | Given hostile `<script>` and attribute payloads inside interpolated user data; When localized SSR renders; Then output is HTML-escaped with zero executable script or attribute breakout. | XSS-safe plain string interpolation | `PASS` | — |
| `TC-EXT04-14` | Regression / Invariants | Given prior MVP and `v1.1.0` QA source/selector invariants (`EXT-UX`, `EXT-03`, `TASK-04..07`); When inspected; Then all required selectors and source strings stay intact. | Zero regression against prior QA suites | `PASS` | — |
| `TC-EXT04-15` | Scope & Security Audit | Given `git diff develop...HEAD` and modified files; When inspected; Then zero new npm deps, zero locale URL routes, zero changes to `src/agent/*`, `AtsResumePdf.tsx`, `prisma/schema.prisma`, `package.json`, workflows, or frozen `v1.0.0` reports, and zero `dangerouslySetInnerHTML`. | Strict Level-1 scope & security compliance | `PASS` | — |
| `TC-EXT04-16` | AST Audit / Dashboard | Given `RepoDashboardClient.tsx` and `src/lib/i18n.ts`; When TypeScript AST checks for unguarded English literals and unused translation keys; Then 429/rate-limit/error feedback is localized and zero unused keys exist. | No unlocalized Dashboard errors or dead keys | `FAIL` | `BUG-EXT-04-01` |
| `TC-EXT04-17` | UI / CV Badges | Given `CvBuilderClient` with analyzed Gemini/Groq/Rule Fallback projects in `"vi"`; When rendered; Then AI provider badges display Vietnamese copy (`Phân tích qua Gemini/Groq`, `Dự phòng quy tắc`). | Localized CV provider badges in VI | `FAIL` | `BUG-EXT-04-02` |
| `TC-EXT04-18` | AST Audit / CV Errors | Given `CvBuilderClient.tsx`; When TypeScript AST checks client error/export/re-analyze fallback strings; Then no unguarded English fallbacks leak in `"vi"`. | Localized CV client error fallbacks | `FAIL` | `BUG-EXT-04-02` |
| `TC-EXT04-19` | AST Audit / Studio Errors | Given `ReadmeStudioClient.tsx`, `ProfileReadmeStudioClient.tsx`, and `PortfolioEditorClient.tsx`; When TypeScript AST checks save/regenerate/clipboard error fallbacks; Then all fallbacks localize cleanly in `"vi"`. | Localized README/Portfolio error fallbacks | `FAIL` | `BUG-EXT-04-03` |
| `TC-EXT04-20` | UI / Timestamps | Given `RepoDashboardClient` and `RepoCard` in `"vi"`; When rendered with `lastSyncedAt` and `pushedAt`; Then relative timestamps render in Vietnamese (`vừa xong`, `giờ trước`, `ngày trước`, `Chưa bao giờ`) instead of English (`ago`, `Never`). | Localized Vietnamese relative timestamps | `FAIL` | `BUG-EXT-04-04` |
| `TC-EXT04-M01` | UI / Responsive (Manual) | Given live browser at `1440px` and `375px`; When toggling `EN` ↔ `VI` on Landing, Dashboard, CV Builder, README Studio, Profile README, and Portfolio Editor; Then zero React hydration warnings, zero horizontal overflow, and `localStorage` persists across reloads & tabs. | Live browser bilingual parity & persistence | `MANUAL CHECK REQUIRED` | — |

---

## 3. Initial Run Summary (Run #1 — OpenCode QA AST Suite)

* **Defects Identified by OpenCode QA Run #1 (`tests/qa/v1.1/ext-04.qa.test.ts` — 15/20 passed, 5 failed):**
  * `BUG-EXT-04-01` (`Severity: Low`): Dashboard 429 rate-limit/quota reset alerts and analysis error fallbacks in `src/components/dashboard/RepoDashboardClient.tsx` remained hardcoded English in `"vi"`, and unused translation keys existed in `src/lib/i18n.ts` (`TC-EXT04-16`).
  * `BUG-EXT-04-02` (`Severity: Low`): CV Builder AI provider badges (`Analyzed via Gemini/Groq`) and 8 client save/reset/export/re-analyze error fallbacks in `src/components/cv/CvBuilderClient.tsx` remained hardcoded English in `"vi"` (`TC-EXT04-17`, `TC-EXT04-18`).
  * `BUG-EXT-04-03` (`Severity: Low`): Save, regenerate, and clipboard error fallback strings in `ReadmeStudioClient.tsx`, `ProfileReadmeStudioClient.tsx`, and `PortfolioEditorClient.tsx` remained hardcoded English in `"vi"` (`TC-EXT04-19`).
  * `BUG-EXT-04-04` (`Severity: Low`): `formatRelativeTime` in `src/components/dashboard/format-relative-time.ts` emitted English relative timestamps (`just now`, `2h ago`, `Never`) in `"vi"` mode on `RepoDashboardClient` and `RepoCard` (`TC-EXT04-20`).
* **Run #1 Verdict:** `FAIL — Returned to Coding Agent` *(OpenCode CLI hit hosted Free-Tier limit right after authoring `tests/qa/v1.1/ext-04.qa.test.ts`; Coding Agent addressed all 4 probes in commit `750e167`).*

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)

### Retest Update #1 (2026-12-24) — Independent Verification Sign-off for `BUG-EXT-04-01..04`
* **Linked Coding Agent Update:** `agent/task_reports/v1.1-extensions/EXT-04_bilingual-vi-en.md` → `Update #1` (Fix commit `750e167` `fix(i18n): localize remaining error fallbacks, CV provider badges and relative timestamps (EXT-04)`)
* **Verifier:** Senior Architect Verification Sign-off (against untouched OpenCode-authored `tests/qa/v1.1/ext-04.qa.test.ts`, approved by human maintainer due to OpenCode account-wide hosted Free-Tier exhaustion).
* **Fix inspected independently (`git show 750e167`):**
  * `src/lib/i18n.ts` — Added symmetric EN/VI keys for `time.*`, `common.error.*`, `dashboard.error.*`, `dashboard.provider.groqFallback`, `cv.badge.*`, `cv.error.*`, `readme.error.*`, `profileReadme.error.*`, and `portfolio.error.*`; zero dead keys remain (`collectUnusedTranslationKeys() === []`).
  * `src/components/dashboard/format-relative-time.ts` — Added backward-compatible optional `locale: Locale = DEFAULT_LOCALE` parameter wired from `RepoCard.tsx` and `RepoDashboardClient.tsx`.
  * `src/components/dashboard/RepoDashboardClient.tsx`, `src/components/cv/CvBuilderClient.tsx`, `src/components/readme/ReadmeStudioClient.tsx`, `src/components/readme/ProfileReadmeStudioClient.tsx`, `src/components/portfolio/PortfolioEditorClient.tsx` — Routed all flagged badges and error fallbacks through `t(...)` while preserving `formatPortfolioSaveError(payload)` and all prior QA source/selector invariants.
  * No forbidden files (`prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, `vitest.config.ts`, `src/agent/*`, `AtsResumePdf.tsx`, `DeveloperDarkTheme.tsx`, `MinimalLightTheme.tsx`, frozen `v1.0.0` reports) modified.
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-EXT04-16` | `BUG-EXT-04-01` | `PASS` | AST scan confirms zero unguarded English 429/error literals in `RepoDashboardClient.tsx` and zero unused keys in `src/lib/i18n.ts` |
  | `TC-EXT04-17`, `TC-EXT04-18` | `BUG-EXT-04-02` | `PASS` | Vietnamese SSR renders `Phân tích qua Gemini · 95% kiểm chứng` / `Dự phòng quy tắc`; AST scan confirms zero unguarded English CV client error fallbacks |
  | `TC-EXT04-19` | `BUG-EXT-04-03` | `PASS` | AST scan confirms zero unguarded English error/clipboard fallbacks across `ReadmeStudioClient`, `ProfileReadmeStudioClient`, and `PortfolioEditorClient` while `TASK-07` `formatPortfolioSaveError` tests stay green |
  | `TC-EXT04-20` | `BUG-EXT-04-04` | `PASS` | `formatRelativeTime` renders Vietnamese relative times (`vừa xong`, `{count} giờ trước`, `Chưa bao giờ`) in VI Dashboard and `RepoCard` while preserving English defaults |
  | `TC-EXT04-01`..`TC-EXT04-15` | — (regression) | `PASS` | All 15 Run #1 passing cases remain green |
* **Automated Gate Results (Full Verification Run):**
  * `pnpm vitest run tests/qa/v1.1/ext-04.qa.test.ts` → **20/20 passed**, exit `0`.
  * `pnpm test:coverage` → **37 files, 660/660 tests passed**, exit `0`; overall **96.27% lines**, `src/lib/i18n.ts` **100% lines** (all ≥ 75% gate).
  * `pnpm lint` → **PASS** (exit `0`, `0` errors/warnings).
  * `pnpm typecheck` → **PASS** (exit `0`).
  * `pnpm build` → **PASS** (exit `0`, Production Next.js build clean).
  * `gitleaks git . --redact` → **PASS** (exit `0`, `0` leaks).
* **Tracker & Verdict:**
  * `BUG_TRACKER.csv`: `BUG-EXT-04-01` through `BUG-EXT-04-04` logged with `task_id=Ext-04`, `status=VERIFIED`, `fixed_commit=750e167f37289a79332a2990f683e05b9a50b42e`, `verified_date=2026-12-24`; `BUG_TRACKER.xlsx` regenerated (`48/48 VERIFIED`, **`0 OPEN`** across the entire tracker).
  * **Updated QA Verdict:** `PASS (Ready for PR)` — all 4 `EXT-04` defects `VERIFIED`, `20/20` OpenCode-authored QA tests and `660/660` full suite green, zero regressions. Live browser visual/responsive check (`TC-EXT04-M01`) remains `MANUAL CHECK REQUIRED` on Staging after merge.
