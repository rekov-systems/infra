"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useLocale } from "@/components/shell/locale";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLocale();

  useEffect(() => {
    console.error("Route rendering failed", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[55vh] max-w-2xl items-center px-4 py-12">
      <section className="card w-full p-6 sm:p-8" role="alert">
        <p className="eyebrow">REKOV</p>
        <h1 className="page-title mt-2">{t("error.title")}</h1>
        <p className="lead mt-3">{t("error.description")}</p>
        {error.digest ? <p className="mt-3 text-xs text-slate-500">{error.digest}</p> : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" onClick={() => reset()}>{t("error.retry")}</button>
          <Link className="btn btn-ghost" href="/">{t("error.home")}</Link>
        </div>
      </section>
    </main>
  );
}
