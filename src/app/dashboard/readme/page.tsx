import Link from "next/link";
import { redirect } from "next/navigation";
import { FolderOpen, Terminal, UserRound } from "lucide-react";
import { auth } from "@/lib/auth";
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

  return (
    <div className="p-lg sm:p-2xl max-w-2xl mx-auto">
      <div className="bg-light-surface border border-light-outline rounded-lg p-2xl flex flex-col items-center text-center gap-lg">
        <span className="w-12 h-12 rounded-lg bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
          <Terminal className="w-6 h-6" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-md text-light-on-surface">
            README Studio
          </h1>
          <p className="font-body text-body-md text-light-on-surface-muted">
            Sync and analyze at least one public GitHub repository first so GitFolio AI can
            generate a polished, grounded GitHub-Flavored Markdown README.md for you.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-sm">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-sm px-lg py-sm rounded bg-light-primary text-light-on-primary hover:bg-indigo-hover font-label text-label-lg transition-colors duration-state-change"
          >
            <FolderOpen className="w-4 h-4" aria-hidden="true" />
            <span>Sync &amp; Analyze Repositories</span>
          </Link>
          <Link
            href="/dashboard/readme/profile"
            className="inline-flex items-center gap-sm px-lg py-sm rounded bg-light-background text-light-on-surface border border-light-outline hover:border-light-primary font-label text-label-lg transition-colors duration-state-change"
          >
            <UserRound className="w-4 h-4" aria-hidden="true" />
            <span>Create Profile README</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

