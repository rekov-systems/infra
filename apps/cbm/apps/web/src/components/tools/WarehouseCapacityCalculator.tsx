"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { formatNumber, type MessageKey } from "@/lib/i18n";
import { PlanSettingsSchema, TECH_LIMITS, type CargoLine } from "@cbm/domain";
import { packGreedy } from "@cbm/packing-engine";
import { exportWarehouseInventoryTemplateXlsx, exportWarehouseInventoryXlsx, parseWarehouseInventoryXlsx, type WarehouseStorageLocation } from "@cbm/import-export";

type StockRow = { id: string; sku: string; name: string; location: string; lengthCm: string; widthCm: string; heightCm: string; quantity: string; unitWeightKg: string };
type StorageLocation = WarehouseStorageLocation & { id: string };
type ImportedRow = Omit<StockRow, "id">;
type ImportedLocation = WarehouseStorageLocation;
type MovementKind = "receipt" | "issue" | "transfer";
type WarehouseMovement = { id: string; occurredAt: number; kind: MovementKind; sku: string; itemName: string; quantity: number; fromLocation: string; toLocation: string; reference: string };
type InventorySnapshot = { version: 3; savedAt: number; area: string; clearHeight: string; utilization: string; rows: StockRow[]; locations: StorageLocation[]; movements: WarehouseMovement[] };
const STORAGE_KEY = "cbm-warehouse-inventory-v1";
const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900";
const emptyRow = (): StockRow => ({ id: crypto.randomUUID(), sku: "", name: "", location: "", lengthCm: "", widthCm: "", heightCm: "", quantity: "1", unitWeightKg: "" });
const emptyLocation = (): StorageLocation => ({ id: crypto.randomUUID(), name: "", capacityM3: "", maxWeightKg: "", lengthCm: "", widthCm: "", heightCm: "" });
const csvCell = (v: string) => `"${v.replaceAll('"', '""')}"`;
function validStockRow(row: StockRow): boolean {
  const dimensions = [row.lengthCm, row.widthCm, row.heightCm].map((value) => value.trim() === "" ? Number.NaN : Number(value));
  const quantity = row.quantity.trim() === "" ? Number.NaN : Number(row.quantity);
  const weight = row.unitWeightKg.trim() === "" ? null : Number(row.unitWeightKg);
  return dimensions.every((value) => Number.isFinite(value) && value > 0)
    && Number.isSafeInteger(quantity) && quantity > 0
    && (weight === null || Number.isFinite(weight) && weight >= 0);
}
function optionalNonNegative(value: string): number | null | undefined {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
function validLocationConfig(location: StorageLocation): boolean {
  const capacity = optionalNonNegative(location.capacityM3);
  const payload = optionalNonNegative(location.maxWeightKg);
  const dimensions = [location.lengthCm, location.widthCm, location.heightCm];
  const configuredDimensions = dimensions.some((value) => value.trim() !== "");
  return capacity !== undefined && payload !== undefined
    && (!configuredDimensions || dimensions.every((value) => Number.isFinite(Number(value)) && Number(value) > 0));
}
function cargoFitsLocation(row: StockRow, location: StorageLocation): boolean | null {
  const cargo = [Number(row.lengthCm), Number(row.widthCm), Number(row.heightCm)];
  const bay = [Number(location.lengthCm), Number(location.widthCm), Number(location.heightCm)];
  if (!cargo.every((dimension) => Number.isFinite(dimension) && dimension > 0)) return null;
  if (!bay.every((dimension) => Number.isFinite(dimension) && dimension > 0)) return null;
  cargo.sort((a, b) => a - b);
  bay.sort((a, b) => a - b);
  return cargo.every((dimension, index) => dimension <= bay[index]!);
}
const rackDimsLabel = (location: StorageLocation) => [location.lengthCm, location.widthCm, location.heightCm].join(" × ");

function UsageMeter({ label, value, limit, unit, t, locale }: { label: string; value: number; limit: number | null | undefined; unit: string; t: (key: MessageKey) => string; locale: string }) {
  if (limit === null) return <div className="text-xs text-slate-600"><span className="font-medium">{label}:</span> {formatNumber(locale, value, 1)} {unit} · {t("inventory.unlimited")}</div>;
  if (limit === undefined) return <div className="text-xs text-red-700"><span className="font-medium">{label}:</span> {t("inventory.invalidData")}</div>;
  const percent = limit > 0 ? value / limit * 100 : value > 0 ? 100 : 0;
  const over = value > limit;
  const displayed = Math.min(100, percent);
  return <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-xs"><span className="font-medium text-slate-700">{label}</span><span className={over ? "font-semibold text-red-700" : "text-slate-600"}>{formatNumber(locale, value, 1)} / {formatNumber(locale, limit, 1)} {unit} · {formatNumber(locale, percent, 0)}%</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={displayed} aria-valuetext={`${formatNumber(locale, value, 1)} / ${formatNumber(locale, limit, 1)} ${unit}`}>
      <div className={`h-full rounded-full ${over ? "bg-red-600" : percent >= 85 ? "bg-amber-500" : "bg-cyan-600"}`} style={{ width: `${displayed}%` }} />
    </div>
  </div>;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"' && quoted && line[i + 1] === '"') { current += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { cells.push(current.trim()); current = ""; }
    else current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseInventoryCsv(text: string): { rows: ImportedRow[]; locations: ImportedLocation[]; errors: string[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return { rows: [], locations: [], errors: ["inventory.csvEmpty"] };
  const headers = parseCsvLine(lines[0]!).map((h) => h.toLowerCase().replaceAll(" ", "_").replaceAll("-", "_"));
  const required = ["sku", "name", "length_cm", "width_cm", "height_cm", "quantity", "unit_weight_kg", "storage_location", "location_capacity_m3", "location_max_weight_kg", "location_length_cm", "location_width_cm", "location_height_cm", "record_type"];
  const indexes = required.map((key) => headers.indexOf(key));
  if (indexes.slice(2, 6).some((i) => i < 0)) return { rows: [], locations: [], errors: ["inventory.csvHeaders"] };
  const rows: ImportedRow[] = [], locations = new Map<string, ImportedLocation>(), errors: string[] = [];
  for (let n = 1; n < lines.length; n++) {
    const cells = parseCsvLine(lines[n]!);
    const val = (i: number) => i < 0 ? "" : cells[i] ?? "";
    const row = { sku: val(indexes[0]), name: val(indexes[1]), lengthCm: val(indexes[2]), widthCm: val(indexes[3]), heightCm: val(indexes[4]), quantity: val(indexes[5]), unitWeightKg: val(indexes[6]), location: val(indexes[7]) };
    const recordType = val(indexes[13]).toLowerCase();
    if (recordType !== "location") {
      const dims = [row.lengthCm, row.widthCm, row.heightCm].map(Number);
      if (dims.some((v) => !Number.isFinite(v) || v <= 0) || !Number.isInteger(Number(row.quantity)) || Number(row.quantity) <= 0 || (row.unitWeightKg && (!Number.isFinite(Number(row.unitWeightKg)) || Number(row.unitWeightKg) < 0))) {
        errors.push(`inventory.csvRow:${n + 1}`);
      } else if (rows.length >= TECH_LIMITS.maxCargoLines) {
        if (!errors.includes("inventory.csvTooMany")) errors.push("inventory.csvTooMany");
      } else rows.push(row);
    }
    const locationName = val(indexes[7]);
    const locationFields = [indexes[8], indexes[9], indexes[10], indexes[11], indexes[12]].map(val);
    if (locationName) {
      const [capacityM3, maxWeightKg, lengthCm, widthCm, heightCm] = locationFields;
      const bay = [lengthCm, widthCm, heightCm];
      const invalid = (capacityM3 && (!Number.isFinite(Number(capacityM3)) || Number(capacityM3) < 0))
        || (maxWeightKg && (!Number.isFinite(Number(maxWeightKg)) || Number(maxWeightKg) < 0))
        || (bay.some(Boolean) && (!bay.every(Boolean) || bay.some((value) => !Number.isFinite(Number(value)) || Number(value) <= 0)));
      if (invalid) errors.push(`inventory.csvLocationRow:${n + 1}`);
      else if (!locations.has(locationName.trim().toLocaleLowerCase()) && locations.size >= TECH_LIMITS.maxCargoLines) {
        if (!errors.includes("inventory.csvTooMany")) errors.push("inventory.csvTooMany");
      } else locations.set(locationName.trim().toLocaleLowerCase(), { name: locationName.trim(), capacityM3, maxWeightKg, lengthCm, widthCm, heightCm });
    }
  }
  return { rows, locations: [...locations.values()], errors };
}

function downloadCsv(filename: string, rows: string[][]) {
  const blob = new Blob([`\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
}

function downloadXlsx(filename: string, buffer: ArrayBuffer) {
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normalizeInventorySnapshot(value: unknown): InventorySnapshot | null {
  if (!value || typeof value !== "object") return null;
  const item = value as { version?: number; savedAt?: number; area?: string; clearHeight?: string; utilization?: string; rows?: unknown[]; locations?: unknown[]; movements?: unknown[] };
  if (![1, 2, 3].includes(item.version ?? 0) || typeof item.savedAt !== "number" || typeof item.area !== "string" || typeof item.clearHeight !== "string" || typeof item.utilization !== "string" || !Array.isArray(item.rows) || item.rows.length > 1000) return null;
  const rows: StockRow[] = [];
  for (const valueRow of item.rows) {
    if (!valueRow || typeof valueRow !== "object") return null;
    const row = valueRow as Partial<StockRow>;
    const fields = [row.id, row.sku, row.name, row.lengthCm, row.widthCm, row.heightCm, row.quantity, row.unitWeightKg];
    if (fields.some((field) => typeof field !== "string" || field.length > 500) || (row.location != null && (typeof row.location !== "string" || row.location.length > 500))) return null;
    rows.push({ id: row.id!, sku: row.sku!, name: row.name!, location: row.location ?? "", lengthCm: row.lengthCm!, widthCm: row.widthCm!, heightCm: row.heightCm!, quantity: row.quantity!, unitWeightKg: row.unitWeightKg! });
  }
  const locations: StorageLocation[] = [];
  if ((item.version ?? 0) >= 2) {
    if (!Array.isArray(item.locations) || item.locations.length > 500) return null;
    for (const valueLocation of item.locations) {
      if (!valueLocation || typeof valueLocation !== "object") return null;
      const location = valueLocation as Partial<StorageLocation>;
      if ([location.id, location.name, location.capacityM3, location.maxWeightKg].some((field) => typeof field !== "string" || field.length > 500)) return null;
      const optionalDimension = (field: unknown) => field == null ? "" : typeof field === "string" && field.length <= 500 ? field : null;
      const lengthCm = optionalDimension(location.lengthCm), widthCm = optionalDimension(location.widthCm), heightCm = optionalDimension(location.heightCm);
      if (lengthCm === null || widthCm === null || heightCm === null) return null;
      locations.push({ id: location.id!, name: location.name!, capacityM3: location.capacityM3!, maxWeightKg: location.maxWeightKg!, lengthCm, widthCm, heightCm });
    }
  }
  const movements: WarehouseMovement[] = [];
  if (item.version === 3) {
    if (!Array.isArray(item.movements) || item.movements.length > 1000) return null;
    for (const valueMovement of item.movements) {
      if (!valueMovement || typeof valueMovement !== "object") return null;
      const movement = valueMovement as Partial<WarehouseMovement>;
      if (typeof movement.id !== "string" || typeof movement.occurredAt !== "number" || !["receipt", "issue", "transfer"].includes(movement.kind ?? "") || typeof movement.sku !== "string" || typeof movement.itemName !== "string" || typeof movement.quantity !== "number" || !Number.isInteger(movement.quantity) || movement.quantity <= 0 || typeof movement.fromLocation !== "string" || typeof movement.toLocation !== "string" || typeof movement.reference !== "string") return null;
      movements.push(movement as WarehouseMovement);
    }
  }
  return { version: 3, savedAt: item.savedAt, area: item.area, clearHeight: item.clearHeight, utilization: item.utilization, rows, locations, movements };
}

export function WarehouseCapacityCalculator() {
  const { t, td, locale  } = useLocale();
  const [area, setArea] = useState("1000");
  const [clearHeight, setClearHeight] = useState("10");
  const [utilization, setUtilization] = useState("65");
  const [rows, setRows] = useState<StockRow[]>([]);
  const [locations, setLocations] = useState<StorageLocation[]>([]);
  const [movements, setMovements] = useState<WarehouseMovement[]>([]);
  const [movementKind, setMovementKind] = useState<MovementKind>("receipt");
  const [movementRowId, setMovementRowId] = useState("");
  const [movementQuantity, setMovementQuantity] = useState("1");
  const [movementTargetId, setMovementTargetId] = useState("");
  const [movementReference, setMovementReference] = useState("");
  const [movementStatus, setMovementStatus] = useState("");
  const [preview, setPreview] = useState<{ rows: ImportedRow[]; locations: ImportedLocation[]; errors: string[] } | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<InventorySnapshot | null>(null);
  const [storageStatus, setStorageStatus] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      const normalized = normalizeInventorySnapshot(parsed);
      if (normalized) setSavedSnapshot(normalized);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      setStorageStatus("inventory.storageError");
    }
  }, []);
  const globalCapacityValid = Number.isFinite(Number(area)) && Number(area) > 0
    && Number.isFinite(Number(clearHeight)) && Number(clearHeight) > 0
    && Number.isFinite(Number(utilization)) && Number(utilization) >= 0 && Number(utilization) <= 100;
  const capacity = useMemo(() => {
    if (!globalCapacityValid) return 0;
    return Number(area) * Number(clearHeight) * Number(utilization) / 100;
  }, [area, clearHeight, utilization, globalCapacityValid]);
  const invalidRows = rows.filter((row) => !validStockRow(row));
  const totals = useMemo(() => rows.filter(validStockRow).reduce((sum, row) => {
    const l = Number(row.lengthCm), w = Number(row.widthCm), h = Number(row.heightCm), q = Number(row.quantity);
    const missingWeight = row.unitWeightKg.trim() === "";
    const unitWeight = missingWeight ? 0 : Number(row.unitWeightKg);
    return { volume: sum.volume + l * w * h * q / 1_000_000, weight: sum.weight + unitWeight * q, units: sum.units + q, unknownWeightRows: sum.unknownWeightRows + (missingWeight ? 1 : 0) };
  }, { volume: 0, weight: 0, units: 0, unknownWeightRows: 0 }), [rows]);
  const occupancy = capacity > 0 ? totals.volume / capacity * 100 : 0;
  const locationTotals = useMemo(() => locations.map((location) => {
    const normalizedName = location.name.trim().toLocaleLowerCase();
    const duplicate = normalizedName && locations.some((item) => item.id !== location.id && item.name.trim().toLocaleLowerCase() === normalizedName);
    const assigned = !normalizedName || duplicate ? [] : rows.filter((row) => row.location.trim().toLocaleLowerCase() === normalizedName);
    const invalidAssigned = assigned.filter((row) => !validStockRow(row));
    const locationConfigValid = validLocationConfig(location);
    const rackDims = [location.lengthCm, location.widthCm, location.heightCm].map(Number);
    const geometryConfigured = rackDims.every((dimension) => Number.isFinite(dimension) && dimension > 0);
    const dimensionFailures = geometryConfigured ? assigned.filter((row) => cargoFitsLocation(row, location) === false) : [];
    const dimensionUnknown = geometryConfigured ? assigned.filter((row) => cargoFitsLocation(row, location) === null) : [];
    const weightUnknown = assigned.filter((row) => validStockRow(row) && row.unitWeightKg.trim() === "");
    const payloadConfigured = optionalNonNegative(location.maxWeightKg) != null;
    const requestedUnits = assigned.reduce((sum, row) => sum + (Number.isInteger(Number(row.quantity)) && Number(row.quantity) > 0 ? Number(row.quantity) : 0), 0);
    let packing: { placed: number; requested: number } | null = null;
    if (geometryConfigured && locationConfigValid && !invalidAssigned.length && !dimensionFailures.length && !dimensionUnknown.length && !(payloadConfigured && weightUnknown.length) && requestedUnits > 0 && requestedUnits <= 200) {
      const cargoLines: CargoLine[] = assigned.map((row, index) => ({
        lineId: row.id || `warehouse-${index}`, name: row.name, category: "other", sku: row.sku || undefined, shape: "box",
        lengthMm: Math.round(Number(row.lengthCm) * 10), widthMm: Math.round(Number(row.widthCm) * 10), heightMm: Math.round(Number(row.heightCm) * 10),
        quantity: Number(row.quantity), ...(row.unitWeightKg.trim() !== "" ? { unitWeightG: Math.round(Number(row.unitWeightKg) * 1000) } : {}),
        permissions: { rotation: "full_3d_allowed", stackable: true, fragile: false, uprightRequired: false, palletMode: "none" }, supportProfilePro: "auto", palletSharePolicy: "allow",
      }));
      const assignedWeightG = cargoLines.reduce((sum, row) => sum + (row.unitWeightG ?? 0) * row.quantity, 0);
      const locationPayloadG = location.maxWeightKg.trim() !== "" ? Math.round(Number(location.maxWeightKg) * 1000) : Math.max(assignedWeightG, 1_000_000_000_000);
      const space = { originMm: { x: 0, y: 0, z: 0 }, innerMm: { l: Math.round(Number(location.lengthCm) * 10), w: Math.round(Number(location.widthCm) * 10), h: Math.round(Number(location.heightCm) * 10) }, maxPayloadG: locationPayloadG, profileId: `warehouse:${location.id}` };
      const packResult = packGreedy(cargoLines, space, PlanSettingsSchema.parse({}), { sortMode: "volume" }, "extreme_points");
      packing = { placed: packResult.placed, requested: packResult.requested };
    }
    return {
      location,
      geometryConfigured,
      locationConfigValid,
      invalidAssigned,
      dimensionFailures,
      dimensionUnknown,
      weightUnknown,
      packing,
      requestedUnits,
      volume: assigned.filter(validStockRow).reduce((sum, row) => sum + Number(row.lengthCm) * Number(row.widthCm) * Number(row.heightCm) * Number(row.quantity) / 1_000_000, 0),
      weight: assigned.filter(validStockRow).reduce((sum, row) => sum + (row.unitWeightKg.trim() === "" ? 0 : Number(row.unitWeightKg)) * Number(row.quantity), 0),
    };
  }), [locations, rows]);
  const unassignedItems = rows.filter((row) => !row.location.trim() && validStockRow(row)).reduce((sum, row) => sum + Number(row.quantity), 0);
  const unconfiguredLocations = [...new Set(rows.map((row) => row.location.trim()).filter((name) => name && !locations.some((location) => location.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())))];
  const duplicateLocationNames = [...new Set(locations.map((location) => location.name.trim()).filter((name) => name && locations.filter((item) => item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()).length > 1))];

  function updateRow(id: string, patch: Partial<StockRow>) { setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row)); }
  async function readFile(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setPreview({ rows: [], locations: [], errors: ["inventory.csvTooLarge"] }); return; }
    if (file.name.toLowerCase().endsWith(".xlsx")) {
      const parsed = parseWarehouseInventoryXlsx(await file.arrayBuffer());
      setPreview({
        rows: parsed.rows,
        locations: parsed.locations,
        errors: parsed.errors.map((error) => error.code === "invalid" ? `inventory.xlsxRow:${error.row}` : error.code === "invalidLocation" ? `inventory.xlsxLocationRow:${error.row}` : `inventory.xlsx${error.code[0]!.toUpperCase()}${error.code.slice(1)}`),
      });
      return;
    }
    setPreview(parseInventoryCsv(await file.text()));
  }
  function applyImport() {
    if (!preview || (!preview.rows.length && !preview.locations.length)) return;
    setRows((current) => [...current, ...preview.rows.map((row) => ({ ...row, id: crypto.randomUUID() }))]);
    setLocations((current) => {
      const merged = new Map(current.map((location) => [location.name.trim().toLocaleLowerCase(), location]));
      for (const imported of preview.locations) merged.set(imported.name.trim().toLocaleLowerCase(), { ...imported, id: current.find((location) => location.name.trim().toLocaleLowerCase() === imported.name.trim().toLocaleLowerCase())?.id ?? crypto.randomUUID() });
      return [...merged.values()];
    });
    setPreview(null); if (fileRef.current) fileRef.current.value = "";
  }
  function saveInventory() {
    const snapshot: InventorySnapshot = { version: 3, savedAt: Date.now(), area, clearHeight, utilization, rows, locations, movements };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      setSavedSnapshot(snapshot);
      setStorageStatus("inventory.storageSaved");
    } catch {
      setStorageStatus("inventory.storageError");
    }
  }
  function loadInventory() {
    if (!savedSnapshot) return;
    setArea(savedSnapshot.area); setClearHeight(savedSnapshot.clearHeight); setUtilization(savedSnapshot.utilization); setRows(savedSnapshot.rows); setLocations(savedSnapshot.locations); setMovements(savedSnapshot.movements);
    setStorageStatus("inventory.storageLoaded");
  }
  function deleteSavedInventory() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      setSavedSnapshot(null);
      setStorageStatus("inventory.storageDeleted");
    } catch {
      setStorageStatus("inventory.storageError");
    }
  }

  function exportWarehouseReport() {
    const header = ["record_type", "location", "sku", "item_name", "length_cm", "width_cm", "height_cm", "quantity", "unit_weight_kg", "volume_m3", "weight_kg", "capacity_m3", "weight_limit_kg", "placed_units_3d", "requested_units_3d", "status", "reference", "occurred_at", "notes"];
    const report: string[][] = [header, ["summary", "", "", "", "", "", "", String(totals.units), "", totals.volume.toFixed(3), totals.weight.toFixed(1), globalCapacityValid ? capacity.toFixed(3) : "", "", "", "", `${t("inventory.occupancy")}: ${globalCapacityValid && capacity > 0 ? occupancy.toFixed(1) + "%" : "—"}`, "", "", `${invalidRows.length ? `${t("inventory.invalidData")}: ${invalidRows.length}. ` : ""}${t("inventory.packingCaveat")}`]];
    for (const item of locationTotals) {
      const { location, volume, weight, packing, requestedUnits, geometryConfigured, dimensionFailures, dimensionUnknown, invalidAssigned, locationConfigValid } = item;
      const cap = optionalNonNegative(location.capacityM3), limit = optionalNonNegative(location.maxWeightKg);
      const duplicate = duplicateLocationNames.some((name) => name.toLocaleLowerCase() === location.name.trim().toLocaleLowerCase());
      const status = duplicate ? t("inventory.duplicateLocations") : !locationConfigValid ? t("inventory.invalidData") : invalidAssigned.length ? `${t("inventory.invalidData")}: ${invalidAssigned.length}` : cap !== null && cap !== undefined && volume > cap ? t("inventory.overVolume") : limit !== null && limit !== undefined && weight > limit ? t("inventory.overWeight") : dimensionFailures.length ? t("inventory.dimensionDoesNotFit") : dimensionUnknown.length ? t("inventory.dimensionCheckIncomplete") : packing && packing.placed < packing.requested ? `${t("inventory.geometryPartial")}: ${packing.placed}/${packing.requested}` : !packing && requestedUnits > 0 && geometryConfigured ? t("inventory.packingNotAssessed") : packing ? `${t("inventory.geometryPlaced")}: ${packing.placed}/${packing.requested}` : t("inventory.withinLocationLimits");
      report.push(["location", location.name, "", "", location.lengthCm, location.widthCm, location.heightCm, "", "", volume.toFixed(3), weight.toFixed(1), location.capacityM3, location.maxWeightKg, packing ? String(packing.placed) : "", packing ? String(packing.requested) : "", status, "", "", t("inventory.packingCaveat")]);
    }
    for (const row of rows) {
      const location = locations.find((candidate) => candidate.name.trim().toLocaleLowerCase() === row.location.trim().toLocaleLowerCase());
      const fits = location ? cargoFitsLocation(row, location) : null;
      const rowValid = validStockRow(row);
      const rowVolume = rowValid ? Number(row.lengthCm) * Number(row.widthCm) * Number(row.heightCm) * Number(row.quantity) / 1_000_000 : Number.NaN;
      const rowWeight = rowValid ? (row.unitWeightKg.trim() === "" ? 0 : Number(row.unitWeightKg)) * Number(row.quantity) : Number.NaN;
      report.push(["stock", row.location, row.sku, row.name, row.lengthCm, row.widthCm, row.heightCm, row.quantity, row.unitWeightKg, Number.isFinite(rowVolume) ? rowVolume.toFixed(3) : "", Number.isFinite(rowWeight) ? rowWeight.toFixed(1) : "", "", "", "", "", !rowValid ? t("inventory.invalidData") : fits === true ? t("inventory.withinLocationLimits") : fits === false ? t("inventory.dimensionDoesNotFit") : t("inventory.dimensionCheckIncomplete"), "", "", ""]);
    }
    for (const movement of movements) report.push(["movement", movement.toLocation, movement.sku, movement.itemName, "", "", "", String(movement.quantity), "", "", "", "", "", "", "", t(`inventory.movementKind.${movement.kind}`), movement.reference, new Date(movement.occurredAt).toISOString(), movement.fromLocation]);
    downloadCsv("warehouse-operations-report.csv", report);
  }

  function commitMovement() {
    const row = rows.find((item) => item.id === movementRowId);
    const quantity = Number(movementQuantity);
    const target = locations.find((location) => location.id === movementTargetId);
    if (!row) { setMovementStatus("inventory.movementChooseItem"); return; }
    if (!Number.isInteger(quantity) || quantity <= 0) { setMovementStatus("inventory.movementInvalidQuantity"); return; }
    if (!validStockRow(row)) { setMovementStatus("inventory.invalidData"); return; }
    if (movementKind !== "receipt" && !row.location.trim()) { setMovementStatus("inventory.movementMissingSource"); return; }
    if (movementKind !== "issue" && !target) { setMovementStatus("inventory.movementChooseDestination"); return; }
    if (movementKind === "transfer" && target?.name.trim().toLocaleLowerCase() === row.location.trim().toLocaleLowerCase()) { setMovementStatus("inventory.movementSameLocation"); return; }
    const currentQuantity = Number(row.quantity);
    if (!Number.isInteger(currentQuantity) || currentQuantity < 0 || (movementKind !== "receipt" && quantity > currentQuantity)) { setMovementStatus("inventory.movementInsufficient"); return; }
    if (target && movementKind !== "issue") {
      if (!validLocationConfig(target)) { setMovementStatus("inventory.invalidData"); return; }
      const targetRows = rows.filter((item) => item.location.trim().toLocaleLowerCase() === target.name.trim().toLocaleLowerCase());
      const cargoDimensions = [row.lengthCm, row.widthCm, row.heightCm].map(Number);
      if (!cargoDimensions.every((dimension) => Number.isFinite(dimension) && dimension > 0)) { setMovementStatus("inventory.movementDimensionsRequired"); return; }
      const targetDimensions = [target.lengthCm, target.widthCm, target.heightCm].map(Number);
      const geometryConfigured = targetDimensions.every((dimension) => Number.isFinite(dimension) && dimension > 0);
      if (geometryConfigured && cargoFitsLocation(row, target) === false) { setMovementStatus("inventory.dimensionDoesNotFit"); return; }
      if (targetRows.some((item) => !validStockRow(item))) { setMovementStatus("inventory.invalidData"); return; }
      const currentVolume = targetRows.reduce((sum, item) => sum + Number(item.lengthCm) * Number(item.widthCm) * Number(item.heightCm) * Number(item.quantity) / 1_000_000, 0);
      const addedVolume = cargoDimensions[0]! * cargoDimensions[1]! * cargoDimensions[2]! * quantity / 1_000_000;
      const capacityM3 = optionalNonNegative(target.capacityM3);
      if (capacityM3 === undefined) { setMovementStatus("inventory.invalidData"); return; }
      if (capacityM3 !== null && currentVolume + addedVolume > capacityM3) { setMovementStatus("inventory.overVolume"); return; }
      const maxWeightKg = optionalNonNegative(target.maxWeightKg);
      if (maxWeightKg === undefined) { setMovementStatus("inventory.invalidData"); return; }
      if (maxWeightKg !== null) {
        if (row.unitWeightKg.trim() === "") { setMovementStatus("inventory.movementWeightRequired"); return; }
        if (targetRows.some((item) => item.unitWeightKg.trim() === "")) { setMovementStatus("inventory.movementWeightRequired"); return; }
        const currentWeight = targetRows.reduce((sum, item) => sum + Number(item.unitWeightKg) * Number(item.quantity), 0);
        if (currentWeight + Number(row.unitWeightKg) * quantity > maxWeightKg) { setMovementStatus("inventory.overWeight"); return; }
      }
    }
    const fromLocation = movementKind === "receipt" ? "" : row.location;
    const toLocation = movementKind === "issue" ? "" : target!.name;
    if (movementKind === "receipt") {
      const sameStock = rows.find((item) => item.id !== row.id && item.location.trim().toLocaleLowerCase() === toLocation.trim().toLocaleLowerCase() && item.sku === row.sku && item.name === row.name && item.lengthCm === row.lengthCm && item.widthCm === row.widthCm && item.heightCm === row.heightCm && item.unitWeightKg === row.unitWeightKg);
      if (sameStock) setRows((current) => current.map((item) => item.id === sameStock.id ? { ...item, quantity: String(Number(item.quantity) + quantity) } : item));
      else if (row.location.trim().toLocaleLowerCase() === toLocation.trim().toLocaleLowerCase()) setRows((current) => current.map((item) => item.id === row.id ? { ...item, quantity: String(currentQuantity + quantity) } : item));
      else setRows((current) => [...current, { ...row, id: crypto.randomUUID(), location: toLocation, quantity: String(quantity) }]);
    } else if (movementKind === "issue") {
      setRows((current) => current.flatMap((item) => item.id !== row.id ? [item] : currentQuantity === quantity ? [] : [{ ...item, quantity: String(currentQuantity - quantity) }]));
    } else {
      const destinationRow = rows.find((item) => item.id !== row.id && item.location.trim().toLocaleLowerCase() === toLocation.trim().toLocaleLowerCase() && item.sku === row.sku && item.name === row.name && item.lengthCm === row.lengthCm && item.widthCm === row.widthCm && item.heightCm === row.heightCm && item.unitWeightKg === row.unitWeightKg);
      setRows((current) => {
        const reduced = current.flatMap((item) => item.id !== row.id ? [item] : currentQuantity === quantity ? [] : [{ ...item, quantity: String(currentQuantity - quantity) }]);
        if (destinationRow) return reduced.map((item) => item.id === destinationRow.id ? { ...item, quantity: String(Number(item.quantity) + quantity) } : item);
        return [...reduced, { ...row, id: crypto.randomUUID(), location: toLocation, quantity: String(quantity) }];
      });
    }
    const movement: WarehouseMovement = { id: crypto.randomUUID(), occurredAt: Date.now(), kind: movementKind, sku: row.sku, itemName: row.name, quantity, fromLocation, toLocation, reference: movementReference.trim() };
    setMovements((current) => [...current, movement].slice(-1000));
    setMovementReference(""); setMovementStatus("inventory.movementRecorded");
  }

  return <main>
    <p className="eyebrow">REKOV · {t("planner.tools")}</p>
    <h1 className="page-title">{t("tool.warehouse-capacity.title")}</h1>
    <p className="lead">{t("tool.warehouse-capacity.description")}</p>
    <section className="card mt-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{t("inventory.locationsTitle")}</h2><p className="mt-1 text-sm text-slate-600">{t("inventory.locationsHelp")}</p></div>
        <button className="btn btn-primary" type="button" onClick={() => setLocations((current) => [...current, emptyLocation()])}>{t("inventory.addLocation")}</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {locations.map((location) => <div className="rounded-xl border border-slate-200 p-4" key={location.id}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="form-field">{t("inventory.locationName")}<input className={inputClass} value={location.name} onChange={(e) => setLocations((current) => current.map((item) => item.id === location.id ? { ...item, name: e.target.value } : item))} /></label>
            <label className="form-field">{t("inventory.locationCapacity")} (m³)<input className={inputClass} type="number" min="0" step="0.01" value={location.capacityM3} onChange={(e) => setLocations((current) => current.map((item) => item.id === location.id ? { ...item, capacityM3: e.target.value } : item))} /></label>
            <label className="form-field">{t("inventory.locationWeightLimit")} (kg)<input className={inputClass} type="number" min="0" step="0.1" value={location.maxWeightKg} placeholder={t("inventory.unlimited")} onChange={(e) => setLocations((current) => current.map((item) => item.id === location.id ? { ...item, maxWeightKg: e.target.value } : item))} /></label>
            <label className="form-field">{t("inventory.locationLength")} (cm)<input className={inputClass} type="number" min="0" step="0.1" value={location.lengthCm} onChange={(e) => setLocations((current) => current.map((item) => item.id === location.id ? { ...item, lengthCm: e.target.value } : item))} /></label>
            <label className="form-field">{t("inventory.locationWidth")} (cm)<input className={inputClass} type="number" min="0" step="0.1" value={location.widthCm} onChange={(e) => setLocations((current) => current.map((item) => item.id === location.id ? { ...item, widthCm: e.target.value } : item))} /></label>
            <label className="form-field">{t("inventory.locationHeight")} (cm)<input className={inputClass} type="number" min="0" step="0.1" value={location.heightCm} onChange={(e) => setLocations((current) => current.map((item) => item.id === location.id ? { ...item, heightCm: e.target.value } : item))} /></label>
            <div className="flex items-end"><button className="btn btn-ghost" type="button" onClick={() => setLocations((current) => current.filter((item) => item.id !== location.id))}>{t("inventory.removeLocation")}</button></div>
          </div>
        </div>)}
      </div>
      {duplicateLocationNames.length ? <p className="mt-3 text-sm text-red-700" role="alert">{t("inventory.duplicateLocations")}: {duplicateLocationNames.join(", ")}</p> : null}
      {locations.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm">
        <thead><tr><th>{t("inventory.locationName")}</th><th>{t("inventory.locationCapacity")}</th><th>{t("inventory.inventoryVolume")}</th><th>{t("freightClass.weight")}</th><th>{t("inventory.locationStatus")}</th></tr></thead>
        <tbody>{locationTotals.map(({ location, volume, weight, dimensionFailures, dimensionUnknown, weightUnknown, geometryConfigured, packing, requestedUnits, locationConfigValid, invalidAssigned }) => {
          const cap = optionalNonNegative(location.capacityM3), maxWeight = optionalNonNegative(location.maxWeightKg);
          const overVolume = cap !== null && cap !== undefined && volume > cap, overWeight = maxWeight !== null && maxWeight !== undefined && weight > maxWeight;
          const duplicate = location.name.trim() && duplicateLocationNames.some((name) => name.toLocaleLowerCase() === location.name.trim().toLocaleLowerCase());
          const dimensionIssue = dimensionFailures.length > 0;
          const unknownIssue = dimensionUnknown.length > 0;
          const status = duplicate ? t("inventory.duplicateLocations") : !locationConfigValid ? t("inventory.invalidData") : invalidAssigned.length ? `${t("inventory.invalidData")}: ${invalidAssigned.length}` : overVolume ? t("inventory.overVolume") : overWeight ? t("inventory.overWeight") : weightUnknown.length ? `${t("inventory.weightIncomplete")}: ${weightUnknown.map((row) => row.sku || row.name || t("inventory.unnamedLocation")).join(", ")}` : dimensionIssue ? `${t("inventory.dimensionDoesNotFit")}: ${dimensionFailures.map((row) => row.sku || row.name || t("inventory.unnamedLocation")).join(", ")}` : unknownIssue ? `${t("inventory.dimensionCheckIncomplete")}: ${dimensionUnknown.map((row) => row.sku || row.name || t("inventory.unnamedLocation")).join(", ")}` : packing && packing.placed < packing.requested ? `${t("inventory.geometryPartial")}: ${packing.placed}/${packing.requested}` : packing && packing.placed === packing.requested ? `${t("inventory.geometryPlaced")}: ${packing.placed}/${packing.requested}` : !packing && requestedUnits > 0 && geometryConfigured ? t("inventory.packingNotAssessed") : cap === 0 && maxWeight === 0 && !geometryConfigured ? t("inventory.limitsNotSet") : t("inventory.withinLocationLimits");
          const hasIssues = overVolume || overWeight || duplicate || !locationConfigValid || invalidAssigned.length > 0 || dimensionIssue || !!packing && packing.placed < packing.requested;
          return <tr key={location.id}><td>{location.name || t("inventory.unnamedLocation")}<div className="text-xs text-slate-500">{geometryConfigured ? `${rackDimsLabel(location)} cm` : t("inventory.dimensionsNotSet")}</div></td><td>{cap !== null && cap !== undefined ? `${formatNumber(locale, cap, 2)} m³` : "—"}</td><td>{formatNumber(locale, volume, 3)} m³ {cap !== null && cap !== undefined && cap > 0 ? `(${formatNumber(locale, volume / cap * 100, 1)}%)` : ""}</td><td>{formatNumber(locale, weight, 1)} kg {maxWeight !== null && maxWeight !== undefined ? `/ ${formatNumber(locale, maxWeight, 1)} kg` : ""}</td><td className={hasIssues ? "font-semibold text-red-700" : weightUnknown.length > 0 || unknownIssue || (!packing && requestedUnits > 0 && geometryConfigured) || (cap === 0 && maxWeight === 0 && !geometryConfigured) ? "text-amber-800" : "text-emerald-800"}>{status}</td></tr>;
        })}</tbody>
      </table></div> : <p className="mt-3 text-sm text-slate-500">{t("inventory.noLocations")}</p>}
      {locationTotals.length ? <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label={t("inventory.occupancy")}>
        {locationTotals.map(({ location, volume, weight, weightUnknown }) => <article key={`usage-${location.id}`} className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="mb-3 truncate text-sm font-semibold">{location.name || t("inventory.unnamedLocation")}</h3>
          <div className="space-y-3">
            <UsageMeter label={td("inventory.inventoryVolume")} value={volume} limit={optionalNonNegative(location.capacityM3)} unit="m³" t={t} locale={locale} />
            {weightUnknown.length ? <p className="text-sm text-amber-800" role="status">{t("inventory.weightIncomplete")}</p> : <UsageMeter label={td("freightClass.weight")} value={weight} limit={optionalNonNegative(location.maxWeightKg)} unit="kg" t={t} locale={locale} />}
          </div>
        </article>)}
      </div> : null}
      {unassignedItems > 0 ? <p className="mt-3 text-sm text-amber-800" role="status">{t("inventory.unassigned")}: {unassignedItems.toLocaleString(locale)}</p> : null}
      {unconfiguredLocations.length ? <p className="mt-2 text-sm text-amber-800" role="status">{t("inventory.unconfigured")}: {unconfiguredLocations.join(", ")}</p> : null}
      <p className="mt-3 text-xs text-slate-500">{t("inventory.locationCaveat")}</p><p className="mt-2 text-xs text-slate-500">{t("inventory.packingCaveat")}</p>
    </section>

    <section className="card mt-5 p-5">
      <h2 className="text-lg font-semibold">{t("inventory.capacitySetup")}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="form-field">{t("tool.floorArea")} (m²)<input className={inputClass} type="number" min="0" step="0.1" value={area} onChange={(e) => setArea(e.target.value)} /></label>
        <label className="form-field">{t("tool.clearHeight")} (m)<input className={inputClass} type="number" min="0" step="0.1" value={clearHeight} onChange={(e) => setClearHeight(e.target.value)} /></label>
        <label className="form-field">{t("tool.utilization")} (%)<input className={inputClass} type="number" min="0" max="100" value={utilization} onChange={(e) => setUtilization(e.target.value)} /></label>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-slate-950 p-4 text-white"><span className="text-sm text-slate-300">{t("inventory.usableCapacity")}</span><strong className="mt-1 block text-xl">{globalCapacityValid ? `${capacity.toLocaleString(locale, { maximumFractionDigits: 1 })} m³` : "—"}</strong></div>
        <div className="rounded-xl bg-slate-100 p-4"><span className="text-sm text-slate-600">{t("inventory.inventoryVolume")}</span><strong className="mt-1 block text-xl">{formatNumber(locale, totals.volume, 3)} m³</strong></div>
        <div className="rounded-xl bg-slate-100 p-4"><span className="text-sm text-slate-600">{t("inventory.occupancy")}</span><strong className="mt-1 block text-xl">{capacity > 0 ? `${formatNumber(locale, occupancy, 1)}%` : "—"}</strong></div>
        <div className="rounded-xl bg-slate-100 p-4"><span className="text-sm text-slate-600">{t("inventory.remainingVolume")}</span><strong className={`mt-1 block text-xl ${globalCapacityValid && totals.volume > capacity ? "text-red-700" : "text-slate-900"}`}>{globalCapacityValid ? `${formatNumber(locale, capacity - totals.volume, 3)} m³` : "—"}</strong></div>
      </div>
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <UsageMeter label={td("inventory.occupancy")} value={totals.volume} limit={globalCapacityValid ? capacity : undefined} unit="m³" t={t} locale={locale} />
      </div>
      {!globalCapacityValid ? <p className="mt-3 text-sm text-red-700" role="alert">{t("inventory.invalidData")}</p> : null}
      {invalidRows.length ? <p className="mt-2 text-sm text-red-700" role="alert">{t("inventory.invalidData")}: {invalidRows.length}</p> : null}
      <p className="mt-3 text-sm text-slate-600">{t("inventory.summary")}: {totals.units.toLocaleString(locale)} · {totals.weight.toLocaleString(locale, { maximumFractionDigits: 1 })} kg{totals.unknownWeightRows ? <> · <span className="text-amber-800">{t("inventory.weightIncomplete")}</span></> : null}</p>
    </section>

    <section className="card mt-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("inventory.stockTitle")}</h2><p className="mt-1 text-sm text-slate-600">{t("inventory.stockHelp")}</p></div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" type="button" onClick={saveInventory}>{t("inventory.saveLocal")}</button>
          <button className="btn btn-ghost" type="button" disabled={!savedSnapshot} onClick={loadInventory}>{t("inventory.loadSaved")}</button>
          <button className="btn btn-ghost" type="button" disabled={!savedSnapshot} onClick={deleteSavedInventory}>{t("inventory.deleteSaved")}</button>
          <button className="btn btn-primary" type="button" onClick={() => setRows((current) => [...current, emptyRow()])}>{t("inventory.addRow")}</button>
          <button className="btn btn-ghost" type="button" onClick={() => downloadCsv("warehouse-inventory-template.csv", [["sku","name","length_cm","width_cm","height_cm","quantity","unit_weight_kg","storage_location","location_capacity_m3","location_max_weight_kg","location_length_cm","location_width_cm","location_height_cm","record_type"],["SKU-001","Example carton","60","40","40","12","8","A-01","1.5","500","120","100","150","inventory"]])}>{t("inventory.template")}</button>
          <button className="btn btn-ghost" type="button" onClick={() => downloadXlsx("warehouse-inventory-template.xlsx", exportWarehouseInventoryTemplateXlsx())}>{t("inventory.templateXlsx")}</button>
          <button className="btn btn-ghost" type="button" onClick={() => fileRef.current?.click()}>{t("inventory.importCsvXlsx")}</button>
          <button className="btn btn-ghost" type="button" disabled={!rows.length && !locations.length} onClick={() => { const headers = ["sku","name","length_cm","width_cm","height_cm","quantity","unit_weight_kg","storage_location","location_capacity_m3","location_max_weight_kg","location_length_cm","location_width_cm","location_height_cm","record_type"]; const inventoryRows = rows.map((r) => { const location = locations.find((item) => item.name.trim().toLocaleLowerCase() === r.location.trim().toLocaleLowerCase()); return [r.sku,r.name,r.lengthCm,r.widthCm,r.heightCm,r.quantity,r.unitWeightKg,r.location,location?.capacityM3 ?? "",location?.maxWeightKg ?? "",location?.lengthCm ?? "",location?.widthCm ?? "",location?.heightCm ?? "","inventory"]; }); const assignedNames = new Set(rows.map((row) => row.location.trim().toLocaleLowerCase()).filter(Boolean)); const locationRows = locations.filter((location) => !assignedNames.has(location.name.trim().toLocaleLowerCase())).map((location) => ["","","","","","","",location.name,location.capacityM3,location.maxWeightKg,location.lengthCm,location.widthCm,location.heightCm,"location"]); downloadCsv("warehouse-inventory.csv", [headers, ...inventoryRows, ...locationRows]); }}>{t("inventory.exportCsv")}</button>
          <button className="btn btn-ghost" type="button" disabled={!rows.length && !locations.length} onClick={() => downloadXlsx("warehouse-inventory.xlsx", exportWarehouseInventoryXlsx(rows, locations))}>{t("inventory.exportXlsx")}</button>
          <button className="btn btn-ghost" type="button" disabled={!rows.length && !locations.length && !movements.length} onClick={exportWarehouseReport}>{t("inventory.exportReport")}</button>
          <input ref={fileRef} className="hidden" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void readFile(e.target.files?.[0])} />
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("inventory.localNote")}</p>
      {storageStatus ? <p className="mt-2 text-sm" role="status">{td(storageStatus)}</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[1000px] text-left text-sm"><thead><tr><th>{t("cargo.sku")}</th><th>{t("calculator.item")}</th><th>{t("calculator.length")} (cm)</th><th>{t("calculator.width")} (cm)</th><th>{t("calculator.height")} (cm)</th><th>{t("calculator.quantity")}</th><th>{t("freightClass.weight")} / {t("calculator.item")} (kg)</th><th>{t("inventory.locationName")}</th><th>{t("inventory.volume")}</th><th aria-label={t("inventory.remove")}></th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}>
            <td><input className={inputClass} value={row.sku} aria-label={t("cargo.sku")} onChange={(e) => updateRow(row.id, { sku: e.target.value })} /></td>
            <td><input className={inputClass} value={row.name} aria-label={t("calculator.item")} onChange={(e) => updateRow(row.id, { name: e.target.value })} /></td>
            {(["lengthCm","widthCm","heightCm","quantity","unitWeightKg"] as const).map((key) => <td key={key}><input className={inputClass} type="number" min={key === "quantity" ? 1 : 0} step={key === "quantity" ? 1 : "any"} value={row[key]} onChange={(e) => updateRow(row.id, { [key]: e.target.value })} /></td>)}
            <td><input className={inputClass} value={row.location} aria-label={t("inventory.locationName")} list="inventory-location-options" onChange={(e) => updateRow(row.id, { location: e.target.value })} /></td>
            <td className={!validStockRow(row) ? "font-semibold text-red-700" : ""}>{validStockRow(row) ? `${formatNumber(locale, Number(row.lengthCm) * Number(row.widthCm) * Number(row.heightCm) * Number(row.quantity) / 1_000_000, 3)} m³` : t("inventory.invalidData")}</td>
            <td><button className="btn btn-ghost" aria-label={t("inventory.remove")} type="button" onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>×</button></td>
          </tr>)}</tbody>
        </table>
        <datalist id="inventory-location-options">{locations.filter((location) => location.name.trim()).map((location) => <option key={location.id} value={location.name} />)}</datalist>
        {!rows.length ? <p className="py-8 text-center text-sm text-slate-500">{t("inventory.empty")}</p> : null}
      </div>
      <p className="mt-4 text-xs text-slate-500">{t("inventory.limitNote")}</p>
    </section>

    <section className="card mt-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{t("inventory.movementsTitle")}</h2><p className="mt-1 text-sm text-slate-600">{t("inventory.movementsHelp")}</p></div><button className="btn btn-ghost" type="button" disabled={!movements.length} onClick={() => downloadCsv("warehouse-movements.csv", [["occurred_at", "kind", "sku", "item_name", "quantity", "from_location", "to_location", "reference"], ...movements.map((movement) => [new Date(movement.occurredAt).toISOString(), movement.kind, movement.sku, movement.itemName, String(movement.quantity), movement.fromLocation, movement.toLocation, movement.reference])])}>{t("inventory.exportMovements")}</button></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="form-field">{t("inventory.movementType")}<select className={inputClass} value={movementKind} onChange={(event) => { setMovementKind(event.target.value as MovementKind); setMovementStatus(""); }}>
          <option value="receipt">{t("inventory.movementKind.receipt")}</option><option value="issue">{t("inventory.movementKind.issue")}</option><option value="transfer">{t("inventory.movementKind.transfer")}</option>
        </select></label>
        <label className="form-field">{t("inventory.movementItem")}<select className={inputClass} value={movementRowId} onChange={(event) => { setMovementRowId(event.target.value); setMovementStatus(""); }}>
          <option value="">{t("inventory.movementChooseItem")}</option>{rows.map((row) => <option key={row.id} value={row.id}>{[row.sku, row.name, row.location, `${row.quantity} ${t("calculator.pieces")}`].filter(Boolean).join(" · ")}</option>)}
        </select></label>
        <label className="form-field">{t("inventory.movementQuantity")}<input className={inputClass} type="number" min="1" step="1" value={movementQuantity} onChange={(event) => { setMovementQuantity(event.target.value); setMovementStatus(""); }} /></label>
        {movementKind !== "issue" ? <label className="form-field">{t("inventory.movementDestination")}<select className={inputClass} value={movementTargetId} onChange={(event) => { setMovementTargetId(event.target.value); setMovementStatus(""); }}>
          <option value="">{t("inventory.movementChooseDestination")}</option>{locations.filter((location) => location.name.trim()).map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select></label> : null}
        <label className="form-field">{t("inventory.movementReference")}<input className={inputClass} value={movementReference} maxLength={120} onChange={(event) => setMovementReference(event.target.value)} /></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3"><button className="btn btn-primary" type="button" onClick={commitMovement} disabled={!rows.length || (movementKind !== "issue" && !locations.length)}>{t("inventory.recordMovement")}</button>{movementStatus ? <span className="text-sm" role="status">{td(movementStatus)}</span> : null}</div>
      <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr><th>{t("inventory.movementDate")}</th><th>{t("inventory.movementType")}</th><th>{t("inventory.movementItem")}</th><th>{t("inventory.movementQuantity")}</th><th>{t("inventory.movementSource")}</th><th>{t("inventory.movementDestination")}</th><th>{t("inventory.movementReference")}</th></tr></thead><tbody>
        {[...movements].reverse().map((movement) => <tr key={movement.id}><td>{new Date(movement.occurredAt).toLocaleString(locale)}</td><td>{t(`inventory.movementKind.${movement.kind}`)}</td><td>{[movement.sku, movement.itemName].filter(Boolean).join(" · ")}</td><td>{formatNumber(locale, movement.quantity)}</td><td>{movement.fromLocation || "—"}</td><td>{movement.toLocation || "—"}</td><td>{movement.reference || "—"}</td></tr>)}
      </tbody></table>{!movements.length ? <p className="py-6 text-center text-sm text-slate-500">{t("inventory.noMovements")}</p> : null}</div>
      <p className="mt-3 text-xs text-slate-500">{t("inventory.movementSaveNote")}</p>
    </section>

    {preview ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><section className="card max-h-[85vh] w-full max-w-xl overflow-auto p-5" role="dialog" aria-modal="true" aria-labelledby="inventory-preview-title">
      <h2 className="text-lg font-semibold" id="inventory-preview-title">{t("inventory.preview")}</h2><p className="mt-2">{t("inventory.validRows")}: {preview.rows.length} · {t("inventory.importedLocations")}: {preview.locations.length} · {t("inventory.invalidRows")}: {preview.errors.length}</p>
      {preview.errors.length ? <ul className="warns mt-3">{preview.errors.map((error, index) => <li key={`${error}-${index}`}>{td(error.split(":")[0]!)}{error.includes(":") ? ` ${error.split(":")[1]}` : ""}</li>)}</ul> : null}
      <div className="mt-4 flex gap-2"><button className="btn btn-primary" type="button" disabled={!preview.rows.length && !preview.locations.length} onClick={applyImport}>{t("inventory.applyRows")}</button><button className="btn btn-ghost" type="button" onClick={() => { setPreview(null); if (fileRef.current) fileRef.current.value = ""; }}>{t("btn.cancel")}</button></div>
    </section></div> : null}
  </main>;
}
