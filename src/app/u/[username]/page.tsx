import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeveloperDarkTheme } from "@/components/portfolio/DeveloperDarkTheme";
import { MinimalLightTheme } from "@/components/portfolio/MinimalLightTheme";
import { getPublicPortfolioByUsername } from "@/services/portfolio.service";

export const dynamic = "force-dynamic";

interface PublicPortfolioPageProps {
  params: Promise<{ username: string }>;
}

function buildPublicCanonicalUrl(slug: string): string {
  const path = `/u/${encodeURIComponent(slug)}`;
  const rawBase = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (rawBase && /^https?:\/\//i.test(rawBase)) {
    return `${rawBase}${path}`;
  }
  return path;
}

export async function generateMetadata({
  params,
}: PublicPortfolioPageProps): Promise<Metadata> {
  const { username } = await params;
  const data = await getPublicPortfolioByUsername(username);

  if (!data) {
    return {
      title: "Portfolio Not Found — GitFolio AI",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const { viewModel } = data;
  const title = `${viewModel.displayName} — Developer Portfolio | GitFolio AI`;
  const description =
    viewModel.bio ||
    viewModel.headline ||
    `Verified GitHub developer portfolio for @${viewModel.username} powered by GitFolio AI.`;
  const url = buildPublicCanonicalUrl(data.slug);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "profile",
      url,
      ...(viewModel.avatarUrl
        ? {
            images: [
              {
                url: viewModel.avatarUrl,
                alt: viewModel.displayName,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export default async function PublicPortfolioPage({
  params,
}: PublicPortfolioPageProps) {
  const { username } = await params;
  const data = await getPublicPortfolioByUsername(username);

  if (!data) {
    notFound();
  }

  if (data.theme === "DEVELOPER_DARK") {
    return <DeveloperDarkTheme portfolio={data.viewModel} />;
  }

  return <MinimalLightTheme portfolio={data.viewModel} />;
}

