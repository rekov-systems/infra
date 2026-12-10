import type { CargoLine, EquipmentProfile, PackingResult, Placement } from "@cbm/domain";
import { dropOffOrderWarnings, loadingAccessWarnings } from "@cbm/packing-engine";

/** Rebuilds loading and unloading access warnings from the current layout. */
export function reconcilePlannerAccessWarnings(
  savedWarnings: PackingResult["warnings"],
  lines: CargoLine[],
  placements: Placement[],
  profile: EquipmentProfile,
): PackingResult["warnings"] {
  return [
    ...savedWarnings.filter((warning) => !["DROP_OFF_ORDER_BLOCKED", "LOADING_ACCESS_BLOCKED"].includes(warning.code)),
    ...dropOffOrderWarnings(lines, placements, profile),
    ...loadingAccessWarnings(lines, placements, profile),
  ];
}
