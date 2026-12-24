import { DEFAULT_LOCALE, t, type Locale } from "@/lib/i18n";

export function formatRelativeTime(
  isoDate: string | null,
  now: Date = new Date(),
  locale: Locale = DEFAULT_LOCALE
): string {
  if (!isoDate) {
    return t(locale, "time.never");
  }

  const parsedMs = Date.parse(isoDate);
  if (Number.isNaN(parsedMs)) {
    return t(locale, "time.unknown");
  }

  const diffSeconds = Math.max(0, Math.floor((now.getTime() - parsedMs) / 1000));

  if (diffSeconds < 60) {
    return t(locale, "time.justNow");
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return diffMinutes === 1
      ? t(locale, "time.minAgo")
      : t(locale, "time.minsAgo", { count: diffMinutes });
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return t(locale, "time.hoursAgo", { count: diffHours });
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return t(locale, "time.daysAgo", { count: diffDays });
  }

  const diffWeeks = Math.floor(diffDays / 7);
  if (diffDays < 30) {
    return t(locale, "time.weeksAgo", { count: diffWeeks });
  }

  const diffMonths = Math.floor(diffDays / 30);
  if (diffDays < 365) {
    return t(locale, "time.monthsAgo", { count: diffMonths });
  }

  const diffYears = Math.floor(diffDays / 365);
  return t(locale, "time.yearsAgo", { count: diffYears });
}

export function getShortSha(commitSha: string): string {
  const trimmed = commitSha.trim();
  if (!trimmed) {
    return "";
  }
  return `#${trimmed.slice(0, 7)}`;
}

export function getLanguageDotClass(language: string | null): string {
  if (!language) {
    return "bg-light-outline-strong";
  }

  const normalized = language.toLowerCase();
  if (normalized === "typescript" || normalized === "javascript" || normalized === "tsx") {
    return "bg-light-primary";
  }
  if (normalized === "go" || normalized === "shell" || normalized === "vue" || normalized === "dart") {
    return "bg-emerald-success";
  }
  if (normalized === "python" || normalized === "rust" || normalized === "java" || normalized === "kotlin") {
    return "bg-amber-warning";
  }
  if (normalized === "html" || normalized === "css" || normalized === "scss" || normalized === "php") {
    return "bg-cyan-accent";
  }
  return "bg-electric-indigo";
}
