import React from "react";
import {
  Document,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import type { CvData } from "@/services/portfolio.service";

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9.5,
    lineHeight: 1.38,
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
    paddingTop: 30,
    paddingBottom: 30,
    paddingHorizontal: 36,
  },
  header: {
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#CBD5E1",
    paddingBottom: 10,
    marginBottom: 12,
  },
  name: {
    fontFamily: "Helvetica-Bold",
    fontSize: 18,
    lineHeight: 1.2,
    letterSpacing: 0.4,
    color: "#0F172A",
    textTransform: "uppercase",
  },
  headline: {
    fontSize: 10,
    color: "#475569",
    marginTop: 3,
  },
  contactRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: 5,
  },
  contactText: {
    fontFamily: "Courier",
    fontSize: 8.5,
    color: "#475569",
  },
  contactLink: {
    fontFamily: "Courier",
    fontSize: 8.5,
    color: "#334155",
    textDecoration: "none",
  },
  contactSeparator: {
    fontFamily: "Courier",
    fontSize: 8.5,
    color: "#94A3B8",
    marginHorizontal: 5,
  },
  section: {
    marginBottom: 11,
  },
  sectionHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: "#0F172A",
    borderBottomWidth: 0.75,
    borderBottomColor: "#CBD5E1",
    paddingBottom: 3,
    marginBottom: 6,
  },
  skillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 2.5,
  },
  skillLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: "#0F172A",
  },
  skillValue: {
    fontSize: 9.5,
    color: "#1E293B",
  },
  entryBlock: {
    marginBottom: 8,
  },
  entryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 8,
  },
  entryTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    color: "#0F172A",
    flexShrink: 1,
  },
  entryMeta: {
    fontFamily: "Courier",
    fontSize: 8.2,
    color: "#475569",
    textDecoration: "none",
    flexShrink: 0,
  },
  entrySubline: {
    fontSize: 9,
    color: "#475569",
    marginTop: 1.5,
  },
  techStackLine: {
    fontFamily: "Courier",
    fontSize: 8.3,
    color: "#475569",
    marginTop: 2,
    marginBottom: 3,
  },
  bulletList: {
    marginTop: 2,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 2,
  },
  bulletMarker: {
    width: 10,
    fontSize: 9.5,
    color: "#334155",
  },
  bulletText: {
    flex: 1,
    fontSize: 9.3,
    color: "#0F172A",
    lineHeight: 1.35,
  },
});

export function toSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const candidate =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)
        ? `https://${trimmed}`
        : null;

  if (!candidate) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatDisplayUrl(raw: string): string {
  return raw.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

export function sanitizePdfFilename(username: string): string {
  const cleaned = username
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `GitFolio-CV-${cleaned || "resume"}.pdf`;
}

export interface AtsResumePdfProps {
  data: CvData;
}

export function AtsResumePdf({ data }: AtsResumePdfProps) {
  const displayName = data.header.fullName.trim() || "Technical Resume";
  const headline = data.header.headline.trim();
  const email = data.header.email.trim();
  const githubDisplay = formatDisplayUrl(data.header.githubUrl);
  const githubHref = toSafeHttpUrl(data.header.githubUrl);
  const linkedinDisplay = formatDisplayUrl(data.header.linkedinUrl);
  const linkedinHref = toSafeHttpUrl(data.header.linkedinUrl);

  const contactItems: Array<{ key: string; label: string; href: string | null }> = [];
  if (email) {
    contactItems.push({ key: "email", label: email, href: null });
  }
  if (githubDisplay) {
    contactItems.push({ key: "github", label: githubDisplay, href: githubHref });
  }
  if (linkedinDisplay) {
    contactItems.push({ key: "linkedin", label: linkedinDisplay, href: linkedinHref });
  }

  const visibleEducation = data.education.filter(
    (item) => item.institution.trim() || item.major.trim() || item.periodOrGpa.trim()
  );

  const hasSkills =
    data.skills.languages.length > 0 ||
    data.skills.frameworks.length > 0 ||
    data.skills.devopsAndDb.length > 0;

  const visibleProjects = [...data.projects]
    .filter((project) => project.visible)
    .sort((a, b) => a.order - b.order);

  const visibleExperience = data.experience.filter(
    (item) =>
      item.organization.trim() ||
      item.role.trim() ||
      item.period.trim() ||
      item.highlights.some((h) => h.trim().length > 0)
  );

  return (
    <Document
      title={`${displayName} - Technical CV`}
      author={displayName}
      subject="ATS Technical Resume generated by GitFolio AI"
      creator="GitFolio AI"
      producer="GitFolio AI (@react-pdf/renderer)"
    >
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.name}>{displayName}</Text>
          {headline ? <Text style={styles.headline}>{headline}</Text> : null}
          {contactItems.length > 0 ? (
            <View style={styles.contactRow}>
              {contactItems.map((item, idx) => (
                <React.Fragment key={item.key}>
                  {idx > 0 ? <Text style={styles.contactSeparator}>|</Text> : null}
                  {item.href ? (
                    <Link src={item.href} style={styles.contactLink}>
                      {item.label}
                    </Link>
                  ) : (
                    <Text style={styles.contactText}>{item.label}</Text>
                  )}
                </React.Fragment>
              ))}
            </View>
          ) : null}
        </View>

        {/* Education */}
        {visibleEducation.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Education</Text>
            {visibleEducation.map((edu) => (
              <View key={edu.id} style={styles.entryBlock} wrap={false}>
                <View style={styles.entryHeader}>
                  <Text style={styles.entryTitle}>
                    {edu.institution.trim() || "University / Institution"}
                  </Text>
                  {edu.periodOrGpa.trim() ? (
                    <Text style={styles.entryMeta}>{edu.periodOrGpa.trim()}</Text>
                  ) : null}
                </View>
                {edu.major.trim() ? (
                  <Text style={styles.entrySubline}>{edu.major.trim()}</Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {/* Technical Skills */}
        {hasSkills ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Technical Skills</Text>
            {data.skills.languages.length > 0 ? (
              <View style={styles.skillRow}>
                <Text style={styles.skillLabel}>Languages: </Text>
                <Text style={styles.skillValue}>{data.skills.languages.join(", ")}</Text>
              </View>
            ) : null}
            {data.skills.frameworks.length > 0 ? (
              <View style={styles.skillRow}>
                <Text style={styles.skillLabel}>Frameworks: </Text>
                <Text style={styles.skillValue}>{data.skills.frameworks.join(", ")}</Text>
              </View>
            ) : null}
            {data.skills.devopsAndDb.length > 0 ? (
              <View style={styles.skillRow}>
                <Text style={styles.skillLabel}>DevOps &amp; Databases: </Text>
                <Text style={styles.skillValue}>{data.skills.devopsAndDb.join(", ")}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Featured Projects */}
        {visibleProjects.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Featured Projects</Text>
            {visibleProjects.map((project) => {
              const repoDisplay = formatDisplayUrl(project.repoUrl);
              const repoHref = toSafeHttpUrl(project.repoUrl);

              return (
                <View key={project.repositoryId} style={styles.entryBlock} wrap={false}>
                  <View style={styles.entryHeader}>
                    <Text style={styles.entryTitle}>{project.title}</Text>
                    {repoDisplay ? (
                      repoHref ? (
                        <Link src={repoHref} style={styles.entryMeta}>
                          {repoDisplay}
                        </Link>
                      ) : (
                        <Text style={styles.entryMeta}>{repoDisplay}</Text>
                      )
                    ) : null}
                  </View>
                  {project.techStack.length > 0 ? (
                    <Text style={styles.techStackLine}>{project.techStack.join(", ")}</Text>
                  ) : null}
                  {project.highlights.length > 0 ? (
                    <View style={styles.bulletList}>
                      {project.highlights.map((bullet, idx) => (
                        <View key={`${project.repositoryId}-b-${idx}`} style={styles.bulletRow}>
                          <Text style={styles.bulletMarker}>-</Text>
                          <Text style={styles.bulletText}>{bullet}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Experience */}
        {visibleExperience.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Experience</Text>
            {visibleExperience.map((exp) => {
              const roleHeading = [exp.role.trim(), exp.organization.trim()]
                .filter(Boolean)
                .join(" - ");

              return (
                <View key={exp.id} style={styles.entryBlock} wrap={false}>
                  <View style={styles.entryHeader}>
                    <Text style={styles.entryTitle}>{roleHeading || "Experience"}</Text>
                    {exp.period.trim() ? (
                      <Text style={styles.entryMeta}>{exp.period.trim()}</Text>
                    ) : null}
                  </View>
                  {exp.highlights.length > 0 ? (
                    <View style={styles.bulletList}>
                      {exp.highlights.map((bullet, idx) => (
                        <View key={`${exp.id}-h-${idx}`} style={styles.bulletRow}>
                          <Text style={styles.bulletMarker}>-</Text>
                          <Text style={styles.bulletText}>{bullet}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

export async function renderAtsResumePdfBuffer(data: CvData): Promise<Buffer> {
  return renderToBuffer(<AtsResumePdf data={data} />);
}

