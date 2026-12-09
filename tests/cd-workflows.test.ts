import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function readWorkflow(filename: string): string {
  return readFileSync(path.join(ROOT, ".github/workflows", filename), "utf8");
}

describe("CI & CD GitHub Actions workflow structural invariants", () => {
  it("keeps CI quality gate job name intact for branch protection", () => {
    const ci = readWorkflow("ci.yml");
    expect(ci).toContain("name: Lint, Typecheck, Tests, Security & Docker Build");
    expect(ci).toContain("pnpm test:coverage");
    expect(ci).toContain("pnpm audit --audit-level=high");
    expect(ci).toContain("docker build --target runner");
  });

  it("enforces Production CD invariants (main trigger, production env, migrate before deploy, SHA + latency check)", () => {
    const prod = readWorkflow("cd-prod.yml");

    expect(prod).toContain("name: CD Production (Render Docker)");
    expect(prod).toMatch(/branches:\s*\n\s*-\s*main/);
    expect(prod).toContain("workflow_dispatch:");
    expect(prod).toContain("group: cd-production");
    expect(prod).toContain("cancel-in-progress: false");
    expect(prod).toMatch(/permissions:\s*\n\s*contents:\s*read/);
    expect(prod).toContain("environment: production");
    expect(prod).toContain('node-version: "24"');

    // Required secrets validation
    expect(prod).toContain("PROD_DATABASE_URL");
    expect(prod).toContain("RENDER_PROD_DEPLOY_HOOK_URL");
    expect(prod).toContain("PROD_HEALTHCHECK_URL");

    // Migration MUST execute strictly before triggering Render deploy hook
    const migrateIdx = prod.indexOf("pnpm prisma migrate deploy");
    const hookIdx = prod.indexOf('--request POST "$RENDER_PROD_DEPLOY_HOOK_URL"');
    const healthIdx = prod.lastIndexOf('"$PROD_HEALTHCHECK_URL"');
    expect(migrateIdx).toBeGreaterThan(-1);
    expect(hookIdx).toBeGreaterThan(migrateIdx);
    expect(healthIdx).toBeGreaterThan(hookIdx);

    // Health smoke test verifies status=ok, db=up, GITHUB_SHA match, and 300ms warning
    expect(prod).toContain('"$status" = "ok"');
    expect(prod).toContain('"$db_status" = "up"');
    expect(prod).toContain("${GITHUB_SHA}");
    expect(prod).toContain("::warning::");
    expect(prod).toContain("-gt 300");

    // Worst-case poll budget (20s + 40*(20s+15s) = 1420s) MUST fit inside job timeout (BUG-08-03)
    const timeoutMatch = /timeout-minutes:\s*(\d+)/.exec(prod);
    expect(timeoutMatch).not.toBeNull();
    const jobTimeoutSeconds = Number(timeoutMatch![1]) * 60;
    const worstCasePollSeconds = 20 + 40 * (20 + 15);
    expect(jobTimeoutSeconds).toBeGreaterThan(worstCasePollSeconds);
  });

  it("preserves Staging CD invariants (develop trigger, staging env, migrate before deploy, SHA check)", () => {
    const staging = readWorkflow("cd-staging.yml");

    expect(staging).toContain("name: CD Staging (Render Docker)");
    expect(staging).toMatch(/branches:\s*\n\s*-\s*develop/);
    expect(staging).toContain("environment: staging");
    expect(staging).toMatch(/permissions:\s*\n\s*contents:\s*read/);

    const migrateIdx = staging.indexOf("pnpm prisma migrate deploy");
    const hookIdx = staging.indexOf('--request POST "$RENDER_STAGING_DEPLOY_HOOK_URL"');
    const healthIdx = staging.lastIndexOf('"$STAGING_HEALTHCHECK_URL"');
    expect(migrateIdx).toBeGreaterThan(-1);
    expect(hookIdx).toBeGreaterThan(migrateIdx);
    expect(healthIdx).toBeGreaterThan(hookIdx);
    expect(staging).toContain("${GITHUB_SHA}");
  });
});

