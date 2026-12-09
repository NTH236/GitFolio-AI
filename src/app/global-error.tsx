"use client";

import { AlertTriangle, Home, RefreshCw } from "lucide-react";

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const digest =
    typeof error?.digest === "string" && error.digest.trim().length > 0
      ? error.digest.trim()
      : null;

  return (
    <html lang="en">
      <body className="min-h-screen bg-light-background text-light-on-background font-body antialiased">
        <main className="min-h-screen flex items-center justify-center px-lg py-3xl">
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
                  GitFolio AI hit an unexpected error
                </h1>
                <p className="font-body text-body-md text-light-on-surface-muted">
                  Please retry the request or return to the home page. No sensitive details are
                  displayed here.
                </p>
              </div>
            </div>

            {digest ? (
              <div className="bg-light-background border border-light-outline rounded-sm px-md py-sm flex items-center justify-between gap-sm">
                <span className="font-label text-label-sm text-light-on-surface-muted">
                  Reference ID
                </span>
                <code className="font-code text-code-sm text-light-on-surface break-all">
                  {digest}
                </code>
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

              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- intentional full reload when root layout crashes */}
              <a
                href="/"
                className="inline-flex items-center justify-center gap-xs px-lg py-sm rounded bg-light-surface text-light-on-surface border border-light-outline hover:bg-light-surface-subtle font-label text-label-lg transition-colors duration-state-change"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                <span>Back to Home</span>
              </a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
