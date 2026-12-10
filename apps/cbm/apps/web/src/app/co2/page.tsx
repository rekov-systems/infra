"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";

type Mode = "sea" | "rail" | "road" | "air";
type Leg = { id: number; mode: Mode; tonnes: number; km: number; factor: number };
const DEFAULT_FACTOR: Record<Mode, number> = { sea: 0.016, rail: 0.028, road: 0.096, air: 0.6 };
const MODES: Mode[] = ["sea", "rail", "road", "air"];

export default function Co2Page() {
  const { t, locale } = useLocale();
  const [legs, setLegs] = useState<Leg[]>([{ id: 1, mode: "sea", tonnes: 2, km: 8000, factor: DEFAULT_FACTOR.sea }]);
  const [plannerCargoKg, setPlannerCargoKg] = useState<number | null>(null);
  const [plannerCargoM3, setPlannerCargoM3] = useState<number | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const kg = Number(params.get("weightKg"));
    if (params.has("weightKg") && Number.isFinite(kg) && kg >= 0) {
      setPlannerCargoKg(kg);
      setLegs((current) => current.map((leg, index) => index === 0 ? { ...leg, tonnes: kg / 1000 } : leg));
    }
    const volume = Number(params.get("volumeM3"));
    if (params.has("volumeM3") && Number.isFinite(volume) && volume >= 0) setPlannerCargoM3(volume);
  }, []);
  const totalKg = useMemo(() => legs.reduce((sum, leg) => sum + leg.tonnes * leg.km * leg.factor, 0), [legs]);

  function update(id: number, patch: Partial<Leg>) {
    setLegs((current) => current.map((leg) => leg.id === id ? { ...leg, ...patch } : leg));
  }
  function changeMode(leg: Leg, mode: Mode) {
    update(leg.id, { mode, factor: DEFAULT_FACTOR[mode] });
  }

  return (
    <main>
      <h1 className="page-title">{t("co2.title")}</h1>
      <p className="mb-4 text-sm text-slate-600">{t("co2.intro")}</p>
      <section className="card p-4">
        {plannerCargoKg !== null || plannerCargoM3 !== null ? <p className="mb-3 rounded-lg bg-cyan-50 p-3 text-sm text-cyan-950">{t("co2.plannerCargo")}{plannerCargoKg !== null ? <>: {plannerCargoKg.toLocaleString(locale)} kg ({formatNumber(locale, plannerCargoKg / 1000, 3)} t)</> : null}{plannerCargoM3 !== null ? <span>{plannerCargoKg !== null ? " · " : ": "}{t("co2.plannerVolume")}: {formatNumber(locale, plannerCargoM3, 3)} m³</span> : null}</p> : null}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t("co2.route")}</h2>
          <button className="btn btn-secondary" type="button" onClick={() => setLegs((current) => [...current, { id: Math.max(0, ...current.map((leg) => leg.id)) + 1, mode: "road", tonnes: 2, km: 100, factor: DEFAULT_FACTOR.road }])}>{t("co2.addLeg")}</button>
        </div>
        <div className="space-y-4">
          {legs.map((leg, index) => (
            <fieldset key={leg.id} className="rounded-lg border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold">{t("co2.leg")} {index + 1}</legend>
              <div className="field-grid">
                <label>{t("co2.mode")}<select value={leg.mode} onChange={(e) => changeMode(leg, e.target.value as Mode)}>{MODES.map((mode) => <option key={mode} value={mode}>{t(`mode.${mode}`)}</option>)}</select></label>
                <label>{t("co2.cargoT")}<input type="number" min={0} step="0.01" value={leg.tonnes} onChange={(e) => update(leg.id, { tonnes: Math.max(0, Number(e.target.value) || 0) })} /></label>
                <label>{t("co2.distanceKm")}<input type="number" min={0} step="1" value={leg.km} onChange={(e) => update(leg.id, { km: Math.max(0, Number(e.target.value) || 0) })} /></label>
                <label>{t("co2.factor")}<span className="mt-1 block text-xs text-slate-500">{t("co2.factorUnit")}</span><input type="number" min={0} step="0.001" value={leg.factor} onChange={(e) => update(leg.id, { factor: Math.max(0, Number(e.target.value) || 0) })} /></label>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 text-sm"><span>{t("co2.legResult")}</span><strong>{formatNumber(locale, leg.tonnes * leg.km * leg.factor, 1)} kg CO₂e</strong>{legs.length > 1 && <button className="btn btn-secondary" type="button" onClick={() => setLegs((current) => current.filter((item) => item.id !== leg.id))}>{t("co2.removeLeg")}</button>}</div>
            </fieldset>
          ))}
        </div>
      </section>
      <section className="card mt-4 p-4">
        <h2 className="text-lg font-semibold">{t("co2.result")}</h2>
        <p className="result-line">{formatNumber(locale, totalKg, 1)} kg CO₂e <span className="text-base text-slate-500">({formatNumber(locale, totalKg / 1000, 3)} t CO₂e)</span></p>
        <p className="mt-3 text-sm text-slate-600">{t("co2.formula")}</p>
        <p className="mt-2 text-sm text-slate-500">{t("co2.note")}</p>
        <p className="mt-2 text-sm"><a href="https://smartfreightcentre.org/news/13311209" target="_blank" rel="noreferrer" className="underline">{t("co2.source")}</a></p>
      </section>
    </main>
  );
}
