"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { cn } from "@/lib/utils";

export const QUOTA_UPDATED_EVENT = "gitfolio:quota-updated";

export interface QuotaUpdateDetail {
  remaining: number;
  limit: number;
}

export interface SidebarQuotaIndicatorProps {
  initialRemaining: number;
  initialLimit: number;
}

export function SidebarQuotaIndicator({
  initialRemaining,
  initialLimit,
}: SidebarQuotaIndicatorProps) {
  const { locale, t } = useLocale();
  const [remaining, setRemaining] = useState(initialRemaining);
  const [limit, setLimit] = useState(initialLimit);

  useEffect(() => {
    setRemaining(initialRemaining);
    setLimit(initialLimit);
  }, [initialRemaining, initialLimit]);

  useEffect(() => {
    function handleQuotaUpdate(event: Event) {
      const customEvent = event as CustomEvent<QuotaUpdateDetail>;
      if (
        customEvent.detail &&
        typeof customEvent.detail.remaining === "number" &&
        typeof customEvent.detail.limit === "number"
      ) {
        setRemaining(Math.max(0, customEvent.detail.remaining));
        setLimit(Math.max(1, customEvent.detail.limit));
      }
    }

    window.addEventListener(QUOTA_UPDATED_EVENT, handleQuotaUpdate);
    return () => {
      window.removeEventListener(QUOTA_UPDATED_EVENT, handleQuotaUpdate);
    };
  }, []);

  const safeLimit = Math.max(1, limit);
  const clampedRemaining = Math.max(0, Math.min(safeLimit, remaining));
  const percentage = Math.round((clampedRemaining / safeLimit) * 100);
  const quotaText =
    locale === "en"
      ? `${clampedRemaining} / ${safeLimit} AI analyses left today`
      : t("nav.quotaLeft", { remaining: clampedRemaining, limit: safeLimit });

  return (
    <div className="flex flex-col gap-xs">
      <div className="flex items-center justify-between">
        <span className="font-label text-label-sm text-light-on-surface-muted tabular-nums">
          {quotaText}
        </span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-light-outline overflow-hidden">
        <div
          className={cn(
            "h-1.5 rounded-full transition-all duration-state-change",
            clampedRemaining <= 2 ? "bg-amber-warning" : "bg-light-primary"
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

