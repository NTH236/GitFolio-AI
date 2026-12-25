"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n";
import {
  GuardedDashboardLink,
  useRegisterUnsavedGuard,
  useUnsavedChanges,
} from "@/components/dashboard/UnsavedChangesContext";
import { ReadmePreview } from "@/components/readme/ReadmePreview";
import {
  MAX_PROFILE_FEATURED_PROJECTS,
  MAX_README_MARKDOWN_LENGTH,
  evaluateProfileReadmeCompleteness,
  type ProfileReadmeCompleteness,
  type ProfileReadmeProfileInfo,
  type ProfileReadmeSelectableProject,
  type ProfileReadmeSourceSummary,
  type SerializedProfileReadmeDraft,
} from "@/services/profile-readme-template";
import { cn } from "@/lib/utils";

export interface ProfileReadmeStudioClientProps {
  initialDraft: SerializedProfileReadmeDraft;
  initialSourceSummary: ProfileReadmeSourceSummary;
  profile: ProfileReadmeProfileInfo;
  firstRepositoryId: string | null;
  initialAvailableProjects?: ProfileReadmeSelectableProject[];
  initialSelectedProjectIds?: string[];
}

type SaveStatus = "saved" | "unsaved" | "saving" | "error";

interface ProfileReadmePutResponse {
  draft: SerializedProfileReadmeDraft;
  completeness: ProfileReadmeCompleteness;
  sourceSummary: ProfileReadmeSourceSummary;
  error?: string;
  issues?: Array<{ path: string; message: string }>;
}

function formatApiError(
  body: { error?: string; issues?: Array<{ path: string; message: string }> },
  fallback: string
): string {
  const first = body.issues?.[0];
  if (first?.message) {
    return first.path
      ? `${body.error ?? fallback} (${first.path}: ${first.message})`
      : `${body.error ?? fallback} (${first.message})`;
  }
  return body.error ?? fallback;
}

function countLinesAndWords(text: string): { lines: number; words: number } {
  if (text.length === 0) {
    return { lines: 0, words: 0 };
  }
  const lines = text.split(/\r?\n/).length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { lines, words };
}

function getHydrationBadge(
  summary: ProfileReadmeSourceSummary,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string
): {
  label: string;
  dotClass: string;
  badgeClass: string;
} {
  if (summary.hydrationLevel === "ai-grounded") {
    return {
      label: t(
        summary.analyzedRepoCount === 1
          ? "profileReadme.hydration.aiSingle"
          : "profileReadme.hydration.aiPlural",
        { count: summary.analyzedRepoCount }
      ),
      dotClass: "bg-emerald-success",
      badgeClass: "bg-success-container text-on-success-container",
    };
  }
  if (summary.hydrationLevel === "metadata") {
    return {
      label: t("profileReadme.hydration.metadata"),
      dotClass: "bg-light-primary",
      badgeClass: "bg-light-primary-container text-light-on-primary-container",
    };
  }
  return {
    label: t("profileReadme.hydration.starter"),
    dotClass: "bg-slate-muted",
    badgeClass: "bg-light-surface-subtle text-light-on-surface-muted border border-light-outline",
  };
}

export function ProfileReadmeStudioClient({
  initialDraft,
  initialSourceSummary,
  profile,
  firstRepositoryId,
  initialAvailableProjects = [],
  initialSelectedProjectIds = [],
}: ProfileReadmeStudioClientProps) {
  const { t } = useLocale();
  const { refreshRouter } = useUnsavedChanges();
  const [markdown, setMarkdown] = useState<string>(initialDraft.markdownContent);
  const [savedMarkdown, setSavedMarkdown] = useState<string>(initialDraft.markdownContent);
  const [sourceSummary, setSourceSummary] =
    useState<ProfileReadmeSourceSummary>(initialSourceSummary);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>(
    () => initialSelectedProjectIds
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isApplyingProjects, setIsApplyingProjects] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const availableProjects = initialAvailableProjects;
  const selectedProjectSet = useMemo(
    () => new Set(selectedProjectIds),
    [selectedProjectIds]
  );
  const maxSelectableCount = Math.min(
    MAX_PROFILE_FEATURED_PROJECTS,
    Math.max(availableProjects.length, 1)
  );

  const completeness = useMemo(() => evaluateProfileReadmeCompleteness(markdown), [markdown]);
  const { lines, words } = useMemo(() => countLinesAndWords(markdown), [markdown]);
  const hydrationBadge = useMemo(() => getHydrationBadge(sourceSummary, t), [sourceSummary, t]);

  const hasUnsavedChanges = markdown !== savedMarkdown;
  const repoReadmeHref = firstRepositoryId
    ? `/dashboard/readme/${encodeURIComponent(firstRepositoryId)}`
    : "/dashboard/readme";

  useEffect(() => {
    if (!hasUnsavedChanges || typeof window === "undefined") {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const handleMarkdownChange = (nextValue: string) => {
    const bounded = nextValue.slice(0, MAX_README_MARKDOWN_LENGTH);
    setMarkdown(bounded);
    setSaveStatus(bounded === savedMarkdown ? "saved" : "unsaved");
  };

  const handleSaveDraft = useCallback(async (): Promise<boolean> => {
    setSaveStatus("saving");
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch("/api/readme/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdownContent: markdown }),
      });

      const body = (await response.json()) as ProfileReadmePutResponse;
      if (!response.ok) {
        setSaveStatus("error");
        setErrorBanner(formatApiError(body, t("profileReadme.error.saveFailed")));
        return false;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      if (body.sourceSummary) {
        setSourceSummary(body.sourceSummary);
      }
      setSaveStatus("saved");
      refreshRouter();
      return true;
    } catch {
      setSaveStatus("error");
      setErrorBanner(t("profileReadme.error.saveNetwork"));
      return false;
    }
  }, [markdown, refreshRouter, t]);

  useRegisterUnsavedGuard({
    isDirty: hasUnsavedChanges,
    pageLabel: t("modal.page.profileReadme"),
    onSave: handleSaveDraft,
  });

  const handleToggleProject = (projectId: string) => {
    setSelectedProjectIds((prev) => {
      if (prev.includes(projectId)) {
        return prev.filter((id) => id !== projectId);
      }
      if (prev.length >= MAX_PROFILE_FEATURED_PROJECTS) {
        return prev;
      }
      return [...prev, projectId];
    });
  };

  const handleSelectAllProjects = () => {
    setSelectedProjectIds(
      availableProjects.slice(0, MAX_PROFILE_FEATURED_PROJECTS).map((project) => project.id)
    );
  };

  const handleClearProjects = () => {
    setSelectedProjectIds([]);
  };

  const handleApplySelectedProjects = async () => {
    if (
      hasUnsavedChanges &&
      typeof window !== "undefined" &&
      !window.confirm(t("profileReadme.confirm.regenerate"))
    ) {
      return;
    }

    setIsApplyingProjects(true);
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch("/api/readme/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regenerate: true,
          selectedProjectIds,
        }),
      });

      const body = (await response.json()) as ProfileReadmePutResponse;
      if (!response.ok) {
        setErrorBanner(formatApiError(body, t("profileReadme.error.regenerateFailed")));
        return;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      if (body.sourceSummary) {
        setSourceSummary(body.sourceSummary);
      }
      setSaveStatus("saved");
      setNoticeBanner(
        t("profileReadme.projects.appliedNotice", { count: selectedProjectIds.length })
      );
      refreshRouter();
    } catch {
      setErrorBanner(t("profileReadme.error.regenerateNetwork"));
    } finally {
      setIsApplyingProjects(false);
    }
  };

  const handleRegenerate = async () => {
    if (
      hasUnsavedChanges &&
      typeof window !== "undefined" &&
      !window.confirm(t("profileReadme.confirm.regenerate"))
    ) {
      return;
    }

    setIsRegenerating(true);
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch("/api/readme/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate: true }),
      });

      const body = (await response.json()) as ProfileReadmePutResponse;
      if (!response.ok) {
        setErrorBanner(formatApiError(body, t("profileReadme.error.regenerateFailed")));
        return;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      if (body.sourceSummary) {
        setSourceSummary(body.sourceSummary);
      }
      setSaveStatus("saved");
      setNoticeBanner(t("profileReadme.notice.regenerated"));
      refreshRouter();
    } catch {
      setErrorBanner(t("profileReadme.error.regenerateNetwork"));
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleCopyMarkdown = async () => {
    setErrorBanner(null);
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      setErrorBanner(t("common.error.clipboardUnavailable"));
      return;
    }
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorBanner(t("common.error.clipboardFailed"));
    }
  };

  const handleDownloadReadme = () => {
    if (typeof window === "undefined") {
      return;
    }
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "README.md";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const completenessPills: Array<{ key: string; label: string; present: boolean }> = [
    { key: "intro", label: t("profileReadme.pill.intro"), present: completeness.intro },
    {
      key: "socialLinks",
      label: t("profileReadme.pill.socialLinks"),
      present: completeness.socialLinks,
    },
    { key: "techStack", label: t("profileReadme.pill.techStack"), present: completeness.techStack },
    {
      key: "languageStats",
      label: t("profileReadme.pill.languageStats"),
      present: completeness.languageStats,
    },
    {
      key: "featuredProjects",
      label: t("profileReadme.pill.featuredProjects"),
      present: completeness.featuredProjects,
    },
  ];

  const profileRepoSlug = `${profile.username}/${profile.username}`;

  return (
    <div className="flex flex-col min-h-full">
      {/* Top Toolbar */}
      <header className="bg-light-surface border-b border-light-outline px-lg sm:px-xl py-md flex flex-col gap-md">
        {/* 2-Tab Mode Switcher */}
        <nav
          aria-label="README Studio modes"
          className="inline-flex flex-wrap items-center gap-xs p-xs rounded bg-light-background border border-light-outline self-start"
        >
          <GuardedDashboardLink
            href={repoReadmeHref}
            className="inline-flex items-center gap-xs px-md py-xs rounded-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-on-surface transition-colors duration-state-change"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t("readme.tab.repository")}</span>
          </GuardedDashboardLink>
          <span
            aria-current="page"
            className="inline-flex items-center gap-xs px-md py-xs rounded-xs bg-light-surface text-light-on-surface border border-light-outline shadow-sm font-label text-label-sm"
          >
            <UserRound className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
            <span>{t("readme.tab.profileWithUser", { username: profile.username })}</span>
          </span>
        </nav>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div className="flex flex-wrap items-center gap-md min-w-0">
            <h1 className="font-title text-title-md text-light-on-surface font-code truncate">
              {profileRepoSlug}/README.md
            </h1>

            <span
              data-testid="profile-readme-hydration-badge"
              className={cn(
                "inline-flex items-center gap-xs px-sm py-xs rounded-full font-label text-label-sm",
                hydrationBadge.badgeClass
              )}
            >
              <span
                className={cn("w-1.5 h-1.5 rounded-full shrink-0", hydrationBadge.dotClass)}
                aria-hidden="true"
              />
              <span>{hydrationBadge.label}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-sm">
            <span
              role="status"
              aria-live="polite"
              className={cn(
                "inline-flex items-center gap-xs font-label text-label-sm",
                saveStatus === "saved" && "text-on-success-container",
                saveStatus === "saving" && "text-light-on-surface-muted",
                saveStatus === "unsaved" && "text-on-warning-container",
                saveStatus === "error" && "text-on-error-container"
              )}
            >
              <span
                className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  saveStatus === "saved" && "bg-emerald-success",
                  saveStatus === "saving" && "bg-light-primary animate-pulse",
                  saveStatus === "unsaved" && "bg-amber-warning",
                  saveStatus === "error" && "bg-light-error"
                )}
                aria-hidden="true"
              />
              {saveStatus === "saved" && t("common.saved")}
              {saveStatus === "saving" && t("common.saving")}
              {saveStatus === "unsaved" && t("common.unsavedChanges")}
              {saveStatus === "error" && t("common.saveFailed")}
            </span>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleRegenerate}
              disabled={isRegenerating || saveStatus === "saving"}
            >
              {isRegenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{t("readme.regenerate")}</span>
            </Button>

            <Button variant="secondary" size="sm" onClick={handleCopyMarkdown}>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-success" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? t("common.copied") : t("readme.copyMarkdown")}</span>
            </Button>

            <Button
              variant={hasUnsavedChanges ? "primary" : "secondary"}
              size="sm"
              aria-label="Save Draft"
              onClick={handleSaveDraft}
              disabled={saveStatus === "saving" || isRegenerating}
              className={cn(
                hasUnsavedChanges &&
                  "bg-amber-warning text-light-on-surface hover:bg-amber-warning/90 ring-2 ring-amber-warning/40"
              )}
            >
              {hasUnsavedChanges ? (
                <span
                  className="w-2 h-2 rounded-full bg-light-on-surface animate-pulse shrink-0"
                  aria-hidden="true"
                />
              ) : null}
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{hasUnsavedChanges ? t("common.saveChanges") : t("readme.saveDraft")}</span>
            </Button>

            <Button variant="primary" size="sm" onClick={handleDownloadReadme}>
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t("readme.download")}</span>
            </Button>
          </div>
        </div>

        {/* 5-Section Completeness Pills */}
        <div
          aria-label="Profile README completeness checklist"
          className="flex flex-wrap items-center gap-xs"
        >
          {completenessPills.map((pill) => (
            <span
              key={pill.key}
              className={cn(
                "inline-flex items-center gap-xs px-sm py-xs rounded-full border font-label text-label-sm",
                pill.present
                  ? "bg-light-surface-subtle border-light-outline text-light-on-surface"
                  : "bg-light-background border-dashed border-light-outline text-light-on-surface-muted"
              )}
            >
              <span>{pill.label}</span>
              {pill.present ? (
                <Check className="w-3.5 h-3.5 text-emerald-success" aria-hidden="true" />
              ) : (
                <Circle className="w-3 h-3 text-light-on-surface-muted" aria-hidden="true" />
              )}
            </span>
          ))}
          <span className="ml-xs font-code text-code-sm text-light-on-surface-muted tabular-nums">
            {t("readme.sectionsCount", {
              completed: completeness.completedCount,
              total: completeness.totalCount,
            })}
          </span>
          {!completeness.hasBalancedCodeFences ? (
            <span className="px-sm py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
              {t("readme.warn.unclosedFence")}
            </span>
          ) : null}
          {!completeness.hasValidGfmTables ? (
            <span className="px-sm py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
              {t("readme.warn.invalidTable")}
            </span>
          ) : null}
        </div>
      </header>

      {/* Clean Unsaved Reminder Banner (no duplicate Save button) */}
      {hasUnsavedChanges ? (
        <div
          role="status"
          data-testid="profile-readme-unsaved-reminder"
          className="mx-lg sm:mx-xl mt-md rounded border border-amber-warning/50 bg-warning-container px-lg py-sm flex items-center gap-sm text-on-warning-container"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-label text-label-sm">
            {t("cv.unsavedPrefix")} <strong>{t("common.saveChanges")}</strong>{" "}
            {t("cv.unsavedSuffix")}
          </span>
        </div>
      ) : null}

      {/* Contextual Guidance Banner when 0 repositories are analyzed */}
      {sourceSummary.analyzedRepoCount === 0 ? (
        <div
          data-testid="profile-readme-guidance-banner"
          className="mx-lg sm:mx-xl mt-md rounded border border-light-outline bg-light-primary-container/60 px-lg py-md flex flex-wrap items-center justify-between gap-md"
        >
          <div className="flex items-start gap-sm text-light-on-primary-container font-body text-body-md min-w-0">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {t("profileReadme.guidance.prefix")} <strong>{t("readme.regenerate")}</strong>.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-sm shrink-0">
            <GuardedDashboardLink
              href="/dashboard"
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-sm transition-colors duration-state-change"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t("profileReadme.guidance.syncCta")}</span>
            </GuardedDashboardLink>
            <GuardedDashboardLink
              href="/dashboard/cv"
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-surface text-light-on-surface border border-light-outline hover:border-light-primary font-label text-label-sm transition-colors duration-state-change"
            >
              <span>{t("profileReadme.guidance.cvCta")}</span>
            </GuardedDashboardLink>
          </div>
        </div>
      ) : null}

      {/* Collapsible Featured Projects Selector */}
      {availableProjects.length > 0 ? (
        <div className="mx-lg sm:mx-xl mt-md">
          <details
            data-testid="profile-readme-project-selector"
            className="bg-light-surface border border-light-outline rounded px-lg py-sm"
          >
            <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-sm font-label text-label-sm text-light-on-surface">
              <span>
                {t("profileReadme.projects.summary", {
                  selected: selectedProjectIds.length,
                  max: maxSelectableCount,
                })}
              </span>
              <ChevronDown
                className="w-4 h-4 text-light-on-surface-muted shrink-0"
                aria-hidden="true"
              />
            </summary>

            <div className="pt-sm pb-xs flex flex-col gap-sm">
              <div className="flex flex-wrap items-center justify-between gap-sm">
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("profileReadme.projects.hint")}
                </p>
                <div className="flex flex-wrap items-center gap-xs">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleSelectAllProjects}
                    disabled={isApplyingProjects || isRegenerating}
                  >
                    {t("profileReadme.projects.selectAll", { max: maxSelectableCount })}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleClearProjects}
                    disabled={
                      selectedProjectIds.length === 0 || isApplyingProjects || isRegenerating
                    }
                  >
                    {t("profileReadme.projects.clearAll")}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleApplySelectedProjects}
                    disabled={
                      isApplyingProjects || isRegenerating || saveStatus === "saving"
                    }
                  >
                    {isApplyingProjects ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isApplyingProjects
                        ? t("profileReadme.projects.applying")
                        : t("profileReadme.projects.applyAndRegenerate")}
                    </span>
                  </Button>
                </div>
              </div>

              {selectedProjectIds.length >= MAX_PROFILE_FEATURED_PROJECTS ? (
                <p className="font-label text-label-sm text-light-on-surface-muted">
                  {t("profileReadme.projects.maxHint", {
                    max: MAX_PROFILE_FEATURED_PROJECTS,
                  })}
                </p>
              ) : null}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-xs">
                {availableProjects.map((project) => {
                  const isChecked = selectedProjectSet.has(project.id);
                  const isLimitReached =
                    !isChecked && selectedProjectIds.length >= MAX_PROFILE_FEATURED_PROJECTS;
                  return (
                    <label
                      key={project.id}
                      className={cn(
                        "flex items-start gap-sm rounded border px-sm py-xs transition-colors duration-state-change",
                        isChecked
                          ? "border-light-primary bg-light-primary-container/30"
                          : "border-light-outline bg-light-background",
                        isLimitReached ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isLimitReached || isApplyingProjects || isRegenerating}
                        onChange={() => handleToggleProject(project.id)}
                        className="mt-1 h-4 w-4 rounded border-light-outline text-light-primary focus:ring-light-primary shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-xs">
                          <span className="font-label text-label-sm text-light-on-surface truncate">
                            {project.title}
                          </span>
                          {project.isAnalyzed ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[10px] leading-tight shrink-0">
                              {t("profileReadme.projects.aiBadge")}
                            </span>
                          ) : null}
                        </div>
                        <p className="font-code text-code-sm text-light-on-surface-muted truncate">
                          {project.fullName}
                          {project.primaryLanguage ? ` · ${project.primaryLanguage}` : ""}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </details>
        </div>
      ) : null}

      {/* Collapsible 1-Minute Publish Guide */}
      <div className="mx-lg sm:mx-xl mt-md">
        <details
          data-testid="profile-readme-publish-guide"
          className="bg-light-surface border border-light-outline rounded px-lg py-sm"
        >
          <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-sm font-label text-label-sm text-light-on-surface">
            <span>
              {t("profileReadme.guide.summaryPrefix")}{" "}
              <span className="font-code">{profileRepoSlug}/README.md</span>{" "}
              {t("profileReadme.guide.summarySuffix")}
            </span>
            <ChevronDown
              className="w-4 h-4 text-light-on-surface-muted shrink-0"
              aria-hidden="true"
            />
          </summary>
          <ol className="list-decimal pl-lg pt-sm pb-xs flex flex-col gap-xs font-body text-body-md text-light-on-surface-muted">
            <li>
              {t("profileReadme.guide.step1Prefix")}{" "}
              <strong>{t("profileReadme.guide.step1Public")}</strong>{" "}
              {t("profileReadme.guide.step1Mid")}{" "}
              <code className="font-code text-code-sm text-light-on-surface bg-light-background px-xs py-0.5 rounded-xs">
                {profile.username}
              </code>{" "}
              {t("profileReadme.guide.step1PathPrefix")}{" "}
              <code className="font-code text-code-sm text-light-on-surface bg-light-background px-xs py-0.5 rounded-xs">
                {profileRepoSlug}
              </code>
              {t("profileReadme.guide.step1PathSuffix")}{" "}
              <a
                href="https://github.com/new"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-xs text-light-primary underline hover:text-indigo-hover font-label text-label-sm"
              >
                <span>{t("profileReadme.guide.openGithubNew")}</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </li>
            <li>
              {t("profileReadme.guide.step2Prefix")}{" "}
              <strong>{t("readme.copyMarkdown")}</strong> {t("profileReadme.guide.step2Or")}{" "}
              <strong>{t("readme.download")}</strong> {t("profileReadme.guide.step2Mid")}{" "}
              <code className="font-code text-code-sm">README.md</code>{" "}
              {t("profileReadme.guide.step2In")}{" "}
              <code className="font-code text-code-sm">{profileRepoSlug}</code>.
            </li>
            <li>
              {t("profileReadme.guide.step3Prefix")}{" "}
              <code className="font-code text-code-sm">main</code>{" "}
              {t("profileReadme.guide.step3Suffix")}
            </li>
          </ol>
        </details>
      </div>

      {/* Feedback Banners */}
      {errorBanner ? (
        <div
          role="alert"
          className="mx-lg sm:mx-xl mt-md rounded border border-light-error/30 bg-error-container px-lg py-md flex items-center justify-between gap-md text-on-error-container"
        >
          <div className="flex items-center gap-sm font-body text-body-md">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            aria-label={t("common.dismissError")}
            onClick={() => setErrorBanner(null)}
            className="p-xs rounded-xs hover:bg-light-surface/60"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {noticeBanner ? (
        <div
          role="status"
          className="mx-lg sm:mx-xl mt-md rounded border border-emerald-success/30 bg-success-container px-lg py-md flex items-center justify-between gap-md text-on-success-container"
        >
          <span className="font-body text-body-md">{noticeBanner}</span>
          <button
            type="button"
            aria-label={t("common.dismissNotice")}
            onClick={() => setNoticeBanner(null)}
            className="p-xs rounded-xs hover:bg-light-surface/60"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* 50% / 50% Split-Pane Editor */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 mt-md border-t border-light-outline">
        {/* Left Pane: Raw Markdown Editor */}
        <section
          aria-label="Raw Profile Markdown Editor"
          className="bg-light-surface border-b lg:border-b-0 lg:border-r border-light-outline flex flex-col min-w-0"
        >
          <div className="px-lg py-sm bg-light-background border-b border-light-outline flex items-center justify-between gap-sm">
            <span className="font-code text-code-sm text-light-on-surface truncate">
              {t("profileReadme.editor.rawHeader", { slug: profileRepoSlug })}
            </span>
            <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums shrink-0">
              {t("readme.editor.stats", { lines, words })}
            </span>
          </div>
          <textarea
            aria-label="Raw Profile Markdown Editor"
            value={markdown}
            maxLength={MAX_README_MARKDOWN_LENGTH}
            spellCheck={false}
            onChange={(e) => handleMarkdownChange(e.target.value)}
            placeholder="# Hi, I'm Your Name&#10;&#10;Write your GitHub Profile Markdown here..."
            className="flex-1 w-full min-h-[560px] lg:min-h-[700px] p-lg bg-light-surface font-code text-code-md text-light-on-surface leading-relaxed resize-y focus:outline-none focus:ring-1 focus:ring-inset focus:ring-light-primary"
          />
        </section>

        {/* Right Pane: Live GitHub Flavored Markdown (GFM) Preview */}
        <section
          aria-label="GitHub Profile Preview"
          className="bg-light-surface flex flex-col min-w-0"
        >
          <div className="px-lg py-sm bg-light-background border-b border-light-outline flex items-center justify-between gap-sm">
            <span className="font-code text-code-sm text-light-on-surface">
              {t("profileReadme.editor.previewHeader")}
            </span>
            <span className="font-label text-label-sm text-light-on-surface-muted">
              {t("readme.editor.liveRendered")}
            </span>
          </div>
          <div className="flex-1 overflow-x-auto">
            <ReadmePreview markdown={markdown} />
          </div>
        </section>
      </div>
    </div>
  );
}

