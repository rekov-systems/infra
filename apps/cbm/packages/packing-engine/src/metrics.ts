import type { Placement, PackingMetrics } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";

export function computeCenterOfGravity(
  placements: Placement[],
  lines?: import("@cbm/domain").CargoLine[],
): { x: number; y: number; z: number } | undefined {
  const linesById = new Map(lines?.map((line) => [line.lineId, line]));
  let sumG = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const placement of placements) {
    const line = linesById.get(placement.lineId);
    const weightG = line ? line.unitWeightG ?? undefined : placement.weightG;
    if (weightG == null) return undefined;
    cx += (placement.xMm + placement.lengthMm / 2) * weightG;
    cy += (placement.yMm + placement.heightMm / 2) * weightG;
    cz += (placement.zMm + placement.widthMm / 2) * weightG;
    sumG += weightG;
  }
  return placements.length > 0 && sumG > 0
    ? { x: cx / sumG, y: cy / sumG, z: cz / sumG }
    : undefined;
}

export function computeMetrics(
  placements: Placement[],
  weightG: number,
  volumeMm3: number,
  space: EffectiveLoadSpace,
  axleModel?: import("@cbm/domain").PlanSettings["equipmentOverrides"]["axleModel"],
  lines?: import("@cbm/domain").CargoLine[],
): PackingMetrics {
  const cog = computeCenterOfGravity(placements, lines);

  const containerIds = new Set(placements.map((placement) => placement.containerIndex ?? 0));
  // One axle model describes one physical vehicle. Never combine cargo from
  // multiple generated vehicles into a single set of reactions.
  const axleAssessment = axleModel && placements.length && containerIds.size === 1
    ? computeAxleLoads(placements, axleModel, lines)
    : null;
  return {
    volumeUsedMm3: volumeMm3,
    weightG,
    ...(cog ? { cogMm: cog } : {}),
    ...(axleAssessment && !axleAssessment.outsideSupportSpan && !axleAssessment.missingWeight
      ? { axleLoads: axleAssessment.loads }
      : {}),
  };
}

export function computeAxleLoads(
  placements: Placement[],
  model: NonNullable<import("@cbm/domain").PlanSettings["equipmentOverrides"]["axleModel"]>,
  lines?: import("@cbm/domain").CargoLine[],
): {
  loads: Array<{ axleIndex: number; loadKg: number; limitKg: number }>;
  outsideSupportSpan: boolean;
  missingWeight: boolean;
} {
  const span = model.rearXMm - model.frontXMm;
  let frontG = model.frontBaseLoadG;
  let rearG = model.rearBaseLoadG;
  let outsideSupportSpan = false;
  let missingWeight = false;
  const linesById = new Map(lines?.map((line) => [line.lineId, line]));
  for (const placement of placements) {
    const line = linesById.get(placement.lineId);
    const weightG = line ? line.unitWeightG ?? undefined : placement.weightG;
    if (weightG == null) { missingWeight = true; continue; }
    const centerX = placement.xMm + placement.lengthMm / 2;
    if (centerX < model.frontXMm || centerX > model.rearXMm) {
      outsideSupportSpan = true;
      continue;
    }
    const rearShare = (centerX - model.frontXMm) / span;
    rearG += weightG * rearShare;
    frontG += weightG * (1 - rearShare);
  }
  return {
    loads: [
      { axleIndex: 0, loadKg: frontG / 1000, limitKg: model.frontLimitG / 1000 },
      { axleIndex: 1, loadKg: rearG / 1000, limitKg: model.rearLimitG / 1000 },
    ],
    outsideSupportSpan,
    missingWeight,
  };
}

export function computeAxleWarnings(
  placements: Placement[],
  model: NonNullable<import("@cbm/domain").PlanSettings["equipmentOverrides"]["axleModel"]> | undefined,
  lines?: import("@cbm/domain").CargoLine[],
): Array<{ code: "AXLE_MODEL_REQUIRED" | "AXLE_SUPPORT_SPAN_EXCEEDED" | "AXLE_LIMIT_EXCEEDED"; severity: "warn" | "error"; message: string }> {
  if (!model || !placements.length) return [];
  const byContainer = new Map<number, Placement[]>();
  for (const placement of placements) {
    const index = placement.containerIndex ?? 0;
    const items = byContainer.get(index);
    if (items) items.push(placement);
    else byContainer.set(index, [placement]);
  }
  const warnings: Array<{ code: "AXLE_MODEL_REQUIRED" | "AXLE_SUPPORT_SPAN_EXCEEDED" | "AXLE_LIMIT_EXCEEDED"; severity: "warn" | "error"; message: string }> = [];
  for (const items of byContainer.values()) {
    const axle = computeAxleLoads(items, model, lines);
    if (axle.missingWeight) warnings.push({ code: "AXLE_MODEL_REQUIRED", severity: "warn", message: "Axle assessment needs a known unit weight for every placed cargo item." });
    else if (axle.outsideSupportSpan) warnings.push({ code: "AXLE_SUPPORT_SPAN_EXCEEDED", severity: "error", message: "At least one cargo center lies outside the configured support span; axle reactions were not assessed." });
    else if (axle.loads.some((load) => load.loadKg > load.limitKg)) warnings.push({ code: "AXLE_LIMIT_EXCEEDED", severity: "error", message: "A calculated static axle-group load exceeds its configured limit." });
  }
  return [...new Map(warnings.map((warning) => [warning.code, warning])).values()];
}
