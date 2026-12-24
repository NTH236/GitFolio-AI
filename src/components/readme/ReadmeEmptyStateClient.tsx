"use client";

import Link from "next/link";
import { FolderOpen, Terminal, UserRound } from "lucide-react";
import { useLocale } from "@/components/i18n/LocaleProvider";

export function ReadmeEmptyStateClient() {
  const { t } = useLocale();

  return (
    <div className="p-lg sm:p-2xl max-w-2xl mx-auto">
      <div className="bg-light-surface border border-light-outline rounded-lg p-2xl flex flex-col items-center text-center gap-lg">
        <span className="w-12 h-12 rounded-lg bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
          <Terminal className="w-6 h-6" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            {t("nav.readmeStudio")}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-muted">
            {t("readme.empty.desc")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-sm">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-sm px-lg py-sm rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-lg transition-colors duration-state-change"
          >
            <FolderOpen className="w-4 h-4" aria-hidden="true" />
            <span>{t("readme.empty.syncCta")}</span>
          </Link>
          <Link
            href="/dashboard/readme/profile"
            className="inline-flex items-center gap-sm px-lg py-sm rounded bg-light-background text-light-on-surface border border-light-outline hover:border-light-primary font-label text-label-lg transition-colors duration-state-change"
          >
            <UserRound className="w-4 h-4" aria-hidden="true" />
            <span>{t("readme.empty.profileCta")}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

