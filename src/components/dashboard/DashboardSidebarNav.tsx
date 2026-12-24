"use client";

import { usePathname } from "next/navigation";
import { FileText, FolderOpen, Globe, Terminal } from "lucide-react";
import { GuardedDashboardLink } from "@/components/dashboard/UnsavedChangesContext";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const NAV_ITEMS: ReadonlyArray<{
  href: string;
  labelKey: TranslationKey;
  icon: typeof FolderOpen;
  exact: boolean;
}> = [
  {
    href: "/dashboard",
    labelKey: "nav.repositories",
    icon: FolderOpen,
    exact: true,
  },
  {
    href: "/dashboard/cv",
    labelKey: "nav.cvBuilder",
    icon: FileText,
    exact: false,
  },
  {
    href: "/dashboard/readme",
    labelKey: "nav.readmeStudio",
    icon: Terminal,
    exact: false,
  },
  {
    href: "/dashboard/portfolio",
    labelKey: "nav.portfolioEditor",
    icon: Globe,
    exact: false,
  },
];

export function DashboardSidebarNav() {
  const pathname = usePathname();
  const { t } = useLocale();

  return (
    <nav aria-label="Workspace" className="flex flex-row lg:flex-col gap-xs overflow-x-auto">
      {NAV_ITEMS.map(({ href, labelKey, icon: Icon, exact }) => {
        const isActive = exact ? pathname === href : pathname.startsWith(href);

        return (
          <GuardedDashboardLink
            key={href}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-md px-md py-sm rounded whitespace-nowrap transition-colors duration-state-change",
              isActive
                ? "bg-light-primary-container text-light-on-primary-container"
                : "text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle"
            )}
          >
            <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span className="font-label text-label-lg">{t(labelKey)}</span>
          </GuardedDashboardLink>
        );
      })}
    </nav>
  );
}

