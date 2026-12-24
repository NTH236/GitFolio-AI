"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/i18n/LocaleProvider";

export function SidebarConnectionStatus() {
  const { t } = useLocale();
  return (
    <div className="font-label text-label-sm text-light-on-surface-muted truncate">
      {t("nav.githubConnected")}
    </div>
  );
}

export function SidebarSignOutButton() {
  const { t } = useLocale();
  const label = t("nav.signOut");
  return (
    <Button
      type="submit"
      variant="icon"
      size="icon"
      aria-label={label}
      title={label}
      className="shrink-0"
    >
      <LogOut className="w-4 h-4" aria-hidden="true" />
    </Button>
  );
}

