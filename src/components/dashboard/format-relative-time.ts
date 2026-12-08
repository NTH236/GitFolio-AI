export function formatRelativeTime(isoDate: string | null, now: Date = new Date()): string {
  if (!isoDate) {
    return "Never";
  }

  const parsedMs = Date.parse(isoDate);
  if (Number.isNaN(parsedMs)) {
    return "Unknown";
  }

  const diffSeconds = Math.max(0, Math.floor((now.getTime() - parsedMs) / 1000));

  if (diffSeconds < 60) {
    return "just now";
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return diffMinutes === 1 ? "1 min ago" : `${diffMinutes} mins ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }

  const diffWeeks = Math.floor(diffDays / 7);
  if (diffDays < 30) {
    return `${diffWeeks}w ago`;
  }

  const diffMonths = Math.floor(diffDays / 30);
  if (diffDays < 365) {
    return `${diffMonths}mo ago`;
  }

  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y ago`;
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

