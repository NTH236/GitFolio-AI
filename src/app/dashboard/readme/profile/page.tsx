import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ProfileReadmeStudioClient } from "@/components/readme/ProfileReadmeStudioClient";
import {
  ProfileReadmeUserNotFoundError,
  getProfileReadmeStudioData,
} from "@/services/profile-readme.service";
import { listUserReadmeRepositories } from "@/services/readme.service";

export const dynamic = "force-dynamic";

export default async function ProfileReadmeStudioPage() {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  let studioData;
  try {
    studioData = await getProfileReadmeStudioData(session.user.id);
  } catch (error) {
    if (error instanceof ProfileReadmeUserNotFoundError) {
      redirect("/");
    }
    throw error;
  }

  const repositories = await listUserReadmeRepositories(session.user.id);
  const firstRepositoryId = repositories[0]?.id ?? null;

  return (
    <ProfileReadmeStudioClient
      initialDraft={studioData.draft}
      initialSourceSummary={studioData.sourceSummary}
      profile={studioData.profile}
      firstRepositoryId={firstRepositoryId}
      initialAvailableProjects={studioData.availableProjects}
      initialSelectedProjectIds={studioData.selectedProjectIds}
    />
  );
}

