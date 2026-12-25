import Image from "next/image";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { DashboardSidebarNav } from "@/components/dashboard/DashboardSidebarNav";
import {
  SidebarConnectionStatus,
  SidebarSignOutButton,
} from "@/components/dashboard/SidebarAccountMeta";
import { SidebarQuotaIndicator } from "@/components/dashboard/SidebarQuotaIndicator";
import {
  GuardedDashboardLink,
  UnsavedChangesProvider,
} from "@/components/dashboard/UnsavedChangesContext";
import {
  DAILY_AI_ANALYSIS_LIMIT,
  checkDailyAnalysisQuota,
} from "@/services/rate-limit.service";

export const dynamic = "force-dynamic";

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const { username, name, image } = session.user;
  const initials = (name || username).slice(0, 2).toUpperCase();

  let quotaRemaining = DAILY_AI_ANALYSIS_LIMIT;
  let quotaLimit = DAILY_AI_ANALYSIS_LIMIT;
  try {
    const quota = await checkDailyAnalysisQuota(session.user.id);
    quotaRemaining = quota.remaining;
    quotaLimit = quota.limit;
  } catch (error) {
    logger.warn("Unable to load daily analysis quota for sidebar", {
      userId: session.user.id,
      error,
    });
  }

  return (
    <UnsavedChangesProvider>
      <div className="min-h-screen flex flex-col lg:flex-row bg-light-background text-light-on-background">
        {/* Left Sticky Viewport Sidebar (240px on desktop) */}
        <aside className="w-full lg:w-sidebar lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto shrink-0 bg-light-surface border-b lg:border-b-0 lg:border-r border-light-outline flex flex-col justify-between p-lg gap-xl">
          <div className="flex flex-col gap-xl">
            <GuardedDashboardLink href="/dashboard" className="flex items-center gap-sm px-sm">
              <BrandLogo size={32} className="shrink-0" />
              <span className="font-title text-title-md text-light-on-surface whitespace-nowrap">
                GitFolio AI
              </span>
            </GuardedDashboardLink>

            <DashboardSidebarNav />
          </div>

          {/* Language Switcher & Bottom User Card */}
          <div className="flex flex-col gap-sm">
            <div className="flex items-center justify-end">
              <LanguageToggle compact />
            </div>

            <div className="bg-light-background border border-light-outline rounded p-md flex flex-col gap-md">
            <div className="flex items-center justify-between gap-sm">
              <div className="flex items-center gap-sm min-w-0">
                {image ? (
                  <Image
                    src={image}
                    alt={`@${username}`}
                    width={32}
                    height={32}
                    className="w-8 h-8 rounded-full object-cover border border-light-outline shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-light-primary-container text-light-on-primary-container border border-light-outline flex items-center justify-center font-label text-label-sm shrink-0">
                    {initials}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="font-code text-code-sm text-light-on-surface truncate">
                    @{username}
                  </div>
                  <SidebarConnectionStatus />
                </div>
              </div>

              <form action={signOutAction}>
                <SidebarSignOutButton />
              </form>
            </div>

            <SidebarQuotaIndicator
              initialRemaining={quotaRemaining}
              initialLimit={quotaLimit}
            />
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 pb-4xl">{children}</main>
      </div>
    </UnsavedChangesProvider>
  );
}

