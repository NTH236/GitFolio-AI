# End-to-End DevOps & Coding Agent Project Workflow (SOP)
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `PROC-GITFOLIO-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Sprint Window** | `2026-12-05` to `2026-12-19` (15 Days) |
| **Language** | English (`en`) |
| **Related Documents** | [SRS.md](./SRS.md), [TECH_STACK.md](./TECH_STACK.md), [GIT_WORK_FLOW.md](./GIT_WORK_FLOW.md), [DIAGRAM.md](./DIAGRAM.md) |

---

## 1. Purpose
This Standard Operating Procedure (SOP) defines the **end-to-end engineering workflow** combining **Spec-Driven Development**, **Coding Agents**, and **DevOps CI/CD** across the 15-day lifecycle of **GitFolio AI**. It ensures every Coding Agent operates strictly within documented boundaries and generates measurable engineering data for capstone evaluation.

---

## 2. Single Source of Truth Hierarchy (Anti-Hallucination Guardrails)
Before writing any code, a Coding Agent MUST consult project documents in this strict precedence order:
1. **`doc/en/SRS.md`**: Authoritative functional (`FR-01`–`FR-08`) and non-functional (`NFR-01`–`NFR-07`) requirements.
2. **`doc/en/DIAGRAM.md`**: Authoritative Component boundaries, Class/Prisma schemas, Sequence interactions, State transitions, and Deployment topology.
3. **`doc/en/TECH_STACK.md`**: Authoritative approved libraries. Agents **MUST NOT** install unapproved frameworks or dependencies without human approval.
4. **`doc/en/GIT_WORK_FLOW.md`**: Authoritative Git branching, English Conventional Commits, and PR gates.
5. **`doc/en/FUTURE_EXTENSIONS.md`**: Explicit **DO NOT IMPLEMENT** list for `v1.0.0`.

---

## 3. Mandatory 7-Step Dual-Agent Execution Loop (Per Task)

Every feature or bug fix follows the exact loop below:

```text
[Step 1: Read Spec, Diagrams & UI References]
        │
        ▼
[Step 2: Create Branch & Short Plan] ──► Wait for Human confirmation on non-trivial architecture changes
        │
        ▼
[Step 3: Scoped Implementation] ──► Strict TypeScript + Zod + Approved Tech Stack only
        │
        ▼
[Step 4: Automated Local Verification] ──► pnpm lint && pnpm typecheck && pnpm test:coverage (Exit 0 required)
        │
        ▼
[Step 5: Task Report & Verbatim Prompt Log] ──► agent/task_reports/TASK-XX.md + agent/AGENT_METRICS.csv
        │
        ▼
[Step 6: Automated Independent QA Gate (OpenCode CLI)]
        │  Coding Agent triggers: `opencode run --agent qa --auto "Run Independent QA for TASK-XX on current branch."`
        │  OpenCode (`qa` agent, DeepSeek) independently writes `tests/qa/taskXX.qa.test.ts`, runs checks,
        │  and writes `agent/test_reports/TEST-TASK-XX_<slug>.md`.
        │  (If FAIL & loops <= 2: Coding Agent fixes + appends Update #N → QA retests + appends Retest Update #N)
        │  (If FAIL > 2 loops: STOP & escalate to Human Maintainer)
        ▼
[Step 7: Push PR → CI Gate → Human Review → Merge & Deploy]
        GitHub Actions runs ALL tests (including `tests/qa/`) → Human Reviews → Squash-Merge to develop
```

### Detailed Step Rules
* **Step 1 — Context Grounding:** Read `agent/AGENTS.md` first, then identify the exact `FR-XX`, affected UML diagrams, UI mockups in `agent/ui_references/`, and target files. Do not guess database column names or API contracts; verify them against `DIAGRAM.md` and `prisma/schema.prisma`. Never read `.env`.
* **Step 2 — Branching & Planning:** Checkout a clean branch from `origin/develop` per `GIT_WORK_FLOW.md`. Outline exact files to create/edit and test cases to add.
* **Step 3 — Scoped Implementation:** Keep business logic decoupled inside `src/services/` and `src/agent/` (never embed raw LLM prompts or SQL logic inside React components or thin API route handlers).
* **Step 4 — Local Self-Verification:** Run `pnpm lint`, `pnpm typecheck`, and `pnpm test:coverage`. If any check fails, fix and re-run before committing.
* **Step 5 — Task Report & Verbatim Prompt Log:**
  1. Generate `agent/task_reports/TASK-XX_<short-slug>.md` using `agent/TASK_REPORT_TEMPLATE.md`.
  2. Copy **all user prompts verbatim** (initial standardized prompt + every follow-up fix prompt) into the `Prompt Log` section without rewriting or fabricating them.
  3. Append 1 summary row to `agent/AGENT_METRICS.csv`.
  4. **Living Update Rule:** If post-review defects, Independent QA bugs, CI failures, or follow-up fixes occur for an existing `TASK-XX`, NEVER create a duplicate report file—append a dated `### Update #N` entry inside Section 6 of the same `agent/task_reports/TASK-XX_<short-slug>.md` file and update its `agent/AGENT_METRICS.csv` row.
* **Step 6 — Automated Independent QA Gate (`OpenCode CLI` — Multi-Agent Separation of Concerns):**
  1. Coding Agent triggers `opencode run --agent qa --auto "Run Independent QA for TASK-XX on current branch."` using **zero hints** (must never feed a test plan).
  2. The `qa` agent (configured in `opencode.json` + `.opencode/agents/qa.md` + `agent/QA_AGENT.md`, hard-denied from `.env*`, `src/`, `prisma/`, and `git push`) independently writes executable tests in `tests/qa/taskXX.qa.test.ts`, runs Vitest/lint/typecheck/gitleaks, and logs results in `agent/test_reports/TEST-TASK-XX_<short-slug>.md`.
  3. If defects (`BUG-XX-01`, …) are found, the Coding Agent fixes them on the same branch, appends `### Update #N` to `TASK-XX_<short-slug>.md`, and re-triggers OpenCode QA (`Retest Update #N` inside Section 4 of the **same** `TEST-TASK-XX_<short-slug>.md`). Maximum **2 automated fix loops** before escalating to the human maintainer.
  4. Once QA verdict is `PASS`, commit `tests/qa/` and `agent/test_reports/TEST-TASK-XX_<short-slug>.md`, push the branch, and open a PR into `develop`.
* **Step 7 — CI Gate, Human Review & Promotion:** GitHub Actions runs the full quality gate (including OpenCode's `tests/qa/` suite); human reviewer inspects the PR and both reports, confirms CI is green and QA verdict is `PASS`, merges to `develop` (auto-deploys Staging), and promotes `develop` → `main` at milestone boundaries.

---

## 4. 15-Day DevOps Sprint Execution Plan (`2026-12-05` – `2026-12-19`)

| Sprint Stage | Dates | Scope & Deliverables | Target Milestone |
| :--- | :--- | :--- | :---: |
| **Stage 0: Foundation & DevOps** | Dec 5 – Dec 6 (2 days) | Init Next.js + TS + Tailwind + shadcn/ui; `Dockerfile` + `docker-compose.yml` (PostgreSQL 16); Prisma schema (5 tables); Auth.js GitHub OAuth (`FR-01`); GitHub Actions CI + `/api/health` (`FR-08`). | `v0.1.0` |
| **Stage 1: GitHub Sync & AI Agent** | Dec 7 – Dec 10 (4 days) | Octokit repo discovery, filtering & relevance ranking (`FR-02`); 4-tool Repo Analyzer Agent + Zod schema (`FR-03`); 3-tier Resilience (SHA Cache → Groq → Rule-based Fallback) + Rate Limiting (`FR-04`); Core Vitest unit/integration tests. | `v0.5.0` |
| **Stage 2: CV, README & Portfolio UI** | Dec 11 – Dec 14 (4 days) | Split-pane CV Editor + ATS PDF export via `@react-pdf/renderer` (`FR-05`); `README.md` Generator with GFM live preview, copy & download (`FR-06`); Public SSR Portfolio `/u/[username]` with 2 themes (`FR-07`). | `v0.9.0` |
| **Stage 3: Production Deploy & Evaluation** | Dec 15 – Dec 17 (3 days) | Deploy Staging → Production (Vercel/Render + Neon); configure Sentry & UptimeRobot; execute 15-repo AI accuracy benchmark (`NFR-02`) and A/B Coding Agent evaluation experiment. | `v1.0.0-rc1` |
| **Stage 4: User Trial & Defense Prep** | Dec 18 – Dec 19 (2 days) | Run live trial with 10–15 IT students (`NFR-05`); compile quantitative DevOps & Coding Agent report tables; tag `v1.0.0`; rehearse live defense demo. | **`v1.0.0`** |

---

## 5. Quantitative Coding Agent Evaluation Protocol (Capstone Requirement)

To objectively satisfy the advisor's **"build and evaluate using Coding Agents"** requirement, every PR and milestone tracks the following dataset in `agent/AGENT_METRICS.csv` and detailed per-task logs in `agent/task_reports/`:

### 5.1 Per-PR Metrics Tracked
1. **Task Category:** `UI` | `CRUD/DB` | `GitHub API` | `AI Agent` | `Fallback/Logic` | `DevOps/CI`.
2. **First-Pass CI Rate (%):** Did the Coding Agent's initial PR pass Lint + Typecheck + Tests on first push?
3. **Prompt / Rework Iterations:** Number of correction rounds required before human approval.
4. **Static Quality:** ESLint warnings/errors + TypeScript errors caught before merge.
5. **Test Coverage (%):** Vitest v8 line/branch coverage on added modules (target ≥ 75%).
6. **Human Intervention Severity:** `None` | `Minor tweak` | `Logic bug fix` | `Architectural rework`.

### 5.2 Controlled A/B Experiment (2–3 Comparable Tasks)
* **Control Group (Baseline Prompting):** Assign 2 small isolated tasks using brief natural-language prompts without referencing `SRS.md`, `DIAGRAM.md`, or strict rules.
* **Treatment Group (Spec-Driven DevOps Workflow):** Assign equivalent tasks using full `SRS.md` + `DIAGRAM.md` + `GIT_WORK_FLOW.md` + automated CI loops.
* **Comparison Output:** Compare defect count, prompt iterations, CI first-pass rate, and time-to-merge in the final evaluation report.
