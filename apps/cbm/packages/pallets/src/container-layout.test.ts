import { describe, expect, it } from "vitest";
import { calculatePalletContainerPlan } from "./container-layout";

const base = {
  containerLengthCm: 589,
  containerWidthCm: 235,
  containerHeightCm: 239,
  doorClearWidthCm: 234,
  doorClearHeightCm: 228,
  palletLengthCm: 120,
  palletWidthCm: 100,
  palletHeightCm: 150,
  palletGrossWeightKg: 1200,
  containerPayloadKg: 28_000,
  palletCount: 20,
};

describe("pallet in container estimate", () => {
  it("estimates floor positions and required containers when payload permits", () => {
    expect(calculatePalletContainerPlan(base)).toEqual({ ok: true, floorPositions: 9, positionsByPayload: 23, palletsPerContainer: 9, containersRequired: 3 });
  });

  it("uses the lower payload count when it constrains the floor layout", () => {
    expect(calculatePalletContainerPlan({ ...base, palletGrossWeightKg: 4000 })).toEqual({ ok: true, floorPositions: 9, positionsByPayload: 7, palletsPerContainer: 7, containersRequired: 3 });
  });

  it("counts decimal kilogram payload exactly at the configured limit", () => {
    expect(calculatePalletContainerPlan({
      ...base,
      palletGrossWeightKg: 0.1,
      containerPayloadKg: 0.3,
      palletCount: 3,
    })).toEqual({ ok: true, floorPositions: 9, positionsByPayload: 3, palletsPerContainer: 3, containersRequired: 1 });
  });

  it("flags height, door, payload and floor failures separately", () => {
    expect(calculatePalletContainerPlan({ ...base, palletHeightCm: 240 })).toEqual({ ok: false, reason: "containerHeight" });
    expect(calculatePalletContainerPlan({ ...base, doorClearWidthCm: 99 })).toEqual({ ok: false, reason: "doorOpening" });
    expect(calculatePalletContainerPlan({ ...base, palletGrossWeightKg: 30_000 })).toEqual({ ok: false, reason: "payload" });
    expect(calculatePalletContainerPlan({ ...base, palletLengthCm: 600, palletWidthCm: 200 })).toEqual({ ok: false, reason: "floorFit" });
  });

  it("rejects inconsistent door dimensions and allows an explicit unchecked payload", () => {
    expect(calculatePalletContainerPlan({ ...base, doorClearWidthCm: 250 })).toEqual({ ok: false, reason: "invalid" });
    expect(calculatePalletContainerPlan({ ...base, palletGrossWeightKg: null })).toEqual({ ok: true, floorPositions: 9, positionsByPayload: null, palletsPerContainer: 9, containersRequired: 3 });
  });
});
