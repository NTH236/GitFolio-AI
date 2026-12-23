import Image from "next/image";
import { Download, ExternalLink, Link2, Mail } from "lucide-react";
import { GithubMark } from "@/components/ui/GithubMark";
import {
  getDisplayInitials,
  sanitizePublicAvatarUrl,
  sanitizePublicEmail,
  sanitizePublicHttpUrl,
} from "@/components/portfolio/portfolio-view";
import type { PortfolioThemeProps } from "@/components/portfolio/MinimalLightTheme";

export function DeveloperDarkTheme({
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
  ];
  const hasAnySkills = skillBuckets.some((bucket) => bucket.items.length > 0);

  const heroCardClass = forceSingleColumn
    ? "bg-dark-surface border border-dark-outline rounded-lg p-lg flex flex-col justify-between gap-lg"
    : "bg-dark-surface border border-dark-outline rounded-lg p-xl sm:p-2xl flex flex-col md:flex-row md:items-center justify-between gap-xl";

  const identityRowClass = forceSingleColumn
    ? "flex flex-col items-start gap-md min-w-0"
    : "flex flex-col sm:flex-row items-start sm:items-center gap-xl min-w-0";

  const matrixGridClass = forceSingleColumn
    ? "grid grid-cols-1 gap-md"
    : "grid grid-cols-1 md:grid-cols-3 gap-lg";

  const projectsGridClass = forceSingleColumn
    ? "grid grid-cols-1 gap-lg items-stretch"
    : "grid grid-cols-1 md:grid-cols-2 gap-lg items-stretch";

  return (
    <div
      data-portfolio-theme="developer-dark"
      className={`bg-dark-background text-dark-on-background font-body antialiased overflow-x-hidden flex flex-col ${
        embedded ? "rounded-lg w-full" : "min-h-screen"
      }`}
    >
      {/* 1. Clean Top Header Bar (right-aligned Download CV CTA only) */}
      {portfolio.showCvDownload ? (
        <header className="border-b border-dark-outline bg-dark-background">
          <div className="max-w-[1000px] mx-auto px-lg sm:px-xl min-h-16 py-sm flex flex-wrap items-center justify-end gap-md">
            <a
              href={portfolio.cvPdfUrl}
              className="inline-flex items-center gap-sm px-md sm:px-lg py-sm rounded border border-electric-indigo text-dark-on-surface hover:bg-dark-surface transition-colors duration-state-change font-label text-label-lg shrink-0"
            >
              <Download className="w-[18px] h-[18px] text-dark-secondary shrink-0" aria-hidden="true" />
              <span>Download CV (PDF)</span>
            </a>
          </div>
        </header>
      ) : null}

      <main
        className={`flex-1 w-full mx-auto flex flex-col ${
          embedded
            ? forceSingleColumn
              ? "px-lg py-xl gap-xl"
              : "max-w-[1000px] px-lg sm:px-xl py-2xl gap-2xl"
            : "max-w-[1000px] px-lg sm:px-xl py-2xl sm:py-3xl gap-2xl sm:gap-3xl"
        }`}
      >
        {/* 2. Hero Identity Card */}
        <section aria-label="Developer Identity" className={heroCardClass}>
          <div className={identityRowClass}>
            {safeAvatarUrl ? (
              <Image
                src={safeAvatarUrl}
                alt={portfolio.displayName}
                width={80}
                height={80}
                unoptimized
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover ring-2 ring-electric-indigo shrink-0"
              />
            ) : (
              <span
                aria-hidden="true"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-dark-primary-container text-dark-on-primary-container ring-2 ring-electric-indigo flex items-center justify-center font-headline text-headline-lg shrink-0"
              >
                {initials}
              </span>
            )}

            <div className="flex flex-col gap-xs min-w-0">
              <div className="flex flex-wrap items-center gap-sm sm:gap-md min-w-0">
                <h1 className="font-display text-display-md-mobile md:text-display-md text-dark-on-surface break-words">
                  {portfolio.displayName}
                </h1>
                <span className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-dark-surface-subtle border border-dark-outline-strong font-label text-label-sm text-dark-on-surface">
                  <span className="w-2 h-2 rounded-full bg-emerald-success shrink-0" aria-hidden="true" />
                  <span>Open to Internship / Fresher Roles</span>
                </span>
              </div>

              {portfolio.headline ? (
                <p className="font-code text-code-md text-dark-secondary break-words">
                  &gt; {portfolio.headline}
                </p>
              ) : null}
              {portfolio.bio ? (
                <p className="font-body text-body-md text-dark-on-surface-muted max-w-prose break-words">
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
                aria-label="GitHub"
                title={safeGithubUrl}
                className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-dark-background border border-dark-outline text-dark-on-surface hover:border-electric-indigo transition-colors duration-state-change font-label text-label-sm"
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
                aria-label="LinkedIn"
                title={safeLinkedinUrl}
                className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-dark-background border border-dark-outline text-dark-on-surface hover:border-electric-indigo transition-colors duration-state-change font-label text-label-sm"
              >
                <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>LinkedIn</span>
              </a>
            ) : null}
            {safeEmail ? (
              <a
                href={`mailto:${safeEmail}`}
                aria-label="Email"
                title={safeEmail}
                className="inline-flex items-center gap-xs px-md py-sm rounded-full bg-dark-background border border-dark-outline text-dark-on-surface hover:border-electric-indigo transition-colors duration-state-change font-label text-label-sm"
              >
                <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Email</span>
              </a>
            ) : null}
          </div>
        </section>

        {/* 3. Verified Tech Stack Matrix */}
        {hasAnySkills ? (
          <section aria-label="Verified Tech Stack" className="flex flex-col gap-md min-w-0">
            <h2 className="font-headline text-headline-md text-dark-on-surface">
              Verified Tech Stack Matrix
            </h2>
            <div className={matrixGridClass}>
              {skillBuckets.map((bucket) => (
                <div
                  key={bucket.label}
                  className="bg-dark-surface border border-dark-outline rounded p-lg flex flex-col gap-md min-w-0"
                >
                  <span className="font-code text-code-sm text-dark-secondary uppercase">
                    {bucket.label}
                  </span>
                  {bucket.items.length > 0 ? (
                    <div className="flex flex-wrap gap-xs">
                      {bucket.items.map((skill) => (
                        <span
                          key={`${bucket.label}-${skill}`}
                          className="font-code text-code-sm px-sm py-xs rounded-xs bg-dark-background border border-dark-outline text-dark-on-surface break-words"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="font-code text-code-sm text-dark-on-surface-muted">—</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 4. Featured Projects Showcase */}
        <section aria-label="Featured Projects" className="flex flex-col gap-lg min-w-0">
          <h2 className="font-headline text-headline-md text-dark-on-surface">
            Featured Projects Showcase
          </h2>

          {portfolio.projects.length === 0 ? (
            <div className="bg-dark-surface border border-dark-outline rounded p-xl text-center">
              <p className="font-body text-body-md text-dark-on-surface-muted">
                No featured repositories selected yet.
              </p>
            </div>
          ) : (
            <div className={projectsGridClass}>
              {portfolio.projects.map((project) => {
                const safeRepoUrl = sanitizePublicHttpUrl(project.repoUrl);
                return (
                  <article
                    key={project.repositoryId}
                    className="bg-dark-surface border border-dark-outline hover:border-electric-indigo rounded p-lg sm:p-xl flex flex-col justify-between gap-lg transition-colors duration-state-change h-full min-w-0"
                  >
                    <div className="flex flex-col gap-md min-w-0">
                      <header className="flex items-start justify-between gap-sm min-w-0">
                        <div className="min-w-0">
                          <h3 className="font-code text-code-md text-dark-on-surface break-words">
                            {project.fullName || project.title}
                          </h3>
                          {project.title &&
                          project.fullName &&
                          project.title.toLowerCase() !== project.fullName.toLowerCase() ? (
                            <p className="font-label text-label-sm text-dark-on-surface-muted break-words">
                              {project.title}
                            </p>
                          ) : null}
                        </div>
                        <span className="font-code text-code-sm text-dark-secondary shrink-0 tabular-nums">
                          ★ {project.stars}
                        </span>
                      </header>

                      {project.summary ? (
                        <p className="font-body text-body-md text-dark-on-surface-muted break-words">
                          {project.summary}
                        </p>
                      ) : null}

                      {project.highlights.length > 0 ? (
                        <ul className="list-disc pl-lg font-body text-body-md text-dark-on-surface flex flex-col gap-xs break-words">
                          {project.highlights.map((bullet, idx) => (
                            <li key={`${project.repositoryId}-dh-${idx}`}>{bullet}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>

                    <footer className="flex flex-wrap items-center justify-between gap-md pt-md border-t border-dark-outline min-w-0">
                      <div className="flex flex-wrap gap-xs min-w-0">
                        {project.techStack.map((tech) => (
                          <span
                            key={`${project.repositoryId}-d-${tech}`}
                            className="font-code text-code-sm px-sm py-xs rounded-xs bg-dark-background border border-dark-outline text-dark-on-surface-muted break-words"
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
                          className="inline-flex items-center gap-xs font-label text-label-sm text-dark-secondary hover:underline shrink-0"
                        >
                          <span>Source Code</span>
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

      {/* 5. Subtle Dark Footer */}
      <footer className="border-t border-dark-outline py-xl">
        <div className="max-w-[1000px] mx-auto px-lg sm:px-xl flex flex-wrap items-center justify-between gap-sm">
          <span className="font-code text-code-sm text-dark-on-surface-muted">
            Built with GitFolio AI · Grounded in GitHub
          </span>
          <span className="font-code text-code-sm text-dark-secondary">developer-dark</span>
        </div>
      </footer>
    </div>
  );
}

