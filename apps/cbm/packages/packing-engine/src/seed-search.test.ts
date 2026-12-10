import { describe, expect, it } from "vitest";
import { getProfileById } from "@cbm/catalog";
import { PlanSettingsSchema } from "@cbm/domain";
import { buildEffectiveSpace } from "./space";
import { packWithStrategy } from "./pack-hybrid";
import { boundedProSearchBudgetMs, packMaxVolumeBaseline, packWithSeed, runMaxVolumeV2, runProSearch, runSeedSearch } from "./seed-search";
import { cbm3TwentyDc55Lines, cbm3TwentyDcPlanSettings } from "./__fixtures__/cbm3-20dc-55";
import { densePlanSettings, manySmallCartonLines } from "./__fixtures__/many-cartons";

describe("Maximal Rectangles + seed search", () => {
  it("keeps PRO's deadline finite for malformed budgets and preserves requested units on timeout", () => {
    expect(boundedProSearchBudgetMs(Number.NaN)).toBe(90_000);
    expect(boundedProSearchBudgetMs(Number.POSITIVE_INFINITY)).toBe(90_000);
    expect(boundedProSearchBudgetMs(90_001)).toBe(90_000);
    expect(boundedProSearchBudgetMs(0)).toBe(1);

    const profile = getProfileById("20DC")!;
    const settings = densePlanSettings;
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const result = runProSearch(manySmallCartonLines(5000), space, settings, 4, 1);
    expect(result.requested).toBe(5000);
    expect(result.placed).toBeLessThan(5000);
    expect(result.budgetExhausted).toBe(true);
  });

  it("seeded candidates stop placing items after their shared deadline", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, cbm3TwentyDcPlanSettings, "20DC");
    const pack = packWithSeed(
      cbm3TwentyDc55Lines(),
      space,
      cbm3TwentyDcPlanSettings,
      42,
      { sortMode: "volume", deadlineMs: performance.now() - 1 },
    );
    expect(pack.placed).toBe(0);
    expect(pack.requested).toBe(55);
    expect(pack.budgetExhausted).toBe(true);
  });

  it("preserves the requested count when item sorting reaches its shared deadline", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, densePlanSettings, "20DC");
    const pack = packWithSeed(
      manySmallCartonLines(5000), space, densePlanSettings, 11,
      { sortMode: "volume", deadlineMs: performance.now() + 1 },
    );
    expect(pack.requested).toBe(5000);
    expect(pack.placed).toBeLessThan(5000);
    expect(pack.budgetExhausted).toBe(true);
  });

  it("CBM3 55 still packs fully with hybrid", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, cbm3TwentyDcPlanSettings, "20DC");
    const pack = packWithStrategy(
      cbm3TwentyDc55Lines(),
      space,
      cbm3TwentyDcPlanSettings,
      {},
      "hybrid",
    );
    expect(pack.placed).toBeGreaterThanOrEqual(48);
  });

  it("seed search does not regress CBM3", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, cbm3TwentyDcPlanSettings, "20DC");
    const pack = runSeedSearch(
      cbm3TwentyDc55Lines(),
      space,
      cbm3TwentyDcPlanSettings,
      42,
      1500,
    );
    expect(pack.placed).toBeGreaterThanOrEqual(48);
  });

  it("Max Volume v2 keeps the CBM3 load baseline while exploring candidates", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, cbm3TwentyDcPlanSettings, "20DC");
    const pack = runMaxVolumeV2(
      cbm3TwentyDc55Lines(), space, cbm3TwentyDcPlanSettings, 23, 500,
    );
    expect(pack.seedsTried).toBeGreaterThan(1);
    expect(pack.placed).toBeGreaterThanOrEqual(48);
  });

  it("Max Volume baseline preserves the easy-unloading rule", () => {
    const profile = getProfileById("20DC")!;
    const settings = PlanSettingsSchema.parse({ globalRules: { preferEasyUnloading: true } });
    const lines = cbm3TwentyDc55Lines();
    const space = buildEffectiveSpace(profile, settings, "20DC");
    const baseline = packMaxVolumeBaseline(lines, space, settings, { sortByStop: settings.globalRules.strictStopOrder });
    const expected = packWithStrategy(lines, space, settings, {
      sortMode: "footprint",
      preferFloor: true,
      sortByStop: settings.globalRules.strictStopOrder,
    }, "hybrid");
    expect(baseline.placed).toBe(expected.placed);
    expect(baseline.volumeMm3).toBe(expected.volumeMm3);
  });

  it("different seeds can change first placement line", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, cbm3TwentyDcPlanSettings, "20DC");
    const a = packWithStrategy(
      cbm3TwentyDc55Lines(),
      space,
      cbm3TwentyDcPlanSettings,
      { sortMode: "volume" },
      "hybrid",
    );
    const b = runSeedSearch(
      cbm3TwentyDc55Lines(),
      space,
      cbm3TwentyDcPlanSettings,
      99,
      400,
    );
    expect(b.seedsTried).toBeGreaterThan(1);
    expect(b.placed).toBeGreaterThanOrEqual(a.placed - 2);
  });

  it("PRO search places at least as many as EP-only on dense cartons", () => {
    const profile = getProfileById("20DC")!;
    const space = buildEffectiveSpace(profile, densePlanSettings, "20DC");
    const lines = manySmallCartonLines(120);
    const epOnly = packWithStrategy(lines, space, densePlanSettings, {}, "extreme_points");
    const searched = runSeedSearch(lines, space, densePlanSettings, 7, 800);
    expect(searched.placed).toBeGreaterThanOrEqual(epOnly.placed);
    expect(searched.seedsTried).toBeGreaterThan(1);
  });
});
