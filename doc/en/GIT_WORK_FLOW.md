# DevOps GitFlow & Coding Agent Git Operating Rules
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `GIT-GITFOLIO-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Language** | English (`en` — Mandatory for all Git commits, branches, PRs, and CI workflows) |
| **Audience** | Coding Agents & Human Maintainers |
| **Related Documents** | [PROJECT_WORK_FLOW.md](./PROJECT_WORK_FLOW.md), [SRS.md](./SRS.md), [DIAGRAM.md](./DIAGRAM.md) |

---

## 1. Purpose & Core Principles
This specification enforces a deterministic **DevOps-adapted GitFlow** for **GitFolio AI**. Every Coding Agent operating on this repository MUST obey these rules without exception to guarantee:
1. Clean, atomic, auditable Git history in **English**.
2. Zero unverified code reaching `develop` or `main`.
3. Objective CI/CD telemetry for evaluating Coding Agent reliability (first-pass CI pass rate, rework count, test coverage).

---

## 2. Branching Strategy (DevOps GitFlow)

### 2.1 Permanent Protected Branches
| Branch | Environment | Direct Push | Merge Requirement | Auto-Deployment Trigger |
| :--- | :--- | :---: | :--- | :--- |
| `main` | **Production** | **FORBIDDEN** | PR from `develop` or `hotfix/*` + All CI checks GREEN + Human Approval | Deploys to Production (Vercel / Render) + runs `prisma migrate deploy` + SemVer tag (`vX.Y.Z`). |
| `develop` | **Staging / Integration** | **FORBIDDEN** | PR from `feature/*`, `fix/*`, `docs/*`, `chore/*` + All CI checks GREEN + Human Approval | Deploys to Staging / Preview URL for integration testing. |

### 2.2 Short-Lived Working Branches
All working branches MUST branch from `develop` (except `hotfix/*`, which branches from `main`) and follow strict lowercase `kebab-case`:

| Prefix | Base Branch | Merge Target | Naming Pattern | Example |
| :--- | :--- | :--- | :--- | :--- |
| `feature/` | `develop` | `develop` | `feature/<fr-or-issue>-<short-slug>` | `feature/fr03-repo-analyzer-agent` |
| `fix/` | `develop` | `develop` | `fix/<issue-id>-<short-slug>` | `fix/18-handle-empty-repo-tree` |
| `hotfix/` | `main` | `main` **and** `develop` | `hotfix/<short-slug>` | `hotfix/oauth-callback-redirect` |
| `docs/` | `develop` | `develop` | `docs/<short-slug>` | `docs/update-srs-metrics` |
| `chore/` | `develop` | `develop` | `chore/<short-slug>` | `chore/setup-github-actions-ci` |
| `refactor/` | `develop` | `develop` | `refactor/<short-slug>` | `refactor/extract-fallback-parser` |

**Branch Lifecycle Limits:**
* Keep each branch focused on **1 single task/FR sub-unit** (recommended diff size: **≤ 400 net lines** per PR, excluding lockfiles and generated Prisma migrations).
* Delete working branches automatically upon Squash-and-Merge into `develop`.

---

## 3. Commit Message Convention (English Only — Conventional Commits 1.0.0)

Every commit MUST be written in **imperative present-tense English** matching this exact structure:

```text
<type>(<scope>): <concise imperative summary in English, max 72 chars>

[optional body: explain WHY and key technical constraints, wrapped at 72 chars]

[optional footer: Refs: #12 | Closes: #12 | Agent-Attempt: 1]
```

### 3.1 Allowed `<type>` Values
| Type | When to Use |
| :--- | :--- |
| `feat` | A new functional requirement (`FR-01`–`FR-08`) or user-visible capability. |
| `fix` | A bug fix or defect resolution. |
| `refactor` | Code restructuring without altering external behavior. |
| `test` | Adding or updating Vitest unit/integration tests or AI eval benchmarks. |
| `docs` | Documentation updates (`doc/`, `README.md`, `AGENTS.md`). |
| `ci` | GitHub Actions workflows, CI/CD scripts, or quality gate rules. |
| `build` | `Dockerfile`, `docker-compose.yml`, `package.json`, or dependency updates. |
| `chore` | Tooling configuration (ESLint, Prettier, Prisma config) with no production logic change. |
| `perf` | Performance or token-usage optimization (e.g., SHA caching, file truncation). |
| `style` | Non-functional formatting or CSS polish with no logic change. |

### 3.2 Allowed `<scope>` Values
`auth` | `github` | `agent` | `fallback` | `cv` | `readme` | `portfolio` | `db` | `ui` | `health` | `ci` | `docker` | `docs`

### 3.3 Valid vs. Invalid Commit Examples
* **VALID:**
  * `feat(agent): implement bounded tool-calling analyzer with zod validation`
  * `feat(fallback): add groq tier-2 and rule-based tier-3 resilience`
  * `fix(github): filter empty repositories before relevance scoring`
  * `test(agent): add 15-repo accuracy benchmark and schema validation suite`
  * `ci(docker): add multi-stage node 22 alpine build check in github actions`
* **INVALID (REJECTED):**
  * `update code` *(missing type/scope, vague)*
  * `feat: thêm tính năng tạo CV` *(non-English — forbidden)*
  * `feat(cv,readme,auth): build whole app` *(non-atomic, mixes unrelated scopes)*
  * `WIP` or `fix bug` *(forbidden on pushed branches)*

---

## 4. Mandatory Git Rules for Coding Agents

Coding Agents MUST execute and obey the following hard rules before every commit and push:

1. **NEVER commit or push directly to `main` or `develop`.** Always verify active branch via `git branch --show-current` before editing files.
2. **NEVER execute destructive Git commands** (`git push --force`, `git reset --hard` on shared branches, `git branch -D main`).
3. **NEVER commit secrets or local artifacts.** Verify `.env`, `.env.local`, API keys, OAuth secrets, `node_modules/`, and `.next/` are ignored in `.gitignore`.
4. **Enforce Atomic Commits:** Each commit must represent one logical, compilable step (e.g., commit Prisma schema migration separately from UI component implementation).
5. **Mandatory Local Pre-Commit Quality Gate:** Before staging and committing, the Coding Agent MUST run and confirm exit code `0` for:
   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   ```
6. **Sync Before Opening PR:** Rebase or merge latest `origin/develop` into the feature branch before opening a PR to resolve conflicts early.
7. **Never Bypass Hooks:** Using `--no-verify` to skip pre-commit checks or linters is strictly prohibited.

---

## 5. Pull Request Standard & CI Quality Gates

### 5.1 Required PR Description Template
Every PR targeting `develop` or `main` MUST include:

```markdown
## Summary
- Implements: <FR-XX / Issue #ID>
- Brief technical summary of changes (2–4 bullets).

## Verification Evidence
- [ ] `pnpm lint` passed (0 errors)
- [ ] `pnpm typecheck` passed (0 errors)
- [ ] `pnpm test` passed (Coverage: ___%)
- [ ] `docker build` verified (if Dockerfile/deps changed)

## Coding Agent Evaluation Metadata
- **Task Category:** UI / CRUD / GitHub API / AI Agent / Fallback / DevOps
- **Workflow Mode:** Spec-Driven (`SRS.md` + `DIAGRAM.md` + Rules) | Baseline
- **Prompt Iterations:** <number>
- **First-Pass CI Status:** PASS / FAIL (reason if FAIL)
```

### 5.2 Automated GitHub Actions Pipeline Mapping
| Git Event | Workflow File | Automated Checks Executed | Target Duration |
| :--- | :--- | :--- | :---: |
| `pull_request` → `develop` | `.github/workflows/ci.yml` | 1. `pnpm install --frozen-lockfile`<br>2. `pnpm lint` + `pnpm typecheck`<br>3. `pnpm test --coverage` (min ≥ 75% core)<br>4. `gitleaks` secret scan + `pnpm audit --audit-level=high`<br>5. `docker build --target runner .` | ≤ 5 min |
| `push` → `develop` | `.github/workflows/cd-staging.yml` | Deploy Staging preview + run `prisma migrate deploy` (staging DB) + smoke test `/api/health`. | ≤ 4 min |
| `push` → `main` | `.github/workflows/cd-prod.yml` | Re-verify build + `prisma migrate deploy` (prod DB) + deploy Production + verify `/api/health` (`200 OK`). | ≤ 4 min |

---

## 6. Release Tagging & Rollback Procedure

### 6.1 Semantic Versioning (`SemVer`)
* `v0.1.0`: Foundation (Next.js + Docker + Prisma + GitHub OAuth + CI pipeline).
* `v0.5.0`: Core Backend & AI Agent (GitHub sync + Tool-calling Analyzer + 3-tier Fallback).
* `v0.9.0`: Feature Complete MVP (CV PDF + `README.md` Generator + Public Portfolio).
* `v1.0.0`: Production Release (All NFR benchmarks passed, deployed, user-tested).

### 6.2 Rollback Strategy
If `/api/health` returns non-200 or Sentry reports critical errors after merging to `main`:
1. Revert the merge commit via `git revert -m 1 <merge_commit_sha>` on a `hotfix/revert-<slug>` branch (never force-reset `main`).
2. Trigger immediate rollback to the previous immutable deployment/Docker image on Vercel or Render.
3. Log root cause in the incident record before attempting re-deployment.
