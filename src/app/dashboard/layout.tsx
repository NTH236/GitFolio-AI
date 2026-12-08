import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GitBranch, LogOut } from "lucide-react";
import { auth, signOut } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { DashboardSidebarNav } from "@/components/dashboard/DashboardSidebarNav";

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

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-background text-light-on-background">
      {/* Left Fixed Sidebar (240px on desktop) */}
      <aside className="w-full lg:w-sidebar lg:min-h-screen shrink-0 bg-light-surface border-b lg:border-b-0 lg:border-r border-light-outline flex flex-col justify-between p-lg gap-xl">
        <div className="flex flex-col gap-xl">
          <Link href="/dashboard" className="flex items-center gap-sm px-sm">
            <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <GitBranch className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="font-title text-title-md text-light-on-surface">GitFolio AI</span>
          </Link>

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

          <div className="flex flex-col gap-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-muted tabular-nums">
                10 / 10 AI analyses left today
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-light-outline overflow-hidden">
              <div className="h-1.5 rounded-full bg-light-primary w-full" />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 min-w-0 pb-4xl">{children}</main>
    </div>
  );
}

