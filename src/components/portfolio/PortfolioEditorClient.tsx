"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PortfolioStatus, PortfolioTheme } from "@prisma/client";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderGit2,
  Globe,
  Loader2,
  Monitor,
  Save,
  Smartphone,
} from "lucide-react";
import type {
  CvData,
  SerializedPortfolio,
} from "@/services/portfolio.service";
import {
  buildPublicPortfolioViewModel,
  type PortfolioProfileMeta,
  type ProjectRepoMeta,
} from "@/components/portfolio/portfolio-view";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { useUnsavedChanges } from "@/components/dashboard/UnsavedChangesContext";
import { DEFAULT_LOCALE, t as translate, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

export interface PortfolioEditorClientProps {
  initialPortfolio: SerializedPortfolio;
  initialCvData: CvData;
  initialProfile: PortfolioProfileMeta;
  projectRepoMeta: Record<string, ProjectRepoMeta>;
  analyzedRepoCount: number;
  appBaseUrl?: string;
}

type SaveState = "saved" | "dirty" | "saving" | "error";
type PreviewViewport = "desktop" | "mobile";

export interface PortfolioErrorIssue {
  path?: string;
  message?: string;
}

export function formatPortfolioSaveError(
  payload: {
    error?: string;
    issues?: PortfolioErrorIssue[];
  } | null,
  locale: Locale = DEFAULT_LOCALE
): string {
  const baseMessage =
    typeof payload?.error === "string" && payload.error.trim().length > 0
      ? payload.error.trim()
      : locale === "en"
        ? "Could not save portfolio settings. Please verify your inputs."
        : translate(locale, "portfolio.error.saveFailed");

  if (!Array.isArray(payload?.issues) || payload.issues.length === 0) {
    return baseMessage;
  }

  const formattedIssues = payload.issues
    .map((issue) => {
      const msg = typeof issue?.message === "string" ? issue.message.trim() : "";
      if (!msg) return "";
      const fieldPath = typeof issue?.path === "string" ? issue.path.trim() : "";
      return fieldPath ? `${fieldPath}: ${msg}` : msg;
    })
    .filter(Boolean);

  if (formattedIssues.length === 0) {
    return baseMessage;
  }

  return `${baseMessage} (${formattedIssues.join("; ")})`;
}

function formatPublicUrlDisplay(appBaseUrl: string, slug: string): {
  publicPath: string;
  fullUrl: string;
  displayLabel: string;
} {
  const publicPath = `/u/${encodeURIComponent(slug)}`;
  const trimmedBase = appBaseUrl.trim().replace(/\/+$/, "");
  if (trimmedBase && /^https?:\/\//i.test(trimmedBase)) {
    const fullUrl = `${trimmedBase}${publicPath}`;
    const displayLabel = fullUrl.replace(/^https?:\/\//i, "");
    return { publicPath, fullUrl, displayLabel };
  }
  return {
    publicPath,
    fullUrl: publicPath,
    displayLabel: publicPath,
  };
}

export function PortfolioEditorClient({
  initialPortfolio,
  initialCvData,
  initialProfile,
  projectRepoMeta,
  analyzedRepoCount,
  appBaseUrl = "",
}: PortfolioEditorClientProps) {
  const { locale, t } = useLocale();
  const { refreshRouter } = useUnsavedChanges();
  const [slug] = useState(initialPortfolio.slug);
  const [theme, setTheme] = useState<PortfolioTheme>(initialPortfolio.theme);
  const [status, setStatus] = useState<PortfolioStatus>(initialPortfolio.status);
  const [cvData, setCvData] = useState<CvData>(initialCvData);
  const [bio, setBio] = useState(initialProfile.bio);
  const [showCvDownload, setShowCvDownload] = useState(initialProfile.showCvDownload);
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");

  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const publishSwitchRef = useRef<HTMLButtonElement | null>(null);

  const { publicPath, fullUrl, displayLabel } = useMemo(
    () => formatPublicUrlDisplay(appBaseUrl, slug),
    [appBaseUrl, slug]
  );

  const visibleProjectCount = useMemo(
    () => cvData.projects.filter((project) => project.visible).length,
    [cvData.projects]
  );

  const liveViewModel = useMemo(
    () =>
      buildPublicPortfolioViewModel({
        slug,
        theme,
        profile: {
          ...initialProfile,
          bio,
          showCvDownload,
        },
        cvData,
        projectRepoMeta,
      }),
    [slug, theme, initialProfile, bio, showCvDownload, cvData, projectRepoMeta]
  );

  const markDirty = () => {
    setSaveState("dirty");
    setErrorMessage(null);
    setStatusNotice(null);
  };

  const handleThemeSelect = (nextTheme: PortfolioTheme) => {
    if (nextTheme === theme) return;
    setTheme(nextTheme);
    markDirty();
  };

  const handleHeadlineChange = (value: string) => {
    setCvData((prev) => ({
      ...prev,
      header: {
        ...prev.header,
        headline: value,
      },
    }));
    markDirty();
  };

  const handleLinkedinChange = (value: string) => {
    setCvData((prev) => ({
      ...prev,
      header: {
        ...prev.header,
        linkedinUrl: value,
      },
    }));
    markDirty();
  };

  const handleBioChange = (value: string) => {
    setBio(value);
    markDirty();
  };

  const handleToggleShowCvDownload = (checked: boolean) => {
    setShowCvDownload(checked);
    markDirty();
  };

  const handleToggleProjectVisible = (repositoryId: string, checked: boolean) => {
    setCvData((prev) => ({
      ...prev,
      projects: prev.projects.map((project) =>
        project.repositoryId === repositoryId ? { ...project, visible: checked } : project
      ),
    }));
    markDirty();
  };

  const handleMoveProject = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= cvData.projects.length) {
      return;
    }
    setCvData((prev) => {
      const next = [...prev.projects];
      const [moved] = next.splice(index, 1);
      if (!moved) return prev;
      next.splice(targetIndex, 0, moved);
      return {
        ...prev,
        projects: next.map((project, idx) => ({ ...project, order: idx })),
      };
    });
    markDirty();
  };

  const persistPortfolio = async (overrides?: {
    status?: PortfolioStatus;
    theme?: PortfolioTheme;
  }): Promise<boolean> => {
    const targetStatus = overrides?.status ?? status;
    const targetTheme = overrides?.theme ?? theme;

    setSaveState("saving");
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const response = await fetch("/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          theme: targetTheme,
          status: targetStatus,
          bio,
          showCvDownload,
          cvDataJson: cvData,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            issues?: PortfolioErrorIssue[];
            portfolio?: SerializedPortfolio;
            cvData?: CvData;
            profile?: PortfolioProfileMeta;
          }
        | null;

      if (!response.ok) {
        setSaveState("error");
        setErrorMessage(
          locale === "en"
            ? formatPortfolioSaveError(payload)
            : formatPortfolioSaveError(payload, locale)
        );
        return false;
      }

      if (payload?.portfolio) {
        setTheme(payload.portfolio.theme);
        setStatus(payload.portfolio.status);
      } else {
        setTheme(targetTheme);
        setStatus(targetStatus);
      }
      if (payload?.cvData) {
        setCvData(payload.cvData);
      }
      if (payload?.profile) {
        setBio(payload.profile.bio);
        setShowCvDownload(payload.profile.showCvDownload);
      }

      setSaveState("saved");
      refreshRouter();
      return true;
    } catch {
      setSaveState("error");
      setErrorMessage(t("portfolio.error.saveNetwork"));
      return false;
    }
  };

  const handleTogglePublish = async () => {
    if (isTogglingStatus || saveState === "saving") {
      return;
    }
    const previousStatus = status;
    const nextStatus: PortfolioStatus = status === "PUBLISHED" ? "DRAFT" : "PUBLISHED";

    setStatus(nextStatus);
    setIsTogglingStatus(true);

    const ok = await persistPortfolio({ status: nextStatus });
    if (!ok) {
      setStatus(previousStatus);
    } else {
      setStatusNotice(
        nextStatus === "PUBLISHED"
          ? t("portfolio.notice.published", { url: displayLabel })
          : t("portfolio.notice.unpublished")
      );
    }
    setIsTogglingStatus(false);
  };

  const handleSaveClick = async () => {
    const ok = await persistPortfolio();
    if (ok) {
      setStatusNotice(t("portfolio.notice.saved"));
    }
  };

  const handleCopyUrl = async () => {
    const urlToCopy =
      fullUrl.startsWith("http://") || fullUrl.startsWith("https://")
        ? fullUrl
        : typeof window !== "undefined"
          ? `${window.location.origin}${publicPath}`
          : publicPath;

    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard blocked in restricted browser context
    }
  };

  const handleDraftOpenHint = () => {
    setErrorMessage(null);
    setStatusNotice(t("portfolio.notice.draftOpenHint"));
    publishSwitchRef.current?.focus();
  };

  const isPublished = status === "PUBLISHED";

  return (
    <div className="flex flex-col min-h-full">
      {/* Top Publishing Bar */}
      <header className="bg-light-surface border-b border-light-outline px-lg sm:px-xl py-md flex flex-wrap items-center justify-between gap-md">
        <div className="flex flex-wrap items-center gap-md min-w-0">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            {t("portfolio.title")}
          </h1>

          <div className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-background border border-light-outline max-w-full">
            <span className="font-code text-code-sm text-light-on-surface truncate">
              {displayLabel}
            </span>
            <button
              type="button"
              onClick={handleCopyUrl}
              aria-label={copiedUrl ? "Portfolio URL copied" : "Copy portfolio URL"}
              title={copiedUrl ? t("common.copied") : t("portfolio.callout.copyUrlCta")}
              className="text-light-on-surface-muted hover:text-light-on-surface p-0.5 transition-colors duration-state-change shrink-0"
            >
              {copiedUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-success" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {isPublished ? (
            <a
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open public portfolio in new tab"
              title="Open public portfolio in new tab"
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-sm transition-colors duration-state-change shrink-0"
            >
              <span>{t("portfolio.openLive")}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={handleDraftOpenHint}
              title={t("portfolio.publishToOpenTitle")}
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-surface-subtle text-light-on-surface-muted border border-light-outline hover:border-light-outline-strong hover:text-light-on-surface font-label text-label-sm transition-colors duration-state-change shrink-0"
            >
              <span>{t("portfolio.publishToOpen")}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-md">
          <span
            data-testid="portfolio-status-badge"
            className={
              isPublished
                ? "inline-flex items-center gap-xs px-sm py-xs rounded-full bg-success-container text-on-success-container font-label text-label-sm"
                : "inline-flex items-center gap-xs px-sm py-xs rounded-full bg-light-surface-subtle text-light-on-surface-muted border border-light-outline font-label text-label-sm"
            }
          >
            <span
              className={
                isPublished
                  ? "w-1.5 h-1.5 rounded-full bg-emerald-success"
                  : "w-1.5 h-1.5 rounded-full bg-slate-muted"
              }
              aria-hidden="true"
            />
            <span>{isPublished ? t("portfolio.status.published") : t("portfolio.status.draft")}</span>
          </span>

          <div className="inline-flex items-center gap-xs">
            <span className="font-label text-label-sm text-light-on-surface">
              {t("portfolio.publishLabel")}
            </span>
            <button
              ref={publishSwitchRef}
              type="button"
              role="switch"
              aria-checked={isPublished}
              aria-label="Publish public portfolio"
              disabled={isTogglingStatus || saveState === "saving"}
              onClick={handleTogglePublish}
              className={`inline-flex items-center w-10 h-5 rounded-full p-0.5 transition-colors duration-state-change focus:outline-none focus:ring-2 focus:ring-light-primary focus:ring-offset-1 disabled:opacity-60 ${
                isPublished
                  ? "bg-light-primary justify-end"
                  : "bg-light-outline-strong justify-start"
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-light-surface shadow-sm" />
            </button>
          </div>

          <span className="font-label text-label-sm text-light-on-surface-muted hidden sm:inline">
            {saveState === "saving"
              ? t("common.saving")
              : saveState === "dirty"
                ? t("common.unsavedChanges")
                : saveState === "error"
                  ? t("common.saveFailed")
                  : t("common.saved")}
          </span>

          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={saveState === "saving" || isTogglingStatus}
            onClick={handleSaveClick}
          >
            {saveState === "saving" ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{t("common.saveChanges")}</span>
          </Button>
        </div>
      </header>

      {/* Contextual Draft / Published Status Callout Banner */}
      {isPublished ? (
        <div
          data-testid="portfolio-live-callout"
          className="bg-success-container/50 text-on-success-container border-b border-emerald-success/30 px-lg sm:px-xl py-sm flex flex-wrap items-center justify-between gap-sm"
        >
          <div className="flex items-center gap-sm font-body text-body-md min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-success shrink-0" aria-hidden="true" />
            <span>
              {t("portfolio.callout.livePrefix")}{" "}
              <strong>{t("portfolio.status.published")}</strong> {t("portfolio.callout.liveMid")}{" "}
              <span className="font-code text-code-sm">{displayLabel}</span>.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-sm shrink-0">
            <a
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-surface text-light-on-surface border border-light-outline hover:border-light-primary font-label text-label-sm transition-colors duration-state-change"
            >
              <span>{t("portfolio.callout.openLiveCta")}</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-surface text-light-on-surface border border-light-outline hover:border-light-primary font-label text-label-sm transition-colors duration-state-change"
            >
              {copiedUrl ? (
                <Check className="w-3.5 h-3.5 text-emerald-success" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedUrl ? t("common.copied") : t("portfolio.callout.copyUrlCta")}</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="portfolio-draft-callout"
          className="bg-warning-container/60 text-on-warning-container border-b border-amber-warning/40 px-lg sm:px-xl py-sm flex flex-wrap items-center justify-between gap-sm"
        >
          <div className="flex items-center gap-sm font-body text-body-md min-w-0">
            <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {t("portfolio.callout.draftPrefix")}{" "}
              <strong>{t("portfolio.status.draft")}</strong> {t("portfolio.callout.draftSuffix")}
            </span>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isTogglingStatus || saveState === "saving"}
            onClick={handleTogglePublish}
            className="shrink-0"
          >
            {isTogglingStatus ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{t("portfolio.callout.publishLiveCta")}</span>
          </Button>
        </div>
      )}

      {/* Feedback Banners */}
      {errorMessage ? (
        <div
          role="alert"
          className="bg-error-container text-on-error-container border-b border-light-outline px-lg sm:px-xl py-sm flex flex-wrap items-center justify-between gap-sm"
        >
          <div className="flex items-center gap-sm font-label text-label-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          {visibleProjectCount === 0 ? (
            <Link
              href="/dashboard"
              className="font-label text-label-sm underline hover:opacity-80 shrink-0"
            >
              {t("portfolio.error.goToRepos")}
            </Link>
          ) : null}
        </div>
      ) : null}

      {statusNotice && !errorMessage ? (
        <div
          role="status"
          className="bg-light-primary-container text-light-on-primary-container border-b border-light-outline px-lg sm:px-xl py-xs font-label text-label-sm"
        >
          {statusNotice}
        </div>
      ) : null}

      {/* Split Layout: 5 cols Left Configuration / 7 cols Right Live Preview */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-12">
        {/* Left Configuration Panel (5 cols) */}
        <section
          aria-label="Portfolio configuration"
          className="xl:col-span-5 bg-light-surface border-b xl:border-b-0 xl:border-r border-light-outline p-lg sm:p-xl flex flex-col gap-xl"
        >
          {/* Theme Selection */}
          <div className="flex flex-col gap-md">
            <h2 className="font-title text-title-md text-light-on-surface">
              {t("portfolio.section.theme")}
            </h2>
            <div className="grid grid-cols-2 gap-md">
              <button
                type="button"
                aria-pressed={theme === "MINIMAL_LIGHT"}
                onClick={() => handleThemeSelect("MINIMAL_LIGHT")}
                className={`text-left bg-light-surface rounded p-md flex flex-col gap-sm transition-colors duration-state-change ${
                  theme === "MINIMAL_LIGHT"
                    ? "border-2 border-light-primary"
                    : "border border-light-outline hover:border-light-outline-strong"
                }`}
              >
                <div className="bg-light-background border border-light-outline rounded-xs p-sm flex flex-col gap-xs">
                  <span className="w-6 h-1.5 rounded-full bg-light-primary" />
                  <span className="w-full h-1.5 rounded-full bg-light-outline" />
                  <span className="w-3/4 h-1.5 rounded-full bg-light-outline" />
                </div>
                <div className="flex items-center justify-between gap-xs">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t("portfolio.theme.minimalLight")}
                  </span>
                  {theme === "MINIMAL_LIGHT" ? (
                    <span className="font-label text-label-sm text-light-primary">
                      {t("common.active")}
                    </span>
                  ) : null}
                </div>
              </button>

              <button
                type="button"
                aria-pressed={theme === "DEVELOPER_DARK"}
                onClick={() => handleThemeSelect("DEVELOPER_DARK")}
                className={`text-left bg-light-surface rounded p-md flex flex-col gap-sm transition-colors duration-state-change ${
                  theme === "DEVELOPER_DARK"
                    ? "border-2 border-light-primary"
                    : "border border-light-outline hover:border-light-outline-strong"
                }`}
              >
                <div className="bg-dark-background border border-dark-outline rounded-xs p-sm flex flex-col gap-xs">
                  <span className="w-6 h-1.5 rounded-full bg-dark-secondary" />
                  <span className="w-full h-1.5 rounded-full bg-dark-outline-strong" />
                  <span className="w-3/4 h-1.5 rounded-full bg-dark-outline-strong" />
                </div>
                <div className="flex items-center justify-between gap-xs">
                  <span className="font-label text-label-sm text-light-on-surface">
                    {t("portfolio.theme.developerDark")}
                  </span>
                  {theme === "DEVELOPER_DARK" ? (
                    <span className="font-label text-label-sm text-light-primary">
                      {t("common.active")}
                    </span>
                  ) : null}
                </div>
              </button>
            </div>
          </div>

          {/* Profile Bio & Links */}
          <div className="flex flex-col gap-md border-t border-light-outline pt-lg">
            <h2 className="font-title text-title-md text-light-on-surface">
              {t("portfolio.section.bioAndLinks")}
            </h2>

            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                {t("portfolio.field.headline")}
              </span>
              <input
                type="text"
                maxLength={180}
                value={cvData.header.headline}
                onChange={(e) => handleHeadlineChange(e.target.value)}
                placeholder="e.g., Software Engineering Senior · Full-Stack & DevOps"
                className="rounded-sm border border-light-outline bg-light-background px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-xs">
              <div className="flex items-center justify-between gap-sm">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t("portfolio.field.bio")}
                </span>
                <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums">
                  {bio.length}/500
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={500}
                value={bio}
                onChange={(e) => handleBioChange(e.target.value)}
                placeholder={t("portfolio.field.bioPlaceholder")}
                className="rounded-sm border border-light-outline bg-light-background px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-xs">
              <span className="font-label text-label-sm text-light-on-surface">
                {t("portfolio.field.linkedin")}
              </span>
              <input
                type="url"
                maxLength={300}
                value={cvData.header.linkedinUrl}
                onChange={(e) => handleLinkedinChange(e.target.value)}
                placeholder="https://linkedin.com/in/your-handle"
                className="rounded-sm border border-light-outline bg-light-background px-md py-sm font-code text-code-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
            </label>

            <label className="inline-flex items-center gap-sm cursor-pointer pt-xs">
              <input
                type="checkbox"
                checked={showCvDownload}
                onChange={(e) => handleToggleShowCvDownload(e.target.checked)}
                className="w-4 h-4 rounded-xs border-light-outline-strong text-light-primary focus:ring-light-primary"
              />
              <span className="font-label text-label-sm text-light-on-surface">
                {t("portfolio.field.showCvDownload")}
              </span>
            </label>
          </div>

          {/* Visible Projects */}
          <div className="flex flex-col gap-md border-t border-light-outline pt-lg">
            <div className="flex items-center justify-between gap-sm">
              <h2 className="font-title text-title-md text-light-on-surface">
                {t("portfolio.section.visibleProjects")}
              </h2>
              <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums">
                {t("portfolio.projects.shownCount", {
                  visible: visibleProjectCount,
                  total: cvData.projects.length,
                })}
              </span>
            </div>

            {cvData.projects.length === 0 ? (
              <div className="bg-light-background border border-light-outline rounded p-lg flex flex-col items-start gap-sm">
                <div className="flex items-center gap-sm text-light-on-surface">
                  <FolderGit2 className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                  <span className="font-label text-label-lg">
                    {analyzedRepoCount === 0
                      ? t("portfolio.projects.emptyNoRepos")
                      : t("portfolio.projects.emptyNoProjects")}
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("portfolio.projects.emptyDesc")}
                </p>
                <Link
                  href="/dashboard"
                  className="font-label text-label-sm text-light-primary hover:underline"
                >
                  {t("portfolio.projects.openDashboard")}
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-sm">
                {cvData.projects.map((project, index) => (
                  <div
                    key={project.repositoryId}
                    className="flex items-center justify-between gap-sm bg-light-background border border-light-outline rounded-sm px-md py-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-code text-code-sm text-light-on-surface truncate">
                        {project.fullName || project.title}
                      </div>
                      <div className="font-label text-label-sm text-light-on-surface-muted truncate">
                        {project.title}
                      </div>
                    </div>

                    <div className="flex items-center gap-xs shrink-0">
                      <button
                        type="button"
                        aria-label={`Move ${project.fullName || project.title} up`}
                        disabled={index === 0}
                        onClick={() => handleMoveProject(index, -1)}
                        className="p-1 rounded-xs text-light-on-surface-muted hover:text-light-on-surface disabled:opacity-35 transition-colors duration-state-change"
                      >
                        <ArrowUp className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${project.fullName || project.title} down`}
                        disabled={index === cvData.projects.length - 1}
                        onClick={() => handleMoveProject(index, 1)}
                        className="p-1 rounded-xs text-light-on-surface-muted hover:text-light-on-surface disabled:opacity-35 transition-colors duration-state-change"
                      >
                        <ArrowDown className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <input
                        type="checkbox"
                        checked={project.visible}
                        onChange={(e) =>
                          handleToggleProjectVisible(project.repositoryId, e.target.checked)
                        }
                        aria-label={`Show ${project.fullName || project.title}`}
                        className="w-4 h-4 rounded-xs border-light-outline-strong text-light-primary focus:ring-light-primary"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Live Preview Canvas (7 cols) */}
        <section
          aria-label="Live Portfolio Preview"
          className="xl:col-span-7 bg-light-surface-subtle p-lg sm:p-xl flex flex-col gap-md min-w-0"
        >
          {/* Preview Toolbar */}
          <div className="bg-light-surface border border-light-outline rounded px-md py-sm flex items-center justify-between gap-md">
            <div className="flex items-center gap-xs shrink-0">
              <button
                type="button"
                aria-label="Desktop preview"
                aria-pressed={viewport === "desktop"}
                onClick={() => setViewport("desktop")}
                className={`p-xs rounded-xs transition-colors duration-state-change ${
                  viewport === "desktop"
                    ? "bg-light-primary-container text-light-on-primary-container"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                <Monitor className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mobile preview"
                aria-pressed={viewport === "mobile"}
                onClick={() => setViewport("mobile")}
                className={`p-xs rounded-xs transition-colors duration-state-change ${
                  viewport === "mobile"
                    ? "bg-light-primary-container text-light-on-primary-container"
                    : "text-light-on-surface-muted hover:text-light-on-surface"
                }`}
              >
                <Smartphone className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 max-w-md bg-light-background border border-light-outline rounded-full px-md py-xs text-center font-code text-code-sm text-light-on-surface-muted truncate">
              {fullUrl}
            </div>

            <span className="font-label text-label-sm text-light-on-surface-muted tabular-nums shrink-0">
              {viewport === "mobile" ? "375px" : "1280px"}
            </span>
          </div>

          {/* Embedded Browser Frame Preview */}
          <div
            data-preview-viewport={viewport}
            className={`transition-all duration-surface-enter ${
              viewport === "mobile" ? "max-w-[375px] mx-auto w-full" : "w-full"
            }`}
          >
            <div
              className={`border rounded-lg shadow-md overflow-hidden ${
                theme === "DEVELOPER_DARK"
                  ? "border-dark-outline bg-dark-background"
                  : "border-light-outline bg-light-surface"
              }`}
            >
              {theme === "DEVELOPER_DARK" ? (
                <DeveloperDarkTheme
                  portfolio={liveViewModel}
                  embedded
                  forceSingleColumn={viewport === "mobile"}
                />
              ) : (
                <MinimalLightTheme
                  portfolio={liveViewModel}
                  embedded
                  forceSingleColumn={viewport === "mobile"}
                />
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

