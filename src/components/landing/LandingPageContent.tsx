"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Code2,
  FileSearch,
  FileText,
  FolderOpen,
  Globe,
  RefreshCw,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";

export interface LandingPageContentProps {
  isAuthenticated: boolean;
  signInAction?: () => Promise<void> | void;
  brandLogo?: ReactNode;
  arrowIcon?: ReactNode;
  terminalIcon?: ReactNode;
  defaultCtaLabels?: {
    goToDashboard: string;
    continueWithGithub: string;
    signInFree: string;
  };
}

export function LandingPageContent({
  isAuthenticated,
  signInAction,
  brandLogo,
  arrowIcon,
  terminalIcon,
  defaultCtaLabels,
}: LandingPageContentProps) {
  const { locale, t } = useLocale();

  const goToDashboardLabel =
    locale === "en" && defaultCtaLabels
      ? defaultCtaLabels.goToDashboard
      : t("landing.cta.goToDashboard");
  const continueGithubLabel =
    locale === "en" && defaultCtaLabels
      ? defaultCtaLabels.continueWithGithub
      : t("landing.cta.continueGithub");
  const signInFreeLabel =
    locale === "en" && defaultCtaLabels
      ? defaultCtaLabels.signInFree
      : t("landing.cta.signInFree");

  const resolvedArrow = arrowIcon ?? <ArrowRight className="w-4 h-4" aria-hidden="true" />;
  const resolvedTerminal = terminalIcon ?? (
    <Terminal className="w-[18px] h-[18px]" aria-hidden="true" />
  );
  const resolvedBrand = brandLogo ?? <BrandLogo size={32} className="shrink-0" />;

  return (
    <div className="min-h-screen flex flex-col bg-light-background text-light-on-background">
      {/* Top Navigation Bar */}
      <header className="bg-light-surface border-b border-light-outline sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-lg sm:px-xl h-16 flex items-center justify-between gap-sm sm:gap-lg">
          <Link href="/" className="flex items-center gap-sm text-light-on-surface shrink-0">
            {resolvedBrand}
            <span className="font-title text-title-md text-light-on-surface">GitFolio AI</span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-2xl">
            <a
              href="#how-it-works"
              className="font-label text-label-lg text-light-on-surface-muted hover:text-light-on-surface transition-colors duration-state-change"
            >
              {t("landing.nav.howItWorks")}
            </a>
            <a
              href="#outputs"
              className="font-label text-label-lg text-light-on-surface-muted hover:text-light-on-surface transition-colors duration-state-change"
            >
              {t("landing.nav.outputs")}
            </a>
            <a
              href="#live-example"
              className="font-label text-label-lg text-light-on-surface-muted hover:text-light-on-surface transition-colors duration-state-change"
            >
              {t("landing.nav.liveExample")}
            </a>
          </nav>

          <div className="flex items-center gap-xs sm:gap-sm shrink-0">
            <LanguageToggle compact />

            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className={buttonVariants({ variant: "primary", size: "md" })}
              >
                <span>{goToDashboardLabel}</span>
                {resolvedArrow}
              </Link>
            ) : (
              <form action={signInAction}>
                <Button type="submit" variant="github" size="md" className="px-sm sm:px-lg">
                  {resolvedTerminal}
                  <span className="hidden sm:inline">{continueGithubLabel}</span>
                  <span className="sm:hidden">{t("landing.cta.signInShort")}</span>
                </Button>
              </form>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-lg sm:px-xl pt-3xl sm:pt-4xl pb-3xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2xl lg:gap-3xl items-center">
            <div className="lg:col-span-6 flex flex-col items-start gap-lg">
              <Badge variant="primary">{t("landing.hero.badge")}</Badge>

              <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
                {t("landing.hero.title")}
              </h1>

              <p className="font-body text-body-lg text-light-on-surface-muted text-pretty max-w-prose">
                {t("landing.hero.subtitle")}
              </p>

              <div className="flex flex-wrap items-center gap-md pt-sm w-full sm:w-auto">
                {isAuthenticated ? (
                  <Link
                    href="/dashboard"
                    className={buttonVariants({ variant: "primary", size: "md" })}
                  >
                    <span>{goToDashboardLabel}</span>
                    {resolvedArrow}
                  </Link>
                ) : (
                  <form action={signInAction}>
                    <Button type="submit" variant="github" size="md">
                      {resolvedTerminal}
                      <span>{signInFreeLabel}</span>
                    </Button>
                  </form>
                )}

                <a
                  href="#live-example"
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  {t("landing.cta.previewSample")}
                </a>
              </div>
            </div>

            {/* Visual Mockup Card: GitHub Repo -> 3 Output Previews */}
            <div className="lg:col-span-6">
              <Card className="rounded-lg p-lg sm:p-xl flex flex-col gap-lg">
                {/* Source GitHub Repo Card */}
                <div className="bg-light-background border border-light-outline rounded p-md sm:p-lg flex items-center justify-between gap-md">
                  <div className="flex items-center gap-md min-w-0">
                    <span className="w-9 h-9 rounded bg-light-surface border border-light-outline flex items-center justify-center text-light-on-surface shrink-0">
                      <FolderOpen className="w-[18px] h-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-code text-code-md text-light-on-surface truncate">
                        alpha/smart-campus-api
                      </div>
                      <div className="font-code text-code-sm text-light-on-surface-muted truncate">
                        package.json · README.md · #a4f8c12
                      </div>
                    </div>
                  </div>
                  <Badge variant="success">
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-success"
                      aria-hidden="true"
                    />
                    <span>{t("landing.mockup.verified")}</span>
                  </Badge>
                </div>

                {/* Subtle Connector Arrow */}
                <div className="flex items-center justify-center gap-sm text-light-primary">
                  <span className="h-px flex-1 bg-light-outline" />
                  <span className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-light-primary-container text-light-on-primary-container">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-label text-label-sm">{t("landing.mockup.grounded")}</span>
                    <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </span>
                  <span className="h-px flex-1 bg-light-outline" />
                </div>

                {/* 3 Output Preview Cards */}
                <div className="grid grid-cols-1 gap-sm">
                  <div className="bg-light-surface border border-light-outline rounded px-md py-sm flex items-center justify-between gap-md">
                    <div className="flex items-center gap-sm min-w-0">
                      <FileText
                        className="w-5 h-5 text-light-primary shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-title text-title-md text-light-on-surface truncate">
                        {t("landing.mockup.cvTitle")}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-light-on-surface-muted shrink-0">
                      {t("landing.mockup.cvMeta")}
                    </span>
                  </div>

                  <div className="bg-light-surface border border-light-outline rounded px-md py-sm flex items-center justify-between gap-md">
                    <div className="flex items-center gap-sm min-w-0">
                      <Terminal
                        className="w-5 h-5 text-light-primary shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-title text-title-md text-light-on-surface truncate">
                        {t("landing.mockup.readmeTitle")}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-light-on-surface-muted shrink-0">
                      {t("landing.mockup.readmeMeta")}
                    </span>
                  </div>

                  <div className="bg-light-surface border border-light-outline rounded px-md py-sm flex items-center justify-between gap-md">
                    <div className="flex items-center gap-sm min-w-0">
                      <Globe className="w-5 h-5 text-light-primary shrink-0" aria-hidden="true" />
                      <span className="font-title text-title-md text-light-on-surface truncate">
                        {t("landing.mockup.portfolioTitle")}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-light-on-surface-muted shrink-0">
                      {t("landing.mockup.portfolioMeta")}
                    </span>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* How It Works 3-Step Horizontal Cards */}
        <section
          id="how-it-works"
          className="max-w-6xl mx-auto px-lg sm:px-xl py-3xl border-t border-light-outline"
        >
          <div className="mb-2xl">
            <h2 className="font-headline text-headline-lg text-light-on-surface mb-xs">
              {t("landing.how.title")}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-muted">
              {t("landing.how.subtitle")}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-lg items-stretch">
            <article className="bg-light-surface border border-light-outline rounded p-xl shadow-sm flex flex-col gap-md h-full">
              <div className="w-9 h-9 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
                <RefreshCw className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-title text-title-md text-light-on-surface">
                {t("landing.how.step1Title")}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-muted">
                {t("landing.how.step1Desc")}
              </p>
            </article>

            <article className="bg-light-surface border border-light-outline rounded p-xl shadow-sm flex flex-col gap-md h-full">
              <div className="w-9 h-9 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
                <FileSearch className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-title text-title-md text-light-on-surface">
                {t("landing.how.step2Title")}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-muted">
                {t("landing.how.step2Desc")}
              </p>
            </article>

            <article className="bg-light-surface border border-light-outline rounded p-xl shadow-sm flex flex-col gap-md h-full">
              <div className="w-9 h-9 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-title text-title-md text-light-on-surface">
                {t("landing.how.step3Title")}
              </h3>
              <p className="font-body text-body-md text-light-on-surface-muted">
                {t("landing.how.step3Desc")}
              </p>
            </article>
          </div>
        </section>

        {/* Three Output Highlights Grid */}
        <section
          id="outputs"
          className="max-w-6xl mx-auto px-lg sm:px-xl py-3xl border-t border-light-outline"
        >
          <div className="mb-2xl">
            <h2 className="font-headline text-headline-lg text-light-on-surface mb-xs">
              {t("landing.outputs.title")}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-muted">
              {t("landing.outputs.subtitle")}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-lg items-stretch">
            {/* Bento 1: CV Builder */}
            <article className="bg-light-surface border border-light-outline rounded p-xl shadow-sm flex flex-col justify-between gap-lg h-full">
              <div className="flex flex-col gap-xs">
                <h3 className="font-title text-title-md text-light-on-surface">
                  {t("landing.outputs.cvTitle")}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("landing.outputs.cvDesc")}
                </p>
              </div>
              <div className="bg-light-surface-subtle border border-light-outline rounded p-md flex flex-col gap-sm">
                <div className="bg-light-surface border border-light-outline rounded-xs p-md flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-light-on-surface">
                    ATS TECHNICAL RESUME
                  </span>
                  <span className="h-1.5 w-3/4 bg-light-outline rounded-full" />
                  <span className="font-code text-code-sm text-light-primary pt-xs">
                    FEATURED PROJECTS · ATS READY
                  </span>
                  <span className="h-1.5 w-full bg-light-outline rounded-full" />
                  <span className="h-1.5 w-5/6 bg-light-outline rounded-full" />
                </div>
              </div>
            </article>

            {/* Bento 2: README GFM Preview */}
            <article className="bg-light-surface border border-light-outline rounded p-xl shadow-sm flex flex-col justify-between gap-lg h-full">
              <div className="flex flex-col gap-xs">
                <h3 className="font-title text-title-md text-light-on-surface">
                  {t("landing.outputs.readmeTitle")}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("landing.outputs.readmeDesc")}
                </p>
              </div>
              <div className="bg-light-background border border-light-outline rounded p-md flex flex-col gap-sm">
                <div className="flex flex-wrap gap-xs">
                  <Badge variant="codePrimary">Next.js</Badge>
                  <Badge variant="codeSecondary">TypeScript</Badge>
                  <Badge variant="codeSuccess">PostgreSQL</Badge>
                </div>
                <div className="bg-light-surface border border-light-outline rounded-xs p-sm font-code text-code-sm text-light-on-surface-muted overflow-x-auto">
                  $ pnpm install &amp;&amp; pnpm dev
                </div>
              </div>
            </article>

            {/* Bento 3: Dark/Light Portfolio Themes */}
            <article
              id="live-example"
              className="bg-light-surface border border-light-outline rounded p-xl shadow-sm flex flex-col justify-between gap-lg h-full"
            >
              <div className="flex flex-col gap-xs">
                <h3 className="font-title text-title-md text-light-on-surface">
                  {t("landing.outputs.portfolioTitle")}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("landing.outputs.portfolioDescPrefix")}{" "}
                  <span className="font-code text-code-sm text-light-on-surface">/u/username</span>.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-sm">
                <div className="bg-light-surface border border-light-outline rounded-xs p-sm flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Minimal Light
                  </span>
                  <span className="h-1.5 w-4/5 bg-light-outline rounded-full" />
                  <span className="h-1.5 w-2/3 bg-light-surface-subtle rounded-full" />
                </div>
                <div className="bg-dark-background border border-dark-outline rounded-xs p-sm flex flex-col gap-xs">
                  <span className="font-label text-label-sm text-dark-on-surface">
                    Developer Dark
                  </span>
                  <span className="h-1.5 w-4/5 bg-dark-outline-strong rounded-full" />
                  <span className="h-1.5 w-2/3 bg-dark-primary rounded-full" />
                </div>
              </div>
            </article>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-light-outline bg-light-surface">
        <div className="max-w-6xl mx-auto px-lg sm:px-xl py-xl flex flex-col sm:flex-row items-center justify-between gap-md">
          <span className="font-body text-body-md text-light-on-surface-muted text-center sm:text-left">
            {t("landing.footer.copy")}
          </span>
          <a
            href="https://github.com/NTH236/GitFolio-AI"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-xs font-label text-label-lg text-light-on-surface-muted hover:text-light-on-surface transition-colors duration-state-change"
          >
            <Code2 className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>{t("landing.footer.githubRepo")}</span>
          </a>
        </div>
      </footer>
    </div>
  );
}

