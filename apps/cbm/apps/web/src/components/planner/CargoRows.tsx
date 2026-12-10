"use client";

import { Fragment, useState } from "react";
import { CargoRowRules } from "./CargoRowRules";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { usePlannerStore } from "@/stores/planner-store";
import {
  TECH_LIMITS,
  createEmptyCargoLine,
  displayLengthToMm,
  displayWeightToG,
  gToDisplayWeight,
  lengthUnitLabel,
  mmToDisplayLength,
  newLineId,
} from "@cbm/domain";

function parseClipboardGrid(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quoted && ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\t") { row.push(cell); cell = ""; }
    else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every((value) => !value.trim())) rows.pop();
  return rows;
}

export function CargoRows({ lockQty, issuesByLine = {} }: { lockQty: boolean; issuesByLine?: Record<string, string[]> }) {
  const { t, locale } = useLocale();
  const [openRules, setOpenRules] = useState<string | null>(null);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [rowsToAdd, setRowsToAdd] = useState(1);
  const measurement = usePlannerStore((s) => s.measurement);
  const lines = usePlannerStore((s) => s.lines);
  const setLine = usePlannerStore((s) => s.setLine);
  const addLine = usePlannerStore((s) => s.addLine);
  const duplicateLine = usePlannerStore((s) => s.duplicateLine);
  const removeLine = usePlannerStore((s) => s.removeLine);
  const setMeasurement = usePlannerStore((s) => s.setMeasurement);
  const remainingRows = Math.max(0, TECH_LIMITS.maxCargoLines - lines.length);
  const replaceLines = usePlannerStore((s) => s.replaceLines);

  function pasteCargoGrid(event: React.ClipboardEvent<HTMLDivElement>) {
    const pasted = parseClipboardGrid(event.clipboardData.getData("text/plain"));
    if (pasted.length === 1 && (pasted[0]?.length ?? 0) === 1) return;
    const target = event.target as HTMLElement;
    const cell = target.closest("td");
    const tr = target.closest("tr[data-line-id]");
    const lineId = tr?.getAttribute("data-line-id");
    const startRow = lines.findIndex((line) => line.lineId === lineId);
    if (!cell || startRow < 0) return;
    event.preventDefault();
    const startCol = Array.from(tr?.children ?? []).indexOf(cell);
    const next = JSON.parse(JSON.stringify(usePlannerStore.getState().lines)) as typeof lines;
    const required = Math.min(TECH_LIMITS.maxCargoLines, startRow + pasted.length);
    while (next.length < required) next.push(createEmptyCargoLine(newLineId()));
    const categories = [
      ["other", t("cargo.other")], ["electronics", t("cargo.electronics")],
      ["furniture", t("cargo.furniture")], ["clothing", t("cargo.textiles")],
      ["food", t("cargo.food")], ["industrial", t("cargo.industrial")],
    ];
    const shapes = [["box", t("cargo.box")], ["cylinder", t("cargo.cylinder")]];
    for (let r = 0; r < Math.min(pasted.length, required - startRow); r++) {
      const line = next[startRow + r];
      if (!line) continue;
      for (let c = 0; c < (pasted[r]?.length ?? 0); c++) {
        const value = (pasted[r]?.[c] ?? "").trim();
        if (!value) continue;
        const column = startCol + c;
        if (column === 0) line.name = value;
        else if (column === 1) {
          const match = categories.find(([id, label]) => id === value.toLowerCase() || label.toLowerCase() === value.toLowerCase());
          if (match) line.category = match[0] as typeof line.category;
        } else if (column === 2) {
          const match = shapes.find(([id, label]) => id === value.toLowerCase() || label.toLowerCase() === value.toLowerCase());
          if (match) line.shape = match[0] as typeof line.shape;
        } else if (column >= 3 && column <= 7) {
          const number = Number(value);
          if (!Number.isFinite(number) || number < 0) continue;
          if (column === 3 && line.shape === "box") line.lengthMm = displayLengthToMm(number, measurement);
          else if (column === 4) {
            const mm = displayLengthToMm(number, measurement);
            line.widthMm = mm;
            if (line.shape === "cylinder") line.diameterMm = mm;
          } else if (column === 5) line.heightMm = displayLengthToMm(number, measurement);
          else if (column === 6 && Number.isInteger(number) && number >= 1) line.quantity = number;
          else if (column === 7) line.unitWeightG = displayWeightToG(number, measurement);
        } else if (column === 8) line.sku = value;
      }
    }
    replaceLines(next);
  }

  return (
    <section className="cargo-section">
      <div className="cargo-toolbar">
        <div><h2 className="section-title">{t("planner.cargoItems")}</h2><p className="section-subtitle">{t("planner.cargoHint")}</p></div>
        <div className="view-switch" role="group" aria-label={t("planner.cargoLayout")}>
          <button type="button" className={view === "cards" ? "selected" : ""} onClick={() => setView("cards")}>{t("planner.cards")}</button>
          <button type="button" className={view === "table" ? "selected" : ""} onClick={() => setView("table")}>{t("planner.classicTable")}</button>
        </div>
      </div>
      <label className="mb-2 block">
        {t("planner.inputUnits")}
        <select
          className="ml-2"
          value={`${measurement.lengthSystem}-${measurement.weightSystem}`}
          onChange={(e) => {
            const [lengthSystem, weightSystem] = e.target.value.split("-") as [
              "metric" | "imperial",
              "metric" | "imperial",
            ];
            setMeasurement({ lengthSystem, weightSystem });
          }}
        >
          <option value="metric-metric">cm / kg</option>
          <option value="imperial-imperial">in / lb</option>
          <option value="imperial-metric">in / kg</option>
          <option value="metric-imperial">cm / lb</option>
        </select>
      </label>
      {view === "cards" ? <div className="cargo-card-list">
        {lines.map((line, index) => {
          const volume = line.shape === "cylinder" ? Math.PI * (line.diameterMm ?? line.widthMm) ** 2 * line.heightMm / 4 : line.lengthMm * line.widthMm * line.heightMm;
          const totalM3 = volume * line.quantity / 1e9;
          const issues = issuesByLine[line.lineId] ?? [];
          const missing = [
            line.shape === "box" && !line.lengthMm ? t("cargo.length") : "",
            !(line.shape === "cylinder" ? line.diameterMm ?? line.widthMm : line.widthMm) ? (line.shape === "cylinder" ? t("cargo.diameter") : t("cargo.width")) : "",
            !line.heightMm ? t("cargo.height") : "",
          ].filter(Boolean);
          return <article className={issues.length || missing.length ? "cargo-card has-issue" : "cargo-card"} key={line.lineId}>
            <header className="cargo-card-head"><span className="cargo-index">{String.fromCharCode(65 + index % 26)}</span><input className="cargo-name" placeholder={t("cargo.namePlaceholder")} aria-label={t("cargo.name")} value={line.name} onChange={(e) => setLine(line.lineId, { name: e.target.value })} /><span className="cargo-volume">{totalM3 ? `${formatNumber(locale, totalM3, 3)} m³` : "— m³"}</span><button type="button" className="icon-button" title={t("cargo.duplicateTitle")} aria-label={t("cargo.duplicateTitle")} onClick={() => duplicateLine(line.lineId)}>{t("cargo.duplicate")}</button><button type="button" className="icon-button danger" title={t("cargo.deleteTitle")} aria-label={t("cargo.deleteTitle")} onClick={() => removeLine(line.lineId)}>×</button></header>
            <div className={`cargo-input-grid${line.shape === "cylinder" ? " cargo-input-grid-cylinder" : ""}`}>
              {line.shape === "box" ? <label>{t("cargo.length")}<input type="number" min="0" value={line.lengthMm ? mmToDisplayLength(line.lengthMm, measurement) : ""} onChange={(e) => setLine(line.lineId, { lengthMm: displayLengthToMm(Number(e.target.value), measurement) })} /></label> : null}
              <label>{line.shape === "cylinder" ? t("cargo.diameter") : t("cargo.width")}<input type="number" min="0" value={(line.shape === "cylinder" ? line.diameterMm ?? line.widthMm : line.widthMm) ? mmToDisplayLength(line.shape === "cylinder" ? line.diameterMm ?? line.widthMm : line.widthMm, measurement) : ""} onChange={(e) => { const mm = displayLengthToMm(Number(e.target.value), measurement); setLine(line.lineId, line.shape === "cylinder" ? { diameterMm: mm, widthMm: mm } : { widthMm: mm }); }} /></label>
              <label>{t("cargo.height")}<input type="number" min="0" value={line.heightMm ? mmToDisplayLength(line.heightMm, measurement) : ""} onChange={(e) => setLine(line.lineId, { heightMm: displayLengthToMm(Number(e.target.value), measurement) })} /></label>
              <label>{t("cargo.quantity")}<input type="number" min="1" disabled={lockQty} value={line.quantity} onChange={(e) => setLine(line.lineId, { quantity: Math.max(1, Number(e.target.value)) })} /></label>
              <label>{t("cargo.unitWeight")} ({measurement.weightSystem === "metric" ? "kg" : "lb"})<input type="number" min="0" value={line.unitWeightG != null ? gToDisplayWeight(line.unitWeightG, measurement) : ""} onChange={(e) => setLine(line.lineId, { unitWeightG: e.target.value === "" ? undefined : displayWeightToG(Number(e.target.value), measurement) })} /></label>
            </div>
            <div className="cargo-meta-grid">
              <label>{t("cargo.type")}<select value={line.shape} onChange={(e) => setLine(line.lineId, { shape: e.target.value as "box" | "cylinder" })}><option value="box">{`□ ${t("cargo.box")}`}</option><option value="cylinder">{`◉ ${t("cargo.cylinder")}`}</option></select></label>
              <label>{t("cargo.category")}<select value={line.category} onChange={(e) => setLine(line.lineId, { category: e.target.value as typeof line.category })}><option value="other">{t("cargo.other")}</option><option value="electronics">{t("cargo.electronics")}</option><option value="furniture">{t("cargo.furniture")}</option><option value="clothing">{t("cargo.textiles")}</option><option value="food">{t("cargo.food")}</option><option value="industrial">{t("cargo.industrial")}</option></select></label>
              <label>{t("cargo.code")}<input value={line.lineCode ?? line.sku ?? ""} onChange={(e) => setLine(line.lineId, { lineCode: e.target.value || undefined, sku: e.target.value || undefined })} /></label>
              <label>{t("cargo.color")}<input type="color" value={line.color ?? "#3977a8"} onChange={(e) => setLine(line.lineId, { color: e.target.value })} /></label>
            </div>
            {missing.length ? <p className="row-issue" role="alert">{t("notice.missing")}: {missing.join(", ")}</p> : null}
            {issues.map((issue) => <p className="row-issue" role="alert" key={issue}>{issue}</p>)}
            <div className="cargo-card-foot"><span>{t("cargo.totalWeight")} <b>{line.unitWeightG != null ? `${formatNumber(locale, gToDisplayWeight(line.unitWeightG, measurement) * line.quantity, 1)} ${measurement.weightSystem === "metric" ? "kg" : "lb"}` : "—"}</b></span><button type="button" className="text-button" onClick={() => setOpenRules(openRules === line.lineId ? null : line.lineId)}>{openRules === line.lineId ? t("cargo.hideRules") : t("cargo.handlingRoute")}</button></div>
            {openRules === line.lineId ? <CargoRowRules lineId={line.lineId} /> : null}
          </article>;
        })}
      </div> : null}
      {view === "table" ? <>
        <p className="units-note">{t("cargo.pasteHint")}</p>
        <div className="overflow-x-auto" onPaste={pasteCargoGrid}>
        <table className="data w-full text-sm">
          <thead>
            <tr>
              <th>{t("cargo.item")}</th>
              <th>{t("cargo.category")}</th>
              <th>{t("cargo.type")}</th>
              <th>{t("cargo.length")}</th>
              <th>{t("cargo.widthDiameter")}</th>
              <th>{t("cargo.height")}</th>
              <th>{t("cargo.qty")}</th>
              <th>{t("cargo.weight")}</th>
              <th>{t("cargo.sku")}</th>
              <th></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <Fragment key={line.lineId}>
              <tr data-line-id={line.lineId}>
                <td>
                  <input value={line.name} onChange={(e) => setLine(line.lineId, { name: e.target.value })} />
                </td>
                <td>
                  <select
                    value={line.category}
                    onChange={(e) =>
                      setLine(line.lineId, {
                        category: e.target.value as typeof line.category,
                      })
                    }
                  >
                    <option value="other">{t("cargo.other")}</option>
                    <option value="electronics">{t("cargo.electronics")}</option>
                    <option value="furniture">{t("cargo.furniture")}</option>
                    <option value="clothing">{t("cargo.textiles")}</option>
                    <option value="food">{t("cargo.food")}</option>
                    <option value="industrial">{t("cargo.industrial")}</option>
                  </select>
                </td>
                <td>
                  <select
                    value={line.shape}
                    onChange={(e) =>
                      setLine(line.lineId, { shape: e.target.value as "box" | "cylinder" })
                    }
                  >
                    <option value="box">{t("cargo.box")}</option>
                    <option value="cylinder">{t("cargo.cylinder")}</option>
                  </select>
                </td>
                <td>
                  {line.shape === "cylinder" ? <span aria-label={t("cargo.notApplicable")}>—</span> :
                  <input
                    type="number"
                    className="w-16"
                    value={line.lengthMm ? mmToDisplayLength(line.lengthMm, measurement) : ""}
                    onChange={(e) =>
                      setLine(line.lineId, {
                        lengthMm: displayLengthToMm(Number(e.target.value), measurement),
                      })
                    }
                  />}
                </td>
                <td>
                  <input
                    type="number"
                    className="w-16"
                    value={
                      line.shape === "cylinder"
                        ? mmToDisplayLength(line.diameterMm ?? line.widthMm, measurement)
                        : line.widthMm
                          ? mmToDisplayLength(line.widthMm, measurement)
                          : ""
                    }
                    onChange={(e) => {
                      const mm = displayLengthToMm(Number(e.target.value), measurement);
                      if (line.shape === "cylinder") setLine(line.lineId, { diameterMm: mm, widthMm: mm });
                      else setLine(line.lineId, { widthMm: mm });
                    }}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    className="w-16"
                    value={line.heightMm ? mmToDisplayLength(line.heightMm, measurement) : ""}
                    onChange={(e) =>
                      setLine(line.lineId, {
                        heightMm: displayLengthToMm(Number(e.target.value), measurement),
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    type="number"
                    className="w-14"
                    disabled={lockQty}
                    value={line.quantity}
                    onChange={(e) => setLine(line.lineId, { quantity: Math.max(1, Number(e.target.value)) })}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    className="w-14"
                    value={line.unitWeightG != null ? gToDisplayWeight(line.unitWeightG, measurement) : ""}
                    onChange={(e) => setLine(line.lineId, {
                      unitWeightG: e.target.value === "" ? undefined : displayWeightToG(Number(e.target.value), measurement),
                    })}
                  />
                </td>
                <td>
                  <input value={line.sku ?? ""} onChange={(e) => setLine(line.lineId, { sku: e.target.value })} />
                </td>
                <td>
                  <button
                    type="button"
                    className="text-slate-600"
                    onClick={() => setOpenRules(openRules === line.lineId ? null : line.lineId)}
                  >
                    {t("cargo.rules")}
                  </button>
                </td>
                <td>
                  <button type="button" className="text-red-600" onClick={() => removeLine(line.lineId)}>
                    ×
                  </button>
                </td>
              </tr>
              {openRules === line.lineId ? (
                <tr key={`${line.lineId}-rules`}>
                  <td colSpan={11}>
                    <CargoRowRules lineId={line.lineId} />
                  </td>
                </tr>
              ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
        </div>
      </> : null}
      <p className="units-note">{t("cargo.dimensionsIn")} {lengthUnitLabel(measurement)} · {t("cargo.weightIn")} {measurement.weightSystem === "metric" ? "kg" : "lb"}</p>
      <div className="add-rows">
      <label>{t("cargo.rowsToAdd")}<input aria-label={t("cargo.numberRows")} type="number" min="1" max={Math.min(100, remainingRows)} disabled={remainingRows === 0} value={Math.min(rowsToAdd, Math.max(1, remainingRows))} onChange={(e) => setRowsToAdd(Math.max(1, Math.min(100, remainingRows, Number(e.target.value) || 1)))} /></label>
      <button type="button" className="btn btn-primary mt-2" disabled={remainingRows === 0} onClick={() => { for (let i = 0; i < Math.min(rowsToAdd, remainingRows); i++) addLine(); }}>
        {t("cargo.addRows")}
      </button>
      </div>
    </section>
  );
}
