"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  normalizeLocale,
  readStoredLocale,
  t as translate,
  writeStoredLocale,
  type Locale,
  type TranslationKey,
} from "@/lib/i18n";

export interface LocaleContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const DEFAULT_CONTEXT: LocaleContextValue = {
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: (key, params) => translate(DEFAULT_LOCALE, key, params),
};

const LocaleContext = createContext<LocaleContextValue>(DEFAULT_CONTEXT);

export interface LocaleProviderProps {
  children: ReactNode;
  initialLocale?: Locale;
}

export function LocaleProvider({ children, initialLocale }: LocaleProviderProps) {
  const hasExplicitInitialLocale = initialLocale !== undefined;
  const [locale, setLocaleState] = useState<Locale>(() =>
    hasExplicitInitialLocale ? normalizeLocale(initialLocale) : DEFAULT_LOCALE
  );

  // Hydrate persisted locale from localStorage after mount to avoid SSR hydration mismatches
  useEffect(() => {
    if (!hasExplicitInitialLocale) {
      const stored = readStoredLocale();
      setLocaleState((prev) => (prev === stored ? prev : stored));
    }

    if (typeof window === "undefined") {
      return;
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LOCALE_STORAGE_KEY) {
        return;
      }
      const next = normalizeLocale(event.newValue);
      setLocaleState((prev) => (prev === next ? prev : next));
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, [hasExplicitInitialLocale]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    const normalized = normalizeLocale(next);
    setLocaleState(normalized);
    writeStoredLocale(normalized);
    if (typeof document !== "undefined") {
      document.documentElement.lang = normalized;
    }
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
    }),
    [locale, setLocale]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

