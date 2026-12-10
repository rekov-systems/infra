/** Canonical internal storage: micrometres and milligrams (integers). */
export const UM_PER_MM = 1000;
export const MG_PER_G = 1000;

export function mmToUm(mm: number): number {
  return Math.round(mm * UM_PER_MM);
}

export function umToMm(um: number): number {
  return Math.round(um / UM_PER_MM);
}

export function gToMg(g: number): number {
  return Math.round(g * MG_PER_G);
}

export function mgToG(mg: number): number {
  return mg / MG_PER_G;
}

export function um3ToMm3(um3: bigint | number): number {
  const n = typeof um3 === "bigint" ? Number(um3) : um3;
  return n / UM_PER_MM ** 3;
}