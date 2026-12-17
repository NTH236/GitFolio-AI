# Controlled A/B Experiment Report — Baseline Prompting vs. Spec-Driven Dual-Agent DevOps

> **Reference:** `doc/en/PROJECT_WORK_FLOW.md` §5.2 | **Date:** `2026-12-17`
> **Control Branch (Archived, Never Merged):** `exp/ab-baseline-control` (`34d2ecc`)
> **Isolation Protocol:** Both Control (Baseline) tasks were executed in fresh **No-Project** conversations with zero access to `SRS.md`, `DIAGRAM.md`, `AGENTS.md`, `QA_AGENT.md`, or existing `src/` files, using the same LLM family (`Gemini 4 Neon High`) so the sole independent variable was the **Spec-Driven + Independent OpenCode QA + DevOps CI** workflow.

---

## 1. Side-by-Side Comparison Matrix

| Metric | Control Group — Baseline-1 (`baseline-readme.ts`) | Treatment — `TASK-06` (`readme-template.ts`) | Control Group — Baseline-2 (`baseline-sentry.ts`) | Treatment — `TASK-08` (`src/lib/sentry.ts`) |
| :--- | :---: | :---: | :---: | :---: |
| **Workflow Mode** | Unconstrained Prompt (1 pass) | Spec-Driven + Dual-Agent QA + CI | Unconstrained Prompt (1 pass) | Spec-Driven + Dual-Agent QA + CI |
| **Module Size (LOC)** | `1,226` lines *(over-engineered)* | **`780` lines** *(focused)* | `1,744` lines *(3.3× bloat)* | **`524` lines** *(concise)* |
| **ESLint / TS Strict Errors** | `0` / `0` | `0` / `1` *(fixed pre-PR)* | `0` / `0` | `2` / `0` *(fixed pre-PR)* |
| **Unit Tests Delivered** | **`0`** | **`44`** *(13 unit + 31 QA)* | **`0`** | **`60`** *(14 unit + 46 QA)* |
| **Module Line Coverage** | **`0.0%`** *(fails `≥ 75%`)* | **`98.67%`** | **`0.0%`** *(fails `≥ 75%`)* | **`94.40%`** *(100% on `instrumentation.ts`)* |
| **First-Pass CI Gate** | **`FAIL`** *(0% coverage, unintegrated)* | **`PASS`** (`2m13s`, PR #16) | **`FAIL`** *(0% coverage, High leaks)* | **`PASS`** (`2m23s`, PR #18) |
| **Defects Escaped at Handoff** | **`4`** (`2 Medium`, `2 Low`) | **`0`** *(2 caught & fixed pre-merge)* | **`7`** (`2 High`, `2 Medium`, `3 Low`) | **`0`** *(3 caught & fixed pre-merge)* |
| **Human Intervention Needed** | `Architectural rework` | **`None`** | `Architectural rework` | **`None`** |

---

## 2. Empirical Defects Caught in Control Group (Real Execution Evidence)

Even though the raw LLM produced **0 ESLint errors and 0 TypeScript errors** in both Baseline tasks, running the exact project QA probes revealed **11 concrete engineering & security defects (including 2 High severity secret leaks)**:

### Baseline-1 (`exp/baseline-readme.ts` — 4 Defects)
1. **`BUG-AB-01` (`Medium` — XSS URL Injection):** Passing `homepageUrl: "javascript:alert(1)"` wrote the raw `javascript:` URI verbatim into the generated Markdown link.
2. **`BUG-AB-02` (`Low` — Exact Recurrence of `BUG-06-01`):** `escapeMarkdownTableCell("a\\|b")` returned `"a\\\\|b"` (breaking GFM table column delimiters), while `checkReadmeCompleteness()` still falsely reported `isComplete: true, score: 100`.
3. **`BUG-AB-03` (`Medium` — Broken Nested Code Fence):** Passing triple-backtick code in `usageExample` produced unescaped nested ` ``` ` lines without upgrading to 4-backtick fences, while `checkReadmeCompleteness()` still reported `isComplete: true`.
4. **`BUG-AB-04` (`Low` — Contract & Boundary Drift):** Zero Zod validation or `100,000`-character payload cap; standalone types incompatible with `AnalysisResult` / Prisma `ReadmeDraft`.

### Baseline-2 (`exp/baseline-sentry.ts` — 7 Defects)
1. **`BUG-AB-05` (`High` — Leaks Groq API Key `gsk_*`):** Completely omitted Groq (`gsk_...`) from secret redaction patterns because the baseline prompt had no `SRS.md`/`TECH_STACK.md` domain context (`Groq failed with gsk_1234567890abcdefghijklmnop` leaked verbatim).
2. **`BUG-AB-06` (`High` — Leaks Gemini API Key `AIza*`):** Hardcoded exact `{35}` character length in `\bAIza[0-9A-Za-z_-]{35}\b`, causing Gemini-prefixed keys of other lengths (`gemini=AIzaSyA12345678901234567890123456789012345`) to leak verbatim.
3. **`BUG-AB-07` (`Medium` — Destroys FR-08 Telemetry, Exact Recurrence of `BUG-04-04`):** `scrubValue()` redacted numeric `{ promptTokens: 1200, completionTokens: 350, totalTokens: 1550 }` to `"[REDACTED]"`, breaking NFR-01 token-budget tracking.
4. **`BUG-AB-08` (`Medium` — Outbound Network Leak in Tests):** Fired real HTTP `fetch` calls to Sentry when `NODE_ENV === "test"` (no test-environment no-op guard).
5. **`BUG-AB-09` (`Low` — Raw DSN Key in Envelope Body):** Embedded raw `dsn` URL with key inside the JSON envelope header instead of authenticating solely via `X-Sentry-Auth`.
6. **`BUG-AB-10` (`Low` — Missing Render Commit Release Tag):** Read only `SENTRY_RELEASE`, ignoring Render's `RENDER_GIT_COMMIT` runtime variable.
7. **`BUG-AB-11` (`Low` — Permissive DSN Parser):** `parseDsn("https://abc@o1.ingest.sentry.io/not-a-number")` accepted non-numeric `projectId` instead of failing closed (`null`).

---

## 3. Key Research Takeaway
Modern LLMs already achieve **100% syntactic fluency** (`0` ESLint/TS errors on Baseline), proving that syntax checks alone are completely insufficient for AI-assisted software engineering. Without **Spec-Driven prompts + Independent Dual-Agent QA + Automated CI Coverage Gates**, the same LLM produced **2.28× more bloated code** (`1,485` vs. `652` avg LOC), **`0%` test coverage**, and **11 escaped defects**—including **2 High-severity provider API key leaks** (`gsk_*` and `AIza*`) and **exact recurrences of previously caught production bugs (`BUG-04-04`, `BUG-06-01`)**. Applying the Spec-Driven Dual-Agent DevOps workflow reduced escaped defects to **`0`**, raised module coverage from **`0%` → `96.54%`**, and achieved **`100%` First-Pass CI pass rate**.
