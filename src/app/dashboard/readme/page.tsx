import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ReadmeEmptyStateClient } from "@/components/readme/ReadmeEmptyStateClient";
import { listUserReadmeRepositories } from "@/services/readme.service";

export const dynamic = "force-dynamic";

export default async function ReadmeStudioIndexPage() {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const repositories = await listUserReadmeRepositories(session.user.id);
  if (repositories.length > 0) {
    redirect(`/dashboard/readme/${encodeURIComponent(repositories[0]!.id)}`);
  }

  return <ReadmeEmptyStateClient />;
}
