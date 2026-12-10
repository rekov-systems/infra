import { describe, expect, it } from "vitest";
import { createEmptyCargoLine, PlanSettingsSchema, type Placement } from "@cbm/domain";
import { buildPackItems } from "./build-items";
import { cylinderTangentOrigins } from "./pack-core";
import { canPlaceBox } from "./placement-utils";

describe("cylinder tangent candidates", () => {
  it("finds a valid circular placement in the gap between two diagonal box corners", () => {
    const first = createEmptyCargoLine("first-box");
    Object.assign(first, { lengthMm: 100, widthMm: 100, heightMm: 100, quantity: 1 });
    const second = { ...first, lineId: "second-box" };
    const drum = createEmptyCargoLine("interstitial-drum");
    Object.assign(drum, { shape: "cylinder", diameterMm: 100, lengthMm: 100, widthMm: 100, heightMm: 100, quantity: 1 });
    const settings = PlanSettingsSchema.parse({});
    const [item] = buildPackItems([drum], settings);
    const placed = [
      { x: 0, y: 0, z: 0, l: 100, w: 100, h: 100 },
      { x: 150, y: 0, z: 150, l: 100, w: 100, h: 100 },
    ];
    const lines = new Map([[0, first], [1, second]]);
    const candidates = cylinderTangentOrigins(item!, placed, lines);
    const candidate = candidates.find((point) =>
      Math.abs(point.x - 101) < 0.1 && Math.abs(point.z - 49) < 0.1,
    );
    const placements: Placement[] = [
      { lineId: first.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 100, widthMm: 100, heightMm: 100, orientationId: "LWH", placementOrder: 0 },
      { lineId: second.lineId, instanceIndex: 0, xMm: 150, yMm: 0, zMm: 150, lengthMm: 100, widthMm: 100, heightMm: 100, orientationId: "LWH", placementOrder: 1 },
    ];

    expect(candidate).toBeDefined();
    expect(canPlaceBox(
      { x: candidate!.x, y: 0, z: candidate!.z, l: 100, w: 100, h: 100 },
      placed,
      placements,
      drum,
      settings,
      { lineByPlacementIndex: lines, maxPayloadG: 100_000_000, placedWeightG: 0 },
    )).toBe(true);
  });
});
