# Future Extensions & Post-MVP Roadmap
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `EXT-GITFOLIO-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Scope Boundary** | Post-MVP (`v1.1.0+`, scheduled after `2026-12-20`) |
| **Language** | English (`en`) |
| **Parent Document** | [SRS.md](./SRS.md) |

---

## 1. Purpose
This document isolates planned **post-MVP features** outside the `v1.0.0` 15-day delivery boundary. Keeping these items separate from [`SRS.md`](./SRS.md) prevents scope creep and prevents Coding Agents from implementing unapproved features during MVP sprints, while demonstrating clear architectural extensibility during capstone evaluation.

---

## 2. Phase 2 Extensions (`v1.1.0` — High-Value Career & GitHub Automation)

| Feature ID | Feature Name | Description & Value Added | Estimated Effort | Architectural Impact |
| :--- | :--- | :--- | :---: | :--- |
| `EXT-01` | **Job Description (JD) Tailoring & ATS Fit Score** | User pastes a target JD; an AI Agent scores skill alignment (0–100%), reorders portfolio projects by relevance, and suggests tailored CV bullet rewrites matching JD keywords. | 4–5 days | Adds `jd_tailoring_sessions` table + 1 new Agent prompt workflow. |
| `EXT-02` | **One-Click GitHub PR for `README.md`** | Instead of manual download/copy, users opt into write scope (`public_repo`) so the app creates a branch (`docs/update-readme-gitfolio`) and opens a Pull Request directly on GitHub. | 2–3 days | Extends Octokit service with Git blob/tree/PR APIs + incremental OAuth scope request. |
| `EXT-03` | **GitHub Profile `README.md` (`username/username`) Generator** | Generates a visually rich GitHub profile landing README with dynamic language stats, pinned project highlights, social badges, and contribution summary. | 2 days | Reuses existing `README.md` template engine with a profile-level template. |
| `EXT-04` | **Bilingual CV & README Localization (VI / EN)** | Toggle AI generation language between English and Vietnamese while preserving exact technical terms and grounded tech stacks. | 1–2 days | Adds `locale` parameter to Agent prompt & `readme_drafts` / `portfolios`. |

---

## 3. Phase 3 Extensions (`v2.0.0` — Scale, Analytics & Ecosystem)

| Feature ID | Feature Name | Description & Value Added | Estimated Effort | Architectural Impact |
| :--- | :--- | :--- | :---: | :--- |
| `EXT-05` | **Private Repository Analysis (Opt-In)** | Allows senior/junior engineers to analyze private repositories with strict zero-retention code-snippet policy and encrypted token storage. | 3–4 days | Requires encrypted OAuth token vault + stricter privacy controls & audit logs. |
| `EXT-06` | **Webhook-Driven Auto-Sync** | Installs a GitHub Webhook/App so pushing major commits automatically marks affected `repo_analyses` stale and optionally refreshes portfolio cards. | 3–4 days | Adds webhook signature verifier (`/api/webhooks/github`) + async background queue. |
| `EXT-07` | **Portfolio Analytics & Recruiter Insights** | Privacy-friendly tracking of `/u/[username]` page views, referrer domains, top-clicked repositories, and CV PDF download counts. | 2–3 days | Adds `portfolio_events` table + lightweight dashboard chart widgets. |
| `EXT-08` | **Additional Themes & Custom Domains** | Adds 3–5 specialized templates (*Terminal CLI*, *Academic Research*, *Creative Grid*) plus CNAME custom domain binding. | 4–5 days | Extends Next.js middleware for host-based routing + theme registry. |

---

## 4. Guardrail for Coding Agents
> **STRICT INSTRUCTION:** Coding Agents executing tasks for `v1.0.0` **MUST NOT** create database tables, API endpoints, OAuth scopes, or UI components belonging to `EXT-01` through `EXT-08` unless explicitly promoted into `SRS.md` by a human maintainer.
