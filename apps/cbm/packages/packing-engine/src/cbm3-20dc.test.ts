import { describe, expect, it } from "vitest";
import { getProfileById } from "@cbm/catalog";
import { createEmptyCargoLine, PlanSettingsSchema } from "@cbm/domain";
import { verifyPlacementPlan } from "@cbm/plan-verifier";
import { buildEffectiveSpace, runPacking } from "./index";
import { cbm3TwentyDc55Lines, cbm3TwentyDcPlanSettings } from "./__fixtures__/cbm3-20dc-55";

describe("CBM3 regression 20DC 55 items", () => {
  it("reports placement with horizontal-only rotation (honest regression)", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, cbm3TwentyDcPlanSettings, "20DC");
    const lines = cbm3TwentyDc55Lines();
    const result = runPacking(
      {
        lines,
        space,
        settings: cbm3TwentyDcPlanSettings,
        method: "max_volume",
        budgetMs: 5000,
      },
      false,
      profile,
    );
    expect(result.requested).toBe(55);
    // The captured CBM3 baseline places all 55 units under these permissions.
    expect(result.placed).toBe(55);
    expect(result.unplaced).toBe(0);
    const verified = verifyPlacementPlan({
      placements: result.placements,
      lines,
      space,
      settings: cbm3TwentyDcPlanSettings,
    });
    expect(verified.ok).toBe(true);
  }, 30_000);
});

describe("CBM3 documented equal-volume geometry cases", () => {
  const methods = ["max_volume", "best_balance"] as const;

  function makeLine(id: string, dims: [number, number, number], quantity: number, weightG: number) {
    const line = createEmptyCargoLine(id);
    Object.assign(line, {
      lengthMm: dims[0], widthMm: dims[1], heightMm: dims[2], quantity, unitWeightG: weightG,
      permissions: { ...line.permissions, rotation: "horizontal_only", stackable: true },
    });
    return line;
  }

  it("places the entered 100-carton order in each documented dry container profile", () => {
    for (const profileId of ["20DC", "40DC", "40HC"]) {
      const profile = getProfileById(profileId)!;
      const lines = [makeLine("C100", [600, 400, 400], 100, 12_000)];
      const settings = PlanSettingsSchema.parse({});
      const space = buildEffectiveSpace(profile, settings, profileId);
      for (const method of methods) {
        const result = runPacking({ lines, space, settings, method, budgetMs: 2_000 }, false, profile);
        expect(result.placed, `${method} ${profileId}`).toBe(100);
        expect(result.unplaced, `${method} ${profileId}`).toBe(0);
        expect(verifyPlacementPlan({ placements: result.placements, lines, space, settings }).ok).toBe(true);
      }
    }
  }, 15_000);

  it("keeps upright 250 cm units unplaced in dry profiles and places them in 40HC", () => {
    for (const profileId of ["20DC", "40DC", "40HC"]) {
      const profile = getProfileById(profileId)!;
      const lines = [makeLine("T10", [800, 480, 2500], 10, 120_000)];
      const settings = PlanSettingsSchema.parse({});
      const space = buildEffectiveSpace(profile, settings, profileId);
      const expectedPlaced = profileId === "40HC" ? 10 : 0;
      for (const method of methods) {
        const result = runPacking({ lines, space, settings, method, budgetMs: 2_000 }, false, profile);
        expect(result.placed, `${method} ${profileId}`).toBe(expectedPlaced);
        expect(result.unplaced, `${method} ${profileId}`).toBe(10 - expectedPlaced);
        expect(verifyPlacementPlan({ placements: result.placements, lines, space, settings }).ok).toBe(true);
      }
    }
  }, 15_000);
});
