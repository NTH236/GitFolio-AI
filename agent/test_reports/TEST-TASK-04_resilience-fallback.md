# Independent QA Test Report: TEST-TASK-04 — 3-Tier Resilience Engine (SHA Cache → Groq → Rule Fallback), Daily Rate Limiting (FR-04), `POST /api/agent/analyze` & Live Dashboard Wiring

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-04` |
| **Target Task / PR** | `TASK-04` (`feature/fr04-resilience-fallback` → `PR #10`, target `develop`; milestone `v0.5.0` upon merge; commits `45409fb`, `19ea25f`, `c35cacc`, `a8a4580`, `9600840`, `dbb8277`, fix `5b80a6a`, docs `823f342`, fix2 `ccf92bc`, docs `bb32861`) |
| **Tester Agent** | `Independent QA Agent (OpenCode CLI qa)` |
| **Created Date** | `2026-12-08` |
| **Related Requirements** | `FR-04`, `FR-08`, `NFR-01`, `NFR-03`, `NFR-04`, `NFR-06` |
| **Final QA Verdict** | `PASS` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for TASK-04 on current branch.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

Executable evidence: `tests/qa/task04.qa.test.ts` (48 tests, TC-04-01…48; TC-04-39…42 added in Retest #1, TC-04-43…48 added in Retest #2) using a stateful in-memory Prisma fake (real `checkDailyAnalysisQuota` counting, real upsert-unique semantics), injected `agentRunner`, fake Octokit, and a hoisted delegate for the route module — no `.env`, network, PostgreSQL, or live LLM key required. Live-browser/OAuth/real-DB/real-provider checks are `MANUAL CHECK REQUIRED` (see Section 3). Run #1 results below are historical (34/38); Retest #1 results are in Section 4 (40/42); Retest #2 results are in Section 4 (48/48).

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-04-01` | Happy Path | Gemini succeeds on cache miss | `GEMINI`, not cached/fallback, row persisted with tokens, ≥5-section README seeded, FR-08 telemetry logged | `PASS` | — |
| `TC-04-02` | Happy Path / NFR | Valid COMPLETED cache, no forceRefresh | Cached returned, 0 LLM calls, 0 upserts, latency ≤200ms, quota unchanged | `PASS` | — |
| `TC-04-03` | Edge Case | Cache hit while 10/10 quota used | Cached still served, 0 LLM calls | `PASS` | — |
| `TC-04-04` | Happy Path | `forceRefresh:true` on cached repo | Cache bypassed, LLM re-run, single row updated | `PASS` | — |
| `TC-04-05` | Edge Case | Cached `resultJson` fails Zod (1 highlight) | Treated as cache miss, fresh valid analysis | `PASS` | — |
| `TC-04-06` | Edge Case | Cached status `FAILED` | Treated as cache miss | `PASS` | — |
| `TC-04-07` | Chaos / Tier-2 | Gemini 429 → Groq | `GROQ`, `fallbackTriggered`, `timeoutMs=20000` both calls, per-provider keys, GitHub token passed | `PASS` | — |
| `TC-04-08` | Chaos / Tier-2 | Gemini schema-validation error → Groq | `GROQ` success | `PASS` | — |
| `TC-04-09` | Chaos / Tier-3 | Gemini 503 + Groq timeout, manifests present | `RULE_FALLBACK` valid Zod, grounded stack (Next/React/Prisma), 0 tokens persisted, <3s, draft seeded | `PASS` | — |
| `TC-04-10` | Edge Case | Both LLMs down + existing user draft | Rule result returned, existing draft untouched | `PASS` | — |
| `TC-04-11` | Edge Case | Draft seed race throws Prisma `P2002` | Swallowed, analysis still succeeds | `PASS` | — |
| `TC-04-12` | Edge Case | Draft seed throws generic error | Analysis still succeeds/persists | `PASS` | — |
| `TC-04-13` | Security / IDOR | `repositoryId` owned by another user | `RepositoryNotFoundError` 404 before quota/LLM/upsert | `PASS` | — |
| `TC-04-14` | Negative | `lastCommitSha` `""` and `"   "` | `EmptyRepositoryError` 400, 0 LLM calls | `PASS` | — |
| `TC-04-15` | Security / Quota | 10 fresh rows in 24h | `429` before LLM, `resetAt`=oldest+24h, `Retry-After` seconds correct | `PASS` | — |
| `TC-04-16` | Boundary | 9 used rows, fresh analysis | Allowed; post-analysis quota = 10/10 | `PASS` | — |
| `TC-04-17` | Edge Case / Resilience | Cache hit + quota checker throws | Cached analysis still returned (quota degraded), 0 LLM calls | `FAIL` | `BUG-04-01` |
| `TC-04-18` | Security / Quota | 12 sequential `forceRefresh` of same repo+SHA (real quota service) | ≤10 fresh analyses succeed; 11th rejected 429 | `FAIL` | `BUG-04-02` |
| `TC-04-19` | Unit / Contract | Quota query shape; 0 rows | Filters `userId`+`gte now-24h`+`GEMINI/GROQ` only; full 10/10, `resetAt=null` | `PASS` | — |
| `TC-04-20` | Unit / Boundary | 12 rows in window | Blocked; `resetAt`=3rd-oldest+24h (earliest expiry back under 10) | `PASS` | — |
| `TC-04-21` | Unit / Edge | `computeRetryAfterSeconds` null/garbage/past/future, invalid `now` | 3600 / 3600 / 1 / exact delta / ≥1 | `PASS` | — |
| `TC-04-22` | Tier-3 / Edge | GitHub fully offline, minimal metadata | Schema-valid result, `["Source Code"]`, metadata evidence, 3 highlights, confidence 0.5 | `PASS` | — |
| `TC-04-23` | Tier-3 / Edge | Garbage `languagesJson`, blank language/description, name `"---"` | Schema-valid, title fallback, summary ≤160, `["Source Code"]` | `PASS` | — |
| `TC-04-24` | Tier-3 / Grounding | `requirements.txt` (Flask/pg) + README with fence/HTML | Stack grounded (Python/Flask/PostgreSQL); cleaned snippet has no fence code/HTML | `PASS` | — |
| `TC-04-25` | Tier-3 / Edge | All primary manifests 404, `Dockerfile` present | Secondary manifest consulted; Docker+Python stack, clone step | `PASS` | — |
| `TC-04-26` | Tier-3 / Grounding | Plain Maven/JUnit `pom.xml` (no Spring) | No fabricated Spring Boot command in generated usage/installation | `FAIL` | `BUG-04-03` |
| `TC-04-27` | Security / Secrets | Gemini error embeds provider tokens + quoted multi-word password | Groq succeeds; raw secrets absent from all fallback logs, `[REDACTED]` present | `PASS` | — |
| `TC-04-28` | Security / Auth | Unauthenticated (incl. malformed body) | 401 `no-store` before parsing; analyze never called | `PASS` | — |
| `TC-04-29` | Negative / Validation | 14 bad bodies (empty/malformed/array/null/missing/blank/wrong types/extra fields) | All 400 `no-store`; analyze never called | `PASS` | — |
| `TC-04-30` | Happy Path / Security | Auth + padded `repositoryId`, no `forceRefresh`; JWT carries GitHub token | 200 `no-store`, trimmed id, `forceRefresh:false`, token passed server-side only, absent from body | `PASS` | — |
| `TC-04-31` | Edge Case | No `AUTH_SECRET`; `getToken` rejects | Still 200 with `githubAccessToken: undefined` (public-API degradation) | `PASS` | — |
| `TC-04-32` | Error Mapping | Empty→400, NotFound(IDOR)→404 generic (no id echoed), RateLimit→429 | `Retry-After: 3600`, `resetAt`+`quota` in body, all `no-store` | `PASS` | — |
| `TC-04-33` | Security / Errors | Unexpected error embedding token + internal paths | Generic 500 body only; no secret/host path leaked | `PASS` | — |
| `TC-04-34` | Contract | Route module surface | `POST` exported, `GET` undefined | `PASS` | — |
| `TC-04-35` | Regression (Tier-2) | Analyzer with missing keys for `GROQ` vs `GEMINI` | Fail-fast 401 errors carry the correct provider identity (no cross-provider mislabel) | `PASS` | — |
| `TC-04-36` | UI / Wiring (static) | Dashboard client/card/layout/quota indicator sources | Live batch loop+progress, 429 halt, amber rule-fallback banner, re-analyze (`forceRefresh:true`), quota CustomEvent, 3 provider badges; layout no longer static `10 / 10` | `PASS` | — |
| `TC-04-37` | Scope / Schema (static) | New files, `prisma/schema.prisma`, `package.json` | No puppeteer/chromium/ollama/react-pdf in TASK-04 files; composite uniques intact; `@ai-sdk/google`+`@ai-sdk/groq` present | `PASS` | — |
| `TC-04-38` | NFR / Telemetry | Real `formatLogEntry` with FR-08 token counts | `promptTokens/completionTokens/totalTokens` survive serialization as numbers | `FAIL` | `BUG-04-04` |
| `TC-04-39` | Edge Case / Quota (Retest #1) | 5 fresh Gemini analyses, then both providers down so the same row becomes `RULE_FALLBACK`, then quota read | Prior 5 fresh AI analyses still count (`used=5`); only 5 more fresh AI analyses allowed before 429 | `PASS (Retest #2)` | `BUG-04-02` |
| `TC-04-40` | Edge Case / Quota (Retest #1) | 10 fresh analyses exhaust quota, then process restart simulated via module reset against the same DB rows | `used=10`, `allowed=false` after restart (no fresh allowance) | `PASS (Retest #2)` | `BUG-04-02` |
| `TC-04-41` | Tier-3 / Grounding (Retest #1) | Grounded Spring Boot `pom.xml` (`spring-boot-starter-web`) | `usageExample="mvn spring-boot:run"` (fix must not overcorrect) | `PASS (Retest #1)` | — |
| `TC-04-42` | Security / Telemetry (Retest #1) | Logger with numeric token counts (incl. nested) plus string token secrets | Numeric counts preserved; string secrets (incl. nested `apiKey`) still `[REDACTED]` | `PASS (Retest #1)` | — |
| `TC-04-43` | Edge Case / Quota (Retest #2) | 5 fresh Gemini analyses → `RULE_FALLBACK` overwrite → module-reset "restart" | `used=5` after restart (RULE overwrite + restart combined preserve quota) | `PASS (Retest #2)` | `BUG-04-02` |
| `TC-04-44` | Edge Case / Quota (Retest #2) | 3 pure `RULE_FALLBACK` analyses (no displaced AI row), then quota read + 1 Gemini | Rule runs consume 0 quota (`used=0`); following Gemini becomes `used=1` | `PASS (Retest #2)` | — |
| `TC-04-45` | Edge Case / Quota (Retest #2) | 5 fresh Gemini + 5 fresh Groq (Tier-2) analyses, then 11th attempt | Shared cap: `used=10`, 11th rejected 429 before any LLM call | `PASS (Retest #2)` | `BUG-04-02` |
| `TC-04-46` | Edge Case / Quota (Retest #2) | 10 fresh analyses at T, quota read at T+24h+1s, then fresh analysis | Window expiry: `used=0` (ledger pruned), new analysis allowed (`used=1`) | `PASS (Retest #2)` | — |
| `TC-04-47` | Resilience / Security (Retest #2) | Persisted ledger file corrupted (`{not-valid-json`, custom `GITFOLIO_RATE_LIMIT_STORE_PATH`), then 3 fresh analyses + module-reset restart | No crash (DB-only count), recovered ledger persists `used=3` across restart, file mode `0600` | `PASS (Retest #2)` | `BUG-04-02` |
| `TC-04-48` | Edge Case / Quota (Retest #2) | 3 fresh analyses, then DB rows removed, quota read twice | Stale bucket evicted and persisted: `used=0` on both reads (no phantom quota) | `PASS (Retest #2)` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)
* **Automated Tests Executed:**
  * `pnpm vitest run tests/qa/task04.qa.test.ts` → **34 passed / 38 (4 failed)** — the 4 failures are the defect-demonstrating probes below, not harness errors.
  * `pnpm test:coverage` (full suite incl. QA file) → **247 passed / 251**, exit 1 solely from those 4 QA failures. Re-run excluding the QA file (`--exclude tests/qa/task04.qa.test.ts`) → Coding suite **213/213 PASS**; Overall **94.57% Lines** (≥75% gate), `fallback.ts` **87.21%**, `api/agent/analyze/route.ts` **92.30%**, `rate-limit.service.ts` **100%**, `analyzer.ts` **92.57%** — matches the Coding Agent report.
  * `pnpm lint` → **PASS** (0 errors/warnings). `pnpm typecheck` → **PASS** (0 errors). `gitleaks git .` → **PASS** (52 commits, 0 leaks).
  * Schema/package drift: `git diff develop...HEAD -- prisma/schema.prisma package.json` is empty (0 drift, as required).
* **Manual / UI / E2E Checks:**
  * `MANUAL CHECK REQUIRED` — Live browser dashboard at 1440px & 375px: log in (GitHub OAuth), select 2–4 repos, click "Analyze Selected with AI", verify `Analyzing X of Y…` progress, per-card live badges (`Cached · Gemini`/`Groq`/`Rule Fallback`), amber banner on rule fallback, graceful stop+banner at 429, sidebar quota decrement without reload, and "Re-analyze" on an analyzed card. Steps: `docker compose up -d db`, `pnpm dev`, sign in, repeat at both widths, check for horizontal overflow.
  * `MANUAL CHECK REQUIRED` — Real PostgreSQL upsert/draft-seed behaviour (unique `(repositoryId, commitSha)`, `(userId, repositoryId)`) and real Gemini→Groq failover with live keys (revoke/ratelimit primary key, confirm Groq-labelled result; kill both keys, confirm editable `RULE_FALLBACK` draft in ≤3s on immediate 429s). Headless QA used faithful fakes/injection only.
* **Defects Identified in Run #1:**
  * `BUG-04-01` (`Severity: Low`): Tier-1 cache hit is denied when the quota checker throws (`src/agent/fallback.ts:453`). Repro TC-04-17: valid cached row + throwing `quotaChecker` → whole call rejects (route would 500). Violates FR-04 Tier-1 "return cached analysis immediately" / NFR-03 graceful degradation. Expected: serve cache with degraded/default quota.
  * `BUG-04-02` (`Severity: Medium`): Daily quota counts distinct `(repositoryId, commitSha)` rows, not fresh analyses (`src/agent/fallback.ts:601-629` upsert-in-place + `src/services/rate-limit.service.ts:57-77`). Repro TC-04-18: 12 sequential `forceRefresh` analyses of the same repo all succeed (runner called 12×, `quotaRemaining` stayed 9). Violates SRS FR-04 req. 4 (max 10 fresh analyses/user/24h) and TASK-04 chaos scenario (4). Expected: 11th fresh analysis rejected 429 before any LLM call regardless of repo/SHA repetition.
  * `BUG-04-03` (`Severity: Low`): Deterministic Tier-3 fabricates `mvn spring-boot:run` for any `pom.xml` (`src/agent/fallback.ts:230-232`). Repro TC-04-26: JUnit-only pom → stack correctly lacks Spring Boot yet `usageExample="mvn spring-boot:run"`. Violates FR-04 Tier-3 manifest-grounding (and FR-03 grounding principle). Expected: Spring Boot command only when Spring Boot is actually detected; otherwise a generic Maven command.
  * `BUG-04-04` (`Severity: Medium`): Serialized FR-08 telemetry loses token counts — logger redacts every `*Token*` key (`src/lib/logger.ts:11,29-30`). Repro TC-04-38: `formatLogEntry(..., {promptTokens:1100, completionTokens:320, totalTokens:1420})` emits `"[REDACTED]"` strings (also visible in raw fallback stdout logs during TC-04-18). Violates FR-08 (complete `promptTokens`/`completionTokens` on every job record) and defeats NFR-01 ≤3,000 tokens/repo measurement. Expected: numeric token *counts* preserved; redaction limited to secret-string values.
* **Run #1 Verdict:** `FAIL — Returned to Coding Agent`

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-04` file.)*

### Retest Update #1 (2026-12-08) — Verification of Fix for `BUG-04-01`…`BUG-04-04`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-04_resilience-fallback.md` → `Update #1` (Fix commit `5b80a6a` `fix(fallback): resolve QA defects BUG-04-01 through BUG-04-04`; docs commit `823f342`). Fix diff inspected: `git show 5b80a6a` (`src/agent/fallback.ts`, `src/lib/logger.ts`, `src/services/rate-limit.service.ts` + regression tests).
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-04 fixes and append Retest Update #1 to TEST-TASK-04.
  ```
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-04-17` | `BUG-04-01` | `PASS` | Throwing `quotaChecker` on Tier-1 hit now degrades to a default quota snapshot and serves the cache (0 LLM calls); `fallback.ts:457-472` try/catch confirmed |
  | `TC-04-18` | `BUG-04-02` | `PASS` (partial) | 12 sequential same-provider `forceRefresh` now capped at 10 fresh analyses with 429 before the 11th LLM call (in-memory overwrite ledger) |
  | `TC-04-26` | `BUG-04-03` | `PASS` | Plain Maven/JUnit pom yields `usageExample="mvn test"` with no `spring-boot` string anywhere in draft |
  | `TC-04-41` | `BUG-04-03` | `PASS` | New positive control: grounded Spring Boot pom still yields `mvn spring-boot:run` (fix does not overcorrect) |
  | `TC-04-38` | `BUG-04-04` | `PASS` | `formatLogEntry` now preserves numeric `promptTokens=1100`/`completionTokens=320`/`totalTokens=1420` |
  | `TC-04-42` | `BUG-04-04` | `PASS` | New probe: string `completionTokens`/`accessToken`/nested `apiKey` secrets still `[REDACTED]`; nested numeric `totalTokens` preserved |
  | `TC-04-39` | `BUG-04-02` | `FAIL` | 5 fresh Gemini analyses (`used=5`), then a `RULE_FALLBACK` overwrite of the same `(repositoryId, commitSha)` row resets quota to `used=0, remaining=10` — the 5 performed AI analyses are erased, so up to 15 fresh AI analyses succeed in 24h. Root cause: `rate-limit.service.ts:52-86` reconciliation deletes the overwrite bucket when the latest DB timestamp is absent from the GEMINI/GROQ-only result set (true after a RULE overwrite) |
  | `TC-04-40` | `BUG-04-02` | `FAIL` | After 10 fresh analyses (`used=10, allowed=false`), a simulated process restart (module reset, same DB rows) drops quota to `used=1, allowed=true`. Root cause: the overwrite ledger is a module-scope in-memory `Map` (`rate-limit.service.ts:23`) with no durable persistence, so restarts/redeploys/scale-out silently renew the 10/24h allowance |
* **Regression Check:** `FAIL` — no coding-suite regressions (`pnpm vitest run --coverage --exclude tests/qa/task04.qa.test.ts` → **216/216 PASS**, Overall **94.62% Lines**, `fallback.ts` 88.31%, `api/agent/analyze/route.ts` 92.30%, `rate-limit.service.ts` 95.65%, `logger.ts` 100%), but the QA suite itself is **40/42** with the 2 residual `BUG-04-02` failures above. `pnpm lint` → **PASS** (0 errors/warnings); `pnpm typecheck` → **PASS** (0 errors); `gitleaks git .` → **PASS** (54 commits, 0 leaks); full `pnpm test:coverage` → **256 passed / 258**, exit 1 solely from `TC-04-39`/`TC-04-40`.
* **Manual Checks:** `MANUAL CHECK REQUIRED` — unchanged from Run #1 (live browser at 1440px/375px, real PostgreSQL upsert behaviour, real Gemini→Groq failover with live keys). Headless fakes/injection only in this retest.
* **Defect Disposition:** `BUG-04-01` **VERIFIED** (Low), `BUG-04-03` **VERIFIED** (Low), `BUG-04-04` **VERIFIED** (Medium). `BUG-04-02` **remains OPEN** (Medium, partial fix): fix loop #2 must (a) stop reconciliation from erasing counts when an AI row is overwritten by `RULE_FALLBACK`, and (b) persist fresh-analysis counts durably beyond process memory (a durable per-analysis event/reservation record — any `prisma/schema.prisma` change needs explicit human approval per the TASK-04 guardrails); extending the in-memory `Map` alone cannot satisfy TC-04-40.
* **Updated QA Verdict:** `FAIL (Blocked)` — Coding Agent fix loop #2 required (1 of max 2 loops used); do not merge until `TC-04-39`/`TC-04-40` pass.

### Retest Update #2 (2026-12-08) — Verification of Fix Loop #2 for `BUG-04-02`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-04_resilience-fallback.md` → `Update #2` (Fix commit `ccf92bc` `fix(fallback): persist durable rate-limit overwrite ledger across restarts and rule fallbacks`; docs commit `bb32861`). Fix diff inspected: `git show ccf92bc` (`src/services/rate-limit.service.ts` file-backed ledger, `src/agent/fallback.ts` `recordAnalysisRowUpdate` on every upsert). Zero drift confirmed: `git diff develop...HEAD -- prisma/schema.prisma package.json` is empty.
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-04 fixes and append Retest Update #2 to TEST-TASK-04.
  ```
* **Fix mechanism verified in code:** ledger relocated from a module-scope `Map` to a JSON file (atomic temp-file + rename, mode `0600`, `GITFOLIO_RATE_LIMIT_STORE_PATH`-configurable, in-memory fallback only if the filesystem write fails) reloaded on every check/write (`rate-limit.service.ts:48-140`); `fallback.ts` now calls `recordAnalysisRowUpdate` before *every* upsert (including `RULE_FALLBACK`, displaced in-window `GEMINI`/`GROQ` timestamp recorded, anchor `(latestRowCreatedAtMs, latestRowProvider)` updated); reconciliation verifies non-AI anchors via `repoAnalysis.findUnique` instead of assuming deletion (`rate-limit.service.ts:214-283`).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-04-39` | `BUG-04-02` | `PASS` | 5 fresh Gemini → `RULE_FALLBACK` overwrite → quota still `used=5`; exactly 5 more fresh AI analyses allowed before 429 |
  | `TC-04-40` | `BUG-04-02` | `PASS` | 10 fresh analyses → module-reset restart against same DB rows → `used=10, allowed=false` (file ledger reloaded) |
  | `TC-04-43` | `BUG-04-02` | `PASS` | New combined probe: 5 fresh → RULE overwrite → restart → `used=5` (both Retest #1 bypasses closed together) |
  | `TC-04-45` | `BUG-04-02` | `PASS` | New probe: 5 Gemini + 5 Groq count toward one shared cap; 11th rejected 429 before any LLM call |
  | `TC-04-47` | `BUG-04-02` | `PASS` | New probe: corrupted ledger JSON degrades to DB-only count without crashing; 3 fresh analyses re-persist (`used=3` after restart, mode `0600`) |
  | `TC-04-44` | — | `PASS` | New probe: 3 pure `RULE_FALLBACK` runs consume 0 quota; next Gemini is analysis #1 (`used=1`) |
  | `TC-04-46` | — | `PASS` | New probe: at T+24h+1s the ledger-backed usage prunes to `used=0` and a fresh analysis is allowed |
  | `TC-04-48` | — | `PASS` | New probe: DB rows removed → stale bucket evicted persistently; repeated reads stay `used=0` (no phantom quota) |
  | `TC-04-01`…`38`, `41`, `42` | `BUG-04-01/03/04` + regressions | `PASS` | Full suite re-run below; previously verified fixes unchanged |
* **Regression Check:** `PASS` — `pnpm vitest run tests/qa/task04.qa.test.ts` → **48/48 PASS** (run 3× consecutively, no stale-ledger flakiness across runs sharing the tmpdir ledger file); `pnpm test:coverage` → **265/265 PASS**, Overall **95.16% Lines** (≥75% gate), `fallback.ts` **94.69%**, `api/agent/analyze/route.ts` **97.43%**, `rate-limit.service.ts` **89.36%** (≥85% TASK-04 criterion), `logger.ts` **100%**; `pnpm lint` → **PASS** (0 errors/warnings); `pnpm typecheck` → **PASS** (0 errors); `gitleaks git .` → **PASS** (56 commits, 0 leaks).
* **Manual Checks:** `MANUAL CHECK REQUIRED` — unchanged from Run #1 (live browser dashboard at 1440px/375px, real PostgreSQL upsert behaviour, real Gemini→Groq failover with live keys). Additionally, production-topology check at TASK-08: the ledger is per-filesystem, so confirm the deployed runtime is a single instance (per `DIAGRAM.md` Diagram 6) — a multi-instance/serverless deployment would fragment the tmpdir ledger per instance and would need a DB-backed event table (schema change, human approval) for a globally shared cap.
* **Defect Disposition:** `BUG-04-02` **VERIFIED** (Medium; fixed in `ccf92bc`). All four Run #1 defects (`BUG-04-01`…`BUG-04-04`) are now `VERIFIED`; no new defects opened in this retest.
* **Updated QA Verdict:** `PASS (Ready to Merge)` — 0 Critical/High/Medium defects open; all automated gates green. PR may target `develop` (milestone `v0.5.0` due upon merge); the TASK-08 manual checks above remain outstanding.

### Retest Update #3 (2026-12-09) — Live Staging E2E & Cloud Chaos Verification (Render Oregon + Neon PostgreSQL)
* **Linked Coding/DevOps Updates:** `agent/task_reports/TASK-04_resilience-fallback.md` → `Update #3` (`PR #11` `dbcc4d5` Staging CD workflow, `PR #12` `2b2963e` LLM model IDs + env overrides, `PR #13` `f556da9` `prepareStep` final-answer guarantee + token/latency optimization).
* **Environment Verified:** Live HTTPS Staging `https://gitfolio-ai-staging.onrender.com` (Render Free Docker Web Service, Region `Oregon US West`, `WEB_CONCURRENCY=1`, single-container stateful `/tmp` matching `DIAGRAM.md` Diagram 6) backed by Neon PostgreSQL 16 (`staging` branch, Singapore) + real GitHub OAuth App + real Google AI Studio & GroqCloud API keys.
* **Live Staging Test Execution Matrix (Closes Prior `MANUAL CHECK REQUIRED` Items):**

| Test ID | Category | Live Staging Scenario | Observed Result & Telemetry Evidence | Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-04-LIVE-01` | DevOps / CD | Push/merge to `develop` triggers `.github/workflows/cd-staging.yml` (Neon `prisma migrate deploy` → Render Deploy Hook → `/api/health` smoke test) | Workflow GREEN (`57s`–`4m` end-to-end); `GET /api/health` returned `HTTP 200`, `{"status":"ok","db":"up","latencyMs":3,"commit":"dbcc4d5..."}` matching deployed `develop` SHA | `PASS` | — |
| `TC-04-LIVE-02` | E2E / Auth & Sync | Real GitHub OAuth sign-in (`@NTH236`) on HTTPS Staging + click `Sync GitHub` | Session cookie (`__Secure-authjs.session-token`) issued cleanly behind Render proxy (`trustHost: true`); synced `11` real public repos in `1,614ms` | `PASS` | — |
| `TC-04-LIVE-03` | Live Integration / Models | First live `Re-analyze` calls against real Gemini & Groq endpoints | Exposed **`BUG-04-05`** (`HTTP 404` retired `gemini-2.5-flash` & `llama-3.3-70b-versatile` → fixed in `PR #12`), **`BUG-04-06`** (`HTTP 400` geo-block on Render Singapore → fixed via Oregon migration), and **`BUG-04-07`** (5-step `NoObjectGeneratedError` / `20s` retry timeout + Groq `8K TPM` `429` → fixed in `PR #13`) | `PASS (Post-Fix)` | `BUG-04-05`, `BUG-04-06`, `BUG-04-07` |
| `TC-04-LIVE-04` | Live Tier-2 Failover & Anti-Hallucination | Re-analyze `NTH236/SpingBoot` on live Staging after `PR #13` (`f556da9`) | Gemini hit `20s` timeout during peak load → automatic failover to **Tier-2 Groq (`openai/gpt-oss-20b`)** succeeded in **`2,856ms`** (`toolCallsCount: 2`, `schemaValid: true`, **`ungroundedFilteredCount: 7`** verified live); UI updated card badge to emerald **`Groq`** and sidebar quota decremented **`10/10 -> 9/10`** without page reload | `PASS` | — |
| `TC-04-LIVE-05` | Live Tier-3 Graceful Degradation | Re-analyze `NTH236/alphabot` during live Gemini `HTTP 503` (*high demand*) + Groq `HTTP 400` (*tool-call parsing failed*) | Both cloud providers failed cleanly without `500` crash → **Tier-3 `RULE_FALLBACK`** returned valid schema (`schemaValid: true`, `promptTokens: 0`, `completionTokens: 0`), displayed amber fallback banner on `/dashboard`, preserved sidebar quota at **`9/10`** | `PASS` | — |

* **Regression & Automated Suite Check (`f556da9`):** `PASS` — `pnpm lint` (`0` errors/warnings), `pnpm typecheck` (`0` errors), `pnpm test:coverage` (**`268/268`** PASS, Overall **`95.18%`** Lines; `analyzer.ts` **`93.06%`**, `api/health/route.ts` **`100%`**), `gitleaks git .` (`63` commits, `0` leaks).
* **Live Staging Defect Disposition:** `BUG-04-05` **VERIFIED** (High, `2b2963e`), `BUG-04-06` **VERIFIED** (Medium, Render Oregon region), `BUG-04-07` **VERIFIED** (High, `f556da9`). Total defects in `BUG_TRACKER.csv`/`BUG_TRACKER.xlsx`: **19/19 `VERIFIED`, 0 `OPEN`**.
* **Operational Notes for `TASK-08` / `TASK-09`:**
  1. Render single-container topology (`WEB_CONCURRENCY=1`) confirmed live, validating the file-backed rate-limit overwrite ledger assumption from Retest #2.
  2. Free-tier `gemini-3.5-flash-lite` experiences intermittent upstream `HTTP 503` spikes during US daytime peak hours; operators can switch to an alternate Gemini/Groq model anytime via Render `GEMINI_MODEL_ID` / `GROQ_MODEL_ID` (e.g., `gemini-3.5-flash` or `qwen/qwen3.8-27b`) with zero code changes.
* **Final Live Staging Verdict:** `PASS (Staging CD Live & Verified — Ready for TASK-05)`
