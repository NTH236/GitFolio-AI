# Independent QA Test Report: TEST-TASK-05 — Technical CV Builder (/dashboard/cv), Portfolio CV Persistence API & 1-Page ATS PDF Export (FR-05)

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-05` |
| **Target Task / PR** | `TASK-05` (`feature/fr05-cv-builder-pdf` → `PR #15 PENDING MERGE`, target `develop`; commits `d86223d`, `f00448c`, `92de04a`, `1701a2c`, `842421f`, fix `5041a4e`, docs `2293213`, QA `8ac1f27`, fix#2 `ae46bbc`, docs#2 `195d2b3`; diff `develop...HEAD`: 21 files, +6495/−7) |
| **Tester Agent** | `Independent QA Agent (OpenCode CLI qa, Muse Ember 1.1 Free)` |
| **Created Date** | `2026-12-09` |
| **Related Requirements** | `FR-05`, `NFR-01`, `NFR-04`, `NFR-06` (usability notes `NFR-05`) |
| **Final QA Verdict** | `PASS` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for TASK-05 on current branch.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

Executable evidence: `tests/qa/task05.qa.test.ts` (47 tests, `TC-05-01`…`TC-05-47`) with Prisma and `requireAuthSession` mocked at the module boundary; the real `portfolio.service`, real `/api/portfolio` + `/api/portfolio/cv-pdf` routes, real `@react-pdf/renderer` output and real `pdftotext` CLI (Poppler 26.11.0, present on this host) run end-to-end. No `.env`, network, PostgreSQL or live LLM/GitHub keys required. Browser/OAuth/`pdftotext`-visual checks that cannot run headlessly are `MANUAL CHECK REQUIRED` in Section 3.

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-05-01` | Happy Path | Given 8 analyzed candidates, When auto-aggregating, Then top-6 by relevanceScore desc/pushedAt desc, header autofilled | 6 projects ordered 0–5, valid `cvDataSchema`, merged deduped skills | `PASS` | — |
| `TC-05-02` | Edge Case | Given blank displayName/null email/headline and no repos, When aggregating | Header falls back to username, empty valid CV, inputs not mutated | `PASS` | — |
| `TC-05-03` | Happy Path | Given alias/case-variant tech lists, When deduplicating-categorizing | Canonical globally case-insensitive dedupe (Rust/Axum/Tokio/SQLite/PostgreSQL) | `PASS` | — |
| `TC-05-04` | Edge Case | Given duplicate order values 7/7/3 and padded skills/highlights, When normalizing | Stable sort by order, reindex 0–2, trim/filter, within-category dedupe | `PASS` | — |
| `TC-05-05` | Edge Case | Given `Docker/docker/DOCKER` in three categories, When normalizing | Skill appears once globally | `FAIL` | `BUG-05-04` |
| `TC-05-06` | Security / Validation | Given duplicate project `repositoryId`, When parsing `cvDataSchema` | Rejected | `FAIL` | `BUG-05-03` |
| `TC-05-07` | Security / Validation | Given duplicate education/experience `id`, When parsing | Rejected | `FAIL` | `BUG-05-03` |
| `TC-05-08` | Security / Validation | Given `not-an-email`, `javascript:` GitHub URL, `ftp:` repo URL | Rejected; empty optional contacts still valid | `FAIL` | `BUG-05-05` |
| `TC-05-09` | Security / Validation | Given name>120, highlight>320, skill>60, score>1, float order, extra nested field | All rejected by server Zod maxima | `PASS` | — |
| `TC-05-10` | Happy Path | Given empty `cvDataJson={}`, When hydrating | Auto-hydrated from latest `COMPLETED` analysis, `DRAFT` preserved | `PASS` | — |
| `TC-05-11` | Edge Case | Given invalid saved `cvDataJson`, When hydrating | Auto-hydrate instead of crashing | `PASS` | — |
| `TC-05-12` | Happy Path | Given valid saved edits with orders 9/4, When loading | Edits preserved, normalized ascending/reindexed | `PASS` | — |
| `TC-05-13` | Edge Case | Given stored analysis failing `AnalysisResult` schema, When loading repos | Skipped silently, count 0, header-only CV | `PASS` | — |
| `TC-05-14` | Security / Auth | Given missing user row, When hydrating | Typed `PortfolioUserNotFoundError` (404) | `PASS` | — |
| `TC-05-15` | Edge Case | Given slug `P2002` race, winner row appears on re-read | Winner portfolio returned, no failure | `PASS` | — |
| `TC-05-16` | Happy Path | Given 8 analyzed repos, When hydrating | Projects capped at 6, `analyzedRepoCount`=8 (documented semantics) | `PASS` | — |
| `TC-05-17` | Happy Path | Given reordered + hidden projects, When updating | Persisted scoped `where:{userId}`, orders reindexed 0–1 | `PASS` | — |
| `TC-05-18` | Security / Auth | Given project `repositoryId` not owned by user, When updating | `PortfolioValidationError`, nothing persisted | `FAIL` | `BUG-05-03` |
| `TC-05-19` | Happy Path | Given saved edu/exp/LinkedIn, When `resetFromAi:true` | Projects/skills re-aggregated, edu/exp/LinkedIn preserved | `PASS` | — |
| `TC-05-20` | Edge Case | Given `resetFromAi:true` + `cvDataJson` combined | Reset precedence (characterization lock; ambiguity noted, not counted as defect) | `PASS` | — |
| `TC-05-21` | State Machine | Given DRAFT→PUBLISHED→edit→re-publish→DRAFT (Diagram 5B) | `publishedAt` set once, preserved, cleared on DRAFT | `PASS` | — |
| `TC-05-22` | State Machine | Given zero visible projects, When publishing | Rejected; publishing with visible project in same PUT succeeds | `PASS` | — |
| `TC-05-23` | Security / Auth | Given unauthenticated, When calling all 4 endpoints (incl. malformed PDF body) | `401` + `no-store` on all, auth before parsing, no DB access | `PASS` | — |
| `TC-05-24` | Happy Path | Given authenticated + saved CV, When `GET /api/portfolio` | `200 {portfolio,cvData,analyzedRepoCount,isAutoHydrated}` + `no-store` | `PASS` | — |
| `TC-05-25` | Security / Auth | Given session user absent from DB, When `GET /api/portfolio` | Generic `404`, session id not leaked in body | `PASS` | — |
| `TC-05-26` | Happy Path | Given valid `PUT` scrambled orders, When saving via route | `200`, normalized 0–1, update scoped to session `userId` | `PASS` | — |
| `TC-05-27` | Security / Validation | Given malformed JSON, `{}`, `resetFromAi:false`, extra `userId`, bad enums, `cvDataJson:null`, extra nested, 321-char highlight | All `400` + `no-store`, no persistence, no stack leak | `PASS` | — |
| `TC-05-28` | State Machine | Given no visible projects, When `PUT {status:PUBLISHED}` via route | `400` publish-guard message | `PASS` | — |
| `TC-05-29` | Happy Path | Given unsaved valid CV, When `POST /api/portfolio/cv-pdf` | Real `%PDF-` bytes, `application/pdf`, sanitized disposition, `no-store`/`nosniff`/length, FR-08-style `logger.info` telemetry | `PASS` | — |
| `TC-05-30` | Happy Path | Given saved CV in DB, When `GET /api/portfolio/cv-pdf` | `200` PDF whose `pdftotext` contains the saved project title | `PASS` | — |
| `TC-05-31` | Security / Validation | Given malformed/missing/extra/score>1 PDF payloads | All `400` + `no-store` | `PASS` | — |
| `TC-05-32` | Security / Auth | Given DB user missing, When `GET` cv-pdf | `404` + `no-store` | `PASS` | — |
| `TC-05-33` | Security | Given session username with `"`/CRLF/`Evil: 1`, When exporting | Disposition is exactly `GitFolio-CV-qa-Evil-1.pdf`, no CRLF/quote/dotdot in filename | `PASS` | — |
| `TC-05-34` | Security | Given `javascript:`, `data:`, `//evil`, `ftp:`, bare domain, uppercase scheme | Only HTTP(S)/bare-domain accepted by `toSafeHttpUrl` | `PASS` | — |
| `TC-05-35` | Security | Given traversal/quotes/CRLF/blank/200-char usernames | `sanitizePdfFilename` neutralizes all, caps stem, `.pdf` suffix | `PASS` | — |
| `TC-05-36` | Edge Case | Given completely empty profile, When rendering PDF | Valid selectable 1-page PDF, fallback title, no empty sections | `PASS` | — |
| `TC-05-37` | Happy Path | Given hidden + out-of-order visible projects, When rendering | Hidden excluded from `pdftotext`, visible follow `order` | `PASS` | — |
| `TC-05-38` | Edge Case | Given Latin-1/special text (`Café`, `40%`, `<manual>`) | Extracted verbatim by `pdftotext` | `PASS` | — |
| `TC-05-39` | NFR / Threshold | Given small profile, When rendering | ≤500 KB, ≤3000 ms, exactly 1 page | `PASS` | — |
| `TC-05-40` | Functional / NFR | Given Vietnamese name/institution/headline, When rendering + `pdftotext` | Diacritics preserved (`NGUYỄN`, `Đại học Công nghệ Thông tin`) | `FAIL` | `BUG-05-01` |
| `TC-05-41` | NFR / Threshold | Given realistic 6-project × 4-highlight CV, When exporting | Fits advertised 1 page | `FAIL` | `BUG-05-06` |
| `TC-05-42` | NFR / Threshold | Given schema-maximal CV (20×8 highlights), When exporting | ≤500 KB and 1 page | `FAIL` | `BUG-05-06` |
| `TC-05-43` | UI / Responsive | Given preview sheet with hidden project, When rendering | Only visible projects, skills rows, uppercase name; empty-state guidance when none visible | `PASS` | — |
| `TC-05-44` | Edge Case | Given stored DB JSON with duplicate `repositoryId`, When hydrating for the editor | Unique project ids handed to client (handlers address by `repositoryId`) | `FAIL` | `BUG-05-03` |
| `TC-05-45` | UI / Responsive | Given builder SSR with 2 repos | `xl:grid-cols-12` 5/7 split, all section/control labels, no `<aside>`, no `material-symbols`, no demo strings/CDN | `PASS` | — |
| `TC-05-46` | UI / Functional | Given builder SSR, When inspecting inputs | `maxlength` matching server maxima (name 120, highlight 320) | `FAIL` | `BUG-05-02` |
| `TC-05-47` | NFR / Build | Given `next.config.ts` | `serverExternalPackages: ["@react-pdf/renderer"]` retained for standalone Docker build | `PASS` | — |

**Run #1 tally: 37 PASS / 10 FAIL (47 TCs).** Failures cluster into 6 defects below (2 Medium, 4 Low).

---

## 3. Initial Run Summary (Run #1 — System Test)
* **Automated Tests Executed:**
  * QA suite: `pnpm vitest run tests/qa/task05.qa.test.ts` → **37 passed / 10 failed / 47 total** (failures are the defect-encoding cases TC-05-05/06/07/08/18/40/41/42/44/46).
  * Full suite: `pnpm test:coverage` → **318 passed / 10 failed / 328 total, exit 1**; all 281 pre-existing tests pass (incl. TASK-05 coding files `tests/portfolio.service.test.ts` + `tests/portfolio.route.test.ts` + `tests/cv-pdf.test.ts` = 13/13 independently re-run PASS). Vitest emits no coverage table when tests fail, so coverage was measured on the 16 non-`tests/qa/task05` files (exit 0): **92.26% lines overall** (`portfolio.service.ts` **95.48%**, `api/portfolio/route.ts` **100%**, `api/portfolio/cv-pdf/route.ts` **94.28%**) — above the `vitest.config.ts` 75% gate and the TASK-05 ≥75% criterion.
  * `pnpm lint` → **exit 0** (0 errors/warnings); `pnpm typecheck` → **exit 0**; `gitleaks git .` → **exit 0, no leaks found (72 commits scanned)**.
  * Real `pdftotext` (Poppler 26.11.0): small profile = 1 page PASS (TC-05-39); realistic 6-project CV = **2 pages** (TC-05-41 FAIL); schema-maximal CV = **17 pages, 34,422 bytes** (TC-05-42 FAIL, size PASS); Vietnamese profile extracts garbled (TC-05-40 FAIL).
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (no browser/jsdom in this environment; SSR + code inspection only):
  1. Open `/dashboard/cv` logged-in at 1440px and 375px: confirm shared 240px sidebar shell (no duplicate), split-pane stacking, zero horizontal overflow, collapsible sections.
  2. Click Move Up/Down, eye toggle, skill/tag add (Enter), education/experience add/remove; verify live preview updates and boundary buttons disable.
  3. Type quickly and watch the 1.2s debounced autosave + Save button states; verify Export ATS PDF downloads a readable file in Chrome/Firefox (incl. immediate `revokeObjectURL` behaviour) and Reset-from-AI confirm flow preserves manual education/experience.
  4. Inline Re-analyze a project (incl. forced 429 quota) and confirm quota indicator/preview update without a page reload.
  5. Live OAuth → analyze repos → `/dashboard/cv` hydration against real PostgreSQL, and visual PDF inspection for long unbroken tokens / `wrap={false}` page-break gaps.
* **Defects Identified in Run #1:**
  * `BUG-05-01` (`Severity: Medium`) — ATS PDF garbles Vietnamese diacritics: built-in Helvetica/Courier (WinAnsi) extracts `NGUYÄ N VN è C`, `i¡ hÍc Công nghÇ…` instead of `NGUYỄN…`, `Đại học…` (TC-05-40). Violates FR-05 ATS selectable-text intent / SRS §6 (100% pass) for the primary student audience; browser preview looks correct, corruption appears only in the exported PDF. File: `src/components/cv/AtsResumePdf.tsx:13-66`.
  * `BUG-05-02` (`Severity: Medium`) — Editor has zero `maxlength`/length guards while the server rejects name>120, highlight>320, skill>60 (TC-05-46 vs TC-05-09 PASS); `parseHighlightsTextarea` slices count not length and inline re-analyze imposes no length cap, so a pasted/long AI highlight poisons autosave and PDF export with generic `400`s (client ignores Zod `issues`) while the preview still shows the unsaveable content. File: `src/components/cv/CvBuilderClient.tsx:65-71,149-187,397-457`.
  * `BUG-05-03` (`Severity: Low`) — Identity integrity not enforced: duplicate `repositoryId`/education/experience `id` values accepted (TC-05-06/07), unowned `repositoryId` persisted (TC-05-18), duplicates hydrated into an editor whose handlers rewrite all `repositoryId` matches (TC-05-44). File: `src/services/portfolio.service.ts:31-73,625-710`.
  * `BUG-05-04` (`Severity: Low`) — `normalizeCvData` dedupes skills only within each category, so `Docker` can persist in all three categories and print three times (TC-05-05). File: `src/services/portfolio.service.ts:346-392`.
  * `BUG-05-05` (`Severity: Low`) — Header email/GitHub/LinkedIn/repo URLs are plain bounded strings: `not-an-email`, `javascript:alert(1)`, `ftp://…` all accepted (TC-05-08). Mitigated for link-clicks by `toSafeHttpUrl` (TC-05-34 PASS), hence Low. File: `src/services/portfolio.service.ts:13-21,36`.
  * `BUG-05-06` (`Severity: Low`) — Preview badge unconditionally claims `100% · 1 Page ATS Ready` (`CvPreviewSheet.tsx:51`) while a realistic 6-project CV exports as 2 pages and a schema-maximal CV as 17 pages (TC-05-41/42; SRS allows clean multi-page, hence Low).
* **Run #1 Verdict:** `FAIL — Returned to Coding Agent` (2 Medium defects block PASS per QA rules; fix loop 1 of max 2).

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-05` file.)*

### Retest Update #1 (2026-12-09) — Verification of Fix for `BUG-05-01`..`BUG-05-06`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-05_cv-builder-pdf.md` → `Update #1` (Fix commit `5041a4e` `fix(cv): resolve QA defects BUG-05-01 through BUG-05-06`, docs commit `2293213`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-05 fixes and append Retest Update #1 to TEST-TASK-05.
  ```
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-05-40`, `TC-05-49` (new) | `BUG-05-01` | `PASS` | Liberation TTFs registered (`GitFolioSans`/`GitFolioMono`); real `pdftotext` preserves Vietnamese in sans **and** mono fields (name `NGUYỄN`, `Đại học Công nghệ Thông tin`, techStack `Máy học`, periods `Tháng 6 2026`); `TC-05-54` fonts >100 KB each (`410820`/`414568`/`319624` B), no CDN font src, Dockerfile copies `/app/public ./public` to runner (`WORKDIR /app`) |
  | `TC-05-46` (regex case-corrected), `TC-05-53` (new) | `BUG-05-02` | `PASS` | SSR now emits React `maxLength` (case-insensitive HTML attr; Run #1 regex demanded lowercase — test correction, guards were absent in Run #1 and present now): counts `120`×≥3, `180`×≥3, `300`×≥2, `60`×≥3, `160`×≥5, `320`×≥2; `parseHighlightsTextarea` + Re-analyze clamp per-bullet ≤320, API `issues` surfaced |
  | `TC-05-06`, `TC-05-07`, `TC-05-18`, `TC-05-44` | `BUG-05-03` | `PASS` (original repro) | `superRefine` duplicate `repositoryId`/`id` rejection, unowned rejection when synced rows exist, defensive hydration dedupe. Residual conditional-gate edge → `BUG-05-07` (below) |
  | `TC-05-05` | `BUG-05-04` | `PASS` | Global cross-category case-insensitive dedupe in `normalizeCvData` (and client `handleAddSkill`); `Docker/docker/DOCKER` → single occurrence |
  | `TC-05-08`, `TC-05-50` (new, whitespace expectation corrected) | `BUG-05-05` | `PASS` | `not-an-email`/`javascript:`/`ftp:` rejected; new probes reject space/`@@` email, `//evil`, newline-scheme, `data:`; bare domains accepted. Observation: `https://github.com/a b` is WHATWG-normalized to an encoded href (no raw space/CRLF downstream) — not counted a defect |
  | `TC-05-41`, `TC-05-42`, `TC-05-48` (new), `TC-05-52` (new audit) | `BUG-05-06` | `PASS` | 3-tier auto-fit: realistic 6-project×4-highlight CV = **1 page with all 6 titles + 24/24 bullet markers intact** (TC-05-48, no silent drop); schema-maximal CV = 1 page, **33,639 bytes, 5/20 projects retained** (TC-05-52 characterization of Tier-3 budget — API-crafted extremes only; UI caps projects at 6 auto-aggregated + textarea total ≤320); preview badge switches to `1 Page ATS Auto-Fit` when dense (>3 projects or >14 highlights) |
  | `TC-05-51` (new) | `BUG-05-07` (new, `Low`) | `FAIL` (edge, non-blocking) | Ownership gate is conditional (`ownedRepoIds.size > 0 || existing invalid/empty`): with **zero** synced rows + pre-existing saved projects, crafted ghost `repositoryId` persists. Self-portfolio only (UI has no `repositoryId` input, no cross-user effect) → logged `BUG-05-07` `Low`/`OPEN` in `BUG_TRACKER.csv`; hardening to unconditional enforcement recommended post-merge |
  | `TC-05-01`..`TC-05-04`, `TC-05-09`..`TC-05-39` (excl. above), `TC-05-43`,`TC-05-45`,`TC-05-47` | — (regression) | `PASS` | All 47 Run #1 TCs re-run green (with `TC-05-46` regex correction only); QA suite now **54/54** (`TC-05-48`..`TC-05-54` added) |
* **Regression Check:** `PASS` — `pnpm vitest run tests/qa/task05.qa.test.ts` **54/54**; `pnpm test:coverage` **337/337 passed, exit 0**, overall **95.44% lines** (`portfolio.service.ts` **96.91%**, `api/portfolio/cv-pdf/route.ts` **94.28%**, ≥75% gate); `pnpm lint` **exit 0**; `pnpm typecheck` **exit 0**; `gitleaks git . --redact` **exit 0, no leaks (74 commits)**. `BUG_TRACKER.csv`: `BUG-05-01`..`BUG-05-06` → `VERIFIED` (`fixed_commit` `5041a4eeaa672d5b92d71f5e5bc3142a1c60dfbf`, `verified_date` `2026-12-09`), `BUG-05-07` → `OPEN/Low`; XLSX regenerated via `pnpm qa:bugs:xlsx`.
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged from Run #1, no browser in this environment): 1440px/375px builder responsiveness + sidebar, Move/Toggle/skill/re-analyze interactions, autosave debounce + PDF download in Chrome/Firefox, live OAuth→analyze→CV hydration vs real PostgreSQL, visual PDF pagination inspection, and — before any non-Docker (e.g. Vercel serverless) production deploy — confirming `process.cwd()/public/fonts` resolves there (Docker runner path verified in `TC-05-54`).
* **Updated QA Verdict:** `PASS (Ready to Merge)` — 0 Critical/High/Medium defects open (6/6 original defects VERIFIED; sole new finding `BUG-05-07` is `Low`/self-only) and all automated checks pass.

### Retest Update #2 (2026-12-09) — Verification of Fix for `BUG-05-07`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-05_cv-builder-pdf.md` → `Update #2` (Fix commit `ae46bbc` `fix(portfolio): enforce unconditional repository ownership in updateUserPortfolio`, docs commit `195d2b3`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-05 fixes and append Retest Update #2 to TEST-TASK-05.
  ```
* **Fix inspected independently:** `updateUserPortfolio` (`src/services/portfolio.service.ts:816-833`) now builds an unconditional `allowedRepoIds` — owned synced ids when `ownedRepoIds.size > 0`, otherwise only ids present in the previously saved valid CV (`parsedExistingCv.success`), else empty set — and throws `PortfolioValidationError` before any `prisma.portfolio.update` call. Route mapping unchanged (`PortfolioValidationError` → `400` + `no-store`, `src/app/api/portfolio/route.ts:84-88`).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-05-51` (updated) | `BUG-05-07` | `PASS` | Original repro flipped: zero synced rows + saved projects + ghost `repo_ghost_when_no_repos` now rejects `PortfolioValidationError`; `portfolioUpdateMock` never called |
  | `TC-05-55` (new) | `BUG-05-07` | `PASS` | Mixed payload (kept saved id + ghost second id) at zero synced rows rejected wholesale, nothing persisted |
  | `TC-05-56` (new), `TC-05-17` | `BUG-05-07` / — | `PASS` | Continuity guard: editing title/header, deleting one project, and reorder/toggle (`TC-05-17`) among previously saved ids still succeed and persist at zero synced rows — fix does not over-block legitimate edits after repo-row deletion (sync `deleteMany`, `github.service.ts:725`) |
  | `TC-05-57` (new) | `BUG-05-07` | `PASS` | Fail-closed characterization: valid saved CV with zero projects → adding any project rejected; invalid saved `{}` → empty-project first-save edit succeeds and persists (legitimate UI flow: `CvBuilderClient` has no add-project path; handlers only map/sort existing projects, `CvBuilderClient.tsx:358-467`) |
  | `TC-05-58` (new), `TC-05-19`/`TC-05-20` | — | `PASS` | `resetFromAi` at zero synced rows re-aggregates to empty projects without ownership rejection, preserves education/experience; reset precedence unchanged |
  | `TC-05-22` (fixture corrected) | — | `PASS` | First run exposed fixture artifact: scenario 2 added never-saved `repo_qa_2` at zero synced rows, which only passed via the removed bypass. Corrected to the reachable flow (same saved project made visible + `PUBLISHED` in one PUT) per `TC-05-56`/`TC-05-57` evidence and the no-add-project client trace; publish-guard assertion preserved |
  | `TC-05-01`..`TC-05-54` (excl. above) | `BUG-05-01`..`BUG-05-06` (regression) | `PASS` | All Run #1 / Retest #1 cases re-run green; QA suite now **58/58** (`TC-05-55`..`TC-05-58` added, `TC-05-51` flipped, `TC-05-22` fixture corrected) |
* **Regression Check:** `PASS` — `pnpm vitest run tests/qa/task05.qa.test.ts` **58/58**; `pnpm test:coverage` **342/342 passed, exit 0** (21 files; 284 non-QA + 58 QA), overall **95.44% lines** (`portfolio.service.ts` **96.91%**, `api/portfolio/cv-pdf/route.ts` **94.28%**, ≥75% gate); `pnpm lint` **exit 0**; `pnpm typecheck` **exit 0**; `gitleaks git . --redact` **exit 0, no leaks (77 commits)**. `BUG_TRACKER.csv`: `BUG-05-07` → `VERIFIED` (`fixed_commit` `ae46bbcb57b01502431a06444b03988d81e063b5`, `verified_date` `2026-12-09`); `BUG-05-01`..`BUG-05-06` remain `VERIFIED`; XLSX regenerated via `pnpm qa:bugs:xlsx` (**7/7 VERIFIED, 0 OPEN**).
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged from Retest Update #1 — no browser in this environment): 1440px/375px builder responsiveness, autosave/PDF download in Chrome/Firefox, live OAuth→analyze→CV hydration vs real PostgreSQL, visual PDF pagination, and confirming `process.cwd()/public/fonts` resolves on any non-Docker (e.g. Vercel serverless) production deploy (Docker runner path verified in `TC-05-54`).
* **Updated QA Verdict:** `PASS (Ready to Merge)` — `BUG-05-07` VERIFIED via independent probes `TC-05-51`/`TC-05-55`..`TC-05-58` with no continuity regression (`TC-05-17`/`TC-05-56`); all 7 TASK-05 defects `VERIFIED`, 0 open, all automated gates pass.

