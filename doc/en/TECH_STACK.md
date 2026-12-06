# Technology Stack, Libraries & Dependencies Specification
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `TECH-GITFOLIO-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Target Environment** | Local: Arch Linux x86_64 (Dell Latitude 5320, i5-11th, 16GB RAM, Iris Xe, Docker 29.x) \| CI/Prod: Node 22/24 LTS Alpine Linux |
| **Language** | English (`en`) |
| **Related Documents** | [SRS.md](./SRS.md), [DIAGRAM.md](./DIAGRAM.md), [GIT_WORK_FLOW.md](./GIT_WORK_FLOW.md) |

---

## 1. Core Languages, Runtime & Full-Stack Framework

| Name | Brief Explanation | Source | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Node.js (v22/v24 LTS in CI/Docker)** | Event-driven JavaScript/TypeScript server runtime built on V8. | https://nodejs.org | Executes the Next.js backend server, API routes, AI Agent orchestrator, Vitest suite, and build pipeline. |
| **TypeScript (`^5.x`, `strict: true`)** | Statically typed superset of JavaScript that compiles to clean JS. | https://www.typescriptlang.org | Enforces compile-time type safety across FE, BE, Prisma models, and Zod schemas; dramatically reduces Coding Agent hallucination errors. |
| **Next.js (App Router, `^15.x`)** | Full-stack React framework supporting SSR, Server Components, and API Route Handlers. | https://nextjs.org | Serves both Frontend UI (Dashboard, Editor, SSR public `/u/[username]` portfolio) and Backend REST APIs in a single Modular Monolith codebase. |
| **React (`^19.x`)** | Component-based library for declarative user interfaces. | https://react.dev | Powers interactive split-screen CV/Portfolio/README editors and reusable portfolio theme templates. |
| **pnpm (`^12.x` / Corepack)** | Fast, disk-efficient Node.js package manager with strict `node_modules` resolution. | https://pnpm.io | Manages project dependencies deterministically via `pnpm-lock.yaml` in local Arch Linux, Docker, and GitHub Actions CI. |

---

## 2. Frontend UI, Markdown Preview & PDF Export Dependencies

| Name | Brief Explanation | Source | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Tailwind CSS (`^4.x` / `^3.4+`)** | Utility-first CSS framework compiled at build time. | https://tailwindcss.com | Rapidly styles the Dashboard, Live Editor, responsive public portfolio themes (`minimal-light`, `developer-dark`), and print layouts. |
| **shadcn/ui (Radix UI primitives)** | Accessible, unstyled-to-Tailwind React UI components copied directly into source code. | https://ui.shadcn.com | Provides production-grade Forms, Dialogs, Tabs, Cards, Badges, and Toasts without bloated third-party CSS overrides. |
| **Lucide React** | Lightweight, tree-shakeable SVG icon library for React. | https://lucide.dev | Renders clean UI icons across navigation, repo cards, portfolio badges, and editor actions. |
| **react-markdown + remark-gfm** | React Markdown renderer with GitHub Flavored Markdown (tables, task lists, strikethrough) plugin. | https://github.com/remarkjs/react-markdown | Powers the right-pane live GFM preview inside the `README.md` Generator (`FR-06`). |
| **`@react-pdf/renderer`** | React-based declarative PDF document generator running without a headless browser. | https://react-pdf.org | Generates clean, text-selectable, 1-page ATS-friendly CV PDFs (`FR-05`) within ≤ 3s and ≤ 500 KB on free-tier hosting (zero Chromium RAM overhead). |

---

## 3. Backend Services, Authentication, Database & Validation

| Name | Brief Explanation | Source | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **PostgreSQL (`16-alpine`)** | Open-source relational database with native `JSONB` indexing and ACID compliance. | https://www.postgresql.org | Persists `users`, `repositories`, `repo_analyses`, `portfolios`, and `readme_drafts` with commit-SHA cache indexing. |
| **Prisma ORM (`^6.x`)** | Type-safe TypeScript ORM with declarative schema and automated SQL migration CLI. | https://www.prisma.io | Generates strictly typed DB client queries and executes deterministic `prisma migrate deploy` steps in CD pipelines. |
| **Auth.js (NextAuth v5)** | Authentication framework built for Next.js App Router with OAuth 2.0 providers. | https://authjs.dev | Handles GitHub OAuth sign-in (`FR-01`), secure HTTP-only session cookies, and route protection middleware. |
| **Octokit (`@octokit/rest`)** | Official GitHub REST API SDK with pagination, typed responses, and rate-limit headers. | https://github.com/octokit/octokit.js | Fetches user repositories, filtered directory trees, manifest files (`package.json`, `README.md`), languages, and recent commits (`FR-02`, `FR-03`). |
| **Zod (`^3.x`)** | TypeScript-first schema declaration and runtime validation library. | https://zod.dev | Validates all incoming API payloads, environment variables, and strictly enforces AI Agent JSON output structure (`FR-03`, `NFR-04`). |

---

## 4. AI Agent Orchestration & Cloud LLM Providers

| Name | Brief Explanation | Source | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Vercel AI SDK (`ai`)** | Unified TypeScript SDK for multi-provider LLM calls, multi-step tool calling, and structured object generation. | https://sdk.vercel.ai | Orchestrates the Repo Analyzer AI Agent (`FR-03`) with bounded tool calls (`maxSteps`), Zod schema validation, token telemetry, and 1-line provider fallback. |
| **`@ai-sdk/google` (Gemini API)** | Official Vercel AI SDK adapter for Google Gemini Cloud models (e.g., Gemini Flash). | https://ai.google.dev | Primary Cloud LLM provider offering strong tool-calling/JSON accuracy (80–90%) and generous free tier with zero local GPU load. |
| **`@ai-sdk/groq` (Groq API)** | Official Vercel AI SDK adapter for ultra-fast Groq LPU inference (e.g., Llama 3.3 70B). | https://console.groq.com | Tier-2 fallback LLM provider triggered automatically on primary `429`/timeout errors (`FR-04`). |

---

## 5. Testing, Code Quality & Security Verification (Coding Agent Evaluation)

| Name | Brief Explanation | Source | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Vitest (`+ @vitest/coverage-v8`)** | Next-generation TypeScript unit & integration test runner compatible with ESM/Next.js. | https://vitest.dev | Runs unit/integration tests for services, fallback engine, and Zod validators; measures `% Coverage` (target ≥ 75%) and executes the 15-repo AI accuracy benchmark. |
| **ESLint (`+ eslint-config-next`)** | Pluggable static code analyzer for JavaScript/TypeScript and Next.js rules. | https://eslint.org | Enforces zero lint errors in CI quality gates and quantitatively measures Coding Agent code hygiene. |
| **Prettier** | Opinionated automatic code formatter. | https://prettier.io | Maintains uniform formatting across human and Coding Agent commits to minimize noisy diffs. |
| **Gitleaks** | Fast static secret scanner for Git repositories and CI pipelines. | https://github.com/gitleaks/gitleaks | Prevents accidental commits of GitHub OAuth secrets, DB URLs, or LLM API keys (`NFR-04`). |

---

## 6. DevOps, Containerization, Cloud Hosting & Observability

| Name | Brief Explanation | Source | Purpose in Project |
| :--- | :--- | :--- | :--- |
| **Git & GitHub** | Distributed version control system and collaborative PR/issue platform. | https://github.com | Enforces GitFlow branching, protected branches, Pull Request reviews, and audit trails for Coding Agent evaluation. |
| **Docker & Docker Compose** | Containerization runtime and multi-container orchestration tool. | https://www.docker.com | Runs identical local PostgreSQL + App environments on Arch Linux and verifies reproducible production container builds in CI. |
| **GitHub Actions** | Event-driven CI/CD automation platform integrated into GitHub repositories. | https://github.com/features/actions | Runs automated CI quality gates (Lint → Typecheck → Vitest → Gitleaks → Docker Build) on every PR and automates CD deployments. |
| **Neon (Serverless PostgreSQL)** | Managed serverless PostgreSQL cloud platform with free tier and branching. | https://neon.tech | Hosts the production and staging PostgreSQL databases with automated TLS connections. |
| **Vercel** *(or Render / Railway)* | Managed cloud PaaS with automated Git deployment, HTTPS, and PR preview URLs. | https://vercel.com (or https://render.com) | Hosts the deployed public application (`FR-07`); Render/Railway optional if deploying directly from GHCR Docker images. |
| **Sentry** | Application error tracking and performance monitoring platform (free tier). | https://sentry.io | Captures unhandled runtime exceptions on production (`FR-08`) with stack traces and request context. |
| **UptimeRobot** | External HTTP uptime monitoring and alerting service (free tier). | https://uptimerobot.com | Pings `GET /api/health` every 5 minutes to verify ≥ 99% uptime (`NFR-03`). |

---

## 7. Top 5 Critical Technologies Evaluation

### 7.1 Weighted Scoring Methodology
All listed technologies were evaluated on a **10-point scale** across 4 weighted criteria tailored to this capstone's constraints (15-day timeline, no local GPU, 70–85% AI accuracy target, DevOps evaluation):
* **Architectural Impact (30%):** Core structural importance to the system.
* **15-Day Delivery Velocity (25%):** Speed of development and Coding Agent code-generation reliability.
* **Output Quality & Accuracy (25%):** Direct impact on CV/README/Portfolio fidelity and resilience.
* **DevOps & Production Readiness (20%):** Testability, reproducibility, and zero-cost deployability.

### 7.2 Top 5 Ranking Matrix

| Rank | Technology | Arch. Impact (30%) | Delivery Velocity (25%) | Output Quality (25%) | DevOps Readiness (20%) | **Weighted Score** |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | **Next.js (App Router + TypeScript on Node.js)** | 9.8 | 9.6 | 9.0 | 9.5 | **9.49 / 10** |
| **2** | **Vercel AI SDK (`ai`) + Gemini/Groq Cloud APIs** | 9.5 | 9.2 | 9.8 | 8.8 | **9.36 / 10** |
| **3** | **PostgreSQL + Prisma ORM** | 9.2 | 9.0 | 8.8 | 9.4 | **9.09 / 10** |
| **4** | **Docker + GitHub Actions (CI/CD Quality Gates)** | 8.5 | 8.4 | 9.0 | 9.9 | **8.88 / 10** |
| **5** | **Octokit (`@octokit/rest`) + Zod Validation** | 9.0 | 8.8 | 9.4 | 8.0 | **8.85 / 10** |

### 7.3 Justification for Top 5 Selection
1. **#1 — Next.js (App Router + TypeScript on Node.js) [`9.49/10`]:** Eliminates the overhead of maintaining separate frontend and backend repositories, CORS configurations, and dual deployments within a 15-day window. Its TypeScript ecosystem is the highest-accuracy target language for modern Coding Agents and natively delivers SSR for public `/u/[username]` pages.
2. **#2 — Vercel AI SDK + Gemini/Groq Cloud APIs [`9.36/10`]:** Solves the hardware bottleneck (no dedicated GPU on Dell Latitude 5320) while directly enabling the core product value. Multi-step tool calling, Zod structured output, and seamless Gemini → Groq provider switching make achieving 70–85% accuracy and quota resilience straightforward.
3. **#3 — PostgreSQL + Prisma ORM [`9.09/10`]:** Provides both relational integrity (`users` → `repositories` → `portfolios`) and flexible `JSONB` storage for AI analysis payloads. Commit-SHA unique indexing enables Tier-1 caching (saving >80% of LLM tokens), while Prisma's typed client and `migrate deploy` integrate cleanly into automated CD pipelines.
4. **#4 — Docker + GitHub Actions [`8.88/10`]:** Forms the backbone of the DevOps practice and Coding Agent evaluation methodology. Every PR automatically verifies Lint, TypeScript, Vitest coverage, Gitleaks security, and Docker build integrity—producing objective quantitative evidence rather than subjective claims.
5. **#5 — Octokit + Zod [`8.85/10`]:** Octokit guarantees reliable, rate-limit-aware ingestion of GitHub source truth (trees, manifests, languages, commits), while Zod acts as the strict contract boundary preventing both malformed user input and hallucinated AI JSON structures from corrupting downstream CV, Portfolio, or `README.md` renders.
