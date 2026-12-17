# Task Report: TASK-09 — 15-Repo AI Benchmark, Controlled A/B Experiment, Live User Trial & Final Evaluation Reports (`v1.0.0`)

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-09` |
| **Date Completed** | `2026-12-17` |
| **Related Requirements** | `NFR-01`, `NFR-02`, `NFR-05`, `NFR-06`, `SRS.md` §6 Release Scorecard, `PROJECT_WORK_FLOW.md` §5.2 |
| **Task Category** | `Evaluation/Release` |
| **Workflow Mode** | `Spec-Driven` |
| **Branch** | `docs/eval-benchmark-release` (+ isolated control branch `exp/ab-baseline-control`, never merged) |
| **Pull Request** | `PR #PENDING` (Target: `develop`; followed by `develop` → `main` promotion & final release tag **`v1.0.0`**) |
| **Commit SHAs** | `34a5df7`, `fbd0019`, `6717372`, + empirical results & evaluation reports commit |

---

## 1. Execution Summary Across All 4 Empirical Pillars

### Pillar 1 — 15-Repository Live AI Accuracy & Resilience Benchmark (`tests/eval/`)
- **Infrastructure Built & QA-Verified:**
  - `tests/eval/benchmark-dataset.json` — `15` verified public repositories across `TypeScript/JS` (4), `Python` (4), `Java` (4), and `Go/Rust/Docker` (3), with ground truth curated strictly from upstream manifests and independently verified via HTTP 200 by OpenCode QA (`TEST-TASK-09_eval-benchmark.md`).
  - `tests/eval/benchmark-metrics.ts`, `tests/eval/benchmark-15-repos.ts`, `tests/eval/benchmark-metrics.test.ts` (`14` unit tests) + `tests/qa/task09a.qa.test.ts` (`23` independent QA tests).
  - OpenCode QA caught `BUG-09-01` (`High`: latency gate compared mean instead of `p95 <= 15s` per `SRS NFR-01`); fixed in `fbd0019` and `VERIFIED` (`0 OPEN` defects on `Task-09`).
- **Live Benchmark Results (`tests/eval/results/benchmark-15-repos-results.json` & `.csv`):**
  - Provider breakdown: **`GEMINI`: 7**, **`GROQ`: 1**, **`RULE_FALLBACK`: 7**, **`FAILED`: 0** (`100%` availability).
  - **Tech Stack Precision:** **`96.67%`** (median `100%`, gate `>= 85%` **PASS**).
  - **Hallucination Rate:** **`3.33%`** (effective fabrication `0%`; grounding layer intercepted **`38`** ungrounded claims across `8` LLM runs; gate `<= 5%` **PASS**).
  - **Zod Validity:** **`100%`** (`15/15`, gate `>= 98%` **PASS**).
  - **`README.md` Completeness:** **`100%`** (`15/15`, `5/5` sections, gate `>= 80%` **PASS**).
  - **`p95` Latency (LLM runs):** **`6,726 ms`** (`6.73s`, avg `5.64s`, gate `<= 15,000 ms` **PASS**).
  - **ATS PDF Readability:** **`5/5 = 100%`** (`40.2–45.5 KB`, `90–423 ms`, `1` page, Vietnamese `pdftotext` PASS).
  - **Avg Total Tokens (LLM runs):** **`7,261`** tok/repo (documented accuracy-vs-token trade-off; amortized to `0` tokens on repeat Tier-1 SHA cache hits).
- **Human Rubric Evaluation (`tests/eval/results/rubric-15-repos.md`):**
  - Scored honestly by project author (`NTH236`) across all 15 repos:
  - **LLM Runs (`n = 8`):** **`4.25 / 5.0` (`85.0%`)** (`Rel 4.63 | Acc 4.13 | Cla 4.00` — **PASS `>= 3.8 / 5.0`**).
  - **Rule Fallback Runs (`n = 7`):** `3.10 / 5.0` (`Rel 3.00 | Acc 4.00 | Cla 2.29`).
  - **All 15 Repos Macro Average:** `3.71 / 5.0` (`74.2%`).

### Pillar 2 — Live Production User Trial (`tests/eval/results/user-trial-responses.csv`)
- **Sample:** `n = 8` authentic anonymous participants (`7` 4th-year IT students + `1` industry engineer/other) tested live Production (`https://gitfolio-ai-prod.onrender.com`) on `2026-12-15`–`2026-12-17`.
- **End-to-End Time (`NFR-05`):** **`100%` (`8/8`) `<= 5 min`** — mean **`3.19 min`**, median **`3.00 min`** (`97.3%–98.7%` time saved vs. `2–4 h` manual baseline — **PASS**).
- **Workflow Completion:** `100%` (`8/8`) completed OAuth → Sync → AI Analyze → CV PDF → README Studio; `62.5%` (`5/8`) published `/u/<username>`.
- **Likert Ratings (`1–5`):** `Q9 README: 4.13` (**PASS**), `Q6 Tech Stack: 4.00` (**PASS**), `Q11 Overall Satisfaction: 3.88` (**median `4.00`**, `0` ratings `<= 2`), `Q7 CV Bullets: 3.75`, `Q10 UI/Portfolio: 3.75`, `Q8 ATS PDF: 3.63`, grand mean `3.85 / 5.0`, **`87.5%` (`7/8`)** positive adoption intent.

### Pillar 3 — Controlled A/B Coding Agent Experiment (`tests/eval/results/ab-experiment-results.json` & `.md`)
- **Isolation:** Control Group (`Baseline-1` README + `Baseline-2` Sentry) executed in fresh No-Project conversations with zero access to `SRS.md`/`AGENTS.md`/`src/`, archived on unmerged branch `exp/ab-baseline-control` (`34d2ecc`).
- **Results:** Despite `0` lint/TS errors, Control Group produced **2.28× more bloated code** (`1,485` vs. `652` avg LOC), **`0` unit tests / `0.0%` coverage**, **`0%` CI first-pass rate**, and **11 escaped defects**—including **2 High-severity secret leaks** (`gsk_*` Groq & `AIza*` Gemini keys) and exact recurrences of `BUG-04-04` and `BUG-06-01`—compared to Treatment (`TASK-06` & `TASK-08`): **`0` escaped defects**, **`96.54%` avg coverage**, and **`100%` First-Pass CI**.

### Pillar 4 — Final Bilingual Evaluation Reports
- Created `doc/en/EVALUATION_REPORT.md` (`EVAL-GITFOLIO-EN-001`) and `doc/vi/EVALUATION_REPORT.md` (`EVAL-GITFOLIO-VI-001`) consolidating all empirical results, full lifecycle DevOps metrics, real cloud incidents (`BUG-04-05..07`, `BUG-08-04`), Threats to Validity, and post-`v1.0.0` roadmap.

---

## 2. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` | `PENDING` | `0` ESLint errors, `0` warnings |
| `pnpm typecheck` | `PASS` | `PENDING` | `0` TypeScript strict errors |
| `pnpm test:coverage` | `PASS` | `PENDING` | `539/539` tests (`31` files), Overall Coverage: `95.98%` Lines (`>= 75%` gate) |
| `gitleaks git . --redact` | `PASS` | `PENDING` | `0` secrets across full commit history |
| `docker build` | `Verified in CI` | `PENDING` | Runs on PR targeting `develop` |

---

## 3. Integration & Release Readiness
- **Merged to `develop`:** `PENDING` (ready for PR review & merge).
- **Final Release Milestone:** Tag **`v1.0.0`** on `main` immediately after `develop` → `main` promotion and `CD Production` green verification.
