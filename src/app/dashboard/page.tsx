import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listUserRepositories } from "@/services/github.service";
import { RepoDashboardClient } from "@/components/dashboard/RepoDashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const { repositories, lastSyncedAt } = await listUserRepositories(session.user.id, {
    includeForks: false,
  });

  return (
    <RepoDashboardClient
      initialRepositories={repositories}
      initialLastSyncedAt={lastSyncedAt}
      username={session.user.username}
    />
  );
}
