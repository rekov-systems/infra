"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EQUIPMENT_PROFILES } from "@cbm/catalog";
import { createEmptyCargoLine, PlanSettingsSchema } from "@cbm/domain";
import { runPacking, buildEffectiveSpace } from "@cbm/packing-engine";
import type { LoadPlanSceneProps } from "@cbm/3d-scenes";
import { useLocale } from "@/components/shell/locale";

const LoadPlanScene = dynamic<LoadPlanSceneProps>(
  () => import("@cbm/3d-scenes").then((module) => module.LoadPlanScene),
  { ssr: false, loading: () => <div className="h-[280px] animate-pulse bg-slate-100 sm:h-[340px]" /> },
);

const PROFILE = EQUIPMENT_PROFILES.find((profile) => profile.id === "40HC")!;
const SETTINGS = PlanSettingsSchema.parse({});

export function InteractiveLoadDemo() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [lengthCm, setLengthCm] = useState(120);
  const [widthCm, setWidthCm] = useState(80);
  const [heightCm, setHeightCm] = useState(100);
  const [quantity, setQuantity] = useState(30);

  const plan = useMemo(() => {
    const line = {
      ...createEmptyCargoLine("marketing-demo-cargo"),
      name: es ? "Caja de muestra" : "Sample carton",
      lengthMm: lengthCm * 10,
      widthMm: widthCm * 10,
      heightMm: heightCm * 10,
      quantity,
      unitWeightG: 20_000,
    };
    const lines = [line];
    const space = buildEffectiveSpace(PROFILE, SETTINGS, PROFILE.id);
    const result = runPacking({ lines, space, settings: SETTINGS, method: "greedy", budgetMs: 100 }, PROFILE.flags.supportsAxleCards, PROFILE);
    return { lines, space, result };
  }, [es, lengthCm, widthCm, heightCm, quantity]);

  const volumeM3 = plan.result.metrics.volumeUsedMm3 / 1_000_000_000;
  const weightKg = plan.result.metrics.weightG / 1000;
  const labels = es
    ? { eyebrow: "PRUEBA EL PLANIFICADOR", title: "Ajusta la carga y mira cómo cambia el acomodo.", text: "Modifica las medidas o la cantidad. CBM recalcula la distribución en 3D con el mismo motor del planificador.", length: "Largo (cm)", width: "Ancho (cm)", height: "Alto (cm)", quantity: "Unidades", placed: "ubicadas", volume: "Volumen ubicado", weight: "Peso estimado", cta: "Probar gratis", disclaimer: "Vista geométrica de muestra; revisa restricciones y condiciones reales antes de cargar." }
    : { eyebrow: "TRY THE LOAD PLANNER", title: "Change the cargo and see the arrangement update.", text: "Edit the dimensions or quantity. CBM recalculates the 3D arrangement with the same engine used by the planner.", length: "Length (cm)", width: "Width (cm)", height: "Height (cm)", quantity: "Units", placed: "placed", volume: "Placed volume", weight: "Estimated weight", cta: "Try it free", disclaimer: "Sample geometric view; check real restrictions and conditions before loading." };

  const fields = [
    { key: "length", label: labels.length, value: lengthCm, set: setLengthCm, max: 1203 },
    { key: "width", label: labels.width, value: widthCm, set: setWidthCm, max: 235 },
    { key: "height", label: labels.height, value: heightCm, set: setHeightCm, max: 269 },
  ];

  return <section className="mx-auto max-w-[1440px] px-5 pb-12 sm:px-8 lg:px-12 lg:pb-20" aria-labelledby="interactive-demo-title">
    <div className="grid overflow-hidden border border-slate-200 bg-white shadow-[0_24px_70px_-46px_rgba(15,23,42,.42)] lg:grid-cols-[.78fr_1.22fr]">
      <div className="flex flex-col justify-center bg-[#f7f9f6] p-6 sm:p-9 lg:p-11">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{labels.eyebrow}</p>
        <h2 id="interactive-demo-title" className="mt-4 max-w-xl text-3xl font-semibold leading-tight tracking-[-.035em] text-slate-950 sm:text-4xl">{labels.title}</h2>
        <p className="mt-4 max-w-xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">{labels.text}</p>
        <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          {fields.map((field) => <label key={field.key} className="grid gap-1.5 text-xs font-medium text-slate-600">
            <span>{field.label}</span>
            <input aria-label={field.label} type="number" min={1} max={field.max} step={1} value={field.value} onChange={(event) => field.set(Math.max(1, Math.min(field.max, Number(event.target.value) || 1)))} className="h-11 w-full min-w-0 border border-slate-300 bg-white px-3 text-base font-semibold text-slate-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15" />
          </label>)}
          <label className="col-span-2 grid gap-1.5 text-xs font-medium text-slate-600 sm:col-span-4 lg:col-span-2 xl:col-span-4">
            <span className="flex items-center justify-between"><span>{labels.quantity}</span><strong className="text-sm text-slate-950">{quantity}</strong></span>
            <input aria-label={labels.quantity} type="range" min={1} max={60} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="h-10 w-full accent-emerald-700" />
          </label>
        </div>
        <Link href="/login?next=%2Fplanner" className="mt-6 inline-flex min-h-12 w-fit items-center justify-center bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200">{labels.cta}</Link>
        <p className="mt-3 max-w-xl text-xs leading-5 text-slate-500">{labels.disclaimer}</p>
      </div>

      <div className="min-w-0">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
          <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-emerald-800">{es ? "VISTA 3D · CONTENEDOR 40 HC" : "3D VIEW · 40 HC CONTAINER"}</p>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />3D</span>
        </div>
        <div className="h-[280px] bg-[#f8f8f5] sm:h-[340px] lg:h-[390px]">
          <LoadPlanScene space={plan.space} placements={plan.result.placements} cargoLines={plan.lines} fallbackMessage={es ? "La vista 3D no está disponible en este dispositivo." : "3D view is unavailable on this device."} emptyMessage={es ? "No hay unidades ubicadas con estas medidas." : "No units fit with these dimensions."} viewMode="operational" cameraPreset="operational" />
        </div>
        <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-white">
          <div className="px-3 py-3 sm:px-5 sm:py-4"><strong className="block text-lg font-semibold tracking-tight text-slate-950">{plan.result.placed}/{quantity}</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{labels.placed}</span></div>
          <div className="px-3 py-3 sm:px-5 sm:py-4"><strong className="block text-lg font-semibold tracking-tight text-slate-950">{new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(volumeM3)} m³</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{labels.volume}</span></div>
          <div className="px-3 py-3 sm:px-5 sm:py-4"><strong className="block text-lg font-semibold tracking-tight text-slate-950">{new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(weightKg)} kg</strong><span className="mt-1 block text-[11px] leading-4 text-slate-500">{labels.weight}</span></div>
        </div>
      </div>
    </div>
  </section>;
}
