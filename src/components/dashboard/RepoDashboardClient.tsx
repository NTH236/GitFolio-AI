"use client";

import { useMemo, useState } from "react";
import type { PortfolioStatus } from "@prisma/client";
import {
  AlertTriangle,
  FolderGit2,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { cn } from "@/lib/utils";
import type { DashboardRepository } from "@/services/github.service";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { WorkflowStepper } from "@/components/dashboard/WorkflowStepper";
import { formatRelativeTime } from "@/components/dashboard/format-relative-time";
import {
  QUOTA_UPDATED_EVENT,
  type QuotaUpdateDetail,
} from "@/components/dashboard/SidebarQuotaIndicator";

const MAX_SELECTED_REPOS = 6;

type SortOption = "relevance" | "updated" | "stars";
type StatusFilter = "all" | "analyzed" | "not_analyzed";

export interface RepoDashboardClientProps {
  initialRepositories: DashboardRepository[];
  initialLastSyncedAt: string | null;
  username: string;
  initialPortfolioStatus?: PortfolioStatus;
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

interface AnalyzeSuccessPayload {
  providerUsed: "GEMINI" | "GROQ" | "RULE_FALLBACK";
  cached: boolean;
  fallbackTriggered: boolean;
  latencyMs: number;
  quota?: QuotaUpdateDetail;
}

interface AnalyzeErrorPayload {
  error?: string;
  resetAt?: string | null;
}

function isRepoAnalyzed(repo: DashboardRepository): boolean {
  return repo.latestAnalysis !== null && repo.latestAnalysis.status === "COMPLETED";
}

export function RepoDashboardClient({
  initialRepositories,
  initialLastSyncedAt,
  username,
  initialPortfolioStatus = "DRAFT",
}: RepoDashboardClientProps) {
  const { locale, t } = useLocale();
  const [repositories, setRepositories] = useState<DashboardRepository[]>(initialRepositories);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(initialLastSyncedAt);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoadingForks, setIsLoadingForks] = useState(false);
  const [isAnalyzingBatch, setIsAnalyzingBatch] = useState(false);
  const [analyzingRepoId, setAnalyzingRepoId] = useState<string | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [failedRepoErrors, setFailedRepoErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fallbackWarning, setFallbackWarning] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [showForks, setShowForks] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("relevance");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const isBusyAnalyzing = isAnalyzingBatch || analyzingRepoId !== null;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const isLimitReached = selectedIds.length >= MAX_SELECTED_REPOS;
  const analyzedRepoCount = useMemo(
    () => repositories.filter((repo) => isRepoAnalyzed(repo)).length,
    [repositories]
  );

  function clearRepoError(repositoryId: string) {
    setFailedRepoErrors((prev) => {
      if (!(repositoryId in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[repositoryId];
      return next;
    });
  }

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
    if (isSyncing || isBusyAnalyzing) {
      return;
    }

    setIsSyncing(true);
    setErrorMessage(null);
    setFallbackWarning(null);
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
            ? t("dashboard.error.rateLimitReset", {
                time: new Date(payload.resetAt).toLocaleTimeString(),
              })
            : "";
          setErrorMessage(
            `${payload.error ?? t("dashboard.error.githubRateLimit")}${resetLabel}`
          );
          return;
        }

        setErrorMessage(payload.error ?? t("dashboard.error.syncFailed"));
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
        t(
          data.syncedCount === 1
            ? "dashboard.notice.syncedSingle"
            : "dashboard.notice.syncedPlural",
          { count: data.syncedCount, username }
        )
      );
    } catch {
      setErrorMessage(t("dashboard.error.syncNetwork"));
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleToggleForks() {
    if (isLoadingForks || isBusyAnalyzing) {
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
        setErrorMessage(t("dashboard.error.refreshFailed"));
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
      setErrorMessage(t("dashboard.error.forkNetwork"));
    } finally {
      setIsLoadingForks(false);
    }
  }

  function handleToggleSelect(repositoryId: string) {
    if (isBusyAnalyzing) {
      return;
    }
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
    clearRepoError(repositoryId);
  }

  function handleClearSelection() {
    if (isBusyAnalyzing) {
      return;
    }
    setSelectedIds([]);
    setStatusNotice(null);
  }

  function dispatchQuotaUpdate(quota: QuotaUpdateDetail | undefined) {
    if (typeof window !== "undefined" && quota) {
      window.dispatchEvent(new CustomEvent<QuotaUpdateDetail>(QUOTA_UPDATED_EVENT, { detail: quota }));
    }
  }

  async function requestRepoAnalysis(
    repositoryId: string,
    forceRefresh: boolean
  ): Promise<
    | { ok: true; data: AnalyzeSuccessPayload }
    | { ok: false; rateLimited: boolean; error: string }
  > {
    try {
      const response = await fetch("/api/agent/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ repositoryId, forceRefresh }),
      });

      if (!response.ok) {
        let payload: AnalyzeErrorPayload = {};
        try {
          payload = (await response.json()) as AnalyzeErrorPayload;
        } catch {
          payload = {};
        }

        if (response.status === 429) {
          const resetLabel = payload.resetAt
            ? t("dashboard.error.quotaReset", {
                time: new Date(payload.resetAt).toLocaleTimeString(),
              })
            : "";
          return {
            ok: false,
            rateLimited: true,
            error: `${payload.error ?? t("dashboard.error.dailyLimitReached")}${resetLabel}`,
          };
        }

        return {
          ok: false,
          rateLimited: false,
          error: payload.error ?? t("dashboard.error.analyzeFailed"),
        };
      }

      const data = (await response.json()) as AnalyzeSuccessPayload;
      const nowIso = new Date().toISOString();

      setRepositories((prev) =>
        prev.map((repo) =>
          repo.id === repositoryId
            ? {
                ...repo,
                latestAnalysis: {
                  id: repo.latestAnalysis?.id ?? `live_${repositoryId}`,
                  commitSha: repo.lastCommitSha,
                  providerUsed: data.providerUsed,
                  status: "COMPLETED",
                  createdAt: nowIso,
                },
              }
            : repo
        )
      );

      dispatchQuotaUpdate(data.quota);
      return { ok: true, data };
    } catch {
      return {
        ok: false,
        rateLimited: false,
        error: t("dashboard.error.analyzeNetwork"),
      };
    }
  }

  async function handleAnalyzeSelected() {
    if (isBusyAnalyzing || isSyncing || selectedIds.length === 0) {
      return;
    }

    const targets = [...selectedIds];
    setIsAnalyzingBatch(true);
    setErrorMessage(null);
    setFallbackWarning(null);
    setStatusNotice(null);
    setFailedRepoErrors((prev) => {
      const next = { ...prev };
      for (const id of targets) {
        delete next[id];
      }
      return next;
    });

    let completedCount = 0;
    let cachedCount = 0;
    const ruleFallbackNames: string[] = [];
    const failedMessages: string[] = [];
    let hitRateLimit = false;

    try {
      for (let index = 0; index < targets.length; index += 1) {
        const repoId = targets[index] as string;
        const repoMeta = repositories.find((r) => r.id === repoId);

        setAnalyzingRepoId(repoId);
        setAnalysisProgress({ current: index + 1, total: targets.length });

        const outcome = await requestRepoAnalysis(repoId, false);
        if (!outcome.ok) {
          setFailedRepoErrors((prev) => ({ ...prev, [repoId]: outcome.error }));
          if (outcome.rateLimited) {
            hitRateLimit = true;
            setErrorMessage(outcome.error);
            // Clear failed and remaining unexecuted items from selection so none stay stuck "Queued for AI"
            const remainingSet = new Set(targets.slice(index));
            setSelectedIds((prev) => prev.filter((id) => !remainingSet.has(id)));
            break;
          }
          setSelectedIds((prev) => prev.filter((id) => id !== repoId));
          failedMessages.push(`${repoMeta?.name ?? repoId}: ${outcome.error}`);
          continue;
        }

        clearRepoError(repoId);
        setSelectedIds((prev) => prev.filter((id) => id !== repoId));
        completedCount += 1;
        if (outcome.data.cached) {
          cachedCount += 1;
        }
        if (outcome.data.providerUsed === "RULE_FALLBACK") {
          ruleFallbackNames.push(repoMeta?.fullName ?? repoId);
        }
      }

      if (ruleFallbackNames.length > 0) {
        const joinedNames = ruleFallbackNames.join(", ");
        setFallbackWarning(
          locale === "en"
            ? `Rule Fallback used for ${joinedNames}: AI providers were temporarily unavailable, so a deterministic draft was generated from repository metadata and manifests. You can still edit every field.`
            : t("dashboard.notice.fallbackWarning", { names: joinedNames })
        );
      }

      if (!hitRateLimit && failedMessages.length > 0) {
        setErrorMessage(
          t("dashboard.error.partialFailed", { details: failedMessages.join(" · ") })
        );
      }

      if (completedCount > 0) {
        const cacheSummary =
          cachedCount > 0 ? t("dashboard.notice.cacheSuffix", { cached: cachedCount }) : "";
        setStatusNotice(
          t(
            targets.length === 1
              ? "dashboard.notice.analyzedSummarySingle"
              : "dashboard.notice.analyzedSummary",
            { completed: completedCount, total: targets.length, cacheSuffix: cacheSummary }
          )
        );
      }
    } finally {
      setAnalyzingRepoId(null);
      setAnalysisProgress(null);
      setIsAnalyzingBatch(false);
    }
  }

  function applySingleAnalysisOutcome(
    repositoryId: string,
    outcome:
      | { ok: true; data: AnalyzeSuccessPayload }
      | { ok: false; rateLimited: boolean; error: string },
    verb: "Re-analyzed" | "Analyzed"
  ) {
    const repoMeta = repositories.find((r) => r.id === repositoryId);
    if (!outcome.ok) {
      setFailedRepoErrors((prev) => ({ ...prev, [repositoryId]: outcome.error }));
      setSelectedIds((prev) => prev.filter((id) => id !== repositoryId));
      setErrorMessage(outcome.error);
      return;
    }

    clearRepoError(repositoryId);
    setSelectedIds((prev) => prev.filter((id) => id !== repositoryId));
    if (outcome.data.providerUsed === "RULE_FALLBACK") {
      const repoLabel = repoMeta?.fullName ?? repositoryId;
      setFallbackWarning(
        locale === "en"
          ? `Rule Fallback used for ${repoLabel}: AI providers were temporarily unavailable, so a deterministic draft was generated from repository metadata and manifests. You can still edit every field.`
          : t("dashboard.notice.fallbackWarning", { names: repoLabel })
      );
    }

    const providerLabel =
      outcome.data.providerUsed === "GEMINI"
        ? "Gemini"
        : outcome.data.providerUsed === "GROQ"
          ? t("dashboard.provider.groqFallback")
          : t("dashboard.badge.ruleFallback");
    const localizedVerb =
      locale === "en"
        ? verb
        : verb === "Re-analyzed"
          ? "Đã phân tích lại"
          : "Đã phân tích";

    setStatusNotice(
      t("dashboard.notice.singleOutcome", {
        verb: localizedVerb,
        repo: repoMeta?.fullName ?? "repository",
        provider: providerLabel,
      })
    );
  }

  async function handleReanalyzeRepo(repositoryId: string) {
    if (isBusyAnalyzing || isSyncing) {
      return;
    }

    setAnalyzingRepoId(repositoryId);
    clearRepoError(repositoryId);
    setErrorMessage(null);
    setFallbackWarning(null);
    setStatusNotice(null);

    try {
      const outcome = await requestRepoAnalysis(repositoryId, true);
      applySingleAnalysisOutcome(repositoryId, outcome, "Re-analyzed");
    } finally {
      setAnalyzingRepoId(null);
    }
  }

  async function handleRetryRepo(repositoryId: string) {
    if (isBusyAnalyzing || isSyncing) {
      return;
    }

    setAnalyzingRepoId(repositoryId);
    clearRepoError(repositoryId);
    setErrorMessage(null);
    setFallbackWarning(null);
    setStatusNotice(null);

    try {
      const outcome = await requestRepoAnalysis(repositoryId, false);
      applySingleAnalysisOutcome(repositoryId, outcome, "Analyzed");
    } finally {
      setAnalyzingRepoId(null);
    }
  }

  function handleResetFilters() {
    setSearchQuery("");
    setStatusFilter("all");
    setSortBy("relevance");
  }

  const lastSyncedLabel = lastSyncedAt
    ? t("dashboard.lastSynced", { time: formatRelativeTime(lastSyncedAt, undefined, locale) })
    : t("dashboard.notSynced");

  return (
    <div className="max-w-6xl mx-auto px-lg sm:px-xl py-2xl flex flex-col gap-xl">
      {/* Top Page Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-lg">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface mb-xs">
            {t("dashboard.title")}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-muted">
            {t("dashboard.subtitle", { max: MAX_SELECTED_REPOS })}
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
            disabled={isSyncing || isBusyAnalyzing}
          >
            <RefreshCw
              className={cn("w-[18px] h-[18px]", isSyncing && "animate-spin")}
              aria-hidden="true"
            />
            <span>{isSyncing ? t("dashboard.syncing") : t("dashboard.syncGithub")}</span>
          </Button>
        </div>
      </header>

      {/* 4-Step Onboarding Stepper */}
      <WorkflowStepper
        analyzedRepoCount={analyzedRepoCount}
        portfolioStatus={initialPortfolioStatus}
      />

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
            aria-label={t("common.dismissError")}
            className="p-xs rounded-xs hover:bg-light-surface/40 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Rule Fallback Warning Banner */}
      {fallbackWarning && (
        <div
          role="status"
          className="bg-warning-container text-on-warning-container border border-amber-warning/40 rounded px-lg py-md flex items-start justify-between gap-md"
        >
          <div className="flex items-start gap-sm min-w-0">
            <AlertTriangle className="w-[18px] h-[18px] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-body text-body-md">{fallbackWarning}</p>
          </div>
          <button
            type="button"
            onClick={() => setFallbackWarning(null)}
            aria-label={t("common.dismissWarning")}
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
            aria-label={t("common.dismissNotice")}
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
              placeholder={t("dashboard.searchPlaceholder")}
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
              {t("dashboard.showForks")}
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
            <option value="relevance">{t("dashboard.sort.relevance")}</option>
            <option value="updated">{t("dashboard.sort.updated")}</option>
            <option value="stars">{t("dashboard.sort.stars")}</option>
          </select>

          <div
            role="group"
            aria-label="Filter by analysis status"
            className="flex items-center gap-xs bg-light-background p-xs rounded-sm border border-light-outline"
          >
            {(
              [
                { value: "all", label: t("dashboard.filter.all") },
                { value: "analyzed", label: t("dashboard.filter.analyzed") },
                { value: "not_analyzed", label: t("dashboard.filter.notAnalyzed") },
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
          {t("dashboard.maxSelected", { max: MAX_SELECTED_REPOS })}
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
              {t("dashboard.empty.title")}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-muted">
              {t("dashboard.empty.descPrefix")}{" "}
              <span className="font-code text-code-sm text-light-on-surface">@{username}</span>{" "}
              {t("dashboard.empty.descSuffix")}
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
            <span>{isSyncing ? t("dashboard.empty.ctaSyncing") : t("dashboard.empty.cta")}</span>
          </Button>
        </section>
      ) : visibleRepositories.length === 0 ? (
        <section
          aria-label="No matching repositories"
          className="bg-light-surface border border-light-outline rounded p-2xl text-center flex flex-col items-center gap-md"
        >
          <p className="font-body text-body-md text-light-on-surface-muted">
            {t("dashboard.noMatch")}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={handleResetFilters}>
            {t("dashboard.resetFilters")}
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
              isAnalyzing={analyzingRepoId === repo.id}
              analysisError={failedRepoErrors[repo.id] ?? null}
              disableActions={isBusyAnalyzing || isSyncing}
              onToggleSelect={handleToggleSelect}
              onReanalyze={handleReanalyzeRepo}
              onRetry={handleRetryRepo}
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
                {analysisProgress
                  ? locale === "en"
                    ? `Analyzing ${analysisProgress.current} of ${analysisProgress.total} ${analysisProgress.total === 1 ? "repository" : "repositories"}...`
                    : t(
                        analysisProgress.total === 1
                          ? "dashboard.selection.analyzingSingle"
                          : "dashboard.selection.analyzing",
                        { current: analysisProgress.current, total: analysisProgress.total }
                      )
                  : t("dashboard.selection.count", {
                      count: selectedIds.length,
                      max: MAX_SELECTED_REPOS,
                    })}
              </span>
              <button
                type="button"
                disabled={isBusyAnalyzing}
                onClick={handleClearSelection}
                className="font-label text-label-sm text-dark-on-surface-muted hover:text-light-on-secondary underline disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t("common.clear")}
              </button>
            </div>

            <Button
              type="button"
              variant="primary"
              disabled={isBusyAnalyzing || isSyncing}
              onClick={handleAnalyzeSelected}
              className="focus-visible:ring-light-on-primary"
            >
              {isAnalyzingBatch ? (
                <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
              <span>
                {isAnalyzingBatch
                  ? t("dashboard.selection.ctaAnalyzing")
                  : t("dashboard.selection.cta")}
              </span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

