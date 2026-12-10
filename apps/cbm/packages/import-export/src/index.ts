import {
  createEmptyCargoLine,
  newLineId,
  type CargoLine,
  TECH_LIMITS,
  PlanSettingsSchema,
  displayLengthToMm,
  displayWeightToG,
  defaultMeasurementContext,
  type MeasurementContext,
} from "@cbm/domain";
import * as XLSX from "xlsx";
import { parsePlanner26Rows } from "./planner-26col";

export interface ImportPreview {
  lines: CargoLine[];
  errors: string[];
}

export function parseVolumeXlsx(
  buffer: ArrayBuffer,
  measurement: MeasurementContext = defaultMeasurementContext(),
): ImportPreview {
  const errors: string[] = [];
  if (buffer.byteLength > TECH_LIMITS.maxImportBytes) {
    return { lines: [], errors: ["File exceeds 5 MB limit."] };
  }
  const wb = XLSX.read(buffer, { type: "array" });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet || !wb.Sheets[firstSheet]) {
    return { lines: [], errors: ["Workbook has no cargo sheet."] };
  }
  const sheet = wb.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", blankrows: true });
  const lines: CargoLine[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const rawW = row.width ?? row.Width ?? "";
    const rawL = row.length ?? row.Length ?? "";
    const rawH = row.height ?? row.Height ?? "";
    const rawQty = row.qty ?? row.Qty ?? row.quantity ?? row.Quantity ?? "";
    const rawWeight = row.unitWeight ?? row.UnitWeight ?? row.weight ?? row.Weight ?? "";
    const hasDimensions = [rawW, rawL, rawH].some((value) => String(value).trim() !== "");
    if (!hasDimensions) continue;
    const rowNumber = i + 2;
    const w = Number(rawW);
    const l = Number(rawL);
    const h = Number(rawH);
    if ([rawW, rawL, rawH].some((value) => String(value).trim() === "") || [w, l, h].some((value) => !Number.isFinite(value) || value <= 0)) {
      errors.push(`Row ${rowNumber}: invalid dimensions.`);
      continue;
    }
    const qty = String(rawQty).trim() === "" ? 1 : Number(rawQty);
    if (!Number.isSafeInteger(qty) || qty < 1) {
      errors.push(`Row ${rowNumber}: invalid quantity.`);
      continue;
    }
    const hasWeight = String(rawWeight).trim() !== "";
    const unitWeight = hasWeight ? Number(rawWeight) : undefined;
    if (unitWeight != null && (!Number.isFinite(unitWeight) || unitWeight < 0)) {
      errors.push(`Row ${rowNumber}: invalid unit weight.`);
      continue;
    }
    if (lines.length >= TECH_LIMITS.maxCargoLines) {
      errors.push("Cargo row limit exceeded.");
      break;
    }
    const taggedUnits = String(row.measurement ?? row.Measurement ?? "").toLowerCase();
    const rowMeasurement: MeasurementContext = taggedUnits
      ? {
          lengthSystem: /\b(in|inch|inches)\b/.test(taggedUnits) ? "imperial" : "metric",
          weightSystem: /\b(lb|lbs|pound|pounds)\b/.test(taggedUnits) ? "imperial" : "metric",
        }
      : measurement;
    const line = createEmptyCargoLine(newLineId());
    line.name = String(row.name ?? row.Name ?? "");
    line.widthMm = displayLengthToMm(w, rowMeasurement);
    line.lengthMm = displayLengthToMm(l, rowMeasurement);
    line.heightMm = displayLengthToMm(h, rowMeasurement);
    line.quantity = qty;
    if (unitWeight != null) line.unitWeightG = displayWeightToG(unitWeight, rowMeasurement);
    lines.push(line);
  }
  if (lines.length === 0 && errors.length === 0) errors.push("No valid cargo lines found.");
  return { lines, errors };
}

export function exportVolumeTemplateXlsx(): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet([
    ["name", "width", "length", "height", "qty", "unitWeight"],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportVolumeXlsx(
  lines: CargoLine[],
  measurement: MeasurementContext = defaultMeasurementContext(),
): ArrayBuffer {
  const data = lines.map((line, i) => ({
    "#": i + 1,
    name: line.name,
    width: measurement.lengthSystem === "metric" ? line.widthMm / 10 : line.widthMm / 25.4,
    length: measurement.lengthSystem === "metric" ? line.lengthMm / 10 : line.lengthMm / 25.4,
    height: measurement.lengthSystem === "metric" ? line.heightMm / 10 : line.heightMm / 25.4,
    qty: line.quantity,
    unitWeight: measurement.weightSystem === "metric"
      ? (line.unitWeightG ?? 0) / 1000
      : (line.unitWeightG ?? 0) / 453.59237,
    measurement: `${measurement.lengthSystem === "metric" ? "cm" : "in"} / ${measurement.weightSystem === "metric" ? "kg" : "lb"}`,
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export const PLANNER_CSV_COLUMNS = [
  "name",
  "sku",
  "category",
  "shape",
  "length",
  "width",
  "height",
  "diameter",
  "qty",
  "unitWeight",
  "rotation",
  "upright",
  "stackable",
  "fragile",
  "palletMode",
  "groupId",
  "stopOrder",
  "color",
] as const;

export function parsePlannerCsv(
  text: string,
  measurement: MeasurementContext = defaultMeasurementContext(),
): import("./planner-26col").PlannerImportPreview {
  const errors: string[] = [];
  const records: string[][] = [];
  let record: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === ",") { record.push(cell); cell = ""; }
    else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(cell); records.push(record); record = []; cell = "";
    } else cell += ch;
  }
  if (quoted) return { valid: [], invalid: [{ row: 1, code: "CSV_QUOTES", message: "CSV has an unterminated quoted field." }], warnings: [] };
  if (cell || record.length) { record.push(cell); records.push(record); }
  while (records.length && records[records.length - 1].every((v) => !v.trim())) records.pop();
  if (records.length < 2) return { valid: [], invalid: [{ row: 1, code: "CSV_EMPTY", message: "CSV empty." }], warnings: [] };
  const headers = records.shift()!.map((h) => h.trim());
  const rows = records.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])));
  const preview = parsePlanner26Rows(rows, measurement);
  return preview;
}

export function defaultPlannerSettings() {
  return PlanSettingsSchema.parse({});
}

export * from "./planner-26col";
export * from "./planner-export";
export * from "./warehouse-inventory";
