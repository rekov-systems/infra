import { describe, expect, it } from "vitest";
import { createEmptyCargoLine, PlanSettingsSchema, type PackingResult } from "@cbm/domain";
import { parsePlannerSnapshot } from "./planner-snapshot";

function snapshot(
  placement: PackingResult["placements"][number],
  options: {
    unitWeightG?: number;
    loadSpace?: { mode: "manual_profile"; profileId: string } | { mode: "best_fit_sea" };
    plan?: unknown;
  } = {},
) {
  const line = Object.assign(createEmptyCargoLine("cargo-a"), {
    lengthMm: 600,
    widthMm: 400,
    heightMm: 400,
    quantity: 1,
    unitWeightG: options.unitWeightG,
  });
  const result: PackingResult = {
    requested: 1,
    placed: 1,
    unplaced: 0,
    placements: [placement],
    warnings: [],
    metrics: { volumeUsedMm3: 96_000_000, weightG: 0 },
    methodUsed: "greedy",
    elapsedMs: 1,
    seed: 1,
  };
  return JSON.stringify({
    version: 1,
    lines: [line],
    plan: options.plan ?? PlanSettingsSchema.parse({}),
    loadSpace: options.loadSpace ?? { mode: "manual_profile", profileId: "20DC" },
    measurement: { lengthSystem: "metric", weightSystem: "metric" },
    sceneViewMode: "operational",
    result,
  });
}

const validPlacement = {
  lineId: "cargo-a",
  instanceIndex: 0,
  xMm: 0,
  yMm: 0,
  zMm: 0,
  lengthMm: 600,
  widthMm: 400,
  heightMm: 400,
  orientationId: "LWH",
  placementOrder: 0,
};

describe("parsePlannerSnapshot independent placement validation", () => {
  it("rejects repeated cargo row identifiers before resolving saved placements", () => {
    const value = JSON.parse(snapshot(validPlacement));
    value.lines.push({ ...value.lines[0], name: "Ambiguous duplicate row", quantity: 1 });
    expect(() => parsePlannerSnapshot(JSON.stringify(value))).toThrow(/duplicate cargo row identifiers/i);
  });

  it("opens an imported saved placement at its exact coordinates", () => {
    const parsed = parsePlannerSnapshot(snapshot(validPlacement));
    expect(parsed.result?.placements[0]).toMatchObject({ xMm: 0, yMm: 0, zMm: 0 });
  });

  it("removes fabricated placement weights when the cargo row has unknown mass", () => {
    const parsed = parsePlannerSnapshot(snapshot({ ...validPlacement, weightG: 1_000_000_000 }));
    expect(parsed.result?.placements[0]?.weightG).toBeUndefined();
    expect(parsed.result?.metrics.weightG).toBe(0);
    expect(parsed.result?.metrics.cogMm).toBeUndefined();
  });

  it("rebuilds missing unit-weight warnings instead of trusting saved warnings", () => {
    const parsed = parsePlannerSnapshot(snapshot(validPlacement));
    expect(parsed.result?.warnings.some((warning) => warning.code === "MISSING_UNIT_WEIGHT" && warning.lineId === "cargo-a")).toBe(true);

    const weighed = JSON.parse(snapshot(validPlacement, { unitWeightG: 12_000 }));
    weighed.result.warnings = [{ code: "MISSING_UNIT_WEIGHT", severity: "warn", lineId: "cargo-a", message: "stale warning" }];
    const refreshed = parsePlannerSnapshot(JSON.stringify(weighed));
    expect(refreshed.result?.warnings.some((warning) => warning.code === "MISSING_UNIT_WEIGHT")).toBe(false);
  });

  it("rebuilds stored metrics and container summaries from verified placements", () => {
    const tampered = JSON.parse(snapshot(validPlacement));
    tampered.result.metrics = {
      volumeUsedMm3: 9_999_999_999,
      weightG: 9_999_999_999,
      cogMm: { x: 999_999, y: 999_999, z: 999_999 },
    };
    tampered.result.containerSummaries = [
      { index: 0, placed: 999, volumeUsedMm3: 9_999_999_999, weightG: 9_999_999_999 },
      { index: 7, placed: 1, volumeUsedMm3: 1, weightG: 1 },
    ];

    const parsed = parsePlannerSnapshot(JSON.stringify(tampered));
    expect(parsed.result?.metrics.volumeUsedMm3).toBe(96_000_000);
    expect(parsed.result?.metrics.weightG).toBe(0);
    expect(parsed.result?.metrics.cogMm).toBeUndefined();
    expect(parsed.result?.containerSummaries).toEqual([
      { index: 0, placed: 1, volumeUsedMm3: 96_000_000, weightG: 0 },
    ]);
  });

  it("resolves a heavy Best Fit snapshot using grams, matching the planner selector", () => {
    const parsed = parsePlannerSnapshot(snapshot(
      { ...validPlacement, weightG: 30_000_000 },
      { unitWeightG: 30_000_000, loadSpace: { mode: "best_fit_sea" } },
    ));

    expect(parsed.result?.metrics.weightG).toBe(30_000_000);
    expect(parsed.result?.containerSummaries).toEqual([
      { index: 0, placed: 1, volumeUsedMm3: 96_000_000, weightG: 30_000_000 },
    ]);
  });

  it("rejects saved axle supports outside the selected equipment bounds", () => {
    const plan = PlanSettingsSchema.parse({ equipmentOverrides: { axleModel: {
      frontXMm: 500,
      rearXMm: 5891,
      frontBaseLoadG: 100_000,
      rearBaseLoadG: 100_000,
      frontLimitG: 20_000_000,
      rearLimitG: 20_000_000,
    } } });

    expect(() => parsePlannerSnapshot(snapshot(validPlacement, { plan })))
      .toThrow("Saved equipment restrictions exceed the selected load-space bounds.");
  });

  it("rejects shared placements that cannot pass the declared door opening", () => {
    const plan = PlanSettingsSchema.parse({ equipmentOverrides: {
      doorClearWidthMm: 300,
      doorClearHeightMm: 500,
    } });
    expect(() => parsePlannerSnapshot(snapshot(validPlacement, { plan })))
      .toThrow("Saved cargo has no permitted orientation that fits the selected door opening.");
  });

  it("rejects saved placements while required palletization is incomplete", () => {
    const tampered = JSON.parse(snapshot(validPlacement));
    tampered.lines[0].permissions.palletMode = "pallet_required";
    expect(() => parsePlannerSnapshot(JSON.stringify(tampered)))
      .toThrow("Saved cargo requires palletization before it can be placed.");
  });

  it("rejects imported placements outside the selected load space", () => {
    expect(() => parsePlannerSnapshot(snapshot({ ...validPlacement, xMm: 6000 })))
      .toThrow("Saved placement does not pass cargo and load-space validation.");
  });

  it("rejects unknown equipment profile references even when no result is saved", () => {
    const tampered = JSON.parse(snapshot(validPlacement));
    tampered.loadSpace.profileId = "missing-equipment-profile";
    delete tampered.result;
    expect(() => parsePlannerSnapshot(JSON.stringify(tampered)))
      .toThrow("Saved load-space profile does not exist.");
  });

  it("rejects imported placements that violate the cargo rotation rule", () => {
    expect(() => parsePlannerSnapshot(snapshot({
      ...validPlacement,
      lengthMm: 400,
      widthMm: 400,
      heightMm: 600,
      orientationId: "LHW",
    }))).toThrow("Saved placement does not pass cargo and load-space validation.");
  });
});
