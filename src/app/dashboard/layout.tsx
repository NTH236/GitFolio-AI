import Image from "next/image";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { auth, signOut } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/button";
import { DashboardSidebarNav } from "@/components/dashboard/DashboardSidebarNav";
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
              <span className="font-title text-title-md text-light-on-surface">GitFolio AI</span>
            </GuardedDashboardLink>

            <DashboardSidebarNav />
          </div>

        {/* Bottom User Card */}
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
                <div className="font-label text-label-sm text-light-on-surface-muted truncate">
                  GitHub Connected
                </div>
              </div>
            </div>

            <form action={signOutAction}>
              <Button
                type="submit"
                variant="icon"
                size="icon"
                aria-label="Sign out"
                title="Sign out"
                className="shrink-0"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </Button>
            </form>
          </div>

          <SidebarQuotaIndicator
            initialRemaining={quotaRemaining}
            initialLimit={quotaLimit}
          />
        </div>
      </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 pb-4xl">{children}</main>
      </div>
    </UnsavedChangesProvider>
  );
}

