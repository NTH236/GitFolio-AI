# Deployment & Observability Runbook
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `RUNBOOK-GITFOLIO-EN-001` |
| **Version** | `1.1.1` *(Updated `2026-12-28`: separated shallow Liveness `/api/live` vs. deep Readiness `/api/health`)* |
| **Created Date** | `2026-12-09` |
| **Related Requirements** | `FR-08`, `NFR-03`, `NFR-04`, `NFR-07` |
| **Related Workflows** | `.github/workflows/ci.yml`, `.github/workflows/cd-staging.yml`, `.github/workflows/cd-prod.yml` |

---

## 1. Staging vs. Production Environment Matrix (12-Factor Parity)

Both Staging and Production run the identical multi-stage `Dockerfile` (`node:24-alpine`, Next.js `output: "standalone"`) on **Render Docker Web Services (Oregon — US West)** to guarantee 12-Factor runtime parity and avoid Gemini API geographic restrictions encountered in Singapore.

| Dimension | Staging (`develop`) | Production (`main`) |
| :--- | :--- | :--- |
| **Git Branch Trigger** | `push` → `develop` (`.github/workflows/cd-staging.yml`) | `push` → `main` (`.github/workflows/cd-prod.yml`) |
| **GitHub Actions Environment** | `staging` | `production` *(recommended: enable Required Reviewers)* |
| **Compute Runtime** | Render Docker Web Service (`Oregon / US West`, `develop` auto-deploy OFF; triggered by deploy hook) | Separate Render Docker Web Service (`Oregon / US West`, `main` auto-deploy OFF; triggered by deploy hook) |
| **Database** | Neon PostgreSQL 16 (Staging branch/database, TLS 1.3) | Separate Neon PostgreSQL 16 (Production project/branch, TLS 1.3) |
| **GitHub OAuth App** | Dedicated Staging OAuth App (`https://<staging-host>/api/auth/callback/github`) | Dedicated Production OAuth App (`https://<prod-host>/api/auth/callback/github`) |
| **Sentry Error Tracking** | Same Sentry project, `SENTRY_ENVIRONMENT="staging"` | Same Sentry project, `SENTRY_ENVIRONMENT="production"` |
| **Uptime & Liveness Monitoring** | Render Health Check Path: `GET /api/live` (zero DB queries) | **Render Health Check Path** + **UptimeRobot** HTTP(S)/Keyword monitor: `GET https://<prod-host>/api/live` every **5 minutes** (keyword `"status":"alive"`, zero DB queries so Neon Serverless DB auto-suspends cleanly) |

---

## 2. Required Secrets & Runtime Configuration

### 2.1 GitHub Actions Environment Secrets
Configure secrets separately under **GitHub Repository Settings → Environments**:

| GitHub Environment | Secret Name | Purpose |
| :--- | :--- | :--- |
| `staging` | `STAGING_DATABASE_URL` | Direct Neon PostgreSQL Staging connection string for `pnpm prisma migrate deploy` |
| `staging` | `RENDER_STAGING_DEPLOY_HOOK_URL` | Render Staging Deploy Hook URL triggered strictly **after** migrations succeed |
| `staging` | `STAGING_HEALTHCHECK_URL` | `https://<staging-host>/api/health` polled for `status=ok`, `db=up`, and `commit == GITHUB_SHA` |
| `production` | `PROD_DATABASE_URL` | Direct Neon PostgreSQL Production connection string for `pnpm prisma migrate deploy` |
| `production` | `RENDER_PROD_DEPLOY_HOOK_URL` | Render Production Deploy Hook URL triggered strictly **after** migrations succeed |
| `production` | `PROD_HEALTHCHECK_URL` | `https://<prod-host>/api/health` polled for `status=ok`, `db=up`, `commit == GITHUB_SHA`, and latency check (`<= 300ms` warning threshold) |

### 2.2 Render Web Service Runtime Environment Variables
Configure on each Render service (never commit secrets to Git; see `.env.example` for full schema):
- `NODE_ENV="production"`
- `DATABASE_URL` (pooled Neon TLS connection string for the matching environment)
- `AUTH_SECRET` (distinct 32+ byte random secret per environment; `openssl rand -base64 32`)
- `AUTH_URL` / `NEXT_PUBLIC_APP_URL` (`https://<staging-host>` or `https://<prod-host>`)
- `AUTH_TRUST_HOST="true"`
- `AUTH_GITHUB_ID` & `AUTH_GITHUB_SECRET` (distinct GitHub OAuth App per environment)
- `GOOGLE_GENERATIVE_AI_API_KEY` & `GROQ_API_KEY` (plus optional `GEMINI_MODEL_ID` / `GROQ_MODEL_ID` overrides)
- `SENTRY_DSN` (Sentry v7 project DSN) & `SENTRY_ENVIRONMENT` (`"staging"` or `"production"`)

---

## 3. Observability Setup (Sentry & UptimeRobot)

### 3.1 Zero-Dependency Sentry Ingestion (`src/lib/sentry.ts`)
- Unhandled Next.js server/SSR/route/action errors are forwarded automatically by `src/instrumentation.ts` (`onRequestError`), and structured `logger.error(...)` calls forward non-blocking events via Sentry Envelope v7 (`POST /api/<projectId>/envelope/`).
- Request headers (`cookie`, `authorization`, `x-api-key`), query parameters, database passwords, and provider API keys are stripped before transmission.
- **No public HTTP trigger route exists** (prevents external DoS/quota exhaustion). To verify live Sentry ingestion from an operator shell:
  ```bash
  SENTRY_DSN="<your-dsn>" SENTRY_ENVIRONMENT="production" pnpm tsx scripts/verify-sentry.ts
  ```
  Confirm exit code `0`, record the printed `event_id`, and verify the tagged event (`verification: task-08`) appears in Sentry under the expected `environment`.

### 3.2 Liveness vs. Deep Readiness Separation & UptimeRobot Monitor (`v1.1.1` SRE / FinOps Standard)
To preserve Neon Serverless PostgreSQL's 5-minute auto-suspend (`100 CU-hrs/month` Free Tier) and prevent cascading container restart crash-loops during transient external DB outages, liveness and deep DB readiness are strictly separated:

- **Shallow Liveness Probe (`GET /api/live` — zero DB queries):**
  - Configure **Render → Settings → Health Check Path** to `/api/live` (polled every `5 s` by Render).
  - Configure **UptimeRobot** Keyword/HTTP(S) monitor targeting `https://<prod-host>/api/live` every **5 minutes**, timeout **15 seconds**, expected keyword `"status":"alive"` (HTTP `200`).
  - Keeps Render warm `24/7` while allowing Neon PostgreSQL to auto-suspend after 5 minutes of real user inactivity (reducing compute burn by `> 90%`).
- **Deep Readiness / DB Health Probe (`GET /api/health` — executes `SELECT 1`):**
  - Used strictly by **GitHub Actions CD** (`cd-staging.yml` / `cd-prod.yml`, `PROD_HEALTHCHECK_URL` / `STAGING_HEALTHCHECK_URL`) once per deployment and for manual operator diagnostics (`<= 300 ms` warm latency target, `FR-08`).
- Configure alert contacts (email/webhook) in UptimeRobot to track **`>= 99%` uptime** (`NFR-03`); DB runtime failures on live user traffic are captured automatically by Sentry (`src/lib/sentry.ts`).

---

## 4. Production Promotion Procedure (`develop` → `main` → `v1.0.0-rc1`)

1. **Confirm Staging Health:**
   - Verify the latest `CD Staging (Render Docker)` workflow run on `develop` succeeded.
   - Smoke-test Staging `GET /api/health` (`200 OK`, `"status":"ok"`, `"db":"up"`).
2. **Open Release Pull Request (`develop` → `main`):**
   - Create a PR from `develop` into `main` summarizing included tasks and migrations.
   - Wait for the mandatory CI gate **`Lint, Typecheck, Tests, Security & Docker Build`** to pass completely.
3. **Merge & Monitor Production CD:**
   - Merge the approved PR into `main` (regular merge commit preserving GitFlow history).
   - GitHub Actions automatically triggers `.github/workflows/cd-prod.yml`:
     1. Validates `PROD_DATABASE_URL`, `RENDER_PROD_DEPLOY_HOOK_URL`, and `PROD_HEALTHCHECK_URL`.
     2. Executes `pnpm prisma migrate deploy` against Neon Production PostgreSQL.
     3. Invokes the Render Production deploy hook.
     4. Polls `PROD_HEALTHCHECK_URL` until the exact `GITHUB_SHA` responds `200 OK` with `status=ok` and `db=up`.
4. **Live Production E2E Verification & Tagging:**
   - Verify `curl -fsS https://<prod-host>/api/health | jq .` responds in `<= 300 ms` (warm).
   - Complete a live walkthrough: GitHub OAuth sign-in → Sync Repos → AI Analysis → ATS PDF Export → README Studio → Publish `/u/<username>` → Incognito verify `200` + public CV PDF download.
   - Verify Sentry CLI smoke test (`scripts/verify-sentry.ts`) and UptimeRobot monitor status `UP`.
   - Create annotated release tag on `main`:
     ```bash
     git checkout main && git pull --ff-only origin main
     git tag -a v1.0.0-rc1 -m "Release candidate v1.0.0-rc1: Production CD, Sentry & UptimeRobot observability"
     git push origin v1.0.0-rc1
     ```

---

## 5. Rollback Procedure

### 5.1 Application Container Rollback (Render — `< 2 minutes`)
1. Open the **Render Production Web Service → Events / Deploys** tab.
2. Locate the last known healthy deploy commit and click **Rollback to this deploy** (re-serves the previously built immutable Docker image immediately without rebuilding).
3. Confirm `GET https://<prod-host>/api/health` returns `200 OK` (`status=ok`, `db=up`) with the previous commit SHA.
4. Revert the offending PR on `develop` via `git revert` + PR before promoting again.

### 5.2 Database Migration Policy (Forward-Fix Only)
- Because `prisma migrate deploy` runs strictly **before** container rollout, schema changes must remain backward-compatible with the prior release (expand-and-contract pattern).
- **Never** run destructive `prisma migrate reset` or manual `DROP TABLE` against Neon Production.
- If a migration introduces a defect:
  1. Roll back the Render application container first (if compatible).
  2. Author a new **forward-fix Prisma migration** (`prisma/migrations/<timestamp>_fix_...`) on a `fix/*` branch, verify on Staging, and promote cleanly through `cd-prod.yml`.
  3. For catastrophic data corruption only, restore via Neon's Point-in-Time Restore (PITR) to a new branch, verify data integrity, and update `PROD_DATABASE_URL` / `DATABASE_URL`.

