"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  FolderGit2,
  Info,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DashboardRepository } from "@/services/github.service";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { formatRelativeTime } from "@/components/dashboard/format-relative-time";

const MAX_SELECTED_REPOS = 6;

type SortOption = "relevance" | "updated" | "stars";
type StatusFilter = "all" | "analyzed" | "not_analyzed";

export interface RepoDashboardClientProps {
  initialRepositories: DashboardRepository[];
  initialLastSyncedAt: string | null;
  username: string;
}

interface SyncErrorPayload {
  error?: string;
  resetAt?: string | null;
}

interface SyncSuccessPayload {
  syncedCount: number;
  repositories: DashboardRepository[];
  syncedAt: string;
}

interface ListSuccessPayload {
  repositories: DashboardRepository[];
  lastSyncedAt: string | null;
}

function isRepoAnalyzed(repo: DashboardRepository): boolean {
  return repo.latestAnalysis !== null && repo.latestAnalysis.status === "COMPLETED";
}

export function RepoDashboardClient({
  initialRepositories,
  initialLastSyncedAt,
  username,
}: RepoDashboardClientProps) {
  const [repositories, setRepositories] = useState<DashboardRepository[]>(initialRepositories);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialLastSyncedAt);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoadingForks, setIsLoadingForks] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [showForks, setShowForks] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("relevance");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const isLimitReached = selectedIds.length >= MAX_SELECTED_REPOS;

  const visibleRepositories = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = repositories.filter((repo) => {
      if (!showForks && repo.isFork) {
        return false;
      }

      if (statusFilter === "analyzed" && !isRepoAnalyzed(repo)) {
        return false;
      }

      if (statusFilter === "not_analyzed" && isRepoAnalyzed(repo)) {
        return false;
      }

      if (query.length > 0) {
        const haystack = [
          repo.name,
          repo.fullName,
          repo.description ?? "",
          repo.primaryLanguage ?? "",
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(query)) {
          return false;
        }
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "updated") {
        return Date.parse(b.pushedAt) - Date.parse(a.pushedAt);
      }
      if (sortBy === "stars") {
        if (b.stars !== a.stars) {
          return b.stars - a.stars;
        }
        return b.relevanceScore - a.relevanceScore;
      }
      if (b.relevanceScore !== a.relevanceScore) {
        return b.relevanceScore - a.relevanceScore;
      }
      return Date.parse(b.pushedAt) - Date.parse(a.pushedAt);
    });
  }, [repositories, searchQuery, showForks, sortBy, statusFilter]);

  async function handleSyncGithub() {
    if (isSyncing) {
      return;
    }

    setIsSyncing(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const response = await fetch("/api/repos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ includeForks: showForks }),
      });

      if (!response.ok) {
        let payload: SyncErrorPayload = {};
        try {
          payload = (await response.json()) as SyncErrorPayload;
        } catch {
          payload = {};
        }

        if (response.status === 429) {
          const resetLabel = payload.resetAt
            ? ` Rate limit resets at ${new Date(payload.resetAt).toLocaleTimeString()}.`
            : "";
          setErrorMessage(
            `${payload.error ?? "GitHub API rate limit exceeded."}${resetLabel}`
          );
          return;
        }

        setErrorMessage(
          payload.error ?? "Unable to sync repositories from GitHub right now. Please try again."
        );
        return;
      }

      const data = (await response.json()) as SyncSuccessPayload;
      setRepositories(data.repositories);
      setLastSyncedAt(data.syncedAt);

      const validSelectableIds = new Set(
        data.repositories
          .filter((repo) => !repo.isEmpty && repo.lastCommitSha !== "")
          .map((repo) => repo.id)
      );
      setSelectedIds((prev) => prev.filter((id) => validSelectableIds.has(id)));
      setStatusNotice(
        `Synced ${data.syncedCount} public ${data.syncedCount === 1 ? "repository" : "repositories"} from @${username}.`
      );
    } catch {
      setErrorMessage("Network error while syncing with GitHub. Please check your connection.");
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleToggleForks() {
    if (isLoadingForks) {
      return;
    }

    const previousShowForks = showForks;
    const nextShowForks = !previousShowForks;
    setIsLoadingForks(true);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/repos?includeForks=${String(nextShowForks)}`, {
        method: "GET",
      });

      if (!response.ok) {
        setShowForks(previousShowForks);
        setErrorMessage("Failed to refresh repository list.");
        return;
      }

      const data = (await response.json()) as ListSuccessPayload;
      setShowForks(nextShowForks);
      setRepositories(data.repositories);
      if (data.lastSyncedAt) {
        setLastSyncedAt(data.lastSyncedAt);
      }

      if (!nextShowForks) {
        const visibleNonForkIds = new Set(data.repositories.map((repo) => repo.id));
        setSelectedIds((prev) => prev.filter((id) => visibleNonForkIds.has(id)));
      }
    } catch {
      setShowForks(previousShowForks);
      setErrorMessage("Network error while updating fork filter.");
    } finally {
      setIsLoadingForks(false);
    }
  }

  function handleToggleSelect(repositoryId: string) {
    const target = repositories.find((repo) => repo.id === repositoryId);
    if (!target || target.isEmpty || target.lastCommitSha === "") {
      return;
    }

    setSelectedIds((prev) => {
      if (prev.includes(repositoryId)) {
        return prev.filter((id) => id !== repositoryId);
      }
      if (prev.length >= MAX_SELECTED_REPOS) {
        return prev;
      }
      return [...prev, repositoryId];
    });
  }

  function handleClearSelection() {
    setSelectedIds([]);
    setStatusNotice(null);
  }

  function handleAnalyzeSelected() {
    const count = selectedIds.length;
    if (count === 0) {
      return;
    }
    setStatusNotice(
      `${count} ${count === 1 ? "repository" : "repositories"} queued. AI repository analysis activates in TASK-04 (3-tier Gemini/Groq/Rule Fallback pipeline).`
    );
  }

  function handleResetFilters() {
    setSearchQuery("");
    setStatusFilter("all");
    setSortBy("relevance");
  }

  const lastSyncedLabel = lastSyncedAt
    ? `Last synced ${formatRelativeTime(lastSyncedAt)}`
    : "Not synced yet";

  return (
    <div className="max-w-6xl mx-auto px-lg sm:px-xl py-2xl flex flex-col gap-xl">
      {/* Top Page Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-lg">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface mb-xs">
            Your GitHub Repositories
          </h1>
          <p className="font-body text-body-md text-light-on-surface-muted">
            Select up to {MAX_SELECTED_REPOS} repositories to analyze for your CV, Portfolio, and
            README.md.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-md shrink-0">
          <span className="font-label text-label-sm text-light-on-surface-muted tabular-nums">
            {lastSyncedLabel}
          </span>

          <Button
            type="button"
            variant="secondary"
            onClick={handleSyncGithub}
            disabled={isSyncing}
          >
            <RefreshCw
              className={cn("w-[18px] h-[18px]", isSyncing && "animate-spin")}
              aria-hidden="true"
            />
            <span>{isSyncing ? "Syncing..." : "Sync GitHub"}</span>
          </Button>
        </div>
      </header>

      {/* Error / Rate-Limit Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="bg-error-container text-on-error-container border border-light-error/30 rounded px-lg py-md flex items-start justify-between gap-md"
        >
          <div className="flex items-start gap-sm min-w-0">
            <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-body text-body-md">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error"
            className="p-xs rounded-xs hover:bg-light-surface/40 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Info / Status Notice */}
      {statusNotice && (
        <div
          role="status"
          className="bg-light-primary-container text-light-on-primary-container border border-primary-90 rounded px-lg py-md flex items-start justify-between gap-md"
        >
          <div className="flex items-start gap-sm min-w-0">
            <Info className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-body text-body-md">{statusNotice}</p>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notice"
            className="p-xs rounded-xs hover:bg-light-surface/40 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Filter & Controls Toolbar */}
      <section
        aria-label="Filter repositories"
        className="bg-light-surface border border-light-outline rounded p-md flex flex-wrap items-center justify-between gap-md"
      >
        <div className="flex flex-wrap items-center gap-md flex-1 min-w-[220px]">
          <div className="relative flex items-center flex-1 min-w-[200px] max-w-xs">
            <Search
              className="w-4 h-4 text-light-on-surface-muted absolute left-md pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              aria-label="Search repositories"
              placeholder="Search repositories..."
              className="w-full rounded-sm border border-light-outline bg-light-background pl-2xl pr-md py-sm font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={showForks}
            aria-busy={isLoadingForks}
            disabled={isLoadingForks}
            onClick={handleToggleForks}
            className="inline-flex items-center gap-sm cursor-pointer select-none disabled:opacity-60"
          >
            <span
              className={cn(
                "w-9 h-5 rounded-full p-0.5 flex items-center transition-colors duration-state-change",
                showForks ? "bg-light-primary justify-end" : "bg-light-outline-strong justify-start"
              )}
            >
              <span className="w-4 h-4 rounded-full bg-light-surface shadow-sm" />
            </span>
            <span className="font-label text-label-sm text-light-on-surface-muted">
              Show forked repos
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-md">
          <select
            aria-label="Sort repositories"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortOption)}
            className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-label text-label-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          >
            <option value="relevance">Sort by: Relevance Score</option>
            <option value="updated">Sort by: Recently Updated</option>
            <option value="stars">Sort by: Stars</option>
          </select>

          <div
            role="group"
            aria-label="Filter by analysis status"
            className="flex items-center gap-xs bg-light-background p-xs rounded-sm border border-light-outline"
          >
            {(
              [
                { value: "all", label: "All" },
                { value: "analyzed", label: "Analyzed" },
                { value: "not_analyzed", label: "Not Analyzed" },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(pill.value)}
                  className={cn(
                    "px-md py-xs rounded-xs font-label text-label-sm transition-colors duration-state-change",
                    active
                      ? "bg-light-surface text-light-on-surface border border-light-outline shadow-sm"
                      : "text-light-on-surface-muted hover:text-light-on-surface"
                  )}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Max Selection Helper Message */}
      {isLimitReached && (
        <div
          role="status"
          className="bg-warning-container text-on-warning-container rounded px-lg py-sm font-label text-label-sm"
        >
          Maximum of {MAX_SELECTED_REPOS} repositories selected. Uncheck a selected repository to
          pick another.
        </div>
      )}

      {/* Repository Cards Grid or Empty States */}
      {repositories.length === 0 ? (
        <section
          aria-label="No synced repositories"
          className="bg-light-surface border border-light-outline rounded-lg p-3xl text-center flex flex-col items-center gap-md"
        >
          <span className="w-12 h-12 rounded-lg bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
            <FolderGit2 className="w-6 h-6" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-xs max-w-md">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              No repositories synced yet
            </h2>
            <p className="font-body text-body-md text-light-on-surface-muted">
              Fetch your public GitHub repositories for{" "}
              <span className="font-code text-code-sm text-light-on-surface">@{username}</span> to
              rank your strongest projects and prepare them for AI analysis.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={handleSyncGithub}
            disabled={isSyncing}
          >
            <RefreshCw
              className={cn("w-[18px] h-[18px]", isSyncing && "animate-spin")}
              aria-hidden="true"
            />
            <span>{isSyncing ? "Syncing Repositories..." : "Sync GitHub Repositories"}</span>
          </Button>
        </section>
      ) : visibleRepositories.length === 0 ? (
        <section
          aria-label="No matching repositories"
          className="bg-light-surface border border-light-outline rounded p-2xl text-center flex flex-col items-center gap-md"
        >
          <p className="font-body text-body-md text-light-on-surface-muted">
            No repositories match your current search or filter criteria.
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={handleResetFilters}>
            Reset Filters
          </Button>
        </section>
      ) : (
        <section
          aria-label="Repository list"
          className="grid grid-cols-1 md:grid-cols-2 gap-lg items-stretch"
        >
          {visibleRepositories.map((repo) => (
            <RepoCard
              key={repo.id}
              repository={repo}
              isSelected={selectedSet.has(repo.id)}
              isLimitReached={isLimitReached}
              onToggleSelect={handleToggleSelect}
            />
          ))}
        </section>
      )}

      {/* Sticky Bottom Floating Action Bar */}
      {selectedIds.length >= 1 && (
        <div className="sticky bottom-lg z-20 max-w-2xl w-full mx-auto pt-md">
          <div className="bg-light-secondary text-light-on-secondary rounded-lg px-lg sm:px-xl py-md shadow-xl flex flex-wrap items-center justify-between gap-md">
            <div className="flex items-center gap-md">
              <span className="font-label text-label-lg tabular-nums">
                {selectedIds.length} of {MAX_SELECTED_REPOS} repositories selected
              </span>
              <button
                type="button"
                onClick={handleClearSelection}
                className="font-label text-label-sm text-dark-on-surface-muted hover:text-light-on-secondary underline"
              >
                Clear
              </button>
            </div>

            <Button
              type="button"
              variant="primary"
              onClick={handleAnalyzeSelected}
              className="focus-visible:ring-light-on-primary"
            >
              <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Analyze Selected with AI</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

