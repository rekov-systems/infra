export type LengthSystem = "metric" | "imperial";
export type WeightSystem = "metric" | "imperial";

export interface MeasurementContext {
  lengthSystem: LengthSystem;
  weightSystem: WeightSystem;
}

export const MM_PER_CM = 10;
export const MM_PER_INCH = 25.4;
export const G_PER_KG = 1000;
export const G_PER_LB = 453.59237;
export const MM3_PER_M3 = 1_000_000_000;

export function mmToDisplayLength(mm: number, ctx: MeasurementContext): number {
  if (ctx.lengthSystem === "metric") return mm / MM_PER_CM;
  return mm / MM_PER_INCH;
}

export function displayLengthToMm(value: number, ctx: MeasurementContext): number {
  if (ctx.lengthSystem === "metric") return Math.round(value * MM_PER_CM);
  return Math.round(value * MM_PER_INCH);
}

export function gToDisplayWeight(g: number, ctx: MeasurementContext): number {
  if (ctx.weightSystem === "metric") return g / G_PER_KG;
  return g / G_PER_LB;
}

export function displayWeightToG(value: number, ctx: MeasurementContext): number {
  if (ctx.weightSystem === "metric") return Math.round(value * G_PER_KG);
  return Math.round(value * G_PER_LB);
}

export function mm3ToM3(mm3: number): number {
  return mm3 / MM3_PER_M3;
}

export function m3ToFt3(m3: number): number {
  return m3 * 35.314666721;
}

export function kgToLb(kg: number): number {
  return kg * 2.2046226218;
}

export function defaultMeasurementContext(): MeasurementContext {
  return { lengthSystem: "metric", weightSystem: "metric" };
}

export function lengthUnitLabel(ctx: MeasurementContext): string {
  return ctx.lengthSystem === "metric" ? "cm" : "in";
}

export function weightUnitLabel(ctx: MeasurementContext): string {
  return ctx.weightSystem === "metric" ? "kg" : "lb";
}

export function inputUnitsLabel(ctx: MeasurementContext): string {
  return `${lengthUnitLabel(ctx)} / ${weightUnitLabel(ctx)}`;
}