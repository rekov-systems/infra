import { describe, expect, it } from "vitest";
import { createEmptyCargoLine } from "@cbm/domain";
import { computeVolumeTotals, recommendContainers } from "./index";

describe("CBM3 mix", () => {
  it("matches 20.640 m3", () => {
    const a = createEmptyCargoLine("a");
    a.lengthMm = 600;
    a.widthMm = 800;
    a.heightMm = 400;
    a.quantity = 45;
    const b = createEmptyCargoLine("b");
    b.lengthMm = 1000;
    b.widthMm = 1200;
    b.heightMm = 1000;
    b.quantity = 10;
    const t = computeVolumeTotals([a, b]);
    expect(t.volumeM3).toBeCloseTo(20.64, 3);
    expect(t.weightKnown).toBe(false);
  });

  it("does not treat a missing row weight as zero for payload screening", () => {
    const missing = createEmptyCargoLine("missing");
    Object.assign(missing, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1 });
    const known = createEmptyCargoLine("known");
    Object.assign(known, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1, unitWeightG: 500_000 });
    const totals = computeVolumeTotals([missing, known]);
    expect(totals.weightKnown).toBe(false);
    expect(totals.weightKg).toBe(500);
    const recommendations = recommendContainers(totals, [
      { profileId: "light", usableVolumeM3: 5, payloadKg: 100, lengthM: 2, widthM: 2, heightM: 2 },
      { profileId: "heavy", usableVolumeM3: 5, payloadKg: 1000, lengthM: 2, widthM: 2, heightM: 2 },
    ]);
    expect(recommendations.every((item) => item.fitsPayload === null)).toBe(true);
    expect(recommendations.every((item) => item.fitsVolume)).toBe(true);
  });
});
