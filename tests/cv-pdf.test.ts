import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  renderAtsResumePdfBuffer,
  sanitizePdfFilename,
  toSafeHttpUrl,
} from "@/components/cv/AtsResumePdf";
import { CvBuilderClient } from "@/components/cv/CvBuilderClient";
import { CvPreviewSheet } from "@/components/cv/CvPreviewSheet";
import type { CvData } from "@/services/portfolio.service";

function isPdftotextAvailable(): boolean {
  const probe = spawnSync("pdftotext", ["-v"], { encoding: "utf8" });
  return !probe.error;
}

function extractTextWithPdftotext(pdfBuffer: Buffer): string {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "gitfolio-pdf-test-"));
  const pdfPath = path.join(tempDir, "resume.pdf");
  try {
    writeFileSync(pdfPath, pdfBuffer);
    const result = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
    if (result.error) {
      throw result.error;
    }
    expect(result.status).toBe(0);
    return result.stdout;
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

const SAMPLE_PROFILES: Array<{
  name: string;
  data: CvData;
  mustContain: string[];
  mustNotContain: string[];
}> = [
  {
    name: "Full-Stack TypeScript Student Profile (with hidden project)",
    data: {
      header: {
        fullName: "Nguyen Thanh Hai",
        headline: "Final-Year Software Engineering Student",
        email: "hai.nguyen@uit.edu.vn",
        githubUrl: "https://github.com/NTH236",
        linkedinUrl: "https://linkedin.com/in/nth236-dev",
      },
      skills: {
        languages: ["TypeScript", "Python", "SQL"],
        frameworks: ["Next.js", "React", "Tailwind CSS", "Zod"],
        devopsAndDb: ["PostgreSQL", "Prisma", "Docker", "GitHub Actions"],
      },
      projects: [
        {
          repositoryId: "repo_1",
          fullName: "NTH236/GitFolio-AI",
          title: "GitFolio AI - Automated Developer CV Engine",
          repoUrl: "https://github.com/NTH236/GitFolio-AI",
          techStack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL"],
          highlights: [
            "Built bounded 4-tool GitHub inspection agent with strict Zod grounding.",
            "Engineered 3-tier Gemini to Groq to deterministic rule fallback pipeline.",
          ],
          providerUsed: "GEMINI",
          confidenceScore: 0.94,
          visible: true,
          order: 0,
        },
        {
          repositoryId: "repo_hidden",
          fullName: "NTH236/secret-draft-experiment",
          title: "HIDDEN_SECRET_PROJECT_SHOULD_NOT_APPEAR",
          repoUrl: "https://github.com/NTH236/secret-draft-experiment",
          techStack: ["Rust"],
          highlights: ["HIDDEN_BULLET_MARKER"],
          providerUsed: "RULE_FALLBACK",
          confidenceScore: 0.5,
          visible: false,
          order: 1,
        },
      ],
      education: [
        {
          id: "edu-1",
          institution: "University of Information Technology",
          major: "B.Eng. Software Engineering",
          periodOrGpa: "3.78 / 4.00 | 2027",
        },
      ],
      experience: [
        {
          id: "exp-1",
          organization: "CloudScale Vietnam",
          role: "Backend Engineering Intern",
          period: "Jun 2026 - Sep 2026",
          highlights: [
            "Automated CI/CD Docker builds and reduced release latency by 35%.",
          ],
        },
      ],
    },
    mustContain: [
      "NGUYEN THANH HAI",
      "Final-Year Software Engineering Student",
      "hai.nguyen@uit.edu.vn",
      "University of Information Technology",
      "TypeScript, Python, SQL",
      "GitFolio AI - Automated Developer CV Engine",
      "CloudScale Vietnam",
    ],
    mustNotContain: ["HIDDEN_SECRET_PROJECT_SHOULD_NOT_APPEAR", "HIDDEN_BULLET_MARKER"],
  },
  {
    name: "Python & Go Backend Engineer (custom project order & bare URLs)",
    data: {
      header: {
        fullName: "Tran Minh Khoa",
        headline: "Junior Backend & DevOps Engineer",
        email: "khoa.tran@example.io",
        githubUrl: "github.com/trankhoa",
        linkedinUrl: "linkedin.com/in/trankhoa",
      },
      skills: {
        languages: ["Go", "Python"],
        frameworks: ["Gin", "FastAPI"],
        devopsAndDb: ["PostgreSQL", "Redis", "Docker"],
      },
      projects: [
        {
          repositoryId: "repo_second",
          fullName: "trankhoa/second-project",
          title: "SECOND_ORDERED_PROJECT",
          repoUrl: "github.com/trankhoa/second-project",
          techStack: ["Python", "FastAPI"],
          highlights: ["Built async ETL worker processing 10k events per minute."],
          visible: true,
          order: 2,
        },
        {
          repositoryId: "repo_first",
          fullName: "trankhoa/first-project",
          title: "FIRST_ORDERED_PROJECT",
          repoUrl: "https://github.com/trankhoa/first-project",
          techStack: ["Go", "Gin", "Redis"],
          highlights: ["Designed distributed rate-limiting gateway with sub-5ms p95 latency."],
          visible: true,
          order: 0,
        },
      ],
      education: [],
      experience: [],
    },
    mustContain: [
      "TRAN MINH KHOA",
      "FIRST_ORDERED_PROJECT",
      "SECOND_ORDERED_PROJECT",
      "Go, Python",
      "PostgreSQL, Redis, Docker",
    ],
    mustNotContain: [],
  },
  {
    name: "Minimal Profile with Unsafe Protocol URL & Empty Optional Sections",
    data: {
      header: {
        fullName: "Le Anh Thu",
        headline: "",
        email: "",
        githubUrl: "javascript:alert(1)",
        linkedinUrl: "",
      },
      skills: {
        languages: ["Java"],
        frameworks: [],
        devopsAndDb: [],
      },
      projects: [],
      education: [],
      experience: [],
    },
    mustContain: ["LE ANH THU", "Java"],
    mustNotContain: [],
  },
];

describe("AtsResumePdf: @react-pdf/renderer generation, size/speed NFR & pdftotext verification", () => {
  it("sanitizes filenames and rejects non-HTTP(S) URLs safely", () => {
    expect(sanitizePdfFilename("NTH236")).toBe("GitFolio-CV-NTH236.pdf");
    expect(sanitizePdfFilename('evil"\r\nX-Injected: 1')).toBe("GitFolio-CV-evil-X-Injected-1.pdf");
    expect(sanitizePdfFilename("   ")).toBe("GitFolio-CV-resume.pdf");

    expect(toSafeHttpUrl("https://github.com/NTH236")).toBe("https://github.com/NTH236");
    expect(toSafeHttpUrl("github.com/NTH236")).toBe("https://github.com/NTH236");
    expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("data:text/html,boom")).toBeNull();
  });

  it("renders valid, <= 500 KB, <= 3s, 100% text-selectable ATS PDFs across 3 diverse profiles", async () => {
    const hasPdftotext = isPdftotextAvailable();

    for (const profile of SAMPLE_PROFILES) {
      const startedAt = performance.now();
      const buffer = await renderAtsResumePdfBuffer(profile.data);
      const elapsedMs = performance.now() - startedAt;

      expect(buffer.byteLength).toBeGreaterThan(500);
      expect(buffer.byteLength).toBeLessThanOrEqual(500 * 1024);
      expect(elapsedMs).toBeLessThanOrEqual(3000);
      expect(buffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");

      if (hasPdftotext) {
        const extracted = extractTextWithPdftotext(buffer);
        expect(extracted.trim().length).toBeGreaterThan(10);

        for (const expectedText of profile.mustContain) {
          expect(extracted).toContain(expectedText);
        }
        for (const forbiddenText of profile.mustNotContain) {
          expect(extracted).not.toContain(forbiddenText);
        }

        // Verify project order in Profile 2: FIRST_ORDERED_PROJECT appears before SECOND_ORDERED_PROJECT
        if (profile.name.includes("custom project order")) {
          expect(extracted.indexOf("FIRST_ORDERED_PROJECT")).toBeLessThan(
            extracted.indexOf("SECOND_ORDERED_PROJECT")
          );
        }
      }
    }
  });

  it("renders CvPreviewSheet and CvBuilderClient cleanly via SSR without demo strings or duplicate sidebar", () => {
    const profile = SAMPLE_PROFILES[0]!.data;
    const previewHtml = renderToStaticMarkup(React.createElement(CvPreviewSheet, { cvData: profile }));
    expect(previewHtml).toContain("100% · 1 Page ATS Ready");
    expect(previewHtml).toContain("NGUYEN THANH HAI");
    expect(previewHtml).toContain("GitFolio AI - Automated Developer CV Engine");
    expect(previewHtml).not.toContain("HIDDEN_SECRET_PROJECT_SHOULD_NOT_APPEAR");

    const builderHtml = renderToStaticMarkup(
      React.createElement(CvBuilderClient, {
        initialCvData: profile,
        initialAnalyzedRepoCount: 2,
        username: "NTH236",
      })
    );
    expect(builderHtml).toContain("Technical CV Builder");
    expect(builderHtml).toContain("Auto-filled from 2 GitHub repos");
    expect(builderHtml).toContain("Reset from AI");
    expect(builderHtml).toContain("Export ATS PDF");
    expect(builderHtml).not.toContain("@minhnguyen");
    expect(builderHtml).not.toContain("material-symbols-outlined");
    expect(builderHtml).not.toContain("<aside");
    // BUG-05-02: input/textarea maxLength guards match server Zod maxima
    expect(builderHtml).toMatch(/<input[^>]*maxLength="120"/i);
    expect(builderHtml).toMatch(/<textarea[^>]*maxLength="320"/i);
  });

  it("preserves Vietnamese diacritics and fits realistic 6-project CVs onto 1 A4 page (BUG-05-01 & BUG-05-06)", async () => {
    const vnProfile: CvData = {
      ...SAMPLE_PROFILES[0]!.data,
      header: {
        ...SAMPLE_PROFILES[0]!.data.header,
        fullName: "Nguyễn Văn Đức",
        headline: "Sinh viên Kỹ thuật Phần mềm",
      },
      education: [
        {
          id: "edu-vn",
          institution: "Đại học Công nghệ Thông tin",
          major: "Kỹ thuật phần mềm",
          periodOrGpa: "3.85 / 4.00 | 2027",
        },
      ],
      projects: Array.from({ length: 6 }, (_, i) => ({
        repositoryId: `repo_vn_${i}`,
        fullName: `NTH236/project-${i}`,
        title: `Project ${i} - Microservice Platform`,
        repoUrl: `https://github.com/NTH236/project-${i}`,
        techStack: ["TypeScript", "Next.js", "PostgreSQL", "Docker"],
        highlights: [
          "Built bounded AI analyzer agent reducing hallucinated dependencies.",
          "Implemented multi-tier caching and fallback pipeline with telemetry.",
          "Shipped responsive split-pane editor with real-time live preview.",
          "Added comprehensive automated unit and integration test suites.",
        ],
        visible: true,
        order: i,
      })),
    };

    const buffer = await renderAtsResumePdfBuffer(vnProfile);
    expect(buffer.byteLength).toBeLessThanOrEqual(500 * 1024);

    if (isPdftotextAvailable()) {
      const extracted = extractTextWithPdftotext(buffer);
      expect(extracted).toContain("NGUYỄN");
      expect(extracted).toContain("Đại học Công nghệ Thông tin");
      expect(extracted).toContain("Kỹ thuật");
      expect((extracted.match(/\f/g) ?? []).length).toBe(1);
    }

    const densePreview = renderToStaticMarkup(
      React.createElement(CvPreviewSheet, { cvData: vnProfile })
    );
    expect(densePreview).toContain("100% · 1 Page ATS Auto-Fit");
  });

  it("configures Next.js standalone tracing to bundle pdfkit standard-fonts for Docker PDF export (BUG-08-04)", async () => {
    const nextConfigModule = await import("../next.config");
    const config = nextConfigModule.default;

    expect(config.output).toBe("standalone");
    expect(config.serverExternalPackages).toContain("@react-pdf/renderer");
    expect(config.serverExternalPackages).toContain("pdfkit");

    const includes = config.outputFileTracingIncludes ?? {};
    expect(includes["/api/portfolio/cv-pdf"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("pdfkit/js/standard-fonts"),
      ])
    );
    expect(includes["/u/[username]/cv.pdf"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("pdfkit/js/standard-fonts"),
      ])
    );
  });
});

