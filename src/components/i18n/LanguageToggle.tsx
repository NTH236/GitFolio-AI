"use client";

import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { cn } from "@/lib/utils";

export interface LanguageToggleProps {
  className?: string;
  compact?: boolean;
}

const LOCALE_LABELS: Record<Locale, string> = {
  en: "EN",
  vi: "VI",
};

export function LanguageToggle({ className, compact = false }: LanguageToggleProps) {
  const { locale, setLocale, t } = useLocale();

  return (
    <div
      role="group"
      aria-label={t("common.languageSwitcher")}
      data-testid="language-toggle"
      className={cn(
        "inline-flex items-center rounded-sm border border-light-outline bg-light-background p-0.5 shrink-0",
        className
      )}
    >
      {SUPPORTED_LOCALES.map((code) => {
        const isActive = locale === code;
        const ariaLabel =
          code === "en" ? t("common.switchToEnglish") : t("common.switchToVietnamese");

        return (
          <button
            key={code}
            type="button"
            aria-pressed={isActive}
            aria-label={ariaLabel}
            data-locale-option={code}
            onClick={() => setLocale(code)}
            className={cn(
              "rounded-xs font-label text-label-sm transition-colors duration-state-change focus:outline-none focus:ring-2 focus:ring-light-primary",
              compact ? "px-sm py-0.5" : "px-sm py-xs",
              isActive
                ? "bg-light-primary text-light-on-primary shadow-sm"
                : "text-light-on-surface-muted hover:text-light-on-surface"
            )}
          >
            {LOCALE_LABELS[code]}
          </button>
        );
      })}
    </div>
  );
}

