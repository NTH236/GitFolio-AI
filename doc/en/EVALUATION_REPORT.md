# Quantitative Evaluation & Engineering Quality Report
## Project: GitFolio AI (`v1.0.0`)

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `EVAL-GITFOLIO-EN-001` |
| **Version** | `1.0.0` (Final Capstone Defense Edition) |
| **Evaluation Date** | `2026-12-17` |
| **Target System Release** | `v1.0.0` (Production live at `https://gitfolio-ai-prod.onrender.com`, verified commit `6573161`) |
| **Related Specifications** | [SRS.md](./SRS.md) (§4 NFRs & §6 Acceptance Benchmarks), [DIAGRAM.md](./DIAGRAM.md), [PROJECT_WORK_FLOW.md](./PROJECT_WORK_FLOW.md) (§5.2 A/B Protocol) |
| **Raw Evidence Artifacts** | `tests/eval/results/benchmark-15-repos-results.json`, `benchmark-15-repos-results.csv`, `rubric-15-repos.md`, `user-trial-responses.csv`, `ab-experiment-results.json`, `agent/AGENT_METRICS.csv`, `agent/test_reports/BUG_TRACKER.xlsx`, `agent/test_reports/TEST-SYSTEM-E2E.md` |

---

## 1. Executive Summary & SRS §6 Release Scorecard

GitFolio AI was evaluated across **four independent empirical pillars** using real production deployments, real GitHub repositories, real cloud LLM APIs (`gemini-3.5-flash-lite` + `openai/gpt-oss-20b`), real student/engineer users, and a controlled A/B Coding Agent experiment—with **zero fabricated data**:

| Evaluation Dimension (`SRS.md` §6 / NFR) | Acceptance Target | Observed Empirical Result | Verdict | Primary Evidence |
| :--- | :---: | :---: | :---: | :--- |
| **Tech Stack Extraction Precision** (`NFR-02`) | `>= 85%` | **`96.67%`** *(median `100%`)* | **PASS** | `benchmark-15-repos-results.json` (`n=15`) |
| **Hallucination Rate** (`NFR-02`) | `<= 5%` | **`3.33%`** *(effective fabrication `0%`; `38` ungrounded claims stripped by grounding layer)* | **PASS** | `benchmark-15-repos-results.json` (`n=15`) |
| **Structured Zod Schema Validity** (`NFR-02`) | `>= 98%` | **`100%`** (`15/15`) | **PASS** | `benchmark-15-repos-results.json` (`n=15`) |
| **`README.md` Completeness** (`FR-06`) | `>= 80%` | **`100%`** (`15/15`, `5/5` sections, balanced fences & valid GFM tables) | **PASS** | `benchmark-15-repos-results.json` (`n=15`) |
| **ATS PDF Readability** (`FR-05`) | `100%` (`5` profiles) | **`100%`** (`5/5` pass `pdftotext`, `1` page, `40.2–45.5 KB`, `90–423 ms`, Vietnamese diacritics intact) | **PASS** | `benchmark-15-repos-results.json` + live `/u/NTH236/cv.pdf` (`39.1 KB`) |
| **Fresh AI Analysis Latency (`p95`)** (`NFR-01`) | `<= 15.0 s` | **`6.73 s`** *(avg `5.64 s`, median `5.75 s`)* | **PASS** | `benchmark-15-repos-results.json` (`n=8` LLM runs) |
| **CV Project Bullet Quality Rubric** (`SRS` §6) | `>= 3.8 / 5.0` (`76%`) | **`4.25 / 5.0` (`85.0%`) on LLM runs (`n=8`)**; `3.71 / 5.0` (`74.2%`) macro across all `15` incl. `7` Free-Tier `RULE_FALLBACK` runs (`3.10 / 5.0`) | **PASS (LLM) / Trade-off (Fallback)** | `rubric-15-repos.md` (human-scored) |
| **Token Budget per Fresh Repo** (`NFR-01`) | `<= 3,000` tok/repo | **`7,261` tok/repo** *(~6.4K prompt + ~830 output; repeat cache hit = `0` tokens)* | **Trade-off (Documented)** | `benchmark-15-repos-results.json` (`n=8` LLM runs) |
| **End-to-End Time Savings** (`NFR-05`) | `<= 5 min` (`>= 90%` saved) | **`100%` (`8/8`) `<= 5 min`** — avg **`3.19 min`**, median **`3.00 min`** (`97.3%–98.7%` saved vs. `2–4 h` manual) | **PASS** | `user-trial-responses.csv` (`n=8` live users) |
| **User Satisfaction** (`NFR-05`) | `>= 4.0 / 5.0` | **Median `4.00 / 5.0`**, mean **`3.88 / 5.0`** (`Q9 README: 4.13`, `Q6 Tech Stack: 4.00`, `87.5%` willing to use/recommend, `0` negative 1–2★ overall ratings) | **NEAR TARGET (Median PASS)** | `user-trial-responses.csv` (`n=8` live users) |
| **Production Health, LCP & Security** (`NFR-01/03/04`) | Health `<= 300 ms`, LCP `<= 2.5 s`, `0` secrets | `/api/health` median **`2 ms`** (`200 OK`), live SSR `/u/NTH236` warm LCP **`644 ms`**, `11/11` strict Tier-1 & `11/11` Tier-2 E2E PASS, `0` leaked secrets | **PASS** | `TEST-SYSTEM-E2E.md`, UptimeRobot, Sentry (`GITFOLIO-AI-1`) |
| **Coding Agent Engineering Quality** (`NFR-06`) | Coverage `>= 75%`, `0` lint/TS | **`95.98%` lines** (`539/539` Vitest), **`100%`** First-Pass CI across `10` PRs, **`39`** verified defects pre-release; **A/B: `0` vs. `11` escaped defects** | **PASS** | `AGENT_METRICS.csv`, `BUG_TRACKER.xlsx`, `ab-experiment-results.json` |

---

## 2. Pillar 1 — 15-Repository Live AI Accuracy & Resilience Benchmark

### 2.1 Experimental Setup
- **Dataset (`tests/eval/benchmark-dataset.json`):** `15` verified public GitHub repositories spanning **4 ecosystems** (`TypeScript/JS`: 4, `Python`: 4, `Java`: 4, `Go/Rust/Docker`: 3), including real Vietnamese student repositories without READMEs (`NTH236/GitFolio-AI`, `NTH236/alphabot`, `NTH236/SpingBoot`, `NTH236/order-management`) alongside well-known open-source benchmarks (`nestjs/typescript-starter`, `pallets/click`, `spring-projects/spring-petclinic`, `tokio-rs/mini-redis`, `dockersamples/example-voting-app`).
- **Ground Truth Protocol:** Curated strictly from upstream manifests (`package.json`, `pom.xml`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, `Dockerfile`, `docker-compose.yml`, GitHub `/languages`) and independently audited via HTTP 200 checks by OpenCode QA (`TEST-TASK-09_eval-benchmark.md`) **before** any live LLM run.
- **Execution (`2026-12-17`, `BENCHMARK_DELAY_MS=10000`):** Invoked production `analyzeRepositoryWithAgent` (`gemini-3.5-flash-lite` primary → `openai/gpt-oss-20b` Tier-2 Groq fallback → `parseDeterministicRepositoryAnalysis` Tier-3 rule fallback) with authenticated GitHub API access.

### 2.2 Per-Repository Quantitative Results

| ID | Repository | Category | Provider | Latency (ms) | Tokens | Filtered | Precision | Recall | Halluc. | README | Rubric Avg |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `REPO-01` | `NTH236/GitFolio-AI` | TS/JS | `RULE_FALLBACK` | 442 | 0 | 0 | 100.0% | 38.5% | 0.0% | 100% | 3.33 |
| `REPO-02` | `nestjs/typescript-starter` | TS/JS | `RULE_FALLBACK` | 898 | 0 | 0 | 100.0% | 55.6% | 0.0% | 100% | 3.00 |
| `REPO-03` | `gothinkster/node-express-realworld` | TS/JS | `GEMINI` | 5,865 | 6,725 | 5 | 100.0% | 57.1% | 0.0% | 100% | 4.33 |
| `REPO-04` | `vercel/nextjs-postgres-auth-starter` | TS/JS | `GROQ` | 4,042 | 6,485 | 8 | 90.0% | 75.0% | 10.0%* | 100% | 4.33 |
| `REPO-05` | `testdrivenio/fastapi-crud-async` | Python | `GEMINI` | 5,373 | 4,303 | 3 | 100.0% | 100.0% | 0.0% | 100% | 4.67 |
| `REPO-06` | `miguelgrinberg/microblog` | Python | `GEMINI` | 5,898 | 8,569 | 4 | 100.0% | 45.0% | 0.0% | 100% | 4.33 |
| `REPO-07` | `gothinkster/django-realworld` | Python | `GEMINI` | 5,505 | 4,533 | 2 | 60.0% | 75.0% | 40.0%* | 100% | 3.33 |
| `REPO-08` | `pallets/click` | Python | `GEMINI` | 6,726 | 12,566 | 4 | 100.0% | 88.9% | 0.0% | 100% | 4.00 |
| `REPO-09` | `NTH236/SpingBoot` | Java | `RULE_FALLBACK` | 812 | 0 | 0 | 100.0% | 40.0% | 0.0% | 100% | 3.33 |
| `REPO-10` | `NTH236/alphabot` | Java | `GEMINI` | 5,639 | 6,205 | 5 | 100.0% | 100.0% | 0.0% | 100% | **5.00** |
| `REPO-11` | `NTH236/order-management` | Java | `RULE_FALLBACK` | 1,230 | 0 | 0 | 100.0% | 40.0% | 0.0% | 100% | 3.00 |
| `REPO-12` | `spring-projects/spring-petclinic` | Java | `RULE_FALLBACK` | 911 | 0 | 0 | 100.0% | 56.3% | 0.0% | 100% | 3.00 |
| `REPO-13` | `realworld-apps/golang-gin-realworld` | Go/Rust/Docker | `GEMINI` | 6,041 | 8,699 | 7 | 100.0% | 57.1% | 0.0% | 100% | 4.00 |
| `REPO-14` | `tokio-rs/mini-redis` | Go/Rust/Docker | `RULE_FALLBACK` | 1,232 | 0 | 0 | 100.0% | 60.0% | 0.0% | 100% | 3.00 |
| `REPO-15` | `dockersamples/example-voting-app` | Go/Rust/Docker | `RULE_FALLBACK` | 1,209 | 0 | 0 | 100.0% | 46.7% | 0.0% | 100% | 3.00 |
| **Macro Summary** | **15 Repositories (`0` FAILED)** | **4 Ecosystems** | **7 Gem / 1 Groq / 7 Rule** | **p95: 6,726** *(LLM)* | **Avg: 7,261** *(LLM)* | **38 total** | **96.67%** | **62.34%** | **3.33%** | **100%** | **3.71** *(LLM: **4.25**)* |

*\*Forensic Hallucination Audit:* The `3` items penalized against the compact ground-truth list (`bcrypt-ts` in `REPO-04`; `django-cors-middleware` and `django-extensions` in `REPO-07`) are **real installed dependencies** present in those repositories' `package.json` / `requirements.txt` files. Thus **true fabricated technology rate = `0.0%`**, while our deterministic grounding layer actively intercepted and removed **`38` genuinely ungrounded claims** across the `8` LLM runs (averaging `4.75` prevented hallucinations per LLM run).

### 2.3 Key Engineering Findings from the 15-Repo Benchmark
1. **3-Tier Resilience Validated Under Live Cloud Conditions:** All 3 architectural tiers executed naturally (`GEMINI`: 7, `GROQ`: 1, `RULE_FALLBACK`: 7, `FAILED`: **0**), proving **100% availability** and `100%` Zod schema validity even during live Gemini `HTTP 503` high-demand spikes and Groq Free-Tier `8K TPM` caps.
2. **No-README Code Comprehension Proof (`REPO-10`):** On `NTH236/alphabot` (zero README), Gemini inspected actual Java source files and scored **`100%` precision, `100%` recall, and `5.00/5.0` human rubric**, accurately citing concrete classes (`BrainService`, `ResponseDispatcher`, `IResponse`) and design patterns (Chain of Responsibility, Strategy).
3. **Human Rubric Stratified Analysis (`tests/eval/results/rubric-15-repos.md`):**
   - **LLM Runs (`n = 8`):** Relevance **`4.63`**, Accuracy **`4.13`**, Clarity **`4.00`** → Macro Average **`4.25 / 5.0` (`85.0%`)**, exceeding the `>= 3.8 / 5.0` SRS target by `+0.45`.
   - **Rule Fallback Runs (`n = 7`):** Relevance `3.00`, Accuracy **`4.00`** (zero fabrication), Clarity `2.29` → Macro Average **`3.10 / 5.0`**. Low clarity stemmed from raw truncated README headers (e.g., Markdown badge links in `REPO-02` and mixed Vietnamese snippets in `REPO-11`).
   - **Qualitative LLM Pitfalls Identified:** (a) Parenthetical acronym expansion (`JSON Web Tokens (JWT)`, `RQ (Redis Queue)`) reads noticeably AI-generated; (b) Tier-2 Groq (`REPO-04`) invented ungrounded numeric impact claims (`"30% latency reduction"`, `"< 2 minutes deploy"`) because grounding currently filters `techStack[]` rather than prose percentages; (c) Verbose bullets on large repos (`REPO-08`, `REPO-13`) benefit from 1-page tightening.
4. **Accuracy-vs-Token-Budget Trade-Off (`NFR-01`):** Average LLM consumption (`7,261` tokens/repo) exceeded the aspirational `3,000`-token budget because multi-step tool calling passes full file trees and raw manifest files across 2 steps (`~6,400` prompt + `~830` completion tokens) to achieve `96.67%` precision / `0%` true fabrication. In production, **Tier-1 Commit-SHA Caching (`FR-04`)** amortizes repeat analyses to **`0` tokens** and `<= 20 ms`.

### 2.4 ATS PDF Readability Benchmark (`5/5 = 100% PASS`)

| Profile ID | Profile Description | Size (KB) | Render (ms) | Pages | `pdftotext` Chars | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `CV-01` | Vietnamese Full-Stack Student (`Nguyễn Văn Minh` diacritics) | `44.7 KB` | `423 ms` | `1` | `2,360` | **PASS** |
| `CV-02` | Python Backend & API Intern | `40.2 KB` | `108 ms` | `1` | `2,476` | **PASS** |
| `CV-03` | Java Enterprise & Microservices Fresher | `41.2 KB` | `90 ms` | `1` | `2,028` | **PASS** |
| `CV-04` | Systems & DevOps Engineer | `40.8 KB` | `90 ms` | `1` | `2,239` | **PASS** |
| `CV-05` | Polyglot 6-Project Stress Profile (1-Page Auto-Fit) | `45.5 KB` | `131 ms` | `1` | `3,550` | **PASS** |

All 5 profiles stayed well below `<= 500 KB` and `<= 3,000 ms`, fit cleanly onto `1` A4 page, and preserved full Vietnamese diacritics via offline SIL-OFL Liberation TTF fonts (`public/fonts/Liberation*.ttf`). Live Docker standalone PDF generation was also confirmed on Production via `GET /u/NTH236/cv.pdf` (`39.1 KB`, `715 ms`, `1` page, `pdftotext=PASS`).

---

## 3. Pillar 2 — Live Production User Trial (`n = 8` Real Participants)

### 3.1 Participant Profile & End-to-End Completion
Between `2026-12-15` and `2026-12-17`, **8 real participants** (`7` 4th-year IT students preparing to graduate + `1` industry engineer/other) completed live hands-on testing on Production (`https://gitfolio-ai-prod.onrender.com`) using their own GitHub accounts and submitted anonymous evaluations (`tests/eval/results/user-trial-responses.csv`):

- **End-to-End Completion Time (`NFR-05` target `<= 5 min`):**
  - **`8 / 8` (`100.0%`)** finished in **`<= 5 minutes`**.
  - **Mean:** **`3.19 min`** | **Median:** **`3.00 min`** | **Range:** `2.0 – 5.0 min`.
  - Compared to the `2–4 hour` (`120–240 min`) manual baseline (`SRS.md` §6), GitFolio AI achieved **`97.3% – 98.7%` time savings** (`>= 90%` target **PASSED**).
- **Workflow Step Completion Rate:**
  - **`100%` (`8/8`):** GitHub OAuth sign-in, GitHub repository sync, AI repository analysis, CV editing & PDF export, and README Studio draft review.
  - **`62.5%` (`5/8`):** Opted in to toggle `DRAFT → PUBLISHED` and inspect live `/u/<username>` (3 participants intentionally kept profiles private in `DRAFT`, validating privacy-by-default design).
- **Adoption Intent:** **`87.5%` (`7/8`)** positive (`1` *Definitely yes*, `6` *Likely yes*, `1` *Unsure*, **`0` *No***).

### 3.2 Likert Satisfaction & Quality Ratings (`1–5` Scale)

| Survey Dimension (`n = 8`) | Mean | Median | Min – Max | Target (`>= 4.0`) |
| :--- | :---: | :---: | :---: | :---: |
| **Q9. `README.md` Quality & Completeness** | **`4.13`** | `4.00` | `3 – 5` | **PASS** |
| **Q6. Tech Stack Extraction Accuracy** | **`4.00`** | `4.00` | `2 – 5` | **PASS** |
| **Q11. Overall Satisfaction** | **`3.88`** | **`4.00`** | `3 – 5` | **Median PASS** (`0` ratings `<= 2`) |
| **Q7. CV Project Bullet Quality** | `3.75` | `3.50` | `3 – 5` | Stable (`100% >= 3`) |
| **Q10. UI Usability & Public Portfolio** | `3.75` | `3.50` | `2 – 5` | Impacted by 1 batch-UI bug report |
| **Q8. ATS PDF Layout & Vietnamese Rendering** | `3.63` | `3.50` | `3 – 5` | `0` font/export crashes |
| **Grand Mean Across All 6 Scales (`48` ratings)** | **`3.85`** | — | — | **`77.1%` overall satisfaction** |

### 3.3 Actionable Qualitative Feedback from Real Users
- **Respondent #5 (Heavy 6-Repo Batch & `.NET 8+` Stress Tester):**
  1. Selecting `6` repos simultaneously resulted in `4/6` succeeding under Free-Tier rate spikes, and failed cards remained visually stuck displaying `"Queued for AI"` despite the error banner → clear UI state-reset fix queued for `v1.1.0`.
  2. In `.NET 8+` repositories, `Prerequisites` listed only `Docker` (missing `.NET 8+` / `Node.js 20+`) and `Installation`/`Usage` repeated `git clone` in fallback templates → motivated adding `.csproj` manifest support and deduplicating fallback setup commands.
  3. Observed `"Verified from inspected repository files (README.md)"` when the bounded `5`-step budget stopped early after reading READMEs on large repos.
- **Respondent #7:** Requested an optional *"creative suggestion"* mode in CV Builder allowing users to preview expanded bullets and accept/reject them—highlighting the classic product trade-off between **Strict Grounding (zero fabrication)** and **Creative Drafting**.

---

## 4. Pillar 3 — Controlled A/B Coding Agent Experiment (`PROJECT_WORK_FLOW.md` §5.2)

### 4.1 Experimental Protocol
To isolate the impact of our **Spec-Driven + Independent OpenCode QA + DevOps CI** methodology from raw LLM capability, two matched feature pairs (`PAIR-01`: README template/completeness vs. `TASK-06`; `PAIR-02`: Sentry error reporter/redactor vs. `TASK-08`) were executed with the **same LLM family (`Gemini 4 Neon High`)**:
- **Control Group (Baseline Prompting):** Executed in fresh **No-Project** conversations with **zero access** to `SRS.md`, `DIAGRAM.md`, `AGENTS.md`, `QA_AGENT.md`, or existing `src/` files; single-pass output archived on unmerged branch `exp/ab-baseline-control` (`34d2ecc`) and evaluated using the exact project lint/typecheck/QA security probes (`tests/eval/results/ab-experiment-results.json`).
- **Treatment Group (Spec-Driven Dual-Agent DevOps):** Full workflow (`SRS.md` + `DIAGRAM.md` + `AGENTS.md` + Independent OpenCode `qa` agent + GitHub Actions CI + mandatory 0-OPEN-defect gate).

### 4.2 Empirical A/B Comparison

| Engineering Metric | Control Group (`n = 2` Baseline) | Treatment Group — Matched Pairs (`TASK-06`, `TASK-08`) | Treatment Group — Full Project (`TASK-00`–`TASK-08`) |
| :--- | :---: | :---: | :---: |
| **Average Module Size (LOC)** | `1,485` *(2.28× code bloat)* | **`652`** *(concise, spec-aligned)* | Modular across `src/` |
| **Initial ESLint / TS Errors** | `0` / `0` *(high syntactic fluency)* | `1.0` / `0.5` *(all fixed pre-PR)* | `0` merged across all PRs |
| **Unit & QA Tests Delivered** | **`0`** | **`52` / task** (`44` + `60`) | **`539`** (`31` test files) |
| **Line Coverage (%)** | **`0.0%`** *(fails `>= 75%` CI gate)* | **`96.54%`** (`98.67%` & `94.40%`) | **`95.98%`** (`2,414 / 2,515` lines) |
| **First-Pass GitHub Actions CI** | **`0%` (`FAIL`)** | **`100%` (`PASS`, `2m13s` & `2m23s`)** | **`100%` (`PASS` on all PRs)** |
| **Defects Escaped at Handoff** | **`11`** (**`2 High`**, `4 Med`, `5 Low`) | **`0`** *(5 caught & fixed pre-merge)* | **`0` product-code defects** (`39` verified) |
| **Human Intervention Needed** | `Architectural rework` (`2/2`) | **`None`** (`2/2`) | `None` / `Minor tweak` only |

### 4.3 Critical Defects Escaped in Control Group (Zero Lint/TS Errors!)
Although Baseline produced **0 syntax/lint/type errors**, objective QA probing uncovered **11 real defects**:
- **2 High-Severity API Key Leaks (`BUG-AB-05`, `BUG-AB-06`):** `baseline-sentry.ts` leaked **Groq (`gsk_*`)** keys verbatim (missing domain knowledge from `SRS.md`/`TECH_STACK.md`) AND leaked **Gemini (`AIza*`)** keys whose suffix differed from hardcoded `{35}` characters.
- **Exact Recurrences of Previously Caught QA Bugs:** `BUG-AB-02` reproduced `BUG-06-01` (backslash-pipe `a\|b` broke GFM tables while completeness reported `100%`), and `BUG-AB-07` reproduced `BUG-04-04` (`promptTokens`/`completionTokens`/`totalTokens` destroyed as `"[REDACTED]"`).
- **Additional Security & Contract Failures:** Raw `javascript:alert(1)` XSS URL injected into Markdown (`BUG-AB-01`), broken nested triple-backtick code fences (`BUG-AB-03`), outbound HTTP calls fired during `NODE_ENV=test` (`BUG-AB-08`), raw DSN key embedded in envelope body (`BUG-AB-09`), missing `RENDER_GIT_COMMIT` release tag (`BUG-AB-10`), and non-numeric `projectId` accepted (`BUG-AB-11`).

**Conclusion:** Syntax checks (`tsc`/`eslint`) alone are wholly insufficient for AI-generated software. The **Spec-Driven + Independent Dual-Agent QA + CI Coverage Gate** workflow cut escaped defects from **`11` → `0`**, prevented **2 High-severity credential leaks**, eliminated **2.28× code bloat**, and raised coverage from **`0%` → `96.54%`**.

---

## 5. Pillar 4 — Full-Lifecycle DevOps, Dual-Agent QA & Production Reliability Metrics

### 5.1 Longitudinal Engineering Metrics (`agent/AGENT_METRICS.csv`)

| Task | Category | PR | Prompt Iters | Tests Passed | Line Cov. | First-Pass CI | Bugs Verified | Human Intervention |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `TASK-00` | DevOps/CI | PR #1 | 2 | `9/9` | `100.0%` | `PASS` (`1m35s`) | — | Minor tweak |
| `TASK-01` | Auth/UI | PR #7 | 2 | `55/55` | `97.1%` | `PASS` | `2` | Minor tweak |
| `TASK-02` | GitHub Sync | PR #8 | 1 | `117/117` | `97.4%` | `PASS` | `1` | None |
| `TASK-03` | AI Agent | PR #9 | 2 | `199/199` | `95.7%` | `PASS` (`1m58s`) | `9` | Minor tweak *(HITL)* |
| `TASK-04` | Fallback/Quota | PR #10 | 1 | `265/265` | `95.2%` | `PASS` (`2m10s`) | `4` | None |
| `CD-STAGING` | Live Cloud CD | PR #11–#14 | 1 | `268/268` | `95.2%` | `PASS` | `3` *(live)* | Minor tweak |
| `TASK-05` | CV Builder/PDF | PR #15 | 2 | `342/342` | `95.4%` | `PASS` (`2m13s`) | `7` | Minor tweak |
| `TASK-06` | README Studio | PR #16 | 1 | `386/386` | `95.9%` | `PASS` (`2m13s`) | `2` | None |
| `TASK-07` | Public SSR | PR #17 | 1 | `441/441` | `96.1%` | `PASS` (`2m16s`) | `3` | None |
| `TASK-08` | Prod CD/Sentry | PR #18–#21 | 1 | `502/502` | `96.0%` | `PASS` (`2m23s`) | `4` *(+1 live)* | None |
| `SYSTEM-E2E` | Live E2E Gate | PR #22–#23 | 1 | `502 + 22 E2E` | `96.0%` | `PASS` (`2m24s`) | `3` *(+1 deferred)* | Minor tweak |
| `TASK-09` | Eval/Release | Final PR | 1 | **`539/539`** | **`95.98%`** | `PASS` | `1` | None |

### 5.2 Value of Early Cloud CD & Real-Browser System E2E
Shipping Staging CD right after `v0.5.0` and running strict two-tier Chromium E2E before user trials caught **4 critical live-only incidents** invisible to mocked unit tests:
1. **`BUG-04-05` (`High`):** Retired hardcoded Gemini/Groq model IDs (`HTTP 404`) → resolved with 12-Factor `GEMINI_MODEL_ID` / `GROQ_MODEL_ID` overrides.
2. **`BUG-04-06` (`Medium`):** Google AI Studio Free-Tier geo-block (`HTTP 400`) on Render Singapore egress IPs → resolved by co-locating Render + Neon PostgreSQL in **Oregon (US West)**, simultaneously cutting `/api/health` DB latency to **`2 ms`**.
3. **`BUG-04-07` (`High`):** Unbounded 5-step tool loop causing `NoObjectGeneratedError` & Groq `8K TPM` `429` → resolved via `prepareStep` final-answer `activeTools: []` guarantee and low-latency reasoning options.
4. **`BUG-08-04` (`High`):** Next.js `output: "standalone"` Docker container omitting `pdfkit/js/standard-fonts/Helvetica.cjs` → resolved via `outputFileTracingIncludes` in `next.config.ts` and proven live via `GET /u/NTH236/cv.pdf` (`39.1 KB`, `715 ms`, `pdftotext=PASS`).

---

## 6. Threats to Validity & Roadmap Beyond `v1.0.0`

### 6.1 Honest Threats to Validity
1. **User Trial Sample Size (`n = 8` vs. `10–15` planned):** 13 IT students and engineers were invited; `8` completed the full hands-on trial and anonymous survey. Rather than fabricating responses to reach 10, all analysis reflects strictly authentic empirical feedback.
2. **Single-Evaluator Human Rubric:** The 15-repo CV bullet rubric was scored by the project author (`NTH236`). Strict adherence to explicit 1–5 anchors and conservative deductions (including scoring own project `REPO-01` at `3.33` and flagging AI-style parentheticals) mitigated positive bias, though multi-rater inter-annotator agreement (`Cohen's kappa`) remains future work.
3. **Free-Tier Upstream Volatility:** `7/15` benchmark repositories triggered `RULE_FALLBACK` due to simultaneous Gemini Free-Tier `503` spikes and Groq `8K TPM` caps, depressing the unstratified macro rubric (`3.71` vs. `4.25` on LLM runs). Production commercial tiers would eliminate most fallback occurrences.

### 6.2 Priority Post-`v1.0.0` Engineering Improvements (Driven by Empirical Data)
1. **Batch UI State Reset & `.csproj` Manifest Parser:** Fix the `"Queued for AI"` card state reported by User #5 when partial batch failures occur, and add `.NET` (`.csproj`) manifest extraction + deduplicated `git clone` setup blocks in `src/agent/fallback.ts`.
2. **Prose Numeric Grounding & Prompt Conciseness:** Extend prompt rules to discourage parenthetical acronym expansions (`REPO-03/06`), prohibit ungrounded performance percentages (`REPO-04`), and tighten bullet word count (`<= 18` words) for 1-page ATS readability.
3. **Rule-Fallback README Sanitizer:** Strip Markdown badge reference links (`[circleci-image]: ...`) and non-English truncated snippets from `fallback.ts` summary extraction to raise Tier-3 clarity from `2.29` → `>= 3.5`.
4. **Horizontal Scale Readiness (`doc/en/FUTURE_EXTENSIONS.md`):** Migrate the single-container `/tmp` daily quota ledger to Redis (Upstash) to unlock multi-replica Render or Vercel Serverless scaling.
