"use client";

import { getMessage, type MessageKey } from "@/lib/i18n";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const LOCALES = [
  ["en", "EN"],
  ["es", "ES"],
  ["pt", "PT"],
  ["fr", "FR"],
  ["hi", "हिन्दी"],
  ["de", "DE"],
  ["it", "IT"],
  ["nl", "NL"],
  ["pl", "PL"],
  ["ru", "RU"],
  ["tr", "TR"],
  ["ar", "AR"],
  ["zh", "ZH"],
  ["ja", "JA"],
  ["ko", "KO"],
  ["vi", "Tiếng Việt"],
] as const;

type LocaleValue = {
  locale: string;
  setLocale: (locale: string) => void;
  t: (key: MessageKey) => string;
  /** For keys assembled from validated route/data values; prefer t() for literals. */
  td: (key: string) => string;
};

const LocaleContext = createContext<LocaleValue>({
  locale: "en",
  setLocale: () => undefined,
  t: (key) => getMessage("en", key),
  td: (key) => getMessage("en", key),
});

export function LocaleProvider({ children, initialLocale = "es" }: { children: ReactNode; initialLocale?: string }) {
  const validInitialLocale = LOCALES.some(([id]) => id === initialLocale) ? initialLocale : "es";
  const [locale, setLocaleState] = useState(validInitialLocale);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("locale");
    if (requested && LOCALES.some(([id]) => id === requested)) {
      setLocaleState(requested);
      try {
        localStorage.setItem("cbm-locale", requested);
      } catch {
        // The URL-selected locale still applies for this page.
      }
      document.cookie = `cbm-locale=${encodeURIComponent(requested)}; Path=/; Max-Age=31536000; SameSite=Lax`;
      params.delete("locale");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
      return;
    }
    try {
      const saved = localStorage.getItem("cbm-locale")
        ?? document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("cbm-locale="))?.slice("cbm-locale=".length);
      if (saved && LOCALES.some(([id]) => id === saved)) {
        const decoded = decodeURIComponent(saved);
        if (!LOCALES.some(([id]) => id === decoded)) return;
        setLocaleState(decoded);
        document.cookie = `cbm-locale=${encodeURIComponent(decoded)}; Path=/; Max-Age=31536000; SameSite=Lax`;
      }
    } catch {
      // Keep the default locale when browser storage is unavailable.
    }
  }, []);

  const setLocale = useCallback((next: string) => {
    if (!LOCALES.some(([id]) => id === next)) return;
    setLocaleState(next);
    try {
      localStorage.setItem("cbm-locale", next);
    } catch {
      // Locale still changes for the current page when storage is unavailable.
    }
    document.cookie = `cbm-locale=${encodeURIComponent(next)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  const t = useCallback((key: MessageKey) => getMessage(locale, key), [locale]);
  const td = useCallback((key: string) => getMessage(locale, key), [locale]);
  const value = useMemo(() => ({ locale, setLocale, t, td }), [locale, setLocale, t, td]);

  return (
    <LocaleContext.Provider value={value}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}
