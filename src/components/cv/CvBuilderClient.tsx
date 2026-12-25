"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { AnalysisProvider } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import { QUOTA_UPDATED_EVENT } from "@/components/dashboard/SidebarQuotaIndicator";
import {
  GuardedDashboardLink,
  useRegisterUnsavedGuard,
  useUnsavedChanges,
} from "@/components/dashboard/UnsavedChangesContext";
import type {
  CvData,
  CvEducationItem,
  CvExperienceItem,
  CvProjectItem,
  CvSkills,
} from "@/services/portfolio.service";
import { cn } from "@/lib/utils";

export interface CvBuilderClientProps {
  initialCvData: CvData;
  initialAnalyzedRepoCount: number;
  username: string;
}

type SaveState = "saved" | "unsaved" | "saving" | "error";
type SkillCategory = keyof CvSkills;

interface AnalyzeApiResponse {
  analysis: {
    projectTitle: string;
    techStack: string[];
    cvHighlights: string[];
    confidenceScore: number;
  };
  providerUsed: AnalysisProvider;
  quota?: {
    remaining: number;
    limit: number;
  };
  error?: string;
}

interface PortfolioPutResponse {
  cvData: CvData;
  analyzedRepoCount: number;
  error?: string;
  issues?: Array<{ path: string; message: string }>;
}

const MAX_HIGHLIGHT_LENGTH = 320;

function formatApiError(
  body: { error?: string; issues?: Array<{ path: string; message: string }> },
  fallback: string
): string {
  const firstIssue = body.issues?.[0];
  if (firstIssue?.message) {
    return firstIssue.path
      ? `${body.error ?? fallback} (${firstIssue.path}: ${firstIssue.message})`
      : `${body.error ?? fallback} (${firstIssue.message})`;
  }
  return body.error ?? fallback;
}

function parseHighlightsTextarea(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*]\s*/, "").trim().slice(0, MAX_HIGHLIGHT_LENGTH))
    .filter((line) => line.length > 0)
    .slice(0, 8);
}

function formatHighlightsTextarea(highlights: readonly string[]): string {
  return highlights.map((line) => `- ${line}`).join("\n");
}

function getProviderBadgeMeta(
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
  providerUsed?: AnalysisProvider,
  confidenceScore?: number
): { label: string; className: string } | null {
  if (!providerUsed) {
    return null;
  }
  const groundedPct =
    typeof confidenceScore === "number" && Number.isFinite(confidenceScore)
      ? Math.round(confidenceScore * 100)
      : null;

  if (providerUsed === "GEMINI") {
    return {
      label:
        groundedPct !== null
          ? t("cv.badge.geminiGrounded", { pct: groundedPct })
          : t("cv.badge.gemini"),
      className: "bg-success-container text-on-success-container",
    };
  }
  if (providerUsed === "GROQ") {
    return {
      label:
        groundedPct !== null
          ? t("cv.badge.groqGrounded", { pct: groundedPct })
          : t("cv.badge.groq"),
      className: "bg-light-primary-container text-light-on-primary-container",
    };
  }
  return {
    label: t("dashboard.badge.ruleFallback"),
    className: "bg-warning-container text-on-warning-container",
  };
}

const SKILL_BUCKET_CONFIG: ReadonlyArray<{
  key: SkillCategory;
  labelKey: TranslationKey;
  placeholder: string;
  examples: readonly string[];
}> = [
  {
    key: "languages",
    labelKey: "cv.skills.languages",
    placeholder: "e.g., TypeScript, Java, Python",
    examples: ["TypeScript", "Java", "Python"],
  },
  {
    key: "frameworks",
    labelKey: "cv.skills.frameworks",
    placeholder: "e.g., Next.js, Spring Boot, React",
    examples: ["Next.js", "Spring Boot", "React"],
  },
  {
    key: "devopsAndDb",
    labelKey: "cv.skills.devopsAndDb",
    placeholder: "e.g., PostgreSQL, Docker, Maven",
    examples: ["PostgreSQL", "Docker", "Maven"],
  },
];

function makeClientItemId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function CvBuilderClient({
  initialCvData,
  initialAnalyzedRepoCount,
  username,
}: CvBuilderClientProps) {
  const { locale, t } = useLocale();
  const { refreshRouter } = useUnsavedChanges();
  const [cvData, setCvData] = useState<CvData>(initialCvData);
  const [analyzedRepoCount, setAnalyzedRepoCount] = useState<number>(initialAnalyzedRepoCount);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [reanalyzingRepoId, setReanalyzingRepoId] = useState<string | null>(null);

  const [rowSkillInputs, setRowSkillInputs] = useState<Record<SkillCategory, string>>({
    languages: "",
    frameworks: "",
    devopsAndDb: "",
  });
  const [rowSkillFeedback, setRowSkillFeedback] = useState<
    Partial<Record<SkillCategory, string>>
  >({});
  const [projectTagInputs, setProjectTagInputs] = useState<Record<string, string>>({});
  const [highlightDrafts, setHighlightDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const project of initialCvData.projects) {
      map[project.repositoryId] = formatHighlightsTextarea(project.highlights);
    }
    for (const exp of initialCvData.experience) {
      map[exp.id] = formatHighlightsTextarea(exp.highlights);
    }
    return map;
  });

  const latestCvRef = useRef<CvData>(cvData);
  latestCvRef.current = cvData;

  const persistCv = useCallback(async (payload: CvData): Promise<boolean> => {
    setSaveState("saving");
    setErrorBanner(null);
    try {
      const response = await fetch("/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cvDataJson: payload }),
      });

      const body = (await response.json()) as PortfolioPutResponse;
      if (!response.ok) {
        setSaveState("error");
        setErrorBanner(formatApiError(body, t("cv.error.saveFailed")));
        return false;
      }

      setAnalyzedRepoCount(body.analyzedRepoCount);
      setSaveState("saved");
      refreshRouter();
      return true;
    } catch {
      setSaveState("error");
      setErrorBanner(t("cv.error.saveNetwork"));
      return false;
    }
  }, [refreshRouter, t]);

  useEffect(() => {
    if (saveState !== "unsaved" || typeof window === "undefined") {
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
  }, [saveState]);

  const applyCvUpdate = useCallback((updater: (prev: CvData) => CvData) => {
    const prev = latestCvRef.current;
    const next = updater(prev);
    if (next === prev) {
      return;
    }
    latestCvRef.current = next;
    setCvData(next);
    setSaveState("unsaved");
  }, []);

  const handleManualSave = useCallback(async (): Promise<boolean> => {
    return persistCv(latestCvRef.current);
  }, [persistCv]);

  useRegisterUnsavedGuard({
    isDirty: saveState === "unsaved",
    pageLabel: t("modal.page.cvBuilder"),
    onSave: handleManualSave,
  });

  const handleResetFromAi = async () => {
    setIsResetting(true);
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch("/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetFromAi: true }),
      });

      const body = (await response.json()) as PortfolioPutResponse;
      if (!response.ok) {
        setErrorBanner(body.error ?? t("cv.error.resetFailed"));
        return;
      }

      setCvData(body.cvData);
      setAnalyzedRepoCount(body.analyzedRepoCount);
      const nextDrafts: Record<string, string> = {};
      for (const project of body.cvData.projects) {
        nextDrafts[project.repositoryId] = formatHighlightsTextarea(project.highlights);
      }
      for (const exp of body.cvData.experience) {
        nextDrafts[exp.id] = formatHighlightsTextarea(exp.highlights);
      }
      setHighlightDrafts(nextDrafts);
      setSaveState("saved");
      setNoticeBanner(t("cv.notice.resetDone"));
      refreshRouter();
    } catch {
      setErrorBanner(t("cv.error.resetNetwork"));
    } finally {
      setIsResetting(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExporting(true);
    setErrorBanner(null);
    try {
      const response = await fetch("/api/portfolio/cv-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cvData: latestCvRef.current }),
      });

      if (!response.ok) {
        let message = t("cv.error.exportFailed");
        try {
          const errBody = (await response.json()) as {
            error?: string;
            issues?: Array<{ path: string; message: string }>;
          };
          message = formatApiError(errBody, message);
        } catch {
          // Fallback to default message
        }
        setErrorBanner(message);
        return;
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const safeName = username.replace(/[^a-zA-Z0-9_-]+/g, "-") || "resume";
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `GitFolio-CV-${safeName}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setErrorBanner(t("cv.error.exportNetwork"));
    } finally {
      setIsExporting(false);
    }
  };

  const handleAddSkill = (category: SkillCategory) => {
    const trimmed = (rowSkillInputs[category] ?? "").trim().slice(0, 60);
    if (!trimmed) {
      return;
    }

    const currentCv = latestCvRef.current;
    const allSkills = [
      ...currentCv.skills.languages,
      ...currentCv.skills.frameworks,
      ...currentCv.skills.devopsAndDb,
    ];
    const currentBucket = currentCv.skills[category];

    if (allSkills.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setRowSkillFeedback((prev) => ({
        ...prev,
        [category]:
          locale === "en"
            ? `"${trimmed}" is already listed in your skills.`
            : t("cv.skills.duplicate", { skill: trimmed }),
      }));
      return;
    }

    if (currentBucket.length >= 30) {
      setRowSkillFeedback((prev) => ({
        ...prev,
        [category]:
          locale === "en"
            ? "Maximum of 30 skills per category reached."
            : t("cv.skills.capReached"),
      }));
      return;
    }

    applyCvUpdate((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        [category]: [...prev.skills[category], trimmed],
      },
    }));
    setRowSkillInputs((prev) => ({ ...prev, [category]: "" }));
    setRowSkillFeedback((prev) => {
      if (!(category in prev)) return prev;
      const next = { ...prev };
      delete next[category];
      return next;
    });
  };

  const handleRemoveSkill = (category: SkillCategory, skillToRemove: string) => {
    applyCvUpdate((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        [category]: prev.skills[category].filter((item) => item !== skillToRemove),
      },
    }));
  };

  const handleMoveProject = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    applyCvUpdate((prev) => {
      const sorted = [...prev.projects].sort((a, b) => a.order - b.order);
      if (target < 0 || target >= sorted.length) {
        return prev;
      }
      const next = [...sorted];
      const moved = next[index]!;
      next[index] = next[target]!;
      next[target] = moved;
      return {
        ...prev,
        projects: next.map((project, idx) => ({ ...project, order: idx })),
      };
    });
  };

  const handleToggleProjectVisibility = (repositoryId: string) => {
    applyCvUpdate((prev) => ({
      ...prev,
      projects: prev.projects.map((project) =>
        project.repositoryId === repositoryId
          ? { ...project, visible: !project.visible }
          : project
      ),
    }));
  };

  const handleUpdateProject = (
    repositoryId: string,
    patch: Partial<CvProjectItem>
  ) => {
    applyCvUpdate((prev) => ({
      ...prev,
      projects: prev.projects.map((project) =>
        project.repositoryId === repositoryId ? { ...project, ...patch } : project
      ),
    }));
  };

  const handleAddProjectTag = (repositoryId: string) => {
    const tag = (projectTagInputs[repositoryId] ?? "").trim().slice(0, 60);
    if (!tag) {
      return;
    }
    applyCvUpdate((prev) => ({
      ...prev,
      projects: prev.projects.map((project) => {
        if (project.repositoryId !== repositoryId) {
          return project;
        }
        if (
          project.techStack.some((item) => item.toLowerCase() === tag.toLowerCase()) ||
          project.techStack.length >= 25
        ) {
          return project;
        }
        return {
          ...project,
          techStack: [...project.techStack, tag],
        };
      }),
    }));
    setProjectTagInputs((prev) => ({ ...prev, [repositoryId]: "" }));
  };

  const handleReanalyzeProject = async (repositoryId: string) => {
    setReanalyzingRepoId(repositoryId);
    setErrorBanner(null);
    setNoticeBanner(null);
    try {
      const response = await fetch("/api/agent/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryId, forceRefresh: true }),
      });

      const body = (await response.json()) as AnalyzeApiResponse;
      if (!response.ok) {
        setErrorBanner(body.error ?? t("cv.error.reanalyzeFailed"));
        return;
      }

      if (body.quota && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(QUOTA_UPDATED_EVENT, {
            detail: {
              remaining: body.quota.remaining,
              limit: body.quota.limit,
            },
          })
        );
      }

      const freshHighlights = body.analysis.cvHighlights
        .map((line) => line.trim().slice(0, MAX_HIGHLIGHT_LENGTH))
        .filter((line) => line.length > 0)
        .slice(0, 8);
      const safeTitle = body.analysis.projectTitle.trim().slice(0, 160);
      const safeStack = body.analysis.techStack
        .map((tag) => tag.trim().slice(0, 60))
        .filter((tag) => tag.length > 0)
        .slice(0, 25);

      setHighlightDrafts((prev) => ({
        ...prev,
        [repositoryId]: formatHighlightsTextarea(freshHighlights),
      }));

      applyCvUpdate((prev) => ({
        ...prev,
        projects: prev.projects.map((project) =>
          project.repositoryId === repositoryId
            ? {
                ...project,
                title: safeTitle || project.title,
                techStack: safeStack,
                highlights: freshHighlights,
                providerUsed: body.providerUsed,
                confidenceScore: body.analysis.confidenceScore,
              }
            : project
        ),
      }));

      if (body.providerUsed === "RULE_FALLBACK") {
        setNoticeBanner(t("cv.notice.ruleFallback"));
      }
    } catch {
      setErrorBanner(t("cv.error.reanalyzeNetwork"));
    } finally {
      setReanalyzingRepoId(null);
    }
  };

  const handleAddEducation = () => {
    const newEdu: CvEducationItem = {
      id: makeClientItemId("edu"),
      institution: "",
      major: "",
      periodOrGpa: "",
    };
    applyCvUpdate((prev) => ({
      ...prev,
      education: [...prev.education, newEdu],
    }));
  };

  const handleUpdateEducation = (id: string, patch: Partial<CvEducationItem>) => {
    applyCvUpdate((prev) => ({
      ...prev,
      education: prev.education.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const handleRemoveEducation = (id: string) => {
    applyCvUpdate((prev) => ({
      ...prev,
      education: prev.education.filter((item) => item.id !== id),
    }));
  };

  const handleAddExperience = () => {
    const newExp: CvExperienceItem = {
      id: makeClientItemId("exp"),
      organization: "",
      role: "",
      period: "",
      highlights: [],
    };
    setHighlightDrafts((prev) => ({ ...prev, [newExp.id]: "" }));
    applyCvUpdate((prev) => ({
      ...prev,
      experience: [...prev.experience, newExp],
    }));
  };

  const handleUpdateExperience = (id: string, patch: Partial<CvExperienceItem>) => {
    applyCvUpdate((prev) => ({
      ...prev,
      experience: prev.experience.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const handleRemoveExperience = (id: string) => {
    applyCvUpdate((prev) => ({
      ...prev,
      experience: prev.experience.filter((item) => item.id !== id),
    }));
  };

  const orderedProjects = [...cvData.projects].sort((a, b) => a.order - b.order);
  const repoCountLabel =
    analyzedRepoCount === 1
      ? t("cv.repoCountSingle")
      : t("cv.repoCountPlural", { count: analyzedRepoCount });
  const defaultSaveLabel = saveState === "unsaved" ? "Save Changes" : "Save";
  const saveButtonLabel =
    locale === "en"
      ? defaultSaveLabel
      : saveState === "unsaved"
        ? t("common.saveChanges")
        : t("common.save");

  return (
    <div className="flex flex-col min-h-full">
      {/* Top Action Bar */}
      <header className="bg-light-surface border-b border-light-outline px-lg sm:px-xl py-md flex flex-wrap items-center justify-between gap-md">
        <div className="flex flex-wrap items-center gap-md">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            {t("cv.title")}
          </h1>
          <span className="px-sm py-xs rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
            {repoCountLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-sm sm:gap-md">
          <span
            role="status"
            aria-live="polite"
            className={cn(
              "inline-flex items-center gap-xs font-label text-label-sm",
              saveState === "saved" && "text-on-success-container",
              saveState === "saving" && "text-light-on-surface-muted",
              saveState === "unsaved" && "text-on-warning-container",
              saveState === "error" && "text-on-error-container"
            )}
          >
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                saveState === "saved" && "bg-emerald-success",
                saveState === "saving" && "bg-light-primary animate-pulse",
                saveState === "unsaved" && "bg-amber-warning",
                saveState === "error" && "bg-light-error"
              )}
              aria-hidden="true"
            />
            {saveState === "saved" && t("common.saved")}
            {saveState === "saving" && t("common.saving")}
            {saveState === "unsaved" && t("common.unsavedChanges")}
            {saveState === "error" && t("common.saveFailed")}
          </span>

          <Button
            variant={saveState === "unsaved" ? "primary" : "secondary"}
            size="sm"
            onClick={handleManualSave}
            disabled={saveState === "saving" || isResetting}
            className={cn(
              saveState === "unsaved" &&
                "bg-amber-warning text-light-on-surface hover:bg-amber-warning/90 ring-2 ring-amber-warning/40"
            )}
          >
            {saveState === "unsaved" ? (
              <span
                className="w-2 h-2 rounded-full bg-light-on-surface animate-pulse shrink-0"
                aria-hidden="true"
              />
            ) : null}
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saveButtonLabel}</span>
          </Button>

          <Button
            variant="secondary"
            size="md"
            onClick={handleResetFromAi}
            disabled={isResetting || saveState === "saving"}
          >
            {isResetting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{t("cv.resetFromAi")}</span>
          </Button>

          <Button
            variant="primary"
            size="md"
            onClick={handleExportPdf}
            disabled={isExporting}
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isExporting ? t("cv.exporting") : t("cv.exportPdf")}</span>
          </Button>
        </div>
      </header>

      {/* Unsaved Reminder Banner */}
      {saveState === "unsaved" ? (
        <div
          role="status"
          data-testid="cv-unsaved-reminder"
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
          className="mx-lg sm:mx-xl mt-md rounded border border-amber-warning/40 bg-warning-container px-lg py-md flex items-center justify-between gap-md text-on-warning-container"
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

      {analyzedRepoCount === 0 ? (
        <div className="mx-lg sm:mx-xl mt-md rounded border border-light-outline bg-light-primary-container/60 px-lg py-md flex flex-wrap items-center justify-between gap-md">
          <div className="flex items-center gap-sm text-light-on-primary-container font-body text-body-md">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t("cv.emptyReposBanner")}</span>
          </div>
          <GuardedDashboardLink
            href="/dashboard"
            className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-sm"
          >
            {t("cv.emptyReposCta")}
          </GuardedDashboardLink>
        </div>
      ) : null}

      {/* 2-Column Split-Pane (5 cols Editor / 7 cols Live A4 Preview) */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 mt-md">
        {/* Left Column: Structured Form Editor */}
        <section
          aria-label="CV Form Editor"
          className="xl:col-span-5 bg-light-surface border-t border-b xl:border-b-0 xl:border-r border-light-outline p-lg sm:p-xl flex flex-col gap-lg"
        >
          {/* Section 1: Personal Header */}
          <details open className="bg-light-background border border-light-outline rounded p-lg">
            <summary className="font-title text-title-md text-light-on-surface cursor-pointer select-none flex items-center justify-between list-none">
              <span>{t("cv.section.header")}</span>
              <ChevronDown className="w-[18px] h-[18px] text-light-on-surface-muted" aria-hidden="true" />
            </summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-md pt-lg">
              <label className="flex flex-col gap-xs sm:col-span-2">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t("cv.field.fullName")}
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={cvData.header.fullName}
                  onChange={(e) =>
                    applyCvUpdate((prev) => ({
                      ...prev,
                      header: { ...prev.header, fullName: e.target.value.slice(0, 120) },
                    }))
                  }
                  placeholder="e.g. Nguyen Thanh Hai"
                  className="w-full rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-xs sm:col-span-2">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t("cv.field.headline")}
                </span>
                <input
                  type="text"
                  maxLength={180}
                  value={cvData.header.headline}
                  onChange={(e) =>
                    applyCvUpdate((prev) => ({
                      ...prev,
                      header: { ...prev.header, headline: e.target.value.slice(0, 180) },
                    }))
                  }
                  placeholder="e.g. Final-Year Software Engineering Student"
                  className="w-full rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t("cv.field.email")}
                </span>
                <input
                  type="email"
                  maxLength={180}
                  value={cvData.header.email}
                  onChange={(e) =>
                    applyCvUpdate((prev) => ({
                      ...prev,
                      header: { ...prev.header, email: e.target.value.slice(0, 180) },
                    }))
                  }
                  placeholder="you@university.edu"
                  className="w-full rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-xs">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t("cv.field.githubUrl")}
                </span>
                <input
                  type="url"
                  maxLength={300}
                  value={cvData.header.githubUrl}
                  onChange={(e) =>
                    applyCvUpdate((prev) => ({
                      ...prev,
                      header: { ...prev.header, githubUrl: e.target.value.slice(0, 300) },
                    }))
                  }
                  placeholder="https://github.com/username"
                  className="w-full rounded-sm border border-light-outline bg-light-surface px-md py-sm font-code text-code-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>

              <label className="flex flex-col gap-xs sm:col-span-2">
                <span className="font-label text-label-sm text-light-on-surface">
                  {t("cv.field.linkedinUrl")}
                </span>
                <input
                  type="url"
                  maxLength={300}
                  value={cvData.header.linkedinUrl}
                  onChange={(e) =>
                    applyCvUpdate((prev) => ({
                      ...prev,
                      header: { ...prev.header, linkedinUrl: e.target.value.slice(0, 300) },
                    }))
                  }
                  placeholder="https://linkedin.com/in/your-profile"
                  className="w-full rounded-sm border border-light-outline bg-light-surface px-md py-sm font-code text-code-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
              </label>
            </div>
          </details>

          {/* Section 2: Aggregated Technical Skills */}
          <details open className="bg-light-background border border-light-outline rounded p-lg">
            <summary className="font-title text-title-md text-light-on-surface cursor-pointer select-none flex items-center justify-between list-none">
              <span>{t("cv.section.skills")}</span>
              <ChevronDown className="w-[18px] h-[18px] text-light-on-surface-muted" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-lg pt-lg">
              {analyzedRepoCount === 0 &&
              cvData.skills.languages.length === 0 &&
              cvData.skills.frameworks.length === 0 &&
              cvData.skills.devopsAndDb.length === 0 ? (
                <div className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface-muted">
                  {t("cv.skills.tipPrefix")}{" "}
                  <GuardedDashboardLink
                    href="/dashboard"
                    className="text-light-primary underline font-medium"
                  >
                    {t("cv.skills.tipLink")}
                  </GuardedDashboardLink>{" "}
                  {t("cv.skills.tipSuffix")}
                </div>
              ) : null}

              {SKILL_BUCKET_CONFIG.map(({ key, labelKey, placeholder, examples }) => {
                const label = t(labelKey);
                const items = cvData.skills[key];
                const inputVal = rowSkillInputs[key] ?? "";
                return (
                  <div
                    key={key}
                    className="flex flex-col gap-xs pb-md border-b border-light-outline last:border-b-0 last:pb-0"
                  >
                    <label
                      htmlFor={`cv-skill-input-${key}`}
                      className="font-label text-label-sm text-light-on-surface block"
                    >
                      {label}
                    </label>

                    {items.length > 0 ? (
                      <div className="flex flex-wrap gap-xs">
                        {items.map((skill) => (
                          <span
                            key={`${key}-${skill}`}
                            className="inline-flex items-center gap-xs font-code text-code-sm px-sm py-xs rounded-xs bg-light-surface border border-light-outline text-light-on-surface"
                          >
                            <span>{skill}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${skill}`}
                              onClick={() => handleRemoveSkill(key, skill)}
                              className="text-light-on-surface-muted hover:text-light-error"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div
                        data-testid={`skill-examples-${key}`}
                        className="flex flex-wrap items-center gap-xs text-light-on-surface-muted"
                      >
                        <span className="font-label text-label-sm">{t("cv.skills.examples")}</span>
                        {examples.map((example) => (
                          <span
                            key={`${key}-ex-${example}`}
                            className="font-code text-code-sm px-xs py-[1px] rounded-xs bg-light-surface/70 border border-dashed border-light-outline text-light-on-surface-muted"
                          >
                            {example}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-xs pt-xs">
                      <input
                        id={`cv-skill-input-${key}`}
                        type="text"
                        maxLength={60}
                        aria-label={`Add ${label} skill`}
                        value={inputVal}
                        onChange={(e) => {
                          setRowSkillInputs((prev) => ({
                            ...prev,
                            [key]: e.target.value.slice(0, 60),
                          }));
                          setRowSkillFeedback((prev) => {
                            if (!(key in prev)) return prev;
                            const next = { ...prev };
                            delete next[key];
                            return next;
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddSkill(key);
                          }
                        }}
                        placeholder={placeholder}
                        className="flex-1 min-w-0 rounded-sm border border-light-outline bg-light-surface px-md py-xs font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-muted focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label={`Add to ${label}`}
                        onClick={() => handleAddSkill(key)}
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t("common.add")}</span>
                      </Button>
                    </div>
                    {rowSkillFeedback[key] ? (
                      <p
                        role="status"
                        className="font-label text-label-sm text-on-warning-container"
                      >
                        {rowSkillFeedback[key]}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </details>

          {/* Section 3: Featured GitHub Projects */}
          <details open className="bg-light-background border border-light-outline rounded p-lg">
            <summary className="font-title text-title-md text-light-on-surface cursor-pointer select-none flex items-center justify-between list-none">
              <span>{t("cv.section.projects", { count: orderedProjects.length })}</span>
              <ChevronDown className="w-[18px] h-[18px] text-light-on-surface-muted" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-md pt-lg">
              {orderedProjects.length === 0 ? (
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("cv.projects.emptyPrefix")}{" "}
                  <GuardedDashboardLink href="/dashboard" className="text-light-primary underline">
                    {t("nav.repositories")}
                  </GuardedDashboardLink>{" "}
                  {t("cv.projects.emptySuffix")}
                </p>
              ) : (
                orderedProjects.map((project, index) => {
                  const badge = getProviderBadgeMeta(
                    t,
                    project.providerUsed,
                    project.confidenceScore
                  );
                  const isReanalyzing = reanalyzingRepoId === project.repositoryId;
                  const draftText =
                    highlightDrafts[project.repositoryId] ??
                    formatHighlightsTextarea(project.highlights);

                  return (
                    <div
                      key={project.repositoryId}
                      className={cn(
                        "bg-light-surface border border-light-outline rounded p-md flex flex-col gap-sm",
                        !project.visible && "opacity-65"
                      )}
                    >
                      <div className="flex items-center justify-between gap-sm">
                        <input
                          type="text"
                          maxLength={160}
                          aria-label={`Project title for ${project.fullName}`}
                          value={project.title}
                          onChange={(e) =>
                            handleUpdateProject(project.repositoryId, {
                              title: e.target.value.slice(0, 160),
                            })
                          }
                          className="flex-1 min-w-0 rounded-xs border border-light-outline px-sm py-xs font-title text-title-md text-light-on-surface focus:border-light-primary focus:outline-none"
                        />
                        <div className="flex items-center gap-xs shrink-0">
                          <button
                            type="button"
                            aria-label={project.visible ? "Hide project from CV" : "Show project in CV"}
                            title={project.visible ? "Hide project from CV" : "Show project in CV"}
                            onClick={() => handleToggleProjectVisibility(project.repositoryId)}
                            className="p-xs rounded-xs text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle"
                          >
                            {project.visible ? (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${project.title} up`}
                            title="Move up"
                            disabled={index === 0}
                            onClick={() => handleMoveProject(index, -1)}
                            className="p-xs rounded-xs text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-40"
                          >
                            <ArrowUp className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${project.title} down`}
                            title="Move down"
                            disabled={index === orderedProjects.length - 1}
                            onClick={() => handleMoveProject(index, 1)}
                            className="p-xs rounded-xs text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle disabled:opacity-40"
                          >
                            <ArrowDown className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* Tech Stack Tags */}
                      <div className="flex flex-wrap items-center gap-xs">
                        {project.techStack.map((tech) => (
                          <span
                            key={`${project.repositoryId}-${tech}`}
                            className="inline-flex items-center gap-xs font-code text-code-sm px-sm py-xs rounded-xs bg-light-surface-subtle text-light-on-surface"
                          >
                            <span>{tech}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${tech} from ${project.title}`}
                              onClick={() =>
                                handleUpdateProject(project.repositoryId, {
                                  techStack: project.techStack.filter((item) => item !== tech),
                                })
                              }
                              className="text-light-on-surface-muted hover:text-light-error"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                        <input
                          type="text"
                          maxLength={60}
                          value={projectTagInputs[project.repositoryId] ?? ""}
                          onChange={(e) =>
                            setProjectTagInputs((prev) => ({
                              ...prev,
                              [project.repositoryId]: e.target.value.slice(0, 60),
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddProjectTag(project.repositoryId);
                            }
                          }}
                          placeholder={t("cv.projects.addTagPlaceholder")}
                          aria-label={`Add tech tag for ${project.title}`}
                          className="w-24 rounded-xs border border-light-outline bg-light-background px-xs py-xs font-code text-code-sm text-light-on-surface placeholder:text-light-on-surface-muted focus:border-light-primary focus:outline-none"
                        />
                      </div>

                      {/* Highlights Textarea */}
                      <textarea
                        rows={3}
                        maxLength={MAX_HIGHLIGHT_LENGTH}
                        aria-label={`CV highlights for ${project.title}`}
                        value={draftText}
                        onChange={(e) => {
                          const nextRaw = e.target.value;
                          setHighlightDrafts((prev) => ({
                            ...prev,
                            [project.repositoryId]: nextRaw,
                          }));
                          handleUpdateProject(project.repositoryId, {
                            highlights: parseHighlightsTextarea(nextRaw),
                          });
                        }}
                        placeholder={t("cv.projects.highlightsPlaceholder")}
                        className="w-full rounded-xs border border-light-outline bg-light-background p-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-sm pt-xs">
                        {badge ? (
                          <span
                            className={cn(
                              "px-sm py-xs rounded-full font-label text-label-sm",
                              badge.className
                            )}
                          >
                            {badge.label}
                          </span>
                        ) : (
                          <span className="font-code text-code-sm text-light-on-surface-muted">
                            {project.fullName}
                          </span>
                        )}

                        <button
                          type="button"
                          aria-label={`Re-analyze ${project.fullName}`}
                          disabled={isReanalyzing}
                          onClick={() => handleReanalyzeProject(project.repositoryId)}
                          className="inline-flex items-center gap-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-primary disabled:opacity-50"
                        >
                          <RefreshCw
                            className={cn("w-3.5 h-3.5", isReanalyzing && "animate-spin")}
                            aria-hidden="true"
                          />
                          <span>
                            {isReanalyzing ? t("cv.projects.reanalyzing") : t("cv.projects.reanalyze")}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </details>

          {/* Section 4: Education */}
          <details className="bg-light-background border border-light-outline rounded p-lg">
            <summary className="font-title text-title-md text-light-on-surface cursor-pointer select-none flex items-center justify-between list-none">
              <span>{t("cv.section.education", { count: cvData.education.length })}</span>
              <ChevronDown className="w-[18px] h-[18px] text-light-on-surface-muted" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-md pt-lg">
              {cvData.education.map((edu, idx) => (
                <div
                  key={edu.id}
                  className="bg-light-surface border border-light-outline rounded p-md grid grid-cols-1 sm:grid-cols-2 gap-md"
                >
                  <div className="sm:col-span-2 flex items-center justify-between">
                    <span className="font-label text-label-sm text-light-on-surface-muted">
                      {t("cv.education.item", { index: idx + 1 })}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove education entry ${idx + 1}`}
                      onClick={() => handleRemoveEducation(edu.id)}
                      className="inline-flex items-center gap-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-error"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t("common.remove")}</span>
                    </button>
                  </div>
                  <label className="flex flex-col gap-xs sm:col-span-2">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t("cv.field.institution")}
                    </span>
                    <input
                      type="text"
                      maxLength={180}
                      value={edu.institution}
                      onChange={(e) =>
                        handleUpdateEducation(edu.id, { institution: e.target.value.slice(0, 180) })
                      }
                      placeholder="e.g. University of Science"
                      className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t("cv.field.major")}
                    </span>
                    <input
                      type="text"
                      maxLength={160}
                      value={edu.major}
                      onChange={(e) =>
                        handleUpdateEducation(edu.id, { major: e.target.value.slice(0, 160) })
                      }
                      placeholder="e.g. B.Sc. Computer Science"
                      className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm text-light-on-surface">
                      {t("cv.field.periodOrGpa")}
                    </span>
                    <input
                      type="text"
                      maxLength={120}
                      value={edu.periodOrGpa}
                      onChange={(e) =>
                        handleUpdateEducation(edu.id, { periodOrGpa: e.target.value.slice(0, 120) })
                      }
                      placeholder="e.g. 3.7 / 4.0 · 2027"
                      className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                    />
                  </label>
                </div>
              ))}

              <Button
                variant="secondary"
                size="sm"
                onClick={handleAddEducation}
                disabled={cvData.education.length >= 10}
                className="self-start"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{t("cv.education.add")}</span>
              </Button>
            </div>
          </details>

          {/* Section 5: Experience */}
          <details className="bg-light-background border border-light-outline rounded p-lg">
            <summary className="font-title text-title-md text-light-on-surface cursor-pointer select-none flex items-center justify-between list-none">
              <span>{t("cv.section.experience", { count: cvData.experience.length })}</span>
              <ChevronDown className="w-[18px] h-[18px] text-light-on-surface-muted" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-md pt-lg">
              {cvData.experience.map((exp, idx) => {
                const draftText =
                  highlightDrafts[exp.id] ?? formatHighlightsTextarea(exp.highlights);

                return (
                  <div
                    key={exp.id}
                    className="bg-light-surface border border-light-outline rounded p-md grid grid-cols-1 sm:grid-cols-2 gap-md"
                  >
                    <div className="sm:col-span-2 flex items-center justify-between">
                      <span className="font-label text-label-sm text-light-on-surface-muted">
                        {t("cv.experience.item", { index: idx + 1 })}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove experience entry ${idx + 1}`}
                        onClick={() => handleRemoveExperience(exp.id)}
                        className="inline-flex items-center gap-xs font-label text-label-sm text-light-on-surface-muted hover:text-light-error"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t("common.remove")}</span>
                      </button>
                    </div>
                    <label className="flex flex-col gap-xs">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t("cv.field.organization")}
                      </span>
                      <input
                        type="text"
                        maxLength={160}
                        value={exp.organization}
                        onChange={(e) =>
                          handleUpdateExperience(exp.id, {
                            organization: e.target.value.slice(0, 160),
                          })
                        }
                        placeholder="e.g. Acme Labs"
                        className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-xs">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t("cv.field.role")}
                      </span>
                      <input
                        type="text"
                        maxLength={160}
                        value={exp.role}
                        onChange={(e) =>
                          handleUpdateExperience(exp.id, { role: e.target.value.slice(0, 160) })
                        }
                        placeholder="e.g. Backend Engineering Intern"
                        className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-xs sm:col-span-2">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t("cv.field.period")}
                      </span>
                      <input
                        type="text"
                        maxLength={120}
                        value={exp.period}
                        onChange={(e) =>
                          handleUpdateExperience(exp.id, { period: e.target.value.slice(0, 120) })
                        }
                        placeholder="e.g. Jun 2026 – Sep 2026"
                        className="rounded-sm border border-light-outline bg-light-surface px-md py-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-xs sm:col-span-2">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {t("cv.field.highlights")}
                      </span>
                      <textarea
                        rows={3}
                        maxLength={MAX_HIGHLIGHT_LENGTH}
                        value={draftText}
                        onChange={(e) => {
                          const nextRaw = e.target.value;
                          setHighlightDrafts((prev) => ({ ...prev, [exp.id]: nextRaw }));
                          handleUpdateExperience(exp.id, {
                            highlights: parseHighlightsTextarea(nextRaw),
                          });
                        }}
                        placeholder="- Built automated integration tests cutting regression bugs by 40%."
                        className="w-full rounded-xs border border-light-outline bg-light-background p-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                      />
                    </label>
                  </div>
                );
              })}

              <Button
                variant="secondary"
                size="sm"
                onClick={handleAddExperience}
                disabled={cvData.experience.length >= 10}
                className="self-start"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{t("cv.experience.add")}</span>
              </Button>
            </div>
          </details>
        </section>

        {/* Right Column: Live A4 ATS Preview */}
        <CvPreviewSheet cvData={cvData} />
      </div>
    </div>
  );
}

