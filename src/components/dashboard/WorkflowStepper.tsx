"use client";

import Link from "next/link";
import type { PortfolioStatus } from "@prisma/client";
import { ArrowRight, Check, FileText, Globe, Sparkles, Terminal } from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { cn } from "@/lib/utils";

export interface WorkflowStepperProps {
  analyzedRepoCount: number;
  portfolioStatus?: PortfolioStatus;
}

interface StepItem {
  number: number;
  title: string;
  description: string;
  href?: string;
  completed: boolean;
  current: boolean;
  icon: typeof Sparkles;
}

export function WorkflowStepper({
  analyzedRepoCount,
  portfolioStatus = "DRAFT",
}: WorkflowStepperProps) {
  const { t } = useLocale();
  const hasAnalyzedRepos = analyzedRepoCount > 0;
  const isPublished = portfolioStatus === "PUBLISHED";

  const steps: StepItem[] = [
    {
      number: 1,
      title: t("stepper.step1.title"),
      description: hasAnalyzedRepos
        ? t(
            analyzedRepoCount === 1 ? "stepper.step1.doneSingle" : "stepper.step1.donePlural",
            { count: analyzedRepoCount }
          )
        : t("stepper.step1.pending"),
      completed: hasAnalyzedRepos,
      current: !hasAnalyzedRepos,
      icon: Sparkles,
    },
    {
      number: 2,
      title: t("stepper.step2.title"),
      description: t("stepper.step2.desc"),
      href: "/dashboard/cv",
      completed: false,
      current: hasAnalyzedRepos && !isPublished,
      icon: FileText,
    },
    {
      number: 3,
      title: t("stepper.step3.title"),
      description: t("stepper.step3.desc"),
      href: "/dashboard/readme",
      completed: false,
      current: false,
      icon: Terminal,
    },
    {
      number: 4,
      title: t("stepper.step4.title"),
      description: isPublished ? t("stepper.step4.done") : t("stepper.step4.pending"),
      href: "/dashboard/portfolio",
      completed: isPublished,
      current: false,
      icon: Globe,
    },
  ];

  const nextAction = !hasAnalyzedRepos
    ? {
        label: t("stepper.next.noRepos"),
        href: null as string | null,
        ctaLabel: null as string | null,
      }
    : !isPublished
      ? {
          label: t("stepper.next.readyToBuild"),
          href: "/dashboard/cv",
          ctaLabel: t("stepper.next.openCv"),
        }
      : {
          label: t("stepper.next.published"),
          href: "/dashboard/portfolio",
          ctaLabel: t("stepper.next.managePortfolio"),
        };

  return (
    <section
      aria-label="Onboarding workflow"
      className="bg-light-surface border border-light-outline rounded p-lg flex flex-col gap-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <div className="flex flex-col gap-xs min-w-0">
          <span className="font-label text-label-sm text-light-primary uppercase tracking-wider">
            {t("stepper.label")}
          </span>
          <p className="font-body text-body-md text-light-on-surface-muted">{nextAction.label}</p>
        </div>

        {nextAction.href && nextAction.ctaLabel ? (
          <Link
            href={nextAction.href}
            className="inline-flex items-center gap-xs px-md py-xs rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-sm transition-colors duration-state-change shrink-0"
          >
            <span>{nextAction.ctaLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-sm">
        {steps.map((step) => {
          const Icon = step.icon;
          const cardClasses = cn(
            "rounded border px-md py-sm flex items-start gap-sm transition-colors duration-state-change min-w-0",
            step.completed
              ? "bg-success-container/40 border-emerald-success/40 text-light-on-surface"
              : step.current
                ? "bg-light-primary-container/60 border-light-primary text-light-on-surface"
                : "bg-light-background border-light-outline text-light-on-surface hover:border-light-outline-strong"
          );

          const innerContent = (
            <>
              <span
                className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 font-code text-code-sm",
                  step.completed
                    ? "bg-emerald-success text-light-on-primary"
                    : step.current
                      ? "bg-light-primary text-light-on-primary"
                      : "bg-light-surface border border-light-outline text-light-on-surface-muted"
                )}
              >
                {step.completed ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <span>{step.number}</span>
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-xs">
                  <Icon
                    className={cn(
                      "w-3.5 h-3.5 shrink-0",
                      step.completed
                        ? "text-on-success-container"
                        : step.current
                          ? "text-light-primary"
                          : "text-light-on-surface-muted"
                    )}
                    aria-hidden="true"
                  />
                  <span className="font-label text-label-lg text-light-on-surface truncate">
                    {step.title}
                  </span>
                </div>
                <p className="font-label text-label-sm text-light-on-surface-muted truncate">
                  {step.description}
                </p>
              </div>
            </>
          );

          return (
            <li key={step.number} aria-current={step.current ? "step" : undefined}>
              {step.href ? (
                <Link href={step.href} className={cardClasses}>
                  {innerContent}
                </Link>
              ) : (
                <div className={cardClasses}>{innerContent}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
