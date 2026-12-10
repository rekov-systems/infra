export interface SupportBox {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
}

/** Tests whether the centered static center of gravity lies over the convex hull
 * of rigid, flat support faces immediately below a box. This does not model
 * dynamic transport forces, deformation, local crushing strength, or restraints.
 */
export function centeredLoadHasSupport(box: SupportBox, below: SupportBox[]): boolean {
  if (box.y < 1) return true;
  const faces = below.flatMap((support) => {
    if (Math.abs(support.y + support.h - box.y) > 1) return [];
    const x1 = Math.max(box.x, support.x);
    const x2 = Math.min(box.x + box.l, support.x + support.l);
    const z1 = Math.max(box.z, support.z);
    const z2 = Math.min(box.z + box.w, support.z + support.w);
    if (x2 <= x1 || z2 <= z1) return [];
    return [{ x: x1, z: z1 }, { x: x1, z: z2 }, { x: x2, z: z1 }, { x: x2, z: z2 }];
  });
  if (faces.length === 0) return false;
  const points = [...new Map(faces.map((p) => [`${p.x}:${p.z}`, p])).values()].sort((a, b) => a.x - b.x || a.z - b.z);
  const cross = (o: typeof points[number], a: typeof points[number], b: typeof points[number]) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower: typeof points = [];
  for (const p of points) { while (lower.length > 1 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0) lower.pop(); lower.push(p); }
  const upper: typeof points = [];
  for (const p of [...points].reverse()) { while (upper.length > 1 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0) upper.pop(); upper.push(p); }
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  if (hull.length < 3) return false;
  const center = { x: box.x + box.l / 2, z: box.z + box.w / 2 };
  const signs = hull.map((a, i) => cross(a, hull[(i + 1) % hull.length], center));
  return signs.every((value) => value >= -1e-7) || signs.every((value) => value <= 1e-7);
}
