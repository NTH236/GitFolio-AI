import { z } from "zod";

export const MAX_PROJECT_TITLE_LENGTH = 120;
export const MAX_ONE_LINE_SUMMARY_LENGTH = 160;
export const MIN_CV_HIGHLIGHTS = 3;
export const MAX_CV_HIGHLIGHTS = 4;

export const readmeStructuredDataSchema = z.object({
  badges: z.array(z.string().trim().min(1)),
  features: z.array(z.string().trim().min(1)).min(1),
  prerequisites: z.array(z.string().trim().min(1)),
  installationSteps: z.array(z.string().trim().min(1)).min(1),
  usageExample: z.string().trim().min(1),
});

export type ReadmeStructuredData = z.infer<typeof readmeStructuredDataSchema>;

export const analysisResultSchema = z.object({
  projectTitle: z.string().trim().min(1).max(MAX_PROJECT_TITLE_LENGTH),
  oneLineSummary: z.string().trim().min(1).max(MAX_ONE_LINE_SUMMARY_LENGTH),
  problemSolved: z.string().trim().min(1),
  architectureSummary: z.string().trim().min(1),
  techStack: z.array(z.string().trim().min(1)).min(1),
  cvHighlights: z.array(z.string().trim().min(1)).min(MIN_CV_HIGHLIGHTS).max(MAX_CV_HIGHLIGHTS),
  readmeDraft: readmeStructuredDataSchema,
  evidenceFiles: z.array(z.string().trim().min(1)).min(1),
  confidenceScore: z.number().min(0).max(1),
});

export type AnalysisResult = z.infer<typeof analysisResultSchema>;

export interface CollectedRepoFile {
  path: string;
  content: string;
}

export interface CollectedRepoEvidence {
  languages: Record<string, number>;
  filesRead: CollectedRepoFile[];
  treePaths: string[];
}

export interface GroundedTechEvidence {
  verifiedTokens: Set<string>;
  canonicalNames: Map<string, string>;
  rawDependencies: string[];
  detectedStack: string[];
}

export interface GroundingOutcome {
  groundedResult: AnalysisResult;
  ungroundedFilteredCount: number;
  ungroundedItems: string[];
}

interface TechDefinition {
  canonical: string;
  aliases: readonly string[];
}

const TECH_DEFINITIONS: readonly TechDefinition[] = [
  // Languages & Core Runtimes
  { canonical: "TypeScript", aliases: ["typescript", "ts", "tsx"] },
  { canonical: "JavaScript", aliases: ["javascript", "js", "jsx", "ecmascript", "es6"] },
  { canonical: "Node.js", aliases: ["node", "nodejs", "node.js"] },
  { canonical: "Python", aliases: ["python", "python3", "py"] },
  { canonical: "Go", aliases: ["go", "golang"] },
  { canonical: "Rust", aliases: ["rust", "rustlang"] },
  { canonical: "Java", aliases: ["java", "jdk", "openjdk", "jvm"] },
  { canonical: "Kotlin", aliases: ["kotlin", "kt"] },
  { canonical: "C#", aliases: ["c#", "csharp"] },
  { canonical: ".NET", aliases: [".net", "dotnet", "microsoft.net.sdk"] },
  {
    canonical: "ASP.NET Core",
    aliases: [
      "asp.net core",
      "aspnet core",
      "aspnetcore",
      "microsoft.net.sdk.web",
      "microsoft.aspnetcore.app",
      "microsoft.aspnetcore.openapi",
      "swashbuckle.aspnetcore",
    ],
  },
  {
    canonical: "Entity Framework Core",
    aliases: [
      "entity framework core",
      "ef core",
      "efcore",
      "microsoft.entityframeworkcore",
      "microsoft.entityframeworkcore.sqlserver",
      "microsoft.entityframeworkcore.design",
      "microsoft.entityframeworkcore.sqlite",
      "microsoft.entityframeworkcore.inmemory",
      "npgsql.entityframeworkcore.postgresql",
    ],
  },
  { canonical: "C++", aliases: ["c++", "cpp"] },
  { canonical: "C", aliases: ["c"] },
  { canonical: "Ruby", aliases: ["ruby", "rb"] },
  { canonical: "PHP", aliases: ["php"] },
  { canonical: "Swift", aliases: ["swift"] },
  { canonical: "Dart", aliases: ["dart"] },
  { canonical: "HTML", aliases: ["html", "html5"] },
  { canonical: "CSS", aliases: ["css", "css3", "scss", "sass"] },
  { canonical: "SQL", aliases: ["sql"] },
  { canonical: "Shell", aliases: ["shell", "bash", "sh", "zsh"] },

  // JS / TS Frameworks & Libraries
  { canonical: "Next.js", aliases: ["next", "nextjs", "next.js"] },
  { canonical: "React", aliases: ["react", "react-dom", "reactjs", "react.js"] },
  { canonical: "Vue.js", aliases: ["vue", "vuejs", "vue.js"] },
  { canonical: "Nuxt", aliases: ["nuxt", "nuxtjs", "nuxt.js"] },
  { canonical: "Angular", aliases: ["@angular/core", "angular"] },
  { canonical: "Svelte", aliases: ["svelte", "sveltekit", "@sveltejs/kit"] },
  { canonical: "Express.js", aliases: ["express", "expressjs", "express.js"] },
  { canonical: "NestJS", aliases: ["@nestjs/core", "@nestjs/common", "nestjs", "nest.js"] },
  { canonical: "Fastify", aliases: ["fastify"] },
  { canonical: "Hono", aliases: ["hono"] },
  { canonical: "Tailwind CSS", aliases: ["tailwindcss", "tailwind", "tailwind css"] },
  { canonical: "Prisma", aliases: ["prisma", "@prisma/client", "prisma orm"] },
  { canonical: "Drizzle ORM", aliases: ["drizzle-orm", "drizzle", "drizzle orm"] },
  { canonical: "TypeORM", aliases: ["typeorm"] },
  { canonical: "Sequelize", aliases: ["sequelize"] },
  { canonical: "Zod", aliases: ["zod"] },
  { canonical: "Vitest", aliases: ["vitest"] },
  { canonical: "Jest", aliases: ["jest"] },
  { canonical: "Playwright", aliases: ["playwright", "@playwright/test"] },
  { canonical: "Auth.js", aliases: ["next-auth", "auth.js", "authjs", "nextauth"] },
  { canonical: "Lucide React", aliases: ["lucide-react", "lucide"] },
  { canonical: "Vercel AI SDK", aliases: ["ai", "vercel ai sdk", "ai sdk"] },
  { canonical: "Google Gemini API", aliases: ["@ai-sdk/google", "@google/generative-ai", "gemini", "google gemini"] },
  { canonical: "Groq API", aliases: ["@ai-sdk/groq", "groq-sdk", "groq"] },
  { canonical: "OpenAI API", aliases: ["@ai-sdk/openai", "openai"] },
  { canonical: "Octokit", aliases: ["@octokit/rest", "octokit"] },
  { canonical: "React PDF", aliases: ["@react-pdf/renderer", "react-pdf"] },
  { canonical: "React Markdown", aliases: ["react-markdown", "remark-gfm"] },
  { canonical: "Vite", aliases: ["vite"] },
  { canonical: "GraphQL", aliases: ["graphql", "@apollo/server", "@apollo/client", "apollo"] },
  { canonical: "Socket.IO", aliases: ["socket.io", "socket.io-client", "socketio"] },
  { canonical: "tRPC", aliases: ["@trpc/server", "@trpc/client", "trpc"] },
  { canonical: "Redux", aliases: ["redux", "@reduxjs/toolkit", "react-redux"] },
  { canonical: "Zustand", aliases: ["zustand"] },
  { canonical: "Axios", aliases: ["axios"] },
  { canonical: "ESLint", aliases: ["eslint", "eslint-config-next"] },
  { canonical: "Prettier", aliases: ["prettier"] },
  { canonical: "shadcn/ui", aliases: ["class-variance-authority", "tailwind-merge", "radix-ui", "@radix-ui/react-dialog"] },

  // Python Frameworks & Libraries
  { canonical: "FastAPI", aliases: ["fastapi"] },
  { canonical: "Django", aliases: ["django", "djangorestframework"] },
  { canonical: "Flask", aliases: ["flask"] },
  { canonical: "SQLAlchemy", aliases: ["sqlalchemy"] },
  { canonical: "Pydantic", aliases: ["pydantic"] },
  { canonical: "pytest", aliases: ["pytest"] },
  { canonical: "NumPy", aliases: ["numpy"] },
  { canonical: "Pandas", aliases: ["pandas"] },
  { canonical: "scikit-learn", aliases: ["scikit-learn", "sklearn"] },
  { canonical: "PyTorch", aliases: ["torch", "pytorch"] },
  { canonical: "TensorFlow", aliases: ["tensorflow"] },
  { canonical: "Uvicorn", aliases: ["uvicorn"] },
  { canonical: "Celery", aliases: ["celery"] },
  { canonical: "Alembic", aliases: ["alembic"] },
  { canonical: "Streamlit", aliases: ["streamlit"] },
  { canonical: "LangChain", aliases: ["langchain", "langchain-core"] },

  // Go Frameworks & Libraries
  { canonical: "Gin", aliases: ["github.com/gin-gonic/gin", "gin"] },
  { canonical: "Fiber", aliases: ["github.com/gofiber/fiber", "fiber"] },
  { canonical: "Echo", aliases: ["github.com/labstack/echo", "echo"] },
  { canonical: "Chi", aliases: ["github.com/go-chi/chi", "chi"] },
  { canonical: "GORM", aliases: ["gorm.io/gorm", "gorm"] },
  { canonical: "Cobra", aliases: ["github.com/spf13/cobra", "cobra"] },
  { canonical: "gRPC", aliases: ["google.golang.org/grpc", "grpc", "@grpc/grpc-js"] },

  // Rust Crates
  { canonical: "Axum", aliases: ["axum"] },
  { canonical: "Actix Web", aliases: ["actix-web", "actix"] },
  { canonical: "Rocket", aliases: ["rocket"] },
  { canonical: "Tokio", aliases: ["tokio"] },
  { canonical: "Serde", aliases: ["serde", "serde_json"] },
  { canonical: "SQLx", aliases: ["sqlx"] },
  { canonical: "Diesel", aliases: ["diesel"] },
  { canonical: "Clap", aliases: ["clap"] },

  // Java / Maven
  {
    canonical: "Spring Boot",
    aliases: [
      "spring-boot-starter",
      "spring-boot-starter-web",
      "spring-boot-starter-parent",
      "spring-boot-dependencies",
      "spring boot",
      "springboot",
    ],
  },
  { canonical: "Spring Security", aliases: ["spring-boot-starter-security", "spring-security", "spring security"] },
  { canonical: "Spring Data JPA", aliases: ["spring-boot-starter-data-jpa", "hibernate", "jpa", "spring data jpa"] },
  { canonical: "Maven", aliases: ["maven", "pom.xml"] },
  { canonical: "JUnit", aliases: ["junit", "junit-jupiter"] },
  { canonical: "Lombok", aliases: ["lombok"] },
  { canonical: "Flyway", aliases: ["flyway-core", "flyway"] },

  // Databases & Infrastructure
  { canonical: "PostgreSQL", aliases: ["postgresql", "postgres", "pg", "psycopg2", "psycopg2-binary", "psycopg", "asyncpg", "github.com/jackc/pgx"] },
  { canonical: "MySQL", aliases: ["mysql", "mysql2", "mysql-connector-j", "mysql-connector-java", "pymysql"] },
  { canonical: "SQLite", aliases: ["sqlite", "sqlite3", "better-sqlite3"] },
  { canonical: "MongoDB", aliases: ["mongodb", "mongoose", "pymongo"] },
  { canonical: "Redis", aliases: ["redis", "ioredis", "github.com/redis/go-redis"] },
  { canonical: "Docker", aliases: ["docker", "dockerfile", "docker compose", "docker-compose"] },
  { canonical: "Nginx", aliases: ["nginx"] },
  { canonical: "Kubernetes", aliases: ["kubernetes", "k8s"] },
];

const ALIAS_TO_DEFINITION = new Map<string, TechDefinition>();
for (const def of TECH_DEFINITIONS) {
  ALIAS_TO_DEFINITION.set(normalizeToken(def.canonical), def);
  ALIAS_TO_DEFINITION.set(compactToken(def.canonical), def);
  for (const alias of def.aliases) {
    ALIAS_TO_DEFINITION.set(normalizeToken(alias), def);
    ALIAS_TO_DEFINITION.set(compactToken(alias), def);
  }
}

export function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function compactToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s._-]+/g, "");
}

function stripVersionSuffix(value: string): string {
  return value
    .trim()
    .replace(/\s*\([^)]*\)$/, "")
    .replace(/\s+v?\d+(?:\.(?:\d+|x|\*))*(?:-[a-z0-9.]+)?(?:\s+(?:lts|beta|alpha|rc\d*))?$/i, "")
    .replace(/\s+lts$/i, "")
    .trim();
}

export function normalizeRepoPath(path: string): string {
  return path
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "");
}

function getBaseName(filePath: string): string {
  const normalized = normalizeRepoPath(filePath);
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? normalized : normalized.slice(idx + 1);
}

function registerTech(
  verifiedTokens: Set<string>,
  canonicalNames: Map<string, string>,
  detectedList: string[],
  rawName: string
): void {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return;
  }

  const normalized = normalizeToken(trimmed);
  const compact = compactToken(trimmed);
  const def = ALIAS_TO_DEFINITION.get(normalized) ?? ALIAS_TO_DEFINITION.get(compact);

  if (def) {
    const canonicalNorm = normalizeToken(def.canonical);
    const canonicalCompact = compactToken(def.canonical);
    verifiedTokens.add(canonicalNorm);
    verifiedTokens.add(canonicalCompact);
    canonicalNames.set(canonicalNorm, def.canonical);
    canonicalNames.set(canonicalCompact, def.canonical);

    for (const alias of def.aliases) {
      const aNorm = normalizeToken(alias);
      const aCompact = compactToken(alias);
      verifiedTokens.add(aNorm);
      verifiedTokens.add(aCompact);
      canonicalNames.set(aNorm, def.canonical);
      canonicalNames.set(aCompact, def.canonical);
    }

    if (!detectedList.includes(def.canonical)) {
      detectedList.push(def.canonical);
    }
    return;
  }

  verifiedTokens.add(normalized);
  verifiedTokens.add(compact);
  if (!canonicalNames.has(normalized)) {
    canonicalNames.set(normalized, trimmed);
  }
  if (!canonicalNames.has(compact)) {
    canonicalNames.set(compact, trimmed);
  }
}

function parsePackageJsonDeps(content: string): string[] {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    const deps: string[] = [];
    for (const key of ["dependencies", "devDependencies", "peerDependencies"]) {
      const section = parsed[key];
      if (section && typeof section === "object" && !Array.isArray(section)) {
        for (const pkgName of Object.keys(section as Record<string, unknown>)) {
          deps.push(pkgName);
        }
      }
    }
    return deps;
  } catch {
    // Fallback regex extraction if truncated package.json cannot be parsed as complete JSON
    const deps: string[] = [];
    const depLineRegex = /"(@?[a-z0-9._/-]+)"\s*:\s*"[\^~>=<\d*x][^"]*"/gi;
    let match: RegExpExecArray | null = depLineRegex.exec(content);
    while (match !== null) {
      if (match[1]) {
        deps.push(match[1]);
      }
      match = depLineRegex.exec(content);
    }
    return deps;
  }
}

function parseRequirementsTxtDeps(content: string): string[] {
  const deps: string[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split("#")[0]?.trim() ?? "";
    if (!line || line.startsWith("-")) {
      continue;
    }
    const match = /^([A-Za-z0-9._-]+)/.exec(line);
    if (match?.[1]) {
      deps.push(match[1]);
    }
  }
  return deps;
}

function extractQuotedDepsFromArray(arrayBody: string): string[] {
  const deps: string[] = [];
  const quotedRegex = /["']([A-Za-z0-9._-]+)(?:\[[^\]]+\])?(?:\s*[><=!~^;@][^"']*)?["']/g;
  let match: RegExpExecArray | null = quotedRegex.exec(arrayBody);
  while (match !== null) {
    if (match[1]) {
      deps.push(match[1]);
    }
    match = quotedRegex.exec(arrayBody);
  }
  return deps;
}

function parsePyprojectTomlDeps(content: string): string[] {
  const deps: string[] = [];
  const lines = content.split(/\r?\n/);
  let currentSection = "";
  let inDepsArray = false;
  let arrayBuffer = "";

  for (const rawLine of lines) {
    const line = rawLine.split("#")[0]?.trim() ?? "";
    if (!line) {
      continue;
    }

    if (line.startsWith("[") && !inDepsArray) {
      const sectionMatch = /^\[([^\]]+)\]/.exec(line);
      currentSection = (sectionMatch?.[1] ?? "").trim().toLowerCase();
      continue;
    }

    if (inDepsArray) {
      arrayBuffer += ` ${line}`;
      if (line.includes("]")) {
        deps.push(...extractQuotedDepsFromArray(arrayBuffer));
        inDepsArray = false;
        arrayBuffer = "";
      }
      continue;
    }

    // PEP 621: [project] dependencies = [ ... ]
    if (currentSection === "project") {
      const depAssign = /^dependencies\s*=\s*\[(.*)$/i.exec(line);
      if (depAssign) {
        const rest = depAssign[1] ?? "";
        if (rest.includes("]")) {
          deps.push(...extractQuotedDepsFromArray(rest));
        } else {
          inDepsArray = true;
          arrayBuffer = rest;
        }
      }
      continue;
    }

    // PEP 621 optional dependencies or PEP 735 dependency-groups
    if (
      currentSection === "project.optional-dependencies" ||
      currentSection === "dependency-groups"
    ) {
      const groupAssign = /^[A-Za-z0-9._-]+\s*=\s*\[(.*)$/.exec(line);
      if (groupAssign) {
        const rest = groupAssign[1] ?? "";
        if (rest.includes("]")) {
          deps.push(...extractQuotedDepsFromArray(rest));
        } else {
          inDepsArray = true;
          arrayBuffer = rest;
        }
      }
      continue;
    }

    // Poetry dependency tables: [tool.poetry.dependencies], [tool.poetry.dev-dependencies], [tool.poetry.group.*.dependencies]
    if (
      currentSection === "tool.poetry.dependencies" ||
      currentSection === "tool.poetry.dev-dependencies" ||
      /^tool\.poetry\.group\.[^.]+\.dependencies$/.test(currentSection)
    ) {
      const poetryMatch = /^([A-Za-z0-9._-]+)\s*=\s*(?:["'^~>=<\d]|\{)/.exec(line);
      if (poetryMatch?.[1]) {
        deps.push(poetryMatch[1]);
      }
    }
  }

  return deps;
}

function parseGoModDeps(content: string): string[] {
  const deps: string[] = [];
  const lineRegex = /^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]{2,}\/[^\s]+)\s+v\d+/gim;
  let match: RegExpExecArray | null = lineRegex.exec(content);
  while (match !== null) {
    if (match[1]) {
      deps.push(match[1]);
    }
    match = lineRegex.exec(content);
  }
  return deps;
}

function parseCargoTomlDeps(content: string): string[] {
  const deps: string[] = [];
  let inDepsSection = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.split("#")[0]?.trim() ?? "";
    if (!line) {
      continue;
    }
    if (line.startsWith("[")) {
      inDepsSection = /^\[(?:dev-|build-)?dependencies(?:\.[^\]]+)?\]/i.test(line);
      const inlineCrate = /^\[(?:dev-|build-)?dependencies\.([A-Za-z0-9_-]+)\]/i.exec(line);
      if (inlineCrate?.[1]) {
        deps.push(inlineCrate[1]);
      }
      continue;
    }
    if (inDepsSection) {
      const crateMatch = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
      if (crateMatch?.[1]) {
        deps.push(crateMatch[1]);
      }
    }
  }
  return deps;
}

function parsePomXmlDeps(content: string): string[] {
  const deps: string[] = [];

  // Detect known framework parents (e.g., spring-boot-starter-parent) without polluting deps with arbitrary parent names
  const parentBlockRegex = /<parent>([\s\S]*?)<\/parent>/gi;
  let parentMatch: RegExpExecArray | null = parentBlockRegex.exec(content);
  while (parentMatch !== null) {
    const parentArtifact = /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/i.exec(parentMatch[1] ?? "");
    if (parentArtifact?.[1]) {
      const candidate = parentArtifact[1];
      if (
        ALIAS_TO_DEFINITION.has(normalizeToken(candidate)) ||
        ALIAS_TO_DEFINITION.has(compactToken(candidate))
      ) {
        deps.push(candidate);
      }
    }
    parentMatch = parentBlockRegex.exec(content);
  }

  // Strip <build> and <reporting> blocks so plugin artifactIds are not treated as runtime dependencies
  const withoutPlugins = content
    .replace(/<build>[\s\S]*?<\/build>/gi, "")
    .replace(/<reporting>[\s\S]*?<\/reporting>/gi, "");

  // Extract only <dependency> elements inside <dependencies> (excludes own project <artifactId>)
  const dependencyBlockRegex = /<dependency>([\s\S]*?)<\/dependency>/gi;
  let depMatch: RegExpExecArray | null = dependencyBlockRegex.exec(withoutPlugins);
  while (depMatch !== null) {
    const artifact = /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/i.exec(depMatch[1] ?? "");
    if (artifact?.[1]) {
      deps.push(artifact[1]);
    }
    depMatch = dependencyBlockRegex.exec(withoutPlugins);
  }

  return deps;
}

function parseCsprojDeps(content: string): string[] {
  const deps: string[] = [];

  const sdkRegex = /<Project\b[^>]*\bSdk\s*=\s*["']([^"']+)["']/i;
  const sdkMatch = sdkRegex.exec(content);
  if (sdkMatch?.[1]) {
    const sdk = sdkMatch[1].trim();
    if (sdk) {
      deps.push(sdk);
    }
  }

  const pkgRegex = /<PackageReference\b[^>]*\bInclude\s*=\s*["']([^"']+)["']/gi;
  let pkgMatch: RegExpExecArray | null = pkgRegex.exec(content);
  while (pkgMatch !== null) {
    const pkgName = pkgMatch[1]?.trim();
    if (pkgName) {
      deps.push(pkgName);
    }
    pkgMatch = pkgRegex.exec(content);
  }

  return deps;
}

function parseDockerfileSignals(content: string): string[] {
  const signals: string[] = ["docker"];
  const fromRegex = /^\s*FROM\s+(?:--platform=\S+\s+)?([^\s:]+)/gim;
  let match: RegExpExecArray | null = fromRegex.exec(content);
  while (match !== null) {
    const image = (match[1] ?? "").toLowerCase();
    const baseImage = image.split("/").pop() ?? image;
    if (baseImage.includes("node")) signals.push("node.js");
    if (baseImage.includes("python")) signals.push("python");
    if (baseImage.includes("postgres")) signals.push("postgresql");
    if (baseImage.includes("golang")) signals.push("go");
    if (baseImage.includes("rust")) signals.push("rust");
    if (baseImage.includes("nginx")) signals.push("nginx");
    if (baseImage.includes("redis")) signals.push("redis");
    if (baseImage.includes("openjdk") || baseImage.includes("temurin") || baseImage.includes("corretto")) {
      signals.push("java");
    }
    if (baseImage.includes("dotnet") || image.includes("/dotnet/")) {
      signals.push(".net");
    }
    match = fromRegex.exec(content);
  }
  return signals;
}

function parsePrismaSchemaSignals(content: string): string[] {
  const signals: string[] = ["prisma"];
  const providerRegex = /provider\s*=\s*"([^"]+)"/gi;
  let match: RegExpExecArray | null = providerRegex.exec(content);
  while (match !== null) {
    const provider = (match[1] ?? "").toLowerCase();
    if (provider === "postgresql" || provider === "postgres") signals.push("postgresql");
    if (provider === "mysql") signals.push("mysql");
    if (provider === "sqlite") signals.push("sqlite");
    if (provider === "mongodb") signals.push("mongodb");
    match = providerRegex.exec(content);
  }
  return signals;
}

export function extractGroundedTechEvidence(evidence: CollectedRepoEvidence): GroundedTechEvidence {
  const verifiedTokens = new Set<string>();
  const canonicalNames = new Map<string, string>();
  const rawDependencies: string[] = [];
  const detectedStack: string[] = [];

  for (const [language, bytes] of Object.entries(evidence.languages)) {
    if (typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0) {
      registerTech(verifiedTokens, canonicalNames, detectedStack, language);
    }
  }

  for (const treePath of evidence.treePaths) {
    const base = getBaseName(treePath).toLowerCase();
    if (base === "dockerfile" || base.startsWith("dockerfile.") || base === "docker-compose.yml" || base === "docker-compose.yaml") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "docker");
    }
    if (base === "schema.prisma") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "prisma");
    }
    if (base.endsWith(".csproj")) {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "c#");
      registerTech(verifiedTokens, canonicalNames, detectedStack, ".net");
    }
  }

  for (const file of evidence.filesRead) {
    const base = getBaseName(file.path).toLowerCase();

    if (base === "package.json") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "node.js");
      for (const dep of parsePackageJsonDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base === "requirements.txt" || /^requirements[-_.].*\.txt$/.test(base)) {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "python");
      for (const dep of parseRequirementsTxtDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base === "pyproject.toml") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "python");
      for (const dep of parsePyprojectTomlDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base === "go.mod") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "go");
      for (const dep of parseGoModDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base === "cargo.toml") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "rust");
      for (const dep of parseCargoTomlDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base === "pom.xml") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "java");
      registerTech(verifiedTokens, canonicalNames, detectedStack, "maven");
      for (const dep of parsePomXmlDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base.endsWith(".csproj")) {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "c#");
      registerTech(verifiedTokens, canonicalNames, detectedStack, ".net");
      for (const dep of parseCsprojDeps(file.content)) {
        rawDependencies.push(dep);
        registerTech(verifiedTokens, canonicalNames, detectedStack, dep);
      }
    } else if (base === "dockerfile" || base.startsWith("dockerfile.")) {
      for (const sig of parseDockerfileSignals(file.content)) {
        registerTech(verifiedTokens, canonicalNames, detectedStack, sig);
      }
    } else if (base === "schema.prisma") {
      for (const sig of parsePrismaSchemaSignals(file.content)) {
        registerTech(verifiedTokens, canonicalNames, detectedStack, sig);
      }
    } else if (base === "docker-compose.yml" || base === "docker-compose.yaml") {
      registerTech(verifiedTokens, canonicalNames, detectedStack, "docker");
    }
  }

  return {
    verifiedTokens,
    canonicalNames,
    rawDependencies,
    detectedStack,
  };
}

function matchVerifiedTech(
  candidate: string,
  grounded: GroundedTechEvidence
): string | null {
  const stripped = stripVersionSuffix(candidate);
  const candidatesToTry = [candidate, stripped];

  for (const value of candidatesToTry) {
    const norm = normalizeToken(value);
    const compact = compactToken(value);

    if (grounded.verifiedTokens.has(norm)) {
      return grounded.canonicalNames.get(norm) ?? value.trim();
    }
    if (grounded.verifiedTokens.has(compact)) {
      return grounded.canonicalNames.get(compact) ?? value.trim();
    }

    const def = ALIAS_TO_DEFINITION.get(norm) ?? ALIAS_TO_DEFINITION.get(compact);
    if (def) {
      const defNorm = normalizeToken(def.canonical);
      if (grounded.verifiedTokens.has(defNorm)) {
        return def.canonical;
      }
    }
  }

  return null;
}

export function groundAnalysisResult(
  result: AnalysisResult,
  collectedEvidence: CollectedRepoEvidence
): GroundingOutcome {
  const grounded = extractGroundedTechEvidence(collectedEvidence);

  const verifiedStack: string[] = [];
  const seenStackLower = new Set<string>();
  const ungroundedItems: string[] = [];

  for (const rawItem of result.techStack) {
    const item = rawItem.trim();
    if (!item) {
      continue;
    }

    const matched = matchVerifiedTech(item, grounded);
    if (matched) {
      const key = matched.toLowerCase();
      if (!seenStackLower.has(key)) {
        seenStackLower.add(key);
        verifiedStack.push(matched);
      }
    } else {
      ungroundedItems.push(item);
    }
  }

  // If AI stack had zero verified items but manifests/languages yielded verified tech, backfill deterministically
  if (verifiedStack.length === 0 && grounded.detectedStack.length > 0) {
    for (const detected of grounded.detectedStack.slice(0, 8)) {
      const key = detected.toLowerCase();
      if (!seenStackLower.has(key)) {
        seenStackLower.add(key);
        verifiedStack.push(detected);
      }
    }
  }

  // Ground evidenceFiles strictly to files actually inspected via read_key_files
  const readFileMap = new Map<string, string>();
  for (const file of collectedEvidence.filesRead) {
    const norm = normalizeRepoPath(file.path);
    if (norm && !readFileMap.has(norm)) {
      readFileMap.set(norm, norm);
    }
  }

  const groundedEvidenceFiles: string[] = [];
  const seenFiles = new Set<string>();
  for (const rawFile of result.evidenceFiles) {
    const norm = normalizeRepoPath(rawFile);
    if (readFileMap.has(norm) && !seenFiles.has(norm)) {
      seenFiles.add(norm);
      groundedEvidenceFiles.push(norm);
    }
  }

  if (groundedEvidenceFiles.length === 0 && readFileMap.size > 0) {
    for (const actualPath of readFileMap.values()) {
      groundedEvidenceFiles.push(actualPath);
    }
  }

  // Ground readmeDraft.badges strictly against verified evidence (prevents fabricated README badges)
  const verifiedBadges: string[] = [];
  const seenBadgesLower = new Set<string>();
  for (const rawBadge of result.readmeDraft.badges) {
    const badge = rawBadge.trim();
    if (!badge) {
      continue;
    }

    const matched = matchVerifiedTech(badge, grounded);
    if (matched) {
      const key = matched.toLowerCase();
      if (!seenBadgesLower.has(key)) {
        seenBadgesLower.add(key);
        verifiedBadges.push(matched);
      }
    } else {
      ungroundedItems.push(badge);
    }
  }

  const clampedConfidence = Math.max(0, Math.min(1, Number(result.confidenceScore.toFixed(3))));

  const groundedResult: AnalysisResult = {
    ...result,
    techStack: verifiedStack,
    readmeDraft: {
      ...result.readmeDraft,
      badges: verifiedBadges,
    },
    evidenceFiles: groundedEvidenceFiles,
    confidenceScore: clampedConfidence,
  };

  return {
    groundedResult,
    ungroundedFilteredCount: ungroundedItems.length,
    ungroundedItems,
  };
}

