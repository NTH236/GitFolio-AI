# Independent QA Test Report: TEST-TASK-06 — Automated README.md Studio & GFM Live Preview (FR-06)

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-06` |
| **Target Task / PR** | `TASK-06` (`feature/fr06-readme-studio` → `PR #16`, target `develop`; commits `44fcc44`, `3538f33`, `d5f6bd7`, `99ac999`, `7ac4982`, fix `a4e4854`, docs `15ff163`) |
| **Tester Agent** | `Independent QA Agent (opencode CLI, qa)` |
| **Created Date** | `2026-12-09` |
| **Related Requirements** | `FR-06`, `NFR-01`, `NFR-04`, `NFR-06`, `agent/ui_references/INDEX.md` Screen 04 |
| **Final QA Verdict** | `PASS` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for TASK-06 on current branch.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

Encoded suite: `tests/qa/task06.qa.test.ts` (28 tests; Prisma, `requireAuthSession`, `auth()` and `next/navigation` mocked at the module boundary — the real readme service runs behind the real API route, and the real template/preview/studio/pages render). Derived independently from SRS/DIAGRAM/TASK_BACKLOG/AGENTS/Stitch-04, not from the coding agent's tests. `*` = characterization test encoding the current (buggy) behaviour of a tracked Low defect so the suite stays green; `MANUAL CHECK REQUIRED` rows cannot run headlessly in this environment.

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-06-01` | Happy Path | Given independent Rust/Axum, Kotlin/Gradle and Ruby/PostgreSQL analyses, When `renderPolishedReadmeMarkdown` runs, Then all FR-06 sections (badges, Overview, Key Features, Tech Stack table, Project Structure, Getting Started/Prerequisites/Installation, Usage, License) render with balanced fences and valid tables | 5/5 completeness, evidence files present, install/usage content present | `PASS` | — |
| `TC-06-02` | Happy Path | Given no analysis (with/without language/description), When rendering the metadata fallback, Then a valid 5-section README with clone URL, default-branch line and license placeholder is produced | 5/5, balanced fences, valid tables | `PASS` | — |
| `TC-06-03` | Edge Case | Given labels `C++`, `C#`, `CI/CD`, `my-tech_stack`, `100% sure? #1`, Vietnamese text, bracket/backslash/newline labels, invalid/short badge colors, empty labels, When building Shields badges, Then URLs are percent-encoded with `--`/`__` escaping and alt text cannot break `![alt](url)` | Exact encoded Shields URLs; safe fallbacks | `PASS` | — |
| `TC-06-04` | Edge Case | Given a tech cell containing a literal backslash+pipe, When escaping/rendering/previewing the GFM table, Then the cell renders intact and the evaluator counts it correctly | Cell intact, `hasValidGfmTables` accurate | `PASS*` | `BUG-06-01` |
| `TC-06-05` | Edge Case | Given code containing ` ``` `, ` ```` `, `~~~`, CRLF, empty code and a newline-injected language tag, When `wrapCodeFence` runs, Then a strictly longer safe fence is chosen and the tag is sanitized | Balanced fences, sanitized tag | `PASS` | — |
| `TC-06-06` | Security | Given newline-injected title/features, traversal evidence (`../etc/passwd`), URL/`github:` pseudo-evidence and a `javascript:` `htmlUrl`, When rendering, Then headings cannot be injected as lines, traversal segments drop, pseudo-evidence is excluded and no `javascript:` URL survives (clone falls back to github.com) | No injected heading lines, safe structure tree, 5/5 valid | `PASS` | — |
| `TC-06-07` | Edge Case | Given headings inside backtick/tilde fences, a backtick info-string non-fence, unclosed fences and column-mismatched tables, When `evaluateReadmeCompleteness` runs, Then fenced headings are ignored and broken syntax is flagged | Accurate pills/flags | `PASS` | — |
| `TC-06-08` | Edge Case | Given Vietnamese title/features/badges, 20 badges/tech items and 30 evidence files, When rendering, Then Vietnamese is preserved, badge URLs percent-encode, badges cap at 8 and structure evidence caps at 20 paths | UTF-8 intact; caps applied | `PASS` | — |
| `TC-06-09` | Happy Path | Given analyzed/unanalyzed repos of mixed relevance, When `listUserReadmeRepositories` runs, Then ordering is analyzed-first → relevance desc → pushedAt desc, scoped to the caller, with provider/draft flags and `COMPLETED`-only analysis inclusion | Correct order + Prisma args (`where userId`, analyses `status: COMPLETED`) | `PASS` | — |
| `TC-06-10` | Persistence | Given a non-empty hand-edited saved draft, When `getOrCreateReadmeDraft` runs, Then it is returned verbatim (no create/update) with completeness computed from the saved content | Edits preserved | `PASS` | — |
| `TC-06-11` | Persistence | Given missing draft with valid analysis / no analysis / Zod-invalid stored analysis / whitespace-only existing draft, When `getOrCreateReadmeDraft` runs, Then GFM or metadata fallback is persisted (create, or update for the whitespace row) with correct `sourceAnalysisId` | 5/5 drafts created/regenerated appropriately | `PASS` | — |
| `TC-06-12` | Edge Case | Given a `P2002` create race with a winner, with a vanished winner, and a non-P2002 DB error, When creating, Then the winner is returned, the vanished case rethrows `P2002`, and other errors propagate | Race handled cleanly | `PASS` | — |
| `TC-06-13` | Security / Auth | Given another user's repository id, When service GET-equivalent/update runs, Then a typed `ReadmeRepositoryNotFoundError` (404) is thrown and nothing is written; Prisma lookup is scoped by `{id, userId}` | 404, zero writes | `PASS` | — |
| `TC-06-14` | Persistence | Given owned repo, When manual `markdownContent` update vs `regenerate:true` runs, Then manual updates preserve `sourceAnalysisId` on UPDATE and regenerate rewrites content+provenance; a direct oversize (>100k) service call is rejected | Provenance rules hold; oversize rejected 400 at service | `PASS*` | `BUG-06-02` |
| `TC-06-15` | Happy Path | Given mocked Prisma behind the real service+route, When `GET /api/readme/[repoId]` runs (missing then existing draft), Then `200 {draft, repository, sourceAnalysis, completeness}` with `Cache-Control: no-store` is returned, creating once and preserving thereafter | 200 shapes correct | `PASS` | — |
| `TC-06-16` | Security / Auth | Given unauthenticated, blank/non-string/121-char repoIds, a cross-user repo and a DB failure, When GET runs, Then `401` (before any DB call), `400`, generic `404` (no id echo) and safe generic `500` (no leaked detail) result, all `no-store` | 401/400/404/500 as specified | `PASS` | — |
| `TC-06-17` | Happy Path | Given valid `PUT {markdownContent}` / `{regenerate:true}` / exactly-100,000-char bodies through the real service, When PUT runs, Then `200 {draft, completeness}` `no-store` persists and regenerates correctly | 200s, 5/5 on regenerate | `PASS` | — |
| `TC-06-18` | Negative / Validation | Given malformed JSON, `{}`, array/string/null/number bodies, non-string content, `regenerate:"true"/false`, mixed/extra fields and oversize bodies, When PUT runs, Then every payload is `400` (schema failures carry `issues`; malformed JSON has its dedicated error) and persistence is never reached | All 400, zero writes | `PASS` | — |
| `TC-06-19` | Security / Auth | Given cross-user PUT, blank repoId and a DB failure, When PUT runs, Then generic `404` (no id echo), `400` and safe `500` result with no writes on the validation paths | 404/400/500 as specified | `PASS` | — |
| `TC-06-20` | Security / XSS | Given `http/https/mailto:/#//`-path URLs vs `javascript:` (case/tab/newline/NUL/zero-width/entity variants), `data:`, `vbscript:`, `file:`, `blob:`, `tel:`, `ftp:`, protocol-relative and relative-path URLs, When `sanitizeMarkdownUrl` runs, Then only the allowlist survives (quote-breakout percent-encoded) | Dangerous schemes → `""` | `PASS` | — |
| `TC-06-21` | Security / XSS | Given GFM with shields + `data:` images, a `javascript:` link, raw `<script>`/`<img onerror>` and a valid table/fence/list/quote, When `ReadmePreview` SSR-renders, Then badges/tables/fences render, external links get `target=_blank rel=noopener noreferrer`, XSS links degrade to text, `data:` images drop and raw HTML is escaped | XSS neutralized, GFM intact | `PASS` | — |
| `TC-06-22` | UI | Given empty/whitespace markdown, When `ReadmePreview` renders, Then guidance text shows instead of an empty article | Guidance shown | `PASS` | — |
| `TC-06-23` | UI / Responsive | Given a Gemini-sourced draft, When `ReadmeStudioClient` SSR-renders, Then the `grid-cols-1 lg:grid-cols-2` split-pane shows both pane headers, repo switcher, source badge with evidence, Regenerate/Copy/Save/Download, `Saved`, live line/word counter, `maxLength=100000` + `spellcheck=false` textarea — with zero `<aside>`, CDN Tailwind, material symbols or demo handles | Stitch-04 contract held | `PASS` | — |
| `TC-06-24` | UI | Given Groq/Rule-Fallback/Metadata sources and full/empty/incomplete markdown, When the client renders, Then badge labels and `N/5 sections` pills + counters update correctly | Badges/pills accurate | `PASS` | — |
| `TC-06-25` | UI / Routing | Given unauthenticated, repo-less and multi-repo users, When `/dashboard/readme` runs, Then it redirects to `/`, renders the `/dashboard` empty state, or redirects (URI-encoded) to the analyzed-first repo | Redirect/empty-state correct | `PASS` | — |
| `TC-06-26` | UI / Routing | Given unauthenticated/blank/unowned/error/owned repo ids, When `/dashboard/readme/[repoId]` runs, Then it redirects to `/`, `notFound()`s, propagates non-404 errors, or renders the Studio with the saved draft and no duplicate sidebar | Routing correct | `PASS` | — |
| `TC-06-27` | NFR / Static | Given the TASK-06 source files, `package.json` and `prisma/schema.prisma`, When inspected, Then no `rehype-raw`/`dangerouslySetInnerHTML`/CDN/material-symbols/GitHub-PR-push code exists, `react-markdown@^10.1.0`+`remark-gfm@^4.0.1` are the approved deps, and `ReadmeDraft` keeps `@@unique([userId, repositoryId])` with nullable `sourceAnalysisId` `@db.Text` content | Zero drift/forbidden patterns | `PASS` | — |
| `TC-06-28` | NFR / Threshold | Given ~100k markdown, When completeness evaluation + full rendering run (headless timing smoke), Then both complete well inside a generous 2s bound | Fast pure-function pass | `PASS` | — |
| `TC-06-29` | UI / Responsive | Given a live browser at 1440px and 375px, When opening README Studio, Then the split-pane stacks on mobile, the toolbar wraps and there is no horizontal overflow | Visual check | `MANUAL CHECK REQUIRED` | — |
| `TC-06-30` | Manual / E2E | Given a live browser, When clicking Copy Markdown, a code-block copy button and Download README.md, Then clipboard contents (with `Copied!` feedback) and a `README.md` Blob download occur | Browser APIs work | `MANUAL CHECK REQUIRED` | — |
| `TC-06-31` | Manual | Given a generated/downloaded README, When pasted into a GitHub Markdown preview, Then badges, tables and fences render as valid GFM with no broken syntax | GitHub-side GFM valid | `MANUAL CHECK REQUIRED` | — |
| `TC-06-32` | Manual / E2E | Given live GitHub OAuth + PostgreSQL, When saving/regenerating/reloading a draft, Then edits persist in `readme_drafts` across reloads and cross-user access is denied | Live round-trip persists | `MANUAL CHECK REQUIRED` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)
* **Scope inspected:** `git diff develop...HEAD` — 12 files, +3,141/−2 (5 commits `44fcc44`…`7ac4982`); zero changes to `prisma/schema.prisma`/`package.json`; no FR-07 or FUTURE_EXTENSIONS (GitHub PR push) code.
* **Automated Tests Executed:**
  * `pnpm vitest run tests/qa/task06.qa.test.ts` — **28/28 passed**.
  * `pnpm test:coverage` — **383/383 passed (24 files)**; overall **95.92% lines** (≥75% gate); `readme-template.ts` **98.65%**, `readme.service.ts` **98.27%**, `api/readme/[repoId]/route.ts` **100%** (all ≥80% TASK-06 criteria).
  * `pnpm lint` — **PASS** (0 errors/warnings; `next lint` deprecation notice expected on Next.js 15.5).
  * `pnpm typecheck` — **PASS** (0 errors).
  * `gitleaks git . --redact` — **PASS** (84 commits, 0 leaks).
* **Manual / UI / E2E Checks:** SSR-rendered client/pages/preview verified headlessly (split-pane classes, pills, badges, XSS escaping, routing); live-browser items `TC-06-29`–`TC-06-32` are `MANUAL CHECK REQUIRED` (375px visual overflow, clipboard/download Blob, GitHub-side paste rendering, live OAuth/PostgreSQL round-trip).
* **Defects Identified in Run #1:**
  * `BUG-06-01` (`Severity: Low`, OPEN): Backslash+pipe tech cells break the GFM table (cell truncates in preview) while `evaluateReadmeCompleteness` still reports `hasValidGfmTables=true` — `escapeMarkdownTableCell` does not escape backslashes first and `countTableRowCells` miscounts `\\|` (`src/services/readme-template.ts:313-322;658-689`). Violates FR-06 "zero broken tables". Requires a literal `\|` sequence in tech text, hence Low. Characterization: `TC-06-04`.
  * `BUG-06-02` (`Severity: Low`, OPEN): `updateReadmeDraft` persists >100,000-char `markdownContent` when called directly, bypassing `MAX_README_MARKDOWN_LENGTH`; the exported `ReadmeValidationError` is never thrown by the service (`src/services/readme.service.ts:25-32;273-326`). The HTTP route correctly returns 400 via Zod (`TC-06-18`), so there is no user-facing bypass, hence Low. Characterization: `TC-06-14`.
  * Both rows appended to `agent/test_reports/BUG_TRACKER.csv` (`task_id=Task-06`) and `BUG_TRACKER.xlsx` regenerated via `pnpm qa:bugs:xlsx` (new `Task-06` sheet: 2 Low / 2 OPEN).
* **Run #1 Verdict:** `PASS` — 0 Critical/High/Medium defects and all automated gates pass per QA_AGENT Mode-A criteria; the 2 Low defects above are tracked OPEN (non-blocking) and should be fixed in a fix loop with a Retest Update if a zero-open tracker is required before merge.

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-XX` file.)*

### Retest Update #1 (2026-12-09) — Verification of Fix for `BUG-06-01`, `BUG-06-02`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-06_readme-studio.md` → `Update #1` (Fix commit `a4e4854` `fix(readme): resolve QA defects BUG-06-01 and BUG-06-02`, docs commit `15ff163`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-06 fixes and append Retest Update #1 to TEST-TASK-06.
  ```
* **Fix inspected independently:** `escapeMarkdownTableCell` now escapes backslashes before pipes (`src/services/readme-template.ts:322`) and `countTableRowCells` uses odd/even backslash-parity via `isEscapedByBackslashes` (`readme-template.ts:659-682`); `updateReadmeDraft` now `readmeUpdateInputSchema.safeParse(input)` before any DB access and throws typed `ReadmeValidationError(400)` on failure, then branches on `parsedInput.data` (`src/services/readme.service.ts:279-303`). No other production files changed in `a4e4854` (plus coding-agent regression tests).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-06-04` (flipped) | `BUG-06-01` | `PASS` | `escapeMarkdownTableCell("a\\|b")` → `a\\\|b`; full template with `techStack` containing that value stays evaluator-valid (5/5) and the preview cell renders the intact original text (`>a\|b</td>`), no truncation |
  | `TC-06-33` (new) | `BUG-06-01` | `PASS` | Parity probes beyond the original repro: raw markdown rows with 1/2/3/4 backslashes before `\|` evaluate valid/invalid/valid/invalid (even runs are real delimiters); exact escaped forms asserted for `a\|b`, `a\\|b`, `a\b`, `a\\b`, `a|b`, `\`, `trail\`, `x\|y|z`; every input renders its original text intact inside a single `<td>`; trailing even backslash run still closes the row. Observation (not a defect): a backtick code-span cell containing `\|` displays the doubled backslash literally inside the code span, but never truncates or breaks the cell |
  | `TC-06-35` (new) | `BUG-06-01` (+ persistence) | `PASS` | Full template with hostile stack (`a\|b`, `a\\|b`, `C:\path\|pipe`, `x\|y`+newline, `` `code\|span` ``) stays 5/5 with valid tables/balanced fences; preview shows one grouped cell containing every value intact; the generated markdown round-trips `updateReadmeDraft` verbatim with completeness intact |
  | `TC-06-14` (flipped) | `BUG-06-02` | `PASS` | Original repro flipped: direct `updateReadmeDraft` with 105,000 chars now rejects `ReadmeValidationError` (`statusCode=400`) with zero `repository.findFirst`/`readmeDraft.upsert` calls; manual-edit provenance preservation and regenerate-rewrites-provenance behaviour unchanged |
  | `TC-06-34` (new) | `BUG-06-02` | `PASS` | Defense-in-depth: 12 invalid direct payloads (oversize +1, non-string/null content, `regenerate:false/"true"`, `{}`, mixed `markdownContent`+`regenerate`, extra field, `null`/`undefined`/string/array) all reject `ReadmeValidationError(400)` before any DB call with non-empty messages that do not echo content; oversize for a non-owned repo is likewise 400 pre-DB (validation-before-ownership mirrors the HTTP route's Zod-first order — no user-facing change); exactly-100,000-char and empty-string payloads still accepted (no over-tightening) |
  | `TC-06-01`..`TC-06-03`, `TC-06-05`..`TC-06-13`, `TC-06-15`..`TC-06-28` | — (regression) | `PASS` | All Run #1 cases re-run green. Transparency note: the first retest run showed 6 failures (the 2 expected characterization flips plus `TC-06-16/17/19/26`); those 4 were traced to a leftover queued `mockResolvedValueOnce` from the old `TC-06-14` characterization (queued before the now-throwing call) bleeding into later tests — a QA harness artifact, not a production regression; flipping `TC-06-14` removed the queued mock and the full suite went green with no production-code change |
* **Regression Check:** `PASS` — `pnpm vitest run tests/qa/task06.qa.test.ts` **31/31** (28 Run #1 cases with `TC-06-04`/`TC-06-14` flipped + new `TC-06-33`..`TC-06-35`); `pnpm test:coverage` **386/386 passed**, overall **95.93% lines** (≥75% gate), `readme-template.ts` **98.67%**, `readme.service.ts` **98.36%**, `api/readme/[repoId]/route.ts` **100%** (≥80% TASK-06 criteria); `pnpm lint` **exit 0**; `pnpm typecheck` **exit 0**; `gitleaks git . --redact` **exit 0, no leaks (86 commits)**. `BUG_TRACKER.csv`: `BUG-06-01`, `BUG-06-02` → `VERIFIED` (`fixed_commit` `a4e48548d701702c73b682a2a2982ffc7c58c13e`, `verified_date` `2026-12-09`); `pnpm qa:bugs:xlsx` regenerated `BUG_TRACKER.xlsx` (sheets `Summary, Task-01..Task-06`; tracker now **0 OPEN** rows overall).
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged from Run #1 — no live browser/OAuth/PostgreSQL in this environment): `TC-06-29` 1440px/375px split-pane stacking and overflow, `TC-06-30` Copy Markdown/code-block copy/`README.md` Blob download in a real browser, `TC-06-31` pasting generated README into GitHub's Markdown preview, `TC-06-32` live OAuth → save/regenerate/reload persistence in PostgreSQL.
* **Updated QA Verdict:** `PASS (Ready to Merge)` — `BUG-06-01` and `BUG-06-02` both `VERIFIED` via independent probes (`TC-06-04`/`TC-06-14` flipped, `TC-06-33`..`TC-06-35` added) with no regressions; 0 Critical/High/Medium/Low defects open for TASK-06 and all automated gates pass.
