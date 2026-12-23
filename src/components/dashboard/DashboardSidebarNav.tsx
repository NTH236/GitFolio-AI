"use client";

import { usePathname } from "next/navigation";
import { FileText, FolderOpen, Globe, Terminal } from "lucide-react";
import { GuardedDashboardLink } from "@/components/dashboard/UnsavedChangesContext";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Repositories",
    icon: FolderOpen,
    exact: true,
  },
  {
    href: "/dashboard/cv",
    label: "CV Builder",
    icon: FileText,
    exact: false,
  },
  {
    href: "/dashboard/readme",
    label: "README Studio",
    icon: Terminal,
    exact: false,
  },
  {
    href: "/dashboard/portfolio",
    label: "Portfolio Editor",
    icon: Globe,
    exact: false,
  },
] as const;

export function DashboardSidebarNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Workspace" className="flex flex-row lg:flex-col gap-xs overflow-x-auto">
      {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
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
            <span className="font-label text-label-lg">{label}</span>
          </GuardedDashboardLink>
        );
      })}
    </nav>
  );
}

