import { afterEach, describe, expect, it } from "vitest";
import { getEnv, parseEnv, requireEnv, resetEnvCache } from "@/lib/env";

describe("Environment Zod schema", () => {
  afterEach(() => {
    resetEnvCache();
  });

  it("allows optional runtime secrets to be omitted or empty during build and accepts SENTRY_ENVIRONMENT", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      SENTRY_DSN: "",
      SENTRY_ENVIRONMENT: "staging",
      NEXT_PUBLIC_APP_URL: "https://gitfolio.example.com",
    });

    expect(parsed.NODE_ENV).toBe("production");
    expect(parsed.SENTRY_DSN).toBeUndefined();
    expect(parsed.SENTRY_ENVIRONMENT).toBe("staging");
    expect(parsed.NEXT_PUBLIC_APP_URL).toBe("https://gitfolio.example.com");
  });

  it("rejects malformed URLs in environment configuration", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "development",
        NEXT_PUBLIC_APP_URL: "not-a-valid-url",
      })
    ).toThrow(/Invalid environment configuration/);
  });

  it("enforces required variables via requireEnv and caches getEnv", () => {
    const cached = getEnv();
    expect(getEnv()).toBe(cached);

    expect(
      requireEnv("DATABASE_URL", {
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/gitfolio",
      })
    ).toBe("postgresql://postgres:postgres@localhost:5432/gitfolio");

    expect(() => requireEnv("AUTH_SECRET", {})).toThrow(
      /Missing required environment variable: AUTH_SECRET/
    );
  });
});

