# Stitch UI Reference Mapping & Conversion Rules
## Project: GitFolio AI

| Metadata Field | Details |
| :--- | :--- |
| **Document ID** | `UI-REF-INDEX-001` |
| **Created Date** | `2026-12-05` |
| **Source Root** | `agent/ui_references/stitch_ui_stitch_design_system/` |

---

## 1. Screen-to-Route Mapping (Authoritative)

| Screen # | Stitch HTML Reference Path | Target Next.js Route / Component | SRS Ref |
| :-: | :--- | :--- | :--- |
| **01** | `agent/ui_references/stitch_ui_stitch_design_system/01_landing_page/code.html` | `src/app/page.tsx` | `FR-01` |
| **02** | `agent/ui_references/stitch_ui_stitch_design_system/02_repo_dashboard/code.html` | `src/app/dashboard/page.tsx` | `FR-02`, `FR-03`, `FR-04` |
| **03** | `agent/ui_references/stitch_ui_stitch_design_system/03_cv_builder/code.html` | `src/app/dashboard/cv/page.tsx` + `src/components/cv/*` | `FR-05` |
| **04** | `agent/ui_references/stitch_ui_stitch_design_system/04_readme_studio/code.html` | `src/app/dashboard/readme/[repoId]/page.tsx` + `src/components/readme/*` | `FR-06` |
| **05** | `agent/ui_references/stitch_ui_stitch_design_system/05_portfolio_editor/code.html` | `src/app/dashboard/portfolio/page.tsx` | `FR-07` |
| **06A** | `agent/ui_references/stitch_ui_stitch_design_system/06a_public_portfolio_light/code.html` | `src/components/portfolio/MinimalLightTheme.tsx` (used in `src/app/u/[username]/page.tsx`) | `FR-07` |
| **06B** | `agent/ui_references/stitch_ui_stitch_design_system/06b_public_portfolio_dark/code.html` | `src/components/portfolio/DeveloperDarkTheme.tsx` (used in `src/app/u/[username]/page.tsx`) | `FR-07` |

---

## 2. Mandatory Conversion Rules for Coding Agents
When implementing any UI page from the Stitch HTML references above, Coding Agents MUST follow these 5 rules:
1. **Extract Design Tokens Once (Stage 0):** Port the exact custom colors (`indigo-primary: #4F46E5`, `light-background: #F8FAFC`, `dark-background: #0B1120`, `dark-surface: #111827`, etc.), border radii, and spacing tokens from `01_landing_page/code.html` (`#tailwind-config`) into Next.js Tailwind config / `src/app/globals.css`. **NEVER** include `<script src="https://cdn.tailwindcss.com">`.
2. **Use `next/font/local` (Self-Hosted):** Load self-hosted `Inter` (`src/app/fonts/inter-latin.woff2`) and `JetBrains Mono` (`src/app/fonts/jetbrains-mono-latin.woff2`) via `next/font/local` in `src/app/layout.tsx` instead of CDN `<link>` tags or live `next/font/google` network fetches (ensures 100% deterministic, offline-safe Docker CI builds).
3. **Replace Material Symbols with `lucide-react`:** Convert `<span class="material-symbols-outlined">...</span>` placeholders into semantic `lucide-react` components (per `doc/en/TECH_STACK.md`).
4. **Extract Shared Layout Shell:** Pages `02`, `03`, `04`, and `05` share the authenticated left sidebar (`240px`) — implement it once in `src/app/dashboard/layout.tsx` rather than duplicating sidebar markup across pages.
5. **Bind Real Data & State:** Replace all hardcoded demo strings (`@minhnguyen`, sample repos, sample bullets) with live API / Prisma data, loading skeletons, empty states, and Zod-validated interactive forms.
