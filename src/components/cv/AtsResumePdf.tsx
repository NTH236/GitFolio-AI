import { existsSync } from "node:fs";
import path from "node:path";
import React from "react";
import {
  Document,
  Font,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import type {
  CvData,
  CvEducationItem,
  CvExperienceItem,
  CvProjectItem,
} from "@/services/portfolio.service";

const SANS_REGULAR_PATH = path.join(process.cwd(), "public/fonts/LiberationSans-Regular.ttf");
const SANS_BOLD_PATH = path.join(process.cwd(), "public/fonts/LiberationSans-Bold.ttf");
const MONO_REGULAR_PATH = path.join(process.cwd(), "public/fonts/LiberationMono-Regular.ttf");

let fontsRegistered = false;
let resolvedSansFamily = "Helvetica";
let resolvedSansBoldFamily = "Helvetica-Bold";
let resolvedMonoFamily = "Courier";

function ensureLocalPdfFontsRegistered(): void {
  if (fontsRegistered) {
    return;
  }
  fontsRegistered = true;

  // Disable mid-word hyphenation so pdftotext extracts technical terms & Vietnamese cleanly.
  Font.registerHyphenationCallback((word) => [word]);

  // Register bundled local offline SIL-OFL Liberation TTF fonts (zero CDN/network fetches)
  // so Vietnamese & Unicode diacritics render and extract 100% accurately via pdftotext.
  if (existsSync(SANS_REGULAR_PATH) && existsSync(SANS_BOLD_PATH)) {
    Font.register({
      family: "GitFolioSans",
      fonts: [
        { src: SANS_REGULAR_PATH, fontWeight: 400 },
        { src: SANS_BOLD_PATH, fontWeight: 700 },
      ],
    });
    resolvedSansFamily = "GitFolioSans";
    resolvedSansBoldFamily = "GitFolioSans";
  }

  if (existsSync(MONO_REGULAR_PATH)) {
    Font.register({
      family: "GitFolioMono",
      fonts: [{ src: MONO_REGULAR_PATH, fontWeight: 400 }],
    });
    resolvedMonoFamily = "GitFolioMono";
  }
}

export type PdfDensityMode = "normal" | "compact" | "tight";

export interface OnePageFitPlan {
  density: PdfDensityMode;
  estimatedLines: number;
  isAutoFitted: boolean;
  headline: string;
  languages: string[];
  frameworks: string[];
  devopsAndDb: string[];
  education: CvEducationItem[];
  projects: CvProjectItem[];
  experience: CvExperienceItem[];
}

function estimateWrappedLines(text: string, charsPerLine: number): number {
  const len = text.trim().length;
  if (len === 0) return 0;
  return Math.max(1, Math.ceil(len / Math.max(20, charsPerLine)));
}

function truncateClean(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxChars - 3)).trimEnd()}...`;
}

export function buildOnePageFitPlan(data: CvData): OnePageFitPlan {
  const visibleEducation = data.education.filter(
    (item) => item.institution.trim() || item.major.trim() || item.periodOrGpa.trim()
  );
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

  // Estimate vertical line demand at standard density (~95 chars/line on A4)
  let rawLines = 4; // Header block
  if (visibleEducation.length > 0) {
    rawLines += 2 + visibleEducation.length * 2;
  }
  const skillBuckets = [
    data.skills.languages,
    data.skills.frameworks,
    data.skills.devopsAndDb,
  ].filter((list) => list.length > 0);
  if (skillBuckets.length > 0) {
    rawLines += 2;
    for (const bucket of skillBuckets) {
      rawLines += estimateWrappedLines(bucket.join(", "), 82);
    }
  }
  if (visibleProjects.length > 0) {
    rawLines += 2;
    for (const project of visibleProjects) {
      rawLines += 2; // title + tech stack
      for (const h of project.highlights) {
        rawLines += estimateWrappedLines(h, 90);
      }
    }
  }
  if (visibleExperience.length > 0) {
    rawLines += 2;
    for (const exp of visibleExperience) {
      rawLines += 1.5;
      for (const h of exp.highlights) {
        rawLines += estimateWrappedLines(h, 90);
      }
    }
  }

  // Tier 1: Normal comfortable single-page layout (1-3 projects)
  if (rawLines <= 42) {
    return {
      density: "normal",
      estimatedLines: Math.ceil(rawLines),
      isAutoFitted: false,
      headline: data.header.headline.trim(),
      languages: data.skills.languages,
      frameworks: data.skills.frameworks,
      devopsAndDb: data.skills.devopsAndDb,
      education: visibleEducation,
      projects: visibleProjects,
      experience: visibleExperience,
    };
  }

  // Tier 2: Compact single-page layout (fits realistic 6-project x 4-highlight CV cleanly on 1 A4 page)
  if (rawLines <= 72) {
    return {
      density: "compact",
      estimatedLines: Math.ceil(rawLines),
      isAutoFitted: true,
      headline: data.header.headline.trim(),
      languages: data.skills.languages,
      frameworks: data.skills.frameworks,
      devopsAndDb: data.skills.devopsAndDb,
      education: visibleEducation,
      projects: visibleProjects,
      experience: visibleExperience,
    };
  }

  // Tier 3: Strict 1-Page ATS Auto-Fit budget for extreme multi-page payloads (prevents overflow)
  const MAX_BUDGET_LINES = 64;
  let usedLines = 4; // Header

  const headline = truncateClean(data.header.headline, 120);
  const languages = data.skills.languages.slice(0, 12);
  const frameworks = data.skills.frameworks.slice(0, 14);
  const devopsAndDb = data.skills.devopsAndDb.slice(0, 14);

  const fittedEducation: CvEducationItem[] = [];
  if (visibleEducation.length > 0 && usedLines + 3 <= MAX_BUDGET_LINES) {
    usedLines += 1.5;
    for (const edu of visibleEducation.slice(0, 2)) {
      if (usedLines + 2 > MAX_BUDGET_LINES) break;
      fittedEducation.push({
        ...edu,
        institution: truncateClean(edu.institution, 90),
        major: truncateClean(edu.major, 90),
        periodOrGpa: truncateClean(edu.periodOrGpa, 40),
      });
      usedLines += 2;
    }
  }

  if (languages.length > 0 || frameworks.length > 0 || devopsAndDb.length > 0) {
    usedLines += 1.5;
    if (languages.length > 0) usedLines += estimateWrappedLines(languages.join(", "), 105);
    if (frameworks.length > 0) usedLines += estimateWrappedLines(frameworks.join(", "), 105);
    if (devopsAndDb.length > 0) usedLines += estimateWrappedLines(devopsAndDb.join(", "), 105);
  }

  const reserveForExp = visibleExperience.length > 0 ? 7 : 0;
  const projectBudgetLimit = MAX_BUDGET_LINES - reserveForExp;
  const fittedProjects: CvProjectItem[] = [];
  if (visibleProjects.length > 0 && usedLines + 4 <= projectBudgetLimit) {
    usedLines += 1.5;
    for (const project of visibleProjects.slice(0, 6)) {
      const compactTitle = truncateClean(project.title, 78);
      const compactStack = project.techStack.slice(0, 8);
      const headerCost = 2;
      if (usedLines + headerCost + 1 > projectBudgetLimit) break;

      const keptHighlights: string[] = [];
      let projectLines = headerCost;
      for (const h of project.highlights.slice(0, 3)) {
        const clipped = truncateClean(h, 130);
        const hLines = estimateWrappedLines(clipped, 108);
        if (usedLines + projectLines + hLines > projectBudgetLimit) break;
        keptHighlights.push(clipped);
        projectLines += hLines;
      }

      fittedProjects.push({
        ...project,
        title: compactTitle,
        techStack: compactStack,
        highlights: keptHighlights,
      });
      usedLines += projectLines;
    }
  }

  const fittedExperience: CvExperienceItem[] = [];
  if (visibleExperience.length > 0 && usedLines + 3 <= MAX_BUDGET_LINES) {
    usedLines += 1.5;
    for (const exp of visibleExperience.slice(0, 3)) {
      if (usedLines + 2 > MAX_BUDGET_LINES) break;
      const keptHighlights: string[] = [];
      let expLines = 1.5;
      for (const h of exp.highlights.slice(0, 2)) {
        const clipped = truncateClean(h, 130);
        const hLines = estimateWrappedLines(clipped, 108);
        if (usedLines + expLines + hLines > MAX_BUDGET_LINES) break;
        keptHighlights.push(clipped);
        expLines += hLines;
      }
      fittedExperience.push({
        ...exp,
        organization: truncateClean(exp.organization, 60),
        role: truncateClean(exp.role, 60),
        period: truncateClean(exp.period, 40),
        highlights: keptHighlights,
      });
      usedLines += expLines;
    }
  }

  return {
    density: "tight",
    estimatedLines: Math.ceil(rawLines),
    isAutoFitted: true,
    headline,
    languages,
    frameworks,
    devopsAndDb,
    education: fittedEducation,
    projects: fittedProjects,
    experience: fittedExperience,
  };
}

function createStyles(density: PdfDensityMode) {
  const isNormal = density === "normal";
  const isCompact = density === "compact";

  const baseFontSize = isNormal ? 9.5 : isCompact ? 7.6 : 7.2;
  const baseLineHeight = isNormal ? 1.35 : isCompact ? 1.15 : 1.12;
  const pagePadV = isNormal ? 28 : isCompact ? 16 : 14;
  const pagePadH = isNormal ? 34 : isCompact ? 24 : 22;

  return StyleSheet.create({
    page: {
      fontFamily: resolvedSansFamily,
      fontSize: baseFontSize,
      lineHeight: baseLineHeight,
      color: "#0F172A",
      backgroundColor: "#FFFFFF",
      paddingTop: pagePadV,
      paddingBottom: pagePadV,
      paddingHorizontal: pagePadH,
    },
    header: {
      alignItems: "center",
      borderBottomWidth: 1,
      borderBottomColor: "#CBD5E1",
      paddingBottom: isNormal ? 9 : 5,
      marginBottom: isNormal ? 11 : 6,
    },
    name: {
      fontFamily: resolvedSansBoldFamily,
      fontWeight: 700,
      fontSize: isNormal ? 17 : isCompact ? 14 : 13,
      lineHeight: 1.18,
      letterSpacing: 0.4,
      color: "#0F172A",
      textTransform: "uppercase",
    },
    headline: {
      fontSize: isNormal ? 9.8 : 8.2,
      color: "#475569",
      marginTop: isNormal ? 3 : 1.5,
    },
    contactRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      marginTop: isNormal ? 4 : 2,
    },
    contactText: {
      fontFamily: resolvedMonoFamily,
      fontSize: isNormal ? 8.3 : 7.2,
      color: "#475569",
    },
    contactLink: {
      fontFamily: resolvedMonoFamily,
      fontSize: isNormal ? 8.3 : 7.2,
      color: "#334155",
      textDecoration: "none",
    },
    contactSeparator: {
      fontFamily: resolvedMonoFamily,
      fontSize: isNormal ? 8.3 : 7.2,
      color: "#94A3B8",
      marginHorizontal: 4,
    },
    section: {
      marginBottom: isNormal ? 10 : isCompact ? 5 : 4,
    },
    sectionHeading: {
      fontFamily: resolvedSansBoldFamily,
      fontWeight: 700,
      fontSize: isNormal ? 9.2 : 8,
      letterSpacing: 0.7,
      textTransform: "uppercase",
      color: "#0F172A",
      borderBottomWidth: 0.75,
      borderBottomColor: "#CBD5E1",
      paddingBottom: isNormal ? 2.5 : 1.5,
      marginBottom: isNormal ? 5 : 3,
    },
    skillRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginBottom: isNormal ? 2 : 1,
    },
    skillLabel: {
      fontFamily: resolvedSansBoldFamily,
      fontWeight: 700,
      fontSize: baseFontSize,
      color: "#0F172A",
    },
    skillValue: {
      fontSize: baseFontSize,
      color: "#1E293B",
    },
    entryBlock: {
      marginBottom: isNormal ? 7 : isCompact ? 3.5 : 3,
    },
    entryHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "baseline",
      gap: 6,
    },
    entryTitle: {
      fontFamily: resolvedSansBoldFamily,
      fontWeight: 700,
      fontSize: isNormal ? 9.8 : isCompact ? 8.1 : 7.7,
      color: "#0F172A",
      flexShrink: 1,
    },
    entryMeta: {
      fontFamily: resolvedMonoFamily,
      fontSize: isNormal ? 8 : 6.9,
      color: "#475569",
      textDecoration: "none",
      flexShrink: 0,
    },
    entrySubline: {
      fontSize: isNormal ? 9 : 7.6,
      color: "#475569",
      marginTop: isNormal ? 1.5 : 0.8,
    },
    techStackLine: {
      fontFamily: resolvedMonoFamily,
      fontSize: isNormal ? 8.1 : 6.9,
      color: "#475569",
      marginTop: isNormal ? 1.5 : 0.8,
      marginBottom: isNormal ? 2.5 : 1,
    },
    bulletList: {
      marginTop: isNormal ? 1.5 : 0.8,
    },
    bulletRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginBottom: isNormal ? 1.8 : 0.7,
    },
    bulletMarker: {
      width: 9,
      fontSize: baseFontSize,
      color: "#334155",
    },
    bulletText: {
      flex: 1,
      fontSize: isNormal ? 9.2 : isCompact ? 7.5 : 7.1,
      color: "#0F172A",
      lineHeight: baseLineHeight,
    },
  });
}

export function toSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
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
  ensureLocalPdfFontsRegistered();

  const plan = buildOnePageFitPlan(data);
  const styles = createStyles(plan.density);

  const displayName = data.header.fullName.trim() || "Technical Resume";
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

  const hasSkills =
    plan.languages.length > 0 || plan.frameworks.length > 0 || plan.devopsAndDb.length > 0;

  return (
    <Document
      title={`${displayName} - Technical CV`}
      author={displayName}
      subject="ATS Technical Resume generated by GitFolio AI"
      creator="GitFolio AI"
      producer="GitFolio AI (@react-pdf/renderer)"
    >
      <Page size="A4" style={styles.page} wrap={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.name}>{displayName}</Text>
          {plan.headline ? <Text style={styles.headline}>{plan.headline}</Text> : null}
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
        {plan.education.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Education</Text>
            {plan.education.map((edu) => (
              <View key={edu.id} style={styles.entryBlock}>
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
            {plan.languages.length > 0 ? (
              <View style={styles.skillRow}>
                <Text style={styles.skillLabel}>Programming Languages: </Text>
                <Text style={styles.skillValue}>{plan.languages.join(", ")}</Text>
              </View>
            ) : null}
            {plan.frameworks.length > 0 ? (
              <View style={styles.skillRow}>
                <Text style={styles.skillLabel}>Frameworks &amp; Libraries: </Text>
                <Text style={styles.skillValue}>{plan.frameworks.join(", ")}</Text>
              </View>
            ) : null}
            {plan.devopsAndDb.length > 0 ? (
              <View style={styles.skillRow}>
                <Text style={styles.skillLabel}>Databases, Infrastructure &amp; Tools: </Text>
                <Text style={styles.skillValue}>{plan.devopsAndDb.join(", ")}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Featured Projects */}
        {plan.projects.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Featured Projects</Text>
            {plan.projects.map((project) => {
              const repoDisplay = formatDisplayUrl(project.repoUrl);
              const repoHref = toSafeHttpUrl(project.repoUrl);

              return (
                <View key={project.repositoryId} style={styles.entryBlock}>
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
        {plan.experience.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionHeading}>Experience</Text>
            {plan.experience.map((exp) => {
              const roleHeading = [exp.role.trim(), exp.organization.trim()]
                .filter(Boolean)
                .join(" - ");

              return (
                <View key={exp.id} style={styles.entryBlock}>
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
