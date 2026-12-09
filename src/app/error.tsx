"use client";

import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

export interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  const digest =
    typeof error?.digest === "string" && error.digest.trim().length > 0
      ? error.digest.trim()
      : null;

  return (
    <main className="min-h-screen bg-light-background text-light-on-background flex items-center justify-center px-lg py-3xl">
      <section
        role="alert"
        className="w-full max-w-lg bg-light-surface border border-light-outline rounded-lg shadow-sm p-xl sm:p-2xl flex flex-col gap-lg"
      >
        <div className="flex items-start gap-md">
          <span className="w-10 h-10 rounded bg-error-container text-on-error-container flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-xs min-w-0">
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Something went wrong
            </h1>
            <p className="font-body text-body-md text-light-on-surface-muted">
              An unexpected error occurred while loading this page. Our error tracking has been
              notified automatically.
            </p>
          </div>
        </div>

        {digest ? (
          <div className="bg-light-background border border-light-outline rounded-sm px-md py-sm flex items-center justify-between gap-sm">
            <span className="font-label text-label-sm text-light-on-surface-muted">
              Reference ID
            </span>
            <code className="font-code text-code-sm text-light-on-surface break-all">{digest}</code>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-sm pt-xs">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center gap-xs px-lg py-sm rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-lg transition-colors duration-state-change"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Try Again</span>
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-xs px-lg py-sm rounded bg-light-surface text-light-on-surface border border-light-outline hover:bg-light-surface-subtle font-label text-label-lg transition-colors duration-state-change"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
