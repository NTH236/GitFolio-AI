# Google Stitch UI Design Prompts (Per Page)
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `UI-STITCH-EN-001` |
| **Version** | `1.0.0` |
| **Created Date** | `2026-12-05` |
| **Target Tool** | Google Stitch (`stitch.withgoogle.com`) — Web Desktop (1440px) & Responsive |
| **Output Folder** | Save exported HTML/CSS or PNG screenshots into `agent/ui_references/` |

---

## How to Use These Prompts in Google Stitch
1. Create **one single project** in Google Stitch (e.g., `GitFolio AI`) so Stitch preserves visual consistency across screens.
2. Paste the **Shared Design System** block together with each individual page prompt (or paste the Shared Design System on Prompt #1 and reference the same theme for Prompts #2–#7).
3. Export the approved screens (HTML/Tailwind or PNG screenshots) into `agent/ui_references/` using exact names:
   * `01_landing.png` / `.html`
   * `02_dashboard_repos.png` / `.html`
   * `03_cv_builder.png` / `.html`
   * `04_readme_generator.png` / `.html`
   * `05_portfolio_editor.png` / `.html`
   * `06a_public_portfolio_light.png` / `.html`
   * `06b_public_portfolio_dark.png` / `.html`

---

## Shared Design System (Include in Stitch Project Style)
```text
Design System for "GitFolio AI" (Modern Developer SaaS, inspired by Vercel, Linear, and GitHub):
- Aesthetic: Clean, sharp, minimal, high-information density without clutter, built for Tailwind CSS + shadcn/ui components.
- Typography: Inter for UI headings and body text; JetBrains Mono for repository names, commit SHAs, tech badges, and Markdown code.
- Workspace Colors (Light Mode): Background #F8FAFC, Surface Cards #FFFFFF, Subtle Borders #E2E8F0, Primary Text #0F172A, Muted Text #64748B, Primary Accent Indigo #4F46E5 (hover #4338CA), Success Emerald #10B981, Warning Amber #F59E0B.
- Radius & Elevation: 8px rounded cards, crisp 1px borders, minimal soft shadows, generous whitespace, Lucide-style outline icons.
- Desktop target width: 1440px.
```

---

## Page 1 — Landing Page & GitHub OAuth Entry (`/`)
* **Assigned Requirements:** `FR-01` (GitHub Sign-In entry), value proposition for IT students (CV + `README.md` + Public Portfolio).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a modern, developer-focused desktop landing page (1440px) for "GitFolio AI" — an AI-powered platform that turns a developer's GitHub repositories into an ATS-friendly Technical CV, polished README.md files, and a live Public Portfolio in under 5 minutes.

Style: Clean light mode inspired by Vercel and Linear. Inter + JetBrains Mono typography, #FFFFFF / #F8FAFC surfaces, crisp #E2E8F0 borders, #4F46E5 indigo primary accent.

Structure top to bottom:
1. Top Navigation Bar: Left logo "GitFolio AI" with a small git-branch icon; center links ("How it Works", "Outputs", "Live Example"); right primary dark button with GitHub icon "Continue with GitHub".
2. Hero Section (centered two-column or split visual):
   - Eyebrow pill badge: "Built for IT Students & Junior Developers".
   - Bold headline: "Turn Your GitHub Repos Into a Job-Ready CV, README & Portfolio."
   - Subheadline: "Stop digging through old repositories to fill out blank CV templates. Our AI Agent inspects your real code, extracts verified tech stacks, and generates ATS PDFs and polished README.md files automatically."
   - Primary CTA button (dark #0F172A with GitHub icon): "Sign in with GitHub — Free", Secondary outline button: "Preview Sample Portfolio".
   - Visual mockup card showing a GitHub repo card connected via subtle arrow to 3 output preview cards: "1-Page ATS CV PDF", "Structured README.md", and "Public /u/username Portfolio".
3. "How It Works" 3-Step Horizontal Cards:
   - Step 1: "Connect GitHub" (Sync & rank public repos automatically).
   - Step 2: "AI Agent Inspects Code" (Reads tree, package.json, README & commits with grounded tech stack — zero hallucination).
   - Step 3: "Edit, Export & Publish" (Download ATS PDF, copy README.md, publish live link).
4. Three Output Highlights Grid (clean bento cards with mini UI previews for CV Builder, README GFM Preview, and Dark/Light Portfolio themes).
5. Minimal Footer with copyright and GitHub repository link.
```

---

## Page 2 — Repository Discovery & Selection Dashboard (`/dashboard`)
* **Assigned Requirements:** `FR-02` (Sync, filter, rank public repos), `FR-03` & `FR-04` (Select 1–6 repos & trigger AI Agent analysis with quota/cache status).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a clean desktop web application dashboard (1440px) for "GitFolio AI" where an authenticated IT student selects GitHub repositories for AI analysis.

Style: Light mode SaaS workspace (#F8FAFC background, #FFFFFF cards, #E2E8F0 borders, #4F46E5 indigo accent, Inter + JetBrains Mono).

Layout:
1. Left Fixed Sidebar (240px):
   - Top brand "GitFolio AI".
   - Navigation items with Lucide icons: "Repositories" (active indigo highlight), "CV Builder", "README Studio", "Portfolio Editor".
   - Bottom user card showing GitHub avatar, "@minhnguyen", daily AI quota progress bar ("7 / 10 AI analyses left today"), and Sign Out icon button.
2. Top Page Header:
   - Title: "Your GitHub Repositories" with subtitle "Select up to 6 repositories to analyze for your CV, Portfolio, and README.md."
   - Right actions: timestamp "Last synced 4 mins ago" + outline button with refresh icon "Sync GitHub".
3. Filter & Controls Toolbar:
   - Search input ("Search repositories..."), Toggle switch ("Show forked repos" OFF), Sort dropdown ("Sort by: Relevance Score"), and quick status filter pills ("All", "Analyzed", "Not Analyzed").
4. Repository Cards Grid (2 columns, crisp bordered cards):
   - Each card has: top-left checkbox (checked state with indigo border), monospace repo name ("alpha/smart-campus-api"), relevance score pill ("Score 92"), primary language dot + label ("TypeScript"), star count, last commit short SHA ("#a4f8c12") & updated date, short description, and status badge ("Cached · Gemini" in emerald, "Rule Fallback" in amber, or "Not Analyzed" in gray).
   - Each analyzed card includes quick action links: "Open README" and "Re-analyze".
   - Show 1 disabled/muted card labeled "Empty repository" to illustrate filtering.
5. Sticky Bottom Floating Action Bar (visible when repos are selected):
   - Dark bar (#0F172A) showing "4 of 6 repositories selected", secondary "Clear" button, and primary indigo CTA button with sparkle icon "Analyze Selected with AI".
```

---

## Page 3 — Technical CV Builder & ATS PDF Preview (`/dashboard/cv`)
* **Assigned Requirements:** `FR-05` (Auto-populated CV editing, aggregated skills, project reordering, 1-page ATS PDF export).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a split-pane desktop Technical CV Builder screen (1440px) for "GitFolio AI" inside the authenticated workspace (with the same collapsed or 220px left navigation sidebar, "CV Builder" active).

Style: Crisp light SaaS UI (#F8FAFC canvas, #FFFFFF panels, #E2E8F0 borders, #4F46E5 indigo accent, Inter + JetBrains Mono).

Top Action Bar:
- Left: Title "Technical CV Builder" + subtle badge "Auto-filled from 4 GitHub repos".
- Right: Auto-save status ("Saved"), secondary button "Reset from AI", and primary indigo button with download icon "Export ATS PDF".

Main Split-Pane Workspace (2 columns):
1. Left Column (45% width, scrollable structured form editor):
   - Collapsible Section 1 ("Personal Header"): Inputs for Full Name, Headline ("Final-Year Software Engineering Student"), Email, GitHub URL, LinkedIn URL.
   - Collapsible Section 2 ("Aggregated Technical Skills"): Editable tag pills grouped by category (Languages, Frameworks, DevOps & DB) auto-extracted from analyzed repos, with "+ Add skill" input.
   - Collapsible Section 3 ("Featured GitHub Projects"): List of 3–4 project cards. Each card has: eye visibility toggle, Up/Down reorder arrow buttons, project title input, tech stack chips, editable 3 STAR bullet points textarea, and a subtle metadata pill showing AI source ("Analyzed via Gemini · 92% grounded" or "Rule Fallback") + small "Re-analyze" icon.
   - Collapsible Section 4 ("Education"): University, Major, GPA, Expected Graduation Year inputs.
2. Right Column (55% width, gray #F1F5F9 preview backdrop):
   - Centered realistic white A4 1-page ATS-friendly Technical Resume preview sheet with subtle shadow.
   - Clean single-column black-and-white/navy academic-tech typography: Bold Name & Contact line at top, horizontal section dividers for EDUCATION, TECHNICAL SKILLS, and FEATURED PROJECTS (each showing project title, monospace tech stack, GitHub link, and crisp bullet points).
   - Top-right mini zoom indicator ("100% · 1 Page ATS Ready").
```

---

## Page 4 — `README.md` Generator & GFM Live Preview (`/dashboard/readme/[repoId]`)
* **Assigned Requirements:** `FR-06` (Generate structured, attractive `README.md` with badges, tech stack, setup steps; split raw Markdown + live GFM preview; copy & download).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a split-pane "README.md Studio" screen (1440px) for "GitFolio AI" inside the authenticated workspace ("README Studio" active in left sidebar).

Style: Developer-grade light UI (#F8FAFC background, #FFFFFF panels, #E2E8F0 borders, #4F46E5 indigo accent, Inter + JetBrains Mono).

Top Toolbar:
- Left: Repository selector dropdown ("alpha/gitfolio-ai" with TypeScript dot) + AI source badge ("Generated via Gemini · Verified against package.json").
- Center: Quick section status pills showing completeness ("Badges ✓", "Overview ✓", "Tech Stack ✓", "Installation ✓", "Usage ✓").
- Right: Outline button "Regenerate", Outline button "Copy Markdown", Primary indigo button "Download README.md", and "Save Draft" button.

Main Split-Pane Editor (50% / 50% full-height panels with crisp vertical divider):
1. Left Pane — Raw Markdown Editor:
   - Subtle header bar: "README.md (Raw Markdown)" + line/word count.
   - Clean monospace code-editor styling (#FFFFFF or very soft #F8FAFC with subtle line numbers) showing real Markdown syntax: `# GitFolio AI`, shields.io badge URLs, `## Features`, `## Tech Stack` table, `## Getting Started` bash code block.
2. Right Pane — Live GitHub Flavored Markdown (GFM) Preview:
   - Subtle header bar: "GitHub Preview (GFM)".
   - Crisp GitHub-style rendered README document: Large title, colorful pill-shaped shields.io badges (`Next.js`, `TypeScript`, `PostgreSQL`, `Docker`), clean overview paragraph, bulleted key features, formatted Tech Stack Markdown table, monospace folder structure box, and syntax-highlighted bash installation commands with copy icon.
```

---

## Page 5 — Portfolio Theme & Publishing Editor (`/dashboard/portfolio`)
* **Assigned Requirements:** `FR-07` (Choose between `Minimal Light` & `Developer Dark`, toggle `DRAFT`/`PUBLISHED`, copy `/u/[username]`, live responsive preview).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a split-pane "Portfolio Editor" screen (1440px) for "GitFolio AI" inside the authenticated workspace ("Portfolio Editor" active in left sidebar).

Style: Clean light SaaS workspace (#F8FAFC background, #FFFFFF panels, #E2E8F0 borders, #4F46E5 indigo accent, Inter + JetBrains Mono).

Top Publishing Bar:
- Left: Title "Public Portfolio Editor" + Public URL pill (`gitfolio.app/u/minhnguyen`) with Copy Link icon button and External Open icon button.
- Right: Status indicator pill ("Published" in emerald or "Draft" in gray), Publish Toggle Switch, and primary button "Save Changes".

Main Split Layout (35% Left Configuration Panel / 65% Right Live Preview Canvas):
1. Left Configuration Panel (scrollable):
   - Section "Theme Selection": 2 visual selectable thumbnail cards side by side:
     - Card 1: "Minimal Light" (clean white card thumbnail, active indigo ring).
     - Card 2: "Developer Dark" (sleek dark slate/terminal thumbnail).
   - Section "Profile Bio & Links": Headline input, short Bio textarea, LinkedIn / Website / Email inputs, checkbox "Show 'Download CV PDF' button on public page".
   - Section "Visible Projects": Compact checklist of analyzed repos with Up/Down reorder arrows and toggle switches.
2. Right Live Preview Canvas (#E2E8F0/40 dot-grid backdrop):
   - Top preview toolbar with Desktop (1280px) vs Mobile (375px) viewport switcher icons and fake browser address bar showing `https://gitfolio.app/u/minhnguyen`.
   - Inside the browser frame: live rendered preview of the user's Public Portfolio page updating according to the selected theme.
```

---

## Page 6A — Public Developer Portfolio: `Minimal Light` Theme (`/u/[username]`)
* **Assigned Requirements:** `FR-07` (Recruiter-ready public SSR portfolio, Theme 1: `minimal-light`, responsive, CV download button).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a clean, ultra-minimalist public developer portfolio webpage (1440px, responsive) for the "Minimal Light" theme of "GitFolio AI" at `/u/minhnguyen`.

Style: Crisp editorial light mode (#FFFFFF background, #F8FAFC subtle cards, #E2E8F0 1px borders, #0F172A typography, #4F46E5 subtle accent, Inter + JetBrains Mono). No clutter, designed so recruiters can scan a student's real engineering work in 30 seconds.

Sections (centered max-width 960px container):
1. Header / Hero Profile:
   - Circular avatar (88px), Bold Name ("Nguyen Van Minh"), Role Headline ("Software Engineering Senior · Full-Stack & DevOps Enthusiast"), concise 2-line bio.
   - Row of icon buttons: GitHub, LinkedIn, Email, and a prominent dark CTA button with download icon "Download CV (PDF)".
2. Verified Tech Stack Bar:
   - Small label "VERIFIED FROM GITHUB REPOSITORIES" with clean bordered monospace skill pills (`TypeScript`, `Next.js`, `Node.js`, `PostgreSQL`, `Prisma`, `Docker`, `GitHub Actions`).
3. Featured Projects Grid (2 columns, 4 project cards):
   - Each card includes: Project Title, GitHub stars & primary language dot, 2-line problem & architecture summary, 2 concise impact bullets, grounded tech stack chips at bottom, and "View on GitHub ↗" link.
4. Minimal Footer: "Generated & verified via GitFolio AI" with subtle badge.
```

---

## Page 6B — Public Developer Portfolio: `Developer Dark` Theme (`/u/[username]`)
* **Assigned Requirements:** `FR-07` (Recruiter-ready public SSR portfolio, Theme 2: `developer-dark`).
* **Copy-Paste Prompt for Google Stitch:**

```text
Design a sleek, high-contrast dark mode public developer portfolio webpage (1440px, responsive) for the "Developer Dark" theme of "GitFolio AI" at `/u/minhnguyen`.

Style: Modern dark developer aesthetic inspired by Linear, GitHub Dark, and Raycast. Deep slate background (#0B1120), elevated card surfaces (#111827), crisp subtle borders (#1F2937), crisp white headings (#F8FAFC), muted slate body (#94A3B8), electric indigo/cyan accent (#6366F1 / #38BDF8), Inter + JetBrains Mono.

Sections (centered max-width 1000px container):
1. Terminal-Inspired Top Header Bar: Subtle monospace breadcrumb `~/u/minhnguyen` on left, "Download CV (PDF)" glowing indigo outline button on right.
2. Hero Identity Card:
   - Avatar with subtle indigo ring, Name ("Nguyen Van Minh"), monospace role tag `> Full-Stack & DevOps Engineer (IT Senior)`, concise bio, social links row, and a clean "Open to Internship / Fresher Roles" emerald status dot pill.
3. Verified Tech Stack Matrix:
   - Monospace pill badges grouped cleanly under subtle dark surface panels (`Core`, `Backend & DB`, `DevOps & AI`).
4. Featured Projects Showcase (2-column dark cards with subtle hover border glow):
   - Monospace repo header (`alpha/gitfolio-ai`), star count, short problem & architecture overview, 2–3 crisp technical achievement bullets, grounded tech badges, and direct "Source Code ↗" button.
5. Subtle dark footer: "Built with GitFolio AI · Grounded in GitHub".
```
