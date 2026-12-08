# Independent QA Test Report: TEST-TASK-02 — GitHub Repository Discovery, Filtering, Relevance Ranking (FR-02) & Repo Selection Dashboard UI

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-02` |
| **Target Task / PR** | `TASK-02` (`feature/fr02-github-repo-sync` → PR pending, target `develop`; commits `ce1e804`, `f0c3f34`, `3df3d10`, `bb758ec`, `599e66f`) |
| **Tester Agent** | `Independent QA Agent (OpenCode CLI qa)` |
| **Created Date** | `2026-12-08` |
| **Related Requirements** | `FR-02`, `NFR-01`, `NFR-04`, `NFR-06` |
| **Final QA Verdict** | `PASS` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for TASK-02 on current branch.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

Executable evidence: `tests/qa/task02.qa.test.ts` (40 tests, TC-02-01…40) with an in-memory Prisma fake + injected Octokit fake + mocked Auth.js JWT guard. TC-02-41 is a code-inspection/manual-browser case (no jsdom/testing-library in this environment).

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-02-01` | Edge Case | Recency tiers at exactly 0/7/8/30/31/90/91/180/181/365/366/730/731 days, future, invalid date | 35/35/30/30/24/24/18/18/12/12/6/6/2, future 35, invalid 2 | `PASS` | — |
| `TC-02-02` | Edge Case | Stars 0/1/9/99/huge, negative, NaN, Infinity | Monotonic, negative/NaN/Inf = 0-star score, maxed total = 100 | `PASS` | — |
| `TC-02-03` | Edge Case | Whitespace language/description; trimmed description 18/19/20 chars | Whitespace scores 0; 19 chars → +10, 20 chars → +15 | `PASS` | — |
| `TC-02-04` | Happy Path | Fork with odd pre-penalty total 27; empty repo with max signals | Fork = round(27×0.5) = 14; empty = 0 | `PASS` | — |
| `TC-02-05` | Happy Path | Sync paginates pages 1–2 (`type=owner`, `sort=pushed`), one private repo on page 1 | Private repo never reaches DB; 2 public rows synced | `PASS` | — |
| `TC-02-06` | Edge Case | Repo with `size === 0` | No branch/language calls; stored `lastCommitSha=""`, score 0, lists `isEmpty` | `PASS` | — |
| `TC-02-07` | Edge Case | Branch HEAD returns HTTP 409 (empty git repo) | Stored empty with `languagesJson={}` | `PASS` | — |
| `TC-02-08` | Edge Case | 404 "Branch not found" vs generic 404 "Not Found" | Former stores empty; latter rejects `GithubUpstreamError(404)` with 0 writes, prior row intact | `PASS` | — |
| `TC-02-09` | Edge Case | One repo's branch returns 500 during a 2-repo sync | Whole sync rejects upstream; 0 upserts/deletes (no partial writes) | `PASS` | — |
| `TC-02-10` | Happy Path | `pushedAt` unchanged vs changed repo in one sync | Unchanged reuses cached SHA/languages with no fetch but refreshes stars/score; changed refetches | `PASS` | — |
| `TC-02-11` | Edge Case | Stale DB row + uncapped sync, then capped sync (`maxRepos=2` + `rel="next"`) | Uncapped deletes stale row; capped preserves it (no `deleteMany`) | `PASS` | — |
| `TC-02-12` | Happy Path | Fork repo synced with `includeForks=false` | Fork persisted + counted in `syncedCount`; hidden by `list(false)`, shown by `list(true)` | `PASS` | — |
| `TC-02-13` | Edge Case | `default_branch=null` with `size>0` | Treated empty; zero branch/language calls; score 0 | `PASS` | — |
| `TC-02-14` | Security / Auth | HTTP 403 with `x-ratelimit-remaining: 5`, generic message on list call | Maps to `GithubUpstreamError`, not rate-limit | `PASS` | — |
| `TC-02-15` | Edge Case | 403 rate-limit via case-variant headers / message only; reset + retry-after both present | Rate-limit detected; reset-derived 600s wins over `Retry-After: 30`; headerless case → nulls | `PASS` | — |
| `TC-02-16` | Edge Case | 429 only on `response.status` with `retry-after: 120` | `GithubRateLimitError`, `retryAfterSeconds=120`, `resetAt=now+120s` | `PASS` | — |
| `TC-02-17` | Happy Path | Languages endpoint 503 vs 429 | 503 degrades to `{}` and row saves; 429 aborts sync before any upsert | `PASS` | — |
| `TC-02-18` | Edge Case | Octokit throws a non-Error string | `GithubUpstreamError` with `statusCode=null` (no mapper crash) | `PASS` | — |
| `TC-02-19` | Happy Path | 3 DB rows (score tie 90) + 2 analyses on the top row | Order relevance desc → pushedAt desc; Prisma args exact (where/orderBy/include take-1); newest analysis only | `PASS` | — |
| `TC-02-20` | Edge Case | `languagesJson` = null / array / string / negative / string-valued / NaN / Infinity / 0 | Sanitized to finite non-negative entries only (`0` kept) | `PASS` | — |
| `TC-02-21` | Happy Path | Rows with differing `syncedAt`; empty user | `lastSyncedAt` = max row value; empty list → `null` | `PASS` | — |
| `TC-02-22` | Security / Auth | Unauthenticated GET with invalid `includeForks=banana` | `401` before query validation; service untouched | `PASS` | — |
| `TC-02-23` | Security / Auth | GET `includeForks` = `` / `TRUE` / `1` / `yes` | All `400` + `no-store`; service untouched | `PASS` | — |
| `TC-02-24` | Happy Path | Authenticated GET `includeForks=false` | Service called with `{includeForks:false}`; payload verbatim, `Cache-Control: no-store` | `PASS` | — |
| `TC-02-25` | Security / Auth | Service throws error containing internal table name | `500` generic body; internal text absent | `PASS` | — |
| `TC-02-26` | Security / Auth | POST `?includeForks=banana` with valid body | `400`; sync untouched | `PASS` | — |
| `TC-02-27` | Security / Auth | POST body extra field / `[]` / `null` / `"text"` | All `400` (strict Zod); sync untouched | `PASS` | — |
| `TC-02-28` | Happy Path | POST precedence: body vs query; empty body; whitespace-only body | Body wins over query; query applies when body empty; whitespace defaults `false` | `PASS` | — |
| `TC-02-29` | Security / Auth | POST with `NODE_ENV=production`, AUTH_SECRET set, JWT carries token | `getToken` called with `__Secure-authjs.session-token` + `secureCookie:true`; token reaches sync only — absent from response body and all logger calls | `PASS` | — |
| `TC-02-30` | Security / Auth | JWT `accessToken="   "`; and AUTH_SECRET unset | Whitespace token → sync receives `undefined`; no secret → `getToken` never called, sync still succeeds | `PASS` | — |
| `TC-02-31` | Edge Case | Sync throws headerless `GithubRateLimitError` | `429`, null `resetAt`/`retryAfterSeconds`, no `Retry-After` header | `PASS` | — |
| `TC-02-32` | Security / Auth | Sync throws upstream error; then unexpected error embedding a secret | `502` with safe message only / fully generic body; no stack, no secret, no `ECONNREFUSED` leak | `PASS` | — |
| `TC-02-33` | Edge Case | `formatRelativeTime` at 0s/59s/60s/59m/1h/23h/1d/6d/7d/29d/30d/364d/365d/730d, future, invalid, null | `just now`/`1 min ago`/`59 mins ago`/`1h`/`23h`/`1d`/`6d`/`1w`/`4w`/`1mo`/`12mo`/`1y`/`2y`/`just now`/`Unknown`/`Never` | `PASS` | — |
| `TC-02-34` | Edge Case | `getShortSha` for empty/whitespace/short/7-char/padded-long SHAs | `""` stays `""`; otherwise `#` + first 7 trimmed chars | `PASS` | — |
| `TC-02-35` | Edge Case | `getLanguageDotClass` null/empty/case-variants/unknown | Outline-strong for null+empty; case-insensitive buckets; unknown → `bg-electric-indigo` | `PASS` | — |
| `TC-02-36` | UI / Responsive | `RepoCard` SSR: GEMINI/GROQ/RULE_FALLBACK COMPLETED, FAILED analysis | `Cached · Gemini` (+ `Score 88` from 87.6, `#a4f8c12`), `Groq`, `Rule Fallback`, FAILED → `Not Analyzed` | `PASS` | — |
| `TC-02-37` | UI / Responsive | `RepoCard` SSR: empty repo; limit reached with selected vs unselected card | Empty card disabled + labelled, no score; selected stays enabled at limit, unselected disabled | `PASS` | — |
| `TC-02-38` | UI / Responsive | Dashboard client SSR with 0 repos | "No repositories synced yet" + `Sync GitHub Repositories` CTA + `Not synced yet`; no sticky bar / analyze CTA | `PASS` | — |
| `TC-02-39` | UI / Responsive | Dashboard client SSR initial render with 1 repo | Header, `Last synced`, search placeholder, switch `aria-checked=false`, 3 sort options, status pills; no sticky bar pre-selection | `PASS` | — |
| `TC-02-40` | UI / Responsive | Static contracts: client/card/page/route sources, Tailwind sticky token, Prisma schema, dependency pins | Lucide only, no CDN/Material/demo handle/token in client; page loads DB only (no Octokit/fetch/sync); `light-secondary=#0F172A`; 5 models + `@@unique([userId, githubRepoId])`; pins `next ^15.5.`/`zod ^4.6.7`/`next-auth beta.32`/`octokit ^22.` | `PASS` | — |
| `TC-02-41` | UI / Responsive | Fork toggle with `/api/repos` GET blocked/failing in a real browser: switch state, list contents, and sticky-bar count after the error banner | Switch/selection revert to the pre-toggle state on failure | `FAIL` | `BUG-02-01` |

---

## 3. Initial Run Summary (Run #1 — System Test)
* **Automated Tests Executed:** QA suite `40/40 passed` (`pnpm vitest run tests/qa/task02.qa.test.ts`); full suite under coverage `116/116 passed` (9 files). Coverage (`pnpm test:coverage`): **97.36% lines overall** (443/455) — `src/services/github.service.ts` **96.84%**, `src/app/api/repos/route.ts` **100%** (gate ≥75% overall, TASK-02 target ≥80% per file — both exceeded). `pnpm lint` PASS (0 errors/warnings), `pnpm typecheck` PASS (0 errors), `gitleaks git .` PASS (28 commits, 0 leaks).
* **Diff / spec inspection:** `git diff develop...HEAD` = 10 files (service, route, dashboard page + 3 components, 2 coding test files, task report, metrics). Zero changes to `prisma/schema.prisma`, `package.json`, or `src/lib/auth.ts` (`handleSession` token non-exposure regression surface untouched); zero FR-03…FR-07 or `FUTURE_EXTENSIONS.md` scope creep; server page performs DB reads only (no GitHub call on repeat loads, FR-02 caching criterion).
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` — (1) live GitHub sync against a real account (≤50 repos in ≤4s, NFR-01/FR-02 timing cannot be proven with instant mocks); (2) real OAuth login → server-side JWT token → sync round-trip; (3) browser verification at 1440px and 375px (grid collapse, sticky bar `#0F172A`, search/sort/pill/toggle interactions, 6-cap helper) — headless coverage here is SSR markup + static contracts only (TC-02-36…40), no jsdom/testing-library is installed; (4) TC-02-41 fork-toggle failure repro in DevTools (block `GET /api/repos`, toggle "Show forked repos").
* **Defects Identified in Run #1:**
  * `BUG-02-01` (`Severity: Low`): Fork-toggle failure leaves optimistic state inconsistent. `handleToggleForks` (`src/components/dashboard/RepoDashboardClient.tsx:184-219`) calls `setShowForks(nextShowForks)` at line 190 before the fetch; the `!response.ok` return (lines 199-202) and the `catch` (lines 214-215) set an error message but never revert `showForks`, and fork-selection pruning (lines 210-213) runs only on success. Repro: block `GET /api/repos`, toggle "Show forked repos" ON — the switch shows ON while the list still holds only previously fetched non-fork repos; toggling OFF on failure leaves selected fork IDs counted in the sticky bar while hidden. Violates FR-02's toggle contract ("filter out forks by default with an optional toggle") and the TASK-02 prompt requirement that the toggle "triggers/filters cleanly". Impact is confined to misleading switch/selection state until the next successful fetch/sync (no data loss, no security exposure; Analyze is a TASK-04 placeholder) — hence Low. Fix: revert `showForks` (and skip pruning) on both failure paths, then re-verify TC-02-41.
  * Observations (not tracker defects): `lastSyncedAt` derives from returned fork-filtered rows, so a forks-only account shows "Not synced yet" after reload despite a successful sync (TC-02-21 documents the mechanism); a sync returning exactly 100 repos conservatively skips stale-row deletion (`reachedCap` when the final page is full — safe direction); one repo's branch 500 aborts the whole sync before any writes (TC-02-09), an atomic failure trade-off worth revisiting only if partial-sync UX is later required.
* **Run #1 Verdict:** `PASS` (0 Critical/High/Medium defects; all automated gates pass; `BUG-02-01` is Low — fix recommended before or with TASK-03, retest via Retest Update in Section 4)

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-02` file.)*

### Retest Update #1 (2026-12-08) — Verification of Fix for `BUG-02-01`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-02_github-repo-sync.md` → `Update #1` (Commits `59b9217` `fix(ui): avoid optimistic fork toggle drift on fetch failure`, `9f603e4` docs/metrics)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-02 fixes and append Retest Update #1 to TEST-TASK-02.
  ```
* **Changes inspected:** `git log -n 8 --stat` + `git show 59b9217` (1 file, +6/−2: `src/components/dashboard/RepoDashboardClient.tsx`); `handleToggleForks` (`:184-222`) now captures `previousShowForks`, performs no `setShowForks(` before `await fetch(`, commits the single `setShowForks(nextShowForks)` only after `await response.json()`, restores `setShowForks(previousShowForks)` on both the `!response.ok` return (`:199-202`) and the `catch` (`:216-218`), and prunes fork selection only on the success path; switch exposes `aria-busy={isLoadingForks}` (`:367`, `disabled` retained). Run #1 matrix row `TC-02-41` is left as historical record; this entry supersedes it.
* **QA test updates:** `tests/qa/task02.qa.test.ts` — added executable `TC-02-41` regression asserting the above ordering (exactly one next-value commit after successful JSON parse, zero `setShowForks` before fetch, exactly two previous-value restores in the `!ok`/`catch` blocks, success-only pruning, `aria-busy`).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-02-41` | `BUG-02-01` | `PASS` | `pnpm vitest run tests/qa/task02.qa.test.ts` — 41/41 passed; toggle ON→OFF and OFF→ON failures now leave switch/list/selection at the pre-toggle state |
* **Regression Check:** `PASS` — `pnpm test:coverage` **117/117 passed (9 files), 97.36% lines (443/455)** ≥75% gate (`github.service.ts` 96.84%); `pnpm lint` exit 0 (0 errors/warnings); `pnpm typecheck` exit 0; `gitleaks git . --redact` exit 0 (30 commits, 0 leaks). Live sync/browser items from Run #1 (real GitHub sync ≤4s, OAuth round-trip, 1440px/375px visuals) remain **MANUAL CHECK REQUIRED** and unchanged; a real-browser fork-toggle failure repro is likewise **MANUAL CHECK REQUIRED** as a non-blocking supplement — the fix path is deterministic source ordering now encoded in `TC-02-41`.
* **Bug Tracker:** `BUG-02-01` recorded `VERIFIED` in `agent/test_reports/BUG_TRACKER.csv` (`task_id=Task-02`, `fixed_commit=59b92179fae9b3797d0202b5dc24c4f8ef4d93ac`, `verified_date=2026-12-08`); `pnpm qa:bugs:xlsx` regenerated `agent/test_reports/BUG_TRACKER.xlsx`.
* **Updated QA Verdict:** `PASS (Ready to Merge)`
