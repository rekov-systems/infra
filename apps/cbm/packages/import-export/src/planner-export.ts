import {
  defaultMeasurementContext,
  GlobalRulesSchema,
  gToDisplayWeight,
  mmToDisplayLength,
  type CargoLine,
  type MeasurementContext,
} from "@cbm/domain";
import * as XLSX from "xlsx";
import { PLANNER_26_HEADERS, PLANNER_27_HEADERS, PLANNER_30_HEADERS, PLANNER_33_HEADERS } from "./planner-26col";

function addGlobalRulesSheet(wb: XLSX.WorkBook, globalRules?: import("@cbm/domain").PlanSettings["globalRules"]): void {
  const rules = GlobalRulesSchema.parse(globalRules ?? {});
  const ws = XLSX.utils.aoa_to_sheet([["key", "value"], ["globalRules", JSON.stringify(rules)]]);
  XLSX.utils.book_append_sheet(wb, ws, "Plan");
}

function lineToRow(line: CargoLine, measurement: MeasurementContext): Record<string, string | number> {
  const perms = line.permissions;
  return {
    name: line.name,
    sku: line.sku ?? "",
    category: line.category,
    shape: line.shape,
    length: line.lengthMm ? mmToDisplayLength(line.lengthMm, measurement) : "",
    width: line.widthMm ? mmToDisplayLength(line.widthMm, measurement) : "",
    height: line.heightMm ? mmToDisplayLength(line.heightMm, measurement) : "",
    diameter: line.diameterMm ? mmToDisplayLength(line.diameterMm, measurement) : "",
    qty: line.quantity,
    unitweight: line.unitWeightG != null ? gToDisplayWeight(line.unitWeightG, measurement) : "",
    rotation: perms.rotation,
    thissideup: perms.uprightRequired ? 1 : 0,
    stackable: perms.stackable ? 1 : 0,
    fragile: perms.fragile ? 1 : 0,
    maxstackkg: perms.maxStackKg ?? "",
    loadpriority: line.loadPriority ?? "",
    loadnote: line.loadNote ?? "",
    color: line.color ?? "",
    code: line.lineCode ?? "",
    groupid: line.groupId ?? "",
    stoporder: line.stopOrder ?? "",
    palletmode: perms.palletMode ?? "",
    pallettype: line.palletTypeId ?? "",
    maxloadedpalletheight: line.maxLoadedPalletHeightMm
      ? mmToDisplayLength(line.maxLoadedPalletHeightMm, measurement)
      : "",
    sharingrule: line.palletSharePolicy ?? "",
    mixinggroup: line.mixingGroup ?? "",
    supportprofilepro: line.supportProfilePro ?? "auto",
    maxstacklayers: perms.maxStackLayers ?? "",
    groupname: line.groupName ?? "",
    stopname: line.stopName ?? "",
    loadedpalletbaseheight: line.loadedPallet ? mmToDisplayLength(line.loadedPallet.baseHeightMm, measurement) : "",
    loadedpallettareweight: line.loadedPallet ? gToDisplayWeight(line.loadedPallet.tareWeightG, measurement) : "",
    loadedpalletloadedheight: line.loadedPallet ? mmToDisplayLength(line.loadedPallet.loadedHeightMm, measurement) : "",
  };
}

export function exportPlannerTemplateXlsx30(): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet([Array.from(PLANNER_30_HEADERS)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerXlsx30(lines: CargoLine[], measurement: MeasurementContext = defaultMeasurementContext()): ArrayBuffer {
  const data = lines.map((line) => lineToRow(line, measurement));
  const ws = XLSX.utils.json_to_sheet(data, { header: [...PLANNER_30_HEADERS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerCsv30(lines: CargoLine[], measurement: MeasurementContext = defaultMeasurementContext()): string {
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = lines.map((line) => {
    const row = lineToRow(line, measurement);
    return PLANNER_30_HEADERS.map((h) => esc(row[h])).join(",");
  });
  return [PLANNER_30_HEADERS.join(","), ...rows].join("\r\n");
}

export function exportPlannerCsv33(lines: CargoLine[], measurement: MeasurementContext = defaultMeasurementContext()): string {
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = lines.map((line) => {
    const row = lineToRow(line, measurement);
    return PLANNER_33_HEADERS.map((h) => esc(row[h])).join(",");
  });
  return [PLANNER_33_HEADERS.join(","), ...rows].join("\r\n");
}

export function exportPlannerTemplateXlsx33(globalRules?: import("@cbm/domain").PlanSettings["globalRules"]): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet([Array.from(PLANNER_33_HEADERS)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  addGlobalRulesSheet(wb, globalRules);
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerXlsx33(lines: CargoLine[], measurement: MeasurementContext = defaultMeasurementContext(), globalRules?: import("@cbm/domain").PlanSettings["globalRules"]): ArrayBuffer {
  const data = lines.map((line) => lineToRow(line, measurement));
  const ws = XLSX.utils.json_to_sheet(data, { header: [...PLANNER_33_HEADERS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  addGlobalRulesSheet(wb, globalRules);
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerTemplateXlsx26(): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet([Array.from(PLANNER_26_HEADERS)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerXlsx26(
  lines: CargoLine[],
  measurement: MeasurementContext = defaultMeasurementContext(),
): ArrayBuffer {
  const data = lines.map((line) => lineToRow(line, measurement));
  const ws = XLSX.utils.json_to_sheet(data, { header: [...PLANNER_26_HEADERS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerTemplateXlsx27(): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet([Array.from(PLANNER_27_HEADERS)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

export function exportPlannerXlsx27(
  lines: CargoLine[],
  measurement: MeasurementContext = defaultMeasurementContext(),
): ArrayBuffer {
  const data = lines.map((line) => lineToRow(line, measurement));
  const ws = XLSX.utils.json_to_sheet(data, { header: [...PLANNER_27_HEADERS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Cargo");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}
