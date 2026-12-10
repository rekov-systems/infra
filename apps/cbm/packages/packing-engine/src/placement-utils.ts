import type { CargoLine, Placement, PlanSettings } from "@cbm/domain";
import { cargoShapesIntersect, centeredLoadHasSupport, footprintAreaMm2, supportOverlapAreaMm2 } from "@cbm/domain";

export interface AABB {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface PlacementCheckContext {
  blockedVolumes?: AABB[];
  maxPayloadG?: number;
  placedWeightG?: number;
  lineByPlacementIndex?: Map<number, CargoLine>;
  deadlineMs?: number;
}

export function intersects(a: AABB, b: AABB): boolean {
  return (
    a.x < b.x + b.l &&
    a.x + a.l > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y &&
    a.z < b.z + b.w &&
    a.z + a.w > b.z
  );
}

export function fitsInContainer(
  box: AABB,
  inner: { l: number; w: number; h: number },
  blockedVolumes: AABB[] = [],
): boolean {
  if (
    box.x < 0 ||
    box.y < 0 ||
    box.z < 0 ||
    box.x + box.l > inner.l ||
    box.y + box.h > inner.h ||
    box.z + box.w > inner.w
  ) {
    return false;
  }
  return !blockedVolumes.some((b) => intersects(box, b));
}

export function supportRatio(
  box: AABB,
  below: AABB[],
  shape: CargoLine["shape"] = "box",
  linesByIndex?: Map<number, CargoLine>,
): number {
  if (box.y < 1) return 1;
  const baseY = box.y;
  const top = below.flatMap((b, index) => Math.abs(b.y + b.h - baseY) <= 1 ? [{ box: b, index }] : []);
  if (top.length === 0) return 0;
  const footprint = footprintAreaMm2(box, shape);
  const supported = top.reduce((sum, { box: b, index }) => sum + supportOverlapAreaMm2(
    box, shape, b, linesByIndex?.get(index)?.shape,
  ), 0);
  return footprint > 0 ? Math.min(1, supported / footprint) : 0;
}

function carriersBelow(
  candidate: AABB,
  candidateShape: CargoLine["shape"],
  placedBoxes: AABB[],
  lineByPlacementIndex?: Map<number, CargoLine>,
  placements?: Placement[],
): CargoLine[] {
  if (candidate.y < 1 || !placements || !lineByPlacementIndex) return [];
  const baseY = candidate.y;
  const carriers: CargoLine[] = [];
  for (let i = 0; i < placedBoxes.length; i++) {
    const b = placedBoxes[i];
    if (Math.abs(b.y + b.h - baseY) > 1) continue;
    const supportArea = supportOverlapAreaMm2(candidate, candidateShape, b, lineByPlacementIndex.get(i)?.shape);
    if (supportArea <= 0) continue;
    const line = lineByPlacementIndex.get(i);
    if (line) carriers.push(line);
  }
  return carriers;
}

function overlapsFootprint(
  a: AABB,
  b: AABB,
  aShape: CargoLine["shape"] = "box",
  bShape: CargoLine["shape"] = "box",
): number {
  return supportOverlapAreaMm2(a, aShape, b, bShape);
}

function stackLimitsAllow(
  candidate: AABB,
  candidateLine: CargoLine,
  placedBoxes: AABB[],
  placements: Placement[],
  carriers: CargoLine[],
  lineByPlacementIndex?: Map<number, CargoLine>,
  candidateShape: CargoLine["shape"] = "box",
): boolean {
  if (candidate.y < 1) return true;
  const carrierIndexes = placedBoxes.flatMap((box, index) =>
    Math.abs(box.y + box.h - candidate.y) <= 1 && overlapsFootprint(candidate, box, candidateShape, lineByPlacementIndex?.get(index)?.shape) > 0
      ? [index]
      : [],
  );
  // Upright cylinders do not provide a flat load-bearing top. Treat them as
  // non-stackable even when an imported or older cargo row says otherwise.
  if (carriers.some((carrier) => carrier.shape === "cylinder" || !carrier.permissions.stackable || carrier.permissions.fragile)) return false;

  for (const index of carrierIndexes) {
    const carrier = lineByPlacementIndex?.get(index);
    if (!carrier) continue;
    const supportedLayers = placedBoxes.reduce((count, box, otherIndex) => {
      if (otherIndex === index || box.y < placedBoxes[index].y + placedBoxes[index].h - 1) return count;
      return overlapsFootprint(box, placedBoxes[index], lineByPlacementIndex?.get(otherIndex)?.shape, carrier.shape) > 0 ? count + 1 : count;
    }, 1); // include the proposed unit
    if (carrier.permissions.maxStackLayers != null && supportedLayers > carrier.permissions.maxStackLayers) return false;

    if (carrier.permissions.maxStackKg != null) {
      const footprint = overlapsFootprint(candidate, placedBoxes[index], candidateShape, carrier.shape);
      const proposedLoadG = candidateLine.unitWeightG == null
        ? Number.POSITIVE_INFINITY
        : candidateLine.unitWeightG * footprint / Math.max(1, footprintAreaMm2(candidate, candidateShape));
      let existingLoadG = 0;
      for (let otherIndex = 0; otherIndex < placedBoxes.length; otherIndex++) {
        if (otherIndex === index) continue;
        const box = placedBoxes[otherIndex];
        if (box.y < placedBoxes[index].y + placedBoxes[index].h - 1) continue;
        const line = lineByPlacementIndex?.get(otherIndex);
        const overlap = line
          ? overlapsFootprint(box, placedBoxes[index], line.shape, carrier.shape)
          : overlapsFootprint(box, placedBoxes[index]);
        if (overlap <= 0) continue;
        // Unknown mass above a weight-limited carrier cannot be treated as
        // zero. Refuse another placement; the independent verifier reports
        // the same load as unassessed when reviewing imported/manual layouts.
        if (line?.unitWeightG == null) return false;
        existingLoadG += line.unitWeightG * overlap / Math.max(1, footprintAreaMm2(box, line.shape));
      }
      if ((existingLoadG + proposedLoadG) / 1000 > carrier.permissions.maxStackKg) return false;
    }
  }
  return true;
}

function touchesDifferentGroup(
  candidate: AABB,
  line: CargoLine,
  placedBoxes: AABB[],
  settings: PlanSettings,
  lineByPlacementIndex?: Map<number, CargoLine>,
): boolean {
  if (!settings.globalRules.keepGroupsSeparate || !line.groupId || !lineByPlacementIndex) return false;
  for (let i = 0; i < placedBoxes.length; i++) {
    const b = placedBoxes[i];
    const other = lineByPlacementIndex.get(i);
    if (!other?.groupId || other.groupId === line.groupId) continue;
    const sameLevel = Math.abs(b.y - candidate.y) <= 1;
    const stackedContact = Math.abs(b.y + b.h - candidate.y) <= 1 || Math.abs(candidate.y + candidate.h - b.y) <= 1;
    if ((sameLevel || stackedContact) && supportOverlapAreaMm2(candidate, line.shape, b, other.shape) > 0) return true;
  }
  return false;
}

export function canPlaceBox(
  candidate: AABB,
  placedBoxes: AABB[],
  placements: Placement[],
  line: CargoLine,
  settings: PlanSettings,
  ctx: PlacementCheckContext = {},
): boolean {
  const blocked = ctx.blockedVolumes ?? [];
  for (let i = 0; i < placedBoxes.length; i++) {
    if ((i & 63) === 0 && ctx.deadlineMs != null && performance.now() >= ctx.deadlineMs) return false;
    if (cargoShapesIntersect(candidate, line.shape, placedBoxes[i]!, ctx.lineByPlacementIndex?.get(i)?.shape)) return false;
  }
  if (blocked.some((b) => intersects(candidate, b))) return false;

  if (ctx.maxPayloadG != null && ctx.placedWeightG != null && line.unitWeightG != null) {
    if (ctx.placedWeightG + line.unitWeightG > ctx.maxPayloadG) return false;
  }

  const ratio = supportRatio(candidate, placedBoxes, line.shape, ctx.lineByPlacementIndex);
  if (
    candidate.y > 0 &&
    line.shape === "box" &&
    line.supportProfilePro === "strict" &&
    !centeredLoadHasSupport(candidate, placedBoxes)
  ) return false;
  if (ctx.deadlineMs != null && performance.now() >= ctx.deadlineMs) return false;

  const carriers = carriersBelow(
    candidate,
    line.shape,
    placedBoxes,
    ctx.lineByPlacementIndex,
    placements,
  );
  if (ctx.deadlineMs != null && performance.now() >= ctx.deadlineMs) return false;
  if (!stackLimitsAllow(candidate, line, placedBoxes, placements, carriers, ctx.lineByPlacementIndex, line.shape)) return false;

  const threshold = settings.globalRules.partialSupportThreshold;
  if (candidate.y > 0 && !settings.globalRules.allowPartialSupport && ratio < 1) return false;
  if (candidate.y > 0 && settings.globalRules.allowPartialSupport && ratio < threshold) {
    return false;
  }
  if (ctx.deadlineMs != null && performance.now() >= ctx.deadlineMs) return false;

  if (settings.globalRules.keepGroupsSeparate && line.groupId) {
    if (touchesDifferentGroup(candidate, line, placedBoxes, settings, ctx.lineByPlacementIndex)) {
      return false;
    }
  }
  return true;
}

export function dedupePoints(points: Point3[], eps = 2, deadlineMs?: number): Point3[] {
  const out: Point3[] = [];
  for (const p of points) {
    if (deadlineMs != null && performance.now() >= deadlineMs) return out;
    let dup = false;
    for (let i = 0; i < out.length; i++) {
      if ((i & 127) === 0 && deadlineMs != null && performance.now() >= deadlineMs) return out;
      const q = out[i]!;
      if (Math.abs(q.x - p.x) <= eps && Math.abs(q.y - p.y) <= eps && Math.abs(q.z - p.z) <= eps) { dup = true; break; }
    }
    if (!dup) out.push(p);
  }
  return out;
}

export function newExtremePointsFromBox(box: AABB): Point3[] {
  return [
    { x: box.x + box.l, y: box.y, z: box.z },
    { x: box.x, y: box.y + box.h, z: box.z },
    { x: box.x, y: box.y, z: box.z + box.w },
  ];
}

/** Lower y, then x, then z — stable floor-first placement */
export function placementScore(box: AABB): [number, number, number] {
  return [box.y, box.x, box.z];
}

export function compareScore(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/** EP at the origin corner inside an already placed box is invalid. */
export function pointInsidePlacedBox(p: Point3, boxes: AABB[]): boolean {
  return boxes.some(
    (b) =>
      p.x >= b.x &&
      p.x < b.x + b.l &&
      p.y >= b.y &&
      p.y < b.y + b.h &&
      p.z >= b.z &&
      p.z < b.z + b.w,
  );
}

export function filterValidExtremePoints(points: Point3[], placedBoxes: AABB[], deadlineMs?: number): Point3[] {
  const valid: Point3[] = [];
  for (const point of points) {
    if (deadlineMs != null && performance.now() >= deadlineMs) return valid;
    let inside = false;
    for (let i = 0; i < placedBoxes.length; i++) {
      if ((i & 127) === 0 && deadlineMs != null && performance.now() >= deadlineMs) return valid;
      const box = placedBoxes[i]!;
      if (point.x >= box.x && point.x < box.x + box.l && point.y >= box.y && point.y < box.y + box.h && point.z >= box.z && point.z < box.z + box.w) { inside = true; break; }
    }
    if (!inside) valid.push(point);
  }
  return valid;
}
