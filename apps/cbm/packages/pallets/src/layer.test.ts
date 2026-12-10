import { describe, expect, it } from "vitest";
import { packPalletLayer } from "./layer";

describe("pallet layer packing", () => {
  it("finds a full mixed-orientation 1200 x 800 pattern for 400 x 300 cartons", () => {
    const placements = packPalletLayer(1200, 800, 400, 300);
    expect(placements).toHaveLength(8);
    expectSafeLayer(placements, 1200, 800);
  });

  it("returns only in-bounds, non-overlapping cartons across awkward dimensions", () => {
    for (const [palletL, palletW, cartonL, cartonW] of [
      [1200, 800, 500, 300],
      [1219, 1016, 420, 320],
      [1100, 1100, 510, 390],
      [1000, 700, 333, 251],
    ]) {
      const placements = packPalletLayer(palletL!, palletW!, cartonL!, cartonW!);
      expectSafeLayer(placements, palletL!, palletW!);
      for (const item of placements) {
        expect([[cartonL, cartonW], [cartonW, cartonL]]).toContainEqual([item.lengthMm, item.widthMm]);
      }
    }
  });

  it("rejects invalid dimensions and safely returns no fit", () => {
    expect(packPalletLayer(0, 800, 400, 300)).toEqual([]);
    expect(packPalletLayer(1200, 800, 1300, 900)).toEqual([]);
  });
});

function expectSafeLayer(placements: ReturnType<typeof packPalletLayer>, palletL: number, palletW: number) {
  for (let i = 0; i < placements.length; i++) {
    const a = placements[i]!;
    expect(a.xMm).toBeGreaterThanOrEqual(0);
    expect(a.yMm).toBeGreaterThanOrEqual(0);
    expect(a.xMm + a.lengthMm).toBeLessThanOrEqual(palletL);
    expect(a.yMm + a.widthMm).toBeLessThanOrEqual(palletW);
    for (let j = i + 1; j < placements.length; j++) {
      const b = placements[j]!;
      const overlaps = a.xMm < b.xMm + b.lengthMm && a.xMm + a.lengthMm > b.xMm &&
        a.yMm < b.yMm + b.widthMm && a.yMm + a.widthMm > b.yMm;
      expect(overlaps).toBe(false);
    }
  }
}
