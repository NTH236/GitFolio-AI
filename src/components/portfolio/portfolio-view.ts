import type { PortfolioTheme } from "@prisma/client";
import type { CvData, CvSkills } from "@/services/portfolio.service";

export interface PortfolioProfileMeta {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  showCvDownload: boolean;
}

export interface ProjectRepoMeta {
  stars: number;
  primaryLanguage: string | null;
  description: string;
  oneLineSummary: string;
}

export interface PublicPortfolioProject {
  repositoryId: string;
  fullName: string;
  title: string;
  repoUrl: string | null;
  summary: string;
  primaryLanguage: string | null;
  stars: number;
  techStack: string[];
  highlights: string[];
}

export interface PublicPortfolioViewModel {
  slug: string;
  username: string;
  displayName: string;
  headline: string;
  bio: string;
  avatarUrl: string | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  email: string | null;
  theme: PortfolioTheme;
  showCvDownload: boolean;
  cvPdfUrl: string;
  skills: CvSkills;
  projects: PublicPortfolioProject[];
}

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const BARE_DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i;
const SIMPLE_EMAIL_RE = /^[^\s@<>?&#/]+@[^\s@<>?&#/]+\.[^\s@<>?&#/]{2,}$/;

/**
 * Strictly sanitizes external HTTP(S) profile and project links for public SSR rendering.
 * Blocks javascript:, data:, vbscript:, file:, ftp:, protocol-relative //, and control characters.
 */
export function sanitizePublicHttpUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }

  let candidate: string | null = null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    if (!/^https?:\/\//i.test(trimmed)) {
      return null;
    }
    candidate = trimmed;
  } else if (BARE_DOMAIN_RE.test(trimmed)) {
    candidate = `https://${trimmed}`;
  }

  if (!candidate) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.includes(".")
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strictly sanitizes public avatar URLs to HTTPS only (prevents javascript:, data:, or mixed content).
 */
export function sanitizePublicAvatarUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }
  if (!/^https:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" && parsed.hostname.includes(".")) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strictly sanitizes a public contact email address before constructing a mailto: link.
 */
export function sanitizePublicEmail(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.length > 180) {
    return null;
  }
  if (!SIMPLE_EMAIL_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function getDisplayInitials(displayName: string, username: string): string {
  const source = displayName.trim() || username.trim() || "GF";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function getFlatVerifiedSkills(skills: CvSkills): string[] {
  const seen = new Set<string>();
  const flat: string[] = [];
  for (const item of [...skills.languages, ...skills.frameworks, ...skills.devopsAndDb]) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    flat.push(trimmed);
  }
  return flat;
}

export interface BuildPublicPortfolioViewModelInput {
  slug: string;
  theme: PortfolioTheme;
  profile: PortfolioProfileMeta;
  cvData: CvData;
  projectRepoMeta?: Record<string, ProjectRepoMeta>;
}

/**
 * Pure, client-safe projection from CvData + PortfolioProfileMeta + Repo metadata
 * into a 100% XSS-safe, privacy-stripped PublicPortfolioViewModel.
 * Shared 1:1 between SSR (/u/[username]) and Editor Live Preview (/dashboard/portfolio).
 */
export function buildPublicPortfolioViewModel(
  input: BuildPublicPortfolioViewModelInput
): PublicPortfolioViewModel {
  const { slug, theme, profile, cvData, projectRepoMeta = {} } = input;
  const safeSlug = slug.trim() || profile.username.trim();
  const displayName =
    cvData.header.fullName.trim() || profile.displayName.trim() || profile.username.trim();

  const visibleProjects: PublicPortfolioProject[] = [...cvData.projects]
    .filter((project) => project.visible)
    .sort((a, b) => a.order - b.order)
    .map((project) => {
      const meta = projectRepoMeta[project.repositoryId];
      const summary = (meta?.oneLineSummary || meta?.description || "").trim();
      const stars =
        typeof meta?.stars === "number" && Number.isFinite(meta.stars) && meta.stars >= 0
          ? Math.floor(meta.stars)
          : 0;
      const primaryLanguage =
        meta?.primaryLanguage && meta.primaryLanguage.trim().length > 0
          ? meta.primaryLanguage.trim()
          : null;

      return {
        repositoryId: project.repositoryId,
        fullName: project.fullName.trim(),
        title: project.title.trim(),
        repoUrl: sanitizePublicHttpUrl(project.repoUrl),
        summary,
        primaryLanguage,
        stars,
        techStack: project.techStack.map((s) => s.trim()).filter(Boolean),
        highlights: project.highlights.map((h) => h.trim()).filter(Boolean),
      };
    });

  return {
    slug: safeSlug,
    username: profile.username.trim(),
    displayName,
    headline: cvData.header.headline.trim(),
    bio: profile.bio.trim(),
    avatarUrl: sanitizePublicAvatarUrl(profile.avatarUrl),
    githubUrl: sanitizePublicHttpUrl(cvData.header.githubUrl),
    linkedinUrl: sanitizePublicHttpUrl(cvData.header.linkedinUrl),
    email: sanitizePublicEmail(cvData.header.email),
    theme,
    showCvDownload: profile.showCvDownload,
    cvPdfUrl: `/u/${encodeURIComponent(safeSlug)}/cv.pdf`,
    skills: {
      languages: [...cvData.skills.languages],
      frameworks: [...cvData.skills.frameworks],
      devopsAndDb: [...cvData.skills.devopsAndDb],
    },
    projects: visibleProjects,
  };
}

