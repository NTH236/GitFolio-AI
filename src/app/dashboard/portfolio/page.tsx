import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getOrHydrateUserPortfolio } from "@/services/portfolio.service";
import { PortfolioEditorClient } from "@/components/portfolio/PortfolioEditorClient";

export const dynamic = "force-dynamic";

export default async function PortfolioEditorPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  const { portfolio, cvData, analyzedRepoCount, profile, projectRepoMeta } =
    await getOrHydrateUserPortfolio(session.user.id);

  const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";

  return (
    <PortfolioEditorClient
      initialPortfolio={portfolio}
      initialCvData={cvData}
      initialProfile={profile}
      projectRepoMeta={projectRepoMeta}
      analyzedRepoCount={analyzedRepoCount}
      appBaseUrl={appBaseUrl}
    />
  );
}

