"use client";

import {
  CALCULATOR_DEFAULT_EQUIPMENT_IDS,
  getProfileById,
  profileUsableVolumeM3,
} from "@cbm/catalog";
import {
  createEmptyCargoLine,
  defaultMeasurementContext,
  displayLengthToMm,
  displayWeightToG,
  gToDisplayWeight,
  inputUnitsLabel,
  lengthUnitLabel,
  mmToDisplayLength,
  newLineId,
  PlanSettingsSchema,
  TECH_LIMITS,
  type CargoLine,
  type MeasurementContext,
} from "@cbm/domain";
import { evaluateRules } from "@cbm/rules-engine";
import {
  computeVolumeTotals,
  computeWm,
  estimateFreightCost,
  profileToCapacityRow,
  recommendContainers,
  type EquipmentCapacityRow,
} from "@cbm/volume-engine";
import { exportVolumeXlsx, parseVolumeXlsx } from "@cbm/import-export";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CbmPdfButton } from "./CbmPdfButton";
import { useLocale } from "@/components/shell/locale";
import { formatNumber, type MessageKey } from "@/lib/i18n";

function emptyRows(n: number): CargoLine[] {
  return Array.from({ length: n }, () => createEmptyCargoLine(newLineId()));
}

function nonNegativeInput(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function isCompleteCargoLine(line: CargoLine): boolean {
  const hasFootprint = line.shape === "cylinder"
    ? (line.diameterMm ?? line.widthMm) > 0
    : line.lengthMm > 0 && line.widthMm > 0;
  return hasFootprint && line.heightMm > 0 && Number.isSafeInteger(line.quantity) && line.quantity > 0;
}

const CALCULATOR_WARNING_KEYS: Record<string, string> = {
  CAPACITY_NOT_FIT_PROOF: "warn.capacity",
  DOOR_NOT_VERIFIED: "warn.door",
  WHEEL_ARCH_IGNORED_AIR: "warn.wheelArch",
  PALLET_FULL3D_BLOCKED: "warn.palletRotation",
  HEIGHT_NO_ORIENTATION_FITS: "warn.height",
  VOLUME_EXCEEDS_USABLE: "warn.volume",
  PALLETIZATION_REQUIRED: "pallet.requiredBeforePlan",
  PAYLOAD_EXCEEDS: "warn.payload",
  CHARGEABLE_WM_APPLIED: "warn.chargeable",
  DOOR_CARGO_NO_ORIENTATION_FITS: "warn.doorCargo",
};

export function CbmCalculator() {
  const [measurement, setMeasurement] = useState<MeasurementContext>(defaultMeasurementContext());
  const [lines, setLines] = useState<CargoLine[]>(() => emptyRows(5));
  const { t, td, locale  } = useLocale();
  const [equipment, setEquipment] = useState<EquipmentCapacityRow[]>(() =>
    CALCULATOR_DEFAULT_EQUIPMENT_IDS.map((id) =>
      profileToCapacityRow(getProfileById(id)!),
    ),
  );
  const [plan, setPlan] = useState(() => PlanSettingsSchema.parse({}));
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importPreview, setImportPreview] = useState<CargoLine[] | null>(null);
  const [pieceL, setPieceL] = useState("");
  const [pieceW, setPieceW] = useState("");
  const [pieceH, setPieceH] = useState("");
  const [fitProfileId, setFitProfileId] = useState<string>(CALCULATOR_DEFAULT_EQUIPMENT_IDS[0]);
  const [plannerTransferError, setPlannerTransferError] = useState(false);

  const totals = useMemo(() => computeVolumeTotals(lines), [lines]);
  const recommendations = useMemo(
    () => recommendContainers(totals, equipment),
    [totals, equipment],
  );
  const wm = useMemo(() => computeWm(totals, plan.transportMode), [totals, plan.transportMode]);
  const freight = plan.freight.enabled
    ? estimateFreightCost(wm.chargeableWM, plan.freight.ratePerWM)
    : 0;
  const warnings = useMemo(
    () =>
      evaluateRules({
        lines,
        profile: getProfileById(recommendations[0]?.profileId ?? "20DC"),
        plan,
        measurement,
        mode: "calculator",
      }),
    [lines, recommendations, plan, measurement],
  );

  function updateLine(id: string, patch: Partial<CargoLine>) {
    setLines((rows) => rows.map((r) => (r.lineId === id ? { ...r, ...patch } : r)));
  }

  function onUnitsChange(next: MeasurementContext) {
    setMeasurement(next);
  }

  async function onImport(file: File) {
    setImportErrors([]);
    setImportPreview(null);
    try {
      const buf = await file.arrayBuffer();
      const preview = parseVolumeXlsx(buf, measurement);
      setImportErrors(preview.errors.map((error) => {
        if (error.includes("5 MB")) return t("calculator.importTooLarge");
        if (error.includes("no cargo sheet")) return t("calculator.importNoSheet");
        if (error.includes("row limit")) return t("calculator.importRowLimit");
        if (error.includes("No valid cargo lines")) return t("calculator.importNoValidLines");
        const rowMatch = error.match(/^Row (\d+): invalid (dimensions|quantity|unit weight)\.$/);
        if (rowMatch) {
          const key = rowMatch[2] === "dimensions" ? "calculator.importInvalidDimensions" : rowMatch[2] === "quantity" ? "calculator.importInvalidQuantity" : "calculator.importInvalidWeight";
          return `${t(key)} (${rowMatch[1]})`;
        }
        return t("calculator.importUnreadable");
      }));
      if (preview.lines.length) setImportPreview(preview.lines);
    } catch {
      setImportErrors([t("calculator.importUnreadable")]);
    }
  }

  async function onDownloadTemplate() {
    const res = await fetch("/api/templates/cbm-volume");
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "cbm-volume-template.xlsx";
    a.click();
  }

  const fitEquipment = equipment.find((row) => row.profileId === fitProfileId);
  const pieceFit = useMemo(() => {
    const l = Number(pieceL);
    const w = Number(pieceW);
    const h = Number(pieceH);
    if (!fitEquipment || !Number.isFinite(l) || !Number.isFinite(w) || !Number.isFinite(h) || l <= 0 || w <= 0 || h <= 0) return null;
    const [pieceLmm, pieceWmm, pieceHmm] = [
      displayLengthToMm(l, measurement),
      displayLengthToMm(w, measurement),
      displayLengthToMm(h, measurement),
    ];
    const inner = [fitEquipment.lengthM * 1000, fitEquipment.widthM * 1000, fitEquipment.heightM * 1000];
    const orientations = [
      [pieceLmm, pieceWmm, pieceHmm], [pieceLmm, pieceHmm, pieceWmm],
      [pieceWmm, pieceLmm, pieceHmm], [pieceWmm, pieceHmm, pieceLmm],
      [pieceHmm, pieceLmm, pieceWmm], [pieceHmm, pieceWmm, pieceLmm],
    ];
    const inside = orientations.some(([lMm, wMm, hMm]) => lMm! <= inner[0]! && wMm! <= inner[1]! && hMm! <= inner[2]!);
    const door = getProfileById(fitProfileId)?.doorMm;
    const doorOpening = door
      ? orientations.some(([lMm, wMm, hMm]) => lMm! <= inner[0]! && wMm! <= inner[1]! && hMm! <= inner[2]! && wMm! <= door.clearW && hMm! <= door.clearH)
      : null;
    return { inside, doorOpening };
  }, [pieceL, pieceW, pieceH, fitEquipment, measurement]);

  function onExport() {
    const buf = exportVolumeXlsx(lines, measurement);
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "cbm-export.xlsx";
    a.click();
  }

  function sendCompleteRowsToPlanner() {
    const complete = lines.filter(isCompleteCargoLine);
    if (!complete.length) return;
    try {
      sessionStorage.setItem("cbm-planner-draft", JSON.stringify({ version: 1, lines: complete, measurement }));
      window.location.assign("/planner?from=cbm");
    } catch {
      setPlannerTransferError(true);
    }
  }

  const freightEstimatorHref = `/tools/freight-cost?${new URLSearchParams({
    weightKg: String(totals.weightKg),
    volumeM3: String(totals.volumeM3),
  }).toString()}`;

  function openFreightEstimator() {
    const complete = lines.filter(isCompleteCargoLine);
    try {
      sessionStorage.setItem("cbm-freight-cargo-draft", JSON.stringify({ version: 1, lines: complete, measurement }));
      window.location.assign(freightEstimatorHref);
    } catch { setPlannerTransferError(true); }
  }

  return (
    <div>
      <header className="mb-4">
        <h1 className="page-title">{t("calculator.title")}</h1>
        <p className="lead">{t("calculator.intro")}</p>
        <p className="mt-2 text-sm text-slate-600">{t("calculator.howToStart")}</p>
      </header>
      <div className="cluster-row">
        <div className="cluster">
          <span className="cluster-name">{t("calculator.units")}</span>
          <select
            value={inputUnitsLabel(measurement)}
            onChange={(e) => {
              const imperial = e.target.value.includes("in");
              onUnitsChange({
                lengthSystem: imperial ? "imperial" : "metric",
                weightSystem: imperial ? "imperial" : "metric",
              });
            }}
          >
            <option value="cm / kg">cm / kg</option>
            <option value="inch / lb">in / lb</option>
          </select>
        </div>
        <div className="cluster">
          <span className="cluster-name">{t("calculator.total")}</span>
          <span className="stat">{formatNumber(locale, totals.pieces)} {t("calculator.pieces")}</span>
          <span className="stat">{formatNumber(locale, totals.volumeM3, 3)} m³</span>
          <span className="stat">{totals.weightKnown ? `${formatNumber(locale, totals.weightKg, 1)} kg` : t("calculator.notChecked")}</span>
        </div>
        <details className="piece-check">
          <summary>{t("calculator.pieceCheck")}</summary>
          <div className="cluster calculator-fit-cluster">
          <select aria-label={t("calculator.fitProfile")} value={fitProfileId} onChange={(event) => setFitProfileId(event.target.value)}>
            {equipment.map((row) => <option key={row.profileId} value={row.profileId}>{row.profileId}</option>)}
          </select>
          <label className="piece-check-field">{t("calculator.length")} ({lengthUnitLabel(measurement)})<input
            type="number"
            className="compact-number"
            value={pieceL}
            onChange={(e) => setPieceL(e.target.value)}
          /></label>
          <label className="piece-check-field">{t("calculator.width")} ({lengthUnitLabel(measurement)})<input
            type="number"
            className="compact-number"
            value={pieceW}
            onChange={(e) => setPieceW(e.target.value)}
          /></label>
          <label className="piece-check-field">{t("calculator.height")} ({lengthUnitLabel(measurement)})<input
            type="number"
            className="compact-number"
            value={pieceH}
            onChange={(e) => setPieceH(e.target.value)}
          /></label>
          {pieceFit !== null ? <><span className="stat">{t("calculator.fit")}: {pieceFit.inside ? t("calculator.fits") : t("calculator.no")}</span><span className="stat">{t("calculator.doorFit")}: {pieceFit.doorOpening === null ? t("calculator.notChecked") : pieceFit.doorOpening ? t("calculator.fits") : t("calculator.no")}</span></> : null}
          <span className="calculator-fit-note text-xs text-slate-600">{t("calculator.pieceCheckHint")}</span>
          </div>
        </details>
      </div>

      <p className="mb-2 mt-3 text-sm text-slate-600">{t("calculator.rowsHint")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setLines(emptyRows(5))}>
          {t("calculator.reset")}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => {
          const sample = emptyRows(2);
          sample[0] = { ...sample[0], name: t("calculator.cartons"), widthMm: displayLengthToMm(60, measurement), lengthMm: displayLengthToMm(80, measurement), heightMm: displayLengthToMm(40, measurement), quantity: 45, unitWeightG: displayWeightToG(20, measurement) };
          sample[1] = { ...sample[1], name: t("calculator.cases"), widthMm: displayLengthToMm(100, measurement), lengthMm: displayLengthToMm(120, measurement), heightMm: displayLengthToMm(100, measurement), quantity: 10, unitWeightG: displayWeightToG(125, measurement) };
          setLines(sample);
        }}>
          {t("calculator.example")}
        </button>
      </div>

      <div className="mt-4 overflow-x-auto card p-2">
        <table className="data cbm-lines-table w-full text-sm">
          <thead>
            <tr>
              <th>#</th>
              <th>{t("calculator.item")}</th>
              <th>{t("calculator.width")} ({lengthUnitLabel(measurement)})</th>
              <th>{t("calculator.length")} ({lengthUnitLabel(measurement)})</th>
              <th>{t("calculator.height")} ({lengthUnitLabel(measurement)})</th>
              <th>{t("calculator.quantity")}</th>
              <th>{t("calculator.unitWeight")} ({measurement.weightSystem === "metric" ? "kg" : "lb"})</th>
              <th>{t("calculator.cbm")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => {
              const rowVol = computeVolumeTotals([line]);
              return (
                <tr key={line.lineId}>
                  <td>{i + 1}</td>
                  <td><input type="text" className="w-32" value={line.name} placeholder={t("calculator.item")} onChange={(e) => updateLine(line.lineId, { name: e.target.value })} /></td>
                  <td>
                    <input
                      type="number"
                      className="w-20"
                      min="0"
                      value={line.widthMm ? mmToDisplayLength(line.widthMm, measurement) : ""}
                      onChange={(e) =>
                        updateLine(line.lineId, {
                          widthMm: displayLengthToMm(nonNegativeInput(e.target.value), measurement),
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      className="w-20"
                      min="0"
                      value={line.lengthMm ? mmToDisplayLength(line.lengthMm, measurement) : ""}
                      onChange={(e) =>
                        updateLine(line.lineId, {
                          lengthMm: displayLengthToMm(nonNegativeInput(e.target.value), measurement),
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      className="w-20"
                      min="0"
                      value={line.heightMm ? mmToDisplayLength(line.heightMm, measurement) : ""}
                      onChange={(e) =>
                        updateLine(line.lineId, {
                          heightMm: displayLengthToMm(nonNegativeInput(e.target.value), measurement),
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      className="w-16"
                      min="1"
                      step="1"
                      value={line.quantity}
                      onChange={(e) => {
                        const quantity = Number(e.target.value);
                        updateLine(line.lineId, { quantity: Number.isSafeInteger(quantity) ? Math.max(1, quantity) : 1 });
                      }}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      className="w-20"
                      min="0"
                      value={
                        line.unitWeightG != null
                          ? gToDisplayWeight(line.unitWeightG, measurement)
                          : ""
                      }
                      onChange={(e) =>
                        updateLine(line.lineId, {
                          unitWeightG: displayWeightToG(nonNegativeInput(e.target.value), measurement),
                        })
                      }
                    />
                  </td>
                  <td>{formatNumber(locale, rowVol.volumeM3, 3)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setLines((rows) => rows.filter((row) => row.lineId !== line.lineId))}
                    >
                      x
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <RowControls
          rowCount={lines.length}
          rowLimit={TECH_LIMITS.maxCargoLines}
          onAdd={() =>
            setLines((l) =>
              l.length < TECH_LIMITS.maxCargoLines ? [...l, createEmptyCargoLine(newLineId())] : l,
            )
          }
          onImport={onImport}
          onExport={onExport}
          onTemplate={() => void onDownloadTemplate()}
          importErrors={importErrors}
          t={t}
        />
        {importPreview ? <section className="mt-4 rounded-xl border border-cyan-200 bg-cyan-50 p-4" aria-live="polite">
          <h3 className="font-semibold">{t("calculator.importPreviewTitle")}</h3>
          <p className="mt-1 text-sm">{formatNumber(locale, importPreview.length)} {t("calculator.importPreviewLines")} · {formatNumber(locale, computeVolumeTotals(importPreview).pieces)} {t("calculator.pieces")} · {formatNumber(locale, computeVolumeTotals(importPreview).volumeM3, 3)} m³</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => { setLines(importPreview); setImportPreview(null); setImportErrors([]); }}>{t("calculator.importApply")}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setImportPreview(null)}>{t("calculator.importCancel")}</button>
          </div>
        </section> : null}
      </div>

      <details className="equipment-edit card mt-4">
        <summary>{t("calculator.editEquipment")}</summary>
        <p className="mt-2 text-sm text-slate-600">{t("calculator.editEquipmentHint")}</p>
        <EquipmentTable equipment={equipment} setEquipment={setEquipment} t={t} />
      </details>
      {recommendations.length ? <section className="mt-4 card p-4">
        <h2 className="font-semibold">{t("calculator.capacityScreening")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("calculator.capacityScreeningNote")}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="data w-full text-sm">
            <thead><tr><th>{t("calculator.equipment")}</th><th>{t("calculator.cbm")}</th><th>{t("calculator.usable")}</th><th>{t("calculator.volumeCheck")}</th><th>{t("calculator.totalWeight")}</th><th>{t("calculator.payload")}</th><th>{t("calculator.payloadCheck")}</th></tr></thead>
            <tbody>{equipment.map((row) => {
              const recommendation = recommendations.find((item) => item.profileId === row.profileId);
              if (!recommendation) return null;
              return <tr key={row.profileId}><th scope="row">{row.profileId}</th><td>{formatNumber(locale, totals.volumeM3, 3)} m³</td><td>{formatNumber(locale, row.usableVolumeM3, 3)} m³</td><td>{t(recommendation.fitsVolume ? "calculator.fits" : "calculator.no")}</td><td>{totals.weightKnown ? `${formatNumber(locale, totals.weightKg, 1)} kg` : t("calculator.notChecked")}</td><td>{formatNumber(locale, row.payloadKg, 0)} kg</td><td>{recommendation.fitsPayload == null ? t("calculator.notChecked") : t(recommendation.fitsPayload ? "calculator.fits" : "calculator.no")}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </section> : null}

      <section className="mt-4 card p-4">
        <h2 className="font-semibold">{t("calculator.planIn3d")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("calculator.planIn3dHint")}</p>
        <button type="button" className="btn btn-primary mt-3" disabled={!lines.some(isCompleteCargoLine)} onClick={sendCompleteRowsToPlanner}>{t("calculator.planIn3dAction")}</button>
        {plannerTransferError ? <p className="mt-2 text-sm text-rose-700" role="alert">{t("calculator.planIn3dError")}</p> : null}
      </section>

      <div className="mt-4 card p-4">
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={plan.freight.enabled}
            onChange={(e) =>
              setPlan((p) => ({ ...p, freight: { ...p.freight, enabled: e.target.checked } }))
            }
          />
          {t("calculator.freight")}
        </label>
        <p className="mt-1 text-sm text-slate-600">{t("calculator.freightHint")}</p>
        {plan.freight.enabled ? (
          <div className="mt-2 flex gap-2">
            <input
              type="number"
              className="w-32"
              value={plan.freight.ratePerWM}
              onChange={(e) =>
                setPlan((p) => ({
                  ...p,
                  freight: { ...p.freight, ratePerWM: Number(e.target.value) },
                }))
              }
            />
            <span>{t("calculator.freightRate")}</span>
          </div>
        ) : null}
        {plan.freight.enabled ? <>
          <p className="mt-2">{t("calculator.chargeableWM")}: {formatNumber(locale, wm.chargeableWM, 3)}</p>
          <p>{t("calculator.freightEstimate")} ({plan.freight.currency}): {formatNumber(locale, freight, 2)}</p>
        </> : null}
        {totals.pieces > 0 ? <button type="button" className="btn btn-ghost mt-3 inline-flex" onClick={openFreightEstimator}>{t("calculator.openFreightEstimator")}</button> : null}
      </div>

      {warnings.length ? <section className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        <h2 className="font-semibold">{t("calculator.resultNotes")}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
        {warnings.map((w) => (
          <li key={`${w.code}-${w.lineId ?? ""}`}>
            {td(`calculator.severity.${w.severity}`)}: {td(CALCULATOR_WARNING_KEYS[w.code] ?? w.code)}
          </li>
        ))}
        </ul>
      </section> : null}

      <CbmPdfButton lines={lines} totals={totals} wm={wm} freight={freight} recommendations={recommendations} measurement={measurement} />
    </div>
  );
}

function RowControls({
  rowCount,
  rowLimit,
  onAdd,
  onImport,
  onExport,
  onTemplate,
  importErrors,
  t,
}: {
  rowCount: number;
  rowLimit: number;
  onAdd: () => void;
  onImport: (f: File) => void;
  onExport: () => void;
  onTemplate: () => void;
  importErrors: string[];
  t: (key: MessageKey) => string;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <span className="self-center text-sm text-slate-600" aria-live="polite">{rowCount} / {rowLimit}</span>
      <button type="button" className="btn btn-primary" disabled={rowCount >= rowLimit} onClick={onAdd}>
        {t("calculator.addRow")}
      </button>
      <button type="button" className="btn btn-ghost" onClick={onTemplate}>
        {t("calculator.templateXlsx")}
      </button>
      <label className="btn btn-ghost cursor-pointer">
        {t("calculator.importXlsx")}
        <input
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImport(f);
            e.currentTarget.value = "";
          }}
        />
      </label>
      <button type="button" className="btn btn-primary" onClick={onExport}>
        {t("calculator.exportXlsx")}
      </button>
      {importErrors.map((err) => (
        <span key={err} className="text-red-600 text-sm">
          {err}
        </span>
      ))}
    </div>
  );
}

function EquipmentTable({
  equipment,
  setEquipment,
  t,
}: {
  equipment: EquipmentCapacityRow[];
  setEquipment: React.Dispatch<React.SetStateAction<EquipmentCapacityRow[]>>;
  t: (key: MessageKey) => string;
}) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="data w-full text-sm">
        <thead>
          <tr>
            <th>{t("calculator.equipment")}</th>
            <th>{t("calculator.usable")}</th>
            <th>{t("calculator.payload")}</th>
            <th>{t("calculator.length")} (m)</th>
            <th>{t("calculator.width")} (m)</th>
            <th>{t("calculator.height")} (m)</th>
          </tr>
        </thead>
        <tbody>
          {equipment.map((row, idx) => (
            <tr key={row.profileId}>
              <td>{row.profileId}</td>
              {(["usableVolumeM3", "payloadKg", "lengthM", "widthM", "heightM"] as const).map(
                (key) => (
                  <td key={key}>
                    <input
                      type="number"
                      className="w-24"
                      step="0.01"
                      min={key === "lengthM" || key === "widthM" || key === "heightM" ? "0.01" : "0"}
                      value={row[key]}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        const minimum = key === "lengthM" || key === "widthM" || key === "heightM" ? 0.01 : 0;
                        const v = Math.max(minimum, parsed);
                        setEquipment((eq) =>
                          eq.map((r, i) => (i === idx ? { ...r, [key]: v } : r)),
                        );
                      }}
                    />
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
