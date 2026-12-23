import Image from "next/image";
import { Download, ExternalLink, Link2, Mail } from "lucide-react";
import { GithubMark } from "@/components/ui/GithubMark";
import {
  getDisplayInitials,
  sanitizePublicAvatarUrl,
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
  type PublicPortfolioViewModel,
} from "@/components/portfolio/portfolio-view";

export interface PortfolioThemeProps {
  portfolio: PublicPortfolioViewModel;
  embedded?: boolean;
  forceSingleColumn?: boolean;
}

export function MinimalLightTheme({
  portfolio,
  embedded = false,
  forceSingleColumn = false,
}: PortfolioThemeProps) {
  const safeAvatarUrl = sanitizePublicAvatarUrl(portfolio.avatarUrl);
  const safeGithubUrl = sanitizePublicHttpUrl(portfolio.githubUrl);
  const safeLinkedinUrl = sanitizePublicHttpUrl(portfolio.linkedinUrl);
  const safeEmail = sanitizePublicEmail(portfolio.email);
  const initials = getDisplayInitials(portfolio.displayName, portfolio.username);
  const skillBuckets = [
    { label: "Programming Languages", items: portfolio.skills.languages },
    { label: "Frameworks & Libraries", items: portfolio.skills.frameworks },
    { label: "Databases, Infrastructure & Tools", items: portfolio.skills.devopsAndDb },
  ].filter((bucket) => bucket.items.length > 0);

  const headerLayoutClass = forceSingleColumn
    ? "flex flex-col justify-between gap-lg pb-xl border-b border-light-outline"
    : "flex flex-col md:flex-row md:items-center justify-between gap-xl pb-2xl border-b border-light-outline";

  const identityRowClass = forceSingleColumn
    ? "flex flex-col items-start gap-md min-w-0"
    : "flex flex-col sm:flex-row items-start sm:items-center gap-xl min-w-0";

  const projectsGridClass = forceSingleColumn
    ? "grid grid-cols-1 gap-lg items-stretch"
    : "grid grid-cols-1 md:grid-cols-2 gap-lg items-stretch";

  return (
    <div
      data-portfolio-theme="minimal-light"
      className={`bg-light-surface text-light-on-surface font-body antialiased overflow-x-hidden flex flex-col ${
        embedded ? "rounded-lg w-full" : "min-h-screen"
      }`}
    >
      <main
        className={`flex-1 w-full mx-auto flex flex-col ${
          embedded
            ? forceSingleColumn
              ? "px-lg py-xl gap-xl"
              : "max-w-[960px] px-lg sm:px-xl py-2xl gap-2xl"
            : "max-w-[960px] px-lg sm:px-xl py-3xl sm:py-4xl gap-2xl sm:gap-3xl"
        }`}
      >
        {/* 1. Header / Hero Profile */}
        <header className={headerLayoutClass}>
          <div className={identityRowClass}>
            {safeAvatarUrl ? (
              <Image
                src={safeAvatarUrl}
                alt={portfolio.displayName}
                width={88}
                height={88}
                unoptimized
                className="w-[72px] h-[72px] sm:w-[88px] sm:h-[88px] rounded-full object-cover border border-light-outline shrink-0"
              />
            ) : (
              <span
                aria-hidden="true"
                className="w-[72px] h-[72px] sm:w-[88px] sm:h-[88px] rounded-full bg-light-primary-container text-light-on-primary-container border border-light-outline flex items-center justify-center font-headline text-headline-lg shrink-0"
              >
                {initials}
              </span>
            )}

            <div className="flex flex-col gap-xs min-w-0">
              <h1 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface break-words">
                {portfolio.displayName}
              </h1>
              {portfolio.headline ? (
                <p className="font-title text-title-md text-light-primary break-words">
                  {portfolio.headline}
                </p>
              ) : null}
              {portfolio.bio ? (
                <p className="font-body text-body-md text-light-on-surface-muted max-w-prose break-words">
                  {portfolio.bio}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-sm shrink-0">
            {safeGithubUrl ? (
              <a
                href={safeGithubUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub profile"
                title={safeGithubUrl}
                className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-light-background border border-light-outline text-light-on-surface hover:bg-light-surface-subtle hover:border-light-primary transition-colors duration-state-change font-label text-label-sm"
              >
                <GithubMark className="w-4 h-4 shrink-0" />
                <span>GitHub</span>
              </a>
            ) : null}
            {safeLinkedinUrl ? (
              <a
                href={safeLinkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn profile"
                title={safeLinkedinUrl}
                className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-light-background border border-light-outline text-light-on-surface hover:bg-light-surface-subtle hover:border-light-primary transition-colors duration-state-change font-label text-label-sm"
              >
                <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>LinkedIn</span>
              </a>
            ) : null}
            {safeEmail ? (
              <a
                href={`mailto:${safeEmail}`}
                aria-label="Send email"
                title={safeEmail}
                className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-light-background border border-light-outline text-light-on-surface hover:bg-light-surface-subtle hover:border-light-primary transition-colors duration-state-change font-label text-label-sm"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Email</span>
              </a>
            ) : null}
            {portfolio.showCvDownload ? (
              <a
                href={portfolio.cvPdfUrl}
                className="inline-flex items-center gap-sm px-lg py-sm rounded bg-light-secondary text-light-on-secondary hover:opacity-90 font-label text-label-lg transition-opacity duration-state-change"
              >
                <Download className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span>Download CV (PDF)</span>
              </a>
            ) : null}
          </div>
        </header>

        {/* 2. Verified Tech Stack Bar */}
        {skillBuckets.length > 0 ? (
          <section aria-label="Verified Tech Stack" className="flex flex-col gap-md min-w-0">
            <span className="font-label text-label-sm text-light-on-surface-muted uppercase tracking-wider">
              Verified from GitHub Repositories
            </span>
            <div className="flex flex-col gap-md">
              {skillBuckets.map((bucket) => (
                <div key={bucket.label} className="flex flex-col gap-xs min-w-0">
                  <span className="font-label text-label-sm text-light-on-surface-muted">
                    {bucket.label}
                  </span>
                  <div className="flex flex-wrap gap-sm">
                    {bucket.items.map((skill) => (
                      <span
                        key={`${bucket.label}-${skill}`}
                        className="font-code text-code-md px-md py-xs rounded-xs bg-light-background border border-light-outline text-light-on-surface break-words"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 3. Featured Projects Grid */}
        <section aria-label="Featured Projects" className="flex flex-col gap-lg min-w-0">
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Featured Projects
          </h2>

          {portfolio.projects.length === 0 ? (
            <div className="bg-light-background border border-light-outline rounded p-xl text-center">
              <p className="font-body text-body-md text-light-on-surface-muted">
                No featured repositories selected yet.
              </p>
            </div>
          ) : (
            <div className={projectsGridClass}>
              {portfolio.projects.map((project) => {
                const safeRepoUrl = sanitizePublicHttpUrl(project.repoUrl);
                const metaLabel = project.primaryLanguage
                  ? `${project.primaryLanguage} · ★ ${project.stars}`
                  : `★ ${project.stars}`;

                return (
                  <article
                    key={project.repositoryId}
                    className="bg-light-background border border-light-outline rounded p-lg sm:p-xl flex flex-col justify-between gap-lg h-full min-w-0"
                  >
                    <div className="flex flex-col gap-md min-w-0">
                      <header className="flex items-start justify-between gap-sm min-w-0">
                        <h3 className="font-title text-title-md text-light-on-surface break-words min-w-0">
                          {project.title}
                        </h3>
                        <span className="font-code text-code-sm text-light-on-surface-muted shrink-0 tabular-nums">
                          {metaLabel}
                        </span>
                      </header>

                      {project.summary ? (
                        <p className="font-body text-body-md text-light-on-surface-muted break-words">
                          {project.summary}
                        </p>
                      ) : null}

                      {project.highlights.length > 0 ? (
                        <ul className="list-disc pl-lg font-body text-body-md text-light-on-surface flex flex-col gap-xs break-words">
                          {project.highlights.map((bullet, idx) => (
                            <li key={`${project.repositoryId}-h-${idx}`}>{bullet}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>

                    <footer className="flex flex-wrap items-center justify-between gap-md pt-md border-t border-light-outline min-w-0">
                      <div className="flex flex-wrap gap-xs min-w-0">
                        {project.techStack.map((tech) => (
                          <span
                            key={`${project.repositoryId}-${tech}`}
                            className="font-code text-code-sm px-sm py-xs rounded-xs bg-light-surface border border-light-outline text-light-on-surface break-words"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>

                      {safeRepoUrl ? (
                        <a
                          href={safeRepoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-xs font-label text-label-sm text-light-primary hover:underline shrink-0"
                        >
                          <span>View on GitHub</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : null}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* 4. Minimal Footer */}
      <footer className="border-t border-light-outline py-xl">
        <div className="max-w-[960px] mx-auto px-lg sm:px-xl flex flex-wrap items-center justify-between gap-sm">
          <span className="font-label text-label-sm text-light-on-surface-muted">
            Generated &amp; verified via GitFolio AI
          </span>
          <span className="px-sm py-xs rounded-full bg-light-primary-container text-light-on-primary-container font-code text-code-sm">
            minimal-light
          </span>
        </div>
      </footer>
    </div>
  );
}

