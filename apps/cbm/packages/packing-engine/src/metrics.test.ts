import { describe, expect, it } from "vitest";
import { getProfileById } from "@cbm/catalog";
import { createEmptyCargoLine, PlanSettingsSchema } from "@cbm/domain";
import { buildEffectiveSpace } from "./space";
import { computeAxleLoads, computeAxleWarnings, computeMetrics } from "./metrics";

const placement = (lineId: string, xMm: number, weightG?: number) => ({
  lineId, instanceIndex: 0, xMm, yMm: 0, zMm: 0,
  lengthMm: 1000, widthMm: 1000, heightMm: 1000,
  orientationId: "LWH", placementOrder: 0,
  ...(weightG == null ? {} : { weightG }),
});

describe("weight-dependent placement metrics", () => {
  const profile = getProfileById("20DC")!;
  const settings = PlanSettingsSchema.parse({});
  const space = buildEffectiveSpace(profile, settings, "20DC");

  it("does not invent a center of gravity when a placed unit has unknown mass", () => {
    const known = createEmptyCargoLine("known");
    known.unitWeightG = 1000;
    const unknown = createEmptyCargoLine("unknown");
    const metrics = computeMetrics(
      [placement(known.lineId, 0, 1000), placement(unknown.lineId, 2000)],
      1000, 2_000_000_000, space, undefined, [known, unknown],
    );

    expect(metrics.weightG).toBe(1000);
    expect(metrics.cogMm).toBeUndefined();
  });

  it("does not assess axle reactions as zero for a known row with an unknown unit weight", () => {
    const unknown = createEmptyCargoLine("unknown-axle-mass");
    const axleModel = {
      frontXMm: 0, rearXMm: profile.innerMm.l,
      frontBaseLoadG: 0, rearBaseLoadG: 0,
      frontLimitG: 30_000_000, rearLimitG: 30_000_000,
    };
    const result = computeAxleLoads([placement(unknown.lineId, 1000, 0)], axleModel, [unknown]);
    expect(result.missingWeight).toBe(true);
    expect(result.loads.map((load) => load.loadKg)).toEqual([0, 0]);
  });

  it("computes the center of gravity from known per-unit masses", () => {
    const first = createEmptyCargoLine("first");
    first.unitWeightG = 1000;
    const second = createEmptyCargoLine("second");
    second.unitWeightG = 3000;
    const metrics = computeMetrics(
      [placement(first.lineId, 0, 1000), placement(second.lineId, 2000, 3000)],
      4000, 2_000_000_000, space, undefined, [first, second],
    );
    expect(metrics.cogMm?.x).toBe(2000);
  });

  it("assesses axle-group loads independently for each generated vehicle", () => {
    const line = createEmptyCargoLine("axle-per-container");
    line.unitWeightG = 6_000;
    const axleModel = {
      frontXMm: 0, rearXMm: 1000,
      frontBaseLoadG: 0, rearBaseLoadG: 0,
      frontLimitG: 4_000, rearLimitG: 4_000,
    };
    const separate = [
      { ...placement(line.lineId, 0), containerIndex: 0 },
      { ...placement(line.lineId, 0), instanceIndex: 1, placementOrder: 1, containerIndex: 1 },
    ];
    const together = separate.map((item) => ({ ...item, containerIndex: 0 }));

    expect(computeAxleWarnings(separate, axleModel, [line])).toEqual([]);
    expect(computeAxleWarnings(together, axleModel, [line])).toEqual([
      expect.objectContaining({ code: "AXLE_LIMIT_EXCEEDED" }),
    ]);
  });
});
