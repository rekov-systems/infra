import {
  aabbMm,
  isLineComplete,
  lineToDims,
  orientationsForBox,
  rotationPolicyFromLine,
  volumeMm3,
  type CargoLine,
  type PlanSettings,
} from "@cbm/domain";
import { stableSortWithinDeadline } from "./sort-with-deadline";

export interface GreedyOptions {
  preferFloor?: boolean;
  sortByStop?: boolean;
  /** volume | footprint | height | weight */
  sortMode?: "volume" | "footprint" | "longestEdge" | "weight";
  placementMode?: "default" | "stability" | "layers" | "loading";
  /** Internal absolute deadline for cooperative searches such as PRO. */
  deadlineMs?: number;
}

export interface PackItem {
  line: CargoLine;
  instanceIndex: number;
  orientations: Array<{ l: number; w: number; h: number; id: string }>;
  weightG: number;
  weightKnown: boolean;
  groupId?: string;
  stopOrder: number;
  volumeMm3: number;
}

export type BuiltPackItems = PackItem[] & { requested: number; budgetExhausted: boolean };

export function buildPackItems(
  lines: CargoLine[],
  settings: PlanSettings,
  options: GreedyOptions = {},
): BuiltPackItems {
  const items = [] as unknown as BuiltPackItems;
  const requested = lines.reduce((sum, line) => sum + (isLineComplete(line) ? line.quantity : 0), 0);
  let budgetExhausted = false;

  for (const line of lines) {
    if (!isLineComplete(line)) continue;
    const dims = lineToDims(line)!;
    const box = aabbMm(dims);
    const upright =
      line.permissions.uprightRequired || line.permissions.palletMode === "already_on_pallet";
    const rotation = rotationPolicyFromLine(line.permissions.rotation, upright);
    const permittedOrientations =
      dims.shape === "box"
        ? orientationsForBox(box.l, box.w, box.h, rotation, upright)
        : [{ l: box.l, w: box.w, h: box.h, id: "CYL" }];
    const doorWidth = settings.equipmentOverrides.doorClearWidthMm;
    const doorHeight = settings.equipmentOverrides.doorClearHeightMm;
    // The solver does not model the swept path through the doorway, but it
    // must not choose a cargo-permitted orientation that cannot pass it.
    const orientations = doorWidth != null || doorHeight != null
      ? permittedOrientations.filter((o) => (doorWidth == null || o.w <= doorWidth) && (doorHeight == null || o.h <= doorHeight))
      : permittedOrientations;
    const unitG = line.unitWeightG ?? 0;
    const vol = volumeMm3(dims);
    for (let i = 0; i < line.quantity; i++) {
      if (options.deadlineMs != null && performance.now() >= options.deadlineMs) {
        budgetExhausted = true;
        break;
      }
      items.push({
        line,
        instanceIndex: i,
        orientations,
        weightG: unitG,
        weightKnown: line.unitWeightG != null,
        groupId: line.groupId,
        stopOrder: line.stopOrder ?? 0,
        volumeMm3: vol,
      });
    }
    if (budgetExhausted) break;
  }

  items.requested = requested;
  items.budgetExhausted = budgetExhausted;

  const sortMode = options.sortMode ?? "volume";

  const compare = (a: PackItem, b: PackItem) => {
    if (options.sortByStop) {
      if (b.stopOrder !== a.stopOrder) return b.stopOrder - a.stopOrder;
    }
    // Higher priority rows are considered first; equal priorities retain the
    // selected geometric strategy below.
    const priority = (b.line.loadPriority ?? 0) - (a.line.loadPriority ?? 0);
    if (priority !== 0) return priority;
    if (sortMode === "volume") return b.volumeMm3 - a.volumeMm3;
    if (sortMode === "footprint") {
      const fa = a.orientations[0].l * a.orientations[0].w;
      const fb = b.orientations[0].l * b.orientations[0].w;
      return fb - fa;
    }
    if (sortMode === "weight") return b.weightG - a.weightG || b.volumeMm3 - a.volumeMm3;
    const ea = Math.max(a.orientations[0].l, a.orientations[0].w, a.orientations[0].h);
    const eb = Math.max(b.orientations[0].l, b.orientations[0].w, b.orientations[0].h);
    return eb - ea;
  };

  if (!budgetExhausted) {
    if (options.deadlineMs == null) items.sort(compare);
    else {
      const sorted = stableSortWithinDeadline(items, compare, options.deadlineMs);
      if (sorted) items.splice(0, items.length, ...sorted);
      else budgetExhausted = true;
    }
  }

  if (options.deadlineMs != null && performance.now() >= options.deadlineMs) budgetExhausted = true;
  items.budgetExhausted = budgetExhausted;

  return items;
}
