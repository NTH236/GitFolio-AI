import type { PortfolioStatus } from "@prisma/client";
import { z } from "zod";
import {
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
} from "@/components/portfolio/portfolio-view";
import type { CvSkills } from "@/services/portfolio.service";
import {
  MAX_README_MARKDOWN_LENGTH,
  buildShieldsBadgeUrl,
  escapeMarkdownTableCell,
  formatShieldsBadgeMarkdown,
  validateGfmTablesAndFences,
} from "@/services/readme-template";

export { MAX_README_MARKDOWN_LENGTH };

export const PROFILE_README_SECTION_KEYS = [
  "intro",
  "socialLinks",
  "techStack",
  "languageStats",
  "featuredProjects",
] as const;

export type ProfileReadmeSectionKey = (typeof PROFILE_README_SECTION_KEYS)[number];
export type ProfileReadmeHydrationLevel = "starter" | "metadata" | "ai-grounded";

export const profileReadmeUpdateInputSchema = z.union([
  z
    .object({
      markdownContent: z.string().max(MAX_README_MARKDOWN_LENGTH),
    })
    .strict(),
  z
    .object({
      regenerate: z.literal(true),
      selectedProjectIds: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
    })
    .strict(),
]);

export type ProfileReadmeUpdateInput = z.infer<typeof profileReadmeUpdateInputSchema>;

export const MAX_PROFILE_FEATURED_PROJECTS = 6;

export interface ProfileReadmeSelectableProject {
  id: string;
  name: string;
  fullName: string;
  title: string;
  primaryLanguage: string | null;
  stars: number;
  isAnalyzed: boolean;
}

export interface ProfileReadmeCompleteness {
  intro: boolean;
  socialLinks: boolean;
  techStack: boolean;
  languageStats: boolean;
  featuredProjects: boolean;
  completedCount: number;
  totalCount: 5;
  hasBalancedCodeFences: boolean;
  hasValidGfmTables: boolean;
}

export interface ProfileReadmeLanguageStat {
  language: string;
  bytes: number;
  percentage: number;
  bar: string;
}

export interface ProfileReadmeSourceSummary {
  syncedRepoCount: number;
  analyzedRepoCount: number;
  totalStars: number;
  hasCvSkills: boolean;
  portfolioStatus: PortfolioStatus;
  hydrationLevel: ProfileReadmeHydrationLevel;
}

export interface SerializedProfileReadmeDraft {
  markdownContent: string;
  updatedAt: string | null;
  isCustomSaved: boolean;
}

export interface ProfileReadmeProfileInfo {
  username: string;
  displayName: string;
  portfolioSlug: string | null;
  portfolioStatus: PortfolioStatus;
  publicPortfolioUrl: string | null;
}

export interface ProfileReadmeDraftResult {
  draft: SerializedProfileReadmeDraft;
  completeness: ProfileReadmeCompleteness;
  sourceSummary: ProfileReadmeSourceSummary;
  profile: ProfileReadmeProfileInfo;
}

export interface ProfileReadmeProjectInput {
  name: string;
  fullName: string;
  title: string;
  htmlUrl: string;
  summary: string;
  techStack: string[];
  primaryLanguage: string | null;
  stars: number;
}

export interface RenderGitHubProfileReadmeInput {
  profile: {
    username: string;
    displayName: string;
    headline?: string | null;
    bio?: string | null;
    email?: string | null;
    githubUrl?: string | null;
    linkedinUrl?: string | null;
  };
  portfolio?: {
    slug: string;
    status: PortfolioStatus;
    publicUrl?: string | null;
  } | null;
  skills: CvSkills;
  languageStats: readonly ProfileReadmeLanguageStat[];
  projects: readonly ProfileReadmeProjectInput[];
  stats: {
    totalPublicRepos: number;
    totalStars: number;
    analyzedRepoCount: number;
  };
  hydrationLevel: ProfileReadmeHydrationLevel;
}

export interface LanguageSourceRepository {
  isFork?: boolean;
  languagesJson?: unknown;
  primaryLanguage?: string | null;
}

const MAX_TOP_LANGUAGES = 5;
const MAX_FEATURED_PROJECTS = 6;
const BAR_WIDTH = 10;

function sanitizeInlineMarkdownText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeMarkdownLinkLabel(raw: string): string {
  const cleaned = sanitizeInlineMarkdownText(raw)
    .replace(/\\/g, "\\\\")
    .replace(/[[\]]/g, "")
    .replace(/\|/g, "\\|")
    .trim();
  return cleaned || "Project";
}

function dedupeBadges(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = sanitizeInlineMarkdownText(raw);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

export function escapeMarkdownLinkDestination(href: string): string {
  return href.replace(/[()|<>\\"' \t\r\n]/g, (char) => {
    switch (char) {
      case "(":
        return "%28";
      case ")":
        return "%29";
      case "|":
        return "%7C";
      case "<":
        return "%3C";
      case ">":
        return "%3E";
      case "\\":
        return "%5C";
      case '"':
        return "%22";
      case "'":
        return "%27";
      default:
        return "%20";
    }
  });
}

function formatLinkedBadge(label: string, color: string, safeHref: string): string {
  const alt = sanitizeInlineMarkdownText(label).replace(/[[\]\\]/g, " ").trim() || "Link";
  const badgeUrl = escapeMarkdownLinkDestination(buildShieldsBadgeUrl(label, color));
  const escapedHref = escapeMarkdownLinkDestination(safeHref);
  return `[![${alt}](${badgeUrl})](${escapedHref})`;
}

/**
 * Aggregates byte counts across non-fork synced repositories' `languagesJson`,
 * returning top 5 languages sorted descending with 1-decimal percentage and a
 * deterministic 10-block Unicode progress bar (`█` / `░`).
 */
export function aggregateLanguageBreakdown(
  repositories: readonly LanguageSourceRepository[]
): ProfileReadmeLanguageStat[] {
  const totalsByLower = new Map<string, { label: string; bytes: number }>();

  for (const repo of repositories) {
    if (repo.isFork) {
      continue;
    }

    const rawMap = repo.languagesJson;
    if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) {
      continue;
    }

    for (const [rawLang, rawBytes] of Object.entries(rawMap as Record<string, unknown>)) {
      if (typeof rawBytes !== "number" || !Number.isFinite(rawBytes) || rawBytes <= 0) {
        continue;
      }
      const label = sanitizeInlineMarkdownText(rawLang);
      if (!label) {
        continue;
      }
      const key = label.toLowerCase();
      const existing = totalsByLower.get(key);
      if (existing) {
        existing.bytes += rawBytes;
      } else {
        totalsByLower.set(key, { label, bytes: rawBytes });
      }
    }
  }

  let grandTotalBytes = 0;
  for (const entry of totalsByLower.values()) {
    grandTotalBytes += entry.bytes;
  }

  if (grandTotalBytes <= 0) {
    return [];
  }

  const sorted = [...totalsByLower.values()]
    .sort((a, b) => {
      if (b.bytes !== a.bytes) {
        return b.bytes - a.bytes;
      }
      return a.label.localeCompare(b.label);
    })
    .slice(0, MAX_TOP_LANGUAGES);

  return sorted.map((entry) => {
    const percentage = Math.round((entry.bytes / grandTotalBytes) * 1000) / 10;
    const filled = Math.max(0, Math.min(BAR_WIDTH, Math.round(percentage / 10)));
    const bar = `${"█".repeat(filled)}${"░".repeat(BAR_WIDTH - filled)}`;
    return {
      language: entry.label,
      bytes: entry.bytes,
      percentage,
      bar,
    };
  });
}

function resolveSafePublicPortfolioHref(
  portfolio: RenderGitHubProfileReadmeInput["portfolio"]
): string | null {
  if (!portfolio || portfolio.status !== "PUBLISHED") {
    return null;
  }
  const safeAbsolute = sanitizePublicHttpUrl(portfolio.publicUrl);
  if (safeAbsolute) {
    return safeAbsolute;
  }
  const slug = sanitizeInlineMarkdownText(portfolio.slug);
  if (!slug) {
    return null;
  }
  return `/u/${encodeURIComponent(slug)}`;
}

/**
 * Pure 3-level graceful GitHub Profile README.md (`username/username`) renderer.
 * Never embeds unreliable third-party image widgets, never leaks DRAFT portfolio URLs,
 * and sanitizes all URLs and GFM table cells.
 */
export function renderGitHubProfileReadme(input: RenderGitHubProfileReadmeInput): string {
  const safeUsername = sanitizeInlineMarkdownText(input.profile.username) || "developer";
  const safeDisplayName = sanitizeInlineMarkdownText(input.profile.displayName) || safeUsername;
  const safeHeadline = sanitizeInlineMarkdownText(input.profile.headline ?? "");
  const safeBio = sanitizeInlineMarkdownText(input.profile.bio ?? "");

  const safeGithubUrl =
    sanitizePublicHttpUrl(input.profile.githubUrl) ??
    `https://github.com/${encodeURIComponent(safeUsername)}`;
  const safeLinkedinUrl = sanitizePublicHttpUrl(input.profile.linkedinUrl);
  const safeEmail = sanitizePublicEmail(input.profile.email);
  const safePortfolioHref = resolveSafePublicPortfolioHref(input.portfolio);

  const lines: string[] = [`# Hi, I'm ${safeDisplayName}`, ""];

  if (safeHeadline) {
    lines.push(`**${safeHeadline}**`, "");
  }

  if (safeBio) {
    lines.push(safeBio, "");
  } else if (input.hydrationLevel === "starter") {
    lines.push(
      `Welcome to my GitHub profile (\`@${safeUsername}\`). I build software projects and share my engineering work in public.`,
      ""
    );
  }

  // 2. Connect & Portfolio Badges
  const socialBadges: string[] = [
    formatLinkedBadge("GitHub", "181717", safeGithubUrl),
  ];
  if (safeLinkedinUrl) {
    socialBadges.push(formatLinkedBadge("LinkedIn", "0A66C2", safeLinkedinUrl));
  }
  if (safeEmail) {
    socialBadges.push(formatLinkedBadge("Email", "EA4335", `mailto:${safeEmail}`));
  }
  if (safePortfolioHref) {
    socialBadges.push(formatLinkedBadge("Live Portfolio", "4F46E5", safePortfolioHref));
  }

  lines.push("## Connect", "", socialBadges.join(" "), "");

  // 3. Verified Tech Stack (consistent with EXT-UX bucket labels)
  const languages = dedupeBadges(input.skills.languages);
  const frameworks = dedupeBadges(input.skills.frameworks);
  const devopsAndDb = dedupeBadges(input.skills.devopsAndDb);
  const hasAnySkills =
    languages.length > 0 || frameworks.length > 0 || devopsAndDb.length > 0;

  lines.push("## Tech Stack", "");
  if (hasAnySkills) {
    const skillBuckets: ReadonlyArray<{ heading: string; items: readonly string[] }> = [
      { heading: "Programming Languages", items: languages },
      { heading: "Frameworks & Libraries", items: frameworks },
      { heading: "Databases, Infrastructure & Tools", items: devopsAndDb },
    ];

    for (const bucket of skillBuckets) {
      if (bucket.items.length === 0) continue;
      lines.push(`### ${bucket.heading}`, "");
      lines.push(bucket.items.map((tech) => formatShieldsBadgeMarkdown(tech)).join(" "), "");
    }
  } else {
    lines.push(
      "<!-- Sync & analyze repositories on GitFolio AI or add skills in CV Builder, then click Regenerate -->",
      "- **Programming Languages:** TypeScript, Python, Java *(edit to match your stack)*",
      "- **Frameworks & Libraries:** Next.js, React, Spring Boot",
      "- **Databases, Infrastructure & Tools:** PostgreSQL, Docker, Git",
      ""
    );
  }

  // 4. Language Distribution & GitHub Snapshot
  lines.push("## Language Stats", "");
  const totalPublicRepos = Math.max(0, Math.floor(input.stats.totalPublicRepos));
  const totalStars = Math.max(0, Math.floor(input.stats.totalStars));
  const analyzedRepoCount = Math.max(0, Math.floor(input.stats.analyzedRepoCount));

  if (input.languageStats.length > 0 || totalPublicRepos > 0) {
    lines.push(
      `**Public Repositories:** ${totalPublicRepos} · **Total Stars:** ${totalStars} · **AI-Analyzed Projects:** ${analyzedRepoCount}`,
      ""
    );

    if (input.languageStats.length > 0) {
      lines.push(
        "| Language | Distribution | Share |",
        "| :--- | :--- | :---: |"
      );
      for (const stat of input.languageStats) {
        const safeLang = escapeMarkdownTableCell(stat.language);
        lines.push(`| ${safeLang} | \`${stat.bar}\` | ${stat.percentage.toFixed(1)}% |`);
      }
      lines.push("");
    }
  } else {
    lines.push(
      "<!-- Sync your public GitHub repositories in GitFolio AI and click Regenerate to populate grounded language stats -->",
      "_Sync your GitHub repositories in GitFolio AI to automatically compute your verified language breakdown._",
      ""
    );
  }

  // 5. Featured Projects
  lines.push("## Featured Projects", "");
  const featured = input.projects.slice(0, MAX_FEATURED_PROJECTS);
  if (featured.length > 0) {
    lines.push(
      "| Project | Summary | Tech Stack | Stars |",
      "| :--- | :--- | :--- | :---: |"
    );
    for (const project of featured) {
      const displayLabel = sanitizeMarkdownLinkLabel(project.title || project.name);
      const safeUrl = sanitizePublicHttpUrl(project.htmlUrl);
      const projectCell = safeUrl
        ? `[${displayLabel}](${escapeMarkdownLinkDestination(safeUrl)})`
        : displayLabel;

      const summaryCell = escapeMarkdownTableCell(
        project.summary ||
          (project.primaryLanguage
            ? `${project.primaryLanguage} repository on GitHub`
            : "Open-source repository on GitHub")
      );

      const stackList = dedupeBadges(
        project.techStack.length > 0
          ? project.techStack.slice(0, 4)
          : project.primaryLanguage
            ? [project.primaryLanguage]
            : []
      );
      const stackCell = escapeMarkdownTableCell(stackList.join(", "));
      const safeStars = Number.isFinite(project.stars) && project.stars >= 0 ? Math.floor(project.stars) : 0;

      lines.push(`| ${projectCell} | ${summaryCell} | ${stackCell} | ★ ${safeStars} |`);
    }
    lines.push("");
  } else {
    lines.push(
      "<!-- Analyze repositories on GitFolio AI and click Regenerate to showcase your top verified projects -->",
      "- **[Your Featured Project](" +
        escapeMarkdownLinkDestination(`https://github.com/${encodeURIComponent(safeUsername)}`) +
        ")** — Sync and analyze your repositories in GitFolio AI to auto-fill grounded project highlights.",
      ""
    );
  }

  lines.push("---", "", "*Generated & verified via GitFolio AI*", "");

  return lines.join("\n");
}

/**
 * Pure Markdown completeness & GFM syntax evaluator for GitHub Profile README.md.
 * Checks 5 profile sections outside code fences and validates balanced fences + GFM tables.
 */
export function evaluateProfileReadmeCompleteness(markdown: string): ProfileReadmeCompleteness {
  const { nonFenceLines, hasBalancedCodeFences, hasValidGfmTables } =
    validateGfmTablesAndFences(markdown);

  let intro = false;
  let socialLinks = false;
  let techStack = false;
  let languageStats = false;
  let featuredProjects = false;

  for (const line of nonFenceLines) {
    if (!intro && /^#\s+\S+/.test(line)) {
      intro = true;
    }
    if (
      !socialLinks &&
      (/^#{2,3}\s+(connect|contact|links|social|find\s+me)\b/i.test(line) ||
        /\[!\[[^\]]*\]\(https?:\/\/[^)\s]+\)\]\((?:https?:\/\/|mailto:|\/u\/)[^)\s]+\)/i.test(line))
    ) {
      socialLinks = true;
    }
    if (
      !techStack &&
      /^#{2,3}\s+(tech\s*stack|skills|technical\s+skills|technologies|stack)\b/i.test(line)
    ) {
      techStack = true;
    }
    if (
      !languageStats &&
      /^#{2,3}\s+(language\s+stats|language\s+distribution|languages|github\s+stats|github\s+snapshot)\b/i.test(
        line
      )
    ) {
      languageStats = true;
    }
    if (
      !featuredProjects &&
      /^#{2,3}\s+(featured\s+projects|projects|highlighted\s+projects|selected\s+projects)\b/i.test(
        line
      )
    ) {
      featuredProjects = true;
    }
  }

  const completedCount =
    Number(intro) +
    Number(socialLinks) +
    Number(techStack) +
    Number(languageStats) +
    Number(featuredProjects);

  return {
    intro,
    socialLinks,
    techStack,
    languageStats,
    featuredProjects,
    completedCount,
    totalCount: 5,
    hasBalancedCodeFences,
    hasValidGfmTables,
  };
}

