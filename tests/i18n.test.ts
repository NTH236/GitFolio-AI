import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));

import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  normalizeLocale,
  readStoredLocale,
  t,
  writeStoredLocale,
  type Locale,
  type TranslationKey,
} from "@/lib/i18n";
import { LocaleProvider } from "@/components/i18n/LocaleProvider";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { LandingPageContent } from "@/components/landing/LandingPageContent";
import { DashboardSidebarNav } from "@/components/dashboard/DashboardSidebarNav";
import { SidebarQuotaIndicator } from "@/components/dashboard/SidebarQuotaIndicator";
import { WorkflowStepper } from "@/components/dashboard/WorkflowStepper";
import { formatRelativeTime } from "@/components/dashboard/format-relative-time";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import { ProfileReadmeStudioClient } from "@/components/readme/ProfileReadmeStudioClient";
import { ReadmeEmptyStateClient } from "@/components/readme/ReadmeEmptyStateClient";
import { PortfolioEditorClient } from "@/components/portfolio/PortfolioEditorClient";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import type { PublicPortfolioViewModel } from "@/components/portfolio/portfolio-view";
import type { DashboardRepository } from "@/services/github.service";
import type { CvData, SerializedPortfolio } from "@/services/portfolio.service";

function renderWithLocale(locale: Locale, element: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LocaleProvider, { initialLocale: locale, children: element })
  );
}

function extractPlaceholders(value: string): string[] {
  const matches = [...value.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1] ?? "");
  return [...new Set(matches)].sort();
}

const SAMPLE_REPO: DashboardRepository = {
  id: "repo_i18n_1",
  githubRepoId: 9001,
  name: "smart-campus-api",
  fullName: "alpha/smart-campus-api",
  description: "Campus scheduling REST service",
  htmlUrl: "https://github.com/alpha/smart-campus-api",
  defaultBranch: "main",
  lastCommitSha: "a4f8c1234567890",
  primaryLanguage: "TypeScript",
  languages: { TypeScript: 12000 },
  stars: 18,
  isFork: false,
  isEmpty: false,
  relevanceScore: 88,
  pushedAt: "2026-12-20T00:00:00.000Z",
  syncedAt: "2026-12-24T00:00:00.000Z",
  latestAnalysis: {
    id: "ana_1",
    commitSha: "a4f8c1234567890",
    providerUsed: "GEMINI",
    status: "COMPLETED",
    createdAt: "2026-12-24T00:00:00.000Z",
  },
};

const SAMPLE_CV: CvData = {
  header: {
    fullName: "Nguyen Thanh Hai",
    headline: "Full-Stack Software Engineer",
    email: "hai@example.com",
    githubUrl: "https://github.com/alpha",
    linkedinUrl: "https://linkedin.com/in/alpha",
  },
  skills: {
    languages: ["TypeScript"],
    frameworks: ["Next.js"],
    devopsAndDb: ["PostgreSQL"],
  },
  projects: [
    {
      repositoryId: "repo_i18n_1",
      fullName: "alpha/smart-campus-api",
      title: "Smart Campus API",
      repoUrl: "https://github.com/alpha/smart-campus-api",
      techStack: ["TypeScript", "Next.js"],
      highlights: ["Built REST endpoints with strict Zod validation."],
      providerUsed: "GEMINI",
      confidenceScore: 0.94,
      visible: true,
      order: 0,
    },
  ],
  education: [],
  experience: [],
};

const SAMPLE_PORTFOLIO: SerializedPortfolio = {
  id: "port_1",
  userId: "usr_1",
  slug: "alpha",
  theme: "MINIMAL_LIGHT",
  status: "DRAFT",
  cvDataJson: SAMPLE_CV,
  publishedAt: null,
  updatedAt: "2026-12-24T00:00:00.000Z",
};

const SAMPLE_PUBLIC_VM: PublicPortfolioViewModel = {
  slug: "alpha",
  theme: "MINIMAL_LIGHT",
  displayName: "Nguyen Thanh Hai",
  username: "alpha",
  avatarUrl: null,
  headline: "Full-Stack Software Engineer",
  bio: "Building reliable web software.",
  email: "hai@example.com",
  githubUrl: "https://github.com/alpha",
  linkedinUrl: "https://linkedin.com/in/alpha",
  showCvDownload: true,
  cvPdfUrl: "/u/alpha/cv.pdf",
  skills: SAMPLE_CV.skills,
  projects: [
    {
      repositoryId: "repo_i18n_1",
      fullName: "alpha/smart-campus-api",
      title: "Smart Campus API",
      repoUrl: "https://github.com/alpha/smart-campus-api",
      summary: "Campus scheduling REST service",
      techStack: ["TypeScript", "Next.js"],
      highlights: ["Built REST endpoints with strict Zod validation."],
      primaryLanguage: "TypeScript",
      stars: 18,
    },
  ],
};

describe("EXT-04: i18n dictionary, normalization, interpolation & storage helpers", () => {
  it("maintains 100% key parity, non-empty values, and matching {placeholder} tokens between EN and VI", () => {
    expect(SUPPORTED_LOCALES).toEqual(["en", "vi"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LOCALE_STORAGE_KEY).toBe("gitfolio_locale");

    const enKeys = Object.keys(TRANSLATIONS.en).sort() as TranslationKey[];
    const viKeys = Object.keys(TRANSLATIONS.vi).sort() as TranslationKey[];
    expect(viKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(100);

    for (const key of enKeys) {
      const enValue = TRANSLATIONS.en[key];
      const viValue = TRANSLATIONS.vi[key];
      expect(enValue.trim().length, `Empty EN value for ${key}`).toBeGreaterThan(0);
      expect(viValue.trim().length, `Empty VI value for ${key}`).toBeGreaterThan(0);
      expect(extractPlaceholders(viValue), `Placeholder mismatch for ${key}`).toEqual(
        extractPlaceholders(enValue)
      );
      expect(enValue.toLowerCase()).not.toContain("<script");
      expect(viValue.toLowerCase()).not.toContain("<script");
    }
  });

  it("normalizes supported locales and regional variants while safely falling back to en", () => {
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale("EN")).toBe("en");
    expect(normalizeLocale("  en-US  ")).toBe("en");
    expect(normalizeLocale("en_GB")).toBe("en");
    expect(normalizeLocale("vi")).toBe("vi");
    expect(normalizeLocale("VI")).toBe("vi");
    expect(normalizeLocale("  vi-VN ")).toBe("vi");
    expect(normalizeLocale("vi_VN")).toBe("vi");

    expect(normalizeLocale("")).toBe("en");
    expect(normalizeLocale("fr")).toBe("en");
    expect(normalizeLocale("ja-JP")).toBe("en");
    expect(normalizeLocale(null)).toBe("en");
    expect(normalizeLocale(undefined)).toBe("en");
    expect(normalizeLocale(42)).toBe("en");
    expect(normalizeLocale({ locale: "vi" })).toBe("en");
  });

  it("interpolates parameters safely including regex replacement tokens ($&, $$, $1) and missing keys", () => {
    expect(t("en", "nav.quotaLeft", { remaining: 7, limit: 10 })).toBe(
      "7 / 10 AI analyses left today"
    );
    expect(t("vi", "nav.quotaLeft", { remaining: 7, limit: 10 })).toBe(
      "7 / 10 lượt phân tích AI còn lại hôm nay"
    );

    // Special replacement tokens must be preserved verbatim
    expect(t("en", "cv.skills.duplicate", { skill: "$& $$ $1 $'" })).toBe(
      '"$& $$ $1 $\'" is already listed in your skills.'
    );
    expect(t("vi", "cv.skills.duplicate", { skill: "$& $$ $1" })).toBe(
      '"$& $$ $1" đã có trong danh sách kỹ năng của bạn.'
    );

    // Missing params keep placeholder untouched instead of injecting "undefined"
    expect(t("en", "nav.quotaLeft", { remaining: 3 })).toBe(
      "3 / {limit} AI analyses left today"
    );

    // Unknown runtime locale falls back cleanly to EN
    expect(t("fr" as Locale, "nav.repositories")).toBe("Repositories");
  });

  it("reads and writes locale to Storage safely and survives SSR or SecurityError throws", () => {
    const store = new Map<string, string>();
    const memoryStorage: Pick<Storage, "getItem" | "setItem"> = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        store.set(key, value);
      },
    };

    expect(readStoredLocale(memoryStorage)).toBe("en");
    expect(writeStoredLocale("vi", memoryStorage)).toBe(true);
    expect(store.get(LOCALE_STORAGE_KEY)).toBe("vi");
    expect(readStoredLocale(memoryStorage)).toBe("vi");

    store.set(LOCALE_STORAGE_KEY, "vi-VN");
    expect(readStoredLocale(memoryStorage)).toBe("vi");

    expect(writeStoredLocale("fr" as Locale, memoryStorage)).toBe(true);
    expect(store.get(LOCALE_STORAGE_KEY)).toBe("en");

    // SSR / null storage
    expect(readStoredLocale(null)).toBe("en");
    expect(writeStoredLocale("vi", null)).toBe(false);
    expect(readStoredLocale()).toBe("en");
    expect(writeStoredLocale("vi")).toBe(false);

    // Throwing storage (e.g. Safari private mode / SecurityError)
    const throwingStorage: Pick<Storage, "getItem" | "setItem"> = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readStoredLocale(throwingStorage)).toBe("en");
    expect(writeStoredLocale("vi", throwingStorage)).toBe(false);
  });
});

describe("EXT-04: LanguageToggle and bilingual SSR rendering across all 6 screens", () => {
  it("renders accessible LanguageToggle segmented buttons for EN and VI", () => {
    const enHtml = renderWithLocale("en", React.createElement(LanguageToggle));
    expect(enHtml).toContain('role="group"');
    expect(enHtml).toContain('data-testid="language-toggle"');
    expect(enHtml).toContain('aria-label="Language switcher"');
    expect(enHtml).toMatch(/aria-pressed="true"[^>]*data-locale-option="en"/);
    expect(enHtml).toMatch(/aria-pressed="false"[^>]*data-locale-option="vi"/);

    const viHtml = renderWithLocale("vi", React.createElement(LanguageToggle));
    expect(viHtml).toContain('aria-label="Chuyển đổi ngôn ngữ"');
    expect(viHtml).toMatch(/aria-pressed="false"[^>]*data-locale-option="en"/);
    expect(viHtml).toMatch(/aria-pressed="true"[^>]*data-locale-option="vi"/);
  });

  it("renders LandingPageContent cleanly in EN and VI with LanguageToggle", () => {
    const enHtml = renderWithLocale(
      "en",
      React.createElement(LandingPageContent, { isAuthenticated: false })
    );
    expect(enHtml).toContain('data-testid="language-toggle"');
    expect(enHtml).toContain("Turn Your GitHub Repos Into a Job-Ready CV");
    expect(enHtml).toContain("Continue with GitHub");
    expect(enHtml).toContain("How It Works");

    const viHtml = renderWithLocale(
      "vi",
      React.createElement(LandingPageContent, { isAuthenticated: false })
    );
    expect(viHtml).toContain("Biến Kho GitHub Thành CV, README &amp; Portfolio Chuẩn Tuyển Dụng.");
    expect(viHtml).toContain("Tiếp tục với GitHub");
    expect(viHtml).toContain("Cách Hoạt Động");
    expect(viHtml).toContain("Ba Sản Phẩm Chuẩn Tuyển Dụng");
  });

  it("renders DashboardSidebarNav, SidebarQuotaIndicator, WorkflowStepper and RepoCard in EN and VI", () => {
    const navEn = renderWithLocale("en", React.createElement(DashboardSidebarNav));
    expect(navEn).toContain("Repositories");
    expect(navEn).toContain("CV Builder");
    expect(navEn).toContain("README Studio");
    expect(navEn).toContain("Portfolio Editor");

    const navVi = renderWithLocale("vi", React.createElement(DashboardSidebarNav));
    expect(navVi).toContain("Kho lưu trữ");
    expect(navVi).toContain("Tạo CV");
    expect(navVi).toContain("Trình tạo README");
    expect(navVi).toContain("Trang Portfolio");

    const quotaEn = renderWithLocale(
      "en",
      React.createElement(SidebarQuotaIndicator, { initialRemaining: 8, initialLimit: 10 })
    );
    expect(quotaEn).toContain("8 / 10 AI analyses left today");

    const quotaVi = renderWithLocale(
      "vi",
      React.createElement(SidebarQuotaIndicator, { initialRemaining: 8, initialLimit: 10 })
    );
    expect(quotaVi).toContain("8 / 10 lượt phân tích AI còn lại hôm nay");

    const stepperEn = renderWithLocale(
      "en",
      React.createElement(WorkflowStepper, { analyzedRepoCount: 2, portfolioStatus: "DRAFT" })
    );
    expect(stepperEn).toContain("4-Step Workflow");
    expect(stepperEn).toContain("Sync &amp; Analyze Repos");
    expect(stepperEn).toContain("Open CV Builder");

    const stepperVi = renderWithLocale(
      "vi",
      React.createElement(WorkflowStepper, { analyzedRepoCount: 2, portfolioStatus: "DRAFT" })
    );
    expect(stepperVi).toContain("Quy trình 4 bước");
    expect(stepperVi).toContain("Đồng bộ &amp; Phân tích Repo");
    expect(stepperVi).toContain("Mở Trình tạo CV");

    const cardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: SAMPLE_REPO,
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
        onReanalyze: vi.fn(),
      })
    );
    expect(cardVi).toContain("Đã lưu cache · Gemini");
    expect(cardVi).toContain("Phân tích lại");
    expect(cardVi).toContain("Điểm 88");
  });

  it("renders CvBuilderClient, ReadmeStudioClient, ProfileReadmeStudioClient, ReadmeEmptyStateClient and PortfolioEditorClient in EN and VI", () => {
    const cvVi = renderWithLocale(
      "vi",
      React.createElement(CvBuilderClient, {
        initialCvData: SAMPLE_CV,
        initialAnalyzedRepoCount: 1,
        username: "alpha",
      })
    );
    expect(cvVi).toContain("Trình Tạo CV Kỹ Thuật");
    expect(cvVi).toContain("Tự điền từ 1 kho GitHub");
    expect(cvVi).toContain("Ngôn ngữ lập trình");
    expect(cvVi).toContain("Framework &amp; Thư viện");
    expect(cvVi).toContain("Cơ sở dữ liệu, Hạ tầng &amp; Công cụ");
    expect(cvVi).toContain("Xuất ATS PDF");

    const readmeVi = renderWithLocale(
      "vi",
      React.createElement(ReadmeStudioClient, {
        repositories: [],
        currentRepository: {
          id: "repo_i18n_1",
          name: "smart-campus-api",
          fullName: "alpha/smart-campus-api",
          htmlUrl: "https://github.com/alpha/smart-campus-api",
          defaultBranch: "main",
          description: "API",
          primaryLanguage: "TypeScript",
        },
        initialDraft: {
          id: "draft_1",
          repositoryId: "repo_i18n_1",
          userId: "usr_1",
          sourceAnalysisId: null,
          markdownContent: "# Smart Campus API\n",
          updatedAt: "2026-12-24T00:00:00.000Z",
        },
        sourceAnalysis: null,
        username: "alpha",
      })
    );
    expect(readmeVi).toContain("README Kho mã nguồn");
    expect(readmeVi).toContain("README Hồ sơ (@alpha)");
    expect(readmeVi).toContain('aria-label="Save Draft"');
    expect(readmeVi).toContain("Lưu bản nháp");
    expect(readmeVi).toContain("Tải README.md");

    const profileVi = renderWithLocale(
      "vi",
      React.createElement(ProfileReadmeStudioClient, {
        initialDraft: {
          markdownContent: "# Hi, I'm Alpha\n",
          updatedAt: null,
          isCustomSaved: false,
        },
        initialSourceSummary: {
          syncedRepoCount: 0,
          analyzedRepoCount: 0,
          totalStars: 0,
          hasCvSkills: false,
          portfolioStatus: "DRAFT",
          hydrationLevel: "starter",
        },
        profile: {
          username: "alpha",
          displayName: "Alpha",
          portfolioSlug: "alpha",
          portfolioStatus: "DRAFT",
          publicPortfolioUrl: null,
        },
        firstRepositoryId: null,
      })
    );
    expect(profileVi).toContain("Bản nháp khởi đầu");
    expect(profileVi).toContain("Cách đăng tải");
    expect(profileVi).toContain("Tạo lại");

    const emptyReadmeVi = renderWithLocale("vi", React.createElement(ReadmeEmptyStateClient));
    expect(emptyReadmeVi).toContain("Trình tạo README");
    expect(emptyReadmeVi).toContain("Tạo README Hồ sơ");

    const portfolioVi = renderWithLocale(
      "vi",
      React.createElement(PortfolioEditorClient, {
        initialPortfolio: SAMPLE_PORTFOLIO,
        initialCvData: SAMPLE_CV,
        initialProfile: {
          username: "alpha",
          displayName: "Nguyen Thanh Hai",
          avatarUrl: null,
          bio: "Engineer",
          showCvDownload: true,
        },
        projectRepoMeta: {},
        analyzedRepoCount: 1,
      })
    );
    expect(portfolioVi).toContain("Trình Chỉnh Sửa Portfolio Công Khai");
    expect(portfolioVi).toContain('data-testid="portfolio-status-badge"');
    expect(portfolioVi).toContain('role="switch"');
    expect(portfolioVi).toContain('aria-label="Publish public portfolio"');
    expect(portfolioVi).toContain("Bản nháp");
    expect(portfolioVi).toContain("Công khai ngay");
    expect(portfolioVi).toContain("Chọn giao diện");
  });

  it("keeps recruiter-facing public portfolio themes and ATS CV sheets in international IT English even when UI locale is VI", () => {
    const lightHtml = renderWithLocale(
      "vi",
      React.createElement(MinimalLightTheme, { portfolio: SAMPLE_PUBLIC_VM })
    );
    expect(lightHtml).toContain("Download CV (PDF)");
    expect(lightHtml).toContain("Programming Languages");
    expect(lightHtml).toContain("Featured Projects");

    const darkHtml = renderWithLocale(
      "vi",
      React.createElement(DeveloperDarkTheme, {
        portfolio: { ...SAMPLE_PUBLIC_VM, theme: "DEVELOPER_DARK" },
      })
    );
    expect(darkHtml).toContain("Download CV (PDF)");
    expect(darkHtml).toContain("Programming Languages");

    const cvSheetHtml = renderWithLocale(
      "vi",
      React.createElement(CvPreviewSheet, { cvData: SAMPLE_CV })
    );
    expect(cvSheetHtml).toContain("Technical Skills");
    expect(cvSheetHtml).toContain("Programming Languages");

    const pdfSource = readFileSync(
      path.resolve(process.cwd(), "src/components/cv/AtsResumePdf.tsx"),
      "utf8"
    );
    expect(pdfSource).not.toContain("useLocale");
    expect(pdfSource).not.toContain("@/lib/i18n");
  });

  it("formats relative timestamps and CV provider badges cleanly in both EN and VI", () => {
    const now = new Date("2026-12-24T12:00:00.000Z");
    expect(formatRelativeTime(null, now, "en")).toBe("Never");
    expect(formatRelativeTime(null, now, "vi")).toBe("Chưa bao giờ");
    expect(formatRelativeTime("invalid", now, "vi")).toBe("Không rõ");
    expect(formatRelativeTime("2026-12-24T11:59:45.000Z", now, "vi")).toBe("vừa xong");
    expect(formatRelativeTime("2026-12-24T09:00:00.000Z", now, "en")).toBe("3h ago");
    expect(formatRelativeTime("2026-12-24T09:00:00.000Z", now, "vi")).toBe("3 giờ trước");
    expect(formatRelativeTime("2026-12-21T12:00:00.000Z", now, "vi")).toBe("3 ngày trước");

    const cvVi = renderWithLocale(
      "vi",
      React.createElement(CvBuilderClient, {
        initialCvData: SAMPLE_CV,
        initialAnalyzedRepoCount: 1,
        username: "alpha",
      })
    );
    expect(cvVi).toContain("Phân tích qua Gemini · 94% kiểm chứng");
    expect(cvVi).not.toContain("Analyzed via Gemini");
  });
});

