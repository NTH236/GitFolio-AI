# Independent QA Test Report: TEST-TASK-01 — GitHub OAuth Authentication (FR-01), Initial Prisma Migration, Landing Page & Shared Dashboard Layout

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-01` |
| **Target Task / PR** | `TASK-01` (`feature/fr01-auth-and-landing` → `develop`, PR pending) |
| **Tester Agent** | `Independent QA Agent (opencode CLI, qa)` |
| **Created Date** | `2026-12-08` |
| **Related Requirements** | `FR-01`, `NFR-01`, `NFR-04`, `NFR-06`, `agent/ui_references/INDEX.md` |
| **Final QA Verdict** | `PASS` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for TASK-01 on current branch.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

Encoded suite: `tests/qa/task01.qa.test.ts` (in-memory Prisma fake at the `@/lib/prisma` boundary; no `.env`, live DB, or live OAuth required). `MANUAL CHECK REQUIRED` rows cannot run headlessly in this environment.

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-01-01` | Happy Path | Given a first-time GitHub profile, When `syncGithubUserAndPortfolio` runs, Then the user persists all FR-01 fields and a `DRAFT`/`MINIMAL_LIGHT` portfolio with `slug=username` is created | User + portfolio rows correct, `publishedAt=null` | `PASS` | — |
| `TC-01-02` | Happy Path | Given a customized (`PUBLISHED`/`DEVELOPER_DARK`/custom slug) portfolio, When the user logs in again, Then profile fields update but the portfolio is untouched and no second portfolio is created | Idempotent re-login, 1 user, 1 portfolio | `PASS` | — |
| `TC-01-03` | Edge Case | Given missing `email`/`bio`/`avatarUrl` and blank `displayName`, When sync runs, Then optionals persist as `null` and display name falls back to username | No throw, nulls persisted | `PASS` | — |
| `TC-01-04` | Edge Case | Given whitespace-padded `githubId`/`username`/`displayName`, When sync runs twice (padded, then clean), Then both hit the same trimmed row | No duplicate user | `PASS` | — |
| `TC-01-05` | Edge Case | Given a slug already owned by another user, When a new user with that username syncs, Then the slug resolves to `username-<last4 githubId>` | `alex` → `alex-7654` | `PASS` | — |
| `TC-01-06` | Edge Case | Given usernames with spaces/symbols/repeated hyphens, When slugs are built, Then invalid chars are sanitized and symbol-only names fall back to `user-<githubId>` | `dev user!` → `dev-user`; `!!!` → `user-987654` | `PASS` | — |
| `TC-01-07` | Negative | Given empty `githubId` or `username`, When sync runs, Then it throws and writes nothing | Rejection, 0 DB rows | `PASS` | — |
| `TC-01-08` | Edge Case | Given a one-time `P2002` slug race on portfolio create, When sync retries, Then it succeeds with the next slug candidate | `sam` → `sam-4321`, 2 create attempts | `PASS` | — |
| `TC-01-09` | Edge Case | Given a concurrent login creates the portfolio (`P2002` on `userId`), When sync recovers, Then it returns the concurrent portfolio | No duplicate, correct slug | `PASS` | — |
| `TC-01-10` | Negative | Given a generic DB failure on portfolio create, When sync runs, Then the error propagates and no portfolio is stored | Rejects, 0 portfolios | `PASS` | — |
| `TC-01-11` | Happy Path | Given a GitHub profile with `null` name/email/avatar, When `extractGithubProfile` runs, Then numeric id is stringified and user-object fallbacks apply (name → user → username) | Correct `GithubProfileInput` | `PASS` | — |
| `TC-01-12` | Negative | Given missing/whitespace `login`, missing id + `providerAccountId`, or no profile, When extraction runs, Then it returns `null` | Fail-closed extraction | `PASS` | — |
| `TC-01-13` | Happy Path | Given a valid GitHub sign-in callback, When `handleSignIn` runs, Then it syncs, rewrites `user.id` to the DB id, creates the DRAFT portfolio, and completes well under the FR-01 5s login budget (in-memory proxy) | `true`, DB id set, <1s | `PASS` | — |
| `TC-01-14` | Security / Auth | Given a non-GitHub provider, a profile without `login`, or no account, When `handleSignIn` runs, Then it returns `false` and writes nothing | Fail-closed, 0 DB rows | `PASS` | — |
| `TC-01-15` | Security / Auth | Given the DB sync throws during sign-in, When `handleSignIn` runs, Then it returns `false` (no partial session trust) | Fail-closed | `PASS` | — |
| `TC-01-16` | Security / Auth | Given GitHub sign-in then token refresh, When `handleJwt` runs, Then `userId`/`username`/`accessToken` persist server-side, empty refresh values do not overwrite, and non-GitHub tokens are never stored | Server-side token only | `PASS` | — |
| `TC-01-17` | Security / Auth | Given a token/session carrying `accessToken`, When Node `handleSession` and Edge `auth.config` session callbacks run, Then the client session contains only `id/username/name/email/image` and never the token value | No `accessToken` leakage (string search) | `PASS` | — |
| `TC-01-18` | Security / Auth | Given `auth.config`, When inspected, Then GitHub scope is exactly `read:user user:email`, strategy is JWT, session cookie is HTTP-only SameSite=Lax path=/ (Secure+`__Secure-` in production), sign-in page is `/`, `authorized` gates on `auth.user` | Minimal scopes, secure cookie | `PASS` | — |
| `TC-01-19` | Happy Path | Given the Auth.js route and middleware modules, When inspected, Then `GET`/`POST` handlers are functions and the middleware matcher is exactly `/dashboard/:path*` redirecting unauthenticated users to `/` | Wiring per TASK-01 | `PASS` | — |
| `TC-01-20` | Security / Auth | Given no session, When `requireAuthSession` runs, Then it returns `401 {error:"Unauthorized"}` with `Cache-Control: no-store` | FR-01 acceptance: 401 | `PASS` | — |
| `TC-01-21` | Security / Auth | Given partial sessions (id-only, username-only, undefined), When the guard runs, Then each returns 401 | Fail-closed on incomplete identity | `PASS` | — |
| `TC-01-22` | Security / Auth | Given a valid raw session polluted with `accessToken`/`role` extras, When the guard runs, Then only the whitelisted `{id,username,name,email,image,expires}` shape passes through | No token/role leakage | `PASS` | — |
| `TC-01-23` | Security / Auth | Given `handleJwt`→`handleSession` with a token lacking identity, When the result feeds `requireAuthSession`, Then the guard returns 401 | Chained fail-closed | `PASS` | — |
| `TC-01-24` | UI / Responsive | Given `src/app/page.tsx`, When statically inspected, Then real `signIn("github",{redirectTo:"/dashboard"})` + authenticated "Go to Dashboard" CTA exist, icons are `lucide-react`, `force-dynamic` is set, `sm:`/`md:`/`lg:` classes exist, and there is no Tailwind CDN / Material Symbols / `@minhnguyen` demo handle | INDEX.md rules 1/3/5 (static part) | `PASS` | — |
| `TC-01-25` | UI / Responsive | Given dashboard layout/nav/Tailwind tokens, When inspected, Then sidebar token is `240px` (`lg:w-sidebar`), layout redirects when id/username missing, sign-out posts to `/`, quota placeholder reads `10 / 10 AI analyses left today`, nav marks active route via `usePathname`/`aria-current`, tokens `#4F46E5`/`#F8FAFC` present | Shared shell contract (static part) | `PASS` | — |
| `TC-01-26` | UI / Responsive | Given root layout, When inspected, Then fonts load via self-hosted `next/font/local` (`inter-latin.woff2`, `jetbrains-mono-latin.woff2`, committed files exist) with no `next/font/google`/CDN fetches | INDEX.md rule 2 (updated `b63f83b`) | `PASS` | — |
| `TC-01-32` | Edge Case (Retest) | Given profile `email:""`/`avatar_url:""`/`bio:"   "` with valid user fallbacks, whitespace-only values with no fallback, and padded valid values, When `extractGithubProfile` runs, Then fallbacks apply / `null` / trimmed values respectively | `BUG-01-01` fixed: no `""` persisted | `PASS` | `BUG-01-01` |
| `TC-01-33` | Security / Auth (Retest) | Given a session getter throwing `Error` (and non-Error), When `requireAuthSession` runs, Then it returns `401 {error:"Unauthorized"}` + `Cache-Control: no-store` without propagating or leaking the error text | `BUG-01-02` fixed: fail-closed 401 | `PASS` | `BUG-01-02` |
| `TC-01-27` | Functional / Schema | Given `prisma/schema.prisma` vs the init migration SQL, When compared, Then all 5 tables, 4 enums, 7 unique indexes (incl. `(repositoryId,commitSha)`, `portfolios.userId`, `portfolios.slug`), FK cascades, `readme_drafts.sourceAnalysisId` `ON DELETE SET NULL`, and portfolio defaults `MINIMAL_LIGHT`/`DRAFT` match | No schema drift | `PASS` | — |
| `TC-01-28` | NFR / Threshold | Given `package.json`/`next.config.ts`, When inspected, Then watchlist pins hold (`next-auth ^5.0.0-beta.32`, `ai ^7.1.1`, `zod ^4.6.7`, `next ^15.5.x`, Prisma `^6.19.x`) and image hosts allow only `avatars.githubusercontent.com` (no wildcard) | AGENTS.md Section 6 | `PASS` | — |
| `TC-01-29` | Security / Auth | Given a real GitHub account, When signing in/out live (OAuth + DB), Then login completes ≤5s (FR-01), `users`/`portfolios(DRAFT, slug=username)` rows persist, `/dashboard` works authenticated and redirects to `/` after sign-out | Live OAuth E2E — **MANUAL CHECK REQUIRED**: `docker compose up -d db && pnpm prisma migrate deploy && pnpm dev`, incognito sign-in, verify rows in PostgreSQL, sign out, revisit `/dashboard` | `MANUAL CHECK REQUIRED` | — |
| `TC-01-30` | UI / Responsive | Given landing `/` (unauthenticated) and `/dashboard` (authenticated), When viewed at 1440px and 375px, Then layout is responsive with zero horizontal overflow and visible sign-in CTA | Browser visual check — **MANUAL CHECK REQUIRED**: DevTools device toolbar at 1440px & 375px, check overflow/console errors | `MANUAL CHECK REQUIRED` | — |
| `TC-01-31` | NFR / Threshold | Given a fresh PostgreSQL 16 database, When the init migration is applied, Then it completes cleanly and the first live login persists | Fresh-DB migration — **MANUAL CHECK REQUIRED**: `docker compose up -d db`, drop/recreate DB, `pnpm prisma migrate deploy && pnpm prisma migrate status` | `MANUAL CHECK REQUIRED` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)

* **Branch / diff inspected:** `feature/fr01-auth-and-landing` vs `develop` — 23 files, +2119/−23 (auth config/guard/service, middleware, landing + dashboard shell, UI primitives, init migration, tests, task report). Scope verified: no `FR-02`–`FR-07` API routes exist (`src/app/api/**` contains only `auth/[...nextauth]` and pre-existing `health`), consistent with the TASK-01 boundary.
* **Automated Tests Executed:**
  * `pnpm vitest run tests/qa/task01.qa.test.ts` — **28/28 passed** (1 file, `TC-01-01`–`TC-01-28`).
  * `pnpm test:coverage` — **51/51 passed** (6 files = 23 pre-existing + 28 QA). Coverage: **96.98% lines** (161/166), 97.04% statements, 90.30% branches, 96.66% functions — above the `vitest.config.ts` `lines >= 75` gate. TASK-01 files: `auth.ts` 100%, `auth.config.ts` 100%, `utils.ts` 100%, auth route 100%, `auth-user.service.ts` 92.00%, `auth-guard.ts` 83.33%.
  * `pnpm lint` — **PASS** (exit 0, 0 errors, 0 warnings; expected `next lint` deprecation notice on Next.js 15.5).
  * `pnpm typecheck` — **PASS** (exit 0, 0 errors, strict).
  * `gitleaks git . --redact` — **PASS** (16 commits scanned, ~732 KB, **no leaks found**).
  * `pnpm prisma validate` (dummy `DATABASE_URL`, per AGENTS.md watchlist #6) — **PASS** ("schema is valid").
* **Manual / UI / E2E Checks:** Not executable headlessly in this run — `TC-01-29` (live GitHub OAuth ≤5s + DB persistence + sign-out), `TC-01-30` (browser 1440px/375px responsiveness), and `TC-01-31` (fresh PostgreSQL migration apply) are marked **MANUAL CHECK REQUIRED** in Section 2 with crisp steps. Static UI-contract halves (`TC-01-24`–`TC-01-26`) passed; they do not substitute for the browser check.
* **Defects Identified in Run #1:**
  * `BUG-01-01` (`Severity: Low`): Empty-string profile fields are not normalized in `extractGithubProfile` (`src/lib/auth.ts:45-47` uses `??`, unlike the trimmed `||` fallback for `displayName` at lines 36-39). Exploratory probe evidence: profile `email:""`, `avatar_url:""` with valid user fallbacks yielded `email:""` (`AssertionError: expected '' to be 'fallback@example.com'`). Violates the robustness intent of FR-01 profile persistence; GitHub/Auth.js normally sends `null` rather than `""`, so real-world reachability is low and impact is cosmetic (blank email/avatar). Recommendation: trim-and-fallback for `email`/`avatarUrl`, plus a regression test.
  * `BUG-01-02` (`Severity: Low`): A throwing session getter propagates out of `requireAuthSession` (`src/lib/auth-guard.ts:23`, no try/catch) instead of failing closed with the 401 JSON contract. Probe evidence: getter throwing `Error("QA session backend exploded")` rejected the helper (`tests/qa/task01.qa.test.ts` probe, `src/lib/auth-guard.ts:23:28`). Still fail-closed (no auth bypass; future protected routes would surface a 500 instead of a clean 401 while the auth backend is down). Recommendation: catch session-backend errors, log via `logger.error`, return the same 401 response, plus a regression test.
  * No Critical/High/Medium defects found. The two exploratory probes were run in a temporary suite iteration (2 failed as documented above) and are not encoded in the final 28-test suite, since both behaviors exceed TASK-01's explicit acceptance criteria (`TC-01-01`–`TC-01-28` pass) and are tracked here as non-blocking Low defects for a follow-up fix with regression tests.
* **Run #1 Verdict:** `PASS`

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-01` file.)*

### Retest Update #1 (2026-12-08) — Verification of Fixes for `BUG-01-01`, `BUG-01-02` and `next/font/local` Layout
* **Linked Coding Agent Update:** `agent/task_reports/TASK-01_auth-and-landing.md` → `Update #1` (Commit `9c23da9` `fix(auth): normalize blank OAuth profile fields and fail-closed on session resolver errors`); font change via merge commit `b63f83b` (`fix(build): self-host Inter and JetBrains Mono via next/font/local`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-01 fixes (BUG-01-01, BUG-01-02) and updated next/font/local layout on current branch. Update tests/qa/task01.qa.test.ts for BUG-01-01/BUG-01-02 regression and INDEX.md next/font/local contract, append Retest Update #1 inside Section 4 of agent/test_reports/TEST-TASK-01_auth-and-landing.md, record BUG-01-01 and BUG-01-02 as VERIFIED in agent/test_reports/BUG_TRACKER.csv (task_id=Task-01), and run pnpm qa:bugs:xlsx to regenerate agent/test_reports/BUG_TRACKER.xlsx.
  ```
* **Changes inspected:** `git log -n 5 --stat` + `git show 9c23da9/b63f83b`; `src/lib/auth.ts:41-51` (`normalizeOptional` trim/fallback/null for `email`/`avatarUrl`/`bio`), `src/lib/auth-guard.ts:40-45` (try/catch → `logger.error` → shared `401` helper `Cache-Control: no-store`), `src/app/layout.tsx` (`next/font/local`, `./fonts/inter-latin.woff2` + `./fonts/jetbrains-mono-latin.woff2`, `--font-inter`/`--font-jetbrains-mono`, `display:"swap"`; both woff2 files present 48432/31340 bytes), `agent/ui_references/INDEX.md` rule 2 (self-hosted, no live `next/font/google` fetch).
* **QA test updates:** `tests/qa/task01.qa.test.ts` — added `TC-01-32` (`BUG-01-01`: blank-fallback, whitespace→`null`, padded→trimmed) and `TC-01-33` (`BUG-01-02`: `Error` + non-Error throws → `401` JSON, no error-text leak); updated `TC-01-26` to the `next/font/local` INDEX.md contract (local import/srcs/variables/`swap`, `next/font/google` + CDN absent, woff2 files exist).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-01-32` | `BUG-01-01` | `PASS` | `pnpm vitest run tests/qa/task01.qa.test.ts` — 30/30 passed; blank profile now yields `fallback@example.com`/fallback avatar/`bio:null` |
  | `TC-01-33` | `BUG-01-02` | `PASS` | Same run; throwing getter returns `401 {error:"Unauthorized"}` + `no-store`, body excludes `"QA session backend exploded"` |
  | `TC-01-26` | — | `PASS` | Same run; static contract + both committed woff2 files present (visual 1440px/375px still `TC-01-30` MANUAL CHECK REQUIRED) |
* **Regression Check:** `PASS` — `pnpm vitest run tests/qa/task01.qa.test.ts` **30/30**; `pnpm test:coverage` **55/55 (6 files), 97.09% lines (167/172)** ≥75% (`auth-guard.ts` 90%); `pnpm lint` exit 0 (0 errors/warnings); `pnpm typecheck` exit 0. `TC-01-29`/`TC-01-30`/`TC-01-31` (live OAuth ≤5s, browser 1440/375px, fresh-DB migration) remain **MANUAL CHECK REQUIRED** — unchanged by this retest.
* **Bug Tracker:** `BUG-01-01` and `BUG-01-02` recorded `VERIFIED` in `agent/test_reports/BUG_TRACKER.csv` (`task_id=Task-01`, `fixed_commit=9c23da9810dfb0d6c46ce6916bc49714ccf71ac6`, `verified_date=2026-12-08`); `pnpm qa:bugs:xlsx` regenerated `agent/test_reports/BUG_TRACKER.xlsx` (sheets: `Summary`, `Task-01`).
* **Updated QA Verdict:** `PASS`
