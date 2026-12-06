# UML 2.5 Diagram Selection & PlantUML Specifications
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `UML-GITFOLIO-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **UML Standard** | OMG UML 2.5.1 (PlantUML Syntax, Offline-Compatible) |
| **Language** | English (`en`) |
| **Related Documents** | [SRS.md](./SRS.md), [TECH_STACK.md](./TECH_STACK.md), [PROJECT_WORK_FLOW.md](./PROJECT_WORK_FLOW.md) |

---

## 1. UML Diagram Selection Analysis (14 Standard UML 2.5 Diagrams)

### 1.1 Conclusion: Optimal Count = **6 / 14 Diagrams**
For **GitFolio AI** (a Full-Stack Modular Monolith with a Tool-Calling AI Agent and DevOps CI/CD pipeline), **6 diagrams (3 Structural + 3 Behavioral)** represent the exact engineering minimum-sufficient set required to eliminate Coding Agent hallucination across scope, architecture, database schema, async fallback choreography, state transitions, and container deployment. Adding the remaining 8 diagrams creates redundant maintenance overhead with zero additional guardrail value.

### 1.2 Full Evaluation Matrix (All 14 UML Diagrams)

| # | Diagram Type | Category | Selected? | Rationale for Inclusion / Exclusion |
| :-: | :--- | :--- | :---: | :--- |
| 1 | **Use Case** | Behavioral | **YES** | Locks exact actors, system boundary, and MVP scope (`FR-01`–`FR-08`) so the Coding Agent never invents out-of-scope features (`EXT-01`–`EXT-08`). |
| 2 | **Component** | Structural | **YES** | Enforces strict Modular Monolith boundaries (`UI` → `API Routes` → `Services/Agent` → `Prisma/DB` + External APIs), preventing tight coupling or spaghetti code. |
| 3 | **Class** | Structural | **YES** | Locks exact entity names, column types, foreign keys, enums, and Zod DTO contracts (`User`, `Repository`, `RepoAnalysis`, `Portfolio`, `ReadmeDraft`, `AnalysisResultSchema`). |
| 4 | **Sequence** | Behavioral | **YES** | Specifies exact async execution order for the core pipeline: SHA Cache check → 4-tool AI Agent loop → Gemini → Groq → Rule-based fallback, preventing broken error handling. |
| 5 | **State Machine** | Behavioral | **YES** | Enforces valid lifecycle transitions for `AnalysisJob` (caching/retry/fallback states) and `Portfolio` (`DRAFT` ↔ `PUBLISHED`), eliminating illegal state bugs. |
| 6 | **Deployment** | Structural | **YES** | Defines exact DevOps topology (Local Docker Compose, GitHub Actions CI/CD, Vercel/Render + Neon PostgreSQL + External APIs + Sentry), preventing misconfigured Dockerfiles and env contracts. |
| 7 | **Object** | Structural | NO | Only illustrates a single runtime instance snapshot; concrete JSON payload examples and the Class diagram already cover data structure completely. |
| 8 | **Package** | Structural | NO | Redundant for a single Next.js Modular Monolith; folder boundaries are already captured clearly by the Component diagram and directory tree. |
| 9 | **Composite Structure** | Structural | NO | Designed for complex internal port/connector wiring in embedded or component-assembly architectures; unnecessary overhead for web services. |
| 10 | **Profile** | Structural | NO | Used to extend the UML metamodel with custom DSL stereotypes; this project does not define custom UML metamodels. |
| 11 | **Activity** | Behavioral | NO | High-level workflow branching is already rigorously expressed with stronger precision by the Sequence and State Machine diagrams; adding it duplicates maintenance. |
| 12 | **Communication** | Behavioral | NO | Semantically isomorphic to the Sequence diagram, but far less readable for asynchronous HTTP calls, timeouts, and multi-tier fallback loops. |
| 13 | **Timing** | Behavioral | NO | Intended for hard real-time/embedded hardware systems with strict millisecond signal waveforms; irrelevant to standard HTTP/LLM web applications. |
| 14 | **Interaction Overview** | Behavioral | NO | A macro control diagram stitching together multiple interaction diagrams; overkill when the system has one primary AI analysis interaction pipeline. |

---

## 2. PlantUML Specifications for the 6 Selected Diagrams

### 2.1 Diagram 1 — Use Case Diagram (MVP Scope Boundary)

```plantuml
@startuml
left to right direction
skinparam shadowing false
skinparam packageStyle rectangle

actor "IT Student / Developer\n(Authenticated User)" as User
actor "Recruiter / Visitor\n(Public Viewer)" as Visitor
actor "DevOps / Evaluator" as DevOps
actor "GitHub OAuth & API" as GitHub <<External>>
actor "Cloud LLM API\n(Gemini / Groq)" as LLM <<External>>

rectangle "GitFolio AI System (MVP v1.0.0)" {
  usecase "FR-01: Sign in with GitHub OAuth" as UC1
  usecase "FR-02: Sync, Filter & Rank Public Repos" as UC2
  usecase "FR-03: Analyze Selected Repos via AI Agent" as UC3
  usecase "FR-04: Resolve via SHA Cache / Multi-Tier Fallback" as UC4
  usecase "FR-05: Edit Technical CV & Export ATS PDF" as UC5
  usecase "FR-06: Generate, Preview & Download README.md" as UC6
  usecase "FR-07: Edit & Publish Portfolio (/u/username)" as UC7
  usecase "View Public Portfolio & Download CV" as UC8
  usecase "FR-08: Monitor /api/health & Evaluation Telemetry" as UC9
}

User --> UC1
User --> UC2
User --> UC3
User --> UC5
User --> UC6
User --> UC7

Visitor --> UC8
DevOps --> UC9

UC3 ..> UC4 : <<include>>
UC5 ..> UC3 : <<extend>>
UC6 ..> UC3 : <<extend>>
UC7 ..> UC3 : <<extend>>

UC1 --> GitHub
UC2 --> GitHub
UC3 --> GitHub
UC3 --> LLM
@enduml
```

---

### 2.2 Diagram 2 — Component Diagram (Modular Monolith Architecture)

```plantuml
@startuml
skinparam shadowing false
skinparam componentStyle rectangle

package "Browser Client" {
  [Dashboard & Repo Picker UI] as UI_Dash
  [Split-Pane CV & Portfolio Editor] as UI_Editor
  [README.md GFM Live Previewer] as UI_Readme
  [Public Portfolio SSR View (/u/:user)] as UI_Public
  [ATS PDF Renderer (@react-pdf)] as UI_PDF
}

package "Next.js Full-Stack Application (Node.js Runtime)" {
  package "API & Auth Layer" {
    [Auth.js GitHub OAuth Handler] as API_Auth
    [REST API Route Handlers\n(/api/repos, /api/agent, /api/portfolio,\n/api/readme, /api/health)] as API_Routes
    [Zod Request Validator & Rate Limiter] as API_Guard
  }

  package "Core Services Layer" {
    [GitHub Sync & Ranking Service\n(Octokit)] as SVC_GH
    [CV & Portfolio Service] as SVC_Port
    [README Template Service] as SVC_Readme
    [Telemetry & Health Service] as SVC_Obs
  }

  package "AI Agent & Resilience Layer" {
    [Repo Analyzer Agent\n(Vercel AI SDK + 4 Bounded Tools)] as AGT_Core
    [Zod Structured Output Validator] as AGT_Zod
    [Multi-Tier Fallback Engine\n(SHA Cache -> Groq -> Rule Parser)] as AGT_Fallback
  }

  package "Persistence Layer" {
    [Prisma ORM Client] as DB_Prisma
  }
}

database "PostgreSQL 16\n(Docker Local / Neon Prod)" as DB_PG
cloud "GitHub REST & OAuth API" as EXT_GH
cloud "Primary LLM\n(Google Gemini API)" as EXT_Gemini
cloud "Fallback LLM\n(Groq API)" as EXT_Groq
cloud "Sentry & UptimeRobot" as EXT_Obs

UI_Dash --> API_Routes : HTTPS JSON
UI_Editor --> API_Routes : HTTPS JSON
UI_Editor --> UI_PDF : Client/Stream PDF
UI_Readme --> API_Routes : HTTPS JSON
UI_Public --> SVC_Port : SSR Direct Read

API_Routes --> API_Auth
API_Routes --> API_Guard
API_Guard --> SVC_GH
API_Guard --> AGT_Fallback
API_Guard --> SVC_Port
API_Guard --> SVC_Readme
API_Routes --> SVC_Obs

SVC_GH --> EXT_GH : REST API
SVC_GH --> DB_Prisma

AGT_Fallback --> DB_Prisma : Tier-1 SHA Cache
AGT_Fallback --> AGT_Core : Cache Miss
AGT_Core --> EXT_GH : Tool Calls (Tree/Files/Commits)
AGT_Core --> EXT_Gemini : Primary Inference
AGT_Core --> EXT_Groq : Tier-2 Fallback
AGT_Core --> AGT_Zod : Enforce Schema
AGT_Fallback --> SVC_Obs : Token & Latency Logs

SVC_Port --> DB_Prisma
SVC_Readme --> DB_Prisma
SVC_Obs --> DB_Prisma : DB Ping
SVC_Obs --> EXT_Obs : Runtime Errors

DB_Prisma --> DB_PG : SQL / TLS
@enduml
```

---

### 2.3 Diagram 3 — Class Diagram (Domain Entities, Prisma Schema & Zod Contracts)

```plantuml
@startuml
skinparam shadowing false
skinparam classAttributeIconSize 0

enum AnalysisProvider {
  GEMINI
  GROQ
  RULE_FALLBACK
}

enum AnalysisStatus {
  COMPLETED
  FAILED
}

enum PortfolioTheme {
  MINIMAL_LIGHT
  DEVELOPER_DARK
}

enum PortfolioStatus {
  DRAFT
  PUBLISHED
}

class User {
  +id: String <<PK, cuid>>
  +githubId: String <<UNIQUE>>
  +username: String <<UNIQUE>>
  +displayName: String
  +email: String?
  +avatarUrl: String?
  +headline: String?
  +bio: String?
  +socialLinksJson: Json
  +createdAt: DateTime
  +updatedAt: DateTime
}

class Repository {
  +id: String <<PK, cuid>>
  +userId: String <<FK>>
  +githubRepoId: Int
  +name: String
  +fullName: String
  +description: String?
  +htmlUrl: String
  +defaultBranch: String
  +lastCommitSha: String
  +primaryLanguage: String?
  +languagesJson: Json
  +stars: Int
  +isFork: Boolean
  +relevanceScore: Float
  +pushedAt: DateTime
  +syncedAt: DateTime
}

class RepoAnalysis {
  +id: String <<PK, cuid>>
  +repositoryId: String <<FK>>
  +commitSha: String <<UNIQUE with repositoryId>>
  +providerUsed: AnalysisProvider
  +resultJson: Json
  +promptTokens: Int
  +completionTokens: Int
  +latencyMs: Int
  +status: AnalysisStatus
  +createdAt: DateTime
}

class AnalysisResultSchema <<Zod DTO>> {
  +projectTitle: String
  +oneLineSummary: String
  +problemSolved: String
  +architectureSummary: String
  +techStack: String[]
  +cvHighlights: String[]
  +readmeDraft: ReadmeStructuredData
  +evidenceFiles: String[]
  +confidenceScore: Float
}

class ReadmeStructuredData <<Zod DTO>> {
  +badges: String[]
  +features: String[]
  +prerequisites: String[]
  +installationSteps: String[]
  +usageExample: String
}

class Portfolio {
  +id: String <<PK, cuid>>
  +userId: String <<FK, UNIQUE>>
  +slug: String <<UNIQUE>>
  +theme: PortfolioTheme
  +status: PortfolioStatus
  +cvDataJson: Json
  +publishedAt: DateTime?
  +updatedAt: DateTime
}

class ReadmeDraft {
  +id: String <<PK, cuid>>
  +repositoryId: String <<FK>>
  +userId: String <<FK>>
  +sourceAnalysisId: String? <<FK>>
  +markdownContent: Text
  +updatedAt: DateTime
}

User "1" -- "0..*" Repository : owns >
User "1" -- "1" Portfolio : publishes >
User "1" -- "0..*" ReadmeDraft : edits >
Repository "1" -- "0..*" RepoAnalysis : cached by commitSha >
Repository "1" -- "0..*" ReadmeDraft : documents >
RepoAnalysis "0..1" -- "0..*" ReadmeDraft : initializes >
RepoAnalysis ..> AnalysisResultSchema : validates resultJson >
AnalysisResultSchema *-- ReadmeStructuredData
@enduml
```

---

### 2.4 Diagram 4 — Sequence Diagram (AI Agent Repo Analysis & 3-Tier Resilience)

```plantuml
@startuml
skinparam shadowing false
autonumber

actor "User" as U
participant "Next.js API\n(/api/agent/analyze)" as API
participant "Rate Limiter\n& Validator" as RL
participant "Fallback Engine" as FB
database "PostgreSQL\n(Prisma)" as DB
participant "Repo Analyzer Agent\n(Vercel AI SDK)" as AGT
participant "GitHub REST API\n(Octokit)" as GH
participant "Gemini API\n(Primary)" as GEM
participant "Groq API\n(Tier-2)" as GROQ
participant "Rule-Based Parser\n(Tier-3)" as RULE

U -> API : POST /api/agent/analyze { repositoryId, forceRefresh }
API -> RL : Check Auth Session + Zod Input + Daily Quota (<=10/day)
alt Quota Exceeded or Invalid Input
  RL --> API : 429 Too Many Requests / 400 Bad Request
  API --> U : Error JSON
else Valid Request
  API -> FB : analyzeRepository(repositoryId, forceRefresh)
  FB -> DB : Find Repo + RepoAnalysis(repositoryId, lastCommitSha)

  alt Tier-1 Cache Hit (!forceRefresh && cached != null)
    DB --> FB : Cached RepoAnalysis (0 tokens)
    FB --> API : Return Cached AnalysisResult
    API --> U : 200 OK (source: CACHE)
  else Cache Miss or Force Refresh
    FB -> AGT : runAgent(repoMetadata, maxSteps=5)
    loop Bounded Tool Calling (1..4 steps)
      AGT -> GH : get_repo_tree / read_key_files / get_languages / get_commits
      GH --> AGT : Truncated Repo Evidence (<= 6,000 chars/file)
      AGT -> GEM : Inference + Zod Structured Schema Request
      alt Gemini Success & Valid Zod JSON
        GEM --> AGT : Valid AnalysisResultSchema + Token Metrics
      else Gemini 429 / 503 / Timeout (>20s)
        AGT -> GROQ : Tier-2 Fallback Inference + Zod Schema
        alt Groq Success & Valid Zod JSON
          GROQ --> AGT : Valid AnalysisResultSchema (provider: GROQ)
        else All LLM Providers Unavailable
          AGT --> FB : Throw LLMExhaustedError
          FB -> RULE : parseDeterministic(repoMetadata, manifestFiles, readmeSnippet)
          RULE --> FB : Grounded AnalysisResultSchema (provider: RULE_FALLBACK)
        end
      end
    end

    FB -> DB : Upsert RepoAnalysis(repositoryId, commitSha, resultJson, telemetry)
    FB -> DB : Upsert initial ReadmeDraft if missing
    FB --> API : Final AnalysisResult + Provider Metadata
    API --> U : 200 OK (Populate CV Editor & README Preview)
  end
end
@enduml
```

---

### 2.5 Diagram 5 — State Machine Diagram (Analysis Job & Portfolio Lifecycles)

```plantuml
@startuml
skinparam shadowing false

state "Part A: Repository Analysis Job Lifecycle" as AnalysisLifecycle {
  [*] --> IDLE
  IDLE --> CHECKING_CACHE : triggerAnalyze()

  CHECKING_CACHE --> COMPLETED_CACHED : [SHA cache hit && !forceRefresh]
  CHECKING_CACHE --> FETCHING_EVIDENCE : [cache miss || forceRefresh]

  FETCHING_EVIDENCE --> ANALYZING_PRIMARY_LLM : [repo accessible && size > 0]
  FETCHING_EVIDENCE --> FAILED : [repo 404 / empty / GitHub error]

  ANALYZING_PRIMARY_LLM --> VALIDATING_SCHEMA : [Gemini response received]
  ANALYZING_PRIMARY_LLM --> ANALYZING_SECONDARY_LLM : [Gemini 429 / 503 / timeout]

  ANALYZING_SECONDARY_LLM --> VALIDATING_SCHEMA : [Groq response received]
  ANALYZING_SECONDARY_LLM --> EXECUTING_RULE_FALLBACK : [Groq failed / quota exhausted]

  VALIDATING_SCHEMA --> PERSISTING : [Zod valid && grounded]
  VALIDATING_SCHEMA --> EXECUTING_RULE_FALLBACK : [Zod invalid after 1 retry]

  EXECUTING_RULE_FALLBACK --> PERSISTING : [deterministic JSON built]
  PERSISTING --> COMPLETED : [saved to PostgreSQL]

  COMPLETED_CACHED --> [*]
  COMPLETED --> [*]
  FAILED --> [*]
}

state "Part B: Portfolio Visibility Lifecycle" as PortfolioLifecycle {
  [*] --> DRAFT : auto-created on FR-01 login
  DRAFT --> DRAFT : edit CV / change theme / reorder projects
  DRAFT --> PUBLISHED : publish() [>=1 project & valid slug]
  PUBLISHED --> PUBLISHED : update content / switch theme
  PUBLISHED --> DRAFT : unpublish() [returns 404 on /u/slug]
}
@enduml
```

---

### 2.6 Diagram 6 — Deployment Diagram (DevOps Local, CI/CD & Production Topology)

```plantuml
@startuml
skinparam shadowing false

node "Developer Workstation\n(Dell Latitude 5320 | Arch Linux x86_64\ni5-11th, 16GB RAM, Docker 29.x)" as Local {
  node "Docker Compose Network" as LocalDocker {
    artifact "Next.js Dev Container\n(Node 22/24 LTS)" as LocalApp
    database "PostgreSQL 16-alpine\n(Port 5432)" as LocalPG
  }
  component "Coding Agent + Git CLI\n(Antigravity / pnpm)" as LocalAgent
  LocalAgent --> LocalApp : Edit & Vitest
  LocalApp --> LocalPG : Local TCP
}

node "GitHub Cloud Platform" as GitHubCloud {
  artifact "Git Repository\n(GitFlow: main / develop / feature/*)" as GitRepo
  node "GitHub Actions Runner (ubuntu-latest)" as GHA {
    component "CI Quality Gate\n(Lint, Typecheck, Vitest >=75%,\nGitleaks, Docker Build)" as CI
    component "CD Automation\n(prisma migrate deploy +\nDeploy Trigger)" as CD
  }
  GitRepo --> CI : on pull_request
  GitRepo --> CD : on merge to develop / main
}

cloud "Production Cloud PaaS\n(Vercel or Render/Railway)" as ProdCloud {
  node "Node.js LTS Container / Runtime" as ProdRuntime {
    artifact "GitFolio AI Production Build\n(HTTPS :443 | /api/health)" as ProdApp
  }
}

cloud "Neon Serverless Cloud" as NeonCloud {
  database "PostgreSQL 16 Production\n(TLS 1.3)" as ProdDB
}

cloud "External SaaS & APIs" as ExternalCloud {
  component "GitHub REST & OAuth API" as ExtGH
  component "Google Gemini API (Primary)" as ExtGem
  component "Groq API (Tier-2 Fallback)" as ExtGroq
  component "Sentry (Error Tracking)" as ExtSentry
  component "UptimeRobot (5-min Health Ping)" as ExtUptime
}

LocalAgent --> GitRepo : Push feature/* & Open PR
CD --> ProdDB : Run Prisma Migrations
CD --> ProdApp : Trigger Immutable Deploy
ProdApp --> ProdDB : Prisma Pooled TLS
ProdApp --> ExtGH : HTTPS REST / OAuth
ProdApp --> ExtGem : HTTPS LLM Inference
ProdApp --> ExtGroq : HTTPS Fallback Inference
ProdApp --> ExtSentry : Runtime Exceptions
ExtUptime --> ProdApp : GET /api/health
@enduml
```
