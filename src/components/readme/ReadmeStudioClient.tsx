"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  Circle,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Save,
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
  MAX_README_MARKDOWN_LENGTH,
  evaluateReadmeCompleteness,
  type ReadmeCompleteness,
  type ReadmeRepositorySummary,
  type ReadmeSourceAnalysisSummary,
  type SerializedReadmeDraft,
} from "@/services/readme-template";
import { cn } from "@/lib/utils";

export interface ReadmeStudioClientProps {
  repositories: ReadmeRepositorySummary[];
  currentRepository: {
    id: string;
    name: string;
    fullName: string;
    htmlUrl: string;
    defaultBranch: string;
    description: string | null;
    primaryLanguage: string | null;
  };
  initialDraft: SerializedReadmeDraft;
  sourceAnalysis: ReadmeSourceAnalysisSummary | null;
  username?: string;
}

type SaveStatus = "saved" | "unsaved" | "saving" | "error";

interface ReadmePutResponse {
  draft: SerializedReadmeDraft;
  completeness: ReadmeCompleteness;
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

function getSourceBadge(
  sourceAnalysis: ReadmeSourceAnalysisSummary | null,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string
): {
  label: string;
  dotClass: string;
  badgeClass: string;
} {
  if (!sourceAnalysis) {
    return {
      label: t("readme.source.metadata"),
      dotClass: "bg-slate-muted",
      badgeClass: "bg-light-surface-subtle text-light-on-surface-muted border border-light-outline",
    };
  }

  const primaryEvidence = sourceAnalysis.evidenceFiles.find(
    (file) => !file.startsWith("github:")
  );
  const evidence = primaryEvidence
    ? t("readme.source.verifiedAgainst", { file: primaryEvidence })
    : "";

  if (sourceAnalysis.providerUsed === "GEMINI") {
    return {
      label: t("readme.source.gemini", { evidence }),
      dotClass: "bg-emerald-success",
      badgeClass: "bg-success-container text-on-success-container",
    };
  }
  if (sourceAnalysis.providerUsed === "GROQ") {
    return {
      label: t("readme.source.groq", { evidence }),
      dotClass: "bg-light-primary",
      badgeClass: "bg-light-primary-container text-light-on-primary-container",
    };
  }
  return {
    label: t("readme.source.ruleFallback", { evidence }),
    dotClass: "bg-amber-warning",
    badgeClass: "bg-warning-container text-on-warning-container",
  };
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

export function ReadmeStudioClient({
  repositories,
  currentRepository,
  initialDraft,
  sourceAnalysis,
  username,
}: ReadmeStudioClientProps) {
  const { locale, t } = useLocale();
  const { refreshRouter } = useUnsavedChanges();
  const [markdown, setMarkdown] = useState<string>(initialDraft.markdownContent);
  const [savedMarkdown, setSavedMarkdown] = useState<string>(initialDraft.markdownContent);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const completeness = useMemo(() => evaluateReadmeCompleteness(markdown), [markdown]);
  const { lines, words } = useMemo(() => countLinesAndWords(markdown), [markdown]);
  const sourceBadge = useMemo(() => getSourceBadge(sourceAnalysis, t), [sourceAnalysis, t]);

  const hasUnsavedChanges = markdown !== savedMarkdown;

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

  const handleSwitchRepository = (nextRepoId: string) => {
    if (nextRepoId === currentRepository.id) {
      return;
    }
    if (
      hasUnsavedChanges &&
      typeof window !== "undefined" &&
      !window.confirm(t("readme.confirm.switchRepo"))
    ) {
      return;
    }
    if (typeof window !== "undefined") {
      window.location.assign(`/dashboard/readme/${encodeURIComponent(nextRepoId)}`);
    }
  };

  const handleSaveDraft = useCallback(async (): Promise<boolean> => {
    setSaveStatus("saving");
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch(
        `/api/readme/${encodeURIComponent(currentRepository.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdownContent: markdown }),
        }
      );

      const body = (await response.json()) as ReadmePutResponse;
      if (!response.ok) {
        setSaveStatus("error");
        setErrorBanner(formatApiError(body, t("readme.error.saveFailed")));
        return false;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      setSaveStatus("saved");
      refreshRouter();
      return true;
    } catch {
      setSaveStatus("error");
      setErrorBanner(t("readme.error.saveNetwork"));
      return false;
    }
  }, [currentRepository.id, markdown, refreshRouter, t]);

  useRegisterUnsavedGuard({
    isDirty: hasUnsavedChanges,
    pageLabel: t("modal.page.readmeStudio"),
    onSave: handleSaveDraft,
  });

  const handleRegenerate = async () => {
    if (
      hasUnsavedChanges &&
      typeof window !== "undefined" &&
      !window.confirm(t("readme.confirm.regenerate"))
    ) {
      return;
    }

    setIsRegenerating(true);
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch(
        `/api/readme/${encodeURIComponent(currentRepository.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ regenerate: true }),
        }
      );

      const body = (await response.json()) as ReadmePutResponse;
      if (!response.ok) {
        setErrorBanner(formatApiError(body, t("readme.error.regenerateFailed")));
        return;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      setSaveStatus("saved");
      setNoticeBanner(t("readme.notice.regenerated"));
      refreshRouter();
    } catch {
      setErrorBanner(t("readme.error.regenerateNetwork"));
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
    { key: "badges", label: t("readme.pill.badges"), present: completeness.badges },
    { key: "overview", label: t("readme.pill.overview"), present: completeness.overview },
    { key: "techStack", label: t("readme.pill.techStack"), present: completeness.techStack },
    { key: "installation", label: t("readme.pill.installation"), present: completeness.installation },
    { key: "usage", label: t("readme.pill.usage"), present: completeness.usage },
  ];

  const switcherRepos = repositories.some((repo) => repo.id === currentRepository.id)
    ? repositories
    : [
        {
          ...currentRepository,
          hasAnalysis: sourceAnalysis !== null,
          providerUsed: sourceAnalysis?.providerUsed ?? null,
          hasSavedDraft: true,
        },
        ...repositories,
      ];

  const profileTabLabel = username?.trim()
    ? t("readme.tab.profileWithUser", { username: username.trim() })
    : t("readme.tab.profile");
  const defaultSaveLabel = hasUnsavedChanges ? "Save Changes" : "Save Draft";
  const saveButtonLabel =
    locale === "en"
      ? defaultSaveLabel
      : hasUnsavedChanges
        ? t("common.saveChanges")
        : t("readme.saveDraft");

  return (
    <div className="flex flex-col min-h-full">
      {/* Top Toolbar */}
      <header className="bg-light-surface border-b border-light-outline px-lg sm:px-xl py-md flex flex-col gap-md">
        {/* 2-Tab Mode Switcher */}
        <nav
          aria-label="README Studio modes"
          className="inline-flex flex-wrap items-center gap-xs p-xs rounded bg-light-background border border-light-outline self-start"
        >
          <span
            aria-current="page"
            className="inline-flex items-center gap-xs px-md py-xs rounded-xs bg-light-surface text-light-on-surface border border-light-outline shadow-sm font-label text-label-sm"
          >
            <BookOpen className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
            <span>{t("readme.tab.repository")}</span>
          </span>
          <GuardedDashboardLink
            href="/dashboard/readme/profile"
            className="inline-flex items-center gap-xs px-md py-xs rounded-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-on-surface transition-colors duration-state-change"
          >
            <UserRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{profileTabLabel}</span>
          </GuardedDashboardLink>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-md">
          <div className="flex flex-wrap items-center gap-md min-w-0">
            <h1 className="sr-only">README Studio — {currentRepository.fullName}</h1>
            <select
              aria-label="Select repository"
              value={currentRepository.id}
              onChange={(e) => handleSwitchRepository(e.target.value)}
              className="max-w-full rounded-sm border border-light-outline bg-light-background px-md py-sm font-code text-code-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
            >
              {switcherRepos.map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.fullName}
                  {repo.primaryLanguage ? ` (${repo.primaryLanguage})` : ""}
                </option>
              ))}
            </select>

            <span
              className={cn(
                "inline-flex items-center gap-xs px-sm py-xs rounded-full font-label text-label-sm",
                sourceBadge.badgeClass
              )}
            >
              <span
                className={cn("w-1.5 h-1.5 rounded-full shrink-0", sourceBadge.dotClass)}
                aria-hidden="true"
              />
              <span>{sourceBadge.label}</span>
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
              <span>{saveButtonLabel}</span>
            </Button>

            <Button variant="primary" size="sm" onClick={handleDownloadReadme}>
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t("readme.download")}</span>
            </Button>
          </div>
        </div>

        {/* 5-Section Completeness Pills */}
        <div
          aria-label="README completeness checklist"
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

      {/* Unsaved Reminder Banner */}
      {hasUnsavedChanges ? (
        <div
          role="status"
          data-testid="readme-unsaved-reminder"
          className="mx-lg sm:mx-xl mt-md rounded border border-amber-warning/50 bg-warning-container px-lg py-sm flex items-center gap-sm text-on-warning-container"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-label text-label-sm">
            {t("cv.unsavedPrefix")} <strong>{t("common.saveChanges")}</strong>{" "}
            {t("cv.unsavedSuffix")}
          </span>
        </div>
      ) : null}

      {/* Banners */}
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
          aria-label="Raw Markdown Editor"
          className="bg-light-surface border-b lg:border-b-0 lg:border-r border-light-outline flex flex-col min-w-0"
        >
          <div className="px-lg py-sm bg-light-background border-b border-light-outline flex items-center justify-between gap-sm">
            <span className="font-code text-code-sm text-light-on-surface">
              {t("readme.editor.rawHeader")}
            </span>
            <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums">
              {t("readme.editor.stats", { lines, words })}
            </span>
          </div>
          <textarea
            aria-label="Raw Markdown Editor"
            value={markdown}
            maxLength={MAX_README_MARKDOWN_LENGTH}
            spellCheck={false}
            onChange={(e) => handleMarkdownChange(e.target.value)}
            placeholder="# Project Title&#10;&#10;Write your GitHub-Flavored Markdown here..."
            className="flex-1 w-full min-h-[560px] lg:min-h-[700px] p-lg bg-light-surface font-code text-code-md text-light-on-surface leading-relaxed resize-y focus:outline-none focus:ring-1 focus:ring-inset focus:ring-light-primary"
          />
        </section>

        {/* Right Pane: Live GitHub Flavored Markdown (GFM) Preview */}
        <section aria-label="GitHub Preview" className="bg-light-surface flex flex-col min-w-0">
          <div className="px-lg py-sm bg-light-background border-b border-light-outline flex items-center justify-between gap-sm">
            <span className="font-code text-code-sm text-light-on-surface">
              {t("readme.editor.previewHeader")}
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

