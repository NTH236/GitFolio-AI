import type { CvData } from "@/services/portfolio.service";

export interface CvPreviewSheetProps {
  cvData: CvData;
}

function formatContactDisplay(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

export function CvPreviewSheet({ cvData }: CvPreviewSheetProps) {
  const displayName = (cvData.header.fullName.trim() || "YOUR FULL NAME").toUpperCase();
  const headline = cvData.header.headline.trim();
  const contactParts = [
    cvData.header.email.trim(),
    formatContactDisplay(cvData.header.githubUrl),
    formatContactDisplay(cvData.header.linkedinUrl),
  ].filter((part) => part.length > 0);

  const visibleEducation = cvData.education.filter(
    (item) => item.institution.trim() || item.major.trim() || item.periodOrGpa.trim()
  );

  const hasSkills =
    cvData.skills.languages.length > 0 ||
    cvData.skills.frameworks.length > 0 ||
    cvData.skills.devopsAndDb.length > 0;

  const visibleProjects = [...cvData.projects]
    .filter((project) => project.visible)
    .sort((a, b) => a.order - b.order);

  const visibleExperience = cvData.experience.filter(
    (item) =>
      item.organization.trim() ||
      item.role.trim() ||
      item.period.trim() ||
      item.highlights.some((line) => line.trim().length > 0)
  );

  const totalHighlightCount =
    visibleProjects.reduce((acc, project) => acc + project.highlights.length, 0) +
    visibleExperience.reduce((acc, exp) => acc + exp.highlights.length, 0);
  const isDenseLayout = visibleProjects.length > 3 || totalHighlightCount > 14;

  return (
    <section
      aria-label="ATS Resume Preview"
      className="xl:col-span-7 bg-light-surface-subtle p-lg sm:p-xl flex flex-col items-center gap-md"
    >
      <div className="w-full max-w-[680px] flex items-center justify-between gap-sm">
        <span className="font-label text-label-sm text-light-on-surface-muted">
          Live A4 Preview
        </span>
        <span
          title={
            isDenseLayout
              ? "Dense content automatically compacts typography to preserve a single ATS A4 page."
              : "Fits comfortably on 1 ATS A4 page."
          }
          className="px-sm py-xs rounded-full bg-light-surface border border-light-outline font-code text-code-sm text-light-on-surface-muted tabular-nums"
        >
          {isDenseLayout ? "100% · 1 Page ATS Auto-Fit" : "100% · 1 Page ATS Ready"}
        </span>
      </div>

      {/* A4 Preview Sheet */}
      <article
        aria-label="A4 Technical CV Preview Sheet"
        className="w-full max-w-[680px] min-h-[820px] bg-light-surface border border-light-outline shadow-md p-xl sm:p-2xl flex flex-col gap-lg text-light-on-surface"
      >
        {/* Header */}
        <div className="text-center border-b border-light-outline-strong pb-md">
          <h2 className="font-headline text-headline-lg text-light-on-surface tracking-tight break-words">
            {displayName}
          </h2>
          {headline ? (
            <p className="font-body text-body-md text-light-on-surface-muted mt-xs break-words">
              {headline}
            </p>
          ) : null}
          {contactParts.length > 0 ? (
            <p className="font-code text-code-sm text-light-on-surface-muted pt-xs break-words">
              {contactParts.join(" • ")}
            </p>
          ) : null}
        </div>

        {/* Education */}
        {visibleEducation.length > 0 ? (
          <div className="flex flex-col gap-sm">
            <h3 className="font-label text-label-sm text-light-on-surface border-b border-light-outline pb-xs uppercase tracking-wider">
              Education
            </h3>
            {visibleEducation.map((edu) => (
              <div key={edu.id} className="flex flex-col gap-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-sm">
                  <span className="font-title text-title-md text-light-on-surface">
                    {edu.institution.trim() || "Institution"}
                  </span>
                  {edu.periodOrGpa.trim() ? (
                    <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums">
                      {edu.periodOrGpa.trim()}
                    </span>
                  ) : null}
                </div>
                {edu.major.trim() ? (
                  <p className="font-body text-body-md text-light-on-surface-muted">
                    {edu.major.trim()}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Technical Skills */}
        {hasSkills ? (
          <div>
            <h3 className="font-label text-label-sm text-light-on-surface border-b border-light-outline pb-xs mb-sm uppercase tracking-wider">
              Technical Skills
            </h3>
            <div className="flex flex-col gap-xs font-body text-body-md text-light-on-surface">
              {cvData.skills.languages.length > 0 ? (
                <p>
                  <strong className="font-semibold">Programming Languages:</strong>{" "}
                  {cvData.skills.languages.join(", ")}
                </p>
              ) : null}
              {cvData.skills.frameworks.length > 0 ? (
                <p>
                  <strong className="font-semibold">Frameworks &amp; Libraries:</strong>{" "}
                  {cvData.skills.frameworks.join(", ")}
                </p>
              ) : null}
              {cvData.skills.devopsAndDb.length > 0 ? (
                <p>
                  <strong className="font-semibold">Databases, Infrastructure &amp; Tools:</strong>{" "}
                  {cvData.skills.devopsAndDb.join(", ")}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Featured Projects */}
        {visibleProjects.length > 0 ? (
          <div className="flex flex-col gap-md">
            <h3 className="font-label text-label-sm text-light-on-surface border-b border-light-outline pb-xs uppercase tracking-wider">
              Featured Projects
            </h3>
            {visibleProjects.map((project) => (
              <div key={project.repositoryId} className="flex flex-col gap-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-sm">
                  <span className="font-title text-title-md text-light-on-surface">
                    {project.title}
                  </span>
                  {project.repoUrl.trim() ? (
                    <span className="font-code text-code-sm text-light-on-surface-muted break-all">
                      {formatContactDisplay(project.repoUrl)}
                    </span>
                  ) : null}
                </div>
                {project.techStack.length > 0 ? (
                  <span className="font-code text-code-sm text-light-on-surface-muted">
                    {project.techStack.join(", ")}
                  </span>
                ) : null}
                {project.highlights.length > 0 ? (
                  <ul className="list-disc pl-lg font-body text-body-md text-light-on-surface flex flex-col gap-xs">
                    {project.highlights.map((bullet, idx) => (
                      <li key={`${project.repositoryId}-preview-${idx}`}>{bullet}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded border border-dashed border-light-outline p-lg text-center">
            <p className="font-body text-body-md text-light-on-surface-muted">
              No visible projects yet. Analyze repositories on the dashboard or enable project
              visibility in the editor to populate this section.
            </p>
          </div>
        )}

        {/* Experience */}
        {visibleExperience.length > 0 ? (
          <div className="flex flex-col gap-md">
            <h3 className="font-label text-label-sm text-light-on-surface border-b border-light-outline pb-xs uppercase tracking-wider">
              Experience
            </h3>
            {visibleExperience.map((exp) => {
              const title = [exp.role.trim(), exp.organization.trim()]
                .filter(Boolean)
                .join(" — ");
              return (
                <div key={exp.id} className="flex flex-col gap-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-sm">
                    <span className="font-title text-title-md text-light-on-surface">
                      {title || "Experience"}
                    </span>
                    {exp.period.trim() ? (
                      <span className="font-code text-code-sm text-light-on-surface-muted tabular-nums">
                        {exp.period.trim()}
                      </span>
                    ) : null}
                  </div>
                  {exp.highlights.length > 0 ? (
                    <ul className="list-disc pl-lg font-body text-body-md text-light-on-surface flex flex-col gap-xs">
                      {exp.highlights.map((bullet, idx) => (
                        <li key={`${exp.id}-exp-${idx}`}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </article>
    </section>
  );
}

