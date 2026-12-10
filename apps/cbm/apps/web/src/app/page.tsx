"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { PlanPreview } from "@/components/marketing/PlanPreview";

const tools = [
  ["/cbm-calculator", "nav.calculator", "01"],
  ["/planner", "nav.planner", "02"],
  ["/pallet", "nav.pallet", "03"],
  ["/transport", "nav.quotes", "04"],
] as const;

function LoadPlanArt() {
  return <div aria-label="Illustration of a planned cargo load" role="img" className="relative mx-auto aspect-[1.16/1] w-full max-w-[520px] overflow-hidden rounded-2xl border border-white/10 bg-[#101a27] p-5 shadow-2xl shadow-slate-950/30 sm:p-7">
    <div className="flex items-start justify-between text-[11px] uppercase tracking-[.16em] text-slate-400"><span>Load plan <span className="text-slate-600">/</span> 40 ft HC</span><span className="rounded-full border border-emerald-300/20 px-2 py-1 text-emerald-300">Preview</span></div>
    <div className="absolute inset-x-[12%] top-[22%] h-[55%] border border-cyan-100/30 bg-cyan-200/[.025]" style={{ transform: "skewY(-24deg) rotate(24deg)" }} />
    <div className="absolute inset-x-[17%] top-[31%] grid grid-cols-5 gap-1.5 sm:gap-2" style={{ transform: "skewY(-24deg) rotate(24deg)" }} aria-hidden="true">
      {Array.from({ length: 20 }, (_, index) => <span key={index} className={`aspect-square border border-white/20 shadow-[inset_-5px_-5px_0_rgba(0,0,0,.12)] ${index > 15 ? "bg-cyan-400" : index > 9 ? "bg-emerald-400" : "bg-lime-300"}`} />)}
    </div>
    <div className="absolute inset-x-5 bottom-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-[10px] text-slate-400 sm:inset-x-7 sm:bottom-6 sm:text-xs">
      <div><span className="block text-slate-500">Volume</span><strong className="mt-1 block font-medium text-white">Calculated</strong></div>
      <div><span className="block text-slate-500">Load units</span><strong className="mt-1 block font-medium text-white">Visualized</strong></div>
      <div><span className="block text-slate-500">Plan</span><strong className="mt-1 block font-medium text-emerald-300">Editable</strong></div>
    </div>
  </div>;
}

export default function HomePage() {
  const { t, locale } = useLocale();
  const es = locale.startsWith("es");
  return <main className="pb-16">
    <section className="relative isolate overflow-hidden bg-[#101a27] text-white">
      <div aria-hidden="true" className="absolute -left-44 top-[-14rem] -z-10 h-[36rem] w-[36rem] rounded-full bg-cyan-500/10 blur-3xl" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[.92fr_1.08fr] lg:gap-14 lg:py-28">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-lime-300">CBM by Rekov <span className="px-2 text-slate-600">/</span> {es ? "Planificación de carga" : "Cargo planning"}</p>
          <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.04] tracking-[-.04em] sm:text-6xl">{es ? <>Aprovecha cada espacio. <span className="text-lime-300">Planifica con claridad.</span></> : <>Make every space count. <span className="text-lime-300">Plan with clarity.</span></>}</h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">{es ? "Calcula volumen, organiza mercancía y explora planes de carga en 3D con herramientas prácticas para el trabajo logístico diario." : "Calculate volume, organize cargo and explore 3D load plans with practical tools for everyday logistics."}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/planner" className="inline-flex items-center gap-3 bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200">{es ? "Abrir planificador" : "Open load planner"}<span aria-hidden="true">↗</span></Link>
            <Link href="/cbm-calculator" className="inline-flex items-center gap-3 border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/50">{es ? "Calcular volumen" : "Calculate volume"}<span aria-hidden="true">→</span></Link>
          </div>
          <div className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-400"><span>✓ {es ? "Herramientas web gratuitas" : "Free web tools"}</span><span>✓ {es ? "Sin registro para empezar" : "No account needed to start"}</span><span>✓ {es ? "Español e inglés" : "16 interface languages"}</span></div>
        </div>
        <LoadPlanArt />
      </div>
    </section>

    <PlanPreview />

    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20" aria-labelledby="workflow-title">
      <div className="flex flex-wrap items-end justify-between gap-5 border-b border-slate-200 pb-6">
        <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "Un flujo de trabajo práctico" : "A practical workflow"}</p><h2 id="workflow-title" className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{es ? "De las medidas al plan." : "From dimensions to a plan."}</h2></div>
        <p className="max-w-md text-sm leading-6 text-slate-600">{es ? "Empieza por una herramienta concreta y guarda tus proyectos en este navegador mientras trabajas." : "Start with one tool and keep your projects in this browser while you work."}</p>
      </div>
      <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tools.map(([href, key, number]) => <Link key={href} href={href} className="group border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-lg hover:shadow-slate-900/5"><span className="text-xs font-medium tabular-nums text-emerald-800">{number} <span className="text-slate-300">/</span> {es ? "HERRAMIENTA" : "TOOL"}</span><h3 className="mt-9 text-lg font-semibold text-slate-950">{t(key)}<span aria-hidden="true" className="ml-2 text-emerald-800 transition group-hover:translate-x-1">↗</span></h3><p className="mt-2 text-sm leading-6 text-slate-600">{key === "nav.calculator" ? (es ? "Convierte dimensiones y cantidades en volumen." : "Turn dimensions and quantities into volume.") : key === "nav.planner" ? (es ? "Organiza bultos en una vista de carga tridimensional." : "Arrange cargo in a three-dimensional load view.") : key === "nav.pallet" ? (es ? "Compara configuraciones y capacidad de pallets." : "Compare pallet configurations and capacity.") : (es ? "Compara alternativas de transporte y costos." : "Compare transport options and costs.")}</p></Link>)}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {[["/tools", es ? "Más de 15 herramientas" : "15+ focused tools", es ? "Densidad, peso cobrable, estiba y capacidad." : "Density, chargeable weight, stowage and capacity."], ["/guides", es ? "Guías para el trabajo real" : "Guides for real work", es ? "Explicaciones, ejemplos y límites de cada cálculo." : "Explanations, examples and calculation limits."], ["/pricing", es ? "Gratis para empezar" : "Free to get started", es ? "Consulta qué está disponible hoy y qué sigue en preparación." : "See what is available today and what is still in progress."]].map(([href, title, copy]) => <Link key={href} href={href} className="flex gap-4 border-t-2 border-slate-900 bg-slate-50 p-5 transition hover:bg-slate-100"><span aria-hidden="true" className="text-emerald-800">↗</span><span><strong className="block text-sm font-semibold text-slate-950">{title}</strong><span className="mt-1 block text-sm leading-6 text-slate-600">{copy}</span></span></Link>)}
      </div>
    </section>

    <section className="border-y border-slate-200 bg-[#f4f6f3]">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-[1fr_2fr] md:items-center">
        <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "Estado del producto" : "Product status"}</p><h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{es ? "Empieza en la web, sin promesas confusas." : "Start on the web. No guesswork."}</h2></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="border-l-2 border-emerald-700 pl-4"><p className="text-sm font-semibold text-slate-950">{es ? "Web disponible" : "Web available"}</p><p className="mt-1 text-sm leading-6 text-slate-600">{es ? "Calculadoras y planificador gratuitos. Con cuenta puedes sincronizar 10 proyectos; Web Pro amplía el límite a 200 y quita la publicidad." : "Free calculators and planning. Accounts sync 10 projects; Web Pro raises the limit to 200 and removes advertising."}</p></div>
          <div className="border-l-2 border-amber-600 pl-4"><p className="text-sm font-semibold text-slate-950">{es ? "Desktop en preparación" : "Desktop in progress"}</p><p className="mt-1 text-sm leading-6 text-slate-600">{es ? "La licencia perpetua se cobra por instalación. Los instaladores todavía no están publicados." : "The perpetual license is sold per installation. Installers are not published yet."}</p></div>
        </div>
      </div>
    </section>

    <section className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-14 sm:px-8 sm:py-16 md:flex-row md:items-center md:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "Explora CBM" : "Explore CBM"}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{es ? "Elige por dónde empezar." : "Choose where to begin."}</h2></div>
      <div className="flex flex-wrap gap-3"><Link href="/tools" className="border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-900 transition hover:border-slate-900">{es ? "Ver todas las herramientas" : "Browse all tools"} →</Link><Link href="/guides" className="border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-900 transition hover:border-slate-900">{es ? "Leer las guías" : "Read the guides"} →</Link><Link href="/pricing" className="bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800">{es ? "Ver planes" : "View plans"} →</Link></div>
    </section>
  </main>;
}
