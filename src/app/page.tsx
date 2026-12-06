import { GitBranch } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-xl py-4xl bg-light-background text-light-on-background">
      <div className="max-w-xl w-full bg-light-surface border border-light-outline rounded-lg p-2xl shadow-sm flex flex-col items-start gap-lg">
        <div className="flex items-center gap-sm">
          <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
            <GitBranch className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="font-title text-title-md text-light-on-surface">GitFolio AI</span>
        </div>

        <h1 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface">
          System Foundation Ready
        </h1>

        <p className="font-body text-body-lg text-light-on-surface-muted">
          Core Next.js 15, TypeScript, Tailwind design tokens, Prisma ORM schema, health telemetry,
          and DevOps CI/CD foundation are initialized.
        </p>

        <div className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-success-container text-on-success-container">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-success" aria-hidden="true" />
          <span className="font-label text-label-sm">Bootstrap v0.0.1</span>
        </div>
      </div>
    </main>
  );
}

