import { describe, expect, it } from "vitest";
import { getProfileById } from "@cbm/catalog";
import { createEmptyCargoLine, defaultMeasurementContext } from "@cbm/domain";
import { PlanSettingsSchema } from "@cbm/domain";
import { evaluateRules } from "./evaluate";

describe("height regression 250cm vs 20DC", () => {
  it("flags HEIGHT_NO_ORIENTATION_FITS", () => {
    const line = createEmptyCargoLine("t1");
    line.lengthMm = 400;
    line.widthMm = 600;
    line.heightMm = 2500;
    line.quantity = 1;
  line.permissions.uprightRequired = true;
    const plan = PlanSettingsSchema.parse({});
    const warnings = evaluateRules({
      lines: [line],
      profile: getProfileById("20DC"),
      plan,
      measurement: defaultMeasurementContext(),
      mode: "planner",
    });
    expect(warnings.some((w) => w.code === "HEIGHT_NO_ORIENTATION_FITS")).toBe(true);
  });
});

describe("payload preflight for multi-container shipments", () => {
  function overweightShipment(allowMultipleContainers: boolean) {
    const line = createEmptyCargoLine("heavy");
    line.lengthMm = 1000;
    line.widthMm = 1000;
    line.heightMm = 1000;
    line.quantity = 2;
    line.unitWeightG = 20_000_000;
    const plan = PlanSettingsSchema.parse({ allowMultipleContainers });
    return evaluateRules({
      lines: [line],
      profile: getProfileById("20DC"),
      plan,
      measurement: defaultMeasurementContext(),
      mode: "planner",
    });
  }

  it("does not compare shipment total to one-container payload when splitting is enabled", () => {
    expect(overweightShipment(true).some((warning) => warning.code === "PAYLOAD_EXCEEDS")).toBe(false);
  });

  it("retains the payload error when the plan is restricted to one container", () => {
    expect(overweightShipment(false).some((warning) => warning.code === "PAYLOAD_EXCEEDS")).toBe(true);
  });
});

describe("partial door restrictions", () => {
  it("checks each declared door dimension and discloses that the full opening is unverified", () => {
    const line = createEmptyCargoLine("partial-door");
    Object.assign(line, { lengthMm: 600, widthMm: 700, heightMm: 400, quantity: 1 });
    for (const equipmentOverrides of [{ doorClearWidthMm: 500 }, { doorClearHeightMm: 300 }]) {
      const warnings = evaluateRules({
        lines: [line], profile: getProfileById("20DC"), plan: PlanSettingsSchema.parse({ equipmentOverrides }),
        measurement: defaultMeasurementContext(), mode: "planner",
      });
      expect(warnings.some((warning) => warning.code === "DOOR_CARGO_NO_ORIENTATION_FITS" && warning.severity === "error")).toBe(true);
      expect(warnings.some((warning) => warning.code === "DOOR_NOT_VERIFIED" && warning.severity === "warn")).toBe(true);
    }
  });
});

describe("equipment obstacle bounds use the scene axes", () => {
  const profile = getProfileById("20DC");

  function obstacleWarning(obstacle: { xMm: number; yMm: number; zMm: number; lengthMm: number; widthMm: number; heightMm: number }) {
    const plan = PlanSettingsSchema.parse({ equipmentOverrides: { obstacles: [{ id: "obstacle", ...obstacle }] } });
    return evaluateRules({ lines: [], profile, plan, measurement: defaultMeasurementContext(), mode: "planner" })
      .some((warning) => warning.code === "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS");
  }

  it("treats Y as vertical height and Z as lateral width", () => {
    expect(obstacleWarning({ xMm: 0, yMm: profile.innerMm.h - 1000, zMm: 0, lengthMm: 500, widthMm: 500, heightMm: 1000 })).toBe(false);
    expect(obstacleWarning({ xMm: 0, yMm: profile.innerMm.h - 999, zMm: 0, lengthMm: 500, widthMm: 500, heightMm: 1000 })).toBe(true);
    expect(obstacleWarning({ xMm: 0, yMm: 0, zMm: profile.innerMm.w - 999, lengthMm: 500, widthMm: 1000, heightMm: 500 })).toBe(true);
  });
});

describe("axle support bounds use the selected equipment length", () => {
  const profile = getProfileById("20DC")!;

  function axleBoundsWarning(frontXMm: number, rearXMm: number) {
    const plan = PlanSettingsSchema.parse({ equipmentOverrides: { axleModel: {
      frontXMm, rearXMm, frontBaseLoadG: 100_000, rearBaseLoadG: 100_000,
      frontLimitG: 20_000_000, rearLimitG: 20_000_000,
    } } });
    return evaluateRules({ lines: [], profile, plan, measurement: defaultMeasurementContext(), mode: "planner" })
      .some((warning) => warning.code === "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS");
  }

  it("accepts supports inside the container and rejects supports beyond its rear", () => {
    expect(axleBoundsWarning(500, profile.innerMm.l)).toBe(false);
    expect(axleBoundsWarning(500, profile.innerMm.l + 1)).toBe(true);
  });
});


describe("missing cargo weight disclosure", () => {
  it("warns that planner mass and payload figures are incomplete without unit weight", () => {
    const line = createEmptyCargoLine("unknown-mass");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    const result = evaluateRules({ lines: [line], profile: getProfileById("20DC"), plan: PlanSettingsSchema.parse({}), measurement: defaultMeasurementContext(), mode: "planner" });
    expect(result.some((warning) => warning.code === "MISSING_UNIT_WEIGHT" && warning.lineId === line.lineId)).toBe(true);
  });

  it("keeps unit weight optional for volume-only calculator rules", () => {
    const line = createEmptyCargoLine("unknown-mass");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    const result = evaluateRules({ lines: [line], profile: getProfileById("20DC"), plan: PlanSettingsSchema.parse({}), measurement: defaultMeasurementContext(), mode: "calculator" });
    expect(result.some((warning) => warning.code === "MISSING_UNIT_WEIGHT")).toBe(false);
  });
});
