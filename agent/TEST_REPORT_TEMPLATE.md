# Independent QA Test Report: TEST-TASK-XX — <Task Title>

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-TASK-XX` |
| **Target Task / PR** | `TASK-XX` (`feature/...` → `PR #__`) |
| **Tester Agent** | `<e.g., Claude Desktop (Independent QA)>` |
| **Created Date** | `YYYY-MM-DD` |
| **Related Requirements** | `FR-XX`, `NFR-XX` |
| **Final QA Verdict** | `PENDING` \| `PASS` \| `FAIL (Blocked)` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
<Paste exact verbatim prompt sent to the Independent QA Agent>
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-XX-01` | Happy Path | Given ..., When ..., Then ... | ... | `PASS` / `FAIL` | — |
| `TC-XX-02` | Edge Case | Given ..., When ..., Then ... | ... | `PASS` / `FAIL` | — |
| `TC-XX-03` | Security / Auth | Given ..., When ..., Then ... | ... | `PASS` / `FAIL` | — |
| `TC-XX-04` | UI / Responsive | Given ..., When ..., Then ... | ... | `PASS` / `FAIL` | — |
| `TC-XX-05` | NFR / Threshold | Given ..., When ..., Then ... | ... | `PASS` / `FAIL` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)
* **Automated Tests Executed:** `<Vitest pass/total, Coverage %>`
* **Manual / UI / E2E Checks:** `<Summary of browser/CLI checks>`
* **Defects Identified in Run #1:**
  * `BUG-XX-01` (`Severity: Critical/High/Medium/Low`): `<Description, reproduction steps, violated SRS/DIAGRAM clause>` *(or "None")*
* **Run #1 Verdict:** `PASS` \| `FAIL — Returned to Coding Agent`

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-TASK-XX` file.)*

<!--
### Retest Update #1 (YYYY-MM-DD) — Verification of Fix for `BUG-XX-01`
* **Linked Coding Agent Update:** `agent/task_reports/TASK-XX_<slug>.md` → `Update #1` (Commit `<short-sha>`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  <Paste exact verbatim retest prompt if applicable>
  ```
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-XX-02` | `BUG-XX-01` | `PASS` | `<Test output / screenshot / curl result>` |
* **Regression Check:** `PASS` / `FAIL` (`pnpm test:coverage` + impacted flows re-verified)
* **Updated QA Verdict:** `PASS (Ready to Merge)` | `FAIL`
-->
