export type ShapeKind = "box" | "cylinder";

export interface BoxDimsMm {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}

/** widthMm stores diameter for cylinders */
export interface CylinderDimsMm {
  diameterMm: number;
  heightMm: number;
}

export type DimsMm =
  | ({ shape: "box" } & BoxDimsMm)
  | ({ shape: "cylinder" } & { diameterMm: number; heightMm: number });

export type RotationPolicy = "horizontal" | "full3d" | "none";

export function volumeMm3(dims: DimsMm): number {
  if (dims.shape === "box") {
    return dims.lengthMm * dims.widthMm * dims.heightMm;
  }
  const r = dims.diameterMm / 2;
  return Math.round(Math.PI * r * r * dims.heightMm);
}

export function aabbMm(dims: DimsMm): { l: number; w: number; h: number } {
  if (dims.shape === "box") {
    return { l: dims.lengthMm, w: dims.widthMm, h: dims.heightMm };
  }
  return { l: dims.diameterMm, w: dims.diameterMm, h: dims.heightMm };
}

/** Exact horizontal collision for rectangular boxes and upright circular cylinders, with vertical AABB overlap. */
export function cargoShapesIntersect(
  a: { x: number; y: number; z: number; l: number; w: number; h: number },
  shapeA: ShapeKind | undefined,
  b: { x: number; y: number; z: number; l: number; w: number; h: number },
  shapeB: ShapeKind | undefined,
): boolean {
  if (!(a.y < b.y + b.h && a.y + a.h > b.y)) return false;
  const circleA = shapeA === "cylinder";
  const circleB = shapeB === "cylinder";
  if (!circleA && !circleB) {
    return a.x < b.x + b.l && a.x + a.l > b.x && a.z < b.z + b.w && a.z + a.w > b.z;
  }
  const ax = a.x + a.l / 2, az = a.z + a.w / 2;
  const bx = b.x + b.l / 2, bz = b.z + b.w / 2;
  const ar = Math.min(a.l, a.w) / 2, br = Math.min(b.l, b.w) / 2;
  if (circleA && circleB) return (ax - bx) ** 2 + (az - bz) ** 2 < (ar + br) ** 2;
  const circleX = circleA ? ax : bx, circleZ = circleA ? az : bz;
  const radius = circleA ? ar : br;
  const rect = circleA ? b : a;
  const nearX = Math.max(rect.x, Math.min(circleX, rect.x + rect.l));
  const nearZ = Math.max(rect.z, Math.min(circleZ, rect.z + rect.w));
  return (circleX - nearX) ** 2 + (circleZ - nearZ) ** 2 < radius ** 2;
}

/** Area of a cargo unit's horizontal footprint in mm². Cylinders are always
 * planned upright, so their load-bearing footprint is a disk. */
export function footprintAreaMm2(
  box: { l: number; w: number },
  shape: ShapeKind | undefined,
): number {
  return shape === "cylinder" ? Math.PI * (Math.min(box.l, box.w) / 2) ** 2 : box.l * box.w;
}

function circleCapIntegral(radius: number, capZ: number, x: number): number {
  if (x === 0 || capZ <= -radius) return 0;
  const sign = Math.sign(x);
  const ax = Math.min(Math.abs(x), radius);
  const semicircle = (value: number) => {
    const clipped = Math.max(-radius, Math.min(radius, value));
    return 0.5 * (clipped * Math.sqrt(Math.max(0, radius * radius - clipped * clipped)) + radius * radius * Math.asin(clipped / radius));
  };
  if (capZ >= radius) return sign * 2 * semicircle(ax);
  const tangentX = Math.sqrt(Math.max(0, radius * radius - capZ * capZ));
  const partialX = Math.min(ax, tangentX);
  let area = capZ * partialX + semicircle(partialX);
  if (capZ > 0 && ax > tangentX) area += 2 * (semicircle(ax) - semicircle(tangentX));
  return sign * area;
}

/** Exact area where a circular upright base overlaps an axis-aligned rectangle. */
export function circleRectIntersectionAreaMm2(
  centerX: number,
  centerZ: number,
  radius: number,
  rect: { x: number; z: number; l: number; w: number },
): number {
  const x1 = Math.max(-radius, rect.x - centerX);
  const x2 = Math.min(radius, rect.x + rect.l - centerX);
  const z1 = Math.max(-radius, rect.z - centerZ);
  const z2 = Math.min(radius, rect.z + rect.w - centerZ);
  if (x2 <= x1 || z2 <= z1) return 0;
  const area = (circleCapIntegral(radius, z2, x2) - circleCapIntegral(radius, z2, x1)) -
    (circleCapIntegral(radius, z1, x2) - circleCapIntegral(radius, z1, x1));
  return Math.max(0, Math.min(Math.PI * radius * radius, area));
}

/** Contact area between an upper unit and a flat support face directly below. */
export function supportOverlapAreaMm2(
  upper: { x: number; z: number; l: number; w: number },
  upperShape: ShapeKind | undefined,
  lower: { x: number; z: number; l: number; w: number },
  lowerShape: ShapeKind | undefined,
): number {
  if (lowerShape === "cylinder") return 0;
  if (upperShape !== "cylinder") {
    return Math.max(0, Math.min(upper.x + upper.l, lower.x + lower.l) - Math.max(upper.x, lower.x)) *
      Math.max(0, Math.min(upper.z + upper.w, lower.z + lower.w) - Math.max(upper.z, lower.z));
  }
  const radius = Math.min(upper.l, upper.w) / 2;
  return circleRectIntersectionAreaMm2(upper.x + upper.l / 2, upper.z + upper.w / 2, radius, lower);
}

export function minFootprintHeightMm(dims: DimsMm): number {
  const { l, w, h } = aabbMm(dims);
  return Math.min(l, w, h);
}

function uniqueOrientations(
  list: Array<{ l: number; w: number; h: number; id: string }>,
): Array<{ l: number; w: number; h: number; id: string }> {
  const uniq = new Map<string, (typeof list)[0]>();
  for (const o of list) {
    const key = `${o.l}x${o.w}x${o.h}`;
    if (!uniq.has(key)) uniq.set(key, o);
  }
  return [...uniq.values()];
}

/**
 * CBM3-style rotation:
 * - horizontal: entered height stays vertical; swap length/width only (2 orientations)
 * - none: fixed entered dimensions
 * - full3d: all distinct axis permutations (up to 6)
 * uprightRequired keeps the original height vertical while allowing yaw unless
 * the caller explicitly selected the fixed `none` orientation policy.
 */
export function orientationsForBox(
  l: number,
  w: number,
  h: number,
  rotation: RotationPolicy,
  uprightRequired: boolean,
): Array<{ l: number; w: number; h: number; id: string }> {
  if (rotation === "none") {
    return [{ l, w, h, id: "LWH" }];
  }
  if (uprightRequired || rotation === "horizontal") {
    return uniqueOrientations([
      { l, w, h, id: "LWH" },
      { l: w, w: l, h, id: "WLH" },
    ]);
  }
  if (rotation === "full3d") {
    const raw = [
      { l, w, h, id: "LWH" },
      { l, h, w, id: "LHW" },
      { w, l, h, id: "WLH" },
      { w, h, l, id: "WHL" },
      { h, l, w, id: "HLW" },
      { h, w, l, id: "HWL" },
    ];
    return uniqueOrientations(raw);
  }
  return [{ l, w, h, id: "LWH" }];
}

export function rotationPolicyFromLine(rotation: string, uprightRequired: boolean): RotationPolicy {
  if (rotation === "none") return "none";
  if (uprightRequired) return "horizontal";
  if (rotation === "full_3d_allowed") return "full3d";
  return "horizontal";
}
