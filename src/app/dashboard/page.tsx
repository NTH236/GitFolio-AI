import { redirect } from "next/navigation";
import { CheckCircle2, FolderGit2, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id || !session.user.username) {
    redirect("/");
  }

  const { username, name } = session.user;

  return (
    <div className="max-w-6xl mx-auto px-lg sm:px-xl py-2xl flex flex-col gap-xl">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Welcome back, @{username}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-muted">
            {name ? `Signed in as ${name}. ` : ""}
            Your GitHub OAuth session and draft portfolio workspace are ready.
          </p>
        </div>

        <Badge variant="success">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>GitHub Connected</span>
        </Badge>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-lg">
        <Card className="flex flex-col gap-md">
          <CardHeader>
            <div className="w-9 h-9 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center mb-xs">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <CardTitle>Authentication &amp; Draft Portfolio Active</CardTitle>
            <CardDescription>
              Your profile has been synced with PostgreSQL and a private{" "}
              <span className="font-code text-code-sm text-light-on-surface">DRAFT</span> portfolio
              record was provisioned for{" "}
              <span className="font-code text-code-sm text-light-on-surface">/u/{username}</span>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-xs">
              <Badge variant="primary">HTTP-only Session</Badge>
              <Badge variant="neutral">Theme: Minimal Light</Badge>
              <Badge variant="neutral">Status: DRAFT</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-md">
          <CardHeader>
            <div className="w-9 h-9 rounded bg-light-surface-subtle text-light-on-surface-muted flex items-center justify-center mb-xs">
              <FolderGit2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <CardTitle>Repository Discovery Coming Next</CardTitle>
            <CardDescription>
              GitHub public repository synchronization, fork filtering, and relevance ranking will
              be enabled in the next milestone (TASK-02).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <span className="font-code text-code-sm text-light-on-surface-muted">
              Next up: FR-02 Octokit Repository Sync
            </span>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

