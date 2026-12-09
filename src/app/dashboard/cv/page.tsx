import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { getOrHydrateUserPortfolio } from "@/services/portfolio.service";

export const dynamic = "force-dynamic";

export default async function CvBuilderPage() {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const { cvData, analyzedRepoCount } = await getOrHydrateUserPortfolio(session.user.id);

  return (
    <CvBuilderClient
      initialCvData={cvData}
      initialAnalyzedRepoCount={analyzedRepoCount}
      username={session.user.username}
    />
  );
}

