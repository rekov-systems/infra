export interface PalletLoadRow {
  palletLengthCm: number;
  palletWidthCm: number;
  palletHeightCm: number;
  palletCount: number;
  palletGrossWeightKg: number | null;
}

export type MixedPalletContainerPlan =
  | { ok: true; containersRequired: number; containerPalletCounts: number[]; containerRowCounts: number[][]; payloadChecked: boolean; totalPallets: number }
  | { ok: false; reason: "invalid" | "containerHeight" | "doorOpening" | "payload" | "floorFit" };

type Rect = { x: number; y: number; l: number; w: number };
type Unit = { l: number; w: number; h: number; weightMg: number | null; area: number; rowIndex: number };
type Bin = { free: Rect[]; placed: Rect[]; count: number; weight: number; rowCounts: number[] };

/**
 * Bounded best-short-side-fit estimate for mixed rectangular pallet footprints.
 * It checks floor geometry and optional payload, but not turning/loading access.
 */
export function calculateMixedPalletContainerPlan(input: {
  containerLengthCm: number;
  containerWidthCm: number;
  containerHeightCm: number;
  doorClearWidthCm: number;
  doorClearHeightCm: number;
  containerPayloadKg: number;
  rows: PalletLoadRow[];
}): MixedPalletContainerPlan {
  const { containerLengthCm: length, containerWidthCm: width, containerHeightCm: height,
    doorClearWidthCm: doorWidth, doorClearHeightCm: doorHeight, containerPayloadKg: payload, rows } = input;
  // Compare payloads as integer milligrams so decimal kg values such as
  // 0.1 + 0.2 do not spuriously exceed a 0.3 kg limit in binary floating point.
  const payloadMg = Math.floor(payload * 1_000_000);
  const positive = [length, width, height, doorWidth, doorHeight, payload];
  if (!positive.every((v) => Number.isFinite(v) && v > 0) || rows.length < 1 || rows.length > 100 ||
      doorWidth > width || doorHeight > height || Math.max(...positive) > 1_000_000) return { ok: false, reason: "invalid" };

  let totalPallets = 0;
  let payloadChecked = true;
  const units: Unit[] = [];
  for (const [rowIndex, row] of rows.entries()) {
    const { palletLengthCm: l, palletWidthCm: w, palletHeightCm: h, palletCount: count, palletGrossWeightKg: weight } = row;
    if (![l, w, h].every((v) => Number.isFinite(v) && v > 0) || !Number.isSafeInteger(count) || count < 0 ||
        (weight !== null && (!Number.isFinite(weight) || weight <= 0)) || Math.max(l, w, h, count, weight ?? 0) > 1_000_000) {
      return { ok: false, reason: "invalid" };
    }
    if (!count) continue;
    if (h > height) return { ok: false, reason: "containerHeight" };
    if (h > doorHeight || Math.min(l, w) > doorWidth) return { ok: false, reason: "doorOpening" };
    if (weight !== null && weight > payload) return { ok: false, reason: "payload" };
    totalPallets += count;
    if (!Number.isSafeInteger(totalPallets) || totalPallets > 5_000) return { ok: false, reason: "invalid" };
    if (weight === null) payloadChecked = false;
    const weightMg = weight === null ? null : Math.max(1, Math.ceil(weight * 1_000_000));
    for (let i = 0; i < count; i++) units.push({ l, w, h, weightMg, area: l * w, rowIndex });
  }
  if (!totalPallets) return { ok: false, reason: "invalid" };

  // Largest footprints first is deterministic and avoids allowing input row order
  // to dominate the estimate. The method remains a heuristic for mixed layouts.
  units.sort((a, b) => b.area - a.area || (b.weightMg ?? 0) - (a.weightMg ?? 0) || b.h - a.h);
  const bins: Bin[] = [];
  for (const unit of units) {
    let placed = false;
    for (const bin of bins) {
      // Even when another row has unknown weight, known pallet masses still
      // form a hard lower bound and must never be packed past the payload.
      if (unit.weightMg !== null && bin.weight + unit.weightMg > payloadMg) continue;
      if (placeInBin(bin, unit, length, width)) {
        bin.count++;
        bin.weight += unit.weightMg ?? 0;
        bin.rowCounts[unit.rowIndex] = (bin.rowCounts[unit.rowIndex] ?? 0) + 1;
        placed = true;
        break;
      }
    }
    if (placed) continue;
    if (unit.weightMg !== null && unit.weightMg > payloadMg) return { ok: false, reason: "payload" };
    const bin: Bin = { free: [{ x: 0, y: 0, l: length, w: width }], placed: [], count: 0, weight: 0, rowCounts: [] };
    if (!placeInBin(bin, unit, length, width)) return { ok: false, reason: "floorFit" };
    bin.count = 1;
    bin.weight = unit.weightMg ?? 0;
    bin.rowCounts[unit.rowIndex] = 1;
    bins.push(bin);
  }
  return {
    ok: true,
    containersRequired: bins.length,
    containerPalletCounts: bins.map((bin) => bin.count),
    containerRowCounts: bins.map((bin) => rows.map((_, rowIndex) => bin.rowCounts[rowIndex] ?? 0)),
    payloadChecked,
    totalPallets,
  };
}

function placeInBin(bin: Bin, unit: Unit, floorLength: number, floorWidth: number): boolean {
  let best: { index: number; l: number; w: number; short: number; long: number } | undefined;
  for (let i = 0; i < bin.free.length; i++) {
    const free = bin.free[i]!;
    for (const [l, w] of [[unit.l, unit.w], [unit.w, unit.l]]) {
      if (l > free.l || w > free.w || l > floorLength || w > floorWidth) continue;
      const candidate = { x: free.x, y: free.y, l, w };
      if (bin.placed.some((other) => intersects(other, candidate))) continue;
      const dw = free.l - l, dh = free.w - w;
      const score = { index: i, l, w, short: Math.min(dw, dh), long: Math.max(dw, dh) };
      if (!best || score.short < best.short || (score.short === best.short && score.long < best.long)) best = score;
    }
  }
  if (!best) return false;
  const free = bin.free[best.index]!;
  const placed = { x: free.x, y: free.y, l: best.l, w: best.w };
  // MaxRects free rectangles can overlap each other. Keep direct occupancy
  // checks above so overlapping candidate origins cannot yield a false fit.
  bin.placed.push(placed);
  const next: Rect[] = [];
  for (const rect of bin.free) {
    if (!intersects(rect, placed)) { next.push(rect); continue; }
    if (placed.x > rect.x) next.push({ x: rect.x, y: rect.y, l: placed.x - rect.x, w: rect.w });
    if (placed.x + placed.l < rect.x + rect.l) next.push({ x: placed.x + placed.l, y: rect.y, l: rect.x + rect.l - placed.x - placed.l, w: rect.w });
    if (placed.y > rect.y) next.push({ x: rect.x, y: rect.y, l: rect.l, w: placed.y - rect.y });
    if (placed.y + placed.w < rect.y + rect.w) next.push({ x: rect.x, y: placed.y + placed.w, l: rect.l, w: rect.y + rect.w - placed.y - placed.w });
  }
  bin.free = pruneFreeRects(next);
  return true;
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.l && a.x + a.l > b.x && a.y < b.y + b.w && a.y + a.w > b.y;
}

function pruneFreeRects(rects: Rect[]): Rect[] {
  const valid = rects.filter((rect) => rect.l > 0 && rect.w > 0);
  return valid.filter((rect, i) => !valid.some((other, j) => i !== j &&
    other.x <= rect.x && other.y <= rect.y && other.x + other.l >= rect.x + rect.l && other.y + other.w >= rect.y + rect.w &&
    (other.x < rect.x || other.y < rect.y || other.l > rect.l || other.w > rect.w || j < i)));
}
