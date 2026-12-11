"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { PlanPreview } from "@/components/marketing/PlanPreview";

function LoadPlanArt({ es }: { es: boolean }) {
  return <div aria-label={es ? "Vista previa de un plan de carga" : "Cargo plan preview"} role="img" className="relative mx-auto aspect-[1.16/1] w-full max-w-[560px] overflow-hidden rounded-lg border border-white/10 bg-[#101a27] p-5 shadow-2xl shadow-slate-950/20 sm:p-7">
    <div className="flex items-start justify-between text-[11px] uppercase tracking-[.16em] text-slate-400"><span>{es ? "Plan de carga" : "Load plan"} <span className="text-slate-600">/</span> 40 ft HC</span><span className="rounded-full border border-emerald-300/20 px-2 py-1 text-emerald-300">3D</span></div>
    <div className="absolute inset-x-[12%] top-[22%] h-[55%] border border-cyan-100/30 bg-cyan-200/[.025]" style={{ transform: "skewY(-24deg) rotate(24deg)" }} />
    <div className="absolute inset-x-[17%] top-[31%] grid grid-cols-5 gap-1.5 sm:gap-2" style={{ transform: "skewY(-24deg) rotate(24deg)" }} aria-hidden="true">
      {Array.from({ length: 20 }, (_, index) => <span key={index} className={`aspect-square border border-white/20 shadow-[inset_-5px_-5px_0_rgba(0,0,0,.12)] ${index > 15 ? "bg-cyan-400" : index > 9 ? "bg-emerald-400" : "bg-lime-300"}`} />)}
    </div>
    <div className="absolute inset-x-5 bottom-5 z-10 grid grid-cols-3 gap-2 rounded-md border border-white/10 bg-[#101a27]/95 p-3 text-[10px] text-slate-400 sm:inset-x-7 sm:bottom-6 sm:p-4 sm:text-xs">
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
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">{es ? "Calcula volúmenes, distribuye mercancía y prepara planes de carga visuales para contenedores y transporte." : "Calculate volumes, arrange cargo and prepare visual load plans for containers and transport."}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/account?entry=free&next=%2Fplanner" className="inline-flex items-center gap-3 bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200">{es ? "Empezar gratis" : "Start free"}</Link>
            <Link href="/pricing" className="inline-flex items-center gap-3 border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/50">{es ? "Ver planes" : "View plans"}</Link>
          </div>
          <p className="mt-5 text-sm text-slate-400">{es ? "¿Ya tienes cuenta?" : "Already have an account?"} <Link href="/account" className="text-white underline decoration-slate-500 underline-offset-4 hover:decoration-white">{es ? "Inicia sesión" : "Sign in"}</Link></p>
        </div>
        <LoadPlanArt es={es} />
      </div>
    </section>

    <section className="mx-auto grid max-w-7xl gap-5 px-5 py-14 sm:px-8 md:grid-cols-3">
      {[
        [es ? "Calcula" : "Calculate", es ? "Volumen, peso cobrable y capacidad con unidades claras." : "Volume, chargeable weight and capacity with clear units."],
        [es ? "Planifica" : "Plan", es ? "Organiza cajas y mercancía en contenedores con una vista 3D." : "Arrange cartons and cargo in containers with a 3D view."],
        [es ? "Comparte" : "Share", es ? "Guarda tus planes en este dispositivo o sincronízalos con Web Pro." : "Keep plans on this device or sync them with Web Pro."],
      ].map(([title, copy]) => <article key={title} className="border-t-2 border-slate-900 pt-4"><h2 className="text-xl font-semibold text-slate-950">{title}</h2><p className="mt-2 max-w-sm text-base leading-7 text-slate-600">{copy}</p></article>)}
      <div className="md:col-span-3"><Link href="/pricing" className="text-sm font-semibold text-slate-900 underline underline-offset-4">{es ? "Ver precios y lo que incluye cada opción" : "See pricing and what each option includes"}</Link></div>
    </section>
    <PlanPreview />
  </main>;
}
