import { describe, expect, it } from "vitest";
import { getProfileById } from "@cbm/catalog";
import { createEmptyCargoLine, PlanSettingsSchema } from "@cbm/domain";
import { verifyPlacementPlan } from "@cbm/plan-verifier";
import { buildEffectiveSpace, dropOffOrderWarnings, loadingAccessWarnings, sequenceConflictCount, equalFclSearchCeiling, findEqualQuantityFcl, runPacking } from "./index";
import { canPlaceBox } from "./placement-utils";
import { selectPackingCandidate } from "./select-candidate";

describe("packer", () => {
  it("places small box in 20DC", () => {
    const line = createEmptyCargoLine("1");
    line.lengthMm = 600;
    line.widthMm = 400;
    line.heightMm = 400;
    line.quantity = 1;
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, PlanSettingsSchema.parse({}), "20DC");
    const result = runPacking(
      { lines: [line], space, settings: PlanSettingsSchema.parse({}), method: "greedy" },
      false,
      profile,
    );
    expect(result.placed).toBe(1);
    const verified = verifyPlacementPlan({
      placements: result.placements,
      lines: [line],
      space,
      settings: PlanSettingsSchema.parse({}),
    });
    expect(verified.ok).toBe(true);
  });

  it("allows floor yaw for this-side-up cargo without permitting a tip", () => {
    const line = createEmptyCargoLine("upright-yaw");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    line.permissions.uprightRequired = true;
    const settings = PlanSettingsSchema.parse({});
    const space = {
      originMm: { x: 0, y: 0, z: 0 },
      innerMm: { l: 400, w: 600, h: 400 },
      maxPayloadG: 1_000_000,
      profileId: "yaw-only-space",
    };
    const result = runPacking({ lines: [line], space, settings, method: "greedy" });

    expect(result.placed).toBe(1);
    expect(result.placements[0]).toMatchObject({ lengthMm: 400, widthMm: 600, heightMm: 400, orientationId: "WLH" });
    expect(verifyPlacementPlan({ placements: result.placements, lines: [line], space, settings }).ok).toBe(true);
  });

  it("does not stack different groups when group separation is enabled", () => {
    const first = createEmptyCargoLine("group-a");
    Object.assign(first, { lengthMm: 600, widthMm: 600, heightMm: 600, quantity: 1, groupId: "A" });
    const second = createEmptyCargoLine("group-b");
    Object.assign(second, { lengthMm: 600, widthMm: 600, heightMm: 600, quantity: 1, groupId: "B" });
    const settings = PlanSettingsSchema.parse({ globalRules: { keepGroupsSeparate: true } });
    const space = {
      originMm: { x: 0, y: 0, z: 0 },
      innerMm: { l: 600, w: 600, h: 1200 },
      maxPayloadG: 20_000_000,
      profileId: "test-stack-only-space",
    };
    const result = runPacking({ lines: [first, second], space, settings, method: "greedy" });
    expect(result.placed).toBe(1);
    expect(result.unplaced).toBe(1);
    expect(result.placements).toHaveLength(1);
    expect(verifyPlacementPlan({ placements: result.placements, lines: [first, second], space, settings }).ok).toBe(true);
  });

  it("does not add cargo above a weight-limited base when an existing load has unknown mass", () => {
    const base = createEmptyCargoLine("limited-base");
    Object.assign(base, { lengthMm: 1200, widthMm: 600, heightMm: 400, quantity: 1 });
    base.permissions.maxStackKg = 10;
    const unknown = createEmptyCargoLine("unknown-load");
    Object.assign(unknown, { lengthMm: 600, widthMm: 600, heightMm: 400, quantity: 1 });
    const candidate = createEmptyCargoLine("new-load");
    Object.assign(candidate, { lengthMm: 600, widthMm: 600, heightMm: 400, quantity: 1, unitWeightG: 8_000 });
    const placements = [
      { lineId: base.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 1200, widthMm: 600, heightMm: 400, orientationId: "LWH", placementOrder: 0 },
      { lineId: unknown.lineId, instanceIndex: 0, xMm: 0, yMm: 400, zMm: 0, lengthMm: 600, widthMm: 600, heightMm: 400, orientationId: "LWH", placementOrder: 1 },
    ];
    const boxes = placements.map((placement) => ({
      x: placement.xMm, y: placement.yMm, z: placement.zMm,
      l: placement.lengthMm, w: placement.widthMm, h: placement.heightMm,
    }));
    const candidateBox = { x: 600, y: 400, z: 0, l: 600, w: 600, h: 400 };

    expect(canPlaceBox(candidateBox, boxes, placements, candidate, PlanSettingsSchema.parse({}), {
      lineByPlacementIndex: new Map([[0, base], [1, unknown]]),
    })).toBe(false);
    const uncheckedPlan = verifyPlacementPlan({
      placements: [...placements, {
        lineId: candidate.lineId, instanceIndex: 0, xMm: 600, yMm: 400, zMm: 0,
        lengthMm: 600, widthMm: 600, heightMm: 400, orientationId: "LWH", placementOrder: 2,
        weightG: candidate.unitWeightG,
      }],
      lines: [base, unknown, candidate],
      space: { originMm: { x: 0, y: 0, z: 0 }, innerMm: { l: 1200, w: 600, h: 1200 }, maxPayloadG: 50_000, profileId: "stack-check" },
      settings: PlanSettingsSchema.parse({}),
    });
    expect(uncheckedPlan.violations.some((violation) => violation.code === "STACK_WEIGHT_UNASSESSED")).toBe(true);
  });

  it("marks unplaced cargo when a search exhausts its time budget", () => {
    const line = createEmptyCargoLine("budget-limited");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 55 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "deeper_search", budgetMs: 1 }, false, profile);

    expect(result.unplaced).toBeGreaterThan(0);
    expect(result.warnings.some((warning) => warning.code === "SEARCH_BUDGET_EXHAUSTED")).toBe(true);
  });

  it("does not place cargo when equipment restrictions exceed profile bounds", () => {
    const line = createEmptyCargoLine("door-boundary");
    line.lengthMm = 600;
    line.widthMm = 400;
    line.heightMm = 400;
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({ equipmentOverrides: { doorClearWidthMm: profile.innerMm.w + 1 } });
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "greedy" }, false, profile);
    expect(result.placed).toBe(0);
    expect(result.unplaced).toBe(1);
    expect(result.warnings.some((warning) => warning.code === "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS")).toBe(true);
  });

  it("does not report cargo placed when no allowed orientation fits the declared door", () => {
    const line = createEmptyCargoLine("door-incompatible");
    Object.assign(line, { lengthMm: 600, widthMm: 700, heightMm: 500, quantity: 1 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({
      equipmentOverrides: { doorClearWidthMm: 500, doorClearHeightMm: 600 },
    });
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "greedy" }, false, profile);

    expect(result.placed).toBe(0);
    expect(result.unplaced).toBe(1);
    expect(result.warnings.some((warning) => warning.code === "DOOR_CARGO_NO_ORIENTATION_FITS" && warning.severity === "error")).toBe(true);
  });

  it("enforces a declared door width or height even when the other dimension is unknown", () => {
    const line = createEmptyCargoLine("partial-door-restriction");
    Object.assign(line, { lengthMm: 600, widthMm: 700, heightMm: 400, quantity: 1 });
    const profile = getProfileById("20DC")!;
    for (const equipmentOverrides of [{ doorClearWidthMm: 500 }, { doorClearHeightMm: 300 }]) {
      const settings = PlanSettingsSchema.parse({ equipmentOverrides });
      const space = buildEffectiveSpace(profile, settings, "20DC");
      const result = runPacking({ lines: [line], space, settings, method: "greedy" }, false, profile);
      expect(result.placed).toBe(0);
      expect(result.warnings.some((warning) => warning.code === "DOOR_CARGO_NO_ORIENTATION_FITS")).toBe(true);
    }
  });

  it("chooses only door-compatible orientations when more than one cargo orientation is allowed", () => {
    const line = createEmptyCargoLine("door-orientation-choice");
    Object.assign(line, { lengthMm: 800, widthMm: 600, heightMm: 400, quantity: 1 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({ equipmentOverrides: { doorClearWidthMm: 650, doorClearHeightMm: 2300 } });
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "greedy" }, false, profile);

    expect(result.placed).toBe(1);
    expect(result.placements[0]!.widthMm).toBeLessThanOrEqual(650);
    expect(verifyPlacementPlan({ placements: result.placements, lines: [line], space, settings }).ok).toBe(true);
  });

  it("leaves CoG and axle assessment unavailable when cargo weight is unknown", () => {
    const line = createEmptyCargoLine("unknown-mass");
    Object.assign(line, { lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({ equipmentOverrides: { axleModel: {
      frontXMm: 0, rearXMm: profile.innerMm.l,
      frontBaseLoadG: 0, rearBaseLoadG: 0,
      frontLimitG: 30_000_000, rearLimitG: 30_000_000,
    } } });
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "greedy" }, false, profile);

    expect(result.placed).toBe(1);
    expect(result.placements[0]?.weightG).toBeUndefined();
    expect(result.metrics.cogMm).toBeUndefined();
    expect(result.metrics.axleLoads).toBeUndefined();
    expect(result.warnings.some((warning) => warning.code === "AXLE_MODEL_REQUIRED")).toBe(true);
  });

  it("uses diagonal tangent origins to nest round cargo", () => {
    const line = createEmptyCargoLine("round-drum");
    Object.assign(line, { shape: "cylinder", diameterMm: 1000, lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 2 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({
      lines: [line], space, settings, method: "greedy",
      blockedVolumes: [
        { xMm: 0, yMm: 0, zMm: 1000, lengthMm: 100, widthMm: 100, heightMm: 1000 },
        { xMm: 1000, yMm: 0, zMm: 0, lengthMm: 100, widthMm: 100, heightMm: 1000 },
      ],
    }, false, profile);

    expect(result.placed).toBe(2);
    expect(result.placements[1].xMm).toBeCloseTo(500 + 1001 / Math.sqrt(2) - 500, 5);
    expect(result.placements[1].zMm).toBeCloseTo(500 + 1001 / Math.sqrt(2) - 500, 5);
  });

  it("uses hexagonal tangent origins to fit round cargo between adjacent drums", () => {
    const drums = createEmptyCargoLine("hex-drums");
    Object.assign(drums, { shape: "cylinder", diameterMm: 1000, lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 3 });
    const settings = PlanSettingsSchema.parse({});
    const space = {
      originMm: { x: 0, y: 0, z: 0 },
      innerMm: { l: 2000, w: 1900, h: 1000 },
      maxPayloadG: 20_000_000,
      profileId: "custom",
    };
    const result = runPacking({ lines: [drums], space, settings, method: "greedy" }, false);

    expect(result.placed).toBe(3);
    expect(result.placements).toHaveLength(3);
    const verified = verifyPlacementPlan({ placements: result.placements, lines: [drums], space, settings });
    expect(verified.ok).toBe(true);
  });

  it("finds a cylinder tangent to a box corner when edge positions are blocked", () => {
    const box = createEmptyCargoLine("square-crate");
    Object.assign(box, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1, permissions: { ...box.permissions, stackable: false } });
    const cylinder = createEmptyCargoLine("round-drum");
    Object.assign(cylinder, { shape: "cylinder", diameterMm: 1000, lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({
      lines: [box, cylinder], space, settings, method: "greedy",
      blockedVolumes: [
        { xMm: 0, yMm: 0, zMm: 1000, lengthMm: 100, widthMm: 100, heightMm: 1000 },
        { xMm: 1000, yMm: 0, zMm: 0, lengthMm: 100, widthMm: 100, heightMm: 1000 },
      ],
    }, false, profile);

    const roundPlacement = result.placements.find((placement) => placement.lineId === cylinder.lineId)!;
    expect(result.placed).toBe(2);
    expect(roundPlacement.xMm).toBeCloseTo(1000 + 501 / Math.sqrt(2) - 500, 5);
    expect(roundPlacement.zMm).toBeCloseTo(1000 + 501 / Math.sqrt(2) - 500, 5);
  });

  it("Easy Loading prefers floor placements closer to the loading doors", () => {
    const line = createEmptyCargoLine("easy-load");
    line.lengthMm = 1000;
    line.widthMm = 1000;
    line.heightMm = 1000;
    line.quantity = 2;
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const base = { lines: [line], space, settings };
    const regular = runPacking({ ...base, method: "greedy" }, false, profile);
    const easy = runPacking({ ...base, method: "easy_loading" }, false, profile);

    expect(easy.placed).toBe(2);
    expect(Math.max(...easy.placements.map((placement) => placement.xMm))).toBeGreaterThan(
      Math.max(...regular.placements.map((placement) => placement.xMm)),
    );
    expect(easy.placements.every((placement) => placement.yMm === 0)).toBe(true);
  });

  it("Stability First reduces the known cargo center-of-mass offset", () => {
    const heavy = createEmptyCargoLine("heavy");
    heavy.lengthMm = 2000;
    heavy.widthMm = 1000;
    heavy.heightMm = 1000;
    heavy.unitWeightG = 900_000;
    const light = { ...heavy, lineId: "light", unitWeightG: 100_000 };
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const base = { lines: [heavy, light], space, settings };
    const regular = runPacking({ ...base, method: "greedy" }, false, profile);
    const stable = runPacking({ ...base, method: "stability_first" }, false, profile);
    const offset = (placements: typeof regular.placements) => {
      const mass = placements.reduce((sum, p) => sum + (p.weightG ?? 0), 0);
      const centerX = placements.reduce((sum, p) => sum + (p.xMm + p.lengthMm / 2) * (p.weightG ?? 0), 0) / mass;
      const centerZ = placements.reduce((sum, p) => sum + (p.zMm + p.widthMm / 2) * (p.weightG ?? 0), 0) / mass;
      return Math.hypot(centerX - space.innerMm.l / 2, centerZ - space.innerMm.w / 2);
    };

    expect(stable.placed).toBe(2);
    expect(offset(stable.placements)).toBeLessThan(offset(regular.placements));
  });

  it("Best Balance selects the more centered static candidate when weights are known", () => {
    const heavy = createEmptyCargoLine("balance-heavy");
    Object.assign(heavy, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, unitWeightG: 900_000, quantity: 1 });
    const light = { ...heavy, lineId: "balance-light", unitWeightG: 100_000 };
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const placements = (heavyX: number, lightX: number) => [
      { lineId: heavy.lineId, instanceIndex: 0, xMm: heavyX, yMm: 0, zMm: 0, lengthMm: 1000, widthMm: 1000, heightMm: 1000, orientationId: "xyz", placementOrder: 0 },
      { lineId: light.lineId, instanceIndex: 0, xMm: lightX, yMm: 0, zMm: 0, lengthMm: 1000, widthMm: 1000, heightMm: 1000, orientationId: "xyz", placementOrder: 1 },
    ];
    const offCenter = { placements: placements(0, 1000), placed: 2, requested: 2, weightG: 1_000_000, volumeMm3: 2_000_000_000 };
    const centered = { placements: placements(2000, 0), placed: 2, requested: 2, weightG: 1_000_000, volumeMm3: 1_900_000_000 };
    const selected = selectPackingCandidate([
      { pack: offCenter, method: "max_volume" },
      { pack: centered, method: "best_balance" },
    ], "best_balance", [heavy, light], space);
    expect(selected.pack).toBe(centered);
  });

  it("Route First puts later stops deeper than earlier stops in the same lane", () => {
    const earlier = createEmptyCargoLine("stop-1");
    Object.assign(earlier, { lengthMm: 1000, widthMm: 2200, heightMm: 1000, stopOrder: 1 });
    const later = { ...earlier, lineId: "stop-2", stopOrder: 2 };
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking(
      { lines: [earlier, later], space, settings, method: "route_first" },
      false,
      profile,
    );
    const byStop = new Map(result.placements.map((placement) => [placement.lineId, placement]));

    expect(result.placed).toBe(2);
    expect(byStop.get("stop-2")!.xMm).toBeLessThan(byStop.get("stop-1")!.xMm);
    expect(dropOffOrderWarnings([earlier, later], result.placements, profile)).toHaveLength(0);
  });

  it("warns about a blocked earlier stop even when strict stop sorting is off", () => {
    const earlier = createEmptyCargoLine("earlier-stop");
    Object.assign(earlier, { lengthMm: 1000, widthMm: 2200, heightMm: 1000, stopOrder: 1 });
    const later = { ...earlier, lineId: "later-stop", stopOrder: 2 };
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({ globalRules: { strictStopOrder: false } });
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [earlier, later], space, settings, method: "greedy" }, false, profile);

    expect(result.warnings.some((warning) => warning.code === "DROP_OFF_ORDER_BLOCKED" && warning.lineId === earlier.lineId)).toBe(true);
  });

  it("drop-off warnings only flag a later stop blocking an earlier stop in the same lane and load space", () => {
    const earlier = createEmptyCargoLine("earlier");
    Object.assign(earlier, { lengthMm: 1000, widthMm: 400, heightMm: 1000, stopOrder: 1 });
    const later = { ...earlier, lineId: "later", stopOrder: 2 };
    const profile = getProfileById("20DC")!;
    const placement = (lineId: string, xMm: number, zMm = 0, containerIndex = 0) => ({
      lineId, instanceIndex: 0, xMm, yMm: 0, zMm,
      lengthMm: 1000, widthMm: 400, heightMm: 1000,
      orientationId: "LWH", placementOrder: lineId === "earlier" ? 0 : 1, containerIndex,
    });

    const blocked = dropOffOrderWarnings([earlier, later], [placement("earlier", 0), placement("later", 1000)], profile);
    const stackedBlock = dropOffOrderWarnings([earlier, later], [
      placement("earlier", 0),
      { ...placement("later", 0), yMm: 1000 },
    ], profile);
    const clearOrder = dropOffOrderWarnings([earlier, later], [placement("later", 0), placement("earlier", 1000)], profile);
    const separateLane = dropOffOrderWarnings([earlier, later], [placement("earlier", 0), placement("later", 1000, 500)], profile);
    const separateSpaces = dropOffOrderWarnings([earlier, later], [placement("earlier", 0, 0, 0), placement("later", 1000, 0, 1)], profile);
    const unsupportedMode = dropOffOrderWarnings([earlier, later], [placement("earlier", 0), placement("later", 1000)], { ...profile, category: "rail" });

    expect(blocked.map((warning) => warning.code)).toEqual(["DROP_OFF_ORDER_BLOCKED"]);
    expect(stackedBlock.map((warning) => warning.code)).toEqual(["DROP_OFF_ORDER_BLOCKED"]);
    expect(stackedBlock[0]?.message).toContain("stacked over");
    expect(clearOrder).toEqual([]);
    expect(separateLane).toEqual([]);
    expect(separateSpaces).toEqual([]);
    expect(unsupportedMode).toEqual([]);
  });

  it("sequence candidate score includes both unloading order and loading door access conflicts", () => {
    const earlierStop = createEmptyCargoLine("stop-1");
    Object.assign(earlierStop, { lengthMm: 1000, widthMm: 400, heightMm: 1000, stopOrder: 1 });
    const laterStop = { ...earlierStop, lineId: "stop-2", stopOrder: 2 };
    const profile = getProfileById("20DC")!;
    const placements = [
      { lineId: laterStop.lineId, instanceIndex: 0, xMm: 1000, yMm: 0, zMm: 0, lengthMm: 1000, widthMm: 400, heightMm: 1000, orientationId: "LWH", placementOrder: 0 },
      { lineId: earlierStop.lineId, instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 1000, widthMm: 400, heightMm: 1000, orientationId: "LWH", placementOrder: 1 },
    ];

    expect(dropOffOrderWarnings([earlierStop, laterStop], placements, profile)).toHaveLength(1);
    expect(loadingAccessWarnings([earlierStop, laterStop], placements, profile)).toHaveLength(1);
    expect(sequenceConflictCount([earlierStop, laterStop], placements, profile)).toBe(2);
    expect(sequenceConflictCount([earlierStop, laterStop], placements, { ...profile, category: "rail" })).toBe(0);
  });

  it("loading warnings flag later cargo blocked by an earlier placement from rear doors", () => {
    const first = createEmptyCargoLine("first-loaded");
    Object.assign(first, { lengthMm: 1000, widthMm: 400, heightMm: 1000 });
    const later = { ...first, lineId: "loaded-later" };
    const profile = getProfileById("20DC")!;
    const placement = (lineId: string, xMm: number, zMm = 0, containerIndex = 0) => ({
      lineId, instanceIndex: 0, xMm, yMm: 0, zMm,
      lengthMm: 1000, widthMm: 400, heightMm: 1000,
      orientationId: "LWH", placementOrder: lineId === "first-loaded" ? 0 : 1, containerIndex,
    });

    const blocked = loadingAccessWarnings([first, later], [placement("first-loaded", 1000), placement("loaded-later", 0)], profile);
    const accessible = loadingAccessWarnings([first, later], [placement("first-loaded", 0), placement("loaded-later", 1000)], profile);
    const separateLane = loadingAccessWarnings([first, later], [placement("first-loaded", 1000), placement("loaded-later", 0, 500)], profile);
    const endsBeforeCorridor = loadingAccessWarnings(
      [first, later],
      [
        { ...placement("first-loaded", 900), lengthMm: 100 },
        placement("loaded-later", 0),
      ],
      profile,
    );
    const separateSpaces = loadingAccessWarnings([first, later], [placement("first-loaded", 1000), placement("loaded-later", 0, 0, 1)], profile);
    const unsupportedMode = loadingAccessWarnings([first, later], [placement("first-loaded", 1000), placement("loaded-later", 0)], { ...profile, category: "rail" });

    expect(blocked.map((warning) => [warning.code, warning.lineId])).toEqual([["LOADING_ACCESS_BLOCKED", later.lineId]]);
    expect(accessible).toEqual([]);
    expect(separateLane).toEqual([]);
    expect(endsBeforeCorridor).toEqual([]);
    expect(separateSpaces).toEqual([]);
    expect(unsupportedMode).toEqual([]);
  });

  it("Layer Build completes a connected floor layer before stacking units", () => {
    const line = createEmptyCargoLine("layer-cargo");
    Object.assign(line, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 4 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "layer_build" }, false, profile);

    expect(result.placed).toBe(4);
    expect(result.placements.every((placement) => placement.yMm === 0)).toBe(true);
    for (const placement of result.placements) {
      const hasFloorNeighbor = result.placements.some((other) => {
        if (other === placement) return false;
        const overlapX = placement.xMm < other.xMm + other.lengthMm && placement.xMm + placement.lengthMm > other.xMm;
        const overlapZ = placement.zMm < other.zMm + other.widthMm && placement.zMm + placement.widthMm > other.zMm;
        const touchesX = placement.xMm + placement.lengthMm === other.xMm || other.xMm + other.lengthMm === placement.xMm;
        const touchesZ = placement.zMm + placement.widthMm === other.zMm || other.zMm + other.widthMm === placement.zMm;
        return (touchesX && overlapZ) || (touchesZ && overlapX);
      });
      expect(hasFloorNeighbor).toBe(true);
    }
  });

  it("bounds Equal Quantity FCL expanded items and reports the actual per-row ceiling", () => {
    const first = createEmptyCargoLine("fcl-a");
    Object.assign(first, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1 });
    const second = { ...first, lineId: "fcl-b" };
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = findEqualQuantityFcl([first, second], space, settings, 3, [], profile);

    expect(result.qty).toBe(3);
    expect(result.searchCeiling).toBe(3);
    expect(result.limitReached).toBe(true);
    expect(equalFclSearchCeiling(1000)).toBe(5);
  });

  it("uses a finite default search deadline when the supplied budget is not numeric", () => {
    const line = createEmptyCargoLine("fcl-invalid-budget");
    Object.assign(line, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1 });
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = findEqualQuantityFcl([line], space, settings, 1, [], profile, Number.NaN);

    expect(result.qty).toBe(1);
    expect(result.budgetExhausted).toBe(false);
  });

  it("does not silently ignore negative-quantity rows in Equal Quantity FCL", () => {
    const valid = createEmptyCargoLine("fcl-valid");
    Object.assign(valid, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1 });
    const invalid = { ...valid, lineId: "fcl-invalid", quantity: -1 };
    const intentionallyEmpty = createEmptyCargoLine("fcl-empty");
    intentionallyEmpty.quantity = 0;
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = findEqualQuantityFcl([valid, invalid, intentionallyEmpty], space, settings, 10, [], profile);

    expect(result.qty).toBe(0);
    expect(result.activeRows).toBe(2);
    expect(result.result.requested).toBe(2);
    expect(result.result.placed).toBe(0);
  });

  it("reports an exhausted Equal Quantity FCL search without treating it as a maximum", () => {
    const template = createEmptyCargoLine("fcl-budget");
    Object.assign(template, { lengthMm: 1000, widthMm: 1000, heightMm: 1000, quantity: 1 });
    const lines = Array.from({ length: 80 }, (_, index) => ({ ...template, lineId: `fcl-budget-${index}` }));
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = findEqualQuantityFcl(lines, space, settings, 100, [], profile, 1);

    expect(result.budgetExhausted).toBe(true);
    expect(result.limitReached).toBe(false);
    expect(result.qty).toBe(0);
  });
});
