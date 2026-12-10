import { describe, expect, it } from "vitest";
import { createEmptyCargoLine, PlanSettingsSchema, RuleWarningSchema } from "@cbm/domain";
import { verifyPlacementPlan } from "./verify";

const baseSpace = {
  originMm: { x: 0, y: 0, z: 0 },
  innerMm: { l: 5000, w: 2400, h: 2600 },
  maxPayloadG: 20_000_000,
  profileId: "20DC",
};

describe("verifyPlacementPlan", () => {
  it("rejects duplicate placement sequence numbers", () => {
    const line = createEmptyCargoLine("ordered");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 2 });
    const placements = [0, 700].map((xMm, instanceIndex) => ({
      lineId: line.lineId, instanceIndex, xMm, yMm: 0, zMm: 0,
      lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0,
    }));
    const result = verifyPlacementPlan({ placements, lines: [line], space: baseSpace, settings: PlanSettingsSchema.parse({}) });
    expect(result.ok).toBe(false);
    expect(result.violations).toContainEqual(expect.objectContaining({ code: "DUPLICATE_PLACEMENT_ORDER", placementIndex: 1 }));
  });

  it("accepts a single floor placement within space", () => {
    const line = createEmptyCargoLine("A");
    line.lengthMm = 600;
    line.widthMm = 400;
    line.heightMm = 400;
    const settings = PlanSettingsSchema.parse({});
    const result = verifyPlacementPlan({
      placements: [
        {
          lineId: "A",
          instanceIndex: 0,
          xMm: 0,
          yMm: 0,
          zMm: 0,
          lengthMm: 600,
          widthMm: 400,
          heightMm: 400,
          orientationId: "LWH",
          placementOrder: 0,
        },
      ],
      lines: [line],
      space: baseSpace,
      settings,
    });
    expect(result.ok).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it("preserves fractional tangency coordinates but rejects fractional dimensions and unsafe numbers", () => {
    const line = createEmptyCargoLine("fractional");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    const base = { lineId: line.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0,
      lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 };
    const tangency = verifyPlacementPlan({ placements: [{ ...base, xMm: 0.5 }], lines: [line], space: baseSpace, settings: PlanSettingsSchema.parse({}) });
    expect(tangency.ok).toBe(true);
    for (const placement of [{ ...base, lengthMm: 600.5 }, { ...base, xMm: Number.MAX_SAFE_INTEGER + 1 }]) {
      const result = verifyPlacementPlan({ placements: [placement], lines: [line], space: baseSpace, settings: PlanSettingsSchema.parse({}) });
      expect(result.violations).toContainEqual(expect.objectContaining({ code: "INVALID_PLACEMENT_GEOMETRY", placementIndex: 0 }));
    }
  });

  it("checks payload and collisions independently for each container", () => {
    const line = createEmptyCargoLine("multi-container");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 2, unitWeightG: 6_000 });
    const placements = [0, 1].map((containerIndex) => ({
      lineId: line.lineId, instanceIndex: containerIndex, containerIndex,
      xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400,
      orientationId: "LWH", placementOrder: 0,
    }));
    const settings = PlanSettingsSchema.parse({});
    const valid = verifyPlacementPlan({
      placements, lines: [line], space: { ...baseSpace, maxPayloadG: 10_000 }, settings,
    });
    expect(valid.ok).toBe(true);
    expect(valid.violations).toEqual([]);

    const overloaded = verifyPlacementPlan({
      placements: placements.map((placement, index) => ({ ...placement, containerIndex: 0, placementOrder: index })),
      lines: [line], space: { ...baseSpace, maxPayloadG: 10_000 }, settings,
    });
    expect(overloaded.violations.filter((violation) => violation.code === "PAYLOAD_EXCEEDED")).toHaveLength(1);
    expect(overloaded.violations.some((violation) => violation.code === "OVERLAP")).toBe(true);
  });

  it("does not apply stack limits across separate containers", () => {
    const base = createEmptyCargoLine("base");
    Object.assign(base, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1, permissions: { ...base.permissions, maxStackKg: 5 } });
    const upper = createEmptyCargoLine("upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 2, unitWeightG: 6_000 });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: base.lineId, instanceIndex: 0, containerIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: upper.lineId, instanceIndex: 0, containerIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
        { lineId: upper.lineId, instanceIndex: 1, containerIndex: 1, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
      ],
      lines: [base, upper], space: baseSpace, settings: PlanSettingsSchema.parse({}),
    });
    expect(result.violations).not.toContainEqual(expect.objectContaining({ code: "MAX_STACK_WEIGHT_EXCEEDED", placementIndex: 2 }));
  });

  it("rejects a cargo-allowed orientation that exceeds the declared door opening", () => {
    const line = createEmptyCargoLine("A");
    Object.assign(line, { lengthMm: 800, widthMm: 600, heightMm: 400, quantity: 1 });
    const result = verifyPlacementPlan({
      placements: [{ lineId: "A", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 800, heightMm: 400, orientationId: "WLH", placementOrder: 0 }],
      lines: [line],
      space: baseSpace,
      settings: PlanSettingsSchema.parse({ equipmentOverrides: { doorClearWidthMm: 650, doorClearHeightMm: 2300 } }),
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((violation) => violation.code === "PLACEMENT_DOOR_OPENING_EXCEEDED")).toBe(true);
  });

  it("independently enforces each declared door dimension when the other is absent", () => {
    const line = createEmptyCargoLine("partial-door");
    Object.assign(line, { lengthMm: 600, widthMm: 600, heightMm: 400, quantity: 1 });
    const placement = { lineId: line.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 600, heightMm: 400, orientationId: "LWH", placementOrder: 0 };
    for (const equipmentOverrides of [{ doorClearWidthMm: 500 }, { doorClearHeightMm: 300 }]) {
      const result = verifyPlacementPlan({
        placements: [placement], lines: [line], space: baseSpace,
        settings: PlanSettingsSchema.parse({ equipmentOverrides }),
      });
      expect(result.ok).toBe(false);
      expect(result.violations.some((violation) => violation.code === "PLACEMENT_DOOR_OPENING_EXCEEDED")).toBe(true);
    }
  });

  it("reports overlap between two placements", () => {
    const line = createEmptyCargoLine("A");
    line.lengthMm = 600;
    line.widthMm = 400;
    line.heightMm = 400;
    const settings = PlanSettingsSchema.parse({});
    const placements = [
      {
        lineId: "A",
        instanceIndex: 0,
        xMm: 0,
        yMm: 0,
        zMm: 0,
        lengthMm: 600,
        widthMm: 400,
        heightMm: 400,
        orientationId: "LWH",
        placementOrder: 0,
      },
      {
        lineId: "A",
        instanceIndex: 1,
        xMm: 100,
        yMm: 0,
        zMm: 0,
        lengthMm: 600,
        widthMm: 400,
        heightMm: 400,
        orientationId: "LWH",
        placementOrder: 1,
      },
    ];
    const result = verifyPlacementPlan({
      placements,
      lines: [line],
      space: baseSpace,
      settings,
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.code === "OVERLAP")).toBe(true);
  });

  it("rejects duplicate or out-of-range cargo instances and altered unit weights", () => {
    const line = createEmptyCargoLine("A");
    line.lengthMm = 600;
    line.widthMm = 400;
    line.heightMm = 400;
    line.quantity = 1;
    line.unitWeightG = 25_000;
    const settings = PlanSettingsSchema.parse({});
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "A", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0, weightG: 30_000 },
        { lineId: "A", instanceIndex: 0, xMm: 700, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1, weightG: 25_000 },
        { lineId: "A", instanceIndex: 2, xMm: 1400, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 2, weightG: 25_000 },
      ],
      lines: [line],
      space: baseSpace,
      settings,
    });

    expect(result.violations.some((v) => v.code === "DUPLICATE_INSTANCE")).toBe(true);
    expect(result.violations.some((v) => v.code === "INSTANCE_OUT_OF_RANGE")).toBe(true);
    expect(result.violations.some((v) => v.code === "PLACEMENT_WEIGHT_MISMATCH")).toBe(true);
  });

  it("rejects ambiguous cargo row identifiers", () => {
    const first = createEmptyCargoLine("duplicate-id");
    Object.assign(first, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    const second = { ...first, name: "Second row with the same identifier", unitWeightG: 2_000 };
    const result = verifyPlacementPlan({
      placements: [{ lineId: first.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 }],
      lines: [first, second], space: baseSpace, settings: PlanSettingsSchema.parse({}),
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((violation) => violation.code === "UNKNOWN_LINE" && violation.lineId === first.lineId)).toBe(true);
  });

  it("does not let a placement invent mass for a cargo row with unknown weight", () => {
    const line = createEmptyCargoLine("unknown-mass");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    expect(line.unitWeightG).toBeUndefined();
    const result = verifyPlacementPlan({
      placements: [{
        lineId: line.lineId,
        instanceIndex: 0,
        xMm: 0,
        yMm: 0,
        zMm: 0,
        lengthMm: 600,
        widthMm: 400,
        heightMm: 400,
        orientationId: "LWH",
        placementOrder: 0,
        weightG: 1,
      }],
      lines: [line],
      space: { ...baseSpace, maxPayloadG: 0 },
      settings: PlanSettingsSchema.parse({}),
    });

    expect(result.ok).toBe(false);
    expect(result.violations.some((violation) => violation.code === "PLACEMENT_WEIGHT_MISMATCH")).toBe(true);
    expect(result.violations.some((violation) => violation.code === "PAYLOAD_EXCEEDED")).toBe(false);
  });

  it("rejects malformed numeric geometry before it can poison collision or payload checks", () => {
    const line = createEmptyCargoLine("A");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 2 });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "A", instanceIndex: 0, xMm: Number.NaN, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0, weightG: 1_000 },
        { lineId: "A", instanceIndex: 1, xMm: 700, yMm: 0, zMm: 0, lengthMm: -600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1, weightG: Number.POSITIVE_INFINITY },
      ],
      lines: [line],
      space: baseSpace,
      settings: PlanSettingsSchema.parse({}),
    });
    expect(result.ok).toBe(false);
    expect(result.violations.filter((violation) => violation.code === "INVALID_PLACEMENT_GEOMETRY")).toHaveLength(2);
    for (const violation of result.violations.filter((item) => item.code === "INVALID_PLACEMENT_GEOMETRY")) {
      expect(RuleWarningSchema.safeParse({ code: violation.code, severity: "error", message: violation.message }).success).toBe(true);
    }
    expect(result.violations.some((violation) => violation.code === "PAYLOAD_EXCEEDED")).toBe(false);
  });

  it("rejects placements outside the load space and inside blocked volumes", () => {
    const line = createEmptyCargoLine("A");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    const settings = PlanSettingsSchema.parse({});
    const makePlacement = (xMm: number) => ({
      lineId: "A", instanceIndex: 0, xMm, yMm: 0, zMm: 0,
      lengthMm: 600, widthMm: 400, heightMm: 400,
      orientationId: "LWH", placementOrder: 0,
    });
    const outside = verifyPlacementPlan({ placements: [makePlacement(4600)], lines: [line], space: baseSpace, settings });
    const blocked = verifyPlacementPlan({
      placements: [makePlacement(500)], lines: [line], space: baseSpace, settings,
      blockedVolumes: [{ xMm: 900, yMm: 0, zMm: 0, lengthMm: 500, widthMm: 400, heightMm: 400 }],
    });
    expect(outside.violations.some((v) => v.code === "OUT_OF_SPACE")).toBe(true);
    expect(blocked.violations.some((v) => v.code === "OUT_OF_SPACE")).toBe(true);
  });

  it("allows upright yaw, rejects tipping, and checks stacking on non-stackable or fragile cargo", () => {
    const upper = createEmptyCargoLine("upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    upper.permissions.uprightRequired = true;
    const settings = PlanSettingsSchema.parse({});
    const yawed = verifyPlacementPlan({
      placements: [{ lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 400, widthMm: 600, heightMm: 400, orientationId: "WLH", placementOrder: 0 }],
      lines: [upper], space: baseSpace, settings,
    });
    const tipped = verifyPlacementPlan({
      placements: [{ lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 400, widthMm: 400, heightMm: 600, orientationId: "LHW", placementOrder: 0 }],
      lines: [upper], space: baseSpace, settings,
    });
    expect(yawed.ok).toBe(true);
    expect(tipped.violations.some((v) => v.code === "UPRIGHT_REQUIRED")).toBe(true);

    const base = createEmptyCargoLine("base");
    Object.assign(base, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    base.permissions.stackable = false;
    base.permissions.fragile = true;
    upper.permissions.uprightRequired = false;
    const stacked = verifyPlacementPlan({
      placements: [
        { lineId: "base", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [base, upper], space: baseSpace, settings,
    });
    expect(stacked.violations.some((v) => v.code === "ON_NON_STACKABLE")).toBe(true);
    expect(stacked.violations.some((v) => v.code === "ON_FRAGILE")).toBe(true);
  });

  it("rejects placing a non-stackable item above floor level", () => {
    const line = createEmptyCargoLine("A");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    line.permissions.stackable = false;
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "A", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: "A", instanceIndex: 1, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [line], space: baseSpace, settings: PlanSettingsSchema.parse({}),
    });
    expect(result.violations.some((v) => v.code === "NOT_STACKABLE")).toBe(true);
  });

  it("rejects cargo placed over a cylinder even when zero partial support is allowed", () => {
    const drum = createEmptyCargoLine("drum");
    Object.assign(drum, { shape: "cylinder", diameterMm: 600, widthMm: 600, heightMm: 400, quantity: 1 });
    // Cylinders cannot support cargo even if their row's stackable flag was
    // imported as true.
    drum.permissions.stackable = true;
    const carton = createEmptyCargoLine("carton");
    Object.assign(carton, { lengthMm: 400, widthMm: 400, heightMm: 400, quantity: 1 });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "drum", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 600, heightMm: 400, orientationId: "CYL", placementOrder: 0 },
        { lineId: "carton", instanceIndex: 0, xMm: 100, yMm: 400, zMm: 100, lengthMm: 400, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [drum, carton],
      space: baseSpace,
      settings: PlanSettingsSchema.parse({ globalRules: { allowPartialSupport: true, partialSupportThreshold: 0 } }),
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((violation) => violation.code === "ON_NON_STACKABLE")).toBe(true);
  });


  it("enforces maximum stack weight and stack-layer limits", () => {
    const base = createEmptyCargoLine("base");
    Object.assign(base, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    base.permissions.maxStackKg = 10;
    base.permissions.maxStackLayers = 1;
    const upper = createEmptyCargoLine("upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 2, unitWeightG: 8_000 });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "base", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1, weightG: 8_000 },
        { lineId: "upper", instanceIndex: 1, xMm: 0, yMm: 800, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 2, weightG: 8_000 },
      ],
      lines: [base, upper], space: baseSpace, settings: PlanSettingsSchema.parse({}),
    });
    expect(result.violations.some((v) => v.code === "MAX_STACK_WEIGHT_EXCEEDED")).toBe(true);
    expect(result.violations.some((v) => v.code === "MAX_STACK_LAYERS_EXCEEDED")).toBe(true);
  });

  it("counts vertical stack layers rather than the number of cartons in one layer", () => {
    const base = createEmptyCargoLine("base");
    Object.assign(base, { lengthMm: 1200, widthMm: 400, heightMm: 400, quantity: 1 });
    base.permissions.maxStackLayers = 1;
    const upper = createEmptyCargoLine("upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 2 });
    const placements = [
      { lineId: "base", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 1200, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
      { lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      { lineId: "upper", instanceIndex: 1, xMm: 600, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 2 },
    ];
    const result = verifyPlacementPlan({ placements, lines: [base, upper], space: baseSpace, settings: PlanSettingsSchema.parse({}) });
    expect(result.ok).toBe(true);
    expect(result.violations.some((violation) => violation.code === "MAX_STACK_LAYERS_EXCEEDED")).toBe(false);
  });

  it("marks a constrained stack load unassessed when the upper unit has no weight", () => {
    const base = createEmptyCargoLine("base");
    Object.assign(base, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    base.permissions.maxStackKg = 10;
    const upper = createEmptyCargoLine("upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    const settings = PlanSettingsSchema.parse({});
    const stacked = verifyPlacementPlan({
      placements: [
        { lineId: "base", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [base, upper], space: baseSpace, settings,
    });
    expect(stacked.ok).toBe(false);
    expect(stacked.violations.some((v) => v.code === "STACK_WEIGHT_UNASSESSED")).toBe(true);
    const stackWarning = stacked.violations.find((v) => v.code === "STACK_WEIGHT_UNASSESSED")!;
    expect(RuleWarningSchema.safeParse({ code: stackWarning.code, severity: "error", message: stackWarning.message, lineId: stackWarning.lineId }).success).toBe(true);

    const floorOnly = verifyPlacementPlan({
      placements: [
        { lineId: "base", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
      ],
      lines: [base], space: baseSpace, settings,
    });
    expect(floorOnly.ok).toBe(true);
    expect(floorOnly.violations.some((v) => v.code === "STACK_WEIGHT_UNASSESSED")).toBe(false);
  });


  it("enforces full support unless partial support is explicitly allowed", () => {
    const base = createEmptyCargoLine("base");
    Object.assign(base, { lengthMm: 300, widthMm: 400, heightMm: 400 });
    const upper = createEmptyCargoLine("upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400 });
    const placements = [
      { lineId: "base", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 300, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
      { lineId: "upper", instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
    ];
    const result = verifyPlacementPlan({ placements, lines: [base, upper], space: baseSpace, settings: PlanSettingsSchema.parse({}) });
    expect(result.violations.some((v) => v.code === "INSUFFICIENT_SUPPORT")).toBe(true);
  });

  it("rejects a rigid load whose centered static CoG falls outside the support faces", () => {
    const base = createEmptyCargoLine("rigid-base");
    Object.assign(base, { lengthMm: 200, widthMm: 400, heightMm: 400 });
    const upper = createEmptyCargoLine("rigid-upper");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400, supportProfilePro: "strict" as const });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: base.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 200, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: upper.lineId, instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [base, upper], space: baseSpace, settings: PlanSettingsSchema.parse({}),
    });
    expect(result.violations).toContainEqual(expect.objectContaining({ code: "UNBALANCED_RIGID_SUPPORT", lineId: upper.lineId }));
  });

  it("enforces group separation for intersecting cargo footprints", () => {
    const first = createEmptyCargoLine("first");
    Object.assign(first, { lengthMm: 600, widthMm: 400, heightMm: 400, groupId: "A" });
    const second = createEmptyCargoLine("second");
    Object.assign(second, { lengthMm: 600, widthMm: 400, heightMm: 400, groupId: "B" });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "first", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: "second", instanceIndex: 0, xMm: 500, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [first, second], space: baseSpace,
      settings: PlanSettingsSchema.parse({ globalRules: { keepGroupsSeparate: true } }),
    });
    expect(result.violations.some((v) => v.code === "GROUPS_NOT_SEPARATE")).toBe(true);
  });

  it("rejects vertical support contact between different cargo groups", () => {
    const base = createEmptyCargoLine("base-group");
    Object.assign(base, { lengthMm: 600, widthMm: 400, heightMm: 400, groupId: "A" });
    const upper = createEmptyCargoLine("upper-group");
    Object.assign(upper, { lengthMm: 600, widthMm: 400, heightMm: 400, groupId: "B" });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "base-group", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
        { lineId: "upper-group", instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
      ],
      lines: [base, upper],
      space: baseSpace,
      settings: PlanSettingsSchema.parse({ globalRules: { keepGroupsSeparate: true } }),
    });
    expect(result.violations.some((violation) => violation.code === "GROUPS_NOT_SEPARATE")).toBe(true);
  });

  it("does not treat overlapping cylinder bounds as intersecting group footprints", () => {
    const first = createEmptyCargoLine("drum-a");
    Object.assign(first, { shape: "cylinder", diameterMm: 600, lengthMm: 600, widthMm: 600, heightMm: 400, groupId: "A" });
    const second = createEmptyCargoLine("drum-b");
    Object.assign(second, { shape: "cylinder", diameterMm: 600, lengthMm: 600, widthMm: 600, heightMm: 400, groupId: "B" });
    const result = verifyPlacementPlan({
      placements: [
        { lineId: "drum-a", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 600, heightMm: 400, orientationId: "CYL", placementOrder: 0 },
        // The 600 mm bounding squares overlap, but circle centers are 640 mm
        // apart, so the actual cylindrical footprints do not touch.
        { lineId: "drum-b", instanceIndex: 0, xMm: 500, yMm: 0, zMm: 400, lengthMm: 600, widthMm: 600, heightMm: 400, orientationId: "CYL", placementOrder: 1 },
      ],
      lines: [first, second],
      space: baseSpace,
      settings: PlanSettingsSchema.parse({ globalRules: { keepGroupsSeparate: true } }),
    });
    expect(result.violations.some((violation) => violation.code === "OVERLAP")).toBe(false);
    expect(result.violations.some((violation) => violation.code === "GROUPS_NOT_SEPARATE")).toBe(false);
  });

});
