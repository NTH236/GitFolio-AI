# Independent QA Test Report: TEST-EXT-03 — EXT-03 GitHub Profile README.md Generator (v1.1.0)

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-EXT-03` |
| **Target Task / PR** | `EXT-03` (`feature/ext03-github-profile-readme` → `PR PENDING`, HEAD `7fe661d`) |
| **Tester Agent** | `DeepSeek V4.1 Flash 1214 Free (OpenCode CLI — Independent QA)` |
| **Created Date** | `2026-12-24` |
| **Related Requirements** | `EXT-03` (`FUTURE_EXTENSIONS.md`), `FR-06`, `FR-07`, `NFR-01`, `NFR-04`–`NFR-06`, `AGENTS.md` §7, `TASK_BACKLOG.md` §3 (`EXT-03`) |
| **Final QA Verdict** | `PASS (Ready to PR)` — `BUG-EXT-03-01` VERIFIED in Retest Update #1 (`7fe661d`); 24/24 QA tests pass (22 Run #1 + 2 new retest probes), 630/630 full suite, all static/security gates pass. Live browser/OAuth checks remain `MANUAL CHECK REQUIRED` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for EXT-03 (v1.1.0 extension) on current branch feature/ext03-github-profile-readme.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-EXT03-01` | Happy Path | Given a fresh OAuth user with 0 repos, 0 skills and `DRAFT` portfolio; When `getOrCreateProfileReadmeDraft` runs; Then it returns a complete editable starter Markdown with GitHub/Email guidance, no `Live Portfolio` badge, no `/u/` link, no third-party image widgets and `5/5` completeness sections. | Starter draft complete and privacy-safe | `PASS` | — |
| `TC-EXT03-02` | Hydration / Privacy | Given synced non-fork repos + curated CV skills/projects, one `visible:false` project, zero AI analyses and `DRAFT` portfolio; When draft loads; Then hydration is `metadata`, curated skills/projects win, hidden project is omitted, fork language bytes are excluded, and no public portfolio URL leaks. | Level-2 metadata hydration + hidden/forks excluded | `PASS` | — |
| `TC-EXT03-03` | Happy Path | Given AI-analyzed non-fork repos and a `PUBLISHED` portfolio with `NEXT_PUBLIC_APP_URL`; When draft loads; Then hydration is `ai-grounded`, public portfolio URL is absolute `https://qa.gitfolio.test/u/qaverity`, language table/bars and repo stats are rendered, and `visible:false` projects stay hidden. | Level-3 grounded profile + published portfolio link | `PASS` | — |
| `TC-EXT03-04` | Edge / Resilience | Given an already saved `profileReadmeMarkdown` and separately malformed `cvDataJson`; When draft loads; Then saved Markdown is returned verbatim with `isCustomSaved:true`, malformed CV JSON degrades without crashing, and grounded projects/skills still populate. | Saved custom draft precedence + malformed CV resilience | `PASS` | — |
| `TC-EXT03-05` | Edge / Aggregation | Given forks, null maps, zero/negative/NaN/Infinity bytes, case-variant keys (`C#`/`c#`) and >5 languages; When `aggregateLanguageBreakdown` runs; Then forks/invalid values are excluded, case variants merge, only top 5 remain, percentages use all valid bytes, every bar is exactly 10 Unicode blocks and empty input returns `[]`. | Deterministic top-5 language breakdown, 10-block bars | `PASS` | — |
| `TC-EXT03-06` | GFM / Escaping | Given project title/summary/stack with `\|`, backslash sequences, brackets and tech items `C#`, `C++`, `ASP.NET Core`, `.NET`; When rendered; Then GFM cells preserve backslash+pipe parity, `[v2]` is stripped, Shields.io paths encode special characters and table/fence validation passes. | Valid GFM table + safe Shield.io badges | `PASS` | — |
| `TC-EXT03-07` | Security / Sanitization | Given `javascript:`, `data:text/html`, CRLF email, invalid URL schemes and `PUBLISHED` portfolio with unsafe URL; When rendered; Then unsafe schemes/payloads are stripped, fallback GitHub URL and relative `/u/qaveryity` are used, and section completeness remains `5/5`. | Unsafe URL/email payloads removed | `PASS` | — |
| `TC-EXT03-08` | Security / XSS | Given Markdown containing `javascript:`, protocol-relative `//`, `data:` links/images, raw `<script>`, `<img onerror>` and a safe HTTPS link; When `ReadmePreview` SSR renders; Then unsafe href/src are absent, raw HTML is inertly escaped, and safe link has `rel="noopener noreferrer"`. | XSS-safe GFM preview | `PASS` | — |
| `TC-EXT03-09` | Completeness Evaluator | Given headings inside code fences, unbalanced fences, broken tables and escaped-pipe rows; When `evaluateProfileReadmeCompleteness` runs; Then fenced headings do not count, unclosed fences are flagged, broken tables fail `hasValidGfmTables`, and escaped pipes keep tables valid. | Correct completeness/fence/table detection | `PASS` | — |
| `TC-EXT03-10` | Validation / Schema | Given strict update union schemas; When parsing `{regenerate:true}`, `{markdownContent}`, max-length payloads and malformed/mixed/extra-key/oversize/non-object payloads; Then only valid save/regenerate shapes up to `100,000` chars pass. | Strict Zod save/regenerate contract | `PASS` | — |
| `TC-EXT03-11` | Defense-in-depth | Given malformed inputs and blank `userId`; When `updateProfileReadmeDraft` is called; Then `ProfileReadmeValidationError` is thrown before any Prisma call. | Pre-DB validation | `PASS` | — |
| `TC-EXT03-12` | Persistence | Given valid save/regenerate inputs and a user row with existing `socialLinksJson` keys; When `updateProfileReadmeDraft`/`getOrCreateProfileReadmeDraft` run; Then ISO `profileReadmeUpdatedAt` and draft are stored, `showCvDownload`/`linkedinUrl`/unknown keys are preserved, and missing user/invalid ID reject cleanly. | Key-preserving persistence + domain errors | `PASS` | — |
| `TC-EXT03-13` | Security / Auth | Given no authenticated session; When `GET`/`PUT /api/readme/profile` run; Then both return `401` with `Cache-Control: no-store` and zero DB calls. | `401` fail-closed | `PASS` | — |
| `TC-EXT03-14` | API / Error Handling | Given authenticated `GET`, missing user and unexpected DB error containing a secret; When route runs; Then `200` shape is `{draft,completeness,profile,sourceSummary}`, missing user is `404`, unexpected error is generic `500` without leaking secret, all with `no-store`. | Correct GET contract + safe errors | `PASS` | — |
| `TC-EXT03-15` | API / Validation | Given authenticated `PUT` with invalid JSON and strict-schema violations; When route runs; Then `400` with `Cache-Control: no-store` and validation issues, before any DB call. | `400` validation with no-store | `PASS` | — |
| `TC-EXT03-16` | API / Errors | Given authenticated `PUT` save/regenerate success, missing user and unexpected DB error with secret; When route runs; Then `200` has `{draft,completeness,sourceSummary}` (no `profile`), preserves existing social keys, `404` is clean, `500` is generic without secret and logs once. | Correct PUT contract + fail-closed errors | `PASS` | — |
| `TC-EXT03-17` | Page / Auth Wiring | Given unauthenticated/missing-username/missing-user sessions and a valid session with repositories; When `ProfileReadmeStudioPage` runs; Then all invalid cases redirect `/`, while valid session passes `firstRepositoryId`, `profile.username`, draft and source summary, renders mode tabs/links and no duplicate `<aside>`. | Page auth guard + firstRepositoryId wiring | `PASS` | — |
| `TC-EXT03-18` | Page / Empty State | Given unauthenticated, repos present and 0-repo user; When `ReadmeStudioIndexPage` runs; Then unauth redirects `/`, repos redirect to encoded `/dashboard/readme/<firstId>`, and 0-repo view shows `/dashboard` sync link plus `/dashboard/readme/profile` "Create Profile README" CTA without duplicate sidebar. | Correct README index routing/empty state | `PASS` | — |
| `TC-EXT03-19` | UI / SSR Client | Given starter source summary; When `ProfileReadmeStudioClient` SSR renders; Then mode tabs expose encoded repository link + Profile README tab, hydration badge shows `Starter profile draft`, guidance banner and GitHub `/new` publish guide with `rel="noopener noreferrer"` appear, save has `aria-label="Save Draft"`, textarea has `maxlength="100000"`, `5/5 sections` shows and rendered preview is present. | Mode switch, guidance, publish guide and editor contract | `PASS` | — |
| `TC-EXT03-20` | UI / Tab Switcher | Given metadata/ai-grounded summaries and `ReadmeStudioClient` with/without `username`; When SSR rendered; Then badges show expected hydration labels, guidance only appears for 0 analyzed repos, and both studio components expose `Repository README` and `Profile README (@username)` / fallback tab without duplicate `<aside>`. | Hydration badges + shared 2-tab UI | `PASS` | — |
| `TC-EXT03-21` | Edge / GFM Link | Given a project `htmlUrl` containing a pipe (`https://example.com/qa)repo\|v2`); When `renderGitHubProfileReadme` runs; Then its link destination is escaped so the Featured Projects table remains valid GFM. | Full URL preserved and `hasValidGfmTables=true` | `FAIL` | `BUG-EXT-03-01` |
| `TC-EXT03-22` | Edge / Link Integrity | Given profile email `dev)ops@example.org`, GitHub URL `https://example.com/qa)repo`, LinkedIn URL `https://example.com/a\|b` and project URL `https://example.com/project)v2`; When rendered Markdown previews through `ReadmePreview`; Then every href preserves the full email/URL without truncation. | Full email/URLs preserved in `<a href>` | `FAIL` | `BUG-EXT-03-01` |
| `TC-EXT03-M01` | UI / Responsive (Manual) | Given live browser at 1440px and 375px; When opening `/dashboard/readme/profile` and split-pane editing/preview; Then no horizontal overflow, tabs/publish guide/preview remain usable, and rendered tables/badges display correctly. | Visual responsive parity | `MANUAL CHECK REQUIRED` | — |
| `TC-EXT03-M02` | Live OAuth / GitHub Smoke (Manual) | Given deployed environment; When signing in via GitHub OAuth, Copy/Download README.md, clicking Regenerate with unsaved confirmation, and publishing the file to `https://github.com/<username>/<username>`; Then session, clipboard/download, unsaved guard and GitHub profile render work end-to-end. | Live flow verified by human | `MANUAL CHECK REQUIRED` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)

* **Independent QA Suite:** `pnpm vitest run tests/qa/v1.1/ext-03.qa.test.ts` → **22 tests: 20 passed / 2 failed** (`TC-EXT03-21`, `TC-EXT03-22`; exit 1).
* **Full Regression & Coverage:**
  * `pnpm test:coverage` → **35 files: 34 passed / 1 failed; 627 tests: 625 passed / 2 failed** (the 2 failures are the new `BUG-EXT-03-01` probes; all 605 tests in the 34 non-QA test files—including all pre-existing MVP/EXT tests—remain green); exit 1. Vitest suppresses the coverage table on failure; measured with `--coverage.reportOnFailure`: **overall lines 96.21% (2768/2877)**, `profile-readme-template.ts` **99.31%**, `profile-readme.service.ts` **95.72%**, `api/readme/profile/route.ts` **93.93%**, `readme-template.ts` **98.69%**, all ≥ 75% threshold.
  * Pre-QA baseline: **34 files, 605/605 tests passing**, 96.03% overall lines.
* **Static / Security Gates:** `pnpm lint` → PASS (exit 0, no warnings/errors); `pnpm typecheck` → PASS (exit 0); `gitleaks git . --redact` → PASS (exit 0, 138 commits, ~5.76 MB, no leaks found).
* **Diff / Scope Audit:** `git diff develop...HEAD --stat` → 12 files, +2775/-48. No changes to `prisma/schema.prisma`, `package.json`, `pnpm-lock.yaml`, `.github/workflows/*`, `vitest.config.ts`, or frozen `v1.0.0` reports; only approved `EXT-03` scope (`EXT-04`/`EXT-01/02/05–08` not present). QA added only `tests/qa/v1.1/ext-03.qa.test.ts`, the QA report and `BUG_TRACKER` entries.
* **Manual / Browser / E2E Checks:** `MANUAL CHECK REQUIRED` — live 1440px/375px responsive browser check, Copy/Download clipboard interaction, Regenerate confirmation/unsaved banner/`beforeunload`, live GitHub OAuth session, and actual GitHub `username/username/README.md` publishing (headless QA environment has no browser/OAuth harness).
* **Defects Identified in Run #1:**
  * `BUG-EXT-03-01` (`Severity: Low`, **OPEN**): Profile README link destinations are interpolated without Markdown escaping/encoding — `src/services/profile-readme-template.ts:170-173` (`formatLinkedBadge` emits `](...${safeHref})`), lines `302-306` (Email/GitHub/LinkedIn/Live Portfolio badges), and `382-403` (project cell `[title](${safeUrl})` plus GFM table row). `sanitizePublicHttpUrl` preserves raw `)` and `|`, and `sanitizePublicEmail` accepts `)`; as a result:
    * A project URL `https://example.com/qa)repo|v2` injects an unescaped pipe into the Featured Projects row and splits GFM table columns; `evaluateProfileReadmeCompleteness(md).hasValidGfmTables` returns `false` (`TC-EXT03-21`).
    * With email `dev)ops@example.org`, GitHub URL `https://example.com/qa)repo` and project URL `https://example.com/project)v2`, `ReadmePreview` emits truncated hrefs `mailto:dev`, `https://example.com/qa`, and `https://example.com/project` instead of full destinations (`TC-EXT03-22`).
    * Violates approved `EXT-03` deliverable (`TASK_BACKLOG.md` §3; `AGENTS.md` §7): valid GFM tables and safe badge/project links; `SRS.md` `FR-06` valid GFM output. Fix by escaping Markdown destinations (e.g., percent-encoding `)`/`|` or using angle-bracket destinations) and escaping pipes inside table link URLs, while preserving display text.
* **Run #1 Verdict:** `FAIL — Returned to Coding Agent`

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-EXT-03` file.)*

### Retest Update #1 (2026-12-24) — Verification of Fix for `BUG-EXT-03-01`
* **Linked Coding Agent Update:** `agent/task_reports/v1.1-extensions/EXT-03_github-profile-readme.md` → `Update #1` (Fix commit `7fe661d` `fix(readme): percent-encode Markdown link destinations in Profile README (BUG-EXT-03-01)`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest EXT-03 fixes and append Retest Update #1 to TEST-EXT-03.
  ```
* **Fix inspected independently (`7fe661d`, 4 files: 1 production + coding-agent test + report/metrics):** `src/services/profile-readme-template.ts` exports `escapeMarkdownLinkDestination(href)` percent-encoding `(`, `)`, `|`, `<`, `>`, `\`, `"`, `'` and whitespace (`%20`), and applies it to every rendered Markdown link destination: `formatLinkedBadge` (GitHub/LinkedIn/Email `mailto:`/Live Portfolio badge links and badge image URL), Featured Projects table project cell, and the 0-project fallback link. Display labels, URL/email sanitization, `DRAFT` portfolio gating, Zod schemas, Prisma schema, dependencies and workflows are unchanged. `tests/profile-readme.test.ts` adds a regression test.
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-EXT03-21` (flipped) | `BUG-EXT-03-01` | `PASS` | Project URL `https://example.com/qa)repo\|v2` is now emitted as `.../qa%29repo%7Cv2`; GFM table column parity preserved and `evaluateProfileReadmeCompleteness(md).hasValidGfmTables === true` (was `false`) |
  | `TC-EXT03-22` (flipped) | `BUG-EXT-03-01` | `PASS` | `ReadmePreview` hrefs no longer truncate: `mailto:dev%29ops@example.org` and `https://example.com/qa%29repo` preserve both segments, `https://example.com/project%29v2` keeps `v2`, LinkedIn pipe encoded `%7C`, all full destinations survive preview |
  | `TC-EXT03-23` (new) | `BUG-EXT-03-01` | `PASS` | `escapeMarkdownLinkDestination("https://example.com/a(b)\|c<d>\\e\"f'g h\t\r\n")` → `https://example.com/a%28b%29%7Cc%3Cd%3E%5Ce%22f%27g%20h%20%20%20`; ordinary GitHub/query/relative/`mailto:+` URLs and pre-encoded `%20`/`%28dev%29` paths pass through byte-for-byte (no double-encoding) |
  | `TC-EXT03-24` (new) | `BUG-EXT-03-01` | `PASS` | Rendered profile with normal GitHub/LinkedIn/`mailto:qa+dev@example.org`/published portfolio/pre-encoded `proj%20one` URLs keeps every preview href exact; hostile `bad)url\|v2` renders as `bad%29url%7Cv2`; 5/5 sections, valid GFM tables, zero `javascript:` |
  | `TC-EXT03-01`..`TC-EXT03-20` | — (regression) | `PASS` | All 20 Run #1 cases re-run green (starter/metadata/ai-grounded hydration, privacy, language aggregation, GFM escaping, XSS preview, strict schemas, pre-DB validation, persistence, 401/400/404/500 API, SSR page/client contracts) |
* **Regression Check:** `PASS` — `pnpm vitest run tests/qa/v1.1/ext-03.qa.test.ts` **24/24 passed** (22 Run #1 cases incl. both flipped probes + 2 new retest probes); `pnpm test:coverage` **35 files / 630 tests passed**, overall **96.22% lines** (2780/2889; `profile-readme-template.ts` **99.36%**, `profile-readme.service.ts` **95.72%**, `api/readme/profile/route.ts` **93.93%**, all ≥75% gate); `pnpm lint` **exit 0** (0 errors/warnings); `pnpm typecheck` **exit 0**; `gitleaks git . --redact` **exit 0** (139 commits scanned, 0 leaks). `BUG_TRACKER.csv`: `BUG-EXT-03-01` → `VERIFIED` with `fixed_commit` `7fe661d89f2203f0d82c314aa8fcefc88d5b7e97` and `verified_date` `2026-12-24`; `pnpm qa:bugs:xlsx` regenerated `BUG_TRACKER.xlsx` (`Ext-03` sheet: 0 OPEN).
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged from Run #1 — headless QA environment has no live browser/OAuth harness): `TC-EXT03-M01` live 1440px/375px responsive inspection of `/dashboard/readme/profile` split-pane; `TC-EXT03-M02` live GitHub OAuth session, Copy/Download/Regenerate unsaved guard, and publishing `username/username/README.md` to GitHub.
* **Updated QA Verdict:** `PASS (Ready to PR)` — `BUG-EXT-03-01` VERIFIED by flipped probes and new adversarial encoding checks with zero regressions; 0 Critical/High/Medium/Low defects open for `EXT-03` and all automated quality/security gates pass.
