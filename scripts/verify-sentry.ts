import { captureMessage, parseSentryDsn } from "../src/lib/sentry";

async function main(): Promise<void> {
  const parsed = parseSentryDsn(process.env.SENTRY_DSN);
  if (!parsed) {
    console.error(
      "Error: SENTRY_DSN is missing or malformed. Set a valid SENTRY_DSN environment variable before running this verification script."
    );
    process.exit(1);
  }

  const environment =
    process.env.SENTRY_ENVIRONMENT?.trim() ||
    process.env.NODE_ENV?.trim() ||
    "development";

  console.info(
    `Sending Sentry verification event (projectId=${parsed.projectId}, environment=${environment})...`
  );

  const eventId = await captureMessage(
    "GitFolio AI Sentry verification event (TASK-08)",
    {
      level: "info",
      tags: {
        verification: "task-08",
        source: "cli",
      },
      extra: {
        nodeVersion: process.version,
        runtime: "cli-smoke-check",
      },
      environment,
      forceInTest: false,
    }
  );

  if (!eventId) {
    console.error(
      "Error: Sentry ingestion rejected or timed out (no event_id returned). Verify your SENTRY_DSN project key and network connectivity."
    );
    process.exit(1);
  }

  console.info(
    `Sentry verification succeeded: event_id=${eventId} (projectId=${parsed.projectId}, environment=${environment})`
  );
}

void main();

