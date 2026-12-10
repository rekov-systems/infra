import type { Placement, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import {
  type AABB,
  type Point3,
  canPlaceBox,
  compareScore,
  dedupePoints,
  filterValidExtremePoints,
  fitsInContainer,
  newExtremePointsFromBox,
  placementScore,
  supportRatio,
} from "./placement-utils";
import {
  initialFreeRect,
  originsFromFreeRects,
  splitFreeRectsByPlacement,
} from "./maximal-rectangles";
import type { PackItem } from "./build-items";
import type { PackOutput } from "./extreme-points";
import type { PlacementStrategy } from "./strategies";

function pruneDominated(points: Point3[], deadlineMs?: number): Point3[] {
  const retained: Point3[] = [];
  for (let i = 0; i < points.length; i++) {
    if ((i & 15) === 0 && deadlineMs != null && performance.now() >= deadlineMs) return retained;
    const p = points[i]!;
    let dominated = false;
    for (let j = 0; j < points.length; j++) {
      if ((j & 255) === 0 && deadlineMs != null && performance.now() >= deadlineMs) return retained;
      if (i === j) continue;
      const q = points[j]!;
      if (q.x <= p.x && q.y <= p.y && q.z <= p.z && (q.x < p.x || q.y < p.y || q.z < p.z)) { dominated = true; break; }
    }
    if (!dominated) retained.push(p);
  }
  return retained;
}

function sortOrigins(points: Point3[], preferFloor: boolean): Point3[] {
  const sorted = [...points];
  sorted.sort((a, b) => {
    if (preferFloor && a.y !== b.y) return a.y - b.y;
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return a.z - b.z;
  });
  return sorted;
}

/** Add tangent origins for a floor cylinder beside circles or box faces.
 * Extreme points alone only explore axis-aligned bounding-box edges. */
export function cylinderTangentOrigins(
  item: PackItem,
  placed: AABB[],
  lines: Map<number, import("@cbm/domain").CargoLine>,
  deadlineMs?: number,
): Point3[] {
  if (item.line.shape !== "cylinder") return [];
  const diameter = item.line.diameterMm ?? Math.min(item.orientations[0]?.l ?? 0, item.orientations[0]?.w ?? 0);
  if (!(diameter > 0)) return [];
  const radius = diameter / 2;
  const points: Point3[] = [];
  for (let i = 0; i < placed.length; i++) {
    const base = placed[i];
    const line = lines.get(i);
    if (Math.abs(base.y) > 1) continue;
    const cx = base.x + base.l / 2;
    const cz = base.z + base.w / 2;
    if (line?.shape === "cylinder") {
      // A 1 mm clearance avoids floating-point roundoff turning exact tangency
      // into a microscopic geometric overlap in the collision predicate.
      const distance = radius + Math.min(base.l, base.w) / 2 + 1;
      const directions: Array<[number, number]> = [
        [distance, 0], [-distance, 0], [0, distance], [0, -distance],
        ...[1, -1].flatMap((sx) => [1, -1].map((sz): [number, number] => [sx * distance / Math.SQRT2, sz * distance / Math.SQRT2])),
      ];
      for (const [dx, dz] of directions) points.push({ x: cx + dx - radius, y: 0, z: cz + dz - radius });
      continue;
    }
    if (line?.shape !== "box") continue;
    const edgeX = [base.z, cz - radius, base.z + base.w - 2 * radius];
    const edgeZ = [base.x, cx - radius, base.x + base.l - 2 * radius];
    for (const z of edgeX) {
      points.push({ x: base.x - 2 * radius, y: 0, z }, { x: base.x + base.l, y: 0, z });
    }
    for (const x of edgeZ) {
      points.push({ x, y: 0, z: base.z - 2 * radius }, { x, y: 0, z: base.z + base.w });
    }
    const cornerOffset = (radius + 1) / Math.SQRT2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cornerX = sx < 0 ? base.x : base.x + base.l;
      const cornerZ = sz < 0 ? base.z : base.z + base.w;
      points.push({ x: cornerX + sx * cornerOffset - radius, y: 0, z: cornerZ + sz * cornerOffset - radius });
    }
  }
  // Add the two centers tangent to each pair of floor drums. This explores
  // the real triangular/hexagonal interstices, regardless of the direction
  // used by the first greedy placements.
  const circles = placed.flatMap((box, index) => {
    if (Math.abs(box.y) > 1 || lines.get(index)?.shape !== "cylinder") return [];
    return [{ x: box.x + box.l / 2, z: box.z + box.w / 2, radius: Math.min(box.l, box.w) / 2 }];
  });
  for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) {
    const a = circles[i]!;
    const b = circles[j]!;
    const dx = b.x - a.x, dz = b.z - a.z;
    const centerDistance = Math.hypot(dx, dz);
    if (centerDistance <= 1) continue;
    const ra = radius + a.radius + 1;
    const rb = radius + b.radius + 1;
    if (centerDistance > ra + rb || centerDistance < Math.abs(ra - rb)) continue;
    const along = (ra * ra - rb * rb + centerDistance * centerDistance) / (2 * centerDistance);
    const height = Math.sqrt(Math.max(0, ra * ra - along * along));
    const midX = a.x + along * dx / centerDistance;
    const midZ = a.z + along * dz / centerDistance;
    const offsetX = -dz * height / centerDistance;
    const offsetZ = dx * height / centerDistance;
    points.push(
      { x: midX + offsetX - radius, y: 0, z: midZ + offsetZ - radius },
      { x: midX - offsetX - radius, y: 0, z: midZ - offsetZ - radius },
    );
  }
  // A drum can fit in a pocket formed by two separate box corners even when
  // it cannot fit at either corner's individual tangent point. Intersect the
  // rounded corner boundaries. Keep the pair search bounded for large cargo
  // lists; the ordinary edge candidates remain available if the budget is hit.
  const boxCorners = placed.flatMap((box, index) => {
    if (Math.abs(box.y) > 1 || lines.get(index)?.shape !== "box") return [];
    return [
      { x: box.x, z: box.z, source: index },
      { x: box.x + box.l, z: box.z, source: index },
      { x: box.x, z: box.z + box.w, source: index },
      { x: box.x + box.l, z: box.z + box.w, source: index },
    ];
  }).sort((a, b) => a.x - b.x || a.z - b.z);
  const cornerRadius = radius + 1;
  const maxCornerDistance = 2 * cornerRadius;
  let examinedCornerPairs = 0;
  const maxCornerPairs = 4096;
  for (let i = 0; i < boxCorners.length; i++) {
    const a = boxCorners[i]!;
    for (let j = i + 1; j < boxCorners.length; j++) {
      const b = boxCorners[j]!;
      const dx = b.x - a.x;
      if (dx > maxCornerDistance) break;
      if (a.source === b.source) continue;
      examinedCornerPairs += 1;
      if ((examinedCornerPairs & 255) === 0 && deadlineMs != null && performance.now() >= deadlineMs) return points;
      if (examinedCornerPairs > maxCornerPairs) return points;
      const dz = b.z - a.z;
      const centerDistance = Math.hypot(dx, dz);
      if (centerDistance <= 1 || centerDistance > maxCornerDistance) continue;
      const along = centerDistance / 2;
      const height = Math.sqrt(Math.max(0, cornerRadius * cornerRadius - along * along));
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      const offsetX = -dz * height / centerDistance;
      const offsetZ = dx * height / centerDistance;
      points.push(
        { x: midX + offsetX - radius, y: 0, z: midZ + offsetZ - radius },
        { x: midX - offsetX - radius, y: 0, z: midZ - offsetZ - radius },
      );
    }
  }
  return points;
}

function layerBuildScore(candidate: AABB, placed: AABB[]): [number, number, number] {
  let sharedEdge = 0;
  for (const box of placed) {
    if (Math.abs(box.y - candidate.y) > 1) continue;
    const overlapX = Math.max(0, Math.min(candidate.x + candidate.l, box.x + box.l) - Math.max(candidate.x, box.x));
    const overlapZ = Math.max(0, Math.min(candidate.z + candidate.w, box.z + box.w) - Math.max(candidate.z, box.z));
    if (Math.abs(box.x + box.l - candidate.x) <= 1 || Math.abs(candidate.x + candidate.l - box.x) <= 1) sharedEdge += overlapZ;
    if (Math.abs(box.z + box.w - candidate.z) <= 1 || Math.abs(candidate.z + candidate.w - box.z) <= 1) sharedEdge += overlapX;
  }
  return [candidate.y, -sharedEdge, candidate.x + candidate.z];
}

export function packItemsCore(
  items: PackItem[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  strategy: PlacementStrategy,
  preferFloor: boolean,
  blockedVolumes: AABB[] = [],
  placementMode: "default" | "stability" | "layers" | "loading" = "default",
  deadlineMs?: number,
  requestedCount = items.length,
  buildBudgetExhausted = false,
): PackOutput {
  const placedBoxes: AABB[] = [];
  const placements: Placement[] = [];
  const lineByPlacementIndex = new Map<number, import("@cbm/domain").CargoLine>();
  let placed = 0;
  let weightG = 0;
  let volumeMm3 = 0;
  let order = 0;
  let budgetExhausted = buildBudgetExhausted;

  const inner = space.innerMm;
  let extremePoints: Point3[] = [{ x: 0, y: 0, z: 0 }];
  let freeRects = initialFreeRect(inner);

  itemsLoop: for (const item of items) {
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break; }
    const dedupedExtremePoints = dedupePoints(extremePoints, 2, deadlineMs);
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break; }
    const validExtremePoints = filterValidExtremePoints(dedupedExtremePoints, placedBoxes, deadlineMs);
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break; }
    const epPoints = sortOrigins(pruneDominated(validExtremePoints, deadlineMs), preferFloor);
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break; }
    const mrPoints = sortOrigins(originsFromFreeRects(freeRects), preferFloor);
    const merged = dedupePoints(
      strategy === "extreme_points"
        ? epPoints
        : strategy === "maximal_rectangles"
          ? mrPoints
          : dedupePoints([...epPoints, ...mrPoints], 2, deadlineMs),
      2,
      deadlineMs,
    );
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break; }
    merged.push(...cylinderTangentOrigins(item, placedBoxes, lineByPlacementIndex, deadlineMs));
    const uniqueMerged = dedupePoints(merged, 2, deadlineMs).filter((point) => point.x >= 0 && point.y >= 0 && point.z >= 0);
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break; }

    let best: { box: AABB; orientId: string; score: [number, number, number] } | null = null;

    let deadlineReached = false;
    for (const ep of uniqueMerged) {
      for (const orient of item.orientations) {
        if (deadlineMs != null && performance.now() >= deadlineMs) {
          deadlineReached = true;
          break;
        }
        const candidate: AABB = {
          x: ep.x,
          y: ep.y,
          z: ep.z,
          l: orient.l,
          w: orient.w,
          h: orient.h,
        };
        if (!fitsInContainer(candidate, inner, blockedVolumes)) continue;
        if (
          !canPlaceBox(candidate, placedBoxes, placements, item.line, settings, {
            blockedVolumes,
            maxPayloadG: space.maxPayloadG,
            placedWeightG: weightG,
            lineByPlacementIndex,
            deadlineMs,
          })
        ) {
          if (deadlineMs != null && performance.now() >= deadlineMs) {
            deadlineReached = true;
            break;
          }
          continue;
        }
        if (deadlineMs != null && performance.now() >= deadlineMs) {
          deadlineReached = true;
          break;
        }
        if (item.weightG > 0 && weightG + item.weightG > space.maxPayloadG) continue;

        const score = placementMode === "stability"
          ? stabilityPlacementScore(candidate, placements, placedBoxes, item.weightG, inner, item.line.shape, lineByPlacementIndex)
          : placementMode === "layers"
            ? layerBuildScore(candidate, placedBoxes)
            : placementMode === "loading"
              ? loadingAccessScore(candidate, inner)
              : item.line.shape === "cylinder"
                ? [candidate.y, candidate.x + candidate.z, candidate.x] as [number, number, number]
                : placementScore(candidate);
        if (!best || compareScore(score, best.score) < 0) {
          best = { box: candidate, orientId: orient.id, score };
        }
      }
      if (deadlineReached) break;
    }

    if (deadlineReached) { budgetExhausted = true; break itemsLoop; }

    if (!best) continue;

    const idx = placedBoxes.length;
    placedBoxes.push(best.box);
    lineByPlacementIndex.set(idx, item.line);
    placements.push({
      lineId: item.line.lineId,
      instanceIndex: item.instanceIndex,
      xMm: best.box.x,
      yMm: best.box.y,
      zMm: best.box.z,
      lengthMm: best.box.l,
      widthMm: best.box.w,
      heightMm: best.box.h,
      shape: item.line.shape,
      orientationId: best.orientId,
      placementOrder: order++,
      supportRatio: supportRatio(best.box, placedBoxes, item.line.shape, lineByPlacementIndex),
      ...(item.weightKnown ? { weightG: item.weightG } : {}),
    });
    placed++;
    weightG += item.weightG;
    volumeMm3 += item.volumeMm3;

    const newPts = newExtremePointsFromBox(best.box);
    extremePoints = filterValidExtremePoints(
      dedupePoints([...extremePoints, ...newPts], 2, deadlineMs).filter(
        (p) => p.x < inner.l && p.y < inner.h && p.z < inner.w,
      ),
      placedBoxes,
      deadlineMs,
    );
    if (deadlineMs != null && performance.now() >= deadlineMs) { budgetExhausted = true; break itemsLoop; }

    if (strategy === "maximal_rectangles" || strategy === "hybrid") {
      freeRects = splitFreeRectsByPlacement(freeRects, best.box);
    }
  }

  return { placements, placed, requested: requestedCount, weightG, volumeMm3, ...(budgetExhausted ? { budgetExhausted: true } : {}) };
}

/** Prefer floor positions with a short reach from the loading doors. This is a
 * geometric heuristic only; it does not model a forklift, swept path, or
 * unloading sequence.
 */
function loadingAccessScore(candidate: AABB, inner: { l: number }): [number, number, number] {
  return [candidate.y, inner.l - (candidate.x + candidate.l), candidate.z];
}

function stabilityPlacementScore(
  candidate: AABB,
  placements: Placement[],
  placedBoxes: AABB[],
  weightG: number,
  inner: { l: number; w: number; h: number },
  shape: import("@cbm/domain").CargoLine["shape"],
  lineByPlacementIndex: Map<number, import("@cbm/domain").CargoLine>,
): [number, number, number] {
  let totalWeight = weightG;
  let centerX = (candidate.x + candidate.l / 2) * weightG;
  let centerZ = (candidate.z + candidate.w / 2) * weightG;
  for (let i = 0; i < placements.length; i++) {
    const placement = placements[i]!;
    const mass = placement.weightG ?? 0;
    totalWeight += mass;
    centerX += (placement.xMm + placement.lengthMm / 2) * mass;
    centerZ += (placement.zMm + placement.widthMm / 2) * mass;
  }
  const normalizedOffset = totalWeight > 0
    ? Math.hypot(centerX / totalWeight - inner.l / 2, centerZ / totalWeight - inner.w / 2)
    : Math.hypot(candidate.x + candidate.l / 2 - inner.l / 2, candidate.z + candidate.w / 2 - inner.w / 2);
  return [candidate.y, normalizedOffset, -supportRatio(candidate, placedBoxes, shape, lineByPlacementIndex)];
}
