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
import {
  GuardedDashboardLink,
  useRegisterUnsavedGuard,
} from "@/components/dashboard/UnsavedChangesContext";
import { ReadmePreview } from "@/components/readme/ReadmePreview";
import {
  MAX_README_MARKDOWN_LENGTH,
  evaluateProfileReadmeCompleteness,
  type ProfileReadmeCompleteness,
  type ProfileReadmeProfileInfo,
  type ProfileReadmeSourceSummary,
  type SerializedProfileReadmeDraft,
} from "@/services/profile-readme-template";
import { cn } from "@/lib/utils";

export interface ProfileReadmeStudioClientProps {
  initialDraft: SerializedProfileReadmeDraft;
  initialSourceSummary: ProfileReadmeSourceSummary;
  profile: ProfileReadmeProfileInfo;
  firstRepositoryId: string | null;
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

function getHydrationBadge(summary: ProfileReadmeSourceSummary): {
  label: string;
  dotClass: string;
  badgeClass: string;
} {
  if (summary.hydrationLevel === "ai-grounded") {
    const noun = summary.analyzedRepoCount === 1 ? "analyzed repo" : "analyzed repos";
    return {
      label: `Grounded in ${summary.analyzedRepoCount} ${noun}`,
      dotClass: "bg-emerald-success",
      badgeClass: "bg-success-container text-on-success-container",
    };
  }
  if (summary.hydrationLevel === "metadata") {
    return {
      label: "Metadata & CV draft",
      dotClass: "bg-light-primary",
      badgeClass: "bg-light-primary-container text-light-on-primary-container",
    };
  }
  return {
    label: "Starter profile draft",
    dotClass: "bg-slate-muted",
    badgeClass: "bg-light-surface-subtle text-light-on-surface-muted border border-light-outline",
  };
}

export function ProfileReadmeStudioClient({
  initialDraft,
  initialSourceSummary,
  profile,
  firstRepositoryId,
}: ProfileReadmeStudioClientProps) {
  const [markdown, setMarkdown] = useState<string>(initialDraft.markdownContent);
  const [savedMarkdown, setSavedMarkdown] = useState<string>(initialDraft.markdownContent);
  const [sourceSummary, setSourceSummary] =
    useState<ProfileReadmeSourceSummary>(initialSourceSummary);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const completeness = useMemo(() => evaluateProfileReadmeCompleteness(markdown), [markdown]);
  const { lines, words } = useMemo(() => countLinesAndWords(markdown), [markdown]);
  const hydrationBadge = useMemo(() => getHydrationBadge(sourceSummary), [sourceSummary]);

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
        setErrorBanner(formatApiError(body, "Unable to save Profile README draft."));
        return false;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      if (body.sourceSummary) {
        setSourceSummary(body.sourceSummary);
      }
      setSaveStatus("saved");
      return true;
    } catch {
      setSaveStatus("error");
      setErrorBanner("Network error while saving Profile README draft. Please try again.");
      return false;
    }
  }, [markdown]);

  useRegisterUnsavedGuard({
    isDirty: hasUnsavedChanges,
    pageLabel: "Profile README",
    onSave: handleSaveDraft,
  });

  const handleRegenerate = async () => {
    if (
      hasUnsavedChanges &&
      typeof window !== "undefined" &&
      !window.confirm(
        "Regenerating will replace your current Profile README content with a fresh grounded draft from your repositories, CV skills, and portfolio. Continue?"
      )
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
        setErrorBanner(formatApiError(body, "Unable to regenerate Profile README.md."));
        return;
      }

      setMarkdown(body.draft.markdownContent);
      setSavedMarkdown(body.draft.markdownContent);
      if (body.sourceSummary) {
        setSourceSummary(body.sourceSummary);
      }
      setSaveStatus("saved");
      setNoticeBanner(
        "Profile README.md regenerated from your latest synced repositories, CV skills, and portfolio."
      );
    } catch {
      setErrorBanner("Network error while regenerating Profile README.md. Please try again.");
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleCopyMarkdown = async () => {
    setErrorBanner(null);
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      setErrorBanner("Clipboard access is unavailable in this browser context.");
      return;
    }
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorBanner("Failed to copy Markdown to clipboard. Please copy manually.");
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
    { key: "intro", label: "Intro & Bio", present: completeness.intro },
    { key: "socialLinks", label: "Social Links", present: completeness.socialLinks },
    { key: "techStack", label: "Tech Stack", present: completeness.techStack },
    { key: "languageStats", label: "Language Stats", present: completeness.languageStats },
    { key: "featuredProjects", label: "Featured Projects", present: completeness.featuredProjects },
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
            <span>Repository README</span>
          </GuardedDashboardLink>
          <span
            aria-current="page"
            className="inline-flex items-center gap-xs px-md py-xs rounded-xs bg-light-surface text-light-on-surface border border-light-outline shadow-sm font-label text-label-sm"
          >
            <UserRound className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
            <span>Profile README (@{profile.username})</span>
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
              {saveStatus === "saved" && "Saved"}
              {saveStatus === "saving" && "Saving..."}
              {saveStatus === "unsaved" && "Unsaved changes"}
              {saveStatus === "error" && "Save failed"}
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
              <span>Regenerate</span>
            </Button>

            <Button variant="secondary" size="sm" onClick={handleCopyMarkdown}>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-success" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? "Copied!" : "Copy Markdown"}</span>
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
              <span>{hasUnsavedChanges ? "Save Changes" : "Save Draft"}</span>
            </Button>

            <Button variant="primary" size="sm" onClick={handleDownloadReadme}>
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download README.md</span>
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
            {completeness.completedCount}/{completeness.totalCount} sections
          </span>
          {!completeness.hasBalancedCodeFences ? (
            <span className="px-sm py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
              Unclosed code fence
            </span>
          ) : null}
          {!completeness.hasValidGfmTables ? (
            <span className="px-sm py-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
              Check GFM table columns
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
            You have unsaved changes — click <strong>Save Changes</strong> above so your edits are
            not lost.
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
              Want richer, AI-grounded project highlights and tech badges? Sync &amp; analyze your
              repositories or fill out your skills in CV Builder, then click{" "}
              <strong>Regenerate</strong>.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-sm shrink-0">
            <GuardedDashboardLink
              href="/dashboard"
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-sm transition-colors duration-state-change"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sync &amp; Analyze Repositories</span>
            </GuardedDashboardLink>
            <GuardedDashboardLink
              href="/dashboard/cv"
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-surface text-light-on-surface border border-light-outline hover:border-light-primary font-label text-label-sm transition-colors duration-state-change"
            >
              <span>CV Builder</span>
            </GuardedDashboardLink>
          </div>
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
              How to publish <span className="font-code">{profileRepoSlug}/README.md</span> on
              GitHub (1-minute guide)
            </span>
            <ChevronDown
              className="w-4 h-4 text-light-on-surface-muted shrink-0"
              aria-hidden="true"
            />
          </summary>
          <ol className="list-decimal pl-lg pt-sm pb-xs flex flex-col gap-xs font-body text-body-md text-light-on-surface-muted">
            <li>
              Create a new <strong>public</strong> GitHub repository named exactly{" "}
              <code className="font-code text-code-sm text-light-on-surface bg-light-background px-xs py-0.5 rounded-xs">
                {profile.username}
              </code>{" "}
              (so its path is{" "}
              <code className="font-code text-code-sm text-light-on-surface bg-light-background px-xs py-0.5 rounded-xs">
                {profileRepoSlug}
              </code>
              ) and initialize it with a README.{" "}
              <a
                href="https://github.com/new"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-xs text-light-primary underline hover:text-indigo-hover font-label text-label-sm"
              >
                <span>Open github.com/new</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </li>
            <li>
              Click <strong>Copy Markdown</strong> or <strong>Download README.md</strong> above and
              replace the contents of <code className="font-code text-code-sm">README.md</code> in{" "}
              <code className="font-code text-code-sm">{profileRepoSlug}</code>.
            </li>
            <li>
              Commit directly to <code className="font-code text-code-sm">main</code> — GitHub will
              immediately display this README at the top of your profile page.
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
            aria-label="Dismiss error"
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
            aria-label="Dismiss notice"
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
              {profileRepoSlug}/README.md (Raw Markdown)
            </span>
            <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums shrink-0">
              {lines} lines · {words} words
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
              GitHub Profile Preview (GFM)
            </span>
            <span className="font-label text-label-sm text-light-on-surface-muted">
              Live rendered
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

