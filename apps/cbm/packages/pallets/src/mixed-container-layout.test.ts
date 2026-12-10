import { describe, expect, it } from "vitest";
import { calculateMixedPalletContainerPlan } from "./mixed-container-layout";

const base = {
  containerLengthCm: 220,
  containerWidthCm: 180,
  containerHeightCm: 240,
  doorClearWidthCm: 180,
  doorClearHeightCm: 230,
  containerPayloadKg: 1000,
};

describe("mixed pallet container estimate", () => {
  it("packs mixed footprints together and allows independent row rotations", () => {
    const result = calculateMixedPalletContainerPlan({ ...base, rows: [
      { palletLengthCm: 120, palletWidthCm: 100, palletHeightCm: 150, palletCount: 1, palletGrossWeightKg: 200 },
      { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 130, palletCount: 2, palletGrossWeightKg: 150 },
    ] });
    expect(result).toEqual({ ok: true, containersRequired: 1, containerPalletCounts: [3], containerRowCounts: [[1, 2]], payloadChecked: true, totalPallets: 3 });
  });

  it("starts another load space when the mixed payload is exhausted", () => {
    const result = calculateMixedPalletContainerPlan({
      ...base,
      containerLengthCm: 500,
      containerWidthCm: 200,
      containerPayloadKg: 500,
      rows: [
        { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 120, palletCount: 2, palletGrossWeightKg: 300 },
        { palletLengthCm: 120, palletWidthCm: 100, palletHeightCm: 140, palletCount: 1, palletGrossWeightKg: 100 },
      ],
    });
    expect(result).toEqual({ ok: true, containersRequired: 2, containerPalletCounts: [2, 1], containerRowCounts: [[1, 1], [1, 0]], payloadChecked: true, totalPallets: 3 });
  });

  it("does not claim payload checked when a positive quantity has unknown weight", () => {
    const result = calculateMixedPalletContainerPlan({ ...base, rows: [
      { palletLengthCm: 120, palletWidthCm: 100, palletHeightCm: 150, palletCount: 1, palletGrossWeightKg: 200 },
      { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 130, palletCount: 1, palletGrossWeightKg: null },
    ] });
    expect(result).toEqual({ ok: true, containersRequired: 1, containerPalletCounts: [2], containerRowCounts: [[1, 1]], payloadChecked: false, totalPallets: 2 });
  });

  it("still enforces the known-mass lower bound when another row has unknown weight", () => {
    const result = calculateMixedPalletContainerPlan({
      ...base,
      containerLengthCm: 500,
      containerWidthCm: 200,
      containerPayloadKg: 500,
      rows: [
        { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 120, palletCount: 2, palletGrossWeightKg: 300 },
        { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 120, palletCount: 1, palletGrossWeightKg: null },
      ],
    });
    expect(result).toEqual({ ok: true, containersRequired: 2, containerPalletCounts: [2, 1], containerRowCounts: [[1, 1], [1, 0]], payloadChecked: false, totalPallets: 3 });
  });

  it("does not split a mixed load when decimal kilogram weights exactly meet payload", () => {
    const result = calculateMixedPalletContainerPlan({
      ...base,
      containerPayloadKg: 0.3,
      rows: [
        { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 120, palletCount: 1, palletGrossWeightKg: 0.1 },
        { palletLengthCm: 100, palletWidthCm: 80, palletHeightCm: 120, palletCount: 1, palletGrossWeightKg: 0.2 },
      ],
    });
    expect(result).toMatchObject({ ok: true, containersRequired: 1, containerPalletCounts: [2], payloadChecked: true });
  });

  it("reports invalid rows and door, height, payload, and floor failures", () => {
    const row = { palletLengthCm: 120, palletWidthCm: 100, palletHeightCm: 150, palletCount: 1, palletGrossWeightKg: 200 };
    expect(calculateMixedPalletContainerPlan({ ...base, rows: [{ ...row, palletLengthCm: 0 }] })).toEqual({ ok: false, reason: "invalid" });
    expect(calculateMixedPalletContainerPlan({ ...base, rows: [{ ...row, palletHeightCm: 241 }] })).toEqual({ ok: false, reason: "containerHeight" });
    expect(calculateMixedPalletContainerPlan({ ...base, doorClearWidthCm: 99, rows: [row] })).toEqual({ ok: false, reason: "doorOpening" });
    expect(calculateMixedPalletContainerPlan({ ...base, containerPayloadKg: 100, rows: [row] })).toEqual({ ok: false, reason: "payload" });
    expect(calculateMixedPalletContainerPlan({ ...base, containerLengthCm: 90, rows: [row] })).toEqual({ ok: false, reason: "floorFit" });
  });
});
