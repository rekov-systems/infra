import type { CargoLine, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import { buildPackItems, type GreedyOptions } from "./build-items";
import { packItemsCore } from "./pack-core";
import type { PackOutput } from "./extreme-points";
import type { PlacementStrategy } from "./strategies";
import type { AABB } from "./placement-utils";

export function packWithStrategy(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  options: GreedyOptions = {},
  strategy: PlacementStrategy = "hybrid",
  blockedVolumes: AABB[] = [],
): PackOutput {
  const items = buildPackItems(lines, settings, options);
  const preferFloor =
    options.preferFloor === true || settings.globalRules.preferEasyUnloading;
  return packItemsCore(items, space, settings, strategy, preferFloor, blockedVolumes, options.placementMode, options.deadlineMs, items.requested, items.budgetExhausted);
}

export function packBestOfStrategies(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  options: GreedyOptions = {},
  blockedVolumes: AABB[] = [],
): PackOutput & { strategy: PlacementStrategy } {
  const strategies: PlacementStrategy[] = ["hybrid", "extreme_points", "maximal_rectangles"];
  let best: (PackOutput & { strategy: PlacementStrategy }) | null = null;
  for (const s of strategies) {
    const pack = packWithStrategy(lines, space, settings, options, s, blockedVolumes);
    if (
      !best ||
      pack.placed > best.placed ||
      (pack.placed === best.placed && pack.volumeMm3 > best.volumeMm3)
    ) {
      best = { ...pack, strategy: s };
    }
  }
  return best!;
}
