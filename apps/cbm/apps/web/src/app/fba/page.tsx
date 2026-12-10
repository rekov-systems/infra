"use client";

import { useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";

export default function FbaPage() {
  const { t, locale } = useLocale();
  const [l, setL] = useState(40);
  const [w, setW] = useState(30);
  const [h, setH] = useState(20);
  const [kg, setKg] = useState(8);

  const analysis = useMemo(() => {
    const valid = [l, w, h, kg].every((value) => Number.isFinite(value) && value > 0);
    if (!valid) return { valid, fit: "", sides: [] as number[], volume: 0, girth: 0 };
    const sides = [l, w, h].sort((a, b) => b - a);
    const longest = sides[0] ?? 0;
    const girth = longest + 2 * ((sides[1] ?? 0) + (sides[2] ?? 0));
    const standard = longest <= 45 && (sides[1] ?? 0) <= 35 && (sides[2] ?? 0) <= 20 && kg <= 9;
    const oversize = longest > 63.5 || girth > 330 || kg > 23;
    const fit = standard ? t("fba.standard") : oversize ? t("fba.oversize") : t("fba.largeStandard");
    return { valid, fit, sides, volume: (l * w * h) / 1000, girth };
  }, [l, w, h, kg, t]);

  return (
    <main>
      <h1 className="page-title">{t("fba.title")}</h1>
      <form className="card p-4 field-grid" onSubmit={(e) => e.preventDefault()}>
        <label>
          {t("calculator.length")} (cm)
          <input type="number" min={0} step="any" value={l} onChange={(e) => setL(e.target.value === "" ? 0 : Number(e.target.value))} />
        </label>
        <label>
          {t("calculator.width")} (cm)
          <input type="number" min={0} step="any" value={w} onChange={(e) => setW(e.target.value === "" ? 0 : Number(e.target.value))} />
        </label>
        <label>
          {t("calculator.height")} (cm)
          <input type="number" min={0} step="any" value={h} onChange={(e) => setH(e.target.value === "" ? 0 : Number(e.target.value))} />
        </label>
        <label>
          {t("freightClass.weight")} (kg)
          <input type="number" min={0} step="any" value={kg} onChange={(e) => setKg(e.target.value === "" ? 0 : Number(e.target.value))} />
        </label>
      </form>
      {!analysis.valid ? <p role="alert" className="result-line">{t("fba.invalid")}</p> : <>
        <p className="result-line">{analysis.fit}</p>
        <p className="mt-2 text-sm">{t("fba.sortedDimensions")}: {analysis.sides.map((side) => formatNumber(locale, side, 1)).join(" × ")} cm · {t("fba.volume")}: {formatNumber(locale, analysis.volume, 3)} L · {t("fba.girth")}: {formatNumber(locale, analysis.girth, 1)} cm</p>
      </>}
      <p className="mt-3 text-sm text-slate-500">{t("fba.note")}</p>
    </main>
  );
}
