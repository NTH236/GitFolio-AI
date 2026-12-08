import { Output } from "ai";
import { describe, expect, it } from "vitest";
import {
  analysisResultSchema,
  extractGroundedTechEvidence,
  groundAnalysisResult,
  type AnalysisResult,
  type CollectedRepoEvidence,
} from "@/agent/schemas";

function makeValidAnalysis(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    projectTitle: "Smart Campus API",
    oneLineSummary: "TypeScript microservice for real-time classroom occupancy and campus shuttle tracking.",
    problemSolved: "Eliminates manual classroom scheduling and shuttle ETA guesswork for university students.",
    architectureSummary: "Modular Next.js and Prisma backend backed by PostgreSQL and containerized with Docker.",
    techStack: ["Next.js", "TypeScript", "Prisma", "PostgreSQL", "Docker"],
    cvHighlights: [
      "Built REST APIs with Next.js and TypeScript serving campus shuttle schedules.",
      "Modeled relational classroom and sensor tables in PostgreSQL via Prisma ORM.",
      "Containerized full-stack environment with multi-stage Alpine Docker builds.",
    ],
    readmeDraft: {
      badges: ["Next.js", "TypeScript", "PostgreSQL"],
      features: ["Live shuttle tracking", "Classroom occupancy API"],
      prerequisites: ["Node.js 24 LTS", "PostgreSQL 16"],
      installationSteps: ["pnpm install", "pnpm db:migrate", "pnpm dev"],
      usageExample: "curl http://localhost:3000/api/health",
    },
    evidenceFiles: ["package.json", "prisma/schema.prisma", "Dockerfile"],
    confidenceScore: 0.92,
    ...overrides,
  };
}

describe("analysisResultSchema & readmeStructuredDataSchema", () => {
  it("validates a well-formed AnalysisResult and works with ai@7.1.1 Output.object", () => {
    const valid = makeValidAnalysis({ projectTitle: "  Smart Campus API  " });
    const parsed = analysisResultSchema.safeParse(valid);

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.projectTitle).toBe("Smart Campus API");
    }

    const outputSpec = Output.object({ schema: analysisResultSchema });
    expect(outputSpec).toBeDefined();
  });

  it("rejects oneLineSummary > 160 chars, projectTitle > 120 chars, invalid confidenceScore, and missing fields", () => {
    expect(
      analysisResultSchema.safeParse(makeValidAnalysis({ oneLineSummary: "a".repeat(161) })).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse(makeValidAnalysis({ projectTitle: "b".repeat(121) })).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse(makeValidAnalysis({ confidenceScore: 1.01 })).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse(makeValidAnalysis({ confidenceScore: -0.1 })).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse(makeValidAnalysis({ confidenceScore: Number.NaN })).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse(makeValidAnalysis({ cvHighlights: [] })).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse(
        makeValidAnalysis({ cvHighlights: ["1", "2", "3", "4", "5", "6"] })
      ).success
    ).toBe(false);

    expect(
      analysisResultSchema.safeParse({ projectTitle: "Incomplete" }).success
    ).toBe(false);
  });
});

describe("extractGroundedTechEvidence", () => {
  it("extracts dependencies from package.json, Dockerfile, prisma schema, and GitHub languages", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 45000, CSS: 2000 },
      treePaths: ["package.json", "Dockerfile", "prisma/schema.prisma"],
      filesRead: [
        {
          path: "package.json",
          content: JSON.stringify({
            dependencies: {
              next: "^15.5.29",
              react: "^19.3.1",
              "@prisma/client": "^6.19.3",
              zod: "^4.6.7",
            },
            devDependencies: {
              tailwindcss: "^3.4.19",
              vitest: "^5.1.2",
            },
          }),
        },
        {
          path: "prisma/schema.prisma",
          content: 'datasource db { provider = "postgresql" url = env("DATABASE_URL") }',
        },
        {
          path: "Dockerfile",
          content: "FROM node:24-alpine AS base\nWORKDIR /app\n",
        },
      ],
    };

    const grounded = extractGroundedTechEvidence(evidence);

    expect(grounded.detectedStack).toEqual(
      expect.arrayContaining([
        "TypeScript",
        "CSS",
        "Docker",
        "Prisma",
        "Node.js",
        "Next.js",
        "React",
        "Zod",
        "Tailwind CSS",
        "Vitest",
        "PostgreSQL",
      ])
    );
    expect(grounded.rawDependencies).toContain("@prisma/client");
  });

  it("extracts dependencies across Python, Go, Rust, Java/Maven, and truncated package.json", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { Python: 10000, Go: 8000, Rust: 6000, Java: 7000 },
      treePaths: ["docker-compose.yml"],
      filesRead: [
        {
          path: "requirements.txt",
          content: "# backend deps\nfastapi==0.115.0\nuvicorn>=0.30\npsycopg2-binary==2.9.9\n-r extra.txt\n",
        },
        {
          path: "pyproject.toml",
          content: '[project]\ndependencies = ["pydantic[email]>=2.8", "pytest>=8.0"]\n[tool.poetry.dependencies]\nsqlalchemy = "^2.0"\n',
        },
        {
          path: "go.mod",
          content: "module example.com/app\ngo 1.23\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n\tgorm.io/gorm v1.25.12\n)\n",
        },
        {
          path: "Cargo.toml",
          content: '[package]\nname = "demo"\n[dependencies]\naxum = "0.7"\ntokio = { version = "1", features = ["full"] }\n[dependencies.serde]\nversion = "1"\n',
        },
        {
          path: "pom.xml",
          content: "<dependencies><dependency><artifactId>spring-boot-starter-web</artifactId></dependency><dependency><artifactId>lombok</artifactId></dependency></dependencies>",
        },
        {
          path: "web/package.json",
          content: '{"dependencies": {"express": "^4.21.0", "redis": "^4.7.0"\n...[TRUNCATED_AT_6000_CHARS]',
        },
        {
          path: "Dockerfile.api",
          content: "FROM python:3.12-slim\nFROM postgres:16-alpine\nFROM redis:7-alpine\n",
        },
      ],
    };

    const grounded = extractGroundedTechEvidence(evidence);

    expect(grounded.detectedStack).toEqual(
      expect.arrayContaining([
        "Python",
        "Go",
        "Rust",
        "Java",
        "Maven",
        "Docker",
        "FastAPI",
        "Uvicorn",
        "PostgreSQL",
        "Pydantic",
        "pytest",
        "SQLAlchemy",
        "Gin",
        "GORM",
        "Axum",
        "Tokio",
        "Serde",
        "Spring Boot",
        "Lombok",
        "Express.js",
        "Redis",
      ])
    );
  });
});

describe("groundAnalysisResult", () => {
  it("filters hallucinated technologies, maps canonical aliases, and restricts evidenceFiles to actually read files", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { TypeScript: 20000 },
      treePaths: ["package.json", "README.md"],
      filesRead: [
        {
          path: "package.json",
          content: JSON.stringify({
            dependencies: { next: "^15.5.0", react: "^19.0.0", "@prisma/client": "^6.19.0" },
          }),
        },
        {
          path: "README.md",
          content: "# Demo Repo",
        },
      ],
    };

    const aiResult = makeValidAnalysis({
      techStack: [
        "NextJS 15",
        "next.js",
        "TypeScript",
        "@prisma/client",
        "Kubernetes",
        "GraphQL",
        "MongoDB",
      ],
      evidenceFiles: ["package.json", "./README.md", "src/fabricated-file.ts"],
    });

    const outcome = groundAnalysisResult(aiResult, evidence);

    expect(outcome.groundedResult.techStack).toEqual(["Next.js", "TypeScript", "Prisma"]);
    expect(outcome.ungroundedFilteredCount).toBe(3);
    expect(outcome.ungroundedItems).toEqual(["Kubernetes", "GraphQL", "MongoDB"]);
    expect(outcome.groundedResult.evidenceFiles).toEqual(["package.json", "README.md"]);
  });

  it("backfills verified stack and evidenceFiles when AI returns only unverified entries", () => {
    const evidence: CollectedRepoEvidence = {
      languages: { Python: 5000 },
      treePaths: ["requirements.txt"],
      filesRead: [
        { path: "requirements.txt", content: "fastapi==0.115.0\npytest==8.3.0\n" },
      ],
    };

    const aiResult = makeValidAnalysis({
      techStack: ["Kubernetes", "Elixir"],
      evidenceFiles: ["nonexistent/file.py"],
    });

    const outcome = groundAnalysisResult(aiResult, evidence);

    expect(outcome.ungroundedFilteredCount).toBe(2);
    expect(outcome.groundedResult.techStack).toEqual(
      expect.arrayContaining(["Python", "FastAPI", "pytest"])
    );
    expect(outcome.groundedResult.evidenceFiles).toEqual(["requirements.txt"]);
  });
});

