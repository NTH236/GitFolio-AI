import { analysisResultSchema, type AnalysisResult } from "@/agent/schemas";
import { prisma } from "@/lib/prisma";
import {
  evaluateReadmeCompleteness,
  readmeUpdateInputSchema,
  renderPolishedReadmeMarkdown,
  type ReadmeCompleteness,
  type ReadmeDraftResult,
  type ReadmeRepositorySummary,
  type ReadmeSourceAnalysisSummary,
  type ReadmeUpdateInput,
  type SerializedReadmeDraft,
} from "@/services/readme-template";

export * from "@/services/readme-template";

export class ReadmeRepositoryNotFoundError extends Error {
  readonly statusCode = 404;

  constructor(repositoryId: string) {
    super(`Repository not found (${repositoryId}).`);
    this.name = "ReadmeRepositoryNotFoundError";
  }
}

export class ReadmeValidationError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "ReadmeValidationError";
  }
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function serializeDraft(row: {
  id: string;
  repositoryId: string;
  userId: string;
  sourceAnalysisId: string | null;
  markdownContent: string;
  updatedAt: Date;
}): SerializedReadmeDraft {
  return {
    id: row.id,
    repositoryId: row.repositoryId,
    userId: row.userId,
    sourceAnalysisId: row.sourceAnalysisId,
    markdownContent: row.markdownContent,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listUserReadmeRepositories(
  userId: string
): Promise<ReadmeRepositorySummary[]> {
  const rows = await prisma.repository.findMany({
    where: { userId },
    orderBy: [{ relevanceScore: "desc" }, { pushedAt: "desc" }],
    include: {
      analyses: {
        where: { status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          providerUsed: true,
        },
      },
      readmeDrafts: {
        where: { userId },
        take: 1,
        select: {
          id: true,
        },
      },
    },
  });

  const mapped = rows.map((repo) => {
    const latestAnalysis = repo.analyses[0] ?? null;
    return {
      id: repo.id,
      name: repo.name,
      fullName: repo.fullName,
      htmlUrl: repo.htmlUrl,
      defaultBranch: repo.defaultBranch,
      description: repo.description,
      primaryLanguage: repo.primaryLanguage,
      hasAnalysis: latestAnalysis !== null,
      providerUsed: latestAnalysis?.providerUsed ?? null,
      hasSavedDraft: repo.readmeDrafts.length > 0,
      _relevanceScore: repo.relevanceScore,
      _pushedAtMs: repo.pushedAt.getTime(),
    };
  });

  mapped.sort((a, b) => {
    if (a.hasAnalysis !== b.hasAnalysis) {
      return a.hasAnalysis ? -1 : 1;
    }
    if (b._relevanceScore !== a._relevanceScore) {
      return b._relevanceScore - a._relevanceScore;
    }
    return b._pushedAtMs - a._pushedAtMs;
  });

  return mapped.map((item) => ({
    id: item.id,
    name: item.name,
    fullName: item.fullName,
    htmlUrl: item.htmlUrl,
    defaultBranch: item.defaultBranch,
    description: item.description,
    primaryLanguage: item.primaryLanguage,
    hasAnalysis: item.hasAnalysis,
    providerUsed: item.providerUsed,
    hasSavedDraft: item.hasSavedDraft,
  }));
}

async function loadOwnedRepoWithLatestAnalysis(userId: string, repositoryId: string) {
  const repo = await prisma.repository.findFirst({
    where: {
      id: repositoryId,
      userId,
    },
    include: {
      analyses: {
        where: { status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          providerUsed: true,
          commitSha: true,
          resultJson: true,
          createdAt: true,
        },
      },
    },
  });

  if (!repo) {
    throw new ReadmeRepositoryNotFoundError(repositoryId);
  }

  const latestRow = repo.analyses[0] ?? null;
  let parsedAnalysis: AnalysisResult | null = null;
  let sourceAnalysis: ReadmeSourceAnalysisSummary | null = null;

  if (latestRow) {
    const parsed = analysisResultSchema.safeParse(latestRow.resultJson);
    if (parsed.success) {
      parsedAnalysis = parsed.data;
      sourceAnalysis = {
        id: latestRow.id,
        providerUsed: latestRow.providerUsed,
        commitSha: latestRow.commitSha,
        evidenceFiles: parsed.data.evidenceFiles,
        confidenceScore: parsed.data.confidenceScore,
        createdAt: latestRow.createdAt.toISOString(),
      };
    }
  }

  return {
    repo: {
      id: repo.id,
      name: repo.name,
      fullName: repo.fullName,
      htmlUrl: repo.htmlUrl,
      defaultBranch: repo.defaultBranch,
      description: repo.description,
      primaryLanguage: repo.primaryLanguage,
    },
    parsedAnalysis,
    sourceAnalysis,
  };
}

export async function getOrCreateReadmeDraft(
  userId: string,
  repositoryId: string
): Promise<ReadmeDraftResult> {
  const { repo, parsedAnalysis, sourceAnalysis } = await loadOwnedRepoWithLatestAnalysis(
    userId,
    repositoryId
  );

  const existing = await prisma.readmeDraft.findUnique({
    where: {
      userId_repositoryId: {
        userId,
        repositoryId: repo.id,
      },
    },
  });

  if (existing && existing.markdownContent.trim().length > 0) {
    const serialized = serializeDraft(existing);
    return {
      draft: serialized,
      repository: repo,
      sourceAnalysis,
      completeness: evaluateReadmeCompleteness(serialized.markdownContent),
    };
  }

  const generatedMarkdown = renderPolishedReadmeMarkdown({
    repository: repo,
    analysis: parsedAnalysis,
  });

  let savedRow;
  if (existing) {
    savedRow = await prisma.readmeDraft.update({
      where: {
        userId_repositoryId: {
          userId,
          repositoryId: repo.id,
        },
      },
      data: {
        markdownContent: generatedMarkdown,
        sourceAnalysisId: sourceAnalysis?.id ?? null,
      },
    });
  } else {
    try {
      savedRow = await prisma.readmeDraft.create({
        data: {
          userId,
          repositoryId: repo.id,
          sourceAnalysisId: sourceAnalysis?.id ?? null,
          markdownContent: generatedMarkdown,
        },
      });
    } catch (error) {
      if (!isPrismaUniqueConstraintError(error)) {
        throw error;
      }
      const winner = await prisma.readmeDraft.findUnique({
        where: {
          userId_repositoryId: {
            userId,
            repositoryId: repo.id,
          },
        },
      });
      if (!winner) {
        throw error;
      }
      savedRow = winner;
    }
  }

  const serialized = serializeDraft(savedRow);
  return {
    draft: serialized,
    repository: repo,
    sourceAnalysis,
    completeness: evaluateReadmeCompleteness(serialized.markdownContent),
  };
}

export async function updateReadmeDraft(
  userId: string,
  repositoryId: string,
  input: ReadmeUpdateInput
): Promise<{ draft: SerializedReadmeDraft; completeness: ReadmeCompleteness }> {
  const parsedInput = readmeUpdateInputSchema.safeParse(input);
  if (!parsedInput.success) {
    throw new ReadmeValidationError(
      parsedInput.error.issues[0]?.message ?? "Invalid README update payload."
    );
  }

  const { repo, parsedAnalysis, sourceAnalysis } = await loadOwnedRepoWithLatestAnalysis(
    userId,
    repositoryId
  );

  let nextMarkdown: string;
  let updateSourceAnalysisId: string | null | undefined;

  if ("regenerate" in parsedInput.data) {
    nextMarkdown = renderPolishedReadmeMarkdown({
      repository: repo,
      analysis: parsedAnalysis,
    });
    updateSourceAnalysisId = sourceAnalysis?.id ?? null;
  } else {
    nextMarkdown = parsedInput.data.markdownContent;
    updateSourceAnalysisId = undefined;
  }

  const saved = await prisma.readmeDraft.upsert({
    where: {
      userId_repositoryId: {
        userId,
        repositoryId: repo.id,
      },
    },
    create: {
      userId,
      repositoryId: repo.id,
      sourceAnalysisId: sourceAnalysis?.id ?? null,
      markdownContent: nextMarkdown,
    },
    update:
      updateSourceAnalysisId !== undefined
        ? {
            markdownContent: nextMarkdown,
            sourceAnalysisId: updateSourceAnalysisId,
          }
        : {
            markdownContent: nextMarkdown,
          },
  });

  const serialized = serializeDraft(saved);
  return {
    draft: serialized,
    completeness: evaluateReadmeCompleteness(serialized.markdownContent),
  };
}
