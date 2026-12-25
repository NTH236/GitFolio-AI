import { redirect } from "next/navigation";
import type { PortfolioStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listUserRepositories } from "@/services/github.service";
import { RepoDashboardClient } from "@/components/dashboard/RepoDashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const [{ repositories, lastSyncedAt }, portfolio] = await Promise.all([
    listUserRepositories(session.user.id, {
      includeForks: false,
    }),
    prisma.portfolio
      .findUnique({
        where: { userId: session.user.id },
        select: { status: true },
      })
      .catch(() => null),
  ]);

  const initialPortfolioStatus: PortfolioStatus = portfolio?.status ?? "DRAFT";

  return (
    <RepoDashboardClient
      initialRepositories={repositories}
      initialLastSyncedAt={lastSyncedAt}
      username={session.user.username}
      initialPortfolioStatus={initialPortfolioStatus}
    />
  );
}
