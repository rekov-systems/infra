import { describe, expect, it } from "vitest";
import { calculatePalletCapacity } from "./capacity";

const base = {
  palletBaseHeightMm: 144,
  maxLoadedHeightMm: 1800,
  cartonHeightMm: 300,
  cartonsPerLayer: 8,
  palletTareWeightG: 25_000,
  palletMaxPayloadG: 1_500_000,
  cartonUnitWeightG: 12_000,
};

describe("pallet capacity", () => {
  it("applies height and payload limits and returns the lower capacity", () => {
    expect(calculatePalletCapacity(base)).toEqual({ layers: 5, byHeight: 40, byPayload: 122, unitsPerPallet: 40 });
    expect(calculatePalletCapacity({ ...base, cartonUnitWeightG: 100_000 })).toEqual({ layers: 5, byHeight: 40, byPayload: 14, unitsPerPallet: 14 });
  });

  it("returns zero capacity when a required weight or a valid dimension is missing", () => {
    expect(calculatePalletCapacity({ ...base, cartonUnitWeightG: 0 }).unitsPerPallet).toBe(0);
    expect(calculatePalletCapacity({ ...base, maxLoadedHeightMm: base.palletBaseHeightMm }).unitsPerPallet).toBe(0);
  });
});
