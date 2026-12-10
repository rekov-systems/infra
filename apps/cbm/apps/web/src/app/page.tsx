"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";

const workflow = [
  { href: "/cbm-calculator", title: "nav.calculator", copy: "home.workflow.cbm", mark: "01", tone: "bg-sky-50 text-sky-800" },
  { href: "/planner", title: "nav.planner", copy: "home.workflow.planner", mark: "02", tone: "bg-indigo-50 text-indigo-800" },
  { href: "/pallet", title: "nav.pallet", copy: "home.workflow.pallet", mark: "03", tone: "bg-amber-50 text-amber-800" },
  { href: "/transport", title: "nav.quotes", copy: "home.workflow.freight", mark: "04", tone: "bg-emerald-50 text-emerald-800" },
] as const;

const tools = [
  ["/freight-class", "nav.class"], ["/co2", "nav.co2"], ["/fba", "nav.fba"],
  ["/tools/freight-density", "tool.density"], ["/tools/chargeable-weight", "tool.chargeable"],
  ["/tools/freight-cost", "tool.freightCost"], ["/tools/stowage-factor", "tool.stowage"],
  ["/tools/boxes-fit", "tool.boxes-fit.title"], ["/tools/container-count", "tool.container-count.title"],
  ["/tools/cbm-converter", "tool.cbm-converter.title"], ["/tools/warehouse-capacity", "tool.warehouse-capacity.title"],
  ["/tools/pallet-container", "tool.pallet-container.title"], ["/tools/warehouse-storage-cost", "tool.warehouse-storage-cost.title"],
  ["/tools/pallet-storage-cost", "tool.pallet-storage-cost.title"],
] as const;

export default function HomePage() {
  const { t } = useLocale();
  return <main className="space-y-10 pb-10">
    <section className="relative isolate overflow-hidden rounded-[2rem] bg-slate-950 px-6 py-10 text-white sm:px-10 sm:py-14 lg:px-14">
      <div aria-hidden="true" className="absolute -right-20 -top-28 -z-10 h-96 w-96 rounded-full bg-cyan-500/20 blur-3xl" />
      <div aria-hidden="true" className="absolute -bottom-36 right-1/3 -z-10 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
      <p className="text-xs font-bold uppercase tracking-[.22em] text-cyan-300">REKOV SYSTEMS <span className="px-1 text-slate-500">/</span> {t("home.hero.kicker")}</p>
      <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">{t("home.hero.title")}</h1>
      <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">{t("home.hero.description")}</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link className="btn btn-primary" href="/planner">{t("nav.planner")} <span aria-hidden="true">→</span></Link>
        <Link className="btn btn-ghost border border-slate-600 text-white hover:bg-white/10" href="/cbm-calculator">{t("nav.calculator")}</Link>
        <Link className="btn btn-ghost border border-slate-600 text-white hover:bg-white/10" href="/dashboard">{t("nav.dashboard")}</Link>
      </div>
      <div className="mt-9 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-sm text-slate-300">
        <span>✓ {t("planner.totalVolume")}</span><span>✓ {t("planner.totalWeight")}</span><span>✓ {t("planner.placed")} / {t("planner.unplaced")}</span>
      </div>
    </section>

    <section aria-labelledby="workflow-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><p className="eyebrow">{t("home.workflow.eyebrow")}</p><h2 id="workflow-title" className="text-2xl font-bold">{t("home.workflow.title")}</h2></div>
        <Link className="nav-link" href="/guides">{t("nav.guides")} →</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {workflow.map((item) => <Link key={item.href} href={item.href} className="card group p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
          <span className={`inline-flex h-9 min-w-9 items-center justify-center rounded-xl px-2 text-sm font-bold ${item.tone}`}>{item.mark}</span>
          <h3 className="mt-4 text-lg font-semibold group-hover:text-cyan-800">{t(item.title)} <span aria-hidden="true">↗</span></h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{t(item.copy)}</p>
        </Link>)}
      </div>
    </section>

    <section aria-labelledby="tools-title">
      <div className="mb-4 flex items-end justify-between gap-4"><div><p className="eyebrow">{t("home.tools.eyebrow")}</p><h2 id="tools-title" className="text-2xl font-bold">{t("nav.tools")}</h2></div><Link className="nav-link" href="/tools">{t("nav.tools")} →</Link></div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tools.map(([href, key]) => <Link className="card flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-sm font-medium transition hover:border-cyan-300 hover:text-cyan-900" key={href} href={href}><span>{t(key)}</span><span aria-hidden="true" className="text-cyan-700">→</span></Link>)}
      </div>
    </section>

    <section className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div><p className="eyebrow">{t("home.guides.eyebrow")}</p><h2 className="text-xl font-bold">{t("nav.guides")}</h2><p className="mt-1 max-w-2xl text-sm text-slate-600">{t("home.workflow.guides")}</p></div>
      <Link className="btn btn-primary shrink-0" href="/guides">{t("nav.guides")} →</Link>
    </section>
  </main>;
}
