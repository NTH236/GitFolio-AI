"use client";

import { AlertCircle, ExternalLink, GitFork, Loader2, RefreshCw, RotateCw, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DashboardRepository } from "@/services/github.service";
import {
  formatRelativeTime,
  getLanguageDotClass,
  getShortSha,
} from "@/components/dashboard/format-relative-time";

export interface RepoCardProps {
  repository: DashboardRepository;
  isSelected: boolean;
  isLimitReached: boolean;
  isAnalyzing?: boolean;
  analysisError?: string | null;
  disableActions?: boolean;
  onToggleSelect: (repositoryId: string) => void;
  onReanalyze?: (repositoryId: string) => void;
  onRetry?: (repositoryId: string) => void;
}

function renderAnalysisBadge(repository: DashboardRepository) {
  const analysis = repository.latestAnalysis;

  if (analysis && analysis.status === "COMPLETED") {
    if (analysis.providerUsed === "GEMINI") {
      return (
        <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-success-container text-on-success-container">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-success" aria-hidden="true" />
          <span className="font-label text-label-sm">Cached · Gemini</span>
        </span>
      );
    }

    if (analysis.providerUsed === "GROQ") {
      return (
        <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-success-container text-on-success-container">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-success" aria-hidden="true" />
          <span className="font-label text-label-sm">Groq</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-warning-container text-on-warning-container">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-warning" aria-hidden="true" />
        <span className="font-label text-label-sm">Rule Fallback</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center px-sm py-xs rounded-full bg-light-surface text-light-on-surface-muted border border-light-outline">
      <span className="font-label text-label-sm">Not Analyzed</span>
    </span>
  );
}

export function RepoCard({
  repository,
  isSelected,
  isLimitReached,
  isAnalyzing = false,
  analysisError = null,
  disableActions = false,
  onToggleSelect,
  onReanalyze,
  onRetry,
}: RepoCardProps) {
  const isEmpty = repository.isEmpty || repository.lastCommitSha === "";

  if (isEmpty) {
    return (
      <article
        data-disabled="true"
        className="bg-light-background border border-light-outline rounded p-lg flex flex-col justify-between gap-md h-full opacity-80"
      >
        <div className="flex flex-col gap-sm">
          <header className="flex items-start justify-between gap-sm">
            <div className="flex items-center gap-sm min-w-0">
              <input
                type="checkbox"
                disabled
                checked={false}
                aria-label={`Empty repository ${repository.fullName}`}
                className="w-4 h-4 rounded-xs border-light-outline-strong cursor-not-allowed shrink-0"
              />
              <h2 className="font-code text-code-md text-light-on-surface-muted truncate">
                {repository.fullName}
              </h2>
            </div>
            <span className="font-label text-label-sm px-sm py-xs rounded-full bg-light-surface text-light-on-surface-muted border border-light-outline shrink-0">
              Empty repository
            </span>
          </header>
          <p className="font-body text-body-md text-light-on-surface-muted">
            No source files or package manifests detected. Excluded from AI analysis.
          </p>
        </div>

        <footer className="flex items-center justify-between pt-sm border-t border-light-outline">
          <span className="font-label text-label-sm text-light-on-surface-muted">Disabled</span>
          <a
            href={repository.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-on-surface"
          >
            <span>GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </footer>
      </article>
    );
  }

  const isCheckboxDisabled = disableActions || (!isSelected && isLimitReached);
  const shortSha = getShortSha(repository.lastCommitSha);
  const roundedScore = Math.round(repository.relevanceScore);
  const isAnalyzed =
    repository.latestAnalysis !== null && repository.latestAnalysis.status === "COMPLETED";

  return (
    <article
      className={cn(
        "bg-light-surface rounded p-lg shadow-sm flex flex-col justify-between gap-md h-full transition-colors duration-state-change",
        isSelected
          ? "border-2 border-light-primary"
          : "border border-light-outline hover:border-light-outline-strong"
      )}
    >
      <div className="flex flex-col gap-sm">
        <header className="flex items-start justify-between gap-sm">
          <label
            className={cn(
              "flex items-center gap-sm min-w-0",
              isCheckboxDisabled ? "cursor-not-allowed" : "cursor-pointer"
            )}
          >
            <input
              type="checkbox"
              checked={isSelected}
              disabled={isCheckboxDisabled}
              onChange={() => onToggleSelect(repository.id)}
              aria-label={`Select ${repository.fullName}`}
              className={cn(
                "w-4 h-4 rounded-xs border-light-outline-strong text-light-primary focus:ring-light-primary shrink-0",
                isCheckboxDisabled && "cursor-not-allowed opacity-50"
              )}
            />
            <h2 className="font-code text-code-md text-light-on-surface truncate">
              {repository.fullName}
            </h2>
          </label>

          <span
            className={cn(
              "font-code text-code-sm px-sm py-xs rounded-full shrink-0 tabular-nums",
              isSelected
                ? "bg-light-primary-container text-light-on-primary-container"
                : "bg-light-surface border border-light-outline text-light-on-surface-muted"
            )}
          >
            Score {roundedScore}
          </span>
        </header>

        <div className="flex flex-wrap items-center gap-md text-light-on-surface-muted">
          {repository.primaryLanguage && (
            <span className="inline-flex items-center gap-xs font-label text-label-sm">
              <span
                className={cn("w-2 h-2 rounded-full", getLanguageDotClass(repository.primaryLanguage))}
                aria-hidden="true"
              />
              <span>{repository.primaryLanguage}</span>
            </span>
          )}

          <span className="inline-flex items-center gap-xs font-code text-code-sm tabular-nums">
            <Star className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{repository.stars}</span>
          </span>

          {shortSha && <span className="font-code text-code-sm">{shortSha}</span>}

          <span className="font-label text-label-sm">
            {formatRelativeTime(repository.pushedAt)}
          </span>

          {repository.isFork && (
            <span className="inline-flex items-center gap-xs px-xs py-[1px] rounded-xs bg-light-surface-subtle text-light-on-surface-muted border border-light-outline font-label text-label-sm">
              <GitFork className="w-3 h-3" aria-hidden="true" />
              <span>Fork</span>
            </span>
          )}
        </div>

        <p className="font-body text-body-md text-light-on-surface-muted line-clamp-2">
          {repository.description ?? "No description provided."}
        </p>
      </div>

      <footer className="flex items-center justify-between gap-sm pt-sm border-t border-light-outline">
        {isAnalyzing ? (
          <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-light-primary-container text-light-on-primary-container">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span className="font-label text-label-sm">Analyzing...</span>
          </span>
        ) : analysisError ? (
          <span
            title={analysisError}
            className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-error-container text-on-error-container"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="font-label text-label-sm">Analysis failed</span>
          </span>
        ) : (
          renderAnalysisBadge(repository)
        )}

        <div className="flex items-center gap-md">
          {analysisError && !isAnalyzing && onRetry ? (
            <button
              type="button"
              disabled={disableActions}
              onClick={() => onRetry(repository.id)}
              aria-label={`Retry analysis for ${repository.fullName}`}
              className="inline-flex items-center gap-xs font-label text-label-sm text-light-error hover:underline disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          ) : null}
          {!analysisError && isAnalyzed && onReanalyze && (
            <button
              type="button"
              disabled={disableActions}
              onClick={() => onReanalyze(repository.id)}
              aria-label={`Re-analyze ${repository.fullName}`}
              className="inline-flex items-center gap-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-on-surface disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-state-change"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5", isAnalyzing && "animate-spin")}
                aria-hidden="true"
              />
              <span>Re-analyze</span>
            </button>
          )}
          {isSelected && !isAnalyzed && !isAnalyzing && !analysisError && (
            <span className="font-label text-label-sm text-light-on-surface-muted">
              Queued for AI
            </span>
          )}
          <a
            href={repository.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-xs font-label text-label-sm text-light-primary hover:underline"
          >
            <span>GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </article>
  );
}

