import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { createEmptyCargoLine, displayWeightToG, G_PER_LB, defaultMeasurementContext } from "@cbm/domain";
import { exportPlannerCsv33, exportPlannerXlsx33 } from "./planner-export";
import { parsePlannerCsv } from "./index";
import { parsePlanner26Rows, parsePlannerXlsx26, parsePlannerXlsx33 } from "./planner-26col";

describe("planner 26-column import", () => {
  it("rejects quantity 2.5", () => {
    const r = parsePlanner26Rows([{ name: "A", length: 10, width: 10, height: 10, qty: 2.5 }]);
    expect(r.invalid[0]?.code).toBe("QTY_DECIMAL");
  });

  it("rejects negative width", () => {
    const r = parsePlanner26Rows([{ name: "A", length: 10, width: -1, height: 10, qty: 1 }]);
    expect(r.invalid[0]?.code).toBe("NEGATIVE_WIDTH");
  });

  it("rejects unknown rotation", () => {
    const r = parsePlanner26Rows([
      { name: "A", length: 10, width: 10, height: 10, qty: 1, rotation: "sideways-only" },
    ]);
    expect(r.invalid[0]?.code).toBe("UNKNOWN_ROTATION");
  });

  it("converts imperial weight like CBM3 (10 lb)", () => {
    const r = parsePlanner26Rows(
      [{ name: "A", length: 10, width: 10, height: 10, qty: 1, unitweight: 10 }],
      { lengthSystem: "imperial", weightSystem: "imperial" },
    );
    expect(r.valid[0]?.unitWeightG).toBe(displayWeightToG(10, { lengthSystem: "imperial", weightSystem: "imperial" }));
    expect(Math.round(10 * G_PER_LB)).toBe(4536);
  });

  it("preserves the legacy CSV upright permission", () => {
    const r = parsePlanner26Rows([
      { name: "Upright crate", length: 80, width: 60, height: 120, qty: 1, upright: 1 },
    ]);
    expect(r.invalid).toHaveLength(0);
    expect(r.valid[0]?.permissions.uprightRequired).toBe(true);
  });

  it("flags mm headers", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["lengthMm", "widthMm", "heightMm", "qty"],
      [100, 100, 100, 1],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Cargo");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const r = parsePlannerXlsx26(buf);
    expect(r.invalid[0]?.code).toBe("HEADER_MM");
  });

  it("round-trips fractional pallet dimensions and tare in imperial CSV and XLSX", () => {
    const measurement = { lengthSystem: "imperial" as const, weightSystem: "imperial" as const };
    const line = {
      ...createEmptyCargoLine("round-trip"),
      name: "Loaded pallet",
      lengthMm: 1200,
      widthMm: 1000,
      heightMm: 1801,
      quantity: 2,
      maxLoadedPalletHeightMm: 2360,
      palletTypeId: "custom",
      loadedPallet: {
        palletTypeId: "custom",
        baseHeightMm: 144,
        tareWeightG: 5250,
        loadedHeightMm: 1801,
      },
    };

    const csv = parsePlannerCsv(exportPlannerCsv33([line], measurement), measurement);
    const xlsx = parsePlannerXlsx33(exportPlannerXlsx33([line], measurement), measurement);

    for (const result of [csv, xlsx]) {
      expect(result.invalid).toEqual([]);
      expect(result.valid).toHaveLength(1);
      expect(result.valid[0]?.maxLoadedPalletHeightMm).toBe(2360);
      expect(result.valid[0]?.loadedPallet?.baseHeightMm).toBe(144);
      expect(result.valid[0]?.loadedPallet?.tareWeightG).toBe(5250);
      expect(result.valid[0]?.loadedPallet?.loadedHeightMm).toBe(1801);
    }
  });
});
