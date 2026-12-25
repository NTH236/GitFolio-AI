import type { PortfolioStatus, Prisma } from "@prisma/client";
import { analysisResultSchema, type AnalysisResult } from "@/agent/schemas";
import { sanitizePublicHttpUrl } from "@/components/portfolio/portfolio-view";
import { prisma } from "@/lib/prisma";
import {
  cvDataSchema,
  deduplicateAndCategorizeSkills,
  type CvData,
  type CvSkills,
} from "@/services/portfolio.service";
import {
  MAX_PROFILE_FEATURED_PROJECTS,
  aggregateLanguageBreakdown,
  evaluateProfileReadmeCompleteness,
  profileReadmeUpdateInputSchema,
  renderGitHubProfileReadme,
  type ProfileReadmeDraftResult,
  type ProfileReadmeHydrationLevel,
  type ProfileReadmeProfileInfo,
  type ProfileReadmeProjectInput,
  type ProfileReadmeSelectableProject,
  type ProfileReadmeSourceSummary,
} from "@/services/profile-readme-template";

export * from "@/services/profile-readme-template";

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ProfileReadmeValidationError extends Error {
  readonly statusCode = 400;
  readonly issues: ValidationIssue[];

  constructor(message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.name = "ProfileReadmeValidationError";
    this.issues = issues;
  }
}

export class ProfileReadmeUserNotFoundError extends Error {
  readonly statusCode = 404;

  constructor(userId: string) {
    super(`User not found (${userId}).`);
    this.name = "ProfileReadmeUserNotFoundError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function extractSavedProfileReadme(socialLinksJson: unknown): {
  markdownContent: string | null;
  updatedAt: string | null;
} {
  if (!isPlainObject(socialLinksJson)) {
    return { markdownContent: null, updatedAt: null };
  }

  const rawMarkdown = socialLinksJson.profileReadmeMarkdown;
  const rawUpdatedAt = socialLinksJson.profileReadmeUpdatedAt;

  return {
    markdownContent: typeof rawMarkdown === "string" ? rawMarkdown : null,
    updatedAt:
      typeof rawUpdatedAt === "string" && rawUpdatedAt.trim().length > 0
        ? rawUpdatedAt.trim()
        : null,
  };
}

function extractSocialLinkedin(socialLinksJson: unknown): string {
  if (!isPlainObject(socialLinksJson)) {
    return "";
  }
  const candidate = socialLinksJson.linkedinUrl ?? socialLinksJson.linkedin;
  if (typeof candidate !== "string") {
    return "";
  }
  return sanitizePublicHttpUrl(candidate) ?? "";
}

function extractSavedProjectIds(socialLinksJson: unknown): string[] | null {
  if (!isPlainObject(socialLinksJson)) {
    return null;
  }
  const raw = socialLinksJson.profileReadmeProjectIds;
  if (!Array.isArray(raw)) {
    return null;
  }
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function mergeProfileReadmeIntoSocialLinks(
  existing: unknown,
  patch: {
    profileReadmeMarkdown: string;
    profileReadmeUpdatedAt: string;
    profileReadmeProjectIds?: string[];
  }
): Prisma.InputJsonValue {
  const base: Record<string, unknown> = isPlainObject(existing) ? { ...existing } : {};
  base.profileReadmeMarkdown = patch.profileReadmeMarkdown;
  base.profileReadmeUpdatedAt = patch.profileReadmeUpdatedAt;
  if (patch.profileReadmeProjectIds !== undefined) {
    base.profileReadmeProjectIds = patch.profileReadmeProjectIds;
  }
  return base as Prisma.InputJsonValue;
}

function resolvePublicPortfolioUrl(
  slug: string | null,
  status: PortfolioStatus
): string | null {
  if (status !== "PUBLISHED" || !slug || !slug.trim()) {
    return null;
  }
  const encodedPath = `/u/${encodeURIComponent(slug.trim())}`;
  const rawBase = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";
  const safeBase = rawBase ? sanitizePublicHttpUrl(rawBase) : null;
  if (safeBase) {
    return `${safeBase.replace(/\/+$/, "")}${encodedPath}`;
  }
  return encodedPath;
}

function hasAnySkills(skills: CvSkills): boolean {
  return (
    skills.languages.length > 0 ||
    skills.frameworks.length > 0 ||
    skills.devopsAndDb.length > 0
  );
}

const MAX_SELECTABLE_PROJECTS = 20;

async function loadUserProfileReadmeContext(
  userId: string,
  overrideSelectedProjectIds?: string[]
) {
  const trimmedUserId = typeof userId === "string" ? userId.trim() : "";
  if (!trimmedUserId) {
    throw new ProfileReadmeValidationError("Invalid user ID.");
  }

  const user = await prisma.user.findUnique({
    where: { id: trimmedUserId },
    include: {
      portfolio: true,
      repositories: {
        orderBy: [{ relevanceScore: "desc" }, { pushedAt: "desc" }],
        include: {
          analyses: {
            where: { status: "COMPLETED" },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              providerUsed: true,
              resultJson: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (!user) {
    throw new ProfileReadmeUserNotFoundError(trimmedUserId);
  }

  const parsedCvResult = user.portfolio
    ? cvDataSchema.safeParse(user.portfolio.cvDataJson)
    : null;
  const savedCv: CvData | null = parsedCvResult?.success ? parsedCvResult.data : null;

  const nonForkRepos = user.repositories.filter((repo) => !repo.isFork);
  const analysisByRepoId = new Map<string, AnalysisResult>();

  for (const repo of user.repositories) {
    const latest = repo.analyses[0];
    if (!latest) continue;
    const parsed = analysisResultSchema.safeParse(latest.resultJson);
    if (parsed.success) {
      analysisByRepoId.set(repo.id, parsed.data);
    }
  }

  const analyzedRepoCount = nonForkRepos.filter((repo) => analysisByRepoId.has(repo.id)).length;
  const totalStars = nonForkRepos.reduce(
    (sum, repo) => sum + (Number.isFinite(repo.stars) && repo.stars > 0 ? repo.stars : 0),
    0
  );
  const languageStats = aggregateLanguageBreakdown(nonForkRepos);

  // Derive skills: prefer curated CV skills; otherwise derive from AI analyses or repo languages
  const hasCvSkills = savedCv !== null && hasAnySkills(savedCv.skills);
  let skills: CvSkills;
  if (hasCvSkills && savedCv) {
    skills = savedCv.skills;
  } else {
    const techLists: string[][] = [];
    for (const repo of nonForkRepos) {
      const analysis = analysisByRepoId.get(repo.id);
      if (analysis && analysis.techStack.length > 0) {
        techLists.push(analysis.techStack);
      } else if (repo.primaryLanguage && repo.primaryLanguage.trim()) {
        techLists.push([repo.primaryLanguage.trim()]);
      }
    }
    skills =
      techLists.length > 0
        ? deduplicateAndCategorizeSkills(techLists)
        : { languages: [], frameworks: [], devopsAndDb: [] };
  }

  // Build ordered candidate list of selectable projects (CV projects first, then non-fork repos)
  const repoById = new Map(user.repositories.map((repo) => [repo.id, repo]));
  const hiddenRepoIds = new Set(
    savedCv ? savedCv.projects.filter((p) => !p.visible).map((p) => p.repositoryId) : []
  );

  interface ProjectCandidate {
    selectable: ProfileReadmeSelectableProject;
    projectInput: ProfileReadmeProjectInput;
  }

  const candidateById = new Map<string, ProjectCandidate>();
  const orderedCandidateIds: string[] = [];

  if (savedCv && savedCv.projects.length > 0) {
    const sortedCvProjects = [...savedCv.projects].sort((a, b) => a.order - b.order);
    for (const project of sortedCvProjects) {
      if (candidateById.has(project.repositoryId)) continue;
      if (orderedCandidateIds.length >= MAX_SELECTABLE_PROJECTS) break;
      const repo = repoById.get(project.repositoryId);
      const analysis = analysisByRepoId.get(project.repositoryId);
      const isAnalyzed = analysisByRepoId.has(project.repositoryId);
      const selectable: ProfileReadmeSelectableProject = {
        id: project.repositoryId,
        name: repo?.name ?? project.title,
        fullName: repo?.fullName ?? project.fullName,
        title: project.title,
        primaryLanguage: repo?.primaryLanguage ?? null,
        stars: repo?.stars ?? 0,
        isAnalyzed,
      };
      const projectInput: ProfileReadmeProjectInput = {
        name: selectable.name,
        fullName: selectable.fullName,
        title: project.title,
        htmlUrl: repo?.htmlUrl ?? project.repoUrl,
        summary:
          analysis?.oneLineSummary ??
          project.highlights[0] ??
          repo?.description ??
          "",
        techStack:
          project.techStack.length > 0
            ? project.techStack
            : analysis?.techStack ?? [],
        primaryLanguage: repo?.primaryLanguage ?? null,
        stars: repo?.stars ?? 0,
      };
      candidateById.set(selectable.id, { selectable, projectInput });
      orderedCandidateIds.push(selectable.id);
    }
  }

  const sortedNonForkRepos = [...nonForkRepos].sort((a, b) => {
    const aAnalyzed = analysisByRepoId.has(a.id) ? 1 : 0;
    const bAnalyzed = analysisByRepoId.has(b.id) ? 1 : 0;
    if (bAnalyzed !== aAnalyzed) return bAnalyzed - aAnalyzed;
    if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
    return b.pushedAt.getTime() - a.pushedAt.getTime();
  });

  for (const repo of sortedNonForkRepos) {
    if (candidateById.has(repo.id)) continue;
    if (orderedCandidateIds.length >= MAX_SELECTABLE_PROJECTS) break;
    const analysis = analysisByRepoId.get(repo.id);
    const selectable: ProfileReadmeSelectableProject = {
      id: repo.id,
      name: repo.name,
      fullName: repo.fullName,
      title: analysis?.projectTitle ?? repo.name,
      primaryLanguage: repo.primaryLanguage,
      stars: repo.stars,
      isAnalyzed: analysisByRepoId.has(repo.id),
    };
    const projectInput: ProfileReadmeProjectInput = {
      name: repo.name,
      fullName: repo.fullName,
      title: selectable.title,
      htmlUrl: repo.htmlUrl,
      summary: analysis?.oneLineSummary ?? repo.description ?? "",
      techStack: analysis?.techStack ?? (repo.primaryLanguage ? [repo.primaryLanguage] : []),
      primaryLanguage: repo.primaryLanguage,
      stars: repo.stars,
    };
    candidateById.set(selectable.id, { selectable, projectInput });
    orderedCandidateIds.push(selectable.id);
  }

  const availableProjects: ProfileReadmeSelectableProject[] = orderedCandidateIds.map(
    (id) => candidateById.get(id)!.selectable
  );

  const savedProjectIds = extractSavedProjectIds(user.socialLinksJson);
  const explicitSelection =
    overrideSelectedProjectIds !== undefined ? overrideSelectedProjectIds : savedProjectIds;

  let selectedProjectIds: string[];
  if (explicitSelection !== null) {
    const seen = new Set<string>();
    selectedProjectIds = [];
    for (const rawId of explicitSelection) {
      const id = rawId.trim();
      if (!candidateById.has(id) || seen.has(id)) continue;
      seen.add(id);
      selectedProjectIds.push(id);
      if (selectedProjectIds.length >= MAX_PROFILE_FEATURED_PROJECTS) break;
    }
  } else if (savedCv && savedCv.projects.length > 0) {
    const seen = new Set<string>();
    selectedProjectIds = [];
    for (const project of [...savedCv.projects]
      .filter((p) => p.visible)
      .sort((a, b) => a.order - b.order)) {
      if (!candidateById.has(project.repositoryId) || seen.has(project.repositoryId)) continue;
      seen.add(project.repositoryId);
      selectedProjectIds.push(project.repositoryId);
      if (selectedProjectIds.length >= MAX_PROFILE_FEATURED_PROJECTS) break;
    }
  } else {
    selectedProjectIds = sortedNonForkRepos
      .filter((repo) => !hiddenRepoIds.has(repo.id) && candidateById.has(repo.id))
      .slice(0, MAX_PROFILE_FEATURED_PROJECTS)
      .map((repo) => repo.id);
  }

  const projects: ProfileReadmeProjectInput[] = selectedProjectIds.map(
    (id) => candidateById.get(id)!.projectInput
  );

  const portfolioStatus: PortfolioStatus = user.portfolio?.status ?? "DRAFT";
  const portfolioSlug = user.portfolio?.slug ?? null;
  const publicPortfolioUrl = resolvePublicPortfolioUrl(portfolioSlug, portfolioStatus);

  const hydrationLevel: ProfileReadmeHydrationLevel =
    analyzedRepoCount > 0
      ? "ai-grounded"
      : nonForkRepos.length > 0 || hasCvSkills
        ? "metadata"
        : "starter";

  const sourceSummary: ProfileReadmeSourceSummary = {
    syncedRepoCount: nonForkRepos.length,
    analyzedRepoCount,
    totalStars,
    hasCvSkills,
    portfolioStatus,
    hydrationLevel,
  };

  const displayName =
    savedCv?.header.fullName.trim() || user.displayName.trim() || user.username;
  const headline = savedCv?.header.headline.trim() || user.headline?.trim() || "";
  const email = savedCv?.header.email.trim() || user.email?.trim() || "";
  const linkedinUrl =
    savedCv?.header.linkedinUrl.trim() || extractSocialLinkedin(user.socialLinksJson);
  const githubUrl =
    savedCv?.header.githubUrl.trim() || `https://github.com/${encodeURIComponent(user.username)}`;

  const profileInfo: ProfileReadmeProfileInfo = {
    username: user.username,
    displayName,
    portfolioSlug,
    portfolioStatus,
    publicPortfolioUrl,
  };

  const generatedMarkdown = renderGitHubProfileReadme({
    profile: {
      username: user.username,
      displayName,
      headline,
      bio: user.bio ?? "",
      email,
      githubUrl,
      linkedinUrl,
    },
    portfolio: portfolioSlug
      ? {
          slug: portfolioSlug,
          status: portfolioStatus,
          publicUrl: publicPortfolioUrl,
        }
      : null,
    skills,
    languageStats,
    projects,
    stats: {
      totalPublicRepos: nonForkRepos.length,
      totalStars,
      analyzedRepoCount,
    },
    hydrationLevel,
  });

  return {
    user,
    generatedMarkdown,
    sourceSummary,
    profileInfo,
    availableProjects,
    selectedProjectIds,
  };
}

export interface ProfileReadmeStudioData extends ProfileReadmeDraftResult {
  availableProjects: ProfileReadmeSelectableProject[];
  selectedProjectIds: string[];
}

export async function getProfileReadmeStudioData(
  userId: string
): Promise<ProfileReadmeStudioData> {
  const {
    user,
    generatedMarkdown,
    sourceSummary,
    profileInfo,
    availableProjects,
    selectedProjectIds,
  } = await loadUserProfileReadmeContext(userId);

  const saved = extractSavedProfileReadme(user.socialLinksJson);
  if (saved.markdownContent !== null) {
    return {
      draft: {
        markdownContent: saved.markdownContent,
        updatedAt: saved.updatedAt,
        isCustomSaved: true,
      },
      completeness: evaluateProfileReadmeCompleteness(saved.markdownContent),
      sourceSummary,
      profile: profileInfo,
      availableProjects,
      selectedProjectIds,
    };
  }

  return {
    draft: {
      markdownContent: generatedMarkdown,
      updatedAt: null,
      isCustomSaved: false,
    },
    completeness: evaluateProfileReadmeCompleteness(generatedMarkdown),
    sourceSummary,
    profile: profileInfo,
    availableProjects,
    selectedProjectIds,
  };
}

export async function getOrCreateProfileReadmeDraft(
  userId: string
): Promise<ProfileReadmeDraftResult> {
  const { draft, completeness, sourceSummary, profile } =
    await getProfileReadmeStudioData(userId);
  return {
    draft,
    completeness,
    sourceSummary,
    profile,
  };
}

export async function updateProfileReadmeDraft(
  userId: string,
  input: unknown
): Promise<ProfileReadmeDraftResult> {
  // Defense-in-depth (BUG-06-02 standard): validate inputs before any DB call
  const trimmedUserId = typeof userId === "string" ? userId.trim() : "";
  if (!trimmedUserId) {
    throw new ProfileReadmeValidationError("Invalid user ID.");
  }

  const parsed = profileReadmeUpdateInputSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    const detail = issues
      .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
      .join("; ");
    throw new ProfileReadmeValidationError(
      detail ? `Invalid profile README payload (${detail}).` : "Invalid profile README payload.",
      issues
    );
  }

  const overrideSelectedProjectIds =
    "selectedProjectIds" in parsed.data ? parsed.data.selectedProjectIds : undefined;

  const { user, generatedMarkdown, sourceSummary, profileInfo, selectedProjectIds } =
    await loadUserProfileReadmeContext(trimmedUserId, overrideSelectedProjectIds);

  const nextMarkdown =
    "regenerate" in parsed.data && parsed.data.regenerate === true
      ? generatedMarkdown
      : "markdownContent" in parsed.data
        ? parsed.data.markdownContent
        : generatedMarkdown;

  const updatedAtIso = new Date().toISOString();
  const mergedSocialLinks = mergeProfileReadmeIntoSocialLinks(user.socialLinksJson, {
    profileReadmeMarkdown: nextMarkdown,
    profileReadmeUpdatedAt: updatedAtIso,
    ...(overrideSelectedProjectIds !== undefined
      ? { profileReadmeProjectIds: selectedProjectIds }
      : {}),
  });

  await prisma.user.update({
    where: { id: user.id },
    data: {
      socialLinksJson: mergedSocialLinks,
    },
  });

  return {
    draft: {
      markdownContent: nextMarkdown,
      updatedAt: updatedAtIso,
      isCustomSaved: true,
    },
    completeness: evaluateProfileReadmeCompleteness(nextMarkdown),
    sourceSummary,
    profile: profileInfo,
  };
}

