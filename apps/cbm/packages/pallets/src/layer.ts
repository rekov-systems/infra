export interface LayerPlacement {
  xMm: number;
  yMm: number;
  lengthMm: number;
  widthMm: number;
}

interface FreeRect { x: number; y: number; length: number; width: number }
type Fit = { freeIndex: number; length: number; width: number; short: number; long: number; area: number };
type Score = "short" | "long" | "area";

/**
 * Finds a practical mixed-orientation carton pattern for one pallet layer.
 * Several deterministic MaxRects short/long/area-fit runs are compared and
 * the fullest safe layout is returned. This is a bounded heuristic, not an
 * optimality proof; every returned placement is inside the base and disjoint.
 */
export function packPalletLayer(
  palletLengthMm: number,
  palletWidthMm: number,
  cartonLengthMm: number,
  cartonWidthMm: number,
): LayerPlacement[] {
  if (![palletLengthMm, palletWidthMm, cartonLengthMm, cartonWidthMm].every(Number.isFinite) ||
      palletLengthMm <= 0 || palletWidthMm <= 0 || cartonLengthMm <= 0 || cartonWidthMm <= 0) return [];

  const areaBound = Math.floor((palletLengthMm * palletWidthMm) / (cartonLengthMm * cartonWidthMm));
  // Independent runs stay bounded even for malformed sub-millimetre inputs.
  const maxItems = Math.min(areaBound, 500);
  if (!maxItems) return [];

  let best: LayerPlacement[] = [];
  for (const [length, width] of [[cartonLengthMm, cartonWidthMm], [cartonWidthMm, cartonLengthMm]] as const) {
    const grid = packGrid(palletLengthMm, palletWidthMm, length, width, maxItems);
    if (grid.length > best.length) best = grid;
  }
  const scores: Score[] = ["short", "long", "area"];
  for (const score of scores) {
    for (const reverseOrientation of [false, true]) {
      const candidate = packWithFit(palletLengthMm, palletWidthMm, cartonLengthMm, cartonWidthMm, maxItems, score, reverseOrientation);
      if (candidate.length > best.length ||
          (candidate.length === best.length && layoutWaste(candidate, palletLengthMm, palletWidthMm) < layoutWaste(best, palletLengthMm, palletWidthMm))) {
        best = candidate;
      }
    }
  }
  return best;
}

function packGrid(palletLengthMm: number, palletWidthMm: number, length: number, width: number, maxItems: number): LayerPlacement[] {
  const perRow = Math.floor(palletLengthMm / length);
  const rows = Math.floor(palletWidthMm / width);
  const count = Math.min(perRow * rows, maxItems);
  const placements: LayerPlacement[] = [];
  for (let index = 0; index < count; index++) {
    const row = Math.floor(index / perRow);
    const column = index % perRow;
    placements.push({ xMm: column * length, yMm: row * width, lengthMm: length, widthMm: width });
  }
  return placements;
}

function packWithFit(
  palletLengthMm: number,
  palletWidthMm: number,
  cartonLengthMm: number,
  cartonWidthMm: number,
  maxItems: number,
  score: Score,
  reverseOrientation: boolean,
): LayerPlacement[] {
  const free: FreeRect[] = [{ x: 0, y: 0, length: palletLengthMm, width: palletWidthMm }];
  const placed: LayerPlacement[] = [];

  for (let item = 0; item < maxItems; item++) {
    let best: Fit | undefined;
    for (let i = 0; i < free.length; i++) {
      const slot = free[i]!;
      const orientations = reverseOrientation
        ? [[cartonWidthMm, cartonLengthMm], [cartonLengthMm, cartonWidthMm]] as const
        : [[cartonLengthMm, cartonWidthMm], [cartonWidthMm, cartonLengthMm]] as const;
      for (const [length, width] of orientations) {
        if (length > slot.length || width > slot.width) continue;
        const leftoverL = slot.length - length;
        const leftoverW = slot.width - width;
        const fit: Fit = {
          freeIndex: i,
          length,
          width,
          short: Math.min(leftoverL, leftoverW),
          long: Math.max(leftoverL, leftoverW),
          area: slot.length * slot.width - length * width,
        };
        if (!best || isBetterFit(fit, best, score)) best = fit;
      }
    }
    if (!best) break;
    const slot = free[best.freeIndex]!;
    const used: FreeRect = { x: slot.x, y: slot.y, length: best.length, width: best.width };
    placed.push({ xMm: used.x, yMm: used.y, lengthMm: used.length, widthMm: used.width });

    const next: FreeRect[] = [];
    for (const rect of free) {
      const intersects = used.x < rect.x + rect.length && used.x + used.length > rect.x &&
        used.y < rect.y + rect.width && used.y + used.width > rect.y;
      if (!intersects) { next.push(rect); continue; }
      if (used.x > rect.x) next.push({ x: rect.x, y: rect.y, length: used.x - rect.x, width: rect.width });
      if (used.x + used.length < rect.x + rect.length) next.push({ x: used.x + used.length, y: rect.y, length: rect.x + rect.length - used.x - used.length, width: rect.width });
      if (used.y > rect.y) next.push({ x: rect.x, y: rect.y, length: rect.length, width: used.y - rect.y });
      if (used.y + used.width < rect.y + rect.width) next.push({ x: rect.x, y: used.y + used.width, length: rect.length, width: rect.y + rect.width - used.y - used.width });
    }
    const maximal = next.filter((rect, index) => !next.some((other, otherIndex) => otherIndex !== index &&
      rect.x >= other.x && rect.y >= other.y &&
      rect.x + rect.length <= other.x + other.length &&
      rect.y + rect.width <= other.y + other.width));
    free.splice(0, free.length, ...maximal);
  }
  return placed;
}

function isBetterFit(a: Fit, b: Fit, score: Score): boolean {
  const first = score === "short" ? "short" : score === "long" ? "long" : "area";
  const second = score === "short" ? "long" : score === "long" ? "short" : "short";
  const third = score === "area" ? "long" : "area";
  return a[first] < b[first] || (a[first] === b[first] &&
    (a[second] < b[second] || (a[second] === b[second] && a[third] < b[third])));
}

function layoutWaste(placements: LayerPlacement[], palletLengthMm: number, palletWidthMm: number): number {
  if (!placements.length) return Number.POSITIVE_INFINITY;
  let maxLength = 0, maxWidth = 0;
  for (const item of placements) {
    maxLength = Math.max(maxLength, item.xMm + item.lengthMm);
    maxWidth = Math.max(maxWidth, item.yMm + item.widthMm);
  }
  return palletLengthMm * palletWidthMm - maxLength * maxWidth;
}
