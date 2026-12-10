"use client";

import { useEffect, useState } from "react";
import { getMessage } from "@/lib/i18n";
import "./globals.css";

const SUPPORTED_LOCALES = new Set(["en", "es", "pt", "fr", "de", "hi", "it", "nl", "pl", "ru", "tr", "ar", "vi", "zh", "ja", "ko"]);

function readLocale(): string {
  try {
    const cookieLocale = document.cookie.match(/(?:^|; )cbm-locale=([^;]+)/)?.[1];
    const locale = cookieLocale ? decodeURIComponent(cookieLocale) : localStorage.getItem("cbm-locale");
    return locale && SUPPORTED_LOCALES.has(locale) ? locale : "es";
  } catch {
    return "es";
  }
}

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [locale, setLocale] = useState("es");

  useEffect(() => {
    setLocale(readLocale());
    console.error("Root application rendering failed", error);
  }, [error]);

  const direction = locale === "ar" ? "rtl" : "ltr";

  return (
    <html lang={locale} dir={direction}>
      <body>
        <main className="mx-auto flex min-h-screen max-w-2xl items-center px-4 py-12">
          <section className="card w-full p-6 sm:p-8" role="alert">
            <p className="eyebrow">REKOV</p>
            <h1 className="page-title mt-2">{getMessage(locale, "error.title")}</h1>
            <p className="lead mt-3">{getMessage(locale, "error.description")}</p>
            {error.digest ? <p className="mt-3 text-xs text-slate-500">{error.digest}</p> : null}
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="btn btn-primary" onClick={() => reset()}>{getMessage(locale, "error.retry")}</button>
              <a className="btn btn-ghost" href="/planner">{getMessage(locale, "error.home")}</a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
