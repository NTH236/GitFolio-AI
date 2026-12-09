# Task Report: TASK-XX — <Concise Task Title>

| Metadata Field | Value |
| :--- | :--- |
| **Task ID** | `TASK-XX` |
| **Date Completed** | `YYYY-MM-DD` |
| **Related Requirements** | `FR-XX`, `NFR-XX` |
| **Task Category** | `UI` \| `CRUD/DB` \| `GitHub API` \| `AI Agent` \| `Fallback/Logic` \| `DevOps/CI` |
| **Workflow Mode** | `Spec-Driven` \| `Baseline (A/B Control)` |
| **Branch** | `feature/<fr>-<short-slug>` |
| **Pull Request** | `PR #__` (Target: `develop`) |
| **Commit SHAs** | `<short-sha>` (`<commit message>`) |

---

## 1. Prompt Log (Verbatim — Do Not Edit or Fabricate)

### Prompt #1 (Initial Standardized Prompt)
```text
<Paste exact verbatim prompt provided by the user here>
```

### Prompt #2 (Follow-up / Correction Prompt — delete if none)
```text
<Paste exact verbatim follow-up prompt here>
```

* **Total Prompt Iterations:** `<integer>`

---

## 2. Summary of Implementation
* **Files Created:**
  * `path/to/file.ts` — `<1-line purpose>`
* **Files Modified:**
  * `path/to/file.ts` — `<1-line change summary>`
* **Alignment Check (`SRS.md` / `DIAGRAM.md`):** `<Confirm exact match with schema/API/UML; note zero out-of-scope additions>`

---

## 3. DevOps Quality Gate Results

| Verification Check | Local Result | GitHub Actions CI | Metric / Notes |
| :--- | :---: | :---: | :--- |
| `pnpm lint` | `PASS` / `FAIL` | `PENDING` / `PASS` / `FAIL` | `<errors/warnings count>` |
| `pnpm typecheck` | `PASS` / `FAIL` | `PENDING` / `PASS` / `FAIL` | `TypeScript strict` |
| `pnpm test --coverage` | `PASS` / `FAIL` | `PENDING` / `PASS` / `FAIL` | `<passed/total tests>, Coverage: <XX.X%>` |
| `gitleaks` & `pnpm audit` | `N/A` | `PENDING` / `PASS` / `FAIL` | `<0 secrets, 0 high vulns>` |
| `docker build` | `PASS` / `N/A` | `PENDING` / `PASS` / `FAIL` | `<image build status>` |

* **First-Pass CI Status:** `PASS` \| `FAIL` *(briefly state cause if FAIL)*

---

## 4. Defects Caught & Human Review Notes
* **Defects Caught by Automated Tools (Lint / Typecheck / Test / CI):** `<List or "None">`
* **Human Intervention Severity:** `None` \| `Minor tweak` \| `Logic bug fix` \| `Architectural rework`
* **Notes for Final Capstone Evaluation:** `<Key observation about Coding Agent strengths/weaknesses on this task>`

---

## 5. Integration & Deployment Status
* **Merged to `develop`:** `NO` \| `YES`
* **Staging Preview / `/api/health` Verified:** `NO` \| `YES`

---

## 6. Post-Review Updates & Incident Log (Append-Only)
*(Leave empty if no post-review changes occurred. Whenever review feedback, CI failures, or runtime bugs arise for this task, append `### Update #N (YYYY-MM-DD)` below — never create a duplicate report file.)*

<!--
### Update #1 (YYYY-MM-DD) — <Short Update Title>
* **Branch / PR:** `<branch-name>` → Target `develop`
* **Trigger / Verbatim Follow-up Prompt:**
  ```text
  <Paste exact verbatim follow-up prompt or CI failure summary>
  ```
* **Issues / Risks Addressed:**
  * `<Issue 1 & root cause>`
* **Changes Applied & Commit SHAs:**
  * `path/to/file` — `<change summary>`
* **Re-Verification Results:**
  * `pnpm lint`: `PASS` | `pnpm typecheck`: `PASS` | `pnpm test:coverage`: `PASS (XX.X%)` | `gitleaks`: `PASS`
-->
