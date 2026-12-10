import type { AABB } from "./placement-utils";
import { intersects } from "./placement-utils";

export interface FreeRect {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
}

export function freeRectVolume(r: FreeRect): number {
  return Math.max(0, r.l) * Math.max(0, r.w) * Math.max(0, r.h);
}

function rectContainsRect(outer: FreeRect, inner: FreeRect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.z >= outer.z &&
    inner.x + inner.l <= outer.x + outer.l &&
    inner.y + inner.h <= outer.y + outer.h &&
    inner.z + inner.w <= outer.z + outer.w
  );
}

export function pruneSubsumedRects(rects: FreeRect[]): FreeRect[] {
  const positive = rects.filter((r) => r.l > 0 && r.w > 0 && r.h > 0);
  return positive.filter((r, i) => {
    return !positive.some(
      (o, j) =>
        i !== j &&
        rectContainsRect(o, r) &&
        freeRectVolume(o) > freeRectVolume(r),
    );
  });
}

export function initialFreeRect(inner: { l: number; w: number; h: number }): FreeRect[] {
  return [{ x: 0, y: 0, z: 0, l: inner.l, w: inner.w, h: inner.h }];
}

/** Split free rects after placing `box` (guillotine-style 6 cuts). */
export function splitFreeRectsByPlacement(freeRects: FreeRect[], box: AABB): FreeRect[] {
  const out: FreeRect[] = [];
  for (const fr of freeRects) {
    if (!intersects(fr as AABB, box)) {
      out.push(fr);
      continue;
    }

    if (box.x + box.l < fr.x + fr.l) {
      out.push({
        x: box.x + box.l,
        y: fr.y,
        z: fr.z,
        l: fr.x + fr.l - (box.x + box.l),
        w: fr.w,
        h: fr.h,
      });
    }
    if (fr.x < box.x) {
      out.push({
        x: fr.x,
        y: fr.y,
        z: fr.z,
        l: box.x - fr.x,
        w: fr.w,
        h: fr.h,
      });
    }
    if (box.y + box.h < fr.y + fr.h) {
      out.push({
        x: fr.x,
        y: box.y + box.h,
        z: fr.z,
        l: fr.l,
        w: fr.w,
        h: fr.y + fr.h - (box.y + box.h),
      });
    }
    if (fr.y < box.y) {
      out.push({
        x: fr.x,
        y: fr.y,
        z: fr.z,
        l: fr.l,
        w: fr.w,
        h: box.y - fr.y,
      });
    }
    if (box.z + box.w < fr.z + fr.w) {
      out.push({
        x: fr.x,
        y: fr.y,
        z: box.z + box.w,
        l: fr.l,
        w: fr.z + fr.w - (box.z + box.w),
        h: fr.h,
      });
    }
    if (fr.z < box.z) {
      out.push({
        x: fr.x,
        y: fr.y,
        z: fr.z,
        l: fr.l,
        w: box.z - fr.z,
        h: fr.h,
      });
    }
  }

  return pruneSubsumedRects(out);
}

export function originsFromFreeRects(rects: FreeRect[]): Array<{ x: number; y: number; z: number }> {
  return rects.map((r) => ({ x: r.x, y: r.y, z: r.z }));
}