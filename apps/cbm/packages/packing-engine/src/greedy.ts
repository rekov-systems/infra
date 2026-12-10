import type { CargoLine, Placement, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import { packBestOfStrategies, packWithStrategy } from "./pack-hybrid";
import type { GreedyOptions } from "./build-items";
import type { PlacementStrategy } from "./strategies";
import type { AABB } from "./placement-utils";

export type { GreedyOptions };

export function packGreedy(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  options: GreedyOptions = {},
  strategy: PlacementStrategy = "hybrid",
  blockedVolumes: AABB[] = [],
): { placements: Placement[]; placed: number; requested: number; weightG: number; volumeMm3: number } {
  if (strategy === "hybrid" && !options.sortMode) {
    return packBestOfStrategies(lines, space, settings, options, blockedVolumes);
  }
  return packWithStrategy(lines, space, settings, options, strategy, blockedVolumes);
}