# Independent QA Test Report: TEST-TASK-09 — 15-Repo Real GitHub AI Accuracy Benchmark Infrastructure (Part A)

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-09` |
| **Target Task / PR** | `TASK-09` Part A (`docs/eval-benchmark-release`, commit `34a5df7` ahead of `develop`; PR not yet opened) |
| **Tester Agent** | `Independent QA Agent (opencode CLI, qa — DeepSeek V4.1 Flash)` |
| **Created Date** | `2026-12-17` |
| **Related Requirements** | `NFR-01`, `NFR-02`, `NFR-04`, `NFR-06`; SRS §6 Evaluation Scorecard; `TASK-09` Part A; `DIAGRAM.md` Diagrams 4–5; `AGENTS.md` §2/§4/§6 |
| **Final QA Verdict** | `PASS` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for TASK-09 (Part A — 15-Repo Real GitHub AI Accuracy Benchmark Infrastructure) on current branch docs/eval-benchmark-release. Audit tests/eval/benchmark-dataset.json, tests/eval/benchmark-metrics.ts, tests/eval/benchmark-15-repos.ts, tests/eval/benchmark-metrics.test.ts, and package.json; write independent QA tests in tests/qa/task09a.qa.test.ts and report in agent/test_reports/TEST-TASK-09_eval-benchmark.md; update agent/test_reports/BUG_TRACKER.csv and regenerate BUG_TRACKER.xlsx if any defects are found.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

Encoded independent QA suite: `tests/qa/task09a.qa.test.ts` (23 tests, derived from `SRS.md`, `TASK_BACKLOG.md` `TASK-09`, `DIAGRAM.md`, and `AGENTS.md` — not from `benchmark-metrics.test.ts`). Runner helpers, metric functions, README renderer, CV profile builder and the real `@react-pdf/renderer` + host `pdftotext 26.11.0` run directly; live GitHub/LLM calls are not made in automated tests.

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-09A-01` | Happy Path / Dataset | Given `benchmark-dataset.json`; when loaded; then 15 unique `owner/repo` entries exist across TS/JS 4, Python 4, Java 4, Go/Rust/Docker 3, with 14 README + 1 non-README repos, branches, notes, evidence and normalized unique ground truth | Exact 15-repo dataset contract holds | `PASS` | — |
| `TC-09A-02` | Happy Path / Ground Truth | Given REPO-01 `NTH236/GitFolio-AI`; when compared with local `package.json`/manifests and root files; then ground truth covers actual dependencies and `hasReadme:false` matches absence of root `README.md` | Ground truth grounded in local repo evidence | `PASS` | — |
| `TC-09A-03` | Edge Case / Dataset | Given each category; when ground truth is checked; then TS/JS includes Node.js, Python includes Python, Java includes Java, Go/Rust/Docker includes Go/Rust/Docker, and all named required repos exist | Category ground truth aligned with stacks | `PASS` | — |
| `TC-09A-04` | Edge Case / Normalization | Given versioned/parenthetical tech strings; when normalized; then versions/suffixes stripped and canonical aliases applied (e.g. `Next.js 15.5` → `next.js`) | Deterministic canonical normalization | `PASS` | — |
| `TC-09A-05` | Edge Case / Normalization | Given near-miss tech names (`JavaScript` vs `Java`, `React Native` vs `React`, `C` vs `C++`/`C#`, `MongoDB` vs `SQL`); when metrics computed; then no loose substring matching and aliases deduplicated | Exact-token matching only | `PASS` | — |
| `TC-09A-06` | Happy Path / Metrics | Given predicted vs ground-truth sets; when `computeTechStackMetrics` runs; then precision, recall, hallucination, matched/hallucinated/missing are exact; empty inputs return finite 0/100 without NaN | Correct metric math and empty-input handling | `PASS` | — |
| `TC-09A-07` | NFR / Threshold | Given `SRS_BENCHMARK_THRESHOLDS`; when compared to SRS §6 and NFR-01/NFR-02; then precision 85%, hallucination 5%, Zod 98%, README 80%, tokens 3000, latency 15000 ms, ATS PDF 100% | Threshold constants match SRS | `PASS` | — |
| `TC-09A-08` | Happy Path / Aggregation | Given 15 mixed-provider results (13 Gemini, 1 Groq, 1 Rule Fallback) + 5 PDF checks; when aggregated; then provider breakdown, LLM-only token/latency stats (avg 1521.43 tokens, avg 1242.86 ms, median 1200 ms, p95 1800 ms), ungrounded sum and ALL gates pass | Summary statistics and gates correct | `PASS` | — |
| `TC-09A-09` | NFR / Threshold | Given 15 Gemini results with 14×1000 ms + 1×30000 ms; when aggregated; then `p95LatencyMs=30000` must fail NFR-01 `<= 15 s (p95)` gate even though mean is 2933.33 ms | Latency gate FAILS on p95 > 15 s | `FAIL` | `BUG-09-01` |
| `TC-09A-10` | Edge Case / Boundaries | Given exact-threshold results and just-over-limit results; when gated; then all 7 gates pass at exact boundary (85%, 5%, 98%, 80%, 3000 tokens, 15000 ms, 100% PDF) and fail just over each limit | Inclusive pass/fail boundaries exact | `PASS` | — |
| `TC-09A-11` | Edge Case / Degenerate | Given RULE_FALLBACK-only, schema-invalid and empty datasets; when aggregated/gated; then LLM stats are null, Zod/token/latency/ATS gates fail honestly, no NaN appears | Honest failure for degenerate runs | `PASS` | — |
| `TC-09A-12` | Edge Case / Stats | Given empty/even/odd arrays; when `computeMedian` and `computePercentile` run; then empty→0, even average, odd middle, deterministic percentile interpolation | Deterministic statistical helpers | `PASS` | — |
| `TC-09A-13` | Output Contract / CSV | Given results with commas, quotes, CR/LF, pipes; when `renderBenchmarkCsv` runs; then 24-column stable header and RFC-4180 escaping/quoted fields | Valid CSV with 24 columns | `PASS` | — |
| `TC-09A-14` | Output Contract / Rubric | Given 15 dataset results; when `renderRubricMarkdown` runs; then 15 detail sections and 15 blank score rows exist with no fabricated rubric scores | Rubric template complete and non-fabricated | `PASS` | — |
| `TC-09A-15` | Edge Case / Output Escaping | Given repo name containing `|` and newline/pipe highlight; when rendered; then heading/body preserve text and summary/table cells escape pipes/newlines (row split into exactly 8 cells with escaped `\|`) | Markdown table integrity preserved | `PASS` | — |
| `TC-09A-16` | Edge Case / Env Parsers | Given optional/non-negative env values; when parsed; then empty/invalid/negative inputs fall back, `BENCHMARK_LIMIT` clamps to dataset size, `0` allowed for delay | Safe CLI env parsing | `PASS` | — |
| `TC-09A-17` | Edge Case / CV Profiles | Given 15 results; when 5 CV profiles built; then IDs `CV-01..05`, schema-valid CV data, deduplicated skills capped at 30, project tech ≤12/highlights ≤4, Vietnamese name/education markers present, Java/Go-only profiles filtered and 6-project stress profile produced | 5 diverse schema-valid ATS CV fixtures | `PASS` | — |
| `TC-09A-18` | Happy Path / README | Given valid `AnalysisResult`; when polished README rendered; then `evaluateReadmeCompleteness` reports 5/5 sections, balanced code fences, valid GFM tables | Generated README meets 5-section completeness | `PASS` | — |
| `TC-09A-19` | Contract / Package | Given `package.json` and eval files; when inspected; then `eval:benchmark` = `tsx tests/eval/benchmark-15-repos.ts`, `tsx` installed, and no `ollama`/`puppeteer` dependency; dataset/metrics/runner/results placeholder exist | Script wiring and anti-hallucination deps compliant | `PASS` | — |
| `TC-09A-20` | NFR / Threshold (PDF) | Given 5 benchmark CV profiles and host `pdftotext 26.11.0`; when real PDFs rendered/verified; then each has valid `%PDF` magic, ≤500 KB, ≤3 s, 1 page, non-empty extracted text, expected markers, `pdftotextPassed=true`, overall `passed=true` | 5/5 ATS PDF profiles pass all limits | `PASS` | — |
| `TC-09A-21` | Negative / Security (PDF) | Given non-PDF magic, 500 KB+1, 3001 ms latency, 2 pages, missing marker, empty text and pdftotext failure carrying a fake API key; when `verifyAtsPdfBuffer` runs; then every invalid check fails and error text contains `[REDACTED]`, not the fake key | Strict PDF verifier and secret redaction | `PASS` | — |
| `TC-09A-22` | Resilience / Security | Given `benchmark-15-repos.ts` source; when inspected; then it wires Gemini → Groq → deterministic rule fallback, recognizes provider/schema errors, sanitizes error paths via `sanitizeSensitiveText` (≥4 call sites), uses env-only keys and writes CSV/rubric/PDF checks | 3-tier escalation and redaction wired | `PASS` | — |
| `TC-09A-23` | Security / Secrets (NFR-04) | Given eval source/dataset files; when scanned for hardcoded Gemini/Groq/GitHub/OpenAI-style key patterns; then zero matches | Zero committed credentials | `PASS` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)

* **Automated Tests Executed:**
  * Independent QA suite: `pnpm vitest run tests/qa/task09a.qa.test.ts --reporter=verbose` → **22 passed / 1 failed (23)**; failure is `TC-09A-09` intentionally asserting the violated NFR-01 p95 latency gate (`BUG-09-01`).
  * Coding Agent baseline: `pnpm vitest run tests/eval/benchmark-metrics.test.ts` → **13/13 passed**.
  * Full regression excluding new QA suite: `pnpm vitest run --coverage --exclude tests/qa/task09a.qa.test.ts` → **30 files / 515 tests passed**, exit `0`; coverage **95.98% lines** (2414/2515), 95.39% statements, 86.56% branches, 96.93% functions (gate `lines >= 75%` passes).
  * Full suite with QA suite: `pnpm test:coverage` → exit `1`, **30 files passed / 1 failed**, **537 tests passed / 1 failed (538)**; sole failure is the intentional `BUG-09-01` assertion, so no coverage summary is emitted on the failing run.
  * `pnpm lint` → exit `0` (`✔ No ESLint warnings or errors`).
  * `pnpm typecheck` → exit `0` (`tsc --noEmit`).
  * `gitleaks git . --redact` → exit `0` (**118 commits scanned, ~4.57 MB, no leaks found**).
  * `pnpm qa:bugs:xlsx` → regenerated `agent/test_reports/BUG_TRACKER.xlsx` with sheets `Summary, Task-01, Task-02, Task-E2E, Task-03..Task-08, Task-09`.
* **Manual / UI / E2E Checks:**
  * **Upstream dataset audit (executed 2026-12-17 via raw GitHub endpoints):** all **15/15** repo slugs exist with matching default branches; all **15/15** `groundTruthEvidence` paths returned HTTP 200; REPO-01 has no root `README.md` and tracks 7 `ui_references` HTML files + `scripts/generate_bug_xlsx.py`; REPO-13 declares `hasReadme:true` valid via lowercase `readme.md`; REPO-15 Docker ground truth supported by `k8s-specifications/*.yaml` and worker `.NET`/Docker manifests. REPO-06 MySQL ground truth verified against upstream: `requirements.txt` has `psycopg2-binary` only, but the repo `Dockerfile` installs `pymysql` and `config.py` passes `DATABASE_URL` through to SQLAlchemy, so MySQL is a supported deployment option — **not logged as a defect**.
  * **Live 15-repo benchmark execution — `MANUAL CHECK REQUIRED`:** requires network quota + secrets (`GITHUB_TOKEN` optional/strongly recommended, `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`; note `.env.example` omits `GITHUB_TOKEN`, and unauthenticated GitHub API is limited to 60 req/hr while the runner warns on stderr). Run in an approved environment: `GITHUB_TOKEN=... GOOGLE_GENERATIVE_AI_API_KEY=... GROQ_API_KEY=... pnpm eval:benchmark`, then verify console scorecard, `tests/eval/results/benchmark-15-repos-results.json` (`summary.totalRepos === 15`, `llmRunCount >= 1`), 15 data rows in `.csv`, and `rubric-15-repos.md` contains 15 manual scoring tables.
  * **Human rubric scoring (`NFR-02` / SRS §6, ≥ 3.8/5.0) — `MANUAL CHECK REQUIRED`:** automated suite verifies rubric template completeness and blank non-fabricated score cells only; human evaluators must fill Relevance/Accuracy/Clarity scores for the 15 repos after a live run.
  * **Automated runtime check (`TC-09A-20`) executed:** real `@react-pdf/renderer` + `pdftotext 26.11.0` passed all 5 benchmark CV profiles (≤500 KB, ≤3 s, 1 page, expected markers extracted).
* **Defects Identified in Run #1:**
  * `BUG-09-01` (`Severity: High`, `OPEN`): `tests/eval/benchmark-metrics.ts:454,517-525` — `srsGateEvaluation.avgLatencyMs` compares the **mean** latency (`avgLatencyMs`) to `SRS_BENCHMARK_THRESHOLDS.maxAvgLatencyMs = 15000`, while SRS `NFR-01` requires **Fresh AI repo analysis ≤ 15 s (p95)**. `p95LatencyMs` is computed at line 454 and returned in the summary but is never evaluated by any gate. Reproduction (TC-09A-09): 15 GEMINI results with 14×`latencyMs=1000` and 1×`latencyMs=30000` yields `p95LatencyMs=30000`, `avgLatencyMs=2933.33`, yet `summary.srsGateEvaluation.avgLatencyMs.passed === true`. Fix requirement: evaluate `p95LatencyMs <= 15_000` (rename gate or expose dedicated p95 gate and report observed p95), and update unit/QA tests accordingly.
* **Non-blocking Observations (no separate defect logged):**
  * Alias harmonization: `src/agent/schemas.ts` maps alias `djangorestframework` to canonical `Django`, while `tests/eval/benchmark-metrics.ts:216` maps it to `django rest framework`. Affects recall display only (precision/hallucination gates unaffected; REPO-07 ground truth includes both entries).
  * Runner routes Gemini `AgentSchemaValidationError` to Groq then `RULE_FALLBACK`, mirroring production `src/agent/fallback.ts`; `DIAGRAM.md` Diagram 5 Part A draws schema-invalid-after-retry directly to `RULE_FALLBACK`. Pre-existing production behavior; benchmark mirrors production.
  * Threshold comparisons use display-rounded values (`round2` on mean/percentages), and env parsers use `parseInt` (accepts values with trailing non-digit characters). Low-risk display/config niceties.
  * Process reminder: no `agent/task_reports/TASK-09_*.md` or `TASK-09` row in `agent/AGENT_METRICS.csv` exists yet on this branch; required by `AGENTS.md` §5 before opening the PR (outside QA write scope).
* **Run #1 Verdict:** `FAIL — Returned to Coding Agent` (`BUG-09-01` High OPEN; final verdict `FAIL (Blocked)`).

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-09` file.)*

### Retest Update #1 (2026-12-17) — Verification of Fix for `BUG-09-01`

* **Linked Fix Commit:** `fbd0019` — `fix(eval): enforce SRS NFR-01 p95 latency gate and strict integer env parsing (BUG-09-01)` (files: `tests/eval/benchmark-metrics.ts`, `tests/eval/benchmark-metrics.test.ts`, `tests/eval/benchmark-15-repos.ts`; no task report exists yet for `TASK-09`).
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest TASK-09 (Part A) fixes on current branch docs/eval-benchmark-release, update BUG_TRACKER.csv and regenerate BUG_TRACKER.xlsx, and append Retest Update #1 to agent/test_reports/TEST-TASK-09_eval-benchmark.md.
  ```
* **Fix Audit (`fbd0019`):**
  * `SRS_BENCHMARK_THRESHOLDS.maxP95LatencyMs = 15_000` added; `BenchmarkSummary.srsGateEvaluation` gains a dedicated `p95LatencyMs` gate whose `observed` is the computed `p95LatencyMs` and whose `passed` requires `llmRunCount > 0 && p95LatencyMs !== null && p95LatencyMs <= 15_000`.
  * Legacy `avgLatencyMs` gate is repointed to the same p95 check (`target: "<= 15000 ms (p95)"`, `observed: p95LatencyMs`), so no latency gate can report a false PASS on a 30 s tail while the mean is low. A `p95=30000 / mean=2933.33` run now fails both gates.
  * Bonus hardening in scope of the same commit: `parseOptionalPositiveIntEnv` and `parseNonNegativeIntEnv` now require `/^\d+$/` and `Number.isSafeInteger`, rejecting trailing-garbage inputs (`"5abc"`, `"2500ms"`) that previously parsed via `parseInt`.
* **Retested Cases:**

  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-09A-09` | `BUG-09-01` | `PASS` | Independent QA suite `tests/qa/task09a.qa.test.ts` (strengthened: asserts `p95LatencyMs.passed === false`, `avgLatencyMs.passed === false`, `avgLatencyMs.observed === 30000`, and `p95LatencyMs.target` contains `p95`): `p95=30000/mean=2933.33` now fails latency gates (was false PASS). |
  | `TC-09A-10` | `BUG-09-01` | `PASS` | Exact boundary `latencyMs=15000` passes all gates; `15001` fails both `p95LatencyMs` and `avgLatencyMs` gates. |
  | `TC-09A-11` | `BUG-09-01` | `PASS` | `RULE_FALLBACK`-only run has `p95LatencyMs === null` and both latency gates `passed === false`; empty dataset fails every gate honestly (no NaN). |
  | `TC-09A-16` | `BUG-09-01` | `PASS` | Env parsers reject `"5abc"` → `null` and `"2500ms"` → fallback (`7000`); valid values/clamping unchanged. |
  | `TC-09A-08`, `TC-09A-20` | — | `PASS` | 15 mixed-provider aggregation all 8 gates pass (`p95=1800 <= 15000`); 5/5 real ATS PDFs pass via host `pdftotext 26.11.0`. |

* **QA Test Hardening (QA-owned file only):** `tests/qa/task09a.qa.test.ts` — `TC-09A-20` now carries a `60_000 ms` timeout (5 real `@react-pdf/renderer` renders under v8 coverage instrumentation exceeded the 5 s default with `TestTimeoutError`; standalone run was 1.07 s, coverage run 5.93 s); stale Run #1 comment in `TC-09A-09` corrected; explicit `p95LatencyMs` gate assertions added to `TC-09A-09/10/11`.
* **Regression & Quality Gates Re-run (2026-12-17):**
  * `pnpm vitest run tests/qa/task09a.qa.test.ts` → **23/23 passed** (exit `0`).
  * `pnpm vitest run tests/eval/benchmark-metrics.test.ts` → **14/14 passed** (exit `0`, incl. new BUG-09-01 regression test and 15 s PDF timeout).
  * `pnpm test:coverage` → **31 files / 539 tests passed**, exit `0`; coverage **95.98% lines** (2414/2515), 95.39% statements, 86.56% branches, 96.93% functions (gate `lines >= 75%` passes).
  * `pnpm lint` → exit `0` (`✔ No ESLint warnings or errors`).
  * `pnpm typecheck` → exit `0` (`tsc --noEmit`).
  * `gitleaks git . --redact` → exit `0` (**119 commits scanned, ~4.57 MB, no leaks found**).
  * `pnpm qa:bugs:xlsx` → `BUG_TRACKER.xlsx` regenerated with sheets `Summary, Task-01, Task-02, Task-E2E, Task-03..Task-08, Task-09`; `Task-09` sheet shows `BUG-09-01` as `VERIFIED` (fixed commit `fbd0019…`).
* **Tracker Update:** `agent/test_reports/BUG_TRACKER.csv` — `BUG-09-01`: `status` `OPEN` → `VERIFIED`, `fixed_commit` = `fbd0019ab1ab0b23148ff59c8eb1747181934d80`, `verified_date` = `2026-12-17`, retest note appended to `actual_behavior`. No new defects found; **0 OPEN bugs** for `Task-09`.
* **Non-Blocking Observations (carried forward / new, no defect logged):**
  * `srsGateEvaluation.avgLatencyMs` is now a duplicate of `p95LatencyMs` (same `observed`/target, misleading key name). Harmless for gate correctness; cosmetic rename/removal recommended in a follow-up before/after PR (would require updating `benchmark-metrics.test.ts` and `task09a.qa.test.ts` consumers).
  * Previously noted observations remain unchanged (alias `djangorestframework` → `django rest framework` display-only; schema-invalid retry → Groq mirrors production fallback).
  * **Process reminder:** `agent/task_reports/TASK-09_*.md` and the `TASK-09` row in `agent/AGENT_METRICS.csv` are still absent on this branch — required by `AGENTS.md` §5 before opening the PR (outside QA write scope).
  * **Carried manual checks — `MANUAL CHECK REQUIRED`:** live 15-repo benchmark run (`pnpm eval:benchmark` with secrets) and human rubric scoring (`NFR-02`, ≥ 3.8/5.0) remain pending an approved network/credential environment; automated scope (Part A infrastructure) is fully verified.
* **Updated QA Verdict:** `PASS (Ready to Merge)` — `BUG-09-01` `VERIFIED`, 0 Critical/High/Medium defects open, all automated gates green.
