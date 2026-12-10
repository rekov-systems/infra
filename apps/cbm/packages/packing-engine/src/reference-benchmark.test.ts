import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getProfileById } from "@cbm/catalog";
import { createEmptyCargoLine, PlanSettingsSchema, type CargoLine, type PlanSettings } from "@cbm/domain";
import { verifyPlacementPlan } from "@cbm/plan-verifier";
import { buildEffectiveSpace, runPacking } from "./index";

const dir = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__/reference");

interface RefCase {
  caseId: string;
  profileId: string;
  method: string;
  lines: CargoLine[];
  settings?: PlanSettings;
  cbm3?: { placed?: number | null };
}

function loadCases(): RefCase[] {
  return readdirSync(dir)
    .filter((f) => f.startsWith("REF-") && f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as RefCase);
}

describe("reference benchmark", () => {
  it("packs every reference case with verifier clean", () => {
    for (const c of loadCases()) {
      const profile = getProfileById(c.profileId);
      if (!profile) continue;
      const settings = c.settings ? PlanSettingsSchema.parse(c.settings) : PlanSettingsSchema.parse({});
      const space = buildEffectiveSpace(profile, settings, c.profileId);
      const result = runPacking(
        {
          lines: c.lines,
          space,
          settings: { ...settings, packingMethod: c.method as PlanSettings["packingMethod"] },
          method: c.method as import("@cbm/domain").PackingMethod,
          budgetMs: 3000,
        },
        false,
        profile,
      );
      const verified = verifyPlacementPlan({
        placements: result.placements,
        lines: c.lines,
        space,
        settings,
      });
      expect(verified.ok).toBe(true);
      if (c.cbm3?.placed != null) {
        expect(result.placed, `${c.caseId} (${c.method}) placed-count parity`).toBe(c.cbm3.placed);
        expect(result.unplaced, `${c.caseId} (${c.method}) unplaced-count parity`).toBe(
          c.cbm3.unplaced ?? result.requested - c.cbm3.placed,
        );
      }
    }
  }, 15_000);

  it("Max Volume v2 does not place fewer units than Max Volume across reference loads", () => {
    for (const c of loadCases()) {
      const profile = getProfileById(c.profileId);
      if (!profile) continue;
      const settings = c.settings ? PlanSettingsSchema.parse(c.settings) : PlanSettingsSchema.parse({});
      const space = buildEffectiveSpace(profile, settings, c.profileId);
      const input = { lines: c.lines, space, settings, budgetMs: 3_000 };
      const baseline = runPacking({ ...input, method: "max_volume" }, false, profile);
      const v2 = runPacking({ ...input, method: "max_volume_v2", seed: 23 }, false, profile);
      expect(v2.placed, `${c.caseId}: Max Volume v2 vs Max Volume`).toBeGreaterThanOrEqual(baseline.placed);
    }
  }, 60_000);

  it("sequence-feasible search prioritizes stops and avoids known lane conflicts", () => {
    const c = loadCases().find((entry) => entry.caseId === "REF-005")!;
    const profile = getProfileById(c.profileId)!;
    const settings = PlanSettingsSchema.parse(c.settings);
    const space = buildEffectiveSpace(profile, settings, c.profileId);
    const result = runPacking({
      lines: c.lines,
      space,
      settings: { ...settings, packingMethod: "sequence_feasible" },
      method: "sequence_feasible",
      budgetMs: 1000,
    }, false, profile);
    expect(result.methodUsed).toBe("sequence_feasible");
    expect(result.placed).toBeGreaterThan(0);
    expect(result.warnings.some((warning) => warning.code === "DROP_OFF_ORDER_BLOCKED")).toBe(false);
  });

  it("does not fabricate axle loads without an axle model", () => {
    const c = loadCases().find((entry) => entry.caseId === "REF-038")!;
    const profile = getProfileById(c.profileId)!;
    const settings = PlanSettingsSchema.parse(c.settings);
    const space = buildEffectiveSpace(profile, settings, c.profileId);
    const result = runPacking({
      lines: c.lines,
      space,
      settings: { ...settings, packingMethod: "axle_aware" },
      method: "axle_aware",
      budgetMs: 1000,
    }, profile.flags.supportsAxleCards, profile);
    expect(result.metrics.axleLoads).toBeUndefined();
    expect(result.methodUsed).toBe("max_volume");
    expect(result.warnings.some((warning) => warning.code === "AXLE_MODEL_REQUIRED")).toBe(true);
  });

  it("calculates static axle reactions only inside the configured support span", () => {
    const c = loadCases().find((entry) => entry.caseId === "REF-038")!;
    const profile = getProfileById(c.profileId)!;
    const parsed = PlanSettingsSchema.parse(c.settings);
    const settings = PlanSettingsSchema.parse({
      ...parsed,
      equipmentOverrides: {
        ...parsed.equipmentOverrides,
        axleModel: {
          frontXMm: 0, rearXMm: profile.innerMm.l,
          frontBaseLoadG: 100_000, rearBaseLoadG: 100_000,
          frontLimitG: 20_000_000, rearLimitG: 20_000_000,
        },
      },
    });
    const space = buildEffectiveSpace(profile, settings, c.profileId);
    const result = runPacking({
      lines: c.lines.map((line) => ({ ...line, unitWeightG: line.unitWeightG ?? 100_000 })),
      space, settings: { ...settings, packingMethod: "axle_aware" }, method: "axle_aware", budgetMs: 1000,
    }, profile.flags.supportsAxleCards, profile);
    expect(result.methodUsed).toBe("axle_aware");
    expect(result.metrics.axleLoads).toHaveLength(2);
    expect(result.metrics.axleLoads?.every((load) => Number.isFinite(load.loadKg))).toBe(true);
    expect(result.warnings.some((warning) => warning.code === "AXLE_SUPPORT_SPAN_EXCEEDED")).toBe(false);
  });

  it("bounds axle-aware candidate search by its requested time budget", () => {
    const profile = getProfileById("20DC")!;
    const line = createEmptyCargoLine("axle-budget");
    Object.assign(line, { quantity: 5_000, lengthMm: 600, widthMm: 400, heightMm: 400, unitWeightG: 10_000 });
    const settings = PlanSettingsSchema.parse({
      equipmentOverrides: { axleModel: {
        frontXMm: 0, rearXMm: profile.innerMm.l,
        frontBaseLoadG: 0, rearBaseLoadG: 0,
        frontLimitG: 30_000_000, rearLimitG: 30_000_000,
      } },
    });
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "axle_aware", budgetMs: 1 }, false, profile);

    expect(result.requested).toBe(5_000);
    expect(result.unplaced).toBeGreaterThan(0);
    expect(result.methodUsed).toBe("axle_aware");
    expect(result.warnings.some((warning) => warning.code === "SEARCH_BUDGET_EXHAUSTED")).toBe(true);
  });

  it("bounds Layer Build without an unbudgeted greedy baseline", () => {
    const profile = getProfileById("20DC")!;
    const line = createEmptyCargoLine("layer-budget");
    Object.assign(line, { quantity: 5_000, lengthMm: 600, widthMm: 400, heightMm: 400, unitWeightG: 10_000 });
    const settings = PlanSettingsSchema.parse({});
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runPacking({ lines: [line], space, settings, method: "layer_build", budgetMs: 1 }, false, profile);

    expect(result.requested).toBe(5_000);
    expect(result.unplaced).toBeGreaterThan(0);
    expect(result.methodUsed).toBe("layer_build");
    expect(result.warnings.some((warning) => warning.code === "SEARCH_BUDGET_EXHAUSTED")).toBe(true);
  });

  it.each(["greedy", "easy_loading", "stability_first", "route_first"] as const)(
    "bounds %s placement by the requested search budget",
    (method) => {
      const profile = getProfileById("20DC")!;
      const line = createEmptyCargoLine(`budget-${method}`);
      Object.assign(line, { quantity: 5_000, lengthMm: 600, widthMm: 400, heightMm: 400, unitWeightG: 10_000 });
      const settings = PlanSettingsSchema.parse({});
      const space = buildEffectiveSpace(profile, settings, "20DC");
      const result = runPacking({ lines: [line], space, settings, method, budgetMs: 1 }, false, profile);

      expect(result.requested).toBe(5_000);
      expect(result.unplaced).toBeGreaterThan(0);
      expect(result.methodUsed).toBe(method);
      expect(result.warnings.some((warning) => warning.code === "SEARCH_BUDGET_EXHAUSTED")).toBe(true);
    },
  );
});
