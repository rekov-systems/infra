"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";

export function GuideContent({ slug }: { slug: string }) {
  const { t, td  } = useLocale();
  const key = `guide.${slug}`;
  return <main className="mx-auto max-w-4xl">
    <p className="eyebrow">{t("nav.guides")}</p>
    <h1 className="page-title">{td(`${key}.title`)}</h1>
    <p className="lead">{td(`${key}.body`)}</p>
    {slug === "planner-import" ? <section className="card mt-6 p-6">
      <h2 className="text-xl font-semibold">{t("guide.importStepsTitle")}</h2>
      <ol className="mt-4 list-decimal space-y-3 pl-6 text-slate-700">
        {[1, 2, 3, 4, 5].map((step) => <li key={step}>{td(`guide.importStep${step}`)}</li>)}
      </ol>
    </section> : null}
    {slug === "pallet-planning" ? <section className="card mt-6 p-6">
      <h2 className="text-xl font-semibold">{t("guide.palletStepsTitle")}</h2>
      <ol className="mt-4 list-decimal space-y-3 pl-6 text-slate-700">
        {[1, 2, 3, 4, 5].map((step) => <li key={step}>{td(`guide.palletStep${step}`)}</li>)}
      </ol>
    </section> : null}
    {slug === "planner-faq" ? <section className="card mt-6 space-y-4 p-6">
      {[1, 2, 3, 4, 5].map((item) => <details key={item} className="border-b border-slate-200 pb-4 last:border-0">
        <summary className="cursor-pointer font-semibold text-slate-900">{td(`guide.faq${item}Question`)}</summary>
        <p className="mt-2 text-slate-700">{td(`guide.faq${item}Answer`)}</p>
      </details>)}
    </section> : null}
    <section className="card mt-8 p-6">
      <h2 className="text-xl font-semibold">{t("guide.nextSteps")}</h2>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link className="btn btn-primary" href="/planner">{t("guide.openPlanner")}</Link>
        <Link className="btn btn-ghost" href="/cbm-calculator">{t("guide.openCalculator")}</Link>
      </div>
    </section>
    <Link className="mt-6 inline-block text-sm text-cyan-800 underline" href="/guides">← {t("guide.back")}</Link>
  </main>;
}
