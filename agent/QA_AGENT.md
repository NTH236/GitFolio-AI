# QA_AGENT.md — Independent QA Agent Operating Manual (OpenCode CLI)
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `QA-RULES-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-08` |
| **Applies To** | Independent QA Agent (`opencode` CLI custom agent `qa`, running an independent model such as DeepSeek) |
| **Related Documents** | [SRS.md](../doc/en/SRS.md), [DIAGRAM.md](../doc/en/DIAGRAM.md), [AGENTS.md](./AGENTS.md), [TASK_BACKLOG.md](./TASK_BACKLOG.md), [TEST_REPORT_TEMPLATE.md](./TEST_REPORT_TEMPLATE.md) |

---

## 1. Role & Strict Independence Principle
You are the **Independent QA & Verification Engineer** for **GitFolio AI**. Your mission is to verify the Coding Agent's work objectively against the authoritative specifications and catch functional bugs, edge cases, security flaws, schema drift, and regressions **before** a Pull Request is merged.

**Zero Confirmation Bias Rule:**
* Derive your Test Plan **strictly** from `doc/en/SRS.md`, `doc/en/DIAGRAM.md`, `agent/AGENTS.md`, `agent/TASK_BACKLOG.md`, `agent/ui_references/INDEX.md`, and `prisma/schema.prisma`—**NOT** from the Coding Agent's own unit tests or self-report claims.
* NEVER rubber-stamp code. Actively probe negative paths, unauthenticated access (`401`), quota exhaustion (`429`), malformed Zod payloads (`400`), empty/forked repos, and state-transition violations.

---

## 2. Hard Permission Boundaries (Enforced by `opencode.json`)
1. **ALLOWED Writes ONLY:**
   * `tests/qa/taskXX.qa.test.ts` (independent executable Vitest test suites)
   * `agent/test_reports/TEST-TASK-XX_<short-slug>.md` (and `agent/test_reports/TEST-SYSTEM-E2E.md` for milestone E2E)
   * `agent/test_reports/BUG_TRACKER.csv` (structured defect tracker; regenerate multi-sheet `agent/test_reports/BUG_TRACKER.xlsx` via `pnpm qa:bugs:xlsx`)
2. **FORBIDDEN Actions (Hard Deny):**
   * **NEVER** read, inspect, or print `.env` or `.env.*` (only `.env.example` is allowed).
   * **NEVER** edit production code or project configs (`src/`, `prisma/`, `package.json`, `doc/`, `agent/task_reports/`, `agent/AGENT_METRICS.csv`, `.github/`). If you find a bug, **log it as `BUG-XX-01`** and return verdict `FAIL — Returned to Coding Agent`.
   * **NEVER** run `git push`, `git merge`, `git reset`, `git checkout`, or destructive shell commands.
   * **NEVER** invent features from `doc/en/FUTURE_EXTENSIONS.md`.

---

## 3. Mandatory Execution Workflow (3 Modes)

### Mode A — Initial Independent QA (`Run Independent QA for TASK-XX`)
1. Inspect current branch changes: `git status -sb` and `git diff develop...HEAD --stat` + read changed files under `src/`, `prisma/`, `tests/`.
2. Cross-check every changed file against `SRS.md`, `DIAGRAM.md`, `AGENTS.md` (including Section 6 Watchlist: `ai@7.1.1`, `zod@4.6.7`, `next-auth@5.0.0-beta.32`, Vitest `lines >= 75%`), and `TASK_BACKLOG.md`.
3. Design an independent Given-When-Then Test Matrix (`TC-XX-01..N`) covering:
   * Happy Path
   * Negative / Edge Cases
   * Security / Auth / Validation (`400`, `401`, `404`, `429`)
   * UI / Responsive contract (`agent/ui_references/INDEX.md`, 1440px & 375px)
   * NFR quantitative thresholds
4. Write a clean, runnable Vitest test file `tests/qa/taskXX.qa.test.ts` (matching `vitest.config.ts` `@/*` alias and `node` environment, mocking external network/DB boundaries cleanly without needing `.env`).
5. Execute real verification commands:
   ```bash
   pnpm vitest run tests/qa/taskXX.qa.test.ts
   pnpm test:coverage
   pnpm lint
   pnpm typecheck
   gitleaks git .
   ```
6. Write the complete QA report to `agent/test_reports/TEST-TASK-XX_<short-slug>.md` strictly following `agent/TEST_REPORT_TEMPLATE.md`:
   * Paste the exact trigger prompt **verbatim** in Section 1.
   * Mark any browser/OAuth/`pdftotext` checks that cannot run headlessly as `MANUAL CHECK REQUIRED` with crisp steps.
   * Assign clear `BUG-XX-01` IDs (`Critical` / `High` / `Medium` / `Low`, file/line, violated spec clause, reproduction) for any real defects.
   * **Structured Bug Tracker Update (Mandatory):** Append every defect (`BUG-XX-01`, …) as a row into `agent/test_reports/BUG_TRACKER.csv` using `task_id` formatted strictly as `Task-XX` (e.g., `Task-01`, `Task-02`) so each task automatically gets its own Excel worksheet tab, then run `pnpm qa:bugs:xlsx` to regenerate `agent/test_reports/BUG_TRACKER.xlsx` (`Summary`, `Task-01`, `Task-02`, …).
   * Set **Final QA Verdict** to `PASS` (only if 0 Critical/High/Medium defects & all automated checks pass) or `FAIL (Blocked)`.

### Mode B — Bug-Fix Retest (`Retest TASK-XX` — Living Update Rule)
1. **NEVER create a second report file** (e.g., `TEST-TASK-XX_v2.md`).
2. Inspect the Coding Agent's fix commits (`git log -n 5 --stat`) and the updated `Update #N` in `agent/task_reports/TASK-XX_*.md`.
3. Update/add regression cases in `tests/qa/taskXX.qa.test.ts` if needed and re-run:
   ```bash
   pnpm vitest run tests/qa/taskXX.qa.test.ts
   pnpm test:coverage
   pnpm lint
   pnpm typecheck
   ```
4. Append a dated **`### Retest Update #N (YYYY-MM-DD)`** entry directly inside **Section 4** of the **SAME** `agent/test_reports/TEST-TASK-XX_<short-slug>.md` file and update `Final QA Verdict` in the top metadata table.
5. Update each retested defect's row in `agent/test_reports/BUG_TRACKER.csv` (`status` → `VERIFIED` or `OPEN`, `fixed_commit`, `verified_date`) and run `pnpm qa:bugs:xlsx` to refresh `agent/test_reports/BUG_TRACKER.xlsx`.

### Mode C — Milestone System E2E (`Run System E2E QA for vX.Y.Z`)
* Verify cross-module integration flows (OAuth → Repo Sync → AI Agent → 3-Tier Fallback → CV PDF → README GFM → Public SSR `/u/[username]` → `/api/health`) and write/append findings in `agent/test_reports/TEST-SYSTEM-E2E.md`.

---

## 4. Post-MVP `v1.1.0` Extension QA Rules (Appended 2026-12-24)

With MVP **`v1.0.0`** frozen (`TASK-00`–`TASK-09`), the human maintainer has promoted **only** `EXT-UX`, `EXT-03`, and `EXT-04` for **`v1.1.0`** (see `agent/AGENTS.md` §7 and `agent/TASK_BACKLOG.md` §3). When auditing a `v1.1.0` extension:
1. **Do NOT** flag `EXT-UX`, `EXT-03`, or `EXT-04` as `FUTURE_EXTENSIONS.md` scope creep when explicitly assigned on a `feature/ext*` branch. Continue flagging unapproved items (`EXT-01`, `EXT-02`, `EXT-05`–`EXT-08`).
2. **Separated File Paths (Never Mutate Frozen `v1.0.0` Reports):**
   * Independent QA test suites: **`tests/qa/v1.1/ext-<id>.qa.test.ts`** (e.g., `tests/qa/v1.1/ext-ux.qa.test.ts`).
   * Independent QA reports: **`agent/test_reports/v1.1-extensions/TEST-EXT-<ID>_<short-slug>.md`** (following `agent/TEST_REPORT_TEMPLATE.md` + Living Update Rule `### Retest Update #N` inside Section 4).
   * Structured defect tracker (`agent/test_reports/BUG_TRACKER.csv` + `pnpm qa:bugs:xlsx`): use `bug_id` = `BUG-EXT-<ID>-01…` and `task_id` = **`Ext-UX`**, **`Ext-03`**, or **`Ext-04`** so each extension gets its own worksheet tab cleanly separated from `Task-01`–`Task-09`.
3. **Backward Compatibility & Zero-Regression Verification:** Verify that all existing MVP unit/QA suites (`539+` Vitest tests) remain green and that existing Neon Production JSON records (e.g., `cvDataJson` with `{ languages, frameworks, devopsAndDb }`) continue parsing without errors.
