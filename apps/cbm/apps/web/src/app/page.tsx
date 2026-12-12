"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { PlanPreview } from "@/components/marketing/PlanPreview";

const DEMO = {
  units: 45,
  volumeM3: 45,
  weightKg: 1800,
};

function formatNumber(locale: string, value: number) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

export default function HomePage() {
  const { locale, t } = useLocale();
  const workflow = [
    { number: "01", title: t("calculator.title"), description: t("home.workflow.cbm") },
    { number: "02", title: t("planner.title"), description: t("home.workflow.planner") },
    { number: "03", title: t("pallet.title"), description: t("home.workflow.pallet") },
  ];

  return <main className="bg-[#f4f5f1] pb-16 text-slate-950">
    <section className="relative isolate overflow-hidden bg-[#f7f8f4]">
      <div aria-hidden="true" className="absolute -right-40 -top-48 -z-0 h-[34rem] w-[34rem] rounded-full bg-lime-300/35 blur-3xl" />
      <div className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[.82fr_1.18fr] lg:gap-14 lg:px-12 lg:py-20">
        <div className="relative z-10 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">CBM by Rekov <span className="mx-2 text-slate-300">/</span>{t("home.hero.kicker")}</p>
          <h1 className="mt-6 text-[clamp(2.8rem,5vw,5.25rem)] font-semibold leading-[.98] tracking-[-.055em] text-[#111a2a]">{t("home.hero.title")}</h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">{t("home.hero.description")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/account?entry=free&next=%2Fplanner" className="inline-flex min-h-12 items-center justify-center bg-[#b9ef3b] px-6 text-sm font-semibold text-[#101a27] transition hover:bg-[#a8e32b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">{locale.startsWith("es") ? "Probar gratis" : "Try it free"}</Link>
            <Link href="/pricing" className="inline-flex min-h-12 items-center justify-center border border-slate-300 bg-white/60 px-6 text-sm font-semibold text-slate-900 transition hover:border-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">{locale.startsWith("es") ? "Ver planes y precios" : "View plans and pricing"}</Link>
          </div>
          <p className="mt-5 text-sm text-slate-500"><Link href="/account" className="font-medium text-slate-800 underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700">{t("account.login")}</Link><span className="mx-2" aria-hidden="true">·</span>{locale.startsWith("es") ? "Web gratis, Web Pro mensual o licencia permanente para escritorio." : "Free web access, monthly Web Pro, or a permanent desktop license."}</p>
        </div>

        <figure className="relative z-10 mx-auto w-full max-w-[900px] overflow-hidden border border-slate-200 bg-white shadow-[0_30px_80px_-42px_rgba(15,23,42,.38)]">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5">
            <div><p className="text-[11px] font-semibold uppercase tracking-[.16em] text-emerald-800">{t("planner.view3d")}</p><p className="mt-1 text-sm font-semibold text-slate-900">40' HC <span className="font-normal text-slate-400">/</span> {formatNumber(locale, DEMO.units)} {t("planner.totalItems").toLocaleLowerCase(locale)}</p></div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />3D</span>
          </div>
          <Image
            src="/marketing/cbm-load-plan-40hc.jpg"
            alt={locale.startsWith("es") ? "Vista 3D real de 45 bultos distribuidos en un contenedor 40 HC" : "Real 3D view of 45 cargo units arranged in a 40 HC container"}
            width={872}
            height={510}
            priority
            sizes="(max-width: 1024px) 100vw, 56vw"
            className="block h-auto w-full"
          />
          <figcaption className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-white">
            <div className="px-3 py-3 sm:px-5 sm:py-4"><strong className="block text-lg font-semibold tracking-tight text-slate-950">{formatNumber(locale, DEMO.units)}/{formatNumber(locale, DEMO.units)}</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{t("planner.placedValue")}</span></div>
            <div className="px-3 py-3 sm:px-5 sm:py-4"><strong className="block text-lg font-semibold tracking-tight text-slate-950">{formatNumber(locale, DEMO.volumeM3)} m³</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{t("planner.placedVolume")}</span></div>
            <div className="px-3 py-3 sm:px-5 sm:py-4"><strong className="block text-lg font-semibold tracking-tight text-slate-950">{formatNumber(locale, DEMO.weightKg)} kg</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{t("planner.placedWeight")}</span></div>
          </figcaption>
        </figure>
      </div>
    </section>

    <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20" aria-labelledby="workflow-heading">
      <div className="grid gap-6 border-b border-slate-200 pb-7 md:grid-cols-[.7fr_1.3fr] md:items-end">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">{t("home.workflow.eyebrow")}</p>
        <h2 id="workflow-heading" className="max-w-3xl text-3xl font-semibold leading-tight tracking-[-.035em] text-[#111a2a] sm:text-4xl">{t("home.workflow.title")}</h2>
      </div>
      <div className="grid gap-0 md:grid-cols-3">
        {workflow.map((step) => <article key={step.number} className="border-b border-slate-200 py-7 md:border-b-0 md:border-r md:px-7 md:py-8 first:md:pl-0 last:md:border-r-0 last:md:pr-0">
          <p className="font-mono text-xs tracking-[.16em] text-emerald-800">{step.number}</p>
          <h3 className="mt-4 text-xl font-semibold tracking-tight text-slate-950">{step.title}</h3>
          <p className="mt-3 max-w-sm text-sm leading-6 text-slate-600">{step.description}</p>
        </article>)}
      </div>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
        <p className="max-w-2xl text-sm leading-6 text-slate-600">{t("home.workflow.freight")}</p>
        <Link href="/pricing" className="text-sm font-semibold text-emerald-900 underline decoration-emerald-300 underline-offset-4 hover:decoration-emerald-800">{locale.startsWith("es") ? "Comparar opciones" : "Compare plans"}</Link>
      </div>
    </section>

    <PlanPreview />
  </main>;
}
