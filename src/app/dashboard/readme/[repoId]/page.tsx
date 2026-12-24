import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ReadmeStudioClient } from "@/components/readme/ReadmeStudioClient";
import {
  ReadmeRepositoryNotFoundError,
  getOrCreateReadmeDraft,
  listUserReadmeRepositories,
} from "@/services/readme.service";

export const dynamic = "force-dynamic";

interface ReadmeStudioRepoPageProps {
  params: Promise<{ repoId: string }>;
}

export default async function ReadmeStudioRepoPage({ params }: ReadmeStudioRepoPageProps) {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const { repoId } = await params;
  const trimmedRepoId = typeof repoId === "string" ? repoId.trim() : "";
  if (!trimmedRepoId) {
    notFound();
  }

  let draftResult;
  try {
    draftResult = await getOrCreateReadmeDraft(session.user.id, trimmedRepoId);
  } catch (error) {
    if (error instanceof ReadmeRepositoryNotFoundError) {
      notFound();
    }
    throw error;
  }

  const repositories = await listUserReadmeRepositories(session.user.id);

  return (
    <ReadmeStudioClient
      repositories={repositories}
      currentRepository={draftResult.repository}
      initialDraft={draftResult.draft}
      sourceAnalysis={draftResult.sourceAnalysis}
      username={session.user.username}
    />
  );
}

