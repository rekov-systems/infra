"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { PlanPreview } from "@/components/marketing/PlanPreview";
import { InteractiveLoadDemo } from "@/components/marketing/InteractiveLoadDemo";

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
  const es = locale.startsWith("es");
  const en = locale.startsWith("en");
  const hasAudienceCopy = es || en;
  const workflow = [
    { number: "01", title: t("calculator.title"), description: t("home.workflow.cbm") },
    { number: "02", title: t("planner.title"), description: t("home.workflow.planner") },
    { number: "03", title: t("pallet.title"), description: t("home.workflow.pallet") },
  ];
  const audiences = es ? [
    {
      number: "01",
      audience: "Comercio exterior y exportadores",
      problem: "El pedido está listo, pero aún no sabes si cabe en el contenedor o camión elegido.",
      solution: "Carga medidas, cantidades y pesos —a mano o desde Excel/CSV— y prueba la distribución en 3D antes de coordinar el despacho.",
      features: ["Importación Excel/CSV", "Perfiles de contenedor y camión", "Unidades ubicadas y pendientes"],
    },
    {
      number: "02",
      audience: "Líderes de logística",
      problem: "El volumen total no basta para elegir equipo: importan las dimensiones, el peso y las restricciones de cada bulto.",
      solution: "Contrasta la carga con perfiles de transporte, revisa distintos métodos de acomodo y consulta estimaciones de peso, volumen y tarifa.",
      features: ["Perfiles de equipos configurables", "Comparación de métodos", "Calculadoras de flete y volumen"],
    },
    {
      number: "03",
      audience: "Agentes de carga y operadores 3PL",
      problem: "Cada cambio de mercancía obliga a recalcular y explicar otra vez la propuesta al cliente.",
      solution: "Combina distintos bultos, compara métodos de acomodo y comparte una vista o un informe con la distribución y las cantidades por cargar.",
      features: ["Carga mixta y varios equipos", "Vista 3D y enlace compartido", "Informe PDF con detalle de carga"],
    },
    {
      number: "04",
      audience: "Bodega y despacho",
      problem: "El volumen total no le dice al equipo qué va dónde, qué queda por fuera ni cómo respetar el orden de entrega.",
      solution: "Consulta la ubicación de cada bulto, aplica restricciones configuradas, ajusta posiciones manualmente y deja visibles las unidades no ubicadas.",
      features: ["Orientación, apilado y paradas", "Ajuste manual con validación", "Resumen de ubicadas y pendientes"],
    },
  ] : [
    {
      number: "01",
      audience: "Export and trade teams",
      problem: "The order is ready, but you still need to know whether it fits the selected container or truck.",
      solution: "Enter dimensions, quantities and weights by hand or from Excel/CSV, then review a 3D arrangement before dispatch is coordinated.",
      features: ["Excel/CSV import", "Container and truck profiles", "Placed and remaining units"],
    },
    {
      number: "02",
      audience: "Logistics leaders",
      problem: "Volume alone is not enough to choose equipment: item dimensions, weight and constraints matter.",
      solution: "Compare cargo against transport profiles, review placement methods, and check volume, weight and freight estimates.",
      features: ["Configurable equipment profiles", "Placement method comparison", "Freight and volume calculators"],
    },
    {
      number: "03",
      audience: "Freight forwarders and 3PLs",
      problem: "Every cargo change means recalculating the proposal and explaining it to the customer again.",
      solution: "Combine different cargo, compare placement methods, then share a view or report showing the arrangement and remaining units.",
      features: ["Mixed cargo and multiple spaces", "3D view and shareable link", "PDF load report"],
    },
    {
      number: "04",
      audience: "Warehouse and dispatch teams",
      problem: "A volume total does not tell the team where each item goes, what remains, or how to respect delivery order.",
      solution: "Review item placement, apply configured constraints, adjust positions manually, and keep unplaced cargo visible.",
      features: ["Orientation, stacking and stops", "Validated manual placement", "Placed and remaining summary"],
    },
  ];

  return <main className="bg-[#f4f5f1] pb-16 text-slate-950">
    <section className="relative isolate overflow-hidden bg-[#f7f8f4]">
      <div aria-hidden="true" className="absolute -right-40 -top-48 -z-0 h-[34rem] w-[34rem] rounded-full bg-lime-300/35 blur-3xl" />
      <div className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[.82fr_1.18fr] lg:gap-14 lg:px-12 lg:py-20">
        <div className="relative z-10 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">CBM by Rekov <span className="mx-2 text-slate-300">/</span>{hasAudienceCopy ? (es ? "Planificación de carga" : "Load planning") : t("home.hero.kicker")}</p>
          <h1 className="mt-6 text-[clamp(2.8rem,5vw,5.25rem)] font-semibold leading-[.98] tracking-[-.055em] text-[#111a2a]">{es ? "Comprueba qué cabe antes de coordinar el cargue." : en ? "Know what fits before loading day." : t("home.hero.title")}</h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">{es ? "Para exportadores, agentes de carga y equipos de bodega: convierte medidas y cantidades en una propuesta 3D para contenedores y camiones, con lo ubicado y lo pendiente a la vista." : en ? "For exporters, freight forwarders and warehouse teams: turn cargo dimensions and quantities into a 3D container or truck plan, with placed and remaining items clearly shown." : t("home.hero.description")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/login?next=%2Fplanner" className="inline-flex min-h-12 items-center justify-center bg-[#b9ef3b] px-6 text-sm font-semibold text-[#101a27] transition hover:bg-[#a8e32b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">{t("home.ctaFree")}</Link>
            <Link href="/pricing" className="inline-flex min-h-12 items-center justify-center border border-slate-300 bg-white/60 px-6 text-sm font-semibold text-slate-900 transition hover:border-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">{locale.startsWith("es") ? "Ver planes y precios" : "View plans and pricing"}</Link>
          </div>
          <p className="mt-5 text-sm text-slate-500">{es ? "Empieza con una carga de prueba y revisa el resultado antes de decidir." : en ? "Start with a sample load and review the result before deciding." : t("home.workflow.guides")}</p>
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

    {hasAudienceCopy ? <InteractiveLoadDemo /> : null}

    {hasAudienceCopy ? <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20" aria-labelledby="audience-heading">
      <div className="grid gap-6 border-b border-slate-200 pb-7 md:grid-cols-[.7fr_1.3fr] md:items-end">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">{es ? "De la planificación al despacho" : "From planning to dispatch"}</p>
        <div>
          <h2 id="audience-heading" className="max-w-3xl text-3xl font-semibold leading-tight tracking-[-.035em] text-[#111a2a] sm:text-4xl">{es ? "Menos dudas antes de mover la carga." : "Fewer unanswered questions before cargo moves."}</h2>
          <p className="mt-3 max-w-3xl text-base leading-7 text-slate-600">{es ? "CBM ayuda a quienes preparan el envío, proponen el equipo o ejecutan el cargue a trabajar sobre el mismo plan visible." : "CBM helps the people preparing a shipment, selecting equipment and loading it work from the same visible plan."}</p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {audiences.map((item) => <article key={item.number} className="flex flex-col border border-slate-200 bg-white p-5 sm:p-6">
          <p className="font-mono text-xs tracking-[.16em] text-emerald-800">{item.number}</p>
          <h3 className="mt-4 text-xl font-semibold tracking-tight text-slate-950">{item.audience}</h3>
          <p className="mt-4 text-sm leading-6 text-slate-600">{item.problem}</p>
          <p className="mt-4 text-sm font-semibold leading-6 text-slate-900">{es ? "Cómo ayuda CBM" : "How CBM helps"}</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">{item.solution}</p>
          <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm font-medium leading-5 text-slate-700">
            {item.features.map((feature) => <li key={feature} className="flex gap-2"><span aria-hidden="true" className="text-emerald-700">↗</span>{feature}</li>)}
          </ul>
        </article>)}
      </div>
      <p className="mt-6 max-w-4xl text-xs leading-5 text-slate-500">{es ? "CBM permite revisar dimensiones, acomodo y restricciones que configures. La vista geométrica no sustituye la inspección del embalaje, la sujeción de la carga ni la verificación física del equipo." : "CBM helps review dimensions, placement and configured constraints. A geometric plan does not replace packaging, cargo-securing or equipment inspections."}</p>
    </section> : null}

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
