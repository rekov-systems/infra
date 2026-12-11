"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { PlanPreview } from "@/components/marketing/PlanPreview";

function LoadPlanArt({ es }: { es: boolean }) {
  return <div aria-label={es ? "Vista previa de un plan de carga" : "Cargo plan preview"} role="img" className="relative mx-auto aspect-[1.16/1] w-full max-w-[520px] overflow-hidden rounded-xl border border-white/10 bg-[#101a27] p-5 shadow-2xl shadow-slate-950/30 sm:p-7">
    <div className="flex items-start justify-between text-[11px] uppercase tracking-[.16em] text-slate-400"><span>{es ? "Plan de carga" : "Load plan"} <span className="text-slate-600">/</span> 40 ft HC</span><span className="rounded-full border border-emerald-300/20 px-2 py-1 text-emerald-300">3D</span></div>
    <div className="absolute inset-x-[12%] top-[22%] h-[55%] border border-cyan-100/30 bg-cyan-200/[.025]" style={{ transform: "skewY(-24deg) rotate(24deg)" }} />
    <div className="absolute inset-x-[17%] top-[31%] grid grid-cols-5 gap-1.5 sm:gap-2" style={{ transform: "skewY(-24deg) rotate(24deg)" }} aria-hidden="true">
      {Array.from({ length: 20 }, (_, index) => <span key={index} className={`aspect-square border border-white/20 shadow-[inset_-5px_-5px_0_rgba(0,0,0,.12)] ${index > 15 ? "bg-cyan-400" : index > 9 ? "bg-emerald-400" : "bg-lime-300"}`} />)}
    </div>
    <div className="absolute inset-x-5 bottom-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-[10px] text-slate-400 sm:inset-x-7 sm:bottom-6 sm:text-xs">
      <div><span className="block text-slate-500">{es ? "Volumen" : "Volume"}</span><strong className="mt-1 block font-medium text-white">12.4 m³</strong></div>
      <div><span className="block text-slate-500">{es ? "Unidades" : "Units"}</span><strong className="mt-1 block font-medium text-white">24</strong></div>
      <div><span className="block text-slate-500">{es ? "Distribución" : "Layout"}</span><strong className="mt-1 block font-medium text-emerald-300">{es ? "Vista 3D" : "3D view"}</strong></div>
    </div>
  </div>;
}

export default function HomePage() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  return <main className="pb-16">
    <section className="relative isolate overflow-hidden bg-[#101a27] text-white">
      <div aria-hidden="true" className="absolute -left-44 top-[-14rem] -z-10 h-[36rem] w-[36rem] rounded-full bg-cyan-500/10 blur-3xl" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[.92fr_1.08fr] lg:gap-14 lg:py-28">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.22em] text-lime-300">CBM by Rekov <span className="px-2 text-slate-600">/</span> {es ? "Planificación de carga" : "Cargo planning"}</p>
          <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.04] tracking-[-.04em] sm:text-6xl">{es ? <>Cada carga tiene un plan. <span className="text-lime-300">Haz que cuente.</span></> : <>Every load has a plan. <span className="text-lime-300">Make it count.</span></>}</h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">{es ? "Calcula, organiza y presenta tus cargas desde un solo espacio de trabajo logístico." : "Calculate, arrange and present your cargo from one logistics workspace."}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/account?register=1" className="inline-flex items-center gap-3 bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200">{es ? "Crear cuenta Free" : "Create a Free account"}<span aria-hidden="true">↗</span></Link>
            <Link href="/pricing" className="inline-flex items-center gap-3 border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/50">{es ? "Ver precios" : "View pricing"}<span aria-hidden="true">→</span></Link>
          </div>
          <Link href="/account" className="mt-5 inline-flex text-sm text-slate-300 underline decoration-slate-600 underline-offset-4 hover:text-white">{es ? "Ya tengo cuenta · Iniciar sesión" : "I have an account · Sign in"}</Link>
        </div>
        <LoadPlanArt es={es} />
      </div>
    </section>

    <PlanPreview />

    <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16" aria-labelledby="product-title">
      <div className="flex flex-wrap items-end justify-between gap-5 border-b border-slate-200 pb-6">
        <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "CBM by Rekov" : "CBM by Rekov"}</p><h2 id="product-title" className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{es ? "Un espacio para planear mejor." : "One workspace for better planning."}</h2></div>
        <p className="max-w-md text-sm leading-6 text-slate-600">{es ? "Desde el cálculo inicial hasta el plan que compartes con tu equipo." : "From the first calculation to the plan you share with your team."}</p>
      </div>
      <div className="mt-7 grid gap-3 md:grid-cols-3">
        {[[es ? "Calcula" : "Calculate", es ? "Volumen, peso y dimensiones en unidades claras y comparables." : "Volume, weight and dimensions in clear, comparable units."], [es ? "Planifica" : "Plan", es ? "Distribuye bultos dentro de equipos y revisa el resultado en 3D." : "Arrange cargo inside equipment and review the result in 3D."], [es ? "Coordina" : "Coordinate", es ? "Organiza proyectos y cotizaciones para compartir con tu equipo." : "Organize projects and quotes to share with your team."]].map(([title, copy], index) => <article key={title} className="border border-slate-200 bg-white p-6"><span className="text-xs font-semibold tabular-nums text-emerald-800">0{index + 1}</span><h3 className="mt-8 text-xl font-semibold text-slate-950">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{copy}</p></article>)}
      </div>
    </section>

    <section className="mx-auto max-w-7xl px-5 sm:px-8" aria-label={es ? "Empieza con CBM" : "Get started with CBM"}>
      <div className="flex flex-col gap-6 bg-[#101a27] px-6 py-8 text-white sm:flex-row sm:items-center sm:justify-between sm:px-9"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-lime-300">CBM by Rekov</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">{es ? "Elige cómo quieres entrar." : "Choose how you want to get started."}</h2></div><div className="flex flex-wrap gap-3"><Link href="/account" className="border border-white/30 px-5 py-3 text-sm font-semibold text-white hover:border-white">{es ? "Iniciar sesión" : "Sign in"}</Link><Link href="/pricing" className="bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-lime-200">{es ? "Ver precios" : "View pricing"} →</Link></div></div>
    </section>
  </main>;
}
