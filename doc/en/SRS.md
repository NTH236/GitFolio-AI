# Software Requirements Specification (SRS)
## Project: GitFolio AI — Automated Technical CV, Developer Portfolio & README Generator

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `SRS-GITFOLIO-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Target Delivery** | `2026-12-19` (15-Day Sprint) |
| **Project Type** | Software Engineering Capstone Practice — Agentic Software Development & DevOps Evaluation |
| **Language** | English (`en`) |
| **Related Documents** | [FUTURE_EXTENSIONS.md](./FUTURE_EXTENSIONS.md), [TECH_STACK.md](./TECH_STACK.md), [GIT_WORK_FLOW.md](./GIT_WORK_FLOW.md), [PROJECT_WORK_FLOW.md](./PROJECT_WORK_FLOW.md), [DIAGRAM.md](./DIAGRAM.md) |

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the functional requirements, non-functional requirements, system constraints, data contracts, and quantitative acceptance criteria for **GitFolio AI**. This document serves two primary purposes:
1. Establish an unambiguous engineering baseline for **Coding Agents** and human reviewers so implementation strictly adheres to defined scope without feature hallucination.
2. Provide objective quality benchmarks to evaluate both the deployed application and the Coding Agent-driven DevOps workflow.

### 1.2 Problem Statement & Core Pain Points
Software engineering students and junior developers consistently face two high-friction documentation problems when preparing for internships, graduation evaluations, or job applications:
1. **Manual CV Authoring from Scattered Repositories:** Candidates must manually inspect multiple GitHub repositories, recall architecture decisions and dependencies, and translate codebases into concise technical bullet points on a blank CV template. This typically takes **2–4 hours per CV revision** and frequently results in vague, non-ATS-friendly project descriptions.
2. **Poor or Missing `README.md` Documentation:** Many academic and personal repositories lack structured, visually clear `README.md` files (missing badges, architecture overview, tech stack summary, and setup steps), causing recruiters and reviewers to overlook otherwise solid codebases.

### 1.3 Target Audience Breakdown
| User Segment | Estimated Share | Primary Needs |
| :--- | :---: | :--- |
| **IT / Computer Science University Students (Year 3–4 & Fresh Graduates)** | **70% – 75%** | Rapidly convert coursework and capstone GitHub repos into an internship/fresher CV, public portfolio link, and polished `README.md`. |
| **Junior Software Engineers (1–2 Years Experience)** | **15% – 20%** | Keep technical portfolios and project READMEs synchronized with recent open-source or side projects with minimal manual effort. |
| **Self-Taught Developers / Career Switchers** | **5% – 10%** | Present verifiable code evidence clearly to compensate for limited formal industry titles. |

### 1.4 Product Scope (MVP — v1.0.0)
**In Scope (Delivered by 2026-12-19):**
* GitHub OAuth sign-in and public repository discovery/filtering.
* AI Agent-based repository inspection using bounded tool calls and strict JSON schema validation.
* Multi-tier fallback mechanism (Database commit-SHA caching → Secondary Cloud LLM → Deterministic rule-based parser).
* Auto-populated Technical CV Editor with 1-page ATS-friendly PDF export.
* Automated `README.md` generator with live Markdown preview, clipboard copy, and `.md` download.
* Public Developer Portfolio (`/u/[username]`) with 2 themes (*Minimal Light*, *Developer Dark*) and live editing.
* DevOps CI/CD pipeline (Docker, GitHub Actions quality gates, automated deployment, health checks, error tracking).

**Out of Scope (Post-MVP):**
* All future roadmap items (JD tailoring, direct GitHub PR push for READMEs, private repo access, multi-language localization, analytics) are isolated in [`FUTURE_EXTENSIONS.md`](./FUTURE_EXTENSIONS.md).

### 1.5 Definitions & Acronyms
* **ATS (Applicant Tracking System):** Automated resume parsing software used by recruiters; requires clean text-selectable PDF layouts without complex multi-column image traps.
* **Grounding:** Restricting AI-generated claims (specifically tech stacks and dependencies) strictly to verified evidence fetched from GitHub API and repository manifest files.
* **MVP (Minimum Viable Product):** The scoped v1.0.0 feature set deliverable within the 15-day timeline.
* **SHA (Commit SHA):** Unique Git commit hash used as a cache invalidation key per repository.

---

## 2. Overall Description

### 2.1 System Perspective
GitFolio AI is a **Modular Monolith Full-Stack Web Application** built on **Next.js (App Router, TypeScript)** running on **Node.js**, backed by **PostgreSQL** and integrating external **GitHub REST API** and **Cloud LLM APIs**.

```text
[Browser / User]
      │ HTTPS
      ▼
[Next.js Full-Stack App (Node.js Runtime)]
  ├── Frontend UI (React + Tailwind CSS + shadcn/ui + PDF Renderer)
  ├── API Layer (/api/auth, /api/repos, /api/agent, /api/portfolio, /api/readme, /api/health)
  └── Service & Agent Layer
        ├── GitHub Sync Service (Octokit)
        ├── Repo Analyzer Agent (Vercel AI SDK + Zod + 4 Tools)
        ├── Resilience & Rule-Based Fallback Engine
        └── Persistence Layer (Prisma ORM)
      │                      │                       │
      ▼                      ▼                       ▼
[PostgreSQL DB]        [GitHub REST API]     [Cloud LLM APIs]
(Docker / Neon)                              (Primary: Gemini / Fallback: Groq)
```

### 2.2 Operating Environment & Constraints
* **Development Machine:** Dell Latitude 5320 (Intel Core i5 11th Gen, 16 GB RAM, Intel Iris Xe integrated GPU — no dedicated GPU), Arch Linux x86_64, Docker Engine 29.x, Docker Compose 5.x, pnpm 12.x.
* **Inference Constraint:** Local LLM execution is explicitly prohibited due to lack of dedicated GPU and accuracy requirements. All AI inference MUST execute via stateless Cloud LLM APIs (free/low-cost tiers) with token budgets strictly capped.
* **Container & Production Runtime:** Standardized on `node:22-alpine` (or `node:24-alpine` LTS) inside Docker and GitHub Actions CI.
* **Deployment Target:** Free-tier Cloud PaaS (Vercel or Render/Railway) + Neon/Supabase PostgreSQL, publicly accessible via HTTPS.

### 2.3 Assumptions & Dependencies
* Users possess an active GitHub account with at least 1 public repository.
* GitHub REST API rate limits (5,000 req/hr for authenticated users) and Cloud LLM API rate limits apply; caching and rate limiting are mandatory.

---

## 3. Functional Requirements

### `FR-01`: GitHub OAuth Authentication & Session Management
* **Actor:** Guest / Registered User.
* **Description:** Users authenticate via GitHub OAuth (`read:user`, `user:email`, public repository read access).
* **Requirements:**
  1. Persist user profile (`githubId`, `username`, `displayName`, `email`, `avatarUrl`, `bio`) in PostgreSQL upon first login.
  2. Maintain secure HTTP-only session cookies via Auth.js (NextAuth v5).
  3. Support sign-out and automatic creation of a default `DRAFT` portfolio record mapped to `username`.
* **Acceptance Criteria:** Login completes in ≤ 5 seconds; unauthenticated requests to protected API routes return `401 Unauthorized`.

### `FR-02`: Repository Discovery, Filtering & Synchronization
* **Actor:** Authenticated User.
* **Description:** Fetch and display the user's public GitHub repositories for selection.
* **Requirements:**
  1. Fetch repositories via Octokit with pagination (up to 100 repos per sync).
  2. Filter out forked repositories by default (with an optional toggle to show forks) and flag empty repositories (`size === 0`).
  3. Compute a heuristic relevance score based on stars, recent update timestamp, primary language presence, and non-empty description to rank top candidates.
  4. Persist synced repository metadata (`githubRepoId`, `name`, `fullName`, `defaultBranch`, `lastCommitSha`, `stars`, `languagesJson`, `pushedAt`) in PostgreSQL.
* **Acceptance Criteria:** Sync of ≤ 50 repositories completes in ≤ 4 seconds; repeated dashboard loads serve cached DB metadata unless user triggers manual refresh.

### `FR-03`: AI Agent Repository Analyzer
* **Actor:** Authenticated User (triggers analysis for 1 to 6 selected repositories).
* **Description:** An autonomous tool-calling AI Agent inspects each selected repository and produces structured technical documentation.
* **Bounded Agent Tools (Maximum 4 Tools, Maximum 5 Reasoning Steps per Repo):**
  1. `get_repo_tree(owner, repo, branch)`: Returns directory tree up to depth 3, excluding `node_modules`, `.git`, `dist`, `build`, lockfiles, and binary assets (capped at 150 entries).
  2. `read_key_files(owner, repo, paths[])`: Reads up to 5 high-signal files (`README.md`, `package.json`, `requirements.txt`, `pyproject.toml`, `pom.xml`, `go.mod`, `Dockerfile`, or main entry file), truncating each file at 6,000 characters.
  3. `get_repo_languages(owner, repo)`: Fetches byte-count language breakdown from GitHub API.
  4. `get_recent_commits(owner, repo, limit=10)`: Fetches latest commit messages to infer active features and engineering conventions.
* **Structured Output Contract (Validated via Zod):**
  * `projectTitle` (string)
  * `oneLineSummary` (string, ≤ 160 chars)
  * `problemSolved` (string)
  * `architectureSummary` (string)
  * `techStack` (string[], strictly grounded in manifests or GitHub languages)
  * `cvHighlights` (string[], 3–4 impact-oriented bullet points)
  * `readmeDraft` (object: badges, features, prerequisites, installationSteps, usageExample)
  * `evidenceFiles` (string[], files inspected by the agent)
  * `confidenceScore` (number, 0.0–1.0)
* **Acceptance Criteria:** 100% of stored AI analyses conform to the Zod schema; token usage averages ≤ 3,000 input+output tokens per repository.

### `FR-04`: Multi-Tier Resilience, Caching & Fallback
* **Actor:** System.
* **Description:** Guarantee uninterrupted user workflow under LLM quota exhaustion, rate limiting, or upstream outages.
* **Requirements:**
  1. **Tier 1 (Commit-SHA Cache):** If `repo_analyses` already contains a record matching `(repositoryId, lastCommitSha)`, return cached analysis immediately without invoking LLM (unless user explicitly clicks "Force Re-analyze").
  2. **Tier 2 (Multi-Provider LLM Fallback):** On `429`, `503`, or timeout (> 20s) from Primary Provider (Gemini API), automatically retry once with Secondary Provider (Groq API).
  3. **Tier 3 (Rule-Based Deterministic Fallback):** If all LLM providers fail, execute a deterministic parser combining GitHub metadata, manifest dependencies (`package.json`/`requirements.txt`), GitHub languages, and the first 500 characters of `README.md` to generate a valid `AnalysisResult` flagged with `source = "RULE_FALLBACK"`.
  4. **Rate Limiting:** Limit each user to a maximum of **10 fresh AI repository analyses per 24 hours** on production.
* **Acceptance Criteria:** Simulated LLM key revocation or HTTP 429 produces a valid editable draft in ≤ 3 seconds with zero unhandled exceptions.

### `FR-05`: Interactive Technical CV Builder & ATS PDF Export
* **Actor:** Authenticated User.
* **Description:** Auto-populate a structured technical CV from analyzed repositories and export a clean PDF.
* **Requirements:**
  1. Auto-fill header (name, GitHub URL, email, headline), aggregated technical skills (deduplicated from selected repos), and selected project sections (`projectTitle`, `techStack`, `cvHighlights`, repo link).
  2. Provide manual editing for all text fields, custom sections (Education, Experience), and project ordering (move up/down, toggle visibility).
  3. Export a **1-page (or clean multi-page) ATS-friendly, text-selectable PDF** via `@react-pdf/renderer` (or structured print CSS) with consistent typography and zero clipped lines.
* **Acceptance Criteria:** Exported PDF is text-selectable (verified via `pdftotext`), file size ≤ 500 KB, generated in ≤ 3 seconds.

### `FR-06`: Automated `README.md` Generator & Live Preview
* **Actor:** Authenticated User.
* **Description:** Generate a clean, comprehensive, visually appealing `README.md` file for any analyzed repository.
* **Requirements:**
  1. Render Markdown automatically from the structured analysis using a polished template containing: Project Title & Summary, Shields.io Tech Badges, Key Features, Architecture/Tech Stack Table, Folder Structure snippet, Prerequisites & Installation Commands, Usage Guide, and License placeholder.
  2. Provide a **split-pane interface**: editable raw Markdown on the left, live GitHub-flavored Markdown (GFM) rendered preview on the right.
  3. Allow one-click **Copy Markdown** and **Download `README.md`**, and persist user edits in `readme_drafts`.
* **Acceptance Criteria:** Generated `README.md` renders valid GFM with zero broken Markdown tables/code fences and includes ≥ 5 standard documentation sections.

### `FR-07`: Public Developer Portfolio Editor & Publishing
* **Actor:** Authenticated User (editor), Public Visitor / Recruiter (viewer).
* **Description:** Build and publish a shareable personal developer portfolio page.
* **Requirements:**
  1. Support **2 selectable visual themes**: `minimal-light` and `developer-dark`.
  2. Provide split-screen Live Preview before publishing.
  3. Toggle portfolio visibility between `DRAFT` (private) and `PUBLISHED` (public at `/u/[username]`).
  4. Render `/u/[username]` with Server-Side Rendering (SSR), clean responsive layout (desktop & mobile), OpenGraph metadata, and optional public CV download button.
* **Acceptance Criteria:** Public `/u/[username]` returns HTTP 200 when `PUBLISHED`, HTTP 404 when `DRAFT`, and passes mobile responsiveness check at 375px width.

### `FR-08`: Observability, Health Check & Evaluation Telemetry
* **Actor:** DevOps Engineer / Evaluator.
* **Description:** Expose system health and record metrics for production monitoring and Coding Agent / AI Agent evaluation.
* **Requirements:**
  1. Expose `GET /api/health` verifying application liveness and PostgreSQL connectivity (returns `200 OK` with latency metrics or `503 Service Unavailable`).
  2. Log structured JSON telemetry for every AI analysis job (`repositoryId`, `providerUsed`, `fallbackTriggered`, `latencyMs`, `promptTokens`, `completionTokens`, `schemaValid`).
  3. Forward unhandled runtime exceptions to Sentry in production.
* **Acceptance Criteria:** `/api/health` responds in ≤ 300 ms; every analysis job writes a complete telemetry record.

---

## 4. Non-Functional Requirements (Quantitative Targets)

| ID | Category | Requirement & Target Metric | Verification Method |
| :--- | :--- | :--- | :--- |
| `NFR-01` | **Performance** | Standard API CRUD latency ≤ 300 ms (p95); Cached analysis ≤ 200 ms; Fresh AI repo analysis ≤ 15 s (p95); PDF export ≤ 3 s; Public portfolio LCP ≤ 2.5 s. | Browser DevTools, Vitest timing, structured logs. |
| `NFR-02` | **AI Output Accuracy** | **70% – 85% (target ≥ 80%)** overall technical accuracy across an evaluation benchmark of **≥ 15 real GitHub repositories** (diverse stacks, with and without READMEs); **≥ 98%** Zod schema validity; **≤ 5%** hallucinated tech stack rate. | Automated evaluation script + human rubric scoring. |
| `NFR-03` | **Reliability & Resilience** | **≥ 99%** uptime during defense/trial period; **100%** graceful degradation under simulated LLM HTTP 429/outage via Tier 2/3 fallback. | UptimeRobot monitoring + chaos/mock failure tests. |
| `NFR-04` | **Security & Privacy** | Minimal GitHub OAuth scopes; HTTP-only SameSite cookies; **0** committed secrets; **0** Critical/High unresolved dependency vulnerabilities; strict Zod validation on all API inputs. | Gitleaks in CI, `pnpm audit`, code review. |
| `NFR-05` | **Usability** | First-time IT student completes login → repo analysis → CV PDF + `README.md` generation in **≤ 5 minutes** without external guidance; System Usability / Satisfaction ≥ 4.0 / 5.0 from **10–15 student testers**. | Post-deploy user trial survey. |
| `NFR-06` | **Maintainability & DevOps** | TypeScript `strict: true` (0 errors); ESLint 0 errors; Vitest line coverage **≥ 75%** on core backend services/agent/fallback modules; CI pipeline execution **≤ 5 minutes** per PR. | GitHub Actions CI logs & Vitest v8 coverage report. |
| `NFR-07` | **Portability & Compatibility** | 100% reproducible local environment via `docker compose up`; compatible with Chrome, Firefox, Edge, Safari (latest 2 versions); runs cleanly on Node 22/24 LTS Linux containers. | Docker build check in CI + cross-browser manual check. |

---

## 5. Data Model Summary (PostgreSQL)

The system uses **5 normalized core tables** managed via Prisma migrations:
1. **`users`**: `id`, `githubId` (unique), `username` (unique), `displayName`, `email`, `avatarUrl`, `headline`, `bio`, `socialLinksJson`, `createdAt`, `updatedAt`.
2. **`repositories`**: `id`, `userId` (FK), `githubRepoId` (unique per user), `name`, `fullName`, `description`, `htmlUrl`, `defaultBranch`, `lastCommitSha`, `primaryLanguage`, `languagesJson`, `stars`, `isFork`, `relevanceScore`, `pushedAt`, `syncedAt`.
3. **`repo_analyses`**: `id`, `repositoryId` (FK), `commitSha`, `providerUsed` (`GEMINI` | `GROQ` | `RULE_FALLBACK`), `resultJson` (`JSONB` validated by Zod), `promptTokens`, `completionTokens`, `latencyMs`, `status` (`COMPLETED` | `FAILED`), `createdAt`. *(Unique index on `(repositoryId, commitSha)` for Tier 1 caching).*
4. **`portfolios`**: `id`, `userId` (FK, unique), `slug` (unique), `theme` (`minimal-light` | `developer-dark`), `status` (`DRAFT` | `PUBLISHED`), `cvDataJson` (`JSONB` storing edited CV & project order), `publishedAt`, `updatedAt`.
5. **`readme_drafts`**: `id`, `repositoryId` (FK), `userId` (FK), `markdownContent` (`TEXT`), `sourceAnalysisId` (FK, nullable), `updatedAt`.

---

## 6. Expected Output Quality vs. Acceptance Benchmarks

To objectively evaluate product output quality against stakeholder expectations, the deployed system MUST meet the following release scorecard before final defense:

| Evaluation Dimension | Expected Quality Standard | Measurement Method | Minimum Pass Threshold |
| :--- | :--- | :--- | :---: |
| **Tech Stack Extraction Precision** | Correctly identifies frameworks/languages present in code without fabricating unused tools. | Compare Agent `techStack[]` against ground-truth manifests on 15 test repos. | **≥ 85% Precision** |
| **CV Project Bullet Quality** | Bullet points are concise, technically accurate, action-oriented, and immediately usable with minor edits. | Human rubric (1–5 scale across Relevance, Accuracy, Clarity) on 15 test repos. | **≥ 3.8 / 5.0 (76%)** |
| **`README.md` Completeness** | Valid GFM formatting, accurate setup steps, clean badges, zero broken syntax. | Markdown linter + manual checklist (5 required sections) on 15 test repos. | **≥ 80% Complete** |
| **ATS PDF Readability** | Clean 1-page layout, selectable text, no overlapping or truncated text. | `pdftotext` extraction test + visual inspection on 5 sample profiles. | **100% Pass** |
| **End-to-End Time Savings** | Dramatically faster than manual CV + README authoring (baseline 2–4 hrs). | Timed user trial with 10–15 IT students. | **≤ 5 min (≥ 90% time saved)** |
| **Coding Agent Engineering Quality** | Code produced via Spec-Driven DevOps workflow passes automated gates reliably. | GitHub Actions CI pass rate, ESLint errors, Vitest coverage, PR iteration count. | **Coverage ≥ 75%, 0 Lint/TS Errors** |
