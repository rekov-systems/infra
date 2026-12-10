import {
  CargoLineSchema,
  GlobalRulesSchema,
  createEmptyCargoLine,
  displayLengthToMm,
  displayWeightToG,
  defaultMeasurementContext,
  newLineId,
  TECH_LIMITS,
  type CargoLine,
  type MeasurementContext,
} from "@cbm/domain";
import * as XLSX from "xlsx";

export const PLANNER_26_HEADERS = [
  "name",
  "sku",
  "category",
  "shape",
  "length",
  "width",
  "height",
  "diameter",
  "qty",
  "unitweight",
  "rotation",
  "thissideup",
  "stackable",
  "fragile",
  "maxstackkg",
  "loadpriority",
  "loadnote",
  "color",
  "code",
  "groupid",
  "stoporder",
  "palletmode",
  "pallettype",
  "maxloadedpalletheight",
  "sharingrule",
  "mixinggroup",
] as const;
export const PLANNER_27_HEADERS = [...PLANNER_26_HEADERS, "supportprofilepro"] as const;
export const PLANNER_30_HEADERS = [...PLANNER_26_HEADERS, "maxstacklayers", "groupname", "stopname", "supportprofilepro"] as const;
// Version 33 keeps all 30-column fields and adds the loaded-pallet measurements
// needed to round-trip already-built pallet units without folding tare into cargo.
export const PLANNER_33_HEADERS = [...PLANNER_30_HEADERS, "loadedpalletbaseheight", "loadedpallettareweight", "loadedpalletloadedheight"] as const;

export interface PlannerImportRowError {
  row: number;
  code: string;
  message: string;
}

export interface PlannerImportPreview {
  valid: CargoLine[];
  invalid: PlannerImportRowError[];
  warnings: string[];
  globalRules?: import("@cbm/domain").PlanSettings["globalRules"];
}

function normHeader(h: string): string {
  const normalized = h
    .trim()
    .toLowerCase()
    .replace(/[\s_()-]+/g, "")
    .replace(/thissideup|thisside\s*up/, "thissideup")
    .replace(/unitweightkg|weightkg/, "unitweight")
    .replace(/maxstack\(kg\)|maxstackkg/, "maxstackkg");
  // The legacy 18-column CSV used `upright`; the full planner schema uses
  // `thissideup`. Treat both as the same handling permission on import.
  return normalized === "upright" ? "thissideup" : normalized;
}

function parseRotation(raw: string): CargoLine["permissions"]["rotation"] | null {
  const v = raw.trim().toLowerCase();
  if (!v) return "horizontal_only";
  if (v === "horizontal" || v === "horizontal_only" || v === "h") return "horizontal_only";
  if (v === "full" || v === "full_3d" || v === "full_3d_allowed" || v === "3d") return "full_3d_allowed";
  if (v === "none" || v === "no") return "none";
  return null;
}

function truthy(raw: string): boolean | null {
  const v = raw.trim().toLowerCase();
  if (["1", "true", "yes", "y"].includes(v)) return true;
  if (["0", "false", "no", "n", ""].includes(v)) return false;
  return null;
}

export function parsePlanner26Rows(
  rows: Record<string, unknown>[],
  measurement: MeasurementContext = defaultMeasurementContext(),
  options: { headerRow?: number } = {},
): PlannerImportPreview {
  const valid: CargoLine[] = [];
  const invalid: PlannerImportRowError[] = [];
  const warnings: string[] = [];
  void options;

  const seenHeaders = new Set<string>();
  let duplicateColumn = false;

  if (rows.length > TECH_LIMITS.maxCargoLines) {
    return {
      valid: [],
      invalid: [{ row: 0, code: "ROW_LIMIT", message: `More than ${TECH_LIMITS.maxCargoLines} rows.` }],
      warnings,
    };
  }

  for (let i = 0; i < rows.length; i++) {
    const src = rows[i];
    const rowNum = i + 2;
    const row: Record<string, string> = {};
    for (const [k, v] of Object.entries(src)) {
      const nk = normHeader(k);
      if (seenHeaders.has(nk) && row[nk] === undefined) duplicateColumn = true;
      seenHeaders.add(nk);
      row[nk] = String(v ?? "").trim();
    }
    if (duplicateColumn && i === 0) {
      warnings.push("Duplicate column headers detected; last wins per row.");
    }

    const numeric = (key: string, options: { integer?: boolean; minimum?: number; code?: string; minimumCode?: string } = {}): number | undefined => {
      const raw = row[key];
      if (raw == null || raw === "") return undefined;
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        invalid.push({ row: rowNum, code: "INVALID_NUMBER", message: `Invalid number in ${key}.` });
        return undefined;
      }
      if (options.integer && !Number.isInteger(value)) {
        invalid.push({ row: rowNum, code: options.code ?? "INVALID_INTEGER", message: `${key} must be a whole number.` });
        return undefined;
      }
      if (options.minimum != null && value < options.minimum) {
        invalid.push({ row: rowNum, code: options.minimumCode ?? options.code ?? "NEGATIVE_VALUE", message: `${key} must be at least ${options.minimum}.` });
        return undefined;
      }
      return value;
    };
    const length = numeric("length", { minimum: 0 });
    const width = numeric("width", { minimum: 0, code: "NEGATIVE_WIDTH" });
    const height = numeric("height", { minimum: 0 });
    const diameter = numeric("diameter", { minimum: 0 });
    const quantity = numeric(row.qty ? "qty" : "quantity", { integer: true, minimum: 1, code: "QTY_DECIMAL", minimumCode: "QTY_ZERO" });
    const unitWeight = numeric("unitweight", { minimum: 0 });
    const maxStackKg = numeric("maxstackkg", { minimum: 0 });
    const maxStackLayers = numeric("maxstacklayers", { integer: true, minimum: 1 });
    const loadPriority = numeric("loadpriority", { integer: true });
    const stopOrder = numeric("stoporder", { integer: true, minimum: 1 });
    // Length and weight values use the selected display units (cm/in, kg/lb).
    // Imperial conversions and fractional metric measurements are commonly
    // decimals, so these fields must not be constrained to whole numbers.
    const maxLoadedPalletHeight = numeric("maxloadedpalletheight", { minimum: 0 });
    const loadedPalletBaseHeight = numeric("loadedpalletbaseheight", { minimum: 0 });
    const loadedPalletTareWeight = numeric("loadedpallettareweight", { minimum: 0 });
    const loadedPalletLoadedHeight = numeric("loadedpalletloadedheight", { minimum: 0 });
    if (invalid.some((entry) => entry.row === rowNum)) continue;

    const rot = row.rotation ? parseRotation(row.rotation) : "horizontal_only";
    if (row.rotation && rot == null) {
      invalid.push({ row: rowNum, code: "UNKNOWN_ROTATION", message: `Unknown rotation: ${row.rotation}` });
      continue;
    }

    const shape = (row.shape ?? "").toLowerCase();
    if (shape && shape !== "box" && shape !== "cylinder") {
      invalid.push({ row: rowNum, code: "INVALID_SHAPE", message: `Unknown cargo shape: ${row.shape}.` });
      continue;
    }

    const boolFields = ["thissideup", "stackable", "fragile"] as const;
    const bools = Object.fromEntries(boolFields.map((key) => [key, truthy(row[key] ?? "")])) as Record<typeof boolFields[number], boolean | null>;
    const badBool = boolFields.find((key) => bools[key] === null);
    if (badBool) {
      invalid.push({ row: rowNum, code: "INVALID_BOOLEAN", message: `Invalid boolean in ${badBool}. Use 1/0, true/false, or yes/no.` });
      continue;
    }
    const category = row.category || "other";
    if (!["electronics", "furniture", "clothing", "food", "industrial", "other"].includes(category)) {
      invalid.push({ row: rowNum, code: "INVALID_CATEGORY", message: `Unknown category: ${category}.` });
      continue;
    }
    if (row.palletmode && !["none", "pallet_required", "floor_load_ok", "already_on_pallet"].includes(row.palletmode)) {
      invalid.push({ row: rowNum, code: "INVALID_PALLET_MODE", message: `Unknown pallet mode: ${row.palletmode}.` });
      continue;
    }
    if (row.supportprofilepro && !["auto", "strict", "relaxed"].includes(row.supportprofilepro)) {
      invalid.push({ row: rowNum, code: "INVALID_SUPPORT_PROFILE", message: `Unknown support profile: ${row.supportprofilepro}.` });
      continue;
    }
    if (row.sharingrule && !["allow", "forbid", "same_row_only"].includes(row.sharingrule)) {
      invalid.push({ row: rowNum, code: "INVALID_SHARING_RULE", message: `Unknown sharing rule: ${row.sharingrule}.` });
      continue;
    }

    const line = createEmptyCargoLine(newLineId());
    line.name = row.name ?? "";
    line.sku = row.sku || undefined;
    line.category = category as CargoLine["category"];
    line.shape = shape === "cylinder" ? "cylinder" : "box";
    line.lengthMm = displayLengthToMm(length ?? 0, measurement);
    line.widthMm = displayLengthToMm(width ?? 0, measurement);
    line.heightMm = displayLengthToMm(height ?? 0, measurement);
    if (line.shape === "cylinder") {
      line.diameterMm = displayLengthToMm(diameter ?? width ?? 0, measurement);
    }
    line.quantity = quantity ?? 1;
    if (unitWeight != null) line.unitWeightG = displayWeightToG(unitWeight, measurement);
  const perms = line.permissions;
  if (rot) perms.rotation = rot;
    perms.uprightRequired = bools.thissideup ?? false;
    perms.stackable = bools.stackable ?? true;
    perms.fragile = bools.fragile ?? false;
    if (maxStackKg != null) perms.maxStackKg = maxStackKg;
    if (maxStackLayers != null) perms.maxStackLayers = maxStackLayers;
    if (row.palletmode) perms.palletMode = row.palletmode as typeof perms.palletMode;
    line.color = row.color || undefined;
    line.lineCode = row.code || undefined;
    line.groupId = row.groupid || undefined;
    line.groupName = row.groupname || undefined;
    line.stopOrder = stopOrder;
    line.stopName = row.stopname || undefined;
    line.loadPriority = loadPriority;
    line.loadNote = row.loadnote || undefined;
    line.palletTypeId = row.pallettype || undefined;
    line.maxLoadedPalletHeightMm = maxLoadedPalletHeight != null
      ? displayLengthToMm(maxLoadedPalletHeight, measurement)
      : undefined;
    line.mixingGroup = row.mixinggroup || undefined;
    if (row.supportprofilepro === "strict" || row.supportprofilepro === "relaxed" || row.supportprofilepro === "auto") {
      line.supportProfilePro = row.supportprofilepro;
    }
    if (row.sharingrule === "forbid" || row.sharingrule === "same_row_only") {
      line.palletSharePolicy = row.sharingrule;
    }
    if (loadedPalletLoadedHeight != null) {
      line.loadedPallet = {
        palletTypeId: row.pallettype || "custom",
        baseHeightMm: displayLengthToMm(loadedPalletBaseHeight ?? 0, measurement),
        tareWeightG: displayWeightToG(loadedPalletTareWeight ?? 0, measurement),
        loadedHeightMm: displayLengthToMm(loadedPalletLoadedHeight, measurement),
      };
    } else if (loadedPalletBaseHeight != null || loadedPalletTareWeight != null) {
      invalid.push({ row: rowNum, code: "INCOMPLETE_LOADED_PALLET", message: "Loaded pallet height is required when pallet base or tare is supplied." });
      continue;
    }

    const parsed = CargoLineSchema.safeParse(line);
    if (!parsed.success) {
      invalid.push({ row: rowNum, code: "SCHEMA", message: parsed.error.issues[0]?.message ?? "Invalid row" });
      continue;
    }
    if (!parsed.data.lengthMm && !parsed.data.widthMm && !parsed.data.heightMm) {
      invalid.push({ row: rowNum, code: "NO_DIMS", message: "Missing dimensions." });
      continue;
    }
    valid.push(parsed.data);
  }

  return { valid, invalid, warnings };
}

export function parsePlannerXlsx26(
  buffer: ArrayBuffer,
  measurement: MeasurementContext = defaultMeasurementContext(),
): PlannerImportPreview {
  if (buffer.byteLength > TECH_LIMITS.maxImportBytes) {
    return {
      valid: [],
      invalid: [{ row: 0, code: "FILE_SIZE", message: "File exceeds 10 MiB limit." }],
      warnings: [],
    };
  }
  let wb: XLSX.WorkBook;
  try { wb = XLSX.read(buffer, { type: "array" }); }
  catch { return { valid: [], invalid: [{ row: 1, code: "XLSX_READ", message: "Unable to read XLSX workbook." }], warnings: [] }; }
  if (!wb.SheetNames.length) return { valid: [], invalid: [{ row: 1, code: "XLSX_EMPTY", message: "Workbook has no worksheets." }], warnings: [] };
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return { valid: [], invalid: [{ row: 1, code: "XLSX_EMPTY", message: "Cargo worksheet is missing." }], warnings: [] };
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const firstHeaders = Object.keys(rows[0] ?? {}).map(normHeader);
  if (firstHeaders.some((h) => h === "lengthmm" || h === "widthmm")) {
    return {
      valid: [],
      invalid: [{ row: 1, code: "HEADER_MM", message: "Headers must use cm or in, not mm." }],
      warnings: [],
    };
  }
  const hasDim = firstHeaders.some((h) => ["length", "width", "height", "diameter"].includes(h));
  if (rows.length && !hasDim) {
    return {
      valid: [],
      invalid: [{ row: 1, code: "NO_UNITS", message: "Missing dimension columns (length/width/height)." }],
      warnings: [],
    };
  }
  const preview = parsePlanner26Rows(rows, measurement);
  const planSheet = wb.Sheets.Plan;
  if (planSheet) {
    const metadata = XLSX.utils.sheet_to_json<Record<string, unknown>>(planSheet, { defval: "" });
    const rulesCell = metadata.find((entry) => String(entry.key ?? "").trim().toLowerCase() === "globalrules")?.value;
    if (rulesCell != null && String(rulesCell).trim()) {
      try {
        const parsed = GlobalRulesSchema.safeParse(JSON.parse(String(rulesCell)));
        if (parsed.success) preview.globalRules = parsed.data;
        else preview.invalid.push({ row: 0, code: "INVALID_GLOBAL_RULES", message: "Invalid global rules in Plan worksheet." });
      } catch {
        preview.invalid.push({ row: 0, code: "INVALID_GLOBAL_RULES", message: "Invalid global rules in Plan worksheet." });
      }
    }
  }
  return preview;
}

/** Reads both the original 26-column template and the extended 27-column template. */
export const parsePlannerXlsx27 = parsePlannerXlsx26;
/** Reads legacy 26/27-column files and the full 30-column planner schema. */
export const parsePlannerXlsx30 = parsePlannerXlsx26;
/** Reads legacy 26/27/30-column files and the extended 33-column schema. */
export const parsePlannerXlsx33 = parsePlannerXlsx26;

export function applyValidOnly(preview: PlannerImportPreview): CargoLine[] {
  return preview.valid;
}
