# Independent QA Test Report: TEST-EXT-UX — EXT-UX User-Driven Onboarding, UX Polish & Live Feedback Fixes (v1.1.0)

| Metadata Field | Value |
| :--- | :--- |
| **Test Report ID** | `TEST-EXT-UX` |
| **Target Task / PR** | `EXT-UX` (`feature/ext-ux-onboarding-fixes` → `PR PENDING`, HEAD `c57aa2d`) |
| **Tester Agent** | `DeepSeek V4.1 Flash 1214 Free (OpenCode CLI — Independent QA)` |
| **Created Date** | `2026-12-24` |
| **Related Requirements** | `FR-02`–`FR-07`, `NFR-01`, `NFR-04`–`NFR-06`, `AGENTS.md` §7, `TASK_BACKLOG.md` §3 (`EXT-UX`) |
| **Final QA Verdict** | `PASS (Ready for PR)` — all 3 defects (`BUG-EXT-UX-01`, `BUG-EXT-UX-02`, `BUG-EXT-UX-03`) VERIFIED (Retest Updates #1–#3); 33/33 QA tests and 588/588 full suite green; zero OPEN defects. Live browser/OAuth checks remain `MANUAL CHECK REQUIRED` |

---

## 1. QA Prompt Log (Verbatim — Do Not Edit or Fabricate)

### QA Prompt #1 (Initial Test Plan & Verification)
```text
Run Independent QA for EXT-UX (v1.1.0 extension) on current branch feature/ext-ux-onboarding-fixes.
```

---

## 2. System, Functional, Edge-Case & Security Test Matrix

| Test ID | Category | Scenario (Given / When / Then) | Expected Result | Run #1 Status | Defect ID |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `TC-EXTUX-01` | UI / Brand | Given `BrandLogo` and `src/app/icon.svg`; When rendered at 32px; Then SVG geometry, viewBox and palette (`#4F46E5`, `#C7D2FE`, `#FFFFFF`, folio+branch paths) match 1:1. | Exact geometry/palette parity | `PASS` | — |
| `TC-EXTUX-02` | UI / Layout | Given Landing page and Dashboard layout; When inspected; Then both use `BrandLogo` (no `<GitBranch`) and sidebar has `lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto` (no `lg:min-h-screen`). | Unified logo + sticky viewport sidebar | `PASS` | — |
| `TC-EXTUX-03` | Onboarding / UI | Given `WorkflowStepper(analyzedRepoCount=0, DRAFT)`; When SSR rendered; Then 4-step list shows all labels, direct `/dashboard/cv`, `/dashboard/readme`, `/dashboard/portfolio` links, exactly 1 `aria-current="step"` on step 1, and no completed styling/CTA. | Step 1 active, no false completion | `PASS` | — |
| `TC-EXTUX-04` | Onboarding / UI | Given `analyzedRepoCount=3` (and singular `1`) with `DRAFT`; When rendered; Then step 1 completed, step 2 current, `"3 repos analyzed"` / `"1 repo analyzed"`, `Open CV Builder` CTA, no `Manage Portfolio`. | Precise progress + CV CTA | `PASS` | — |
| `TC-EXTUX-05` | Onboarding / UI | Given `portfolioStatus=PUBLISHED`; When rendered; Then step 4 completed, `Live public page active`, `Manage Portfolio` CTA to `/dashboard/portfolio`, no `aria-current`. | Published completion state | `PASS` | — |
| `TC-EXTUX-06` | Dashboard / Error UX | Given `RepoCard` with `analysisError`; When rendered (`isAnalyzing=false` / `true`); Then shows `Analysis failed` badge with error title + `Retry` button (aria-label), suppresses `Queued for AI`/`Re-analyze`; while retrying shows `Analyzing...` only. | Failed state visible + retryable, never stuck queued | `PASS` | — |
| `TC-EXTUX-07` | Dashboard / States | Given selected unanalyzed card, analyzed Groq card, and empty repo; When rendered; Then `Queued for AI` only on selected unanalyzed without error; analyzed shows `Groq` badge + Re-analyze; empty shows disabled/excluded copy. | Correct per-card state precedence | `PASS` | — |
| `TC-EXTUX-08` | Integration / Dashboard | Given `src/app/dashboard/page.tsx` and `RepoDashboardClient`; When inspected/SSR rendered; Then page queries portfolio status and passes `initialPortfolioStatus`; client wires `WorkflowStepper`, `failedRepoErrors`, `clearRepoError`, `onRetry`, and prunes selection via `remainingSet`. | Status wired end-to-end | `PASS` | — |
| `TC-EXTUX-09` | Portfolio Editor | Given `PortfolioEditorClient` in `DRAFT`; When SSR rendered; Then badge `Draft`, `Publish` label, `role="switch"` `aria-label="Publish public portfolio"` `aria-checked="false"`, Draft callout (`private Draft (the public link returns 404)`), `Publish to Open ↗` + `Publish Live`, and no live callout. | Clear draft/publish affordance | `PASS` | — |
| `TC-EXTUX-10` | Portfolio Editor | Given `PortfolioEditorClient` in `PUBLISHED`; When SSR rendered; Then `Open Live ↗` + `Open Live Portfolio ↗` links to `/u/qa-alice` (`target="_blank"`, `rel="noopener noreferrer"`), `Copy Public URL`, live callout, `aria-checked="true"`, `Published` badge, no draft callout. | Live state + open/copy actions | `PASS` | — |
| `TC-EXTUX-11` | Portfolio Editor / Validation | Given `formatPortfolioSaveError` with nested issue paths, blank messages, null/empty payloads; When invoked; Then formats `path: message` list, trims blanks, and falls back to `Could not save portfolio settings. Please verify your inputs.`. | Deterministic user-facing errors | `PASS` | — |
| `TC-EXTUX-12` | Public Themes | Given both public themes and a populated portfolio; When SSR rendered; Then no `~/u/<slug>` header text, skill labels are `Programming Languages`, `Frameworks & Libraries`, `Databases, Infrastructure & Tools`, social pills labeled `GitHub`/`LinkedIn`/`Email` with full-URL `title` tooltips + GitHub SVG mark, `Download CV (PDF)` present, no `Code2` icon. | Clean, recruiter-friendly public UI | `PASS` | — |
| `TC-EXTUX-13` | Security / XSS | Given malicious `displayName`, `headline`, `bio`, project title, `avatarUrl`, `githubUrl`, `linkedinUrl`, `email`; When both themes render; Then `javascript:`/`data:text/html` URLs and raw `<script>`/`<img>`/`<svg onload>` are absent, `mailto:` not rendered for invalid email, remaining text is HTML-escaped. | No executable injection or unsafe hrefs | `PASS` | — |
| `TC-EXTUX-14` | CV Builder / Skills | Given empty skills and 0 analyzed repos; When SSR rendered; Then relabeled skill rows, per-row quick-add inputs with placeholders/aria-labels, example boxes (`skill-examples-*`), empty-state tip `Analyze GitHub repositories`, `Save` label, no unsaved reminder. | New skill labels + quick-add guidance | `PASS` | — |
| `TC-EXTUX-15` | CV Builder / Skills | Given populated skills (`2` analyzed repos) and empty skills (`1` repo); When SSR rendered; Then example boxes are hidden, count reads `Auto-filled from 2 GitHub repos` / `Auto-filled from 1 GitHub repo`, and 1-repo empty state hides the analyze tip. | Examples auto-hide; pluralization correct | `PASS` | — |
| `TC-EXTUX-16` | CV / PDF | Given `CvPreviewSheet` + `AtsResumePdf` and generated PDF buffer; When rendered/exported and extracted via `pdftotext`; Then preview/PDF source use new skill labels (no `DevOps & Databases:`), buffer starts `%PDF-`, is 34,663 B (≤500 KB), and `pdftotext` output contains candidate, projects, and all three new skill labels. | Text-selectable ATS PDF with relabeled skills | `PASS` | — |
| `TC-EXTUX-17` | Unsaved Guards | Given initial saved README draft; When rendered and sources inspected; Then `Save Draft` `aria-label` shown, no unsaved banner yet; both `ReadmeStudioClient` and `CvBuilderClient` wire `beforeunload` add/remove listeners, unsaved reminder testids, and conditional `Save Changes` copy/highlight on unsaved state. | Unsaved guard + highlight contract | `PASS` | — |
| `TC-EXTUX-18` | Agent / Fallback | Given `.csproj` path or `C#` stack, unknown Markdown repo, and Node.js repo; When `inferSetupMetadata` runs; Then `.NET` repos get `.NET 8+ SDK`, `[git clone, dotnet restore]`, `dotnet run`; unknown gets non-empty usage without `git clone`; Node gets Node.js 20+ LTS + `[git clone, npm install]` + `npm run dev`. | `.NET` setup inference; no duplicate `git clone` | `PASS` | — |
| `TC-EXTUX-19` | Agent / Grounding | Given evidence with `.csproj` `PackageReference`s (`EF Core SqlServer`, `AspNetCore.OpenApi`, `Swashbuckle`) and a candidate stack containing `Kubernetes`; When `extractGroundedTechEvidence` / `groundAnalysisResult` run; Then C#/.NET/ASP.NET Core/EF Core + raw deps are detected, `Kubernetes` is stripped from stack/badges, and `evidenceFiles` stays grounded to the inspected `.csproj`. | Manifest-grounded stack, no hallucinated tools | `PASS` | — |
| `TC-EXTUX-20` | Edge / Fallback | Given repo tree containing `CampusApi/CampusApi.csproj` + `README.md` with `primaryLanguage: "C#"`; When `parseDeterministicRepositoryAnalysis` runs; Then it should request/inspect the `.csproj`, ground `.NET`/`ASP.NET Core`/`Entity Framework Core`, and include the `.csproj` in `evidenceFiles`. | Grounded `.NET` deps in Tier-3 fallback | `FAIL` | `BUG-EXT-UX-01` |
| `TC-EXTUX-21` | Edge / Fallback | Given a `.csproj`-only repo with `primaryLanguage: null` and empty languages; When Tier-3 fallback runs; Then `.csproj` evidence should still produce `.NET 8+ SDK`, `dotnet restore`, `dotnet run`, and `.NET`/`ASP.NET Core` stack entries. | `.NET` detection independent of `primaryLanguage` | `FAIL` | `BUG-EXT-UX-01` |
| `TC-EXTUX-22` | Fallback / Sanitization | Given README with badges, reference links, code fences, HTML comments, raw URLs, emoji shortcodes, and 220 words; When `cleanReadmeSnippet` runs; Then badges/refs/URLs/fences/emoji are stripped, length ≤500, and truncation occurs on a word boundary. | Clean, bounded README snippet | `PASS` | — |
| `TC-EXTUX-23` | Edge / Fallback | Given README containing `12:30:45`, `16:9:4`, `:rocket:`, `:coffee:`; When `cleanReadmeSnippet` runs; Then timestamps/ratios remain intact and only emoji shortcodes are stripped. | Preserve numeric colon text; strip emoji only | `FAIL` | `BUG-EXT-UX-02` |
| `TC-EXTUX-24` | Prompt Guardrail | Given `REPO_ANALYZER_SYSTEM_PROMPT`; When inspected; Then includes `<= 20 words`, `do NOT expand common acronyms`, `NEVER invent numeric performance percentages`, and `STRICT GROUNDING` / `STRICT EVIDENCE`. | Prompt tightened against padding, acronym expansion, fake metrics | `PASS` | — |
| `TC-EXTUX-25` | Edge / CV Quick-Add | Given a skill already present (or a category at 30-skill cap); When quick-add is submitted via duplicate/cap rejection; Then the input is retained (or feedback shown), `saveState` stays unchanged, and no no-op autosave fires. | Rejected quick-add is a true no-op | `FAIL` (source inspection; browser repro `MANUAL CHECK REQUIRED`) | `BUG-EXT-UX-03` |
| `TC-EXTUX-M01` | UI / Responsive (Manual) | Given live browser at 1440px and 375px; When walking Landing, Dashboard stepper/failed-card retry, CV Builder quick-add + unsaved banner, README Studio unsaved banner, Portfolio editor Draft/Published toggle, and both public themes; Then no horizontal overflow, controls/pills/banners display correctly. | Visual responsive parity | `MANUAL CHECK REQUIRED` | — |
| `TC-EXTUX-M02` | OAuth / Prod Smoke (Manual) | Given deployed extension environment; When signing in via GitHub OAuth and opening `/u/<slug>` after publish; Then session persists, public page returns 200 with theme output, and logout works. | Live OAuth + public route smoke | `MANUAL CHECK REQUIRED` | — |

---

## 3. Initial Run Summary (Run #1 — System Test)

* **Automated QA Suite:**
  * `pnpm vitest run tests/qa/v1.1/ext-ux.qa.test.ts` → **24 tests: 21 passed / 3 failed** (`TC-EXTUX-20`, `TC-EXTUX-21`, `TC-EXTUX-23`), exit code 1 (expected defect-revealing failures).
* **Full Regression / Coverage Gate:**
  * `pnpm test:coverage` → **33 files, 578 tests: 575 passed / 3 failed** (554/554 pre-existing MVP + EXT tests still green; 3 failures are the new defect assertions above); exit code 1.
  * Clean-source baseline measured before adding the QA suite: **all lines 96.01%** (`src/agent` 95.01%, `analyzer.ts` 93.06%, `fallback.ts` 95.06%, `schemas.ts` 96.82%, `tools.ts` 94.44%), above the `lines >= 75%` threshold; source files were not modified by QA.
* **Static / Security / Artifact Gates:**
  * `pnpm lint` → **PASS** (exit 0, `✔ No ESLint warnings or errors`).
  * `pnpm typecheck` → **PASS** (exit 0, `tsc --noEmit`).
  * `gitleaks git . --redact` → **PASS** (exit 0, 127 commits scanned, ~5.27 MB, `no leaks found`).
  * `pdftotext` on generated EXT-UX CV PDF (34,663 bytes) → **PASS** (exit 0; extracted candidate header, `Programming Languages: C#, TypeScript`, `Frameworks & Libraries: ASP.NET Core, Next.js`, `Databases, Infrastructure & Tools: PostgreSQL, Docker`, project bullets).
  * `git diff develop...HEAD --stat` → 30 files changed, +1784/-225; **no changes** to `package.json`, lockfile, `prisma/schema.prisma`, `.github/workflows/*`, or frozen `v1.0.0` task/test reports. No unapproved `FUTURE_EXTENSIONS.md` scope (EXT-01/02/05–08) detected. The pre-existing uncommitted modification to `agent/task_reports/v1.1-extensions/EXT-UX_onboarding-and-user-fixes.md` was not touched by QA.
* **Manual / Browser Checks:** Live browser responsive pass (1440px/375px), interactive `beforeunload`/unsaved-banner transitions, duplicate quick-add interaction, and live OAuth/deployment smoke are marked `MANUAL CHECK REQUIRED` (headless QA environment has no browser/DOM harness).
* **Defects Identified in Run #1:**
  * `BUG-EXT-UX-01` (`Severity: Medium`): Tier-3 deterministic fallback never fetches `*.csproj` — `src/agent/fallback.ts:36-51,321-362`. `PRIMARY_MANIFEST_FILES` and `SECONDARY_MANIFEST_FILES` omit `.csproj` and `parseDeterministicRepositoryAnalysis` only calls `read_key_files` on those 10 fixed paths (never `get_repo_tree`). Violates approved `EXT-UX` deliverable (`TASK_BACKLOG.md` §3, `AGENTS.md` §7: `.NET`/`*.csproj` detection in `fallback.ts`/`schemas.ts`; SRS `FR-03`/`FR-04` grounded Tier-3 fallback). Repro: `TC-EXTUX-20` / `TC-EXTUX-21` — mocked Octokit tree exposes `CampusApi/CampusApi.csproj` with EF Core/ASP.NET Core/Swashbuckle `PackageReference`s; Tier-3 requests only `README.md, package.json, requirements.txt, pyproject.toml, go.mod, Cargo.toml, pom.xml, Dockerfile, docker-compose.yml, prisma/schema.prisma` (0 `.csproj` requests, `getTree` never called). With `primaryLanguage: "C#"`, output `techStack=["C#"]` (missing `.NET`/`ASP.NET Core`/`Entity Framework Core`), `evidenceFiles=["README.md"]`; with `primaryLanguage: null`, output `techStack=["Source Code"]`, `prerequisites=["Git"]`, `installationSteps=["git clone ..."]` (missing `.NET 8+ SDK` / `dotnet restore` / `dotnet run`). Existing `tests/ext-ux.test.ts` only exercises `extractGroundedTechEvidence`/`inferSetupMetadata` with synthetic `.csproj` input, bypassing the Tier-3 fetcher.
  * `BUG-EXT-UX-02` (`Severity: Low`): `cleanReadmeSnippet` emoji regex corrupts colon-separated numeric text — `src/agent/fallback.ts:174`. `/:[a-z0-9_+-]+:/gi` matches `:30:` and `:9:` inside `12:30:45` and `16:9:4`, so `cleanReadmeSnippet("Pipeline runs daily at 12:30:45 UTC (ratio 16:9:4) :rocket: and :coffee:.")` returns `"Pipeline runs daily at 12 45 UTC (ratio 16 4) and ."` instead of preserving timestamps/ratios and stripping only emoji shortcodes. Violates `EXT-UX` hardened `cleanReadmeSnippet` deliverable (task report line 94) and SRS `FR-03`/`FR-04` grounded snippet quality. Reproduced by `TC-EXTUX-23`.
  * `BUG-EXT-UX-03` (`Severity: Low`): CV Builder quick-add rejection still clears typed input and schedules no-op unsaved autosave — `src/components/cv/CvBuilderClient.tsx:256-263,359-386`. `handleAddSkill` rejects duplicates (across all buckets) or category length ≥30 by returning `prev` from the `applyCvUpdate` updater, but `applyCvUpdate` calls `scheduleAutoSave(next)` inside the `setCvData` updater unconditionally (even when `next === prev`), and line 385 unconditionally clears `rowSkillInputs[category]`. Repro: with `C#` already in Programming Languages, type `C#` in the quick-add input and click Add (or Enter). Expected: duplicate/cap rejection keeps input (or shows validation feedback), keeps `saveState="saved"`, and sends no request. Actual: input clears silently, `saveState` becomes `"unsaved"` (Save Changes highlight + reminder banner), and a redundant debounced `PUT /api/portfolio` fires after 1.2s with unchanged data. Also an unsafe side effect inside a React state updater (double-invoked under StrictMode). Verified by source inspection; interactive browser reproduction marked `MANUAL CHECK REQUIRED`.
* **Run #1 Verdict:** `FAIL — Returned to Coding Agent`

---

## 4. Retest & Bug-Fix Verification Log (Append-Only Updates)
*(Whenever the Coding Agent fixes bugs reported above or code changes after review, NEVER create a second test report file. Append `### Retest Update #N (YYYY-MM-DD)` directly below in this same `TEST-EXT-UX` file.)*

### Retest Update #1 (2026-12-24) — Partial Verification of Fixes for `BUG-EXT-UX-01`, `BUG-EXT-UX-02`, `BUG-EXT-UX-03`
* **Linked Coding Agent Update:** `agent/task_reports/v1.1-extensions/EXT-UX_onboarding-and-user-fixes.md` → `Update #1` (Fix commit `7455ef5` `fix(ext-ux): discover .csproj in Tier-3 fallback, preserve numeric colon text & prevent no-op CV skill autosave (BUG-EXT-UX-01..03)`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest EXT-UX fixes and append Retest Update #1 to TEST-EXT-UX.
  ```
* **Fix inspected independently (`git show 7455ef5`):**
  * `src/agent/fallback.ts:174-178` — emoji regex replaced with `/(^|[\s([{"']):(?:[a-z][a-z0-9_+-]*|[+-]1):(?=$|[\s.,;!?)}\]'"])/gi`.
  * `src/agent/fallback.ts:365-390` — Tier-3 `.csproj` discovery via `get_repo_tree` + `read_key_files` gated behind `const hasAnyManifest = afterSecondary.filesRead.some((f) => f.path.toLowerCase() !== "readme.md"); if (!hasAnyManifest) { ... }`.
  * `src/components/cv/CvBuilderClient.tsx:178-181,258-271,365-410,972-1008` — `applyCvUpdate` now reads `latestCvRef.current`, returns early on `next === prev`, schedules autosave outside state updaters; duplicate/30-cap rejections return before `applyCvUpdate` and before clearing `rowSkillInputs`; inline `rowSkillFeedback` rendered with `role="status"` and cleared on typing.
  * No forbidden files (`package.json`, lockfile, `prisma/schema.prisma`, workflows, frozen `v1.0.0` reports) changed (`git diff develop...HEAD --name-only`).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-EXTUX-20` (original repro) | `BUG-EXT-UX-01` | `PASS` | README-only repo with `CampusApi/CampusApi.csproj`: `getTree` now called, `CampusApi/CampusApi.csproj` requested/read; `techStack` contains `.NET`, `ASP.NET Core`, `Entity Framework Core`; `evidenceFiles` contains the `.csproj`; `.NET 8+ SDK` + `dotnet restore` + `dotnet run` emitted |
  | `TC-EXTUX-21` (original repro) | `BUG-EXT-UX-01` | `PASS` | `.csproj`-only repo with `primaryLanguage: null`, empty languages: `.NET 8+ SDK`, `dotnet restore`, `.NET`, `ASP.NET Core` now produced |
  | `TC-EXTUX-23` (original repro) | `BUG-EXT-UX-02` | `PASS` | `cleanReadmeSnippet("Pipeline runs daily at 12:30:45 UTC (ratio 16:9:4) :rocket: and :coffee:.")` now preserves `12:30:45` and `16:9:4` while stripping `:rocket:` / `:coffee:` |
  | `TC-EXTUX-25` (new, source inspection) | `BUG-EXT-UX-03` | `PASS` | `applyCvUpdate` guards `next === prev` before `scheduleAutoSave` and no longer nests side effects inside `setCvData((prev) => ...)`; duplicate and 30-cap branches set `rowSkillFeedback` and return before `applyCvUpdate(() => ...)` and before the input-clearing line; feedback rendered with `role="status"` and cleared on `onChange`. Interactive browser click reproduction remains `MANUAL CHECK REQUIRED` (no DOM harness) |
  | `TC-EXTUX-26` (new probe) | `BUG-EXT-UX-01` | `FAIL` | A `.csproj` repo that also ships a common `Dockerfile` (`FROM mcr.microsoft.com/dotnet/aspnet:8.0`) never triggers tree discovery: `filesRead` includes `Dockerfile`, so `hasAnyManifest` becomes `true`; `getTree` is never called, `.csproj` is never requested. Output: `techStack=["C#","Docker",".NET"]` (missing `ASP.NET Core`, `Entity Framework Core`), `evidenceFiles=["README.md","Dockerfile"]` (missing `.csproj`). The PackageReference grounding claimed fixed in Update #1 is still unreachable for Dockerized .NET repos |
  | `TC-EXTUX-28` (new probe) | `BUG-EXT-UX-01` | `FAIL` | Polyglot repo with `package.json` + `CampusApi/CampusApi.csproj`: `hasAnyManifest` true after `package.json` read → tree never called, `.csproj` never requested; `techStack=["C#","Node.js","Next.js","React"]` lacks `ASP.NET Core` / `Entity Framework Core` and `evidenceFiles=["package.json"]` omits the `.csproj`. Root cause is the same coarse gate treating non-dependency files (`Dockerfile`, unrelated `package.json`, etc.) as "a manifest exists" |
  | `TC-EXTUX-27` (new probe) | `BUG-EXT-UX-02` | `FAIL` (residual) | New regex requires `[a-z]` as the first shortcode char and restrictive delimiters, so digit-leading GitHub emoji shortcodes (`:100:`, `:8ball:`) are no longer stripped — `cleanReadmeSnippet("Release :100: (:8ball:) at 12:30:45 ratio 16:9:4")` returns `"Release :100: (:8ball:) at 12:30:45 ratio 16:9:4"` (numeric text preserved correctly, but `:100:`/`:8ball:` leak). Markdown-wrapped shortcodes also leak: `cleanReadmeSnippet("Fast **:rocket:** build | :coffee: |")` returns `"Fast :rocket: build"`, retaining `:rocket:` because the preceding `*` is not in the boundary class and markdown tokens are stripped afterwards. The original timestamp-corruption defect is fixed; shortcode stripping itself regressed for digit-leading/wrapped forms |
  | `TC-EXTUX-01`..`19`, `TC-EXTUX-22`, `TC-EXTUX-24` | — (regression) | `PASS` | All Run #1 passing cases remain green in the 28-test QA suite |
* **New / Updated Defects:**
  * `BUG-EXT-UX-01` (`Medium`, **OPEN**) — Fix incomplete: `.csproj` discovery gate (`!hasAnyManifest` where any non-README file counts) suppresses `.csproj` fetching whenever a `Dockerfile`, `package.json`, `pom.xml`, etc. is present. Suggest gating only on absence of `.csproj`/dependency-manifest evidence relevant to .NET (or always probing the tree for `.csproj` when no `.csproj` has been read and no other language dependency manifest already grounded the stack). Files: `src/agent/fallback.ts:365-390`.
  * `BUG-EXT-UX-02` (`Low`, **OPEN**) — Original numeric-colon corruption verified fixed, but the hardened regex now misses digit-leading emoji shortcodes (`:100:`, `:8ball:`) and Markdown-adjacent shortcodes (`**:rocket:**`). Fix by using alphanumeric boundary lookarounds (e.g., `(?<![A-Za-z0-9])` / `(?![A-Za-z0-9])`) while allowing digit-leading shortcodes, and/or stripping markdown emphasis tokens before the emoji pass. File: `src/agent/fallback.ts:174-178`.
  * `BUG-EXT-UX-03` (`Low`, **VERIFIED**) — Fix confirmed by source-level regression probe `TC-EXTUX-25`; no remaining defect found. Interactive browser check stays `MANUAL CHECK REQUIRED`.
* **Automated Run #2 Results:**
  * `pnpm vitest run tests/qa/v1.1/ext-ux.qa.test.ts` → **28 tests: 25 passed / 3 failed** (`TC-EXTUX-26`, `TC-EXTUX-27`, `TC-EXTUX-28` — all new fix probes), exit 1.
  * `pnpm test:coverage` → **33 files, 583 tests: 580 passed / 3 failed** (32/33 test files green; the 3 failures are the new QA defect probes; coverage still computed: **96.07% lines** overall, `src/agent` **95.17%**, `fallback.ts` **95.31%**, all ≥ 75% threshold), exit 1.
  * `pnpm lint` → **PASS** (exit 0, `✔ No ESLint warnings or errors`).
  * `pnpm typecheck` → **PASS** (exit 0, `tsc --noEmit`).
  * `gitleaks git . --redact` → **PASS** (exit 0, 128 commits scanned, ~5.28 MB, `no leaks found`).
* **Regression Check:** Production regression: none observed (all 32 other test files and all previously passing EXT-UX cases remain green); the 3 failures are the newly added fix probes proving incomplete fixes to `BUG-EXT-UX-01` and `BUG-EXT-UX-02`.
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged: live browser 1440px/375px layout, interactive quick-add/rejection UI, unsaved banner/`beforeunload`, live OAuth/deployment smoke).
* **Updated QA Verdict:** `FAIL (Blocked)` — `BUG-EXT-UX-03` is `VERIFIED`, but `BUG-EXT-UX-01` (Medium) remains OPEN due to the Dockerfile/polyglot gating gap and `BUG-EXT-UX-02` (Low) remains OPEN due to digit-leading/Markdown-wrapped emoji shortcode leakage. One fix loop used (Retest #1); return to Coding Agent for a targeted fix and Retest #2.

### Retest Update #2 (2026-12-24) — Verification of Fixes for `BUG-EXT-UX-01`, `BUG-EXT-UX-02` (`BUG-EXT-UX-03` unchanged)
* **Linked Coding Agent Update:** `agent/task_reports/v1.1-extensions/EXT-UX_onboarding-and-user-fixes.md` → `Update #2` (Fix commit `fe59581` `fix(ext-ux): handle Docker/polyglot .csproj discovery and digit/Markdown-wrapped emoji shortcodes (BUG-EXT-UX-01..02)`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest EXT-UX fixes and append Retest Update #2 to TEST-EXT-UX.
  ```
* **Fix inspected independently (`git show fe59581`):**
  * `src/agent/fallback.ts:366-384` — Tier-3 `.csproj` discovery gate changed from `!hasAnyManifest` to `!hasCsproj && (!hasLanguageManifest || hasDotnetHint)`; `hasLanguageManifest` now excludes `README.md`, `Dockerfile`, `docker-compose.yml`, `prisma/schema.prisma`; `hasDotnetHint` checks `C#` / `.NET` primary or language keys.
  * `src/agent/fallback.ts:174-178` — `cleanReadmeSnippet` now strips Markdown punctuation tokens (character class including `#`, `>`, `*`, `_`, backtick, `~`, `|`) **before** matching emoji shortcodes `/(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])/gi`.
  * No forbidden files (`package.json`, lockfile, `prisma/schema.prisma`, workflows, frozen `v1.0.0` reports) changed; `tests/qa/v1.1/ext-ux.qa.test.ts` updated by QA with regression probes `TC-EXTUX-29..31`.
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-EXTUX-20`, `TC-EXTUX-21` (original repro) | `BUG-EXT-UX-01` | `PASS` | README-only / metadata-less `.csproj` repos still discover `.csproj` and emit `.NET`, `ASP.NET Core`, `Entity Framework Core`, `.NET 8+ SDK`, `dotnet restore`, `dotnet run` |
  | `TC-EXTUX-26` (Retest #1 repro) | `BUG-EXT-UX-01` | `PASS` | Dockerfile + `.csproj` repo: `getTree` called, `.csproj` requested, `evidenceFiles` includes `.csproj`, stack includes `.NET`, `ASP.NET Core`, `Entity Framework Core` |
  | `TC-EXTUX-28` (Retest #1 repro) | `BUG-EXT-UX-01` | `PASS` | package.json + `.csproj` polyglot: `.csproj` requested, stack includes `ASP.NET Core`, `Entity Framework Core` |
  | `TC-EXTUX-30` (new probe) | `BUG-EXT-UX-01` | `PASS` | `primaryLanguage: "TypeScript"` with `languagesJson: { TypeScript: 9000, "C#": 2000 }` + `package.json` + `.csproj`: `getTree` called once, `.csproj` fetched, stack includes `.NET`, `ASP.NET Core`, `Entity Framework Core`, `evidenceFiles` includes `.csproj` |
  | `TC-EXTUX-31` (new probe) | `BUG-EXT-UX-01` | `PASS` | Dockerfile + README + `.csproj` with `primaryLanguage: null`, `languagesJson: {}`: `getTree` called once, `.csproj` fetched, prerequisites `.NET 8+ SDK`, install `dotnet restore`, usage `dotnet run` |
  | `TC-EXTUX-23` (original repro) | `BUG-EXT-UX-02` | `PASS` | Timestamps `12:30:45` and ratios `16:9:4` preserved; `:rocket:` / `:coffee:` stripped |
  | `TC-EXTUX-27` (Retest #1 repro) | `BUG-EXT-UX-02` | `PASS` | Digit-leading `:100:` / `:8ball:` and Markdown-wrapped `**:rocket:**` stripped while numeric text remains intact |
  | `TC-EXTUX-29` (new probe) | `BUG-EXT-UX-02` | `FAIL` | Underscore-bearing GitHub emoji shortcodes regressed: `cleanReadmeSnippet("CI :white_check_mark: passed with :test_tube: and :heavy_plus_sign: at 12:30:45 ratio 16:9:4")` returns `"CI :white check mark: passed with :test tube: and :heavy plus sign: at 12:30:45 ratio 16:9:4"`. Because the Markdown punctuation stripper removes `_` before the emoji regex runs, `:white_check_mark:` never matches `:[a-z0-9_+-]+:` and is corrupted into space-separated words. Spec (task report line 94) requires stripping `:[a-z0-9_+-]+:` shortcodes |
  | `TC-EXTUX-25` (source probe) | `BUG-EXT-UX-03` | `PASS` | `CvBuilderClient.tsx` unchanged since `7455ef5`; no-op guard + inline feedback still present |
  | `TC-EXTUX-01`..`19`, `TC-EXTUX-22`, `TC-EXTUX-24` | — (regression) | `PASS` | All previously green cases remain green |
* **New / Updated Defects:**
  * `BUG-EXT-UX-01` (`Medium`, **VERIFIED**) — Dockerfile and polyglot `.csproj` discovery gaps are fixed (`TC-EXTUX-26`/`28`/`30`/`31` pass); no remaining defect for reported scenarios.
  * `BUG-EXT-UX-02` (`Low`, **OPEN** — regression introduced in `fe59581`) — Underscore emoji shortcodes (`:white_check_mark:`, `:test_tube:`, `:heavy_plus_sign:`, etc.) are no longer stripped; they are corrupted into `:white check mark:`. Suggested fix: run the lookaround emoji regex **before** Markdown token stripping (`(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])` already matches `**:rocket:**` without pre-stripping `*` and preserves `_` inside shortcode names). File: `src/agent/fallback.ts:174-178`.
  * `BUG-EXT-UX-03` (`Low`, **VERIFIED**) — unchanged.
* **Automated Run #3 Results:**
  * `pnpm vitest run tests/qa/v1.1/ext-ux.qa.test.ts` → **31 tests: 30 passed / 1 failed** (`TC-EXTUX-29`), exit 1.
  * `pnpm test:coverage` → **33 files, 586 tests: 585 passed / 1 failed** (`TC-EXTUX-29`), exit 1; coverage measured with the single failing regression test skipped: **96.08% lines** (2476/2577), `src/agent` **95.20%**, `fallback.ts` **95.41%**, `schemas.ts` **97.11%** (all ≥ 75% threshold).
  * `pnpm lint` → **PASS** (exit 0, `✔ No ESLint warnings or errors`).
  * `pnpm typecheck` → **PASS** (exit 0, `tsc --noEmit`).
  * `gitleaks git . --redact` → **PASS** (exit 0, 129 commits scanned, ~5.28 MB, `no leaks found`).
* **Regression Check:** 32/33 test files pass (585/586 tests); the only failure is the new `TC-EXTUX-29` probe proving the emoji-shortcode regression in `fe59581`. No MVP regression observed.
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged: live browser 1440px/375px layout, interactive CV quick-add/unsaved banner, OAuth/public page smoke).
* **Updated QA Verdict:** `FAIL (Blocked)` — `BUG-EXT-UX-01` and `BUG-EXT-UX-03` are `VERIFIED`; `BUG-EXT-UX-02` (Low) remains OPEN due to the underscore emoji shortcode regression. **Circuit breaker reached:** this is the second fix loop (Retest #1 after `7455ef5`, Retest #2 after `fe59581`) and the defect is still present — per `agent/AGENTS.md` §5.6 (`Max 2 Fix Loops`), stop and escalate to the human maintainer.

### Retest Update #3 (2026-12-24) — Verification of Fix for `BUG-EXT-UX-02` (Human-in-the-Loop Update #3)
* **Linked Coding Agent Update:** `agent/task_reports/v1.1-extensions/EXT-UX_onboarding-and-user-fixes.md` → `Update #3` (Fix commit `c57aa2d` `fix(ext-ux): strip emoji shortcodes before Markdown punctuation tokens (BUG-EXT-UX-02)`)
* **Trigger / Verbatim Retest Prompt:**
  ```text
  Retest EXT-UX fixes (Human-in-the-Loop Update #3) and append Retest Update #3 to TEST-EXT-UX.
  ```
* **Fix inspected independently (`git show c57aa2d`):**
  * `src/agent/fallback.ts:171-179` — `cleanReadmeSnippet` now applies the alphanumeric-lookaround emoji shortcode sanitizer `/(?<![A-Za-z0-9]):[a-z0-9_+-]+:(?![A-Za-z0-9])/gi` to `withoutHtml` **before** stripping Markdown punctuation tokens (`/[#>*_\`~|]+/g`); Markdown tokens are then stripped from `withoutEmojis` before whitespace collapse and word-boundary truncation.
  * `c57aa2d` touches only `src/agent/fallback.ts` and `tests/ext-ux.test.ts`. No forbidden files (`package.json`, lockfile, `prisma/schema.prisma`, `.github/workflows/*`, frozen `v1.0.0` reports) were modified (`git diff develop...HEAD --name-only` verified).
* **Retested Cases:**
  | Test ID | Defect ID | Retest Result | Verification Evidence |
  | :--- | :--- | :---: | :--- |
  | `TC-EXTUX-23` (original repro) | `BUG-EXT-UX-02` | `PASS` | Timestamps `12:30:45` and ratio `16:9:4` preserved; `:rocket:` and `:coffee:` stripped |
  | `TC-EXTUX-27` (Retest #1 repro) | `BUG-EXT-UX-02` | `PASS` | Digit-leading `:100:` / `:8ball:` and Markdown-wrapped `**:rocket:**` stripped while numeric text intact |
  | `TC-EXTUX-29` (Retest #2 repro) | `BUG-EXT-UX-02` | `PASS` | Underscore-bearing `:white_check_mark:`, `:test_tube:`, `:heavy_plus_sign:` fully stripped (no `white check mark` / `test tube` / `heavy plus sign` residue) and `12:30:45` / `16:9:4` preserved |
  | `TC-EXTUX-32` (new probe) | `BUG-EXT-UX-02` | `PASS` | Combined forms (`:white_check_mark:`, `:+1:`, `:-1:`, `:test_tube:`, `:heavy_plus_sign:`, `:100:`, `:8ball:`, `**:rocket:**`, `__:coffee:__`, parenthesis/bracket-adjacent) all stripped; numeric/colon tokens `12:30:45`, `09:05:00`, `16:9:4`, `localhost:3000/api`, `foo:bar:baz` and prose (`CI`, `(+1`) preserved |
  | `TC-EXTUX-33` (new probe) | `BUG-EXT-UX-02` | `PASS` | Source order confirmed: `withoutEmojis = withoutHtml.replace(...)` precedes `withoutMarkdownTokens = withoutEmojis.replace(...)`; lookaround regex present |
  | `TC-EXTUX-01`..`31` | — (regression) | `PASS` | All previously passing QA cases remain green (33/33) |
* **New / Updated Defects:**
  * `BUG-EXT-UX-02` (`Low`, **VERIFIED**) — Reordering emoji sanitization before Markdown punctuation stripping fixes the underscore-shortcode regression while keeping digit-leading, `+/-`, and Markdown-wrapped shortcodes stripped and numeric colon tokens intact. No residual defect found.
  * `BUG-EXT-UX-01` (`Medium`, **VERIFIED**, unchanged) and `BUG-EXT-UX-03` (`Low`, **VERIFIED**, unchanged). No new defects. **Zero OPEN defects (including Low).**
* **Automated Run #4 Results:**
  * `pnpm vitest run tests/qa/v1.1/ext-ux.qa.test.ts` → **33/33 tests passed**, exit 0.
  * `pnpm test:coverage` → **33 files, 588/588 tests passed**, exit 0; coverage **96.08% lines** (2476/2577), `src/agent` **95.20%**, `fallback.ts` **95.41%**, `schemas.ts` **97.11%** (all ≥ 75% threshold).
  * `pnpm lint` → **PASS** (exit 0, `✔ No ESLint warnings or errors`).
  * `pnpm typecheck` → **PASS** (exit 0, `tsc --noEmit`).
  * `gitleaks git . --redact` → **PASS** (exit 0, 130 commits scanned, ~5.28 MB, `no leaks found`).
* **Regression Check:** `PASS` — all 33 test files / 588 tests green; no MVP or EXT-UX regression observed.
* **Manual / UI / E2E Checks:** `MANUAL CHECK REQUIRED` (unchanged: live browser 1440px/375px layout, interactive CV quick-add/rejection UI, unsaved banner/`beforeunload`, live OAuth/deployment smoke).
* **Updated QA Verdict:** `PASS (Ready for PR)` — `BUG-EXT-UX-01`, `BUG-EXT-UX-02`, and `BUG-EXT-UX-03` are all `VERIFIED`; zero OPEN defects including `Low`; circuit breaker resolved by human-in-the-loop fix `c57aa2d`. Ready for the Coding Agent to update `agent/TASK_BACKLOG.md` §3, commit QA artifacts, and open the PR targeting `develop`.
