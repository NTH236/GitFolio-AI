import { afterEach, describe, expect, it, vi } from "vitest";

const userFindUniqueMock = vi.fn();
const portfolioFindUniqueMock = vi.fn();
const portfolioCreateMock = vi.fn();
const portfolioUpdateMock = vi.fn();
const repositoryFindManyMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => userFindUniqueMock(...args),
    },
    portfolio: {
      findUnique: (...args: unknown[]) => portfolioFindUniqueMock(...args),
      create: (...args: unknown[]) => portfolioCreateMock(...args),
      update: (...args: unknown[]) => portfolioUpdateMock(...args),
    },
    repository: {
      findMany: (...args: unknown[]) => repositoryFindManyMock(...args),
    },
  },
}));

import {
  MAX_AUTO_CV_PROJECTS,
  PortfolioUserNotFoundError,
  PortfolioValidationError,
  aggregateCvFromRepositories,
  cvDataSchema,
  deduplicateAndCategorizeSkills,
  getOrHydrateUserPortfolio,
  normalizeCvData,
  portfolioUpdateInputSchema,
  updateUserPortfolio,
  type AnalyzedRepositoryCandidate,
  type CvData,
} from "@/services/portfolio.service";

const FIXED_NOW = new Date("2026-12-09T09:00:00.000Z");

function makeValidAnalysisResult(overrides: Record<string, unknown> = {}) {
  return {
    projectTitle: "GitFolio AI",
    oneLineSummary: "Automated technical CV, portfolio, and README generator from GitHub repos.",
    problemSolved: "Eliminates manual CV authoring for IT students.",
    architectureSummary: "Next.js App Router modular monolith backed by Prisma and PostgreSQL.",
    techStack: ["TypeScript", "Next.js", "Prisma", "PostgreSQL", "Docker"],
    cvHighlights: [
      "Built bounded 4-tool GitHub analyzer agent reducing hallucinated tech claims.",
      "Implemented 3-tier Gemini to Groq to deterministic rule fallback resilience.",
      "Created ATS-friendly PDF resume generator using React PDF.",
    ],
    readmeDraft: {
      badges: ["TypeScript", "Next.js"],
      features: ["AI Repo Analyzer", "ATS PDF Export"],
      prerequisites: ["Node.js 24 LTS"],
      installationSteps: ["pnpm install", "pnpm dev"],
      usageExample: "pnpm dev",
    },
    evidenceFiles: ["package.json", "prisma/schema.prisma"],
    confidenceScore: 0.93,
    ...overrides,
  };
}

function makeCandidate(
  idx: number,
  overrides: Partial<AnalyzedRepositoryCandidate> = {}
): AnalyzedRepositoryCandidate {
  return {
    id: `repo_${idx}`,
    name: `project-${idx}`,
    fullName: `nth236/project-${idx}`,
    htmlUrl: `https://github.com/nth236/project-${idx}`,
    primaryLanguage: "TypeScript",
    relevanceScore: 90 - idx * 5,
    pushedAt: new Date(FIXED_NOW.getTime() - idx * 86_400_000),
    analysis: {
      providerUsed: "GEMINI",
      result: makeValidAnalysisResult({ projectTitle: `Project ${idx}` }),
    },
    ...overrides,
  };
}

function makeSampleCvData(overrides: Partial<CvData> = {}): CvData {
  return {
    header: {
      fullName: "Nguyen Thanh Hai",
      headline: "Software Engineering Student",
      email: "hai@example.edu",
      githubUrl: "https://github.com/nth236",
      linkedinUrl: "https://linkedin.com/in/nth236",
    },
    skills: {
      languages: ["TypeScript", "Python"],
      frameworks: ["Next.js", "React"],
      devopsAndDb: ["PostgreSQL", "Docker"],
    },
    projects: [
      {
        repositoryId: "repo_1",
        fullName: "nth236/gitfolio-ai",
        title: "GitFolio AI",
        repoUrl: "https://github.com/nth236/gitfolio-ai",
        techStack: ["TypeScript", "Next.js", "PostgreSQL"],
        highlights: [
          "Engineered 3-tier AI resilience pipeline.",
          "Implemented ATS PDF resume builder.",
        ],
        providerUsed: "GEMINI",
        confidenceScore: 0.92,
        visible: true,
        order: 0,
      },
      {
        repositoryId: "repo_2",
        fullName: "nth236/campus-api",
        title: "Campus API",
        repoUrl: "https://github.com/nth236/campus-api",
        techStack: ["Go", "Redis"],
        highlights: ["Built real-time telemetry REST service."],
        providerUsed: "GROQ",
        confidenceScore: 0.85,
        visible: true,
        order: 1,
      },
    ],
    education: [
      {
        id: "edu-1",
        institution: "University of Information Technology",
        major: "B.Eng. Software Engineering",
        periodOrGpa: "3.75 / 4.0 · 2027",
      },
    ],
    experience: [
      {
        id: "exp-1",
        organization: "TechLab Vietnam",
        role: "Backend Intern",
        period: "Jun 2026 – Sep 2026",
        highlights: ["Built automated test fixtures reducing regressions."],
      },
    ],
    ...overrides,
  };
}

describe("portfolio.service: pure skill deduplication & CV aggregation", () => {
  it("deduplicates skills case-insensitively, canonicalizes aliases, ignores generic tokens, and categorizes cleanly", () => {
    const skills = deduplicateAndCategorizeSkills([
      ["typescript", "TS", "TypeScript", "nextjs", "Next.js", "postgres", "PostgreSQL"],
      ["python", "FASTAPI", "docker", "GitHub Actions", "Source Code", "  ", "CustomLib"],
      ["Go", "golang", "prisma", "@prisma/client", "tailwindcss"],
    ]);

    expect(skills.languages).toEqual(["TypeScript", "Python", "Go"]);
    expect(skills.frameworks).toEqual(["Next.js", "FastAPI", "CustomLib", "Tailwind CSS"]);
    expect(skills.devopsAndDb).toEqual(["PostgreSQL", "Docker", "GitHub Actions", "Prisma"]);
  });

  it("auto-aggregates top 6 analyzed repositories ordered by relevanceScore desc and pushedAt desc", () => {
    const candidates = [
      makeCandidate(1, { relevanceScore: 60 }),
      makeCandidate(2, { relevanceScore: 95 }),
      makeCandidate(3, { relevanceScore: 95, pushedAt: new Date("2026-12-09T12:00:00.000Z") }),
      makeCandidate(4, { relevanceScore: 80 }),
      makeCandidate(5, { relevanceScore: 70 }),
      makeCandidate(6, { relevanceScore: 50 }),
      makeCandidate(7, { relevanceScore: 40 }),
    ];

    const cv = aggregateCvFromRepositories(
      {
        username: "nth236",
        displayName: "Nguyen Thanh Hai",
        email: "hai@example.edu",
        headline: "Full-Stack Developer",
        socialLinksJson: { linkedin: "https://linkedin.com/in/nth236" },
      },
      candidates
    );

    expect(cvDataSchema.safeParse(cv).success).toBe(true);
    expect(cv.header).toEqual({
      fullName: "Nguyen Thanh Hai",
      headline: "Full-Stack Developer",
      email: "hai@example.edu",
      githubUrl: "https://github.com/nth236",
      linkedinUrl: "https://linkedin.com/in/nth236",
    });
    expect(cv.projects).toHaveLength(MAX_AUTO_CV_PROJECTS);
    // Project 3 ties score 95 with Project 2 but has newer pushedAt
    expect(cv.projects[0]?.repositoryId).toBe("repo_3");
    expect(cv.projects[1]?.repositoryId).toBe("repo_2");
    expect(cv.projects.map((p) => p.order)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cv.projects.every((p) => p.visible)).toBe(true);
  });

  it("rejects empty or unknown-field update payloads via strict Zod schema", () => {
    expect(portfolioUpdateInputSchema.safeParse({}).success).toBe(false);
    expect(portfolioUpdateInputSchema.safeParse({ extraField: true }).success).toBe(false);
    expect(portfolioUpdateInputSchema.safeParse({ resetFromAi: true }).success).toBe(true);
  });

  it("enforces identity uniqueness, global cross-category skill deduplication, and safe email/HTTP(S) URL validation (BUG-05-03..05)", () => {
    // BUG-05-03: duplicate project repositoryId / education id / experience id rejected
    const dupProject = makeSampleCvData();
    dupProject.projects.push({ ...dupProject.projects[0]!, order: 5 });
    expect(cvDataSchema.safeParse(dupProject).success).toBe(false);

    const dupEdu = makeSampleCvData();
    dupEdu.education.push({ ...dupEdu.education[0]! });
    expect(cvDataSchema.safeParse(dupEdu).success).toBe(false);

    const dupExp = makeSampleCvData();
    dupExp.experience.push({ ...dupExp.experience[0]! });
    expect(cvDataSchema.safeParse(dupExp).success).toBe(false);

    // BUG-05-04: cross-category skill deduplication
    const crossCat = normalizeCvData(
      makeSampleCvData({
        skills: {
          languages: ["Docker", "TypeScript"],
          frameworks: ["docker", "Next.js"],
          devopsAndDb: ["DOCKER", "PostgreSQL"],
        },
      })
    );
    const flatSkills = [
      ...crossCat.skills.languages,
      ...crossCat.skills.frameworks,
      ...crossCat.skills.devopsAndDb,
    ].map((s) => s.toLowerCase());
    expect(new Set(flatSkills).size).toBe(flatSkills.length);

    // BUG-05-05: malformed email & non-HTTP(S) URLs rejected, empty strings allowed
    const badEmail = makeSampleCvData();
    badEmail.header.email = "not-an-email";
    expect(cvDataSchema.safeParse(badEmail).success).toBe(false);

    const badGithub = makeSampleCvData();
    badGithub.header.githubUrl = "javascript:alert(1)";
    expect(cvDataSchema.safeParse(badGithub).success).toBe(false);

    const badRepoUrl = makeSampleCvData();
    badRepoUrl.projects[0]!.repoUrl = "ftp://example.com/repo";
    expect(cvDataSchema.safeParse(badRepoUrl).success).toBe(false);

    const emptyContacts = makeSampleCvData();
    emptyContacts.header.email = "";
    emptyContacts.header.githubUrl = "";
    emptyContacts.header.linkedinUrl = "";
    emptyContacts.projects[0]!.repoUrl = "";
    expect(cvDataSchema.safeParse(emptyContacts).success).toBe(true);
  });
});

describe("portfolio.service: DB hydration, edit preservation, resetFromAi & publish transitions", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("auto-hydrates empty portfolio cvDataJson from latest COMPLETED analyses without overwriting saved user edits", async () => {
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: {},
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([
      {
        id: "repo_1",
        name: "gitfolio-ai",
        fullName: "nth236/gitfolio-ai",
        htmlUrl: "https://github.com/nth236/gitfolio-ai",
        primaryLanguage: "TypeScript",
        relevanceScore: 92,
        pushedAt: FIXED_NOW,
        analyses: [
          {
            providerUsed: "GEMINI",
            resultJson: makeValidAnalysisResult(),
          },
        ],
      },
      {
        id: "repo_2",
        name: "unanalyzed-repo",
        fullName: "nth236/unanalyzed-repo",
        htmlUrl: "https://github.com/nth236/unanalyzed-repo",
        primaryLanguage: "Go",
        relevanceScore: 50,
        pushedAt: FIXED_NOW,
        analyses: [],
      },
    ]);

    const hydrated = await getOrHydrateUserPortfolio("user_1");
    expect(hydrated.isAutoHydrated).toBe(true);
    expect(hydrated.analyzedRepoCount).toBe(1);
    expect(hydrated.cvData.projects).toHaveLength(1);
    expect(hydrated.cvData.projects[0]?.title).toBe("GitFolio AI");
    expect(hydrated.cvData.skills.languages).toContain("TypeScript");

    // Subsequent load with valid saved user edits MUST preserve user edits verbatim
    const savedCv = makeSampleCvData({
      header: {
        fullName: "Custom Edited Name",
        headline: "Custom Headline",
        email: "custom@example.com",
        githubUrl: "https://github.com/nth236",
        linkedinUrl: "",
      },
    });
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);

    const loaded = await getOrHydrateUserPortfolio("user_1");
    expect(loaded.isAutoHydrated).toBe(false);
    expect(loaded.cvData.header.fullName).toBe("Custom Edited Name");
    expect(loaded.cvData.projects).toHaveLength(2);
  });

  it("creates missing default DRAFT portfolio (handling P2002 slug collision) and throws 404 when user is missing", async () => {
    userFindUniqueMock.mockResolvedValueOnce(null);
    await expect(getOrHydrateUserPortfolio("missing_user")).rejects.toBeInstanceOf(
      PortfolioUserNotFoundError
    );

    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_new_1234",
      username: "takenname",
      displayName: "New Dev",
      email: null,
      headline: null,
      socialLinksJson: {},
    });
    // First findUnique -> null; create -> P2002 slug clash; second findUnique -> null; fallback create -> ok
    portfolioFindUniqueMock.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    portfolioCreateMock
      .mockRejectedValueOnce(Object.assign(new Error("Unique constraint"), { code: "P2002" }))
      .mockResolvedValueOnce({
        id: "port_new",
        userId: "user_new_1234",
        slug: "takenname-1234",
        theme: "MINIMAL_LIGHT",
        status: "DRAFT",
        cvDataJson: {},
        publishedAt: null,
        updatedAt: FIXED_NOW,
      });
    repositoryFindManyMock.mockResolvedValueOnce([]);

    const result = await getOrHydrateUserPortfolio("user_new_1234");
    expect(result.portfolio.slug).toBe("takenname-1234");
    expect(result.portfolio.status).toBe("DRAFT");
    expect(result.isAutoHydrated).toBe(true);
  });

  it("persists reordered projects, visibility toggles, resetFromAi (preserving education/experience), and DRAFT <-> PUBLISHED publishedAt transitions", async () => {
    const savedCv = makeSampleCvData();
    const reorderedCv: CvData = {
      ...savedCv,
      projects: [
        { ...savedCv.projects[1]!, order: 0, visible: true },
        { ...savedCv.projects[0]!, order: 1, visible: false },
      ],
    };

    // 1. Update with reordered projects + publish -> sets publishedAt
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
      cvDataJson: reorderedCv,
      publishedAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });

    const published = await updateUserPortfolio(
      "user_1",
      { theme: "DEVELOPER_DARK", status: "PUBLISHED", cvDataJson: reorderedCv },
      FIXED_NOW
    );
    expect(published.portfolio.status).toBe("PUBLISHED");
    expect(published.portfolio.publishedAt).toBe(FIXED_NOW.toISOString());
    expect(published.cvData.projects[0]?.repositoryId).toBe("repo_2");
    expect(published.cvData.projects[1]?.visible).toBe(false);
    expect(portfolioUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user_1" },
        data: expect.objectContaining({
          theme: "DEVELOPER_DARK",
          status: "PUBLISHED",
          publishedAt: FIXED_NOW,
        }),
      })
    );

    // 2. Unpublish (PUBLISHED -> DRAFT) clears publishedAt to null
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "DEVELOPER_DARK",
      status: "PUBLISHED",
      cvDataJson: reorderedCv,
      publishedAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "DEVELOPER_DARK",
      status: "DRAFT",
      cvDataJson: reorderedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });

    const unpublished = await updateUserPortfolio("user_1", { status: "DRAFT" }, FIXED_NOW);
    expect(unpublished.portfolio.status).toBe("DRAFT");
    expect(unpublished.portfolio.publishedAt).toBeNull();

    // 3. Reject publishing when zero visible projects exist (DIAGRAM.md Diagram 5 Part B)
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: { ...savedCv, projects: [] },
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);

    await expect(
      updateUserPortfolio("user_1", { status: "PUBLISHED" }, FIXED_NOW)
    ).rejects.toBeInstanceOf(PortfolioValidationError);

    // 4. resetFromAi re-aggregates projects/skills while preserving existing education & experience
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([
      {
        id: "repo_fresh",
        name: "fresh-ai-repo",
        fullName: "nth236/fresh-ai-repo",
        htmlUrl: "https://github.com/nth236/fresh-ai-repo",
        primaryLanguage: "Python",
        relevanceScore: 99,
        pushedAt: FIXED_NOW,
        analyses: [
          {
            providerUsed: "GROQ",
            resultJson: makeValidAnalysisResult({
              projectTitle: "Fresh AI Repo",
              techStack: ["Python", "FastAPI", "PostgreSQL"],
            }),
          },
        ],
      },
    ]);
    portfolioUpdateMock.mockImplementationOnce(async ({ data }: { data: { cvDataJson: CvData } }) => ({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: data.cvDataJson,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    }));

    const resetResult = await updateUserPortfolio("user_1", { resetFromAi: true }, FIXED_NOW);
    expect(resetResult.cvData.projects).toHaveLength(1);
    expect(resetResult.cvData.projects[0]?.title).toBe("Fresh AI Repo");
    expect(resetResult.cvData.skills.frameworks).toContain("FastAPI");
    // Education & Experience preserved!
    expect(resetResult.cvData.education).toEqual(savedCv.education);
    expect(resetResult.cvData.experience).toEqual(savedCv.experience);
    expect(resetResult.cvData.header.linkedinUrl).toBe("https://linkedin.com/in/nth236");

    // 5. Reject unowned repositoryId when user owns repositories (BUG-05-03)
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([
      {
        id: "repo_1",
        name: "gitfolio-ai",
        fullName: "nth236/gitfolio-ai",
        htmlUrl: "https://github.com/nth236/gitfolio-ai",
        primaryLanguage: "TypeScript",
        relevanceScore: 90,
        pushedAt: FIXED_NOW,
        analyses: [],
      },
    ]);

    const ghostCv = makeSampleCvData({
      projects: [{ ...savedCv.projects[0]!, repositoryId: "repo_unowned_999" }],
    });
    await expect(
      updateUserPortfolio("user_1", { cvDataJson: ghostCv }, FIXED_NOW)
    ).rejects.toBeInstanceOf(PortfolioValidationError);
  });

  it("enforces ownership when repository.findMany returns [] by allowing existing saved projects while blocking ghost repositoryIds (BUG-05-07)", async () => {
    const savedCv = makeSampleCvData();
    const reorderedExisting: CvData = {
      ...savedCv,
      projects: [
        { ...savedCv.projects[1]!, order: 0 },
        { ...savedCv.projects[0]!, order: 1 },
      ],
    };

    // (a) Editing/reordering existing saved projects succeeds even when repository.findMany returns []
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);
    portfolioUpdateMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: reorderedExisting,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });

    const updated = await updateUserPortfolio(
      "user_1",
      { cvDataJson: reorderedExisting },
      FIXED_NOW
    );
    expect(updated.cvData.projects.map((p) => p.repositoryId)).toEqual(["repo_2", "repo_1"]);
    expect(portfolioUpdateMock).toHaveBeenCalledTimes(1);

    // (b) Injecting a brand-new ghost repositoryId throws PortfolioValidationError and never persists
    portfolioUpdateMock.mockClear();
    userFindUniqueMock.mockResolvedValueOnce({
      id: "user_1",
      username: "nth236",
      displayName: "Nguyen Thanh Hai",
      email: "hai@example.edu",
      headline: "CS Senior",
      socialLinksJson: {},
    });
    portfolioFindUniqueMock.mockResolvedValueOnce({
      id: "port_1",
      userId: "user_1",
      slug: "nth236",
      theme: "MINIMAL_LIGHT",
      status: "DRAFT",
      cvDataJson: savedCv,
      publishedAt: null,
      updatedAt: FIXED_NOW,
    });
    repositoryFindManyMock.mockResolvedValueOnce([]);

    const ghostCv = makeSampleCvData({
      projects: [{ ...savedCv.projects[0]!, repositoryId: "repo_ghost_when_no_repos" }],
    });
    await expect(
      updateUserPortfolio("user_1", { cvDataJson: ghostCv }, FIXED_NOW)
    ).rejects.toBeInstanceOf(PortfolioValidationError);
    expect(portfolioUpdateMock).not.toHaveBeenCalled();
  });
});

