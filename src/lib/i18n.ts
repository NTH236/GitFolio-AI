export type Locale = "en" | "vi";

export const SUPPORTED_LOCALES = ["en", "vi"] as const;
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "gitfolio_locale";

/**
 * Normalizes an arbitrary locale value into a supported Locale ("en" | "vi").
 * Accepts regional variants such as "vi-VN", "vi_VN", "en-US", and falls back
 * safely to DEFAULT_LOCALE ("en") for unsupported or non-string values.
 */
export function normalizeLocale(value: unknown): Locale {
  if (typeof value !== "string") {
    return DEFAULT_LOCALE;
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "vi" ||
    normalized.startsWith("vi-") ||
    normalized.startsWith("vi_")
  ) {
    return "vi";
  }
  if (
    normalized === "en" ||
    normalized.startsWith("en-") ||
    normalized.startsWith("en_")
  ) {
    return "en";
  }
  return DEFAULT_LOCALE;
}

const EN_TRANSLATIONS = {
  // Common actions & states
  "common.save": "Save",
  "common.saveChanges": "Save Changes",
  "common.saved": "Saved",
  "common.saving": "Saving...",
  "common.unsavedChanges": "Unsaved changes",
  "common.saveFailed": "Save failed",
  "common.clear": "Clear",
  "common.retry": "Retry",
  "common.remove": "Remove",
  "common.add": "Add",
  "common.copied": "Copied!",
  "common.active": "Active",
  "common.disabled": "Disabled",
  "common.dismissError": "Dismiss error",
  "common.dismissNotice": "Dismiss notice",
  "common.dismissWarning": "Dismiss fallback warning",
  "common.languageSwitcher": "Language switcher",
  "common.switchToEnglish": "Switch language to English",
  "common.switchToVietnamese": "Switch language to Vietnamese",
  "common.error.clipboardUnavailable":
    "Clipboard access is unavailable in this browser context.",
  "common.error.clipboardFailed":
    "Failed to copy Markdown to clipboard. Please copy manually.",

  // Relative Time Formatting
  "time.never": "Never",
  "time.unknown": "Unknown",
  "time.justNow": "just now",
  "time.minAgo": "1 min ago",
  "time.minsAgo": "{count} mins ago",
  "time.hoursAgo": "{count}h ago",
  "time.daysAgo": "{count}d ago",
  "time.weeksAgo": "{count}w ago",
  "time.monthsAgo": "{count}mo ago",
  "time.yearsAgo": "{count}y ago",

  // Navigation & Sidebar
  "nav.repositories": "Repositories",
  "nav.cvBuilder": "CV Builder",
  "nav.readmeStudio": "README Studio",
  "nav.portfolioEditor": "Portfolio Editor",
  "nav.githubConnected": "GitHub Connected",
  "nav.signOut": "Sign out",
  "nav.quotaLeft": "{remaining} / {limit} AI analyses left today",

  // Unsaved Navigation Guard Modal
  "modal.unsavedTitle": "Unsaved changes in {page}",
  "modal.unsavedBody":
    "You have unsaved edits that will be lost if you leave this page. Save your changes before navigating away?",
  "modal.stayOnPage": "Stay on Page",
  "modal.discardChanges": "Discard Changes",
  "modal.saveAndLeave": "Save & Leave",
  "modal.page.cvBuilder": "CV Builder",
  "modal.page.readmeStudio": "README Studio",
  "modal.page.profileReadme": "Profile README",

  // Landing Page (/)
  "landing.nav.howItWorks": "How it Works",
  "landing.nav.outputs": "Outputs",
  "landing.nav.liveExample": "Live Example",
  "landing.cta.goToDashboard": "Go to Dashboard",
  "landing.cta.continueGithub": "Continue with GitHub",
  "landing.cta.signInShort": "Sign in",
  "landing.cta.signInFree": "Sign in with GitHub — Free",
  "landing.cta.previewSample": "Preview Sample Portfolio",
  "landing.hero.badge": "Built for IT Students & Junior Developers",
  "landing.hero.title":
    "Turn Your GitHub Repos Into a Job-Ready CV, README & Portfolio.",
  "landing.hero.subtitle":
    "Stop digging through old repositories to fill out blank CV templates. Our AI Agent inspects your real code, extracts verified tech stacks, and generates ATS PDFs and polished README.md files automatically.",
  "landing.mockup.verified": "Verified",
  "landing.mockup.grounded": "AI Agent grounded in source",
  "landing.mockup.cvTitle": "1-Page ATS CV PDF",
  "landing.mockup.cvMeta": "STAR bullets & skills",
  "landing.mockup.readmeTitle": "Structured README.md",
  "landing.mockup.readmeMeta": "Badges & setup steps",
  "landing.mockup.portfolioTitle": "Public /u/username Portfolio",
  "landing.mockup.portfolioMeta": "Light & Dark SSR themes",
  "landing.how.title": "How It Works",
  "landing.how.subtitle":
    "From raw repositories to recruiter-ready artifacts in under 5 minutes.",
  "landing.how.step1Title": "1. Connect GitHub",
  "landing.how.step1Desc":
    "Sync & rank public repos automatically by relevance score, language coverage, and recent commit activity.",
  "landing.how.step2Title": "2. AI Agent Inspects Code",
  "landing.how.step2Desc":
    "Reads tree, package.json, README & commits with grounded tech stack extraction — zero hallucination.",
  "landing.how.step3Title": "3. Edit, Export & Publish",
  "landing.how.step3Desc":
    "Download your 1-page ATS PDF, copy clean README.md files, and publish your live portfolio link.",
  "landing.outputs.title": "Three Job-Ready Outputs",
  "landing.outputs.subtitle":
    "Every output stays synchronized with your verified GitHub engineering work.",
  "landing.outputs.cvTitle": "CV Builder",
  "landing.outputs.cvDesc":
    "Split-pane editor with aggregated skills, STAR bullets, and live 1-page A4 ATS preview.",
  "landing.outputs.readmeTitle": "README GFM Preview",
  "landing.outputs.readmeDesc":
    "Raw Markdown side-by-side with live GitHub Flavored Markdown, badges, and bash blocks.",
  "landing.outputs.portfolioTitle": "Dark / Light Portfolio Themes",
  "landing.outputs.portfolioDescPrefix":
    "Switch between Minimal Light and Developer Dark at",
  "landing.footer.copy": "© 2026 GitFolio AI. Grounded in real GitHub code.",
  "landing.footer.githubRepo": "GitHub Repository",

  // 4-Step Workflow Stepper
  "stepper.label": "4-Step Workflow",
  "stepper.step1.title": "Sync & Analyze Repos",
  "stepper.step1.doneSingle": "{count} repo analyzed",
  "stepper.step1.donePlural": "{count} repos analyzed",
  "stepper.step1.pending": "Pick up to 6 repos below",
  "stepper.step2.title": "Build & Export CV",
  "stepper.step2.desc": "Customize & download ATS PDF",
  "stepper.step3.title": "Polish README.md",
  "stepper.step3.desc": "Live GFM badges & setup docs",
  "stepper.step4.title": "Publish Portfolio",
  "stepper.step4.done": "Live public page active",
  "stepper.step4.pending": "Toggle live at /u/username",
  "stepper.next.noRepos":
    "Sync your GitHub repositories and select up to 6 projects to analyze with AI.",
  "stepper.next.readyToBuild":
    "Your repositories are ready — generate your ATS CV or publish your live portfolio.",
  "stepper.next.openCv": "Open CV Builder",
  "stepper.next.published":
    "Your portfolio is live! You can update your CV, READMEs, or portfolio anytime.",
  "stepper.next.managePortfolio": "Manage Portfolio",

  // Repositories Dashboard (/dashboard)
  "dashboard.title": "Your GitHub Repositories",
  "dashboard.subtitle":
    "Select up to {max} repositories to analyze for your CV, Portfolio, and README.md.",
  "dashboard.lastSynced": "Last synced {time}",
  "dashboard.notSynced": "Not synced yet",
  "dashboard.syncing": "Syncing...",
  "dashboard.syncGithub": "Sync GitHub",
  "dashboard.searchPlaceholder": "Search repositories...",
  "dashboard.showForks": "Show forked repos",
  "dashboard.sort.relevance": "Sort by: Relevance Score",
  "dashboard.sort.updated": "Sort by: Recently Updated",
  "dashboard.sort.stars": "Sort by: Stars",
  "dashboard.filter.all": "All",
  "dashboard.filter.analyzed": "Analyzed",
  "dashboard.filter.notAnalyzed": "Not Analyzed",
  "dashboard.maxSelected":
    "Maximum of {max} repositories selected. Uncheck a selected repository to pick another.",
  "dashboard.empty.title": "No repositories synced yet",
  "dashboard.empty.descPrefix": "Fetch your public GitHub repositories for",
  "dashboard.empty.descSuffix":
    "to rank your strongest projects and prepare them for AI analysis.",
  "dashboard.empty.ctaSyncing": "Syncing Repositories...",
  "dashboard.empty.cta": "Sync GitHub Repositories",
  "dashboard.noMatch": "No repositories match your current search or filter criteria.",
  "dashboard.resetFilters": "Reset Filters",
  "dashboard.selection.count": "{count} of {max} repositories selected",
  "dashboard.selection.analyzing": "Analyzing {current} of {total} repositories...",
  "dashboard.selection.analyzingSingle": "Analyzing {current} of {total} repository...",
  "dashboard.selection.ctaAnalyzing": "Analyzing...",
  "dashboard.selection.cta": "Analyze Selected with AI",
  "dashboard.badge.cachedGemini": "Cached · Gemini",
  "dashboard.badge.groq": "Groq",
  "dashboard.badge.ruleFallback": "Rule Fallback",
  "dashboard.badge.notAnalyzed": "Not Analyzed",
  "dashboard.badge.emptyRepo": "Empty repository",
  "dashboard.badge.analyzing": "Analyzing...",
  "dashboard.badge.failed": "Analysis failed",
  "dashboard.badge.queued": "Queued for AI",
  "dashboard.card.emptyDesc":
    "No source files or package manifests detected. Excluded from AI analysis.",
  "dashboard.card.noDescription": "No description provided.",
  "dashboard.card.score": "Score {score}",
  "dashboard.card.reanalyze": "Re-analyze",
  "dashboard.notice.syncedSingle": "Synced {count} public repository from @{username}.",
  "dashboard.notice.syncedPlural": "Synced {count} public repositories from @{username}.",
  "dashboard.notice.fallbackWarning":
    "Rule Fallback used for {names}: AI providers were temporarily unavailable, so a deterministic draft was generated from repository metadata and manifests. You can still edit every field.",
  "dashboard.notice.analyzedSummary":
    "Analyzed {completed} of {total} repositories{cacheSuffix}.",
  "dashboard.notice.analyzedSummarySingle":
    "Analyzed {completed} of {total} repository{cacheSuffix}.",
  "dashboard.notice.cacheSuffix": " ({cached} served from commit-SHA cache)",
  "dashboard.notice.singleOutcome": "{verb} {repo} via {provider}.",
  "dashboard.error.syncFailed":
    "Unable to sync repositories from GitHub right now. Please try again.",
  "dashboard.error.syncNetwork":
    "Network error while syncing with GitHub. Please check your connection.",
  "dashboard.error.refreshFailed": "Failed to refresh repository list.",
  "dashboard.error.forkNetwork": "Network error while updating fork filter.",
  "dashboard.error.analyzeFailed":
    "Unable to analyze repository right now. Please try again.",
  "dashboard.error.analyzeNetwork":
    "Network error while analyzing repository. Please check your connection.",
  "dashboard.error.partialFailed": "Some repositories failed analysis: {details}",
  "dashboard.error.githubRateLimit": "GitHub API rate limit exceeded.",
  "dashboard.error.rateLimitReset": " Rate limit resets at {time}.",
  "dashboard.error.dailyLimitReached":
    "Daily AI analysis limit reached (10/10 used in 24h).",
  "dashboard.error.quotaReset": " Quota resets at {time}.",
  "dashboard.provider.groqFallback": "Groq (Tier-2 fallback)",

  // CV Builder (/dashboard/cv)
  "cv.title": "Technical CV Builder",
  "cv.repoCountSingle": "Auto-filled from 1 GitHub repo",
  "cv.repoCountPlural": "Auto-filled from {count} GitHub repos",
  "cv.resetFromAi": "Reset from AI",
  "cv.exportPdf": "Export ATS PDF",
  "cv.exporting": "Exporting...",
  "cv.unsavedPrefix": "You have unsaved changes — click",
  "cv.unsavedSuffix": "above so your edits are not lost.",
  "cv.emptyReposBanner":
    "No analyzed repositories yet. You can edit your CV manually and export PDF now, or analyze GitHub repositories first to auto-fill projects and skills.",
  "cv.emptyReposCta": "Analyze Repositories",
  "cv.section.header": "Personal Header",
  "cv.section.skills": "Aggregated Technical Skills",
  "cv.section.projects": "Featured GitHub Projects ({count})",
  "cv.section.education": "Education ({count})",
  "cv.section.experience": "Experience ({count})",
  "cv.field.fullName": "Full Name",
  "cv.field.headline": "Headline",
  "cv.field.email": "Email",
  "cv.field.githubUrl": "GitHub URL",
  "cv.field.linkedinUrl": "LinkedIn URL",
  "cv.field.institution": "University / Institution",
  "cv.field.major": "Major",
  "cv.field.periodOrGpa": "GPA / Grad Period",
  "cv.field.organization": "Organization",
  "cv.field.role": "Role",
  "cv.field.period": "Period",
  "cv.field.highlights": "Highlights (one per line)",
  "cv.skills.languages": "Programming Languages",
  "cv.skills.frameworks": "Frameworks & Libraries",
  "cv.skills.devopsAndDb": "Databases, Infrastructure & Tools",
  "cv.skills.examples": "Examples:",
  "cv.skills.tipPrefix": "Tip:",
  "cv.skills.tipLink": "Analyze GitHub repositories",
  "cv.skills.tipSuffix":
    "to auto-fill verified skills, or add your own directly in each row below.",
  "cv.skills.duplicate": '"{skill}" is already listed in your skills.',
  "cv.skills.capReached": "Maximum of 30 skills per category reached.",
  "cv.projects.emptyPrefix": "No analyzed projects linked yet. Visit",
  "cv.projects.emptySuffix": "to analyze your public GitHub projects.",
  "cv.projects.addTagPlaceholder": "+ tag",
  "cv.projects.highlightsPlaceholder": "- One impact-oriented bullet per line",
  "cv.projects.reanalyzing": "Re-analyzing...",
  "cv.projects.reanalyze": "Re-analyze",
  "cv.education.item": "Education #{index}",
  "cv.education.add": "Add Education",
  "cv.experience.item": "Experience #{index}",
  "cv.experience.add": "Add Experience",
  "cv.notice.resetDone":
    "CV refreshed from your latest AI repository analyses while keeping Education and Experience.",
  "cv.notice.ruleFallback":
    "Re-analysis completed using deterministic Rule Fallback while cloud AI providers were unavailable.",
  "cv.badge.geminiGrounded": "Analyzed via Gemini · {pct}% grounded",
  "cv.badge.gemini": "Analyzed via Gemini",
  "cv.badge.groqGrounded": "Analyzed via Groq · {pct}% grounded",
  "cv.badge.groq": "Analyzed via Groq",
  "cv.error.saveFailed": "Unable to save CV changes right now.",
  "cv.error.saveNetwork": "Network error while saving CV changes. Please retry.",
  "cv.error.resetFailed": "Failed to reset CV from AI analyses.",
  "cv.error.resetNetwork": "Network error while resetting CV from AI analyses.",
  "cv.error.exportFailed": "Failed to export ATS PDF.",
  "cv.error.exportNetwork":
    "Network error while generating ATS PDF. Please try again.",
  "cv.error.reanalyzeFailed": "Failed to re-analyze repository.",
  "cv.error.reanalyzeNetwork": "Network error while re-analyzing repository.",

  // README Studio (/dashboard/readme & /dashboard/readme/[repoId])
  "readme.tab.repository": "Repository README",
  "readme.tab.profile": "Profile README",
  "readme.tab.profileWithUser": "Profile README (@{username})",
  "readme.regenerate": "Regenerate",
  "readme.copyMarkdown": "Copy Markdown",
  "readme.saveDraft": "Save Draft",
  "readme.download": "Download README.md",
  "readme.source.metadata": "Metadata Draft · Run AI analysis for deeper docs",
  "readme.source.gemini": "Generated via Gemini{evidence}",
  "readme.source.groq": "Generated via Groq{evidence}",
  "readme.source.ruleFallback": "Rule Fallback{evidence}",
  "readme.source.verifiedAgainst": " · Verified against {file}",
  "readme.pill.badges": "Badges",
  "readme.pill.overview": "Overview",
  "readme.pill.techStack": "Tech Stack",
  "readme.pill.installation": "Installation",
  "readme.pill.usage": "Usage",
  "readme.sectionsCount": "{completed}/{total} sections",
  "readme.warn.unclosedFence": "Unclosed code fence",
  "readme.warn.invalidTable": "Check GFM table columns",
  "readme.editor.rawHeader": "README.md (Raw Markdown)",
  "readme.editor.stats": "{lines} lines · {words} words",
  "readme.editor.previewHeader": "GitHub Preview (GFM)",
  "readme.editor.liveRendered": "Live rendered",
  "readme.empty.desc":
    "Sync and analyze at least one public GitHub repository first so GitFolio AI can generate a polished, grounded GitHub-Flavored Markdown README.md for you.",
  "readme.empty.syncCta": "Sync & Analyze Repositories",
  "readme.empty.profileCta": "Create Profile README",
  "readme.confirm.switchRepo":
    "You have unsaved README edits. Switch repositories and discard changes?",
  "readme.confirm.regenerate":
    "Regenerating will replace your current README content with a fresh template from the latest analysis. Continue?",
  "readme.notice.regenerated": "README.md regenerated from your latest repository analysis.",
  "readme.error.saveFailed": "Unable to save README draft.",
  "readme.error.saveNetwork":
    "Network error while saving README draft. Please try again.",
  "readme.error.regenerateFailed": "Unable to regenerate README.md.",
  "readme.error.regenerateNetwork":
    "Network error while regenerating README.md. Please try again.",

  // Profile README Studio (/dashboard/readme/profile)
  "profileReadme.hydration.aiSingle": "Grounded in {count} analyzed repo",
  "profileReadme.hydration.aiPlural": "Grounded in {count} analyzed repos",
  "profileReadme.hydration.metadata": "Metadata & CV draft",
  "profileReadme.hydration.starter": "Starter profile draft",
  "profileReadme.pill.intro": "Intro & Bio",
  "profileReadme.pill.socialLinks": "Social Links",
  "profileReadme.pill.techStack": "Tech Stack",
  "profileReadme.pill.languageStats": "Language Stats",
  "profileReadme.pill.featuredProjects": "Featured Projects",
  "profileReadme.guidance.prefix":
    "Want richer, AI-grounded project highlights and tech badges? Sync & analyze your repositories or fill out your skills in CV Builder, then click",
  "profileReadme.guidance.syncCta": "Sync & Analyze Repositories",
  "profileReadme.guidance.cvCta": "CV Builder",
  "profileReadme.guide.summaryPrefix": "How to publish",
  "profileReadme.guide.summarySuffix": "on GitHub (1-minute guide)",
  "profileReadme.guide.step1Prefix": "Create a new",
  "profileReadme.guide.step1Public": "public",
  "profileReadme.guide.step1Mid": "GitHub repository named exactly",
  "profileReadme.guide.step1PathPrefix": "(so its path is",
  "profileReadme.guide.step1PathSuffix": ") and initialize it with a README.",
  "profileReadme.guide.openGithubNew": "Open github.com/new",
  "profileReadme.guide.step2Prefix": "Click",
  "profileReadme.guide.step2Or": "or",
  "profileReadme.guide.step2Mid": "above and replace the contents of",
  "profileReadme.guide.step2In": "in",
  "profileReadme.guide.step3Prefix": "Commit directly to",
  "profileReadme.guide.step3Suffix":
    "— GitHub will immediately display this README at the top of your profile page.",
  "profileReadme.editor.rawHeader": "{slug}/README.md (Raw Markdown)",
  "profileReadme.editor.previewHeader": "GitHub Profile Preview (GFM)",
  "profileReadme.confirm.regenerate":
    "Regenerating will replace your current Profile README content with a fresh grounded draft from your repositories, CV skills, and portfolio. Continue?",
  "profileReadme.notice.regenerated":
    "Profile README.md regenerated from your latest synced repositories, CV skills, and portfolio.",
  "profileReadme.error.saveFailed": "Unable to save Profile README draft.",
  "profileReadme.error.saveNetwork":
    "Network error while saving Profile README draft. Please try again.",
  "profileReadme.error.regenerateFailed": "Unable to regenerate Profile README.md.",
  "profileReadme.error.regenerateNetwork":
    "Network error while regenerating Profile README.md. Please try again.",
  "profileReadme.projects.summary":
    "Select Featured Projects ({selected}/{max} selected)",
  "profileReadme.projects.hint":
    "Check the repositories you want shown in Featured Projects, then click Apply & Regenerate.",
  "profileReadme.projects.selectAll": "Select up to {max}",
  "profileReadme.projects.clearAll": "Clear all",
  "profileReadme.projects.aiBadge": "AI Analyzed",
  "profileReadme.projects.applyAndRegenerate": "Apply & Regenerate",
  "profileReadme.projects.applying": "Applying...",
  "profileReadme.projects.maxHint": "Maximum {max} featured projects selected.",
  "profileReadme.projects.appliedNotice":
    "Featured Projects updated ({count} selected) and Profile README regenerated.",

  // Portfolio Editor (/dashboard/portfolio)
  "portfolio.title": "Public Portfolio Editor",
  "portfolio.openLive": "Open Live ↗",
  "portfolio.publishToOpen": "Publish to Open ↗",
  "portfolio.publishToOpenTitle": "Publish your portfolio first to open the public page",
  "portfolio.status.published": "Published",
  "portfolio.status.draft": "Draft",
  "portfolio.publishLabel": "Publish",
  "portfolio.callout.livePrefix": "Your portfolio is",
  "portfolio.callout.liveMid": "and live at",
  "portfolio.callout.openLiveCta": "Open Live Portfolio ↗",
  "portfolio.callout.copyUrlCta": "Copy Public URL",
  "portfolio.callout.draftPrefix": "Your portfolio is currently a private",
  "portfolio.callout.draftSuffix":
    "(the public link returns 404). Publish it to generate your shareable page.",
  "portfolio.callout.publishLiveCta": "Publish Live",
  "portfolio.error.goToRepos": "Go to Repositories to analyze projects",
  "portfolio.section.theme": "Theme Selection",
  "portfolio.theme.minimalLight": "Minimal Light",
  "portfolio.theme.developerDark": "Developer Dark",
  "portfolio.section.bioAndLinks": "Profile Bio & Links",
  "portfolio.field.headline": "Headline",
  "portfolio.field.bio": "Bio",
  "portfolio.field.bioPlaceholder": "Write a concise developer bio for recruiters...",
  "portfolio.field.linkedin": "LinkedIn / Website",
  "portfolio.field.showCvDownload": "Show 'Download CV (PDF)' button on public page",
  "portfolio.section.visibleProjects": "Visible Projects",
  "portfolio.projects.shownCount": "{visible} / {total} shown",
  "portfolio.projects.emptyNoRepos": "No analyzed repositories yet",
  "portfolio.projects.emptyNoProjects": "No projects added to portfolio yet",
  "portfolio.projects.emptyDesc":
    "Analyze at least one repository on the Dashboard to showcase featured projects and publish your public page.",
  "portfolio.projects.openDashboard": "Open Repositories Dashboard →",
  "portfolio.notice.published": "Portfolio published live at {url}.",
  "portfolio.notice.unpublished":
    "Portfolio unpublished and switched back to private Draft (returns 404 publicly).",
  "portfolio.notice.saved": "Portfolio changes saved.",
  "portfolio.notice.draftOpenHint":
    "Your portfolio is still a Draft. Click Publish Live or toggle Publish first to open your public page.",
  "portfolio.error.saveFailed":
    "Could not save portfolio settings. Please verify your inputs.",
  "portfolio.error.saveNetwork":
    "Network error while saving portfolio. Please try again.",
} as const;

export type TranslationKey = keyof typeof EN_TRANSLATIONS;

const VI_TRANSLATIONS: Record<TranslationKey, string> = {
  // Common actions & states
  "common.save": "Lưu",
  "common.saveChanges": "Lưu thay đổi",
  "common.saved": "Đã lưu",
  "common.saving": "Đang lưu...",
  "common.unsavedChanges": "Chưa lưu thay đổi",
  "common.saveFailed": "Lưu thất bại",
  "common.clear": "Bỏ chọn",
  "common.retry": "Thử lại",
  "common.remove": "Xóa",
  "common.add": "Thêm",
  "common.copied": "Đã sao chép!",
  "common.active": "Đang dùng",
  "common.disabled": "Vô hiệu hóa",
  "common.dismissError": "Đóng thông báo lỗi",
  "common.dismissNotice": "Đóng thông báo",
  "common.dismissWarning": "Đóng cảnh báo",
  "common.languageSwitcher": "Chuyển đổi ngôn ngữ",
  "common.switchToEnglish": "Chuyển ngôn ngữ sang Tiếng Anh",
  "common.switchToVietnamese": "Chuyển ngôn ngữ sang Tiếng Việt",
  "common.error.clipboardUnavailable":
    "Trình duyệt hiện không hỗ trợ truy cập bộ nhớ tạm (clipboard).",
  "common.error.clipboardFailed":
    "Không thể sao chép Markdown vào bộ nhớ tạm. Vui lòng sao chép thủ công.",

  // Relative Time Formatting
  "time.never": "Chưa bao giờ",
  "time.unknown": "Không rõ",
  "time.justNow": "vừa xong",
  "time.minAgo": "1 phút trước",
  "time.minsAgo": "{count} phút trước",
  "time.hoursAgo": "{count} giờ trước",
  "time.daysAgo": "{count} ngày trước",
  "time.weeksAgo": "{count} tuần trước",
  "time.monthsAgo": "{count} tháng trước",
  "time.yearsAgo": "{count} năm trước",

  // Navigation & Sidebar
  "nav.repositories": "Kho lưu trữ",
  "nav.cvBuilder": "Tạo CV",
  "nav.readmeStudio": "Trình tạo README",
  "nav.portfolioEditor": "Trang Portfolio",
  "nav.githubConnected": "Đã kết nối GitHub",
  "nav.signOut": "Đăng xuất",
  "nav.quotaLeft": "{remaining} / {limit} lượt phân tích AI còn lại hôm nay",

  // Unsaved Navigation Guard Modal
  "modal.unsavedTitle": "Có thay đổi chưa lưu trong {page}",
  "modal.unsavedBody":
    "Bạn có các chỉnh sửa chưa lưu và sẽ bị mất nếu rời trang. Bạn có muốn lưu lại trước khi chuyển trang không?",
  "modal.stayOnPage": "Ở lại trang",
  "modal.discardChanges": "Bỏ thay đổi",
  "modal.saveAndLeave": "Lưu & Rời trang",
  "modal.page.cvBuilder": "Tạo CV",
  "modal.page.readmeStudio": "Trình tạo README",
  "modal.page.profileReadme": "README Hồ sơ",

  // Landing Page (/)
  "landing.nav.howItWorks": "Cách hoạt động",
  "landing.nav.outputs": "Sản phẩm đầu ra",
  "landing.nav.liveExample": "Ví dụ trực tiếp",
  "landing.cta.goToDashboard": "Vào Bảng điều khiển",
  "landing.cta.continueGithub": "Tiếp tục với GitHub",
  "landing.cta.signInShort": "Đăng nhập",
  "landing.cta.signInFree": "Đăng nhập bằng GitHub — Miễn phí",
  "landing.cta.previewSample": "Xem mẫu Portfolio",
  "landing.hero.badge": "Dành cho Sinh viên CNTT & Lập trình viên Junior",
  "landing.hero.title":
    "Biến Kho GitHub Thành CV, README & Portfolio Chuẩn Tuyển Dụng.",
  "landing.hero.subtitle":
    "Không cần lục lại các kho mã nguồn cũ để điền vào mẫu CV trống. AI Agent sẽ kiểm tra mã nguồn thực tế, trích xuất tech stack đã xác thực và tự động tạo ATS PDF cùng tệp README.md hoàn chỉnh.",
  "landing.mockup.verified": "Đã xác thực",
  "landing.mockup.grounded": "AI Agent kiểm chứng từ mã nguồn",
  "landing.mockup.cvTitle": "CV ATS PDF 1 Trang",
  "landing.mockup.cvMeta": "Gạch đầu dòng STAR & kỹ năng",
  "landing.mockup.readmeTitle": "README.md Chuẩn Cấu Trúc",
  "landing.mockup.readmeMeta": "Huy hiệu & hướng dẫn cài đặt",
  "landing.mockup.portfolioTitle": "Portfolio Công Khai /u/username",
  "landing.mockup.portfolioMeta": "Giao diện Sáng & Tối SSR",
  "landing.how.title": "Cách Hoạt Động",
  "landing.how.subtitle":
    "Từ kho mã nguồn thô đến hồ sơ ứng tuyển hoàn chỉnh chỉ trong dưới 5 phút.",
  "landing.how.step1Title": "1. Kết nối GitHub",
  "landing.how.step1Desc":
    "Tự động đồng bộ và xếp hạng kho công khai theo điểm liên quan, ngôn ngữ lập trình và lịch sử commit gần đây.",
  "landing.how.step2Title": "2. AI Agent Phân Tích Mã Nguồn",
  "landing.how.step2Desc":
    "Đọc cây thư mục, package.json, README & commit để trích xuất tech stack thực tế — không ảo giác.",
  "landing.how.step3Title": "3. Chỉnh Sửa, Xuất & Công Khai",
  "landing.how.step3Desc":
    "Tải xuống ATS PDF 1 trang, sao chép tệp README.md chuẩn mực và xuất bản liên kết Portfolio trực tuyến.",
  "landing.outputs.title": "Ba Sản Phẩm Chuẩn Tuyển Dụng",
  "landing.outputs.subtitle":
    "Mọi đầu ra luôn đồng bộ với các dự án GitHub đã được kiểm chứng của bạn.",
  "landing.outputs.cvTitle": "Trình Tạo CV",
  "landing.outputs.cvDesc":
    "Trình chỉnh sửa chia đôi màn hình với kỹ năng tổng hợp, gạch đầu dòng STAR và bản xem trước A4 ATS 1 trang.",
  "landing.outputs.readmeTitle": "Xem Trước README GFM",
  "landing.outputs.readmeDesc":
    "Soạn thảo Markdown song song với bản xem trước GitHub Flavored Markdown, huy hiệu và khối lệnh bash.",
  "landing.outputs.portfolioTitle": "Giao Diện Portfolio Sáng / Tối",
  "landing.outputs.portfolioDescPrefix":
    "Chuyển đổi giữa Minimal Light và Developer Dark tại",
  "landing.footer.copy": "© 2026 GitFolio AI. Kiểm chứng trực tiếp từ mã nguồn GitHub.",
  "landing.footer.githubRepo": "Kho mã nguồn GitHub",

  // 4-Step Workflow Stepper
  "stepper.label": "Quy trình 4 bước",
  "stepper.step1.title": "Đồng bộ & Phân tích Repo",
  "stepper.step1.doneSingle": "Đã phân tích {count} kho",
  "stepper.step1.donePlural": "Đã phân tích {count} kho",
  "stepper.step1.pending": "Chọn tối đa 6 kho bên dưới",
  "stepper.step2.title": "Tạo & Xuất CV",
  "stepper.step2.desc": "Tùy chỉnh & tải ATS PDF",
  "stepper.step3.title": "Hoàn thiện README.md",
  "stepper.step3.desc": "Huy hiệu GFM & hướng dẫn cài đặt",
  "stepper.step4.title": "Công khai Portfolio",
  "stepper.step4.done": "Trang công khai đang hoạt động",
  "stepper.step4.pending": "Bật công khai tại /u/username",
  "stepper.next.noRepos":
    "Đồng bộ các kho GitHub của bạn và chọn tối đa 6 dự án để phân tích bằng AI.",
  "stepper.next.readyToBuild":
    "Các kho mã nguồn đã sẵn sàng — hãy tạo CV ATS hoặc xuất bản Portfolio trực tuyến.",
  "stepper.next.openCv": "Mở Trình tạo CV",
  "stepper.next.published":
    "Portfolio của bạn đã công khai! Bạn có thể cập nhật CV, README hoặc Portfolio bất kỳ lúc nào.",
  "stepper.next.managePortfolio": "Quản lý Portfolio",

  // Repositories Dashboard (/dashboard)
  "dashboard.title": "Kho Lưu Trữ GitHub Của Bạn",
  "dashboard.subtitle":
    "Chọn tối đa {max} kho mã nguồn để AI phân tích cho CV, Portfolio và README.md của bạn.",
  "dashboard.lastSynced": "Đồng bộ gần nhất {time}",
  "dashboard.notSynced": "Chưa đồng bộ",
  "dashboard.syncing": "Đang đồng bộ...",
  "dashboard.syncGithub": "Đồng bộ GitHub",
  "dashboard.searchPlaceholder": "Tìm kiếm kho lưu trữ...",
  "dashboard.showForks": "Hiện kho đã fork",
  "dashboard.sort.relevance": "Sắp xếp: Điểm liên quan",
  "dashboard.sort.updated": "Sắp xếp: Cập nhật gần nhất",
  "dashboard.sort.stars": "Sắp xếp: Số sao",
  "dashboard.filter.all": "Tất cả",
  "dashboard.filter.analyzed": "Đã phân tích",
  "dashboard.filter.notAnalyzed": "Chưa phân tích",
  "dashboard.maxSelected":
    "Đã chọn tối đa {max} kho lưu trữ. Hãy bỏ chọn một kho để chọn kho khác.",
  "dashboard.empty.title": "Chưa có kho lưu trữ nào được đồng bộ",
  "dashboard.empty.descPrefix": "Tải danh sách kho GitHub công khai của",
  "dashboard.empty.descSuffix":
    "để xếp hạng các dự án nổi bật nhất và chuẩn bị cho bước phân tích AI.",
  "dashboard.empty.ctaSyncing": "Đang đồng bộ kho lưu trữ...",
  "dashboard.empty.cta": "Đồng bộ Kho GitHub",
  "dashboard.noMatch": "Không có kho lưu trữ nào khớp với bộ lọc hoặc từ khóa tìm kiếm.",
  "dashboard.resetFilters": "Đặt lại bộ lọc",
  "dashboard.selection.count": "Đã chọn {count} / {max} kho lưu trữ",
  "dashboard.selection.analyzing": "Đang phân tích {current} / {total} kho lưu trữ...",
  "dashboard.selection.analyzingSingle": "Đang phân tích {current} / {total} kho lưu trữ...",
  "dashboard.selection.ctaAnalyzing": "Đang phân tích...",
  "dashboard.selection.cta": "Phân tích các kho đã chọn bằng AI",
  "dashboard.badge.cachedGemini": "Đã lưu cache · Gemini",
  "dashboard.badge.groq": "Groq",
  "dashboard.badge.ruleFallback": "Dự phòng quy tắc",
  "dashboard.badge.notAnalyzed": "Chưa phân tích",
  "dashboard.badge.emptyRepo": "Kho trống",
  "dashboard.badge.analyzing": "Đang phân tích...",
  "dashboard.badge.failed": "Phân tích thất bại",
  "dashboard.badge.queued": "Đang chờ phân tích AI",
  "dashboard.card.emptyDesc":
    "Không phát hiện tệp mã nguồn hoặc tệp cấu hình. Đã loại khỏi danh sách phân tích AI.",
  "dashboard.card.noDescription": "Chưa có mô tả.",
  "dashboard.card.score": "Điểm {score}",
  "dashboard.card.reanalyze": "Phân tích lại",
  "dashboard.notice.syncedSingle": "Đã đồng bộ {count} kho công khai từ @{username}.",
  "dashboard.notice.syncedPlural": "Đã đồng bộ {count} kho công khai từ @{username}.",
  "dashboard.notice.fallbackWarning":
    "Đã dùng chế độ dự phòng quy tắc cho {names}: nhà cung cấp AI tạm thời gián đoạn nên bản nháp được tạo tự động từ metadata và tệp cấu hình. Bạn vẫn có thể chỉnh sửa mọi mục.",
  "dashboard.notice.analyzedSummary":
    "Đã phân tích {completed} / {total} kho lưu trữ{cacheSuffix}.",
  "dashboard.notice.analyzedSummarySingle":
    "Đã phân tích {completed} / {total} kho lưu trữ{cacheSuffix}.",
  "dashboard.notice.cacheSuffix": " ({cached} lấy từ bộ nhớ đệm commit-SHA)",
  "dashboard.notice.singleOutcome": "{verb} {repo} qua {provider}.",
  "dashboard.error.syncFailed":
    "Không thể đồng bộ kho lưu trữ từ GitHub lúc này. Vui lòng thử lại.",
  "dashboard.error.syncNetwork":
    "Lỗi mạng khi đồng bộ với GitHub. Vui lòng kiểm tra kết nối.",
  "dashboard.error.refreshFailed": "Không thể làm mới danh sách kho lưu trữ.",
  "dashboard.error.forkNetwork": "Lỗi mạng khi cập nhật bộ lọc kho fork.",
  "dashboard.error.analyzeFailed":
    "Không thể phân tích kho lưu trữ lúc này. Vui lòng thử lại.",
  "dashboard.error.analyzeNetwork":
    "Lỗi mạng khi phân tích kho lưu trữ. Vui lòng kiểm tra kết nối.",
  "dashboard.error.partialFailed": "Một số kho phân tích thất bại: {details}",
  "dashboard.error.githubRateLimit": "Đã vượt giới hạn gọi GitHub API.",
  "dashboard.error.rateLimitReset": " Giới hạn sẽ đặt lại lúc {time}.",
  "dashboard.error.dailyLimitReached":
    "Đã hết lượt phân tích AI trong ngày (đã dùng 10/10 trong 24 giờ).",
  "dashboard.error.quotaReset": " Lượt phân tích sẽ đặt lại lúc {time}.",
  "dashboard.provider.groqFallback": "Groq (Dự phòng tầng 2)",

  // CV Builder (/dashboard/cv)
  "cv.title": "Trình Tạo CV Kỹ Thuật",
  "cv.repoCountSingle": "Tự điền từ 1 kho GitHub",
  "cv.repoCountPlural": "Tự điền từ {count} kho GitHub",
  "cv.resetFromAi": "Đặt lại từ AI",
  "cv.exportPdf": "Xuất ATS PDF",
  "cv.exporting": "Đang xuất...",
  "cv.unsavedPrefix": "Bạn có thay đổi chưa lưu — hãy nhấn",
  "cv.unsavedSuffix": "ở phía trên để không bị mất chỉnh sửa.",
  "cv.emptyReposBanner":
    "Chưa có kho lưu trữ nào được phân tích. Bạn có thể tự chỉnh sửa CV và xuất PDF ngay, hoặc phân tích các kho GitHub trước để tự động điền dự án và kỹ năng.",
  "cv.emptyReposCta": "Phân tích Kho lưu trữ",
  "cv.section.header": "Thông tin cá nhân",
  "cv.section.skills": "Kỹ năng kỹ thuật tổng hợp",
  "cv.section.projects": "Dự án GitHub nổi bật ({count})",
  "cv.section.education": "Học vấn ({count})",
  "cv.section.experience": "Kinh nghiệm ({count})",
  "cv.field.fullName": "Họ và tên",
  "cv.field.headline": "Tiêu đề nghề nghiệp",
  "cv.field.email": "Email",
  "cv.field.githubUrl": "Liên kết GitHub",
  "cv.field.linkedinUrl": "Liên kết LinkedIn",
  "cv.field.institution": "Trường Đại học / Cơ sở đào tạo",
  "cv.field.major": "Chuyên ngành",
  "cv.field.periodOrGpa": "GPA / Thời gian tốt nghiệp",
  "cv.field.organization": "Tổ chức / Công ty",
  "cv.field.role": "Vị trí",
  "cv.field.period": "Thời gian",
  "cv.field.highlights": "Điểm nổi bật (mỗi dòng một ý)",
  "cv.skills.languages": "Ngôn ngữ lập trình",
  "cv.skills.frameworks": "Framework & Thư viện",
  "cv.skills.devopsAndDb": "Cơ sở dữ liệu, Hạ tầng & Công cụ",
  "cv.skills.examples": "Ví dụ:",
  "cv.skills.tipPrefix": "Mẹo:",
  "cv.skills.tipLink": "Phân tích kho GitHub",
  "cv.skills.tipSuffix":
    "để tự động điền kỹ năng đã kiểm chứng, hoặc tự thêm trực tiếp vào từng mục bên dưới.",
  "cv.skills.duplicate": '"{skill}" đã có trong danh sách kỹ năng của bạn.',
  "cv.skills.capReached": "Đã đạt giới hạn tối đa 30 kỹ năng cho mỗi nhóm.",
  "cv.projects.emptyPrefix": "Chưa có dự án đã phân tích nào. Truy cập",
  "cv.projects.emptySuffix": "để phân tích các kho GitHub công khai của bạn.",
  "cv.projects.addTagPlaceholder": "+ thẻ",
  "cv.projects.highlightsPlaceholder": "- Mỗi dòng một gạch đầu dòng nêu tác động dự án",
  "cv.projects.reanalyzing": "Đang phân tích lại...",
  "cv.projects.reanalyze": "Phân tích lại",
  "cv.education.item": "Học vấn #{index}",
  "cv.education.add": "Thêm học vấn",
  "cv.experience.item": "Kinh nghiệm #{index}",
  "cv.experience.add": "Thêm kinh nghiệm",
  "cv.notice.resetDone":
    "Đã làm mới CV từ kết quả phân tích AI mới nhất nhưng vẫn giữ nguyên Học vấn và Kinh nghiệm.",
  "cv.notice.ruleFallback":
    "Đã phân tích lại bằng chế độ dự phòng quy tắc do nhà cung cấp AI tạm thời gián đoạn.",
  "cv.badge.geminiGrounded": "Phân tích qua Gemini · {pct}% kiểm chứng",
  "cv.badge.gemini": "Phân tích qua Gemini",
  "cv.badge.groqGrounded": "Phân tích qua Groq · {pct}% kiểm chứng",
  "cv.badge.groq": "Phân tích qua Groq",
  "cv.error.saveFailed": "Không thể lưu thay đổi CV lúc này.",
  "cv.error.saveNetwork": "Lỗi mạng khi lưu thay đổi CV. Vui lòng thử lại.",
  "cv.error.resetFailed": "Không thể đặt lại CV từ kết quả phân tích AI.",
  "cv.error.resetNetwork": "Lỗi mạng khi đặt lại CV từ kết quả phân tích AI.",
  "cv.error.exportFailed": "Không thể xuất tệp ATS PDF.",
  "cv.error.exportNetwork": "Lỗi mạng khi tạo tệp ATS PDF. Vui lòng thử lại.",
  "cv.error.reanalyzeFailed": "Không thể phân tích lại kho lưu trữ.",
  "cv.error.reanalyzeNetwork": "Lỗi mạng khi phân tích lại kho lưu trữ.",

  // README Studio (/dashboard/readme & /dashboard/readme/[repoId])
  "readme.tab.repository": "README Kho mã nguồn",
  "readme.tab.profile": "README Hồ sơ",
  "readme.tab.profileWithUser": "README Hồ sơ (@{username})",
  "readme.regenerate": "Tạo lại",
  "readme.copyMarkdown": "Sao chép Markdown",
  "readme.saveDraft": "Lưu bản nháp",
  "readme.download": "Tải README.md",
  "readme.source.metadata": "Bản nháp Metadata · Chạy phân tích AI để có tài liệu chi tiết hơn",
  "readme.source.gemini": "Tạo qua Gemini{evidence}",
  "readme.source.groq": "Tạo qua Groq{evidence}",
  "readme.source.ruleFallback": "Dự phòng quy tắc{evidence}",
  "readme.source.verifiedAgainst": " · Đã kiểm chứng với {file}",
  "readme.pill.badges": "Huy hiệu",
  "readme.pill.overview": "Tổng quan",
  "readme.pill.techStack": "Tech Stack",
  "readme.pill.installation": "Cài đặt",
  "readme.pill.usage": "Cách dùng",
  "readme.sectionsCount": "{completed}/{total} mục",
  "readme.warn.unclosedFence": "Khối mã chưa đóng",
  "readme.warn.invalidTable": "Kiểm tra số cột bảng GFM",
  "readme.editor.rawHeader": "README.md (Markdown thô)",
  "readme.editor.stats": "{lines} dòng · {words} từ",
  "readme.editor.previewHeader": "Xem trước GitHub (GFM)",
  "readme.editor.liveRendered": "Hiển thị trực tiếp",
  "readme.empty.desc":
    "Hãy đồng bộ và phân tích ít nhất một kho GitHub công khai trước để GitFolio AI tạo tệp README.md chuẩn GitHub-Flavored Markdown cho bạn.",
  "readme.empty.syncCta": "Đồng bộ & Phân tích Kho lưu trữ",
  "readme.empty.profileCta": "Tạo README Hồ sơ",
  "readme.confirm.switchRepo":
    "Bạn có chỉnh sửa README chưa lưu. Chuyển kho lưu trữ và bỏ các thay đổi này?",
  "readme.confirm.regenerate":
    "Tạo lại sẽ thay thế nội dung README hiện tại bằng mẫu mới từ bản phân tích gần nhất. Tiếp tục?",
  "readme.notice.regenerated": "Đã tạo lại README.md từ kết quả phân tích mới nhất.",
  "readme.error.saveFailed": "Không thể lưu bản nháp README.",
  "readme.error.saveNetwork": "Lỗi mạng khi lưu bản nháp README. Vui lòng thử lại.",
  "readme.error.regenerateFailed": "Không thể tạo lại README.md.",
  "readme.error.regenerateNetwork": "Lỗi mạng khi tạo lại README.md. Vui lòng thử lại.",

  // Profile README Studio (/dashboard/readme/profile)
  "profileReadme.hydration.aiSingle": "Kiểm chứng từ {count} kho đã phân tích",
  "profileReadme.hydration.aiPlural": "Kiểm chứng từ {count} kho đã phân tích",
  "profileReadme.hydration.metadata": "Bản nháp Metadata & CV",
  "profileReadme.hydration.starter": "Bản nháp khởi đầu",
  "profileReadme.pill.intro": "Giới thiệu & Tiểu sử",
  "profileReadme.pill.socialLinks": "Liên kết mạng xã hội",
  "profileReadme.pill.techStack": "Tech Stack",
  "profileReadme.pill.languageStats": "Thống kê ngôn ngữ",
  "profileReadme.pill.featuredProjects": "Dự án nổi bật",
  "profileReadme.guidance.prefix":
    "Muốn điểm nhấn dự án và huy hiệu công nghệ chính xác hơn từ AI? Hãy đồng bộ & phân tích kho mã nguồn hoặc điền kỹ năng trong Trình tạo CV rồi nhấn",
  "profileReadme.guidance.syncCta": "Đồng bộ & Phân tích Kho lưu trữ",
  "profileReadme.guidance.cvCta": "Tạo CV",
  "profileReadme.guide.summaryPrefix": "Cách đăng tải",
  "profileReadme.guide.summarySuffix": "lên GitHub (hướng dẫn 1 phút)",
  "profileReadme.guide.step1Prefix": "Tạo một kho GitHub",
  "profileReadme.guide.step1Public": "công khai (public)",
  "profileReadme.guide.step1Mid": "mới có tên chính xác là",
  "profileReadme.guide.step1PathPrefix": "(để đường dẫn là",
  "profileReadme.guide.step1PathSuffix": ") và khởi tạo kèm tệp README.",
  "profileReadme.guide.openGithubNew": "Mở github.com/new",
  "profileReadme.guide.step2Prefix": "Nhấn",
  "profileReadme.guide.step2Or": "hoặc",
  "profileReadme.guide.step2Mid": "ở trên rồi thay thế nội dung tệp",
  "profileReadme.guide.step2In": "trong",
  "profileReadme.guide.step3Prefix": "Commit trực tiếp lên nhánh",
  "profileReadme.guide.step3Suffix":
    "— GitHub sẽ hiển thị ngay README này ở đầu trang hồ sơ của bạn.",
  "profileReadme.editor.rawHeader": "{slug}/README.md (Markdown thô)",
  "profileReadme.editor.previewHeader": "Xem trước Hồ sơ GitHub (GFM)",
  "profileReadme.confirm.regenerate":
    "Tạo lại sẽ thay thế nội dung README Hồ sơ hiện tại bằng bản nháp mới từ kho mã nguồn, kỹ năng CV và Portfolio của bạn. Tiếp tục?",
  "profileReadme.notice.regenerated":
    "Đã tạo lại README Hồ sơ từ các kho đã đồng bộ, kỹ năng CV và Portfolio mới nhất.",
  "profileReadme.error.saveFailed": "Không thể lưu bản nháp README Hồ sơ.",
  "profileReadme.error.saveNetwork":
    "Lỗi mạng khi lưu bản nháp README Hồ sơ. Vui lòng thử lại.",
  "profileReadme.error.regenerateFailed": "Không thể tạo lại README Hồ sơ.",
  "profileReadme.error.regenerateNetwork":
    "Lỗi mạng khi tạo lại README Hồ sơ. Vui lòng thử lại.",
  "profileReadme.projects.summary":
    "Chọn Dự án Nổi bật (đã chọn {selected}/{max})",
  "profileReadme.projects.hint":
    "Đánh dấu các kho bạn muốn hiển thị trong Dự án Nổi bật, sau đó nhấn Áp dụng & Tạo lại.",
  "profileReadme.projects.selectAll": "Chọn tối đa {max}",
  "profileReadme.projects.clearAll": "Bỏ chọn hết",
  "profileReadme.projects.aiBadge": "Đã phân tích AI",
  "profileReadme.projects.applyAndRegenerate": "Áp dụng & Tạo lại",
  "profileReadme.projects.applying": "Đang áp dụng...",
  "profileReadme.projects.maxHint": "Đã chọn tối đa {max} dự án nổi bật.",
  "profileReadme.projects.appliedNotice":
    "Đã cập nhật Dự án Nổi bật ({count} dự án) và tạo lại README Hồ sơ.",

  // Portfolio Editor (/dashboard/portfolio)
  "portfolio.title": "Trình Chỉnh Sửa Portfolio Công Khai",
  "portfolio.openLive": "Mở trang trực tuyến ↗",
  "portfolio.publishToOpen": "Công khai để mở ↗",
  "portfolio.publishToOpenTitle": "Hãy công khai Portfolio trước để mở trang công khai",
  "portfolio.status.published": "Đã công khai",
  "portfolio.status.draft": "Bản nháp",
  "portfolio.publishLabel": "Công khai",
  "portfolio.callout.livePrefix": "Portfolio của bạn đang ở trạng thái",
  "portfolio.callout.liveMid": "và hoạt động tại",
  "portfolio.callout.openLiveCta": "Mở Portfolio trực tuyến ↗",
  "portfolio.callout.copyUrlCta": "Sao chép liên kết công khai",
  "portfolio.callout.draftPrefix": "Portfolio của bạn hiện đang là",
  "portfolio.callout.draftSuffix":
    "riêng tư (liên kết công khai trả về 404). Hãy công khai để tạo trang chia sẻ.",
  "portfolio.callout.publishLiveCta": "Công khai ngay",
  "portfolio.error.goToRepos": "Đi tới Kho lưu trữ để phân tích dự án",
  "portfolio.section.theme": "Chọn giao diện",
  "portfolio.theme.minimalLight": "Minimal Light",
  "portfolio.theme.developerDark": "Developer Dark",
  "portfolio.section.bioAndLinks": "Tiểu sử & Liên kết hồ sơ",
  "portfolio.field.headline": "Tiêu đề nghề nghiệp",
  "portfolio.field.bio": "Tiểu sử",
  "portfolio.field.bioPlaceholder": "Viết giới thiệu ngắn gọn dành cho nhà tuyển dụng...",
  "portfolio.field.linkedin": "LinkedIn / Trang cá nhân",
  "portfolio.field.showCvDownload": "Hiển thị nút 'Download CV (PDF)' trên trang công khai",
  "portfolio.section.visibleProjects": "Dự án hiển thị",
  "portfolio.projects.shownCount": "Hiển thị {visible} / {total}",
  "portfolio.projects.emptyNoRepos": "Chưa có kho lưu trữ nào được phân tích",
  "portfolio.projects.emptyNoProjects": "Chưa có dự án nào trong Portfolio",
  "portfolio.projects.emptyDesc":
    "Hãy phân tích ít nhất một kho lưu trữ ở Bảng điều khiển để hiển thị dự án nổi bật và công khai trang của bạn.",
  "portfolio.projects.openDashboard": "Mở Bảng điều khiển Kho lưu trữ →",
  "portfolio.notice.published": "Đã công khai Portfolio trực tuyến tại {url}.",
  "portfolio.notice.unpublished":
    "Đã hủy công khai và chuyển Portfolio về Bản nháp riêng tư (trả về 404 công khai).",
  "portfolio.notice.saved": "Đã lưu thay đổi Portfolio.",
  "portfolio.notice.draftOpenHint":
    "Portfolio của bạn vẫn đang là Bản nháp. Hãy nhấn Công khai ngay hoặc bật nút Công khai trước để mở trang.",
  "portfolio.error.saveFailed":
    "Không thể lưu cài đặt Portfolio. Vui lòng kiểm tra lại thông tin đã nhập.",
  "portfolio.error.saveNetwork": "Lỗi mạng khi lưu Portfolio. Vui lòng thử lại.",
};

export const TRANSLATIONS: Record<Locale, Record<TranslationKey, string>> = {
  en: EN_TRANSLATIONS,
  vi: VI_TRANSLATIONS,
};

/**
 * Pure plain-string translator with safe `{param}` interpolation.
 * Uses a callback replacer so `$&`, `$$`, or `$1` inside param values are
 * inserted verbatim and never evaluated as regex replacement patterns.
 */
export function t(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const safeLocale = normalizeLocale(locale);
  const template = TRANSLATIONS[safeLocale][key] ?? TRANSLATIONS.en[key];
  if (!params) {
    return template;
  }
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) {
      return match;
    }
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

/**
 * Safely reads the persisted locale from Web Storage (or window.localStorage).
 * Never throws during SSR or in restricted browser storage contexts.
 */
export function readStoredLocale(
  storage?: Pick<Storage, "getItem"> | null
): Locale {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== "undefined"
          ? window.localStorage
          : null;
    if (!target) {
      return DEFAULT_LOCALE;
    }
    return normalizeLocale(target.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * Safely writes the normalized locale to Web Storage (or window.localStorage).
 * Returns true on success, false if storage is unavailable or throws.
 */
export function writeStoredLocale(
  locale: Locale,
  storage?: Pick<Storage, "setItem"> | null
): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== "undefined"
          ? window.localStorage
          : null;
    if (!target) {
      return false;
    }
    target.setItem(LOCALE_STORAGE_KEY, normalizeLocale(locale));
    return true;
  } catch {
    return false;
  }
}

