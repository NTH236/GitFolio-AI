"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/i18n/LocaleProvider";

export interface UnsavedGuardConfig {
  isDirty: boolean;
  pageLabel: string;
  onSave: () => Promise<boolean>;
}

interface UnsavedChangesContextValue {
  isDirty: boolean;
  setGuard: (config: UnsavedGuardConfig | null) => void;
  interceptNavigation: (targetHref: string) => boolean;
  refreshRouter: () => void;
}

const DEFAULT_CONTEXT: UnsavedChangesContextValue = {
  isDirty: false,
  setGuard: () => {},
  interceptNavigation: () => false,
  refreshRouter: () => {},
};

const UnsavedChangesContext = createContext<UnsavedChangesContextValue>(DEFAULT_CONTEXT);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const guardRef = useRef<UnsavedGuardConfig | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [pendingPageLabel, setPendingPageLabel] = useState<string>("this page");
  const [isSavingBeforeLeave, setIsSavingBeforeLeave] = useState(false);

  const setGuard = useCallback((config: UnsavedGuardConfig | null) => {
    guardRef.current = config;
    setIsDirty(Boolean(config?.isDirty));
    if (!config?.isDirty) {
      setPendingHref(null);
    }
  }, []);

  const interceptNavigation = useCallback(
    (targetHref: string): boolean => {
      const currentGuard = guardRef.current;
      if (!currentGuard?.isDirty) {
        return false;
      }
      if (targetHref === pathname) {
        return false;
      }
      setPendingPageLabel(currentGuard.pageLabel);
      setPendingHref(targetHref);
      return true;
    },
    [pathname]
  );

  const handleStay = useCallback(() => {
    if (isSavingBeforeLeave) {
      return;
    }
    setPendingHref(null);
  }, [isSavingBeforeLeave]);

  const handleDiscardAndLeave = useCallback(() => {
    if (isSavingBeforeLeave || !pendingHref) {
      return;
    }
    const target = pendingHref;
    guardRef.current = null;
    setIsDirty(false);
    setPendingHref(null);
    router.push(target);
  }, [isSavingBeforeLeave, pendingHref, router]);

  const refreshRouter = useCallback(() => {
    router.refresh();
  }, [router]);

  const handleSaveAndLeave = useCallback(async () => {
    const currentGuard = guardRef.current;
    if (isSavingBeforeLeave || !pendingHref) {
      return;
    }
    const target = pendingHref;
    if (!currentGuard) {
      setPendingHref(null);
      router.push(target);
      return;
    }

    setIsSavingBeforeLeave(true);
    try {
      const saved = await currentGuard.onSave();
      if (saved) {
        guardRef.current = null;
        setIsDirty(false);
        setPendingHref(null);
        router.refresh();
        router.push(target);
      } else {
        // Save failed (e.g. validation error) — stay on page so the inline error banner is visible
        setPendingHref(null);
      }
    } finally {
      setIsSavingBeforeLeave(false);
    }
  }, [isSavingBeforeLeave, pendingHref, router]);

  const stayLabel = locale === "en" ? "Stay on Page" : t("modal.stayOnPage");
  const discardLabel = locale === "en" ? "Discard Changes" : t("modal.discardChanges");
  const saveAndLeaveLabel = locale === "en" ? "Save & Leave" : t("modal.saveAndLeave");

  return (
    <UnsavedChangesContext.Provider
      value={{ isDirty, setGuard, interceptNavigation, refreshRouter }}
    >
      {children}

      {pendingHref ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-nav-modal-title"
          data-testid="unsaved-navigation-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-ink/50 backdrop-blur-[1px] p-lg"
        >
          <div className="w-full max-w-md rounded-lg bg-light-surface border border-light-outline shadow-xl p-xl flex flex-col gap-lg">
            <div className="flex items-start gap-md">
              <span className="w-9 h-9 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-xs min-w-0">
                <h2
                  id="unsaved-nav-modal-title"
                  className="font-title text-title-md text-light-on-surface"
                >
                  {t("modal.unsavedTitle", { page: pendingPageLabel })}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-muted">
                  {t("modal.unsavedBody")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-sm pt-sm border-t border-light-outline">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleStay}
                disabled={isSavingBeforeLeave}
              >
                {stayLabel}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleDiscardAndLeave}
                disabled={isSavingBeforeLeave}
              >
                {discardLabel}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleSaveAndLeave}
                disabled={isSavingBeforeLeave}
              >
                {isSavingBeforeLeave ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{isSavingBeforeLeave ? t("common.saving") : saveAndLeaveLabel}</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </UnsavedChangesContext.Provider>
  );
}

export function useUnsavedChanges(): UnsavedChangesContextValue {
  return useContext(UnsavedChangesContext);
}

/**
 * Registers an active page's unsaved-changes state with the dashboard navigation guard.
 * Automatically unregisters on unmount so other routes (such as Portfolio Editor) stay unaffected.
 */
export function useRegisterUnsavedGuard(config: UnsavedGuardConfig): void {
  const { setGuard } = useUnsavedChanges();
  const onSaveRef = useRef(config.onSave);
  onSaveRef.current = config.onSave;

  useEffect(() => {
    setGuard({
      isDirty: config.isDirty,
      pageLabel: config.pageLabel,
      onSave: () => onSaveRef.current(),
    });
  }, [config.isDirty, config.pageLabel, setGuard]);

  useEffect(() => {
    return () => {
      setGuard(null);
    };
  }, [setGuard]);
}

export type GuardedDashboardLinkProps = ComponentProps<typeof Link>;

export function GuardedDashboardLink({
  href,
  prefetch = false,
  onClick,
  ...props
}: GuardedDashboardLinkProps) {
  const { interceptNavigation } = useUnsavedChanges();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const targetHref = typeof href === "string" ? href : href.pathname ?? "";
    if (targetHref && interceptNavigation(targetHref)) {
      event.preventDefault();
    }
  };

  return <Link href={href} prefetch={prefetch} onClick={handleClick} {...props} />;
}
