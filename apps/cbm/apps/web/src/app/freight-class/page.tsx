"use client";

import { useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";

// NMFTA's published full density scale (pcf -> indicative class).
// A commodity's NMFC item and tariff provisions remain authoritative.
const DENSITY_SCALE: Array<{ minPcf: number; cls: string }> = [
  { minPcf: 50, cls: "50" }, { minPcf: 35, cls: "55" }, { minPcf: 30, cls: "60" },
  { minPcf: 22.5, cls: "65" }, { minPcf: 15, cls: "70" }, { minPcf: 13.5, cls: "77.5" },
  { minPcf: 12, cls: "85" }, { minPcf: 10.5, cls: "92.5" }, { minPcf: 9, cls: "100" },
  { minPcf: 8, cls: "110" }, { minPcf: 7, cls: "125" }, { minPcf: 6, cls: "150" },
  { minPcf: 5, cls: "175" }, { minPcf: 4, cls: "200" }, { minPcf: 3, cls: "250" },
  { minPcf: 2, cls: "300" }, { minPcf: 1, cls: "400" }, { minPcf: 0, cls: "500" },
];

type UnitSystem = "imperial" | "metric";
const CM_TO_IN = 1 / 2.54;
const KG_TO_LB = 2.2046226218;
const CUFT_PER_CUIN = 1 / 1728;

export default function FreightClassPage() {
  const { t, locale } = useLocale();
  const [units, setUnits] = useState<UnitSystem>("imperial");
  const [l, setL] = useState("48");
  const [w, setW] = useState("40");
  const [h, setH] = useState("40");
  const [weight, setWeight] = useState("500");

  const result = useMemo(() => {
    const inputs = [l, w, h, weight].map(Number);
    if (inputs.some((value) => !Number.isFinite(value) || value <= 0)) return null;
    const conversion = units === "metric" ? CM_TO_IN : 1;
    const [lengthIn, widthIn, heightIn] = inputs.slice(0, 3).map((value) => value * conversion);
    const pounds = inputs[3]! * (units === "metric" ? KG_TO_LB : 1);
    const cuft = lengthIn! * widthIn! * heightIn! * CUFT_PER_CUIN;
    const pcf = pounds / cuft;
    const band = DENSITY_SCALE.find((row) => pcf >= row.minPcf);
    return { cuft, pcf, cls: band?.cls ?? "500" };
  }, [l, w, h, weight, units]);

  return (
    <main>
      <h1 className="page-title">{t("freightClass.title")}</h1>
      <section className="card p-4">
        <label className="form-field mb-4">{t("freightClass.units")}<select value={units} onChange={(event) => setUnits(event.target.value as UnitSystem)}><option value="imperial">{t("freightClass.imperial")}</option><option value="metric">{t("freightClass.metric")}</option></select></label>
        <form className="field-grid" onSubmit={(event) => event.preventDefault()}>
          <label>{t("calculator.length")} ({units === "metric" ? "cm" : "in"})<input type="number" min="0" step="any" value={l} onChange={(event) => setL(event.target.value)} /></label>
          <label>{t("calculator.width")} ({units === "metric" ? "cm" : "in"})<input type="number" min="0" step="any" value={w} onChange={(event) => setW(event.target.value)} /></label>
          <label>{t("calculator.height")} ({units === "metric" ? "cm" : "in"})<input type="number" min="0" step="any" value={h} onChange={(event) => setH(event.target.value)} /></label>
          <label>{t("freightClass.weight")} ({units === "metric" ? "kg" : "lb"})<input type="number" min="0" step="any" value={weight} onChange={(event) => setWeight(event.target.value)} /></label>
        </form>
      </section>
      {result ? <section className="result-panel mt-4" aria-live="polite">
        <p>{t("freightClass.classResult")} <strong>{result.cls}</strong></p>
        <p>{t("freightClass.densityResult")} {formatNumber(locale, result.pcf, 2)} lb/ft³ · {formatNumber(locale, result.pcf * 16.0184634, 1)} kg/m³</p>
        <p>{t("freightClass.volumeResult")} {formatNumber(locale, result.cuft, 3)} ft³</p>
      </section> : <p className="mt-3 text-sm text-amber-800" role="status">{t("freightClass.invalidInput")}</p>}
      <p className="mt-3 text-sm text-slate-500">{t("freightClass.note")}</p>
      <p className="mt-2 text-sm"><a className="underline" href="https://nmfta.org/standards/classification/packaging/ltl-freight-density-calculator/" target="_blank" rel="noreferrer">{t("freightClass.source")}</a></p>
    </main>
  );
}
