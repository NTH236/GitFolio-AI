import { z } from "zod";

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalNonEmptyString = z.preprocess(emptyToUndefined, z.string().min(1).optional());
const optionalUrlString = z.preprocess(emptyToUndefined, z.string().url().optional());

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: optionalNonEmptyString,
  AUTH_SECRET: optionalNonEmptyString,
  AUTH_GITHUB_ID: optionalNonEmptyString,
  AUTH_GITHUB_SECRET: optionalNonEmptyString,
  GOOGLE_GENERATIVE_AI_API_KEY: optionalNonEmptyString,
  GROQ_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL_ID: optionalNonEmptyString,
  GROQ_MODEL_ID: optionalNonEmptyString,
  NEXT_PUBLIC_APP_URL: optionalUrlString,
  SENTRY_DSN: optionalUrlString,
  SENTRY_ENVIRONMENT: optionalNonEmptyString,
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function requireEnv<K extends keyof Env>(
  key: K,
  source: Record<string, string | undefined> = process.env
): NonNullable<Env[K]> {
  const parsed = source === process.env ? getEnv() : parseEnv(source);
  const value = parsed[key];
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return value as NonNullable<Env[K]>;
}

