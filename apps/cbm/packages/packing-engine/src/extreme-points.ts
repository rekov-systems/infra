import type { CargoLine, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import { packWithStrategy } from "./pack-hybrid";
import type { GreedyOptions } from "./build-items";

export interface PackOutput {
  placements: import("@cbm/domain").Placement[];
  placed: number;
  requested: number;
  weightG: number;
  volumeMm3: number;
  /** True when placement stopped because this candidate reached its deadline. */
  budgetExhausted?: boolean;
}

export function packWithExtremePoints(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  options: GreedyOptions = {},
): PackOutput {
  return packWithStrategy(lines, space, settings, options, "extreme_points");
}
