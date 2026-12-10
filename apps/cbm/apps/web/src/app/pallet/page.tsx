"use client";

import { calculatePalletCapacity, PALLET_LIBRARY, packPalletLayer, palletAsCargoLine } from "@cbm/pallets";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { palletTypeLabel } from "@/lib/pallet-labels";
import { usePlannerStore } from "@/stores/planner-store";
import { CargoLineSchema, displayLengthToMm, displayWeightToG, gToDisplayWeight, lengthUnitLabel, mmToDisplayLength, weightUnitLabel, type CargoLine, type MeasurementContext } from "@cbm/domain";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";

export default function PalletPage() {
  const { t, td, locale  } = useLocale();
  const replaceLines = usePlannerStore((state) => state.replaceLines);
  const setPlannerMeasurement = usePlannerStore((state) => state.setMeasurement);
  const [measurement, setMeasurement] = useState<MeasurementContext>({ lengthSystem: "metric", weightSystem: "metric" });
  const [id, setId] = useState(PALLET_LIBRARY[0]?.id ?? "eur");
  const [lengthMm, setLengthMm] = useState(400);
  const [widthMm, setWidthMm] = useState(300);
  const [heightMm, setHeightMm] = useState(250);
  const [quantity, setQuantity] = useState(100);
  const [unitWeightG, setUnitWeightG] = useState(12_000);
  const [maxHeightMm, setMaxHeightMm] = useState(1800);
  const [stackable, setStackable] = useState(false);
  const [maxStackKg, setMaxStackKg] = useState<number | undefined>();
  const [sent, setSent] = useState(false);
  const [handoff, setHandoff] = useState<{ lines: CargoLine[]; targetLineId: string } | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("from") !== "planner") return;
    try {
      const raw = sessionStorage.getItem("cbm-pallet-flow");
      if (!raw) return;
      const draft = JSON.parse(raw) as { version?: number; lines?: unknown; targetLineId?: string; measurement?: MeasurementContext };
      const parsed = CargoLineSchema.array().safeParse(draft.lines);
      const source = parsed.success ? parsed.data.find((row) => row.lineId === draft.targetLineId) : undefined;
      if (draft.version !== 1 || !parsed.success || !source || source.permissions.palletMode !== "pallet_required") return;
      const measure = draft.measurement;
      if (measure && (measure.lengthSystem === "metric" || measure.lengthSystem === "imperial") && (measure.weightSystem === "metric" || measure.weightSystem === "imperial")) setMeasurement(measure);
      setId(source.palletTypeId ?? PALLET_LIBRARY[0]?.id ?? "eur");
      setLengthMm(source.lengthMm); setWidthMm(source.widthMm); setHeightMm(source.heightMm);
      setQuantity(source.quantity); setUnitWeightG(source.unitWeightG ?? 0);
      setHandoff({ lines: parsed.data, targetLineId: source.lineId });
    } catch {
      setHandoff(null);
    }
  }, []);
  const pallet = PALLET_LIBRARY.find((row) => row.id === id) ?? PALLET_LIBRARY[0];
  const plan = useMemo(() => {
    if (!pallet) return null;
    const l = lengthMm, w = widthMm, h = heightMm, q = quantity, kg = unitWeightG / 1000, maxH = maxHeightMm;
    const valid = [l, w, h, q, kg, maxH].every(Number.isFinite) && l > 0 && w > 0 && h > 0 && Number.isInteger(q) && q > 0 && unitWeightG > 0 && maxH > pallet.heightMm;
    if (!valid) return { valid: false as const, perLayer: 0, layers: 0, unitsPerPallet: 0, fullPallets: 0, remainder: 0, palletRows: [], loadedHeight: 0, grossKg: 0, layerPlacements: [], mixedRotation: false, searchCapped: false };
    const layerPlacements = packPalletLayer(pallet.lengthMm, pallet.widthMm, l, w);
    const perLayer = layerPlacements.length;
    const mixedRotation = layerPlacements.some((placement) => placement.lengthMm !== layerPlacements[0]?.lengthMm || placement.widthMm !== layerPlacements[0]?.widthMm);
    const capacity = calculatePalletCapacity({ palletBaseHeightMm: pallet.heightMm, maxLoadedHeightMm: maxH, cartonHeightMm: h, cartonsPerLayer: perLayer, palletTareWeightG: pallet.tareWeightG, palletMaxPayloadG: pallet.maxPayloadG, cartonUnitWeightG: unitWeightG });
    const { layers, unitsPerPallet } = capacity;
    const fullPallets = unitsPerPallet ? Math.floor(q / unitsPerPallet) : 0;
    const remainder = unitsPerPallet ? q % unitsPerPallet : 0;
    const source = handoff?.lines.find((row) => row.lineId === handoff.targetLineId);
    const makeLine = (count: number, boxes: number, suffix: string) => {
      const line = palletAsCargoLine(pallet, `pallet_${crypto.randomUUID().slice(0, 8)}`);
      const usedLayers = Math.ceil(boxes / perLayer);
      const loadedHeight = pallet.heightMm + usedLayers * h;
      const localizedPallet = palletTypeLabel(pallet.id, t);
      line.name = `${source?.name || localizedPallet} · ${localizedPallet} ${suffix}`;
      line.quantity = count;
      line.heightMm = loadedHeight;
      line.unitWeightG = pallet.tareWeightG + Math.round(boxes * kg * 1000);
      line.permissions.stackable = stackable;
      line.permissions.maxStackKg = stackable ? maxStackKg : undefined;
      line.maxLoadedPalletHeightMm = maxH;
      line.loadedPallet = { palletTypeId: pallet.id, baseHeightMm: pallet.heightMm, tareWeightG: pallet.tareWeightG, loadedHeightMm: loadedHeight };
      if (source) {
        line.category = source.category; line.sku = source.sku; line.color = source.color;
        line.groupId = source.groupId; line.groupName = source.groupName;
        line.stopOrder = source.stopOrder; line.stopName = source.stopName;
        line.loadPriority = source.loadPriority; line.loadNote = source.loadNote;
      }
      return { line, loadedHeight, grossKg: line.unitWeightG / 1000 };
    };
    const palletRows = [] as ReturnType<typeof makeLine>[];
    if (unitsPerPallet && fullPallets) palletRows.push(makeLine(fullPallets, unitsPerPallet, t("pallet.full")));
    if (unitsPerPallet && remainder) palletRows.push(makeLine(1, remainder, t("pallet.partial")));
    const loadedHeight = palletRows.length ? Math.max(...palletRows.map((row) => row.loadedHeight)) : 0;
    const grossKg = palletRows.reduce((sum, row) => sum + row.grossKg * row.line.quantity, 0);
    return { valid: true as const, perLayer, layers, unitsPerPallet, fullPallets, remainder, palletRows, loadedHeight, grossKg, layerPlacements, mixedRotation, searchCapped: layerPlacements.length === 500 };
  }, [pallet, lengthMm, widthMm, heightMm, quantity, unitWeightG, maxHeightMm, stackable, maxStackKg, t, handoff]);

  if (!pallet || !plan) return null;
  const canSend = plan.valid && plan.unitsPerPallet > 0 && plan.palletRows.length > 0;
  function sendToPlanner() {
    if (!plan || !canSend) return;
    setPlannerMeasurement(measurement);
    if (handoff) {
      const index = handoff.lines.findIndex((line) => line.lineId === handoff.targetLineId);
      const merged = [...handoff.lines.slice(0, index), ...plan.palletRows.map(({ line }) => line), ...handoff.lines.slice(index + 1)];
      if (merged.length > 1000) return;
      replaceLines(merged);
    } else {
      replaceLines(plan.palletRows.map(({ line }) => line));
    }
    setSent(true);
  }

  return <main>
    <p className="eyebrow">REKOV · {t("nav.pallet")}</p>
    <h1 className="page-title">{t("pallet.title")}</h1>
    <p className="lead">{t("pallet.intro")}</p>
    <Link className="mt-3 inline-block text-sm text-cyan-800 underline" href="/guides/pallet-planning">{t("pallet.guideLink")} →</Link>
    <section className="card mt-5 p-5">
      <h2 className="text-lg font-semibold">{t("pallet.inputsTitle")}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="form-field">{td("pallet.type")}<select className={field} value={pallet.id} onChange={(e) => { setId(e.target.value); setSent(false); }}>{PALLET_LIBRARY.map((row) => <option key={row.id} value={row.id}>{palletTypeLabel(row.id, t)}</option>)}</select></label>
        <label className="form-field">{t("pallet.inputUnits")}<select className={field} value={`${measurement.lengthSystem}-${measurement.weightSystem}`} onChange={(e) => { const [lengthSystem, weightSystem] = e.target.value.split("-") as ["metric" | "imperial", "metric" | "imperial"]; setMeasurement({ lengthSystem, weightSystem }); setSent(false); }}><option value="metric-metric">cm / kg</option><option value="imperial-imperial">in / lb</option></select></label>
        <label className="form-field">{t("pallet.cartonLength")} ({lengthUnitLabel(measurement)})<input className={field} type="number" min="0.1" step="any" value={mmToDisplayLength(lengthMm, measurement)} onChange={(e) => { setLengthMm(displayLengthToMm(Number(e.target.value), measurement)); setSent(false); }} /></label>
        <label className="form-field">{t("pallet.cartonWidth")} ({lengthUnitLabel(measurement)})<input className={field} type="number" min="0.1" step="any" value={mmToDisplayLength(widthMm, measurement)} onChange={(e) => { setWidthMm(displayLengthToMm(Number(e.target.value), measurement)); setSent(false); }} /></label>
        <label className="form-field">{t("pallet.cartonHeight")} ({lengthUnitLabel(measurement)})<input className={field} type="number" min="0.1" step="any" value={mmToDisplayLength(heightMm, measurement)} onChange={(e) => { setHeightMm(displayLengthToMm(Number(e.target.value), measurement)); setSent(false); }} /></label>
        <label className="form-field">{t("pallet.quantity")}<input className={field} type="number" min="1" step="1" value={quantity} onChange={(e) => { setQuantity(Number(e.target.value)); setSent(false); }} /></label>
        <label className="form-field">{t("pallet.cartonWeight")} ({weightUnitLabel(measurement)})<input className={field} type="number" min="0.001" step="any" required value={unitWeightG ? gToDisplayWeight(unitWeightG, measurement) : ""} onChange={(e) => { setUnitWeightG(displayWeightToG(Number(e.target.value), measurement)); setSent(false); }} /></label>
        <label className="form-field">{t("pallet.maxLoadedHeight")} ({lengthUnitLabel(measurement)})<input className={field} type="number" min="0.1" step="any" value={mmToDisplayLength(maxHeightMm, measurement)} onChange={(e) => { setMaxHeightMm(displayLengthToMm(Number(e.target.value), measurement)); setSent(false); }} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={stackable} onChange={(e) => { setStackable(e.target.checked); setSent(false); }} />{t("pallet.stackable")}</label>
        {stackable ? <label className="form-field">{t("pallet.maxStackLoad")} ({weightUnitLabel(measurement)})<input className={field} type="number" min="0" step="any" placeholder={t("rules.unlimited")} value={maxStackKg == null ? "" : gToDisplayWeight(Math.round(maxStackKg * 1000), measurement)} onChange={(e) => { setMaxStackKg(e.target.value === "" ? undefined : displayWeightToG(Number(e.target.value), measurement) / 1000); setSent(false); }} /></label> : null}
      </div>
    </section>

    <section className="card mt-5 p-5" aria-live="polite">
      <h2 className="text-lg font-semibold">{t("pallet.resultTitle")}</h2>
      {!plan.valid ? <><p className="mt-3 text-amber-800">{t("pallet.invalidInputs")}</p>{unitWeightG <= 0 ? <p className="mt-1 text-sm text-amber-800" role="alert">{t("pallet.weightRequired")}</p> : null}</> : plan.perLayer === 0 ? <p className="mt-3 text-amber-800">{t("pallet.noCartonFit")}</p> : plan.unitsPerPallet === 0 ? <p className="mt-3 text-amber-800">{t("pallet.payloadOrHeightTooLow")}</p> : <>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3"><strong>{t("pallet.perLayer")}</strong><div>{plan.perLayer}</div></div>
          <div className="rounded-lg bg-slate-50 p-3"><strong>{t("pallet.unitsPerPallet")}</strong><div>{plan.unitsPerPallet}</div></div>
          <div className="rounded-lg bg-slate-50 p-3"><strong>{t("pallet.palletCount")}</strong><div>{plan.palletRows.reduce((sum, row) => sum + row.line.quantity, 0)}</div></div>
          <div className="rounded-lg bg-slate-50 p-3"><strong>{t("pallet.loadedHeight")}</strong><div>{formatNumber(locale, mmToDisplayLength(plan.loadedHeight, measurement), 1)} {lengthUnitLabel(measurement)}</div></div>
        </div>
        <div className="mt-5 rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold">{t("pallet.layerPreview")}</h3>
          <p className="mt-1 text-sm text-slate-600">{plan.perLayer} {t("pallet.perLayer").toLocaleLowerCase()}{plan.mixedRotation ? ` · ${t("pallet.mixedPattern")}` : ""}</p>
          <svg className="mt-3 h-56 w-full" viewBox={`0 0 ${pallet.lengthMm} ${pallet.widthMm}`} role="img" aria-label={t("pallet.layerPreview")}>
            <rect x="0" y="0" width={pallet.lengthMm} height={pallet.widthMm} fill="#f8fafc" stroke="#334155" strokeWidth={Math.max(2, pallet.lengthMm / 300)} />
            {plan.layerPlacements.map((placement, index) => <rect key={index} x={placement.xMm} y={placement.yMm} width={placement.lengthMm} height={placement.widthMm} fill="#bae6fd" stroke="#0369a1" strokeWidth={Math.max(1, pallet.lengthMm / 1000)} />)}
          </svg>
          <p className="mt-2 text-xs text-slate-500">{t("pallet.patternCaveat")}</p>
          {plan.searchCapped ? <p className="mt-2 text-sm text-amber-800" role="status">{t("pallet.searchCapped")}</p> : null}
        </div>
        <p className="mt-4 text-sm">{t("pallet.totalGrossWeight")}: {formatNumber(locale, gToDisplayWeight(plan.grossKg * 1000, measurement), 2)} {weightUnitLabel(measurement)} · {t("pallet.tare")}: {formatNumber(locale, gToDisplayWeight(pallet.tareWeightG, measurement), 2)} {weightUnitLabel(measurement)} · {t("pallet.maxPayload")}: {formatNumber(locale, gToDisplayWeight(pallet.maxPayloadG, measurement), 0)} {weightUnitLabel(measurement)}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3"><button className="btn btn-primary" type="button" onClick={sendToPlanner} disabled={!canSend}>{t("pallet.sendToPlanner")}</button>{sent ? <Link className="btn btn-ghost" href="/planner">{t("pallet.openPlanner")}</Link> : null}</div>
      </>}
      <p className="mt-4 text-sm text-slate-500">{t("pallet.note")}</p>
    </section>
  </main>;
}
