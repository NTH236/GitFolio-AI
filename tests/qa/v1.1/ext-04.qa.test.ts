import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as ts from "typescript";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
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
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { LocaleProvider } from "@/components/i18n/LocaleProvider";
import { LandingPageContent } from "@/components/landing/LandingPageContent";
import { DashboardSidebarNav } from "@/components/dashboard/DashboardSidebarNav";
import {
  SidebarConnectionStatus,
  SidebarSignOutButton,
} from "@/components/dashboard/SidebarAccountMeta";
import { SidebarQuotaIndicator } from "@/components/dashboard/SidebarQuotaIndicator";
import { WorkflowStepper } from "@/components/dashboard/WorkflowStepper";
import { RepoCard } from "@/components/dashboard/RepoCard";
import { RepoDashboardClient } from "@/components/dashboard/RepoDashboardClient";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import { ProfileReadmeStudioClient } from "@/components/readme/ProfileReadmeStudioClient";
import { ReadmeEmptyStateClient } from "@/components/readme/ReadmeEmptyStateClient";
import { PortfolioEditorClient } from "@/components/portfolio/PortfolioEditorClient";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import type { PublicPortfolioViewModel } from "@/components/portfolio/portfolio-view";
import type { DashboardRepository } from "@/services/github.service";
import type { CvData, SerializedPortfolio } from "@/services/portfolio.service";

/* ------------------------------------------------------------------ */
/* Helpers & independent fixtures                                     */
/* ------------------------------------------------------------------ */

const PROJECT_ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return readFileSync(path.join(PROJECT_ROOT, relPath), "utf8");
}

function renderWithLocale(locale: Locale, element: React.ReactElement): string {
  return renderToStaticMarkup(
    React.createElement(LocaleProvider, { initialLocale: locale, children: element })
  );
}

function extractPlaceholders(value: string): string[] {
  return [
    ...new Set([...value.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1] ?? "")),
  ].sort();
}

function walkSourceFiles(dirRelPath: string): string[] {
  const absoluteDir = path.join(PROJECT_ROOT, dirRelPath);
  const entries = readdirSync(absoluteDir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relPath = path.join(dirRelPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkSourceFiles(relPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(relPath);
    }
  }
  return files;
}

function isInsideEnglishOnlyBranch(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  function isDescendantOf(child: ts.Node, ancestor: ts.Node): boolean {
    let current: ts.Node | undefined = child;
    while (current) {
      if (current === ancestor) {
        return true;
      }
      current = current.parent;
    }
    return false;
  }

  let current: ts.Node | undefined = node;
  while (current) {
    if (ts.isConditionalExpression(current)) {
      const conditionText = current.condition.getText(sourceFile);
      const englishWhenTrue =
        /locale\s*===?\s*["']en["']|locale\s*!==?\s*["']vi["']/.test(conditionText);
      const englishWhenFalse =
        /locale\s*===?\s*["']vi["']|locale\s*!==?\s*["']en["']/.test(conditionText);
      if (englishWhenTrue && isDescendantOf(node, current.whenTrue)) {
        return true;
      }
      if (englishWhenFalse && isDescendantOf(node, current.whenFalse)) {
        return true;
      }
    }
    current = current.parent;
  }
  return false;
}

function findUnguardedEnglishLiterals(
  relPath: string,
  forbidden: readonly string[]
): string[] {
  const sourceText = readProjectFile(relPath);
  const sourceFile = ts.createSourceFile(
    relPath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    relPath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const findings: string[] = [];

  function record(node: ts.Node, phrase: string): void {
    if (isInsideEnglishOnlyBranch(node, sourceFile)) {
      return;
    }
    const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    findings.push(`${relPath}:${position.line + 1} ${JSON.stringify(phrase)}`);
  }

  function visit(node: ts.Node): void {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (forbidden.includes(node.text)) {
        record(node, node.text);
      }
    } else if (ts.isTemplateExpression(node)) {
      const staticText =
        node.head.text + node.templateSpans.map((span) => span.literal.text).join("");
      for (const phrase of forbidden) {
        if (staticText.includes(phrase)) {
          record(node, phrase);
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return findings;
}

function collectUnusedTranslationKeys(): TranslationKey[] {
  const enKeys = Object.keys(TRANSLATIONS.en) as TranslationKey[];
  const sourceFiles = walkSourceFiles("src").filter(
    (relPath) => relPath !== path.join("src", "lib", "i18n.ts")
  );
  const combinedSource = sourceFiles
    .map((relPath) => readProjectFile(relPath))
    .join("\n");
  return enKeys.filter(
    (key) =>
      !combinedSource.includes(`"${key}"`) && !combinedSource.includes(`'${key}'`)
  );
}

const SAMPLE_REPO: DashboardRepository = {
  id: "repo_qa_ext04_1",
  githubRepoId: 90404,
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
  pushedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  syncedAt: new Date().toISOString(),
  latestAnalysis: null,
};

const ANALYZED_REPO: DashboardRepository = {
  ...SAMPLE_REPO,
  latestAnalysis: {
    id: "ana_ext04_1",
    commitSha: "a4f8c1234567890",
    providerUsed: "GEMINI",
    status: "COMPLETED",
    createdAt: new Date().toISOString(),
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
    languages: ["TypeScript", "C#"],
    frameworks: ["Next.js", "ASP.NET Core"],
    devopsAndDb: ["PostgreSQL", "Docker"],
  },
  projects: [
    {
      repositoryId: "repo_qa_ext04_1",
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

const MULTI_PROVIDER_CV: CvData = {
  ...SAMPLE_CV,
  projects: [
    {
      ...SAMPLE_CV.projects[0]!,
      repositoryId: "repo_provider_gemini",
      providerUsed: "GEMINI",
      confidenceScore: 0.94,
      order: 0,
    },
    {
      ...SAMPLE_CV.projects[0]!,
      repositoryId: "repo_provider_groq",
      fullName: "alpha/qa-groq-repo",
      title: "QA Groq Repo",
      providerUsed: "GROQ",
      confidenceScore: 0.82,
      order: 1,
    },
    {
      ...SAMPLE_CV.projects[0]!,
      repositoryId: "repo_provider_rule",
      fullName: "alpha/qa-rule-repo",
      title: "QA Rule Repo",
      providerUsed: "RULE_FALLBACK",
      confidenceScore: 0.4,
      order: 2,
    },
  ],
};

const SAMPLE_PORTFOLIO: SerializedPortfolio = {
  id: "port_ext04_1",
  userId: "usr_ext04_1",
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
      repositoryId: "repo_qa_ext04_1",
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

function makePortfolioEditorElement(
  status: "DRAFT" | "PUBLISHED" = "DRAFT",
  overrides: Partial<React.ComponentProps<typeof PortfolioEditorClient>> = {}
) {
  return React.createElement(PortfolioEditorClient, {
    initialPortfolio: {
      ...SAMPLE_PORTFOLIO,
      status,
      publishedAt: status === "PUBLISHED" ? "2026-12-24T00:00:00.000Z" : null,
    },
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
    ...overrides,
  });
}

function makeReadmeStudioElement(overrides: Partial<React.ComponentProps<typeof ReadmeStudioClient>> = {}) {
  return React.createElement(ReadmeStudioClient, {
    repositories: [],
    currentRepository: {
      id: "repo_qa_ext04_1",
      name: "smart-campus-api",
      fullName: "alpha/smart-campus-api",
      htmlUrl: "https://github.com/alpha/smart-campus-api",
      defaultBranch: "main",
      description: "API",
      primaryLanguage: "TypeScript",
    },
    initialDraft: {
      id: "draft_ext04_1",
      repositoryId: "repo_qa_ext04_1",
      userId: "usr_ext04_1",
      sourceAnalysisId: null,
      markdownContent: "# Smart Campus API\n",
      updatedAt: "2026-12-24T00:00:00.000Z",
    },
    sourceAnalysis: null,
    username: "alpha",
    ...overrides,
  });
}

function makeProfileReadmeElement(
  overrides: Partial<React.ComponentProps<typeof ProfileReadmeStudioClient>> = {}
) {
  return React.createElement(ProfileReadmeStudioClient, {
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
    ...overrides,
  });
}

/* ------------------------------------------------------------------ */
/* Independent QA tests                                               */
/* ------------------------------------------------------------------ */

describe("EXT-04 QA: dictionary contract, helper safety & SSR hydration", () => {
  it("TC-EXT04-01: dictionary has full EN/VI parity, valid placeholders, real Vietnamese prose and only approved identical technical labels", () => {
    expect(SUPPORTED_LOCALES).toEqual(["en", "vi"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LOCALE_STORAGE_KEY).toBe("gitfolio_locale");

    const enKeys = Object.keys(TRANSLATIONS.en).sort() as TranslationKey[];
    const viKeys = Object.keys(TRANSLATIONS.vi).sort() as TranslationKey[];
    expect(enKeys).toEqual(viKeys);
    expect(enKeys.length).toBeGreaterThanOrEqual(283);

    const identicalAllowed = new Set<TranslationKey>([
      "dashboard.badge.groq",
      "cv.field.email",
      "readme.pill.techStack",
      "profileReadme.pill.techStack",
      "portfolio.theme.minimalLight",
      "portfolio.theme.developerDark",
    ]);

    for (const key of enKeys) {
      const enValue = TRANSLATIONS.en[key];
      const viValue = TRANSLATIONS.vi[key];
      expect(typeof enValue, `EN value type for ${key}`).toBe("string");
      expect(typeof viValue, `VI value type for ${key}`).toBe("string");
      expect(enValue.trim().length, `Empty EN value for ${key}`).toBeGreaterThan(0);
      expect(viValue.trim().length, `Empty VI value for ${key}`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(viValue),
        `Placeholder mismatch for ${key}`
      ).toEqual(extractPlaceholders(enValue));
      expect(enValue.toLowerCase(), `Unsafe EN markup for ${key}`).not.toContain("<script");
      expect(viValue.toLowerCase(), `Unsafe VI markup for ${key}`).not.toContain("<script");
      expect(enValue).not.toContain("undefined");
      expect(viValue).not.toContain("undefined");

      if (enValue === viValue) {
        expect(
          identicalAllowed.has(key),
          `Unexpected untranslated EN/VI identical value for ${key}: ${JSON.stringify(enValue)}`
        ).toBe(true);
      }
    }

    const coreVietnameseKeys: TranslationKey[] = [
      "landing.hero.title",
      "landing.cta.continueGithub",
      "nav.repositories",
      "dashboard.title",
      "dashboard.selection.cta",
      "cv.title",
      "cv.skills.languages",
      "readme.saveDraft",
      "readme.editor.previewHeader",
      "profileReadme.guide.summaryPrefix",
      "portfolio.title",
      "portfolio.callout.publishLiveCta",
    ];
    for (const key of coreVietnameseKeys) {
      expect(TRANSLATIONS.vi[key], `VI core key should differ: ${key}`).not.toBe(
        TRANSLATIONS.en[key]
      );
      expect(TRANSLATIONS.vi[key], `VI core key should contain Vietnamese text: ${key}`).toMatch(
        /[àáảãạăắằẳẵặâấầẩẫậèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵđ]/i
      );
    }
  });

  it("TC-EXT04-02: t() safely interpolates multiple/missing/zero/special regex parameters and normalizes runtime locale variants", () => {
    expect(t("en", "nav.quotaLeft", { remaining: 0, limit: 10 })).toBe(
      "0 / 10 AI analyses left today"
    );
    expect(t("vi", "nav.quotaLeft", { remaining: 10, limit: 10 })).toBe(
      "10 / 10 lượt phân tích AI còn lại hôm nay"
    );
    expect(t("vi-VN" as Locale, "nav.quotaLeft", { remaining: 2, limit: 10 })).toBe(
      "2 / 10 lượt phân tích AI còn lại hôm nay"
    );
    expect(t("fr-FR" as Locale, "nav.repositories")).toBe("Repositories");

    expect(t("en", "dashboard.notice.singleOutcome", { verb: "Analyzed", repo: "a/b", provider: "Gemini" })).toBe(
      "Analyzed a/b via Gemini."
    );
    expect(t("vi", "dashboard.notice.singleOutcome", { verb: "Đã phân tích", repo: "a/b", provider: "Gemini" })).toBe(
      "Đã phân tích a/b qua Gemini."
    );

    // Missing parameter keeps the placeholder untouched instead of printing "undefined"
    expect(t("vi", "nav.quotaLeft", { remaining: 4 })).toBe(
      "4 / {limit} lượt phân tích AI còn lại hôm nay"
    );
    expect(t("en", "cv.skills.duplicate", { skill: "$& $$ $1 $' $`" })).toBe(
      '"$& $$ $1 $\' $`" is already listed in your skills.'
    );
    expect(t("vi", "cv.skills.duplicate", { skill: "Node.js <b>$&</b>" })).toBe(
      '"Node.js <b>$&</b>" đã có trong danh sách kỹ năng của bạn.'
    );

    // Null-prototype params object is handled safely
    const params = Object.create(null) as Record<string, string | number>;
    params.remaining = 6;
    params.limit = 10;
    expect(t("en", "nav.quotaLeft", params)).toBe("6 / 10 AI analyses left today");

    // Extra params are ignored and empty string values are preserved
    expect(t("en", "dashboard.lastSynced", { time: "", ignored: "x" })).toBe(
      "Last synced "
    );
  });

  it("TC-EXT04-03: normalizeLocale accepts regional variants and rejects malformed/non-string inputs to en", () => {
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale(" EN-us ")).toBe("en");
    expect(normalizeLocale("en_GB")).toBe("en");
    expect(normalizeLocale("vi")).toBe("vi");
    expect(normalizeLocale("VI")).toBe("vi");
    expect(normalizeLocale("  vi-VN ")).toBe("vi");
    expect(normalizeLocale("vi_VN")).toBe("vi");
    expect(normalizeLocale("vi-VN-u-nu-latn")).toBe("vi");

    for (const invalid of [
      "",
      "   ",
      "v",
      "vie",
      "vietnamese",
      "fr",
      "en-US-x-private-extra?",
      null,
      undefined,
      0,
      42,
      true,
      ["vi"] as unknown,
      { locale: "vi" } as unknown,
      Symbol("vi") as unknown,
    ]) {
      if (invalid === "en-US-x-private-extra?") {
        expect(normalizeLocale(invalid)).toBe("en");
      } else if (typeof invalid === "string" && invalid.trim().length > 0) {
        expect(normalizeLocale(invalid)).toBe("en");
      } else if (typeof invalid === "string") {
        expect(normalizeLocale(invalid)).toBe("en");
      } else {
        expect(normalizeLocale(invalid)).toBe("en");
      }
    }
  });

  it("TC-EXT04-04: storage helpers normalize values and never throw for missing, null or restricted storage", () => {
    const map = new Map<string, string>();
    let getCalls = 0;
    let setCalls = 0;
    const storage: Pick<Storage, "getItem" | "setItem"> = {
      getItem: (key) => {
        getCalls += 1;
        return map.get(key) ?? null;
      },
      setItem: (key, value) => {
        setCalls += 1;
        map.set(key, value);
      },
    };

    expect(readStoredLocale(storage)).toBe("en");
    expect(getCalls).toBe(1);
    expect(writeStoredLocale("vi", storage)).toBe(true);
    expect(setCalls).toBe(1);
    expect(map.get(LOCALE_STORAGE_KEY)).toBe("vi");
    expect(readStoredLocale(storage)).toBe("vi");

    map.set(LOCALE_STORAGE_KEY, "VI-vn");
    expect(readStoredLocale(storage)).toBe("vi");
    map.set(LOCALE_STORAGE_KEY, "invalid-locale");
    expect(readStoredLocale(storage)).toBe("en");
    map.delete(LOCALE_STORAGE_KEY);

    expect(writeStoredLocale("vi-VN" as Locale, storage)).toBe(true);
    expect(map.get(LOCALE_STORAGE_KEY)).toBe("vi");

    expect(readStoredLocale(null)).toBe("en");
    expect(writeStoredLocale("vi", null)).toBe(false);
    expect(readStoredLocale()).toBe("en");
    expect(writeStoredLocale("vi")).toBe(false);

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

  it("TC-EXT04-05: SSR defaults to en, explicit initialLocale normalizes, context fallback is en, and provider source wires storage/lang safely", () => {
    const defaultHtml = renderToStaticMarkup(
      React.createElement(LanguageToggle)
    );
    expect(defaultHtml).toContain('aria-label="Language switcher"');
    expect(defaultHtml).toMatch(/aria-pressed="true"[^>]*data-locale-option="en"/);

    const normalizedViHtml = renderToStaticMarkup(
      React.createElement(LocaleProvider, {
        initialLocale: "vi-VN" as Locale,
        children: React.createElement(LanguageToggle),
      })
    );
    expect(normalizedViHtml).toContain('aria-label="Chuyển đổi ngôn ngữ"');
    expect(normalizedViHtml).toMatch(/aria-pressed="true"[^>]*data-locale-option="vi"/);

    // No-provider usage must remain safe (default context = en) and not crash SSR.
    const outsideProvider = renderToStaticMarkup(
      React.createElement(DashboardSidebarNav)
    );
    expect(outsideProvider).toContain("Repositories");

    const providerSource = readProjectFile("src/components/i18n/LocaleProvider.tsx");
    expect(providerSource).toContain('addEventListener("storage"');
    expect(providerSource).toContain('removeEventListener("storage"');
    expect(providerSource).toContain("document.documentElement.lang");
    expect(providerSource).toContain("readStoredLocale()");
    expect(providerSource).toContain("writeStoredLocale(");
    expect(providerSource).not.toContain("localStorage.");
  });

  it("TC-EXT04-06: LanguageToggle exposes accessible segmented EN/VI controls with localized aria labels", () => {
    const enHtml = renderWithLocale("en", React.createElement(LanguageToggle));
    expect(enHtml).toContain('role="group"');
    expect(enHtml).toContain('data-testid="language-toggle"');
    expect(enHtml).toContain('aria-label="Language switcher"');
    expect(enHtml).toContain('aria-label="Switch language to English"');
    expect(enHtml).toContain('aria-label="Switch language to Vietnamese"');
    expect(enHtml.indexOf(">EN<")).toBeLessThan(enHtml.indexOf(">VI<"));
    expect(enHtml).toMatch(/aria-pressed="true"[^>]*data-locale-option="en"/);
    expect(enHtml).toMatch(/aria-pressed="false"[^>]*data-locale-option="vi"/);
    expect(enHtml).not.toContain('type="submit"');

    const viHtml = renderWithLocale("vi", React.createElement(LanguageToggle, { compact: true }));
    expect(viHtml).toContain('aria-label="Chuyển đổi ngôn ngữ"');
    expect(viHtml).toContain('aria-label="Chuyển ngôn ngữ sang Tiếng Anh"');
    expect(viHtml).toContain('aria-label="Chuyển ngôn ngữ sang Tiếng Việt"');
    expect(viHtml).toMatch(/aria-pressed="true"[^>]*data-locale-option="vi"/);
    expect(viHtml).toMatch(/aria-pressed="false"[^>]*data-locale-option="en"/);
  });
});

describe("EXT-04 QA: bilingual SSR across all screens & preserved public outputs", () => {
  it("TC-EXT04-07: LandingPageContent renders localized EN and VI copy, retains routes and overrides English default CTA labels in VI", () => {
    const enGuest = renderWithLocale(
      "en",
      React.createElement(LandingPageContent, { isAuthenticated: false })
    );
    expect(enGuest).toContain("data-testid=\"language-toggle\"");
    expect(enGuest).toContain("Turn Your GitHub Repos Into a Job-Ready CV");
    expect(enGuest).toContain("Continue with GitHub");
    expect(enGuest).toContain("How It Works");
    expect(enGuest).toContain('href="#how-it-works"');
    expect(enGuest).toContain('href="#outputs"');
    expect(enGuest).toContain('href="#live-example"');

    const enAuthWithDefaults = renderWithLocale(
      "en",
      React.createElement(LandingPageContent, {
        isAuthenticated: true,
        defaultCtaLabels: {
          goToDashboard: "Go to Dashboard",
          continueWithGithub: "Continue with GitHub",
          signInFree: "Sign in with GitHub — Free",
        },
      })
    );
    expect(enAuthWithDefaults).toContain("Go to Dashboard");
    expect(enAuthWithDefaults).toContain('href="/dashboard"');

    const viGuest = renderWithLocale(
      "vi",
      React.createElement(LandingPageContent, { isAuthenticated: false })
    );
    expect(viGuest).toContain("Biến Kho GitHub Thành CV, README &amp; Portfolio Chuẩn Tuyển Dụng.");
    expect(viGuest).toContain("Tiếp tục với GitHub");
    expect(viGuest).toContain("Cách Hoạt Động");
    expect(viGuest).not.toContain("Turn Your GitHub Repos Into a Job-Ready CV");
    expect(viGuest).not.toContain("Continue with GitHub");
    expect(viGuest).not.toContain("How It Works");
    expect(viGuest).toContain('data-testid="language-toggle"');

    const viAuth = renderWithLocale(
      "vi",
      React.createElement(LandingPageContent, {
        isAuthenticated: true,
        defaultCtaLabels: {
          goToDashboard: "Go to Dashboard",
          continueWithGithub: "Continue with GitHub",
          signInFree: "Sign in with GitHub — Free",
        },
      })
    );
    expect(viAuth).toContain("Vào Bảng điều khiển");
    expect(viAuth).not.toContain("Go to Dashboard");
    expect(viAuth).toContain('href="/dashboard"');
  });

  it("TC-EXT04-08: dashboard shell, account controls, stepper and RepoCard states localize cleanly in VI and preserve EN", () => {
    const navVi = renderWithLocale("vi", React.createElement(DashboardSidebarNav));
    for (const label of ["Kho lưu trữ", "Tạo CV", "Trình tạo README", "Trang Portfolio"]) {
      expect(navVi).toContain(label);
    }
    expect(navVi).toContain('aria-current="page"');
    expect(navVi).not.toContain('href="/vi/');
    expect(navVi).toContain('href="/dashboard"');

    const navEn = renderWithLocale("en", React.createElement(DashboardSidebarNav));
    for (const label of ["Repositories", "CV Builder", "README Studio", "Portfolio Editor"]) {
      expect(navEn).toContain(label);
    }

    const connectionVi = renderWithLocale("vi", React.createElement(SidebarConnectionStatus));
    expect(connectionVi).toContain("Đã kết nối GitHub");
    const signOutVi = renderWithLocale("vi", React.createElement(SidebarSignOutButton));
    expect(signOutVi).toContain('aria-label="Đăng xuất"');
    expect(signOutVi).toContain('title="Đăng xuất"');

    const quotaVi = renderWithLocale(
      "vi",
      React.createElement(SidebarQuotaIndicator, { initialRemaining: 8, initialLimit: 10 })
    );
    expect(quotaVi).toContain("8 / 10 lượt phân tích AI còn lại hôm nay");

    const stepperZeroVi = renderWithLocale(
      "vi",
      React.createElement(WorkflowStepper, { analyzedRepoCount: 0, portfolioStatus: "DRAFT" })
    );
    expect(stepperZeroVi).toContain("Quy trình 4 bước");
    expect(stepperZeroVi).toContain("Chọn tối đa 6 kho bên dưới");
    expect(stepperZeroVi.match(/aria-current="step"/g)).toHaveLength(1);

    const stepperDoneVi = renderWithLocale(
      "vi",
      React.createElement(WorkflowStepper, { analyzedRepoCount: 1, portfolioStatus: "PUBLISHED" })
    );
    expect(stepperDoneVi).toContain("Đã phân tích 1 kho");
    expect(stepperDoneVi).toContain("Trang công khai đang hoạt động");
    expect(stepperDoneVi).toContain("Quản lý Portfolio");
    expect(stepperDoneVi).not.toContain('aria-current="step"');

    const emptyCardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: { ...SAMPLE_REPO, isEmpty: true, lastCommitSha: "" },
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
      })
    );
    expect(emptyCardVi).toContain("Kho trống");
    expect(emptyCardVi).toContain("Vô hiệu hóa");
    expect(emptyCardVi).toContain('data-disabled="true"');

    const analyzedCardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: ANALYZED_REPO,
        isSelected: true,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
        onReanalyze: vi.fn(),
      })
    );
    expect(analyzedCardVi).toContain("Đã lưu cache · Gemini");
    expect(analyzedCardVi).toContain("Phân tích lại");
    expect(analyzedCardVi).toContain("Điểm 88");

    const queuedCardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: SAMPLE_REPO,
        isSelected: true,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
      })
    );
    expect(queuedCardVi).toContain("Đang chờ phân tích AI");
    expect(queuedCardVi).toContain("Chưa phân tích");

    const failedCardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: SAMPLE_REPO,
        isSelected: true,
        isLimitReached: false,
        analysisError: "Daily AI analysis limit reached (10/10 used in 24h).",
        onToggleSelect: vi.fn(),
        onRetry: vi.fn(),
      })
    );
    expect(failedCardVi).toContain("Phân tích thất bại");
    expect(failedCardVi).toContain("Thử lại");
    expect(failedCardVi).toContain('title="Daily AI analysis limit reached (10/10 used in 24h)."');

    const emptyReadmeVi = renderWithLocale("vi", React.createElement(ReadmeEmptyStateClient));
    expect(emptyReadmeVi).toContain("Trình tạo README");
    expect(emptyReadmeVi).toContain("Đồng bộ &amp; Phân tích Kho lưu trữ");
    expect(emptyReadmeVi).toContain("Tạo README Hồ sơ");
    expect(emptyReadmeVi).toContain('href="/dashboard"');
    expect(emptyReadmeVi).toContain('href="/dashboard/readme/profile"');
    expect(emptyReadmeVi).not.toContain("Sync &amp; Analyze Repositories");
  });

  it("TC-EXT04-09: CV Builder renders localized VI headings/skills/states while preserving English mode and key selectors", () => {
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
    expect(cvVi).toContain("Đặt lại từ AI");
    expect(cvVi).toContain('aria-label="Add Ngôn ngữ lập trình skill"');
    expect(cvVi).toContain('aria-label="Add to Ngôn ngữ lập trình"');
    expect(cvVi).not.toContain('data-testid="cv-unsaved-reminder"');

    const cvEmptySkillsVi = renderWithLocale(
      "vi",
      React.createElement(CvBuilderClient, {
        initialCvData: {
          ...SAMPLE_CV,
          skills: { languages: [], frameworks: [], devopsAndDb: [] },
        },
        initialAnalyzedRepoCount: 1,
        username: "alpha",
      })
    );
    expect(cvEmptySkillsVi).toContain('data-testid="skill-examples-languages"');
    expect(cvEmptySkillsVi).toContain('data-testid="skill-examples-frameworks"');
    expect(cvEmptySkillsVi).toContain('data-testid="skill-examples-devopsAndDb"');
    expect(cvEmptySkillsVi).toContain("Ví dụ:");

    const cvEn = renderWithLocale(
      "en",
      React.createElement(CvBuilderClient, {
        initialCvData: SAMPLE_CV,
        initialAnalyzedRepoCount: 1,
        username: "alpha",
      })
    );
    expect(cvEn).toContain("Technical CV Builder");
    expect(cvEn).toContain("Programming Languages");
    expect(cvEn).toContain("Analyzed via Gemini · 94% grounded");
    expect(cvEn).toContain("Export ATS PDF");

    const cvNoReposEn = renderWithLocale(
      "en",
      React.createElement(CvBuilderClient, {
        initialCvData: { ...SAMPLE_CV, projects: [] },
        initialAnalyzedRepoCount: 0,
        username: "alpha",
      })
    );
    expect(cvNoReposEn).toContain("No analyzed repositories yet");
    expect(cvNoReposEn).toContain("Analyze Repositories");
  });

  it("TC-EXT04-10: README Studio and Profile README localize VI copy, preserve Save Draft selector, guide links and maxlength", () => {
    const readmeVi = renderWithLocale("vi", makeReadmeStudioElement({
      sourceAnalysis: {
        id: "ana_readme_1",
        providerUsed: "GEMINI",
        commitSha: "a4f8c1234567890",
        evidenceFiles: ["README.md"],
        confidenceScore: 0.9,
        createdAt: "2026-12-24T00:00:00.000Z",
      },
    }));
    expect(readmeVi).toContain("README Kho mã nguồn");
    expect(readmeVi).toContain("README Hồ sơ (@alpha)");
    expect(readmeVi).toContain('aria-label="Save Draft"');
    expect(readmeVi).toContain("Lưu bản nháp");
    expect(readmeVi).toContain("Sao chép Markdown");
    expect(readmeVi).toContain("Tải README.md");
    expect(readmeVi).toContain("Xem trước GitHub (GFM)");
    expect(readmeVi).toContain("Tạo qua Gemini");
    expect(readmeVi).toContain("Đã kiểm chứng với README.md");
    expect(readmeVi).not.toContain('data-testid="readme-unsaved-reminder"');

    const profileVi = renderWithLocale("vi", makeProfileReadmeElement());
    expect(profileVi).toContain("README Hồ sơ (@alpha)");
    expect(profileVi).toContain("Bản nháp khởi đầu");
    expect(profileVi).toContain("Cách đăng tải");
    expect(profileVi).toContain("Tạo lại");
    expect(profileVi).toContain('data-testid="profile-readme-publish-guide"');
    expect(profileVi).toContain("Mở github.com/new");
    expect(profileVi).toContain('rel="noopener noreferrer"');
    expect(profileVi).toContain('data-testid="profile-readme-hydration-badge"');
    expect(profileVi).toContain('data-testid="profile-readme-guidance-banner"');
    expect(profileVi).not.toContain('data-testid="profile-readme-unsaved-reminder"');

    const profileEn = renderWithLocale("en", makeProfileReadmeElement());
    expect(profileEn).toContain("Starter profile draft");
    expect(profileEn).toContain("How to publish");
    expect(profileEn).toContain("Open github.com/new");
  });

  it("TC-EXT04-11: Portfolio Editor localizes DRAFT/PUBLISHED states, preserves switch/callout testids and keeps public preview in recruiter English", () => {
    const draftVi = renderWithLocale("vi", makePortfolioEditorElement("DRAFT"));
    expect(draftVi).toContain("Trình Chỉnh Sửa Portfolio Công Khai");
    expect(draftVi).toContain('data-testid="portfolio-status-badge"');
    expect(draftVi).toContain('data-testid="portfolio-draft-callout"');
    expect(draftVi).not.toContain('data-testid="portfolio-live-callout"');
    expect(draftVi).toContain('role="switch"');
    expect(draftVi).toContain('aria-label="Publish public portfolio"');
    expect(draftVi).toContain('aria-checked="false"');
    expect(draftVi).toContain("Bản nháp");
    expect(draftVi).toContain("Công khai ngay");
    expect(draftVi).toContain("Chọn giao diện");
    expect(draftVi).not.toContain("/vi/u/");
    expect(draftVi).toContain("/u/alpha");

    const publishedVi = renderWithLocale("vi", makePortfolioEditorElement("PUBLISHED"));
    expect(publishedVi).toContain('data-testid="portfolio-live-callout"');
    expect(publishedVi).not.toContain('data-testid="portfolio-draft-callout"');
    expect(publishedVi).toContain('aria-checked="true"');
    expect(publishedVi).toContain("Mở trang trực tuyến");
    expect(publishedVi).toContain("Mở Portfolio trực tuyến");
    expect(publishedVi).toContain('href="/u/alpha"');
    expect(publishedVi).toContain('target="_blank"');
    expect(publishedVi).toContain('rel="noopener noreferrer"');

    const draftEn = renderWithLocale("en", makePortfolioEditorElement("DRAFT"));
    expect(draftEn).toContain("Public Portfolio Editor");
    expect(draftEn).toContain("Publish Live");
    expect(draftEn).toContain("Draft");
  });

  it("TC-EXT04-12: recruiter-facing themes and CV preview remain identical international English regardless of UI locale", () => {
    const lightEn = renderWithLocale(
      "en",
      React.createElement(MinimalLightTheme, { portfolio: SAMPLE_PUBLIC_VM })
    );
    const lightVi = renderWithLocale(
      "vi",
      React.createElement(MinimalLightTheme, { portfolio: SAMPLE_PUBLIC_VM })
    );
    expect(lightVi).toBe(lightEn);
    expect(lightVi).toContain("Download CV (PDF)");
    expect(lightVi).toContain("Programming Languages");
    expect(lightVi).toContain("Frameworks &amp; Libraries");
    expect(lightVi).toContain("Databases, Infrastructure &amp; Tools");
    expect(lightVi).toContain("Featured Projects");
    expect(lightVi).toContain("View on GitHub");

    const darkVm: PublicPortfolioViewModel = { ...SAMPLE_PUBLIC_VM, theme: "DEVELOPER_DARK" };
    const darkEn = renderWithLocale(
      "en",
      React.createElement(DeveloperDarkTheme, { portfolio: darkVm })
    );
    const darkVi = renderWithLocale(
      "vi",
      React.createElement(DeveloperDarkTheme, { portfolio: darkVm })
    );
    expect(darkVi).toBe(darkEn);
    expect(darkVi).toContain("Download CV (PDF)");
    expect(darkVi).toContain("Featured Projects");
    expect(darkVi).toContain("Source Code");

    const previewEn = renderWithLocale(
      "en",
      React.createElement(CvPreviewSheet, { cvData: SAMPLE_CV })
    );
    const previewVi = renderWithLocale(
      "vi",
      React.createElement(CvPreviewSheet, { cvData: SAMPLE_CV })
    );
    expect(previewVi).toBe(previewEn);
    expect(previewVi).toContain("Technical Skills");
    expect(previewVi).toContain("Programming Languages");
    expect(previewVi).toContain("Featured Projects");

    const pdfSource = readProjectFile("src/components/cv/AtsResumePdf.tsx");
    expect(pdfSource).not.toContain("useLocale");
    expect(pdfSource).not.toContain("@/lib/i18n");
  });

  it("TC-EXT04-13: localized SSR escaping blocks script/attribute injection from user data and interpolation", () => {
    const attack = `<script>alert("x")</script><img src=x onerror=alert(1)>`;
    const attackCv: CvData = {
      ...SAMPLE_CV,
      header: { ...SAMPLE_CV.header, fullName: attack, headline: `\"><svg/onload=alert(1)>` },
      projects: [
        {
          ...SAMPLE_CV.projects[0]!,
          title: attack,
          repoUrl: "javascript:alert(1)",
          techStack: [attack],
          highlights: [attack],
        },
      ],
    };

    const cvHtml = renderWithLocale(
      "vi",
      React.createElement(CvBuilderClient, {
        initialCvData: attackCv,
        initialAnalyzedRepoCount: 1,
        username: "alpha",
      })
    );
    expect(cvHtml.toLowerCase()).not.toContain("<script>alert");
    expect(cvHtml.toLowerCase()).not.toContain("<img src=x onerror");
    expect(cvHtml.toLowerCase()).not.toContain("<svg/onload");
    expect(cvHtml).toContain("&lt;script&gt;");

    const portfolioHtml = renderWithLocale(
      "vi",
      makePortfolioEditorElement("PUBLISHED", { initialCvData: attackCv })
    );
    expect(portfolioHtml.toLowerCase()).not.toContain("<script>alert");
    expect(portfolioHtml.toLowerCase()).not.toContain("<img src=x onerror");
    expect(portfolioHtml.toLowerCase()).not.toContain("<svg/onload");
    expect(portfolioHtml).not.toContain('href="javascript:');

    const repoHtml = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: { ...SAMPLE_REPO, description: attack, fullName: attack },
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
      })
    );
    expect(repoHtml.toLowerCase()).not.toContain("<script>alert");
    expect(repoHtml.toLowerCase()).not.toContain("<img src=x onerror");
    expect(repoHtml).toContain("&lt;script&gt;");

    const interpolated = t("vi", "cv.skills.duplicate", { skill: attack });
    expect(interpolated).toContain(attack);
    expect(interpolated).not.toContain("undefined");
  });
});

describe("EXT-04 QA: guardrails, regressions & defect probes", () => {
  it("TC-EXT04-14: preserves existing selectors and source-string invariants required by prior MVP/EXT QA suites", () => {
    const unsavedSource = readProjectFile("src/components/dashboard/UnsavedChangesContext.tsx");
    for (const literal of ["Save & Leave", "Discard Changes", "Stay on Page"]) {
      expect(unsavedSource).toContain(literal);
    }
    expect(unsavedSource).toContain('data-testid="unsaved-navigation-modal"');

    const cvSource = readProjectFile("src/components/cv/CvBuilderClient.tsx");
    for (const literal of [
      "is already listed in your skills.",
      "Maximum of 30 skills per category reached.",
    ]) {
      expect(cvSource).toContain(literal);
    }
    expect(cvSource).toContain('data-testid="cv-unsaved-reminder"');
    expect(cvSource).toContain("data-testid={`skill-examples-${key}`}");

    expect(readProjectFile("src/components/i18n/LanguageToggle.tsx")).toContain(
      'data-testid="language-toggle"'
    );
    expect(readProjectFile("src/components/readme/ReadmeStudioClient.tsx")).toContain(
      'data-testid="readme-unsaved-reminder"'
    );
    expect(
      readProjectFile("src/components/readme/ProfileReadmeStudioClient.tsx")
    ).toContain('data-testid="profile-readme-unsaved-reminder"');
    expect(readProjectFile("src/components/portfolio/PortfolioEditorClient.tsx")).toContain(
      'data-testid="portfolio-status-badge"'
    );
    expect(readProjectFile("src/components/portfolio/PortfolioEditorClient.tsx")).toContain(
      'data-testid="portfolio-live-callout"'
    );
    expect(readProjectFile("src/components/portfolio/PortfolioEditorClient.tsx")).toContain(
      'data-testid="portfolio-draft-callout"'
    );
  });

  it("TC-EXT04-15: scope and security guardrails hold (zero-dep dictionary, no locale routes, untouched recruiter/AI modules, no unsafe HTML injection)", () => {
    const i18nSource = readProjectFile("src/lib/i18n.ts");
    expect(i18nSource).not.toMatch(/^\s*import\s+/m);
    expect(i18nSource).not.toContain("require(");

    const packageJson = readProjectFile("package.json");
    for (const bannedDep of [
      "i18next",
      "react-i18next",
      "next-intl",
      "react-intl",
      "@formatjs/intl",
      "next-i18next",
    ]) {
      expect(packageJson, `Unapproved i18n dependency added: ${bannedDep}`).not.toContain(
        `"${bannedDep}"`
      );
    }

    expect(existsSync(path.join(PROJECT_ROOT, "src/app/[locale]"))).toBe(false);
    expect(
      walkSourceFiles("src/app").some((relPath) => relPath.includes("[locale]"))
    ).toBe(false);

    const protectedFiles = [
      ...walkSourceFiles("src/agent"),
      "src/components/cv/AtsResumePdf.tsx",
      "src/components/cv/CvPreviewSheet.tsx",
      "src/components/portfolio/MinimalLightTheme.tsx",
      "src/components/portfolio/DeveloperDarkTheme.tsx",
    ];
    for (const relPath of protectedFiles) {
      const source = readProjectFile(relPath);
      expect(source, `${relPath} must not use UI locale`).not.toMatch(
        /useLocale|LanguageToggle|@\/lib\/i18n|LocaleProvider/
      );
    }

    const changedUiFiles = [
      "src/lib/i18n.ts",
      "src/components/i18n/LocaleProvider.tsx",
      "src/components/i18n/LanguageToggle.tsx",
      "src/components/landing/LandingPageContent.tsx",
      "src/components/dashboard/DashboardSidebarNav.tsx",
      "src/components/dashboard/SidebarAccountMeta.tsx",
      "src/components/dashboard/SidebarQuotaIndicator.tsx",
      "src/components/dashboard/WorkflowStepper.tsx",
      "src/components/dashboard/RepoCard.tsx",
      "src/components/dashboard/RepoDashboardClient.tsx",
      "src/components/dashboard/UnsavedChangesContext.tsx",
      "src/components/cv/CvBuilderClient.tsx",
      "src/components/readme/ReadmeStudioClient.tsx",
      "src/components/readme/ProfileReadmeStudioClient.tsx",
      "src/components/readme/ReadmeEmptyStateClient.tsx",
      "src/components/portfolio/PortfolioEditorClient.tsx",
      "src/app/layout.tsx",
      "src/app/page.tsx",
      "src/app/dashboard/layout.tsx",
      "src/app/dashboard/readme/page.tsx",
    ];
    for (const relPath of changedUiFiles) {
      const source = readProjectFile(relPath);
      expect(source, `${relPath} uses dangerouslySetInnerHTML`).not.toContain(
        "dangerouslySetInnerHTML"
      );
    }

    const toggleSource = readProjectFile("src/components/i18n/LanguageToggle.tsx");
    expect(toggleSource).not.toContain("useRouter");
    expect(toggleSource).not.toContain("window.location");
    expect(toggleSource).not.toContain("router.push");
    expect(toggleSource).not.toContain("href=");

    // Returning to the default locale must not alter route paths or add /en or /vi prefixes.
    const viNav = renderWithLocale("vi", React.createElement(DashboardSidebarNav));
    expect(viNav).toContain('href="/dashboard"');
    expect(viNav).toContain('href="/dashboard/cv"');
    expect(viNav).toContain('href="/dashboard/readme"');
    expect(viNav).toContain('href="/dashboard/portfolio"');
    expect(viNav).not.toMatch(/href="\/(?:en|vi)\//);
  });

  it("TC-EXT04-16: [BUG-EXT-04-01 probe] Dashboard 429/error feedback has no unguarded English literals and no dead translation keys", () => {
    const forbiddenDashboardPhrases = [
      "Rate limit resets at",
      "Quota resets at",
      "GitHub API rate limit exceeded.",
      "Daily AI analysis limit reached (10/10 used in 24h).",
      "Unable to analyze repository right now. Please try again.",
      "Network error while analyzing repository. Please check your connection.",
      "Groq (Tier-2 fallback)",
    ];
    expect(
      findUnguardedEnglishLiterals(
        "src/components/dashboard/RepoDashboardClient.tsx",
        forbiddenDashboardPhrases
      )
    ).toEqual([]);
    expect(collectUnusedTranslationKeys()).toEqual([]);
  });

  it("TC-EXT04-17: [BUG-EXT-04-02 probe] CV Builder provider badges must be localized in VI mode", () => {
    const cvVi = renderWithLocale(
      "vi",
      React.createElement(CvBuilderClient, {
        initialCvData: MULTI_PROVIDER_CV,
        initialAnalyzedRepoCount: 3,
        username: "alpha",
      })
    );
    expect(cvVi).not.toContain("Analyzed via Gemini");
    expect(cvVi).not.toContain("Analyzed via Groq");
    expect(cvVi).not.toContain("94% grounded");
    expect(cvVi).not.toContain("Rule Fallback");
    expect(cvVi).not.toContain("Analyzed via");
  });

  it("TC-EXT04-18: [BUG-EXT-04-02 probe] CV Builder client error/export/re-analyze fallbacks must not be hardcoded English in VI", () => {
    const forbiddenCvPhrases = [
      "Unable to save CV changes right now.",
      "Network error while saving CV changes. Please retry.",
      "Failed to reset CV from AI analyses.",
      "Network error while resetting CV from AI analyses.",
      "Failed to export ATS PDF.",
      "Network error while generating ATS PDF. Please try again.",
      "Failed to re-analyze repository.",
      "Network error while re-analyzing repository.",
    ];
    expect(
      findUnguardedEnglishLiterals(
        "src/components/cv/CvBuilderClient.tsx",
        forbiddenCvPhrases
      )
    ).toEqual([]);
  });

  it("TC-EXT04-19: [BUG-EXT-04-03 probe] README/Profile README/Portfolio Editor error and clipboard fallbacks must not be hardcoded English in VI", () => {
    expect(
      findUnguardedEnglishLiterals("src/components/readme/ReadmeStudioClient.tsx", [
        "Unable to save README draft.",
        "Network error while saving README draft. Please try again.",
        "Unable to regenerate README.md.",
        "Network error while regenerating README.md. Please try again.",
        "Clipboard access is unavailable in this browser context.",
        "Failed to copy Markdown to clipboard. Please copy manually.",
      ])
    ).toEqual([]);
    expect(
      findUnguardedEnglishLiterals("src/components/readme/ProfileReadmeStudioClient.tsx", [
        "Unable to save Profile README draft.",
        "Network error while saving Profile README draft. Please try again.",
        "Unable to regenerate Profile README.md.",
        "Network error while regenerating Profile README.md. Please try again.",
        "Clipboard access is unavailable in this browser context.",
        "Failed to copy Markdown to clipboard. Please copy manually.",
      ])
    ).toEqual([]);
    expect(
      findUnguardedEnglishLiterals("src/components/portfolio/PortfolioEditorClient.tsx", [
        "Could not save portfolio settings. Please verify your inputs.",
        "Network error while saving portfolio. Please try again.",
      ])
    ).toEqual([]);
  });

  it("TC-EXT04-20: [BUG-EXT-04-04 probe] VI dashboard and repo cards must not display English relative timestamps", () => {
    const englishRelativePattern =
      /\b(?:just now|Never|Unknown|\d+\s*(?:min|mins|h|d|w|mo|y)\s+ago)\b/;

    const cardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: SAMPLE_REPO,
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
      })
    );
    expect(cardVi).not.toMatch(englishRelativePattern);

    const neverCardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: { ...SAMPLE_REPO, pushedAt: "" },
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
      })
    );
    expect(neverCardVi).not.toContain("Never");

    const unknownCardVi = renderWithLocale(
      "vi",
      React.createElement(RepoCard, {
        repository: { ...SAMPLE_REPO, pushedAt: "not-a-date" },
        isSelected: false,
        isLimitReached: false,
        onToggleSelect: vi.fn(),
      })
    );
    expect(unknownCardVi).not.toContain("Unknown");

    const dashboardVi = renderWithLocale(
      "vi",
      React.createElement(RepoDashboardClient, {
        initialRepositories: [SAMPLE_REPO],
        initialLastSyncedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
        username: "alpha",
      })
    );
    expect(dashboardVi).toContain("Đồng bộ gần nhất");
    expect(dashboardVi).not.toMatch(englishRelativePattern);
  });
});
