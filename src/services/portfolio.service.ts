import type {
  AnalysisProvider,
  PortfolioStatus,
  PortfolioTheme,
  Prisma,
} from "@prisma/client";
import { z } from "zod";
import { analysisResultSchema, type AnalysisResult } from "@/agent/schemas";
import {
  buildPublicPortfolioViewModel,
  sanitizePublicAvatarUrl,
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
  type PortfolioProfileMeta,
  type ProjectRepoMeta,
  type PublicPortfolioProject,
  type PublicPortfolioViewModel,
} from "@/components/portfolio/portfolio-view";
import { prisma } from "@/lib/prisma";

export {
  buildPublicPortfolioViewModel,
  sanitizePublicAvatarUrl,
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
  type PortfolioProfileMeta,
  type ProjectRepoMeta,
  type PublicPortfolioProject,
  type PublicPortfolioViewModel,
};

export const MAX_AUTO_CV_PROJECTS = 6;

const emailFormatSchema = z.string().email();

export function isValidOptionalEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return true;
  }
  return emailFormatSchema.safeParse(trimmed).success;
}

export function isValidOptionalHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return true;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    if (!/^https?:\/\//i.test(trimmed)) {
      return false;
    }
    try {
      const parsed = new URL(trimmed);
      return (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        parsed.hostname.includes(".")
      );
    } catch {
      return false;
    }
  }
  // Allow clean bare domain/path like "github.com/username" or "linkedin.com/in/user"
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(trimmed);
}

export const cvHeaderSchema = z
  .object({
    fullName: z.string().trim().max(120),
    headline: z.string().trim().max(180),
    email: z
      .string()
      .trim()
      .max(180)
      .refine(isValidOptionalEmail, { message: "Email must be empty or a valid email address." }),
    githubUrl: z
      .string()
      .trim()
      .max(300)
      .refine(isValidOptionalHttpUrl, {
        message: "GitHub URL must be empty or a valid HTTP(S) URL.",
      }),
    linkedinUrl: z
      .string()
      .trim()
      .max(300)
      .refine(isValidOptionalHttpUrl, {
        message: "LinkedIn URL must be empty or a valid HTTP(S) URL.",
      }),
  })
  .strict();

export const cvSkillsSchema = z
  .object({
    languages: z.array(z.string().trim().min(1).max(60)).max(30),
    frameworks: z.array(z.string().trim().min(1).max(60)).max(30),
    devopsAndDb: z.array(z.string().trim().min(1).max(60)).max(30),
  })
  .strict();

export const cvProjectItemSchema = z
  .object({
    repositoryId: z.string().trim().min(1).max(120),
    fullName: z.string().trim().min(1).max(200),
    title: z.string().trim().min(1).max(160),
    repoUrl: z
      .string()
      .trim()
      .max(300)
      .refine(isValidOptionalHttpUrl, {
        message: "Repository URL must be empty or a valid HTTP(S) URL.",
      }),
    techStack: z.array(z.string().trim().min(1).max(60)).max(25),
    highlights: z.array(z.string().trim().min(1).max(320)).max(8),
    providerUsed: z.enum(["GEMINI", "GROQ", "RULE_FALLBACK"]).optional(),
    confidenceScore: z.number().min(0).max(1).optional(),
    visible: z.boolean(),
    order: z.number().int().min(0).max(100),
  })
  .strict();

export const cvEducationItemSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    institution: z.string().trim().max(180),
    major: z.string().trim().max(160),
    periodOrGpa: z.string().trim().max(120),
  })
  .strict();

export const cvExperienceItemSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    organization: z.string().trim().max(160),
    role: z.string().trim().max(160),
    period: z.string().trim().max(120),
    highlights: z.array(z.string().trim().min(1).max(320)).max(8),
  })
  .strict();

export const cvDataSchema = z
  .object({
    header: cvHeaderSchema,
    skills: cvSkillsSchema,
    projects: z.array(cvProjectItemSchema).max(20),
    education: z.array(cvEducationItemSchema).max(10),
    experience: z.array(cvExperienceItemSchema).max(10),
  })
  .strict()
  .superRefine((data, ctx) => {
    const projectIds = new Set<string>();
    for (let i = 0; i < data.projects.length; i += 1) {
      const id = data.projects[i]!.repositoryId;
      if (projectIds.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["projects", i, "repositoryId"],
          message: `Duplicate project repositoryId "${id}".`,
        });
      }
      projectIds.add(id);
    }

    const eduIds = new Set<string>();
    for (let i = 0; i < data.education.length; i += 1) {
      const id = data.education[i]!.id;
      if (eduIds.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["education", i, "id"],
          message: `Duplicate education id "${id}".`,
        });
      }
      eduIds.add(id);
    }

    const expIds = new Set<string>();
    for (let i = 0; i < data.experience.length; i += 1) {
      const id = data.experience[i]!.id;
      if (expIds.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["experience", i, "id"],
          message: `Duplicate experience id "${id}".`,
        });
      }
      expIds.add(id);
    }
  });

export const portfolioUpdateInputSchema = z
  .object({
    theme: z.enum(["MINIMAL_LIGHT", "DEVELOPER_DARK"]).optional(),
    status: z.enum(["DRAFT", "PUBLISHED"]).optional(),
    cvDataJson: cvDataSchema.optional(),
    resetFromAi: z.boolean().optional(),
    bio: z.string().trim().max(500).optional(),
    showCvDownload: z.boolean().optional(),
  })
  .strict()
  .refine(
    (input) =>
      input.theme !== undefined ||
      input.status !== undefined ||
      input.cvDataJson !== undefined ||
      input.resetFromAi === true ||
      input.bio !== undefined ||
      input.showCvDownload !== undefined,
    {
      message: "At least one portfolio update field must be provided.",
    }
  );

export type CvHeader = z.infer<typeof cvHeaderSchema>;
export type CvSkills = z.infer<typeof cvSkillsSchema>;
export type CvProjectItem = z.infer<typeof cvProjectItemSchema>;
export type CvEducationItem = z.infer<typeof cvEducationItemSchema>;
export type CvExperienceItem = z.infer<typeof cvExperienceItemSchema>;
export type CvData = z.infer<typeof cvDataSchema>;
export type PortfolioUpdateInput = z.infer<typeof portfolioUpdateInputSchema>;

export interface SerializedPortfolio {
  id: string;
  userId: string;
  slug: string;
  theme: PortfolioTheme;
  status: PortfolioStatus;
  cvDataJson: CvData;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PortfolioHydrationResult {
  portfolio: SerializedPortfolio;
  cvData: CvData;
  analyzedRepoCount: number;
  isAutoHydrated: boolean;
  profile: PortfolioProfileMeta;
  projectRepoMeta: Record<string, ProjectRepoMeta>;
}

export interface PublicPortfolioData {
  slug: string;
  theme: PortfolioTheme;
  publishedAt: string | null;
  updatedAt: string;
  showCvDownload: boolean;
  cvData: CvData;
  viewModel: PublicPortfolioViewModel;
}

export interface AggregationUserProfile {
  username: string;
  displayName: string;
  email: string | null;
  headline: string | null;
  socialLinksJson?: unknown;
}

export interface AnalyzedRepositoryCandidate {
  id: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  primaryLanguage: string | null;
  relevanceScore: number;
  pushedAt: Date;
  analysis: {
    providerUsed: AnalysisProvider;
    result: AnalysisResult;
  };
}

export class PortfolioUserNotFoundError extends Error {
  readonly statusCode = 404;

  constructor(userId: string) {
    super(`User account not found (${userId}).`);
    this.name = "PortfolioUserNotFoundError";
  }
}

export class PortfolioValidationError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "PortfolioValidationError";
  }
}

type SkillCategory = keyof CvSkills;

interface CanonicalSkillEntry {
  canonical: string;
  category: SkillCategory;
  aliases: readonly string[];
}

const CANONICAL_SKILLS: readonly CanonicalSkillEntry[] = [
  // Languages
  { canonical: "TypeScript", category: "languages", aliases: ["typescript", "ts", "tsx"] },
  { canonical: "JavaScript", category: "languages", aliases: ["javascript", "js", "jsx", "ecmascript"] },
  { canonical: "Python", category: "languages", aliases: ["python", "python3", "py"] },
  { canonical: "Go", category: "languages", aliases: ["go", "golang"] },
  { canonical: "Rust", category: "languages", aliases: ["rust", "rustlang"] },
  { canonical: "Java", category: "languages", aliases: ["java", "jdk", "openjdk"] },
  { canonical: "Kotlin", category: "languages", aliases: ["kotlin", "kt"] },
  { canonical: "C#", category: "languages", aliases: ["c#", "csharp", ".net", "dotnet"] },
  { canonical: "C++", category: "languages", aliases: ["c++", "cpp"] },
  { canonical: "C", category: "languages", aliases: ["c"] },
  { canonical: "Ruby", category: "languages", aliases: ["ruby", "rb"] },
  { canonical: "PHP", category: "languages", aliases: ["php"] },
  { canonical: "Swift", category: "languages", aliases: ["swift"] },
  { canonical: "Dart", category: "languages", aliases: ["dart"] },
  { canonical: "SQL", category: "languages", aliases: ["sql"] },
  { canonical: "HTML", category: "languages", aliases: ["html", "html5"] },
  { canonical: "CSS", category: "languages", aliases: ["css", "css3", "scss", "sass"] },
  { canonical: "Shell", category: "languages", aliases: ["shell", "bash", "sh", "zsh"] },
  { canonical: "Scala", category: "languages", aliases: ["scala"] },
  { canonical: "Elixir", category: "languages", aliases: ["elixir"] },
  { canonical: "R", category: "languages", aliases: ["r"] },

  // DevOps & Databases
  { canonical: "PostgreSQL", category: "devopsAndDb", aliases: ["postgresql", "postgres", "pg", "neon"] },
  { canonical: "MySQL", category: "devopsAndDb", aliases: ["mysql"] },
  { canonical: "MariaDB", category: "devopsAndDb", aliases: ["mariadb"] },
  { canonical: "SQLite", category: "devopsAndDb", aliases: ["sqlite", "sqlite3"] },
  { canonical: "MongoDB", category: "devopsAndDb", aliases: ["mongodb", "mongo", "mongoose"] },
  { canonical: "Redis", category: "devopsAndDb", aliases: ["redis", "ioredis"] },
  { canonical: "Prisma", category: "devopsAndDb", aliases: ["prisma", "@prisma/client", "prisma orm"] },
  { canonical: "Drizzle ORM", category: "devopsAndDb", aliases: ["drizzle", "drizzle-orm", "drizzle orm"] },
  { canonical: "TypeORM", category: "devopsAndDb", aliases: ["typeorm"] },
  { canonical: "Sequelize", category: "devopsAndDb", aliases: ["sequelize"] },
  { canonical: "SQLAlchemy", category: "devopsAndDb", aliases: ["sqlalchemy"] },
  { canonical: "Docker", category: "devopsAndDb", aliases: ["docker", "dockerfile", "docker compose", "docker-compose"] },
  { canonical: "Kubernetes", category: "devopsAndDb", aliases: ["kubernetes", "k8s"] },
  { canonical: "GitHub Actions", category: "devopsAndDb", aliases: ["github actions", "gh actions", "ci/cd"] },
  { canonical: "Linux", category: "devopsAndDb", aliases: ["linux"] },
  { canonical: "Nginx", category: "devopsAndDb", aliases: ["nginx"] },
  { canonical: "AWS", category: "devopsAndDb", aliases: ["aws", "amazon web services"] },
  { canonical: "GCP", category: "devopsAndDb", aliases: ["gcp", "google cloud"] },
  { canonical: "Azure", category: "devopsAndDb", aliases: ["azure", "microsoft azure"] },
  { canonical: "Vercel", category: "devopsAndDb", aliases: ["vercel"] },
  { canonical: "Render", category: "devopsAndDb", aliases: ["render"] },
  { canonical: "Cloudflare", category: "devopsAndDb", aliases: ["cloudflare", "cloudflare workers"] },
  { canonical: "Terraform", category: "devopsAndDb", aliases: ["terraform"] },
  { canonical: "Supabase", category: "devopsAndDb", aliases: ["supabase"] },
  { canonical: "Firebase", category: "devopsAndDb", aliases: ["firebase"] },
  { canonical: "Sentry", category: "devopsAndDb", aliases: ["sentry"] },
  { canonical: "Git", category: "devopsAndDb", aliases: ["git"] },
  { canonical: "Maven", category: "devopsAndDb", aliases: ["maven"] },
  { canonical: "Gradle", category: "devopsAndDb", aliases: ["gradle"] },

  // Frameworks & Libraries
  { canonical: "Next.js", category: "frameworks", aliases: ["next.js", "nextjs", "next"] },
  { canonical: "React", category: "frameworks", aliases: ["react", "reactjs", "react.js", "react-dom"] },
  { canonical: "Node.js", category: "frameworks", aliases: ["node.js", "nodejs", "node"] },
  { canonical: "Vue.js", category: "frameworks", aliases: ["vue.js", "vuejs", "vue"] },
  { canonical: "Nuxt", category: "frameworks", aliases: ["nuxt", "nuxtjs", "nuxt.js"] },
  { canonical: "Angular", category: "frameworks", aliases: ["angular", "@angular/core"] },
  { canonical: "Svelte", category: "frameworks", aliases: ["svelte", "sveltekit"] },
  { canonical: "Express.js", category: "frameworks", aliases: ["express", "expressjs", "express.js"] },
  { canonical: "NestJS", category: "frameworks", aliases: ["nestjs", "nest.js", "@nestjs/core"] },
  { canonical: "Fastify", category: "frameworks", aliases: ["fastify"] },
  { canonical: "Hono", category: "frameworks", aliases: ["hono"] },
  { canonical: "Tailwind CSS", category: "frameworks", aliases: ["tailwindcss", "tailwind", "tailwind css"] },
  { canonical: "FastAPI", category: "frameworks", aliases: ["fastapi"] },
  { canonical: "Django", category: "frameworks", aliases: ["django"] },
  { canonical: "Flask", category: "frameworks", aliases: ["flask"] },
  { canonical: "Spring Boot", category: "frameworks", aliases: ["spring boot", "spring-boot", "springboot"] },
  { canonical: "Gin", category: "frameworks", aliases: ["gin"] },
  { canonical: "Fiber", category: "frameworks", aliases: ["fiber"] },
  { canonical: "Axum", category: "frameworks", aliases: ["axum"] },
  { canonical: "Tokio", category: "frameworks", aliases: ["tokio"] },
  { canonical: "Flutter", category: "frameworks", aliases: ["flutter"] },
  { canonical: "React Native", category: "frameworks", aliases: ["react native", "react-native"] },
  { canonical: "Auth.js", category: "frameworks", aliases: ["auth.js", "next-auth", "nextauth", "authjs"] },
  { canonical: "Zod", category: "frameworks", aliases: ["zod"] },
  { canonical: "Vitest", category: "frameworks", aliases: ["vitest"] },
  { canonical: "Jest", category: "frameworks", aliases: ["jest"] },
  { canonical: "JUnit", category: "frameworks", aliases: ["junit", "junit5"] },
  { canonical: "PyTest", category: "frameworks", aliases: ["pytest"] },
  { canonical: "GraphQL", category: "frameworks", aliases: ["graphql"] },
  { canonical: "Socket.IO", category: "frameworks", aliases: ["socket.io", "socketio"] },
  { canonical: "tRPC", category: "frameworks", aliases: ["trpc"] },
  { canonical: "Vercel AI SDK", category: "frameworks", aliases: ["vercel ai sdk", "ai sdk"] },
  { canonical: "React PDF", category: "frameworks", aliases: ["react pdf", "@react-pdf/renderer", "react-pdf"] },
  { canonical: "Redux", category: "frameworks", aliases: ["redux", "redux toolkit"] },
  { canonical: "Zustand", category: "frameworks", aliases: ["zustand"] },
];

const IGNORED_GENERIC_SKILLS = new Set(["source code", "unknown", "none", "n/a"]);

const SKILL_LOOKUP = new Map<string, { canonical: string; category: SkillCategory }>();
for (const entry of CANONICAL_SKILLS) {
  SKILL_LOOKUP.set(entry.canonical.toLowerCase(), {
    canonical: entry.canonical,
    category: entry.category,
  });
  for (const alias of entry.aliases) {
    SKILL_LOOKUP.set(alias.toLowerCase(), {
      canonical: entry.canonical,
      category: entry.category,
    });
  }
}

function dedupeStringsCaseInsensitive(
  items: readonly string[],
  sharedSeen: Set<string> = new Set<string>()
): string[] {
  const result: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (sharedSeen.has(key)) {
      continue;
    }
    sharedSeen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function deduplicateAndCategorizeSkills(
  techLists: ReadonlyArray<ReadonlyArray<string>>
): CvSkills {
  const languages: string[] = [];
  const frameworks: string[] = [];
  const devopsAndDb: string[] = [];
  const seen = new Set<string>();

  for (const list of techLists) {
    for (const rawSkill of list) {
      const trimmed = rawSkill.trim();
      if (!trimmed) {
        continue;
      }
      const lower = trimmed.toLowerCase();
      if (IGNORED_GENERIC_SKILLS.has(lower)) {
        continue;
      }

      const matched = SKILL_LOOKUP.get(lower);
      const canonical = matched ? matched.canonical : trimmed;
      const canonicalKey = canonical.toLowerCase();

      if (seen.has(canonicalKey)) {
        continue;
      }
      seen.add(canonicalKey);

      const category: SkillCategory = matched ? matched.category : "frameworks";
      if (category === "languages") {
        if (languages.length < 30) languages.push(canonical);
      } else if (category === "devopsAndDb") {
        if (devopsAndDb.length < 30) devopsAndDb.push(canonical);
      } else {
        if (frameworks.length < 30) frameworks.push(canonical);
      }
    }
  }

  return { languages, frameworks, devopsAndDb };
}

function extractLinkedinUrl(socialLinksJson: unknown): string {
  if (!socialLinksJson || typeof socialLinksJson !== "object" || Array.isArray(socialLinksJson)) {
    return "";
  }
  const obj = socialLinksJson as Record<string, unknown>;
  const candidate = obj.linkedinUrl ?? obj.linkedin;
  if (typeof candidate !== "string") {
    return "";
  }
  const trimmed = candidate.trim().slice(0, 300);
  return isValidOptionalHttpUrl(trimmed) ? trimmed : "";
}

export function extractShowCvDownload(socialLinksJson: unknown): boolean {
  if (!socialLinksJson || typeof socialLinksJson !== "object" || Array.isArray(socialLinksJson)) {
    return true;
  }
  const obj = socialLinksJson as Record<string, unknown>;
  if (typeof obj.showCvDownload === "boolean") {
    return obj.showCvDownload;
  }
  return true;
}

function mergeSocialLinksJson(
  existing: unknown,
  patch: { showCvDownload?: boolean }
): Prisma.InputJsonValue {
  const base: Record<string, unknown> =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};
  if (patch.showCvDownload !== undefined) {
    base.showCvDownload = patch.showCvDownload;
  }
  return base as Prisma.InputJsonValue;
}

function buildProfileMeta(user: {
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  socialLinksJson?: unknown;
}): PortfolioProfileMeta {
  return {
    username: user.username,
    displayName: user.displayName,
    avatarUrl: typeof user.avatarUrl === "string" && user.avatarUrl.trim() ? user.avatarUrl.trim() : null,
    bio: typeof user.bio === "string" ? user.bio : "",
    showCvDownload: extractShowCvDownload(user.socialLinksJson),
  };
}

export function normalizeCvData(cvData: CvData): CvData {
  // Deduplicate projects by repositoryId, stable-sort by order, reindex 0..n-1
  const seenProjectIds = new Set<string>();
  const uniqueProjects: CvProjectItem[] = [];
  for (const project of [...cvData.projects].sort((a, b) => a.order - b.order)) {
    const repoId = project.repositoryId.trim();
    if (!repoId || seenProjectIds.has(repoId)) {
      continue;
    }
    seenProjectIds.add(repoId);
    uniqueProjects.push({
      ...project,
      repositoryId: repoId,
      title: project.title.trim().slice(0, 160),
      repoUrl: project.repoUrl.trim().slice(0, 300),
      techStack: dedupeStringsCaseInsensitive(project.techStack)
        .map((tag) => tag.slice(0, 60))
        .slice(0, 25),
      highlights: project.highlights
        .map((line) => line.trim().slice(0, 320))
        .filter((line) => line.length > 0)
        .slice(0, 8),
      order: uniqueProjects.length,
    });
  }

  // Deduplicate skills globally across all three categories (case-insensitive)
  const globalSeenSkills = new Set<string>();
  const languages = dedupeStringsCaseInsensitive(cvData.skills.languages, globalSeenSkills)
    .map((s) => s.slice(0, 60))
    .slice(0, 30);
  const frameworks = dedupeStringsCaseInsensitive(cvData.skills.frameworks, globalSeenSkills)
    .map((s) => s.slice(0, 60))
    .slice(0, 30);
  const devopsAndDb = dedupeStringsCaseInsensitive(cvData.skills.devopsAndDb, globalSeenSkills)
    .map((s) => s.slice(0, 60))
    .slice(0, 30);

  // Deduplicate education & experience entries by id
  const seenEduIds = new Set<string>();
  const uniqueEducation: CvEducationItem[] = [];
  for (const item of cvData.education) {
    const id = item.id.trim();
    if (!id || seenEduIds.has(id)) {
      continue;
    }
    seenEduIds.add(id);
    uniqueEducation.push({
      id,
      institution: item.institution.trim().slice(0, 180),
      major: item.major.trim().slice(0, 160),
      periodOrGpa: item.periodOrGpa.trim().slice(0, 120),
    });
  }

  const seenExpIds = new Set<string>();
  const uniqueExperience: CvExperienceItem[] = [];
  for (const item of cvData.experience) {
    const id = item.id.trim();
    if (!id || seenExpIds.has(id)) {
      continue;
    }
    seenExpIds.add(id);
    uniqueExperience.push({
      id,
      organization: item.organization.trim().slice(0, 160),
      role: item.role.trim().slice(0, 160),
      period: item.period.trim().slice(0, 120),
      highlights: item.highlights
        .map((line) => line.trim().slice(0, 320))
        .filter((line) => line.length > 0)
        .slice(0, 8),
    });
  }

  return {
    header: {
      fullName: cvData.header.fullName.trim().slice(0, 120),
      headline: cvData.header.headline.trim().slice(0, 180),
      email: cvData.header.email.trim().slice(0, 180),
      githubUrl: cvData.header.githubUrl.trim().slice(0, 300),
      linkedinUrl: cvData.header.linkedinUrl.trim().slice(0, 300),
    },
    skills: {
      languages,
      frameworks,
      devopsAndDb,
    },
    projects: uniqueProjects,
    education: uniqueEducation,
    experience: uniqueExperience,
  };
}

export function aggregateCvFromRepositories(
  user: AggregationUserProfile,
  analyzedRepos: ReadonlyArray<AnalyzedRepositoryCandidate>,
  preservedSections?: {
    education?: CvEducationItem[];
    experience?: CvExperienceItem[];
    linkedinUrl?: string;
  }
): CvData {
  const ranked = [...analyzedRepos]
    .sort((a, b) => {
      if (b.relevanceScore !== a.relevanceScore) {
        return b.relevanceScore - a.relevanceScore;
      }
      return b.pushedAt.getTime() - a.pushedAt.getTime();
    })
    .slice(0, MAX_AUTO_CV_PROJECTS);

  const projects: CvProjectItem[] = ranked.map((repo, index) => {
    const rawStack = repo.analysis.result.techStack;
    const dedupedStack = dedupeStringsCaseInsensitive(rawStack).slice(0, 25);

    return {
      repositoryId: repo.id,
      fullName: repo.fullName,
      title: repo.analysis.result.projectTitle.trim().slice(0, 160),
      repoUrl: repo.htmlUrl.trim().slice(0, 300),
      techStack: dedupedStack,
      highlights: repo.analysis.result.cvHighlights
        .map((h) => h.trim().slice(0, 320))
        .filter((h) => h.length > 0)
        .slice(0, 8),
      providerUsed: repo.analysis.providerUsed,
      confidenceScore: repo.analysis.result.confidenceScore,
      visible: true,
      order: index,
    };
  });

  const skillInputs: string[][] = ranked.map((repo) => {
    const list = [...repo.analysis.result.techStack];
    if (repo.primaryLanguage) {
      list.push(repo.primaryLanguage);
    }
    return list;
  });

  const skills = deduplicateAndCategorizeSkills(skillInputs);
  const resolvedLinkedin =
    preservedSections?.linkedinUrl?.trim() || extractLinkedinUrl(user.socialLinksJson);
  const safeEmail = user.email && isValidOptionalEmail(user.email) ? user.email.trim() : "";

  return normalizeCvData({
    header: {
      fullName: user.displayName.trim() || user.username.trim(),
      headline: user.headline?.trim() ?? "",
      email: safeEmail,
      githubUrl: `https://github.com/${user.username.trim()}`,
      linkedinUrl: isValidOptionalHttpUrl(resolvedLinkedin) ? resolvedLinkedin : "",
    },
    skills,
    projects,
    education: preservedSections?.education ?? [],
    experience: preservedSections?.experience ?? [],
  });
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function ensureUserPortfolioRecord(user: { id: string; username: string }) {
  const existing = await prisma.portfolio.findUnique({
    where: { userId: user.id },
  });
  if (existing) {
    return existing;
  }

  const baseSlug = user.username.trim().toLowerCase() || `user-${user.id.slice(-6)}`;
  try {
    return await prisma.portfolio.create({
      data: {
        userId: user.id,
        slug: baseSlug,
        theme: "MINIMAL_LIGHT",
        status: "DRAFT",
        cvDataJson: {},
      },
    });
  } catch (error) {
    if (!isPrismaUniqueConstraintError(error)) {
      throw error;
    }

    const raceWinner = await prisma.portfolio.findUnique({
      where: { userId: user.id },
    });
    if (raceWinner) {
      return raceWinner;
    }

    return prisma.portfolio.create({
      data: {
        userId: user.id,
        slug: `${baseSlug}-${user.id.slice(-4).toLowerCase()}`,
        theme: "MINIMAL_LIGHT",
        status: "DRAFT",
        cvDataJson: {},
      },
    });
  }
}

async function loadUserRepositoriesAndAnalyses(userId: string): Promise<{
  analyzedRepos: AnalyzedRepositoryCandidate[];
  ownedRepoIds: Set<string>;
  projectRepoMeta: Record<string, ProjectRepoMeta>;
}> {
  const repos = await prisma.repository.findMany({
    where: { userId },
    orderBy: [{ relevanceScore: "desc" }, { pushedAt: "desc" }],
    include: {
      analyses: {
        where: { status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          providerUsed: true,
          resultJson: true,
        },
      },
    },
  });

  const ownedRepoIds = new Set<string>();
  const analyzedRepos: AnalyzedRepositoryCandidate[] = [];
  const projectRepoMeta: Record<string, ProjectRepoMeta> = {};

  for (const repo of repos) {
    ownedRepoIds.add(repo.id);
    const stars =
      typeof repo.stars === "number" && Number.isFinite(repo.stars) && repo.stars >= 0
        ? Math.floor(repo.stars)
        : 0;
    const primaryLanguage =
      typeof repo.primaryLanguage === "string" && repo.primaryLanguage.trim().length > 0
        ? repo.primaryLanguage.trim()
        : null;
    const description = typeof repo.description === "string" ? repo.description.trim() : "";

    let oneLineSummary = "";
    const latest = repo.analyses[0];
    if (latest) {
      const parsed = analysisResultSchema.safeParse(latest.resultJson);
      if (parsed.success) {
        oneLineSummary = parsed.data.oneLineSummary.trim();
        analyzedRepos.push({
          id: repo.id,
          name: repo.name,
          fullName: repo.fullName,
          htmlUrl: repo.htmlUrl,
          primaryLanguage: repo.primaryLanguage,
          relevanceScore: repo.relevanceScore,
          pushedAt: repo.pushedAt,
          analysis: {
            providerUsed: latest.providerUsed,
            result: parsed.data,
          },
        });
      }
    }

    projectRepoMeta[repo.id] = {
      stars,
      primaryLanguage,
      description,
      oneLineSummary,
    };
  }

  return { analyzedRepos, ownedRepoIds, projectRepoMeta };
}

function serializePortfolio(
  record: {
    id: string;
    userId: string;
    slug: string;
    theme: PortfolioTheme;
    status: PortfolioStatus;
    publishedAt: Date | null;
    updatedAt: Date;
  },
  cvData: CvData
): SerializedPortfolio {
  return {
    id: record.id,
    userId: record.userId,
    slug: record.slug,
    theme: record.theme,
    status: record.status,
    cvDataJson: cvData,
    publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export async function getOrHydrateUserPortfolio(
  userId: string
): Promise<PortfolioHydrationResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      avatarUrl: true,
      headline: true,
      bio: true,
      socialLinksJson: true,
    },
  });

  if (!user) {
    throw new PortfolioUserNotFoundError(userId);
  }

  const [portfolioRecord, { analyzedRepos, projectRepoMeta }] = await Promise.all([
    ensureUserPortfolioRecord({ id: user.id, username: user.username }),
    loadUserRepositoriesAndAnalyses(user.id),
  ]);

  const profile = buildProfileMeta(user);
  const parsedSavedCv = cvDataSchema.safeParse(portfolioRecord.cvDataJson);
  if (parsedSavedCv.success) {
    const normalized = normalizeCvData(parsedSavedCv.data);
    return {
      portfolio: serializePortfolio(portfolioRecord, normalized),
      cvData: normalized,
      analyzedRepoCount: analyzedRepos.length,
      isAutoHydrated: false,
      profile,
      projectRepoMeta,
    };
  }

  const hydrated = aggregateCvFromRepositories(user, analyzedRepos);
  return {
    portfolio: serializePortfolio(portfolioRecord, hydrated),
    cvData: hydrated,
    analyzedRepoCount: analyzedRepos.length,
    isAutoHydrated: true,
    profile,
    projectRepoMeta,
  };
}

export async function updateUserPortfolio(
  userId: string,
  input: PortfolioUpdateInput,
  now: Date = new Date()
): Promise<Omit<PortfolioHydrationResult, "isAutoHydrated">> {
  const parsedInput = portfolioUpdateInputSchema.safeParse(input);
  if (!parsedInput.success) {
    const detail = parsedInput.error.issues
      .map((issue) =>
        issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message
      )
      .join("; ");
    throw new PortfolioValidationError(detail || "Invalid portfolio update payload.");
  }
  const validatedInput = parsedInput.data;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      avatarUrl: true,
      headline: true,
      bio: true,
      socialLinksJson: true,
    },
  });

  if (!user) {
    throw new PortfolioUserNotFoundError(userId);
  }

  const [existingPortfolio, { analyzedRepos, ownedRepoIds, projectRepoMeta }] = await Promise.all([
    ensureUserPortfolioRecord({ id: user.id, username: user.username }),
    loadUserRepositoriesAndAnalyses(user.id),
  ]);

  const parsedExistingCv = cvDataSchema.safeParse(existingPortfolio.cvDataJson);
  const existingCv = parsedExistingCv.success
    ? normalizeCvData(parsedExistingCv.data)
    : aggregateCvFromRepositories(user, analyzedRepos);

  let nextCvData: CvData;
  if (validatedInput.resetFromAi) {
    nextCvData = aggregateCvFromRepositories(user, analyzedRepos, {
      education: existingCv.education,
      experience: existingCv.experience,
      linkedinUrl: existingCv.header.linkedinUrl,
    });
  } else if (validatedInput.cvDataJson) {
    // Unconditionally enforce project repositoryId ownership against an explicit allowed set:
    // - When synced repositories exist: ONLY ownedRepoIds are allowed.
    // - When no synced repositories exist: ONLY previously saved project IDs from existingCv are allowed.
    const allowedRepoIds =
      ownedRepoIds.size > 0
        ? ownedRepoIds
        : new Set(parsedExistingCv.success ? existingCv.projects.map((p) => p.repositoryId) : []);

    const unowned = validatedInput.cvDataJson.projects.find(
      (project) => !allowedRepoIds.has(project.repositoryId)
    );
    if (unowned) {
      throw new PortfolioValidationError(
        "One or more project repository references are not owned by this account."
      );
    }
    nextCvData = normalizeCvData(validatedInput.cvDataJson);
  } else {
    nextCvData = existingCv;
  }

  const nextTheme: PortfolioTheme = validatedInput.theme ?? existingPortfolio.theme;
  const nextStatus: PortfolioStatus = validatedInput.status ?? existingPortfolio.status;

  // DIAGRAM.md Diagram 5 Part B guard: publish() requires >= 1 visible project & valid slug
  if (nextStatus === "PUBLISHED") {
    const hasValidSlug = existingPortfolio.slug.trim().length > 0;
    const hasVisibleProject = nextCvData.projects.some((project) => project.visible);
    if (!hasValidSlug || !hasVisibleProject) {
      throw new PortfolioValidationError(
        "Cannot publish portfolio without a valid slug and at least one visible project."
      );
    }
  }

  let nextPublishedAt: Date | null = existingPortfolio.publishedAt;
  if (validatedInput.status === "PUBLISHED") {
    nextPublishedAt = existingPortfolio.publishedAt ?? now;
  } else if (validatedInput.status === "DRAFT") {
    nextPublishedAt = null;
  }

  const shouldUpdateUserProfile =
    validatedInput.bio !== undefined || validatedInput.showCvDownload !== undefined;

  let effectiveBio = typeof user.bio === "string" ? user.bio : "";
  let effectiveSocialLinks: unknown = user.socialLinksJson;

  if (shouldUpdateUserProfile) {
    const userUpdateData: Prisma.UserUpdateInput = {};
    if (validatedInput.bio !== undefined) {
      effectiveBio = validatedInput.bio.trim();
      userUpdateData.bio = effectiveBio;
    }
    if (validatedInput.showCvDownload !== undefined) {
      effectiveSocialLinks = mergeSocialLinksJson(user.socialLinksJson, {
        showCvDownload: validatedInput.showCvDownload,
      });
      userUpdateData.socialLinksJson = effectiveSocialLinks as Prisma.InputJsonValue;
    }
    await prisma.user.update({
      where: { id: user.id },
      data: userUpdateData,
    });
  }

  const updateData: Prisma.PortfolioUpdateInput = {
    theme: nextTheme,
    status: nextStatus,
    publishedAt: nextPublishedAt,
  };

  if (validatedInput.resetFromAi || validatedInput.cvDataJson || !parsedExistingCv.success) {
    updateData.cvDataJson = nextCvData as unknown as Prisma.InputJsonValue;
  }

  const updated = await prisma.portfolio.update({
    where: { userId: user.id },
    data: updateData,
  });

  const profile = buildProfileMeta({
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    bio: effectiveBio,
    socialLinksJson: effectiveSocialLinks,
  });

  return {
    portfolio: serializePortfolio(updated, nextCvData),
    cvData: nextCvData,
    analyzedRepoCount: analyzedRepos.length,
    profile,
    projectRepoMeta,
  };
}

const INVALID_USERNAME_CHARS_RE = /[\u0000-\u001F\u007F/\\]/;

/**
 * Loads a strictly PUBLISHED public developer portfolio by slug or GitHub username.
 * Returns null if the user/portfolio does not exist or is still in DRAFT status.
 * Strips all private/internal fields (userId, githubId, hidden projects, unsafe URLs).
 */
export async function getPublicPortfolioByUsername(
  rawUsername: string
): Promise<PublicPortfolioData | null> {
  if (typeof rawUsername !== "string") {
    return null;
  }
  const trimmed = rawUsername.trim();
  if (!trimmed || trimmed.length > 100 || INVALID_USERNAME_CHARS_RE.test(trimmed)) {
    return null;
  }

  const record = await prisma.portfolio.findFirst({
    where: {
      status: "PUBLISHED",
      OR: [
        { slug: { equals: trimmed, mode: "insensitive" } },
        { user: { username: { equals: trimmed, mode: "insensitive" } } },
      ],
    },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          displayName: true,
          email: true,
          avatarUrl: true,
          headline: true,
          bio: true,
          socialLinksJson: true,
        },
      },
    },
  });

  if (!record || record.status !== "PUBLISHED" || !record.user) {
    return null;
  }

  const { analyzedRepos, projectRepoMeta } = await loadUserRepositoriesAndAnalyses(record.user.id);
  const parsedSavedCv = cvDataSchema.safeParse(record.cvDataJson);
  const fullCvData = parsedSavedCv.success
    ? normalizeCvData(parsedSavedCv.data)
    : aggregateCvFromRepositories(record.user, analyzedRepos);

  // Strip hidden (visible === false) projects & sanitize links before exposing publicly
  const publicProjects = fullCvData.projects
    .filter((project) => project.visible)
    .sort((a, b) => a.order - b.order)
    .map((project, index) => ({
      ...project,
      repoUrl: sanitizePublicHttpUrl(project.repoUrl) ?? "",
      order: index,
    }));

  const publicCvData: CvData = {
    ...fullCvData,
    header: {
      ...fullCvData.header,
      email: sanitizePublicEmail(fullCvData.header.email) ?? "",
      githubUrl: sanitizePublicHttpUrl(fullCvData.header.githubUrl) ?? "",
      linkedinUrl: sanitizePublicHttpUrl(fullCvData.header.linkedinUrl) ?? "",
    },
    projects: publicProjects,
  };

  const profile = buildProfileMeta(record.user);
  const viewModel = buildPublicPortfolioViewModel({
    slug: record.slug,
    theme: record.theme,
    profile,
    cvData: publicCvData,
    projectRepoMeta,
  });

  return {
    slug: record.slug,
    theme: record.theme,
    publishedAt: record.publishedAt ? record.publishedAt.toISOString() : null,
    updatedAt: record.updatedAt.toISOString(),
    showCvDownload: profile.showCvDownload,
    cvData: publicCvData,
    viewModel,
  };
}
