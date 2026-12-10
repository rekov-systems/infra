import { TECH_LIMITS } from "@cbm/domain";
import * as XLSX from "xlsx";

export interface WarehouseInventoryRow {
  sku: string;
  name: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  quantity: string;
  unitWeightKg: string;
  location: string;
}

export interface WarehouseStorageLocation {
  name: string;
  capacityM3: string;
  maxWeightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
}

export interface WarehouseInventoryImportError {
  row?: number;
  code: "empty" | "headers" | "invalid" | "invalidLocation" | "tooMany" | "tooLarge" | "unreadable";
}

export interface WarehouseInventoryImportPreview {
  rows: WarehouseInventoryRow[];
  locations: WarehouseStorageLocation[];
  errors: WarehouseInventoryImportError[];
}

const HEADER_ALIASES: Record<string, keyof WarehouseInventoryRow> = {
  sku: "sku",
  name: "name",
  length: "lengthCm",
  lengthcm: "lengthCm",
  width: "widthCm",
  widthcm: "widthCm",
  height: "heightCm",
  heightcm: "heightCm",
  qty: "quantity",
  quantity: "quantity",
  unitweight: "unitWeightKg",
  unitweightkg: "unitWeightKg",
  weight: "unitWeightKg",
  weightkg: "unitWeightKg",
  storagelocation: "location",
  location: "location",
};

function normalizeHeader(header: string): keyof WarehouseInventoryRow | null {
  return HEADER_ALIASES[header.toLowerCase().replace(/[\s_-]/g, "")] ?? null;
}

function cellText(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.trim() : "";
}

function validateRow(row: WarehouseInventoryRow): boolean {
  const dimensions = [row.lengthCm, row.widthCm, row.heightCm].map(Number);
  return dimensions.every((n) => Number.isFinite(n) && n > 0)
    && Number.isInteger(Number(row.quantity)) && Number(row.quantity) > 0
    && (!row.unitWeightKg || (Number.isFinite(Number(row.unitWeightKg)) && Number(row.unitWeightKg) >= 0));
}

export function parseWarehouseInventoryXlsx(buffer: ArrayBuffer): WarehouseInventoryImportPreview {
  if (buffer.byteLength > 5 * 1024 * 1024) return { rows: [], locations: [], errors: [{ code: "tooLarge" }] };
  try {
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheet = workbook.SheetNames[0];
    const sheet = firstSheet ? workbook.Sheets[firstSheet] : undefined;
    if (!sheet) return { rows: [], locations: [], errors: [{ code: "empty" }] };
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true });
    if (matrix.length < 1) return { rows: [], locations: [], errors: [{ code: "empty" }] };
    const headers = (matrix[0] ?? []).map((cell) => normalizeHeader(cellText(cell)));
    const required: Array<keyof WarehouseInventoryRow> = ["lengthCm", "widthCm", "heightCm", "quantity"];
    if (required.some((key) => !headers.includes(key))) return { rows: [], locations: [], errors: [{ code: "headers" }] };

    const rows: WarehouseInventoryRow[] = [];
    const errors: WarehouseInventoryImportError[] = [];
    for (let index = 1; index < matrix.length; index++) {
      const cells = matrix[index] ?? [];
      if (!cells.some((cell) => cellText(cell))) continue;
      const row: WarehouseInventoryRow = { sku: "", name: "", lengthCm: "", widthCm: "", heightCm: "", quantity: "", unitWeightKg: "", location: "" };
      headers.forEach((key, column) => {
        if (key) row[key] = cellText(cells[column]);
      });
      if (!validateRow(row)) errors.push({ row: index + 1, code: "invalid" });
      else if (rows.length < TECH_LIMITS.maxCargoLines) rows.push(row);
      else if (!errors.some((error) => error.code === "tooMany")) errors.push({ row: index + 1, code: "tooMany" });
    }
    const locations: WarehouseStorageLocation[] = [];
    const locationSheetName = workbook.SheetNames.find((name) => name.toLowerCase() === "locations");
    const locationSheet = locationSheetName ? workbook.Sheets[locationSheetName] : undefined;
    if (locationSheet) {
      const locationMatrix = XLSX.utils.sheet_to_json<unknown[]>(locationSheet, { header: 1, defval: "", raw: true });
      const locationHeaders = (locationMatrix[0] ?? []).map((cell) => cellText(cell).toLowerCase().replace(/[\s-]/g, "_"));
      const indexes = LOCATION_HEADERS.map((key) => locationHeaders.indexOf(key));
      if (indexes[0] < 0) errors.push({ code: "invalidLocation", row: 1 });
      else for (let index = 1; index < locationMatrix.length; index++) {
        const cells = locationMatrix[index] ?? [];
        if (!cells.some((cell) => cellText(cell))) continue;
        const get = (column: number) => column < 0 ? "" : cellText(cells[column]);
        const location: WarehouseStorageLocation = { name: get(indexes[0]!), capacityM3: get(indexes[1]!), maxWeightKg: get(indexes[2]!), lengthCm: get(indexes[3]!), widthCm: get(indexes[4]!), heightCm: get(indexes[5]!) };
        const dimensions = [location.lengthCm, location.widthCm, location.heightCm];
        const partialDimensions = dimensions.some(Boolean) && !dimensions.every(Boolean);
        const invalidNumbers = [location.capacityM3, location.maxWeightKg, ...dimensions].some((value) => value && (!Number.isFinite(Number(value)) || Number(value) < 0));
        if (!location.name || partialDimensions || invalidNumbers || (dimensions.every(Boolean) && dimensions.some((value) => Number(value) <= 0))) errors.push({ code: "invalidLocation", row: index + 1 });
        else if (locations.length < TECH_LIMITS.maxCargoLines) locations.push(location);
        else if (!errors.some((error) => error.code === "tooMany")) errors.push({ code: "tooMany", row: index + 1 });
      }
    }
    if (rows.length === 0 && locations.length === 0 && errors.length === 0) errors.push({ code: "empty" });
    return { rows, locations, errors };
  } catch {
    return { rows: [], locations: [], errors: [{ code: "unreadable" }] };
  }
}

const INVENTORY_HEADERS = ["sku", "name", "length_cm", "width_cm", "height_cm", "quantity", "unit_weight_kg", "storage_location"] as const;
const LOCATION_HEADERS = ["name", "capacity_m3", "max_weight_kg", "length_cm", "width_cm", "height_cm"] as const;

export function exportWarehouseInventoryTemplateXlsx(): ArrayBuffer {
  const worksheet = XLSX.utils.aoa_to_sheet([
    [...INVENTORY_HEADERS],
    ["SKU-001", "Example carton", 60, 40, 40, 12, 8, "A-01"],
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Inventory");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [...LOCATION_HEADERS],
    ["A-01", 1.5, 500, 120, 100, 150],
  ]), "Locations");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportWarehouseInventoryXlsx(rows: WarehouseInventoryRow[], locations: WarehouseStorageLocation[] = []): ArrayBuffer {
  const worksheet = XLSX.utils.aoa_to_sheet([
    [...INVENTORY_HEADERS],
    ...rows.map((row) => [row.sku, row.name, Number(row.lengthCm) || "", Number(row.widthCm) || "", Number(row.heightCm) || "", Number(row.quantity) || "", Number(row.unitWeightKg) || "", row.location]),
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Inventory");
  if (locations.length) XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [...LOCATION_HEADERS],
    ...locations.map((location) => [location.name, Number(location.capacityM3) || "", Number(location.maxWeightKg) || "", Number(location.lengthCm) || "", Number(location.widthCm) || "", Number(location.heightCm) || ""]),
  ]), "Locations");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}
