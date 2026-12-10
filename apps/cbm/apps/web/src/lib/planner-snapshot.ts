import {
  CargoLineSchema,
  LoadSpaceSelectionSchema,
  PlanSettingsSchema,
  defaultMeasurementContext,
  isLineComplete,
  PackingResultSchema,
  lineVolumeMm3,
  knownCargoWeightG,
  type CargoLine,
  type LoadSpaceSelection,
  type MeasurementContext,
  type PlanSettings,
  type PackingResult,
} from "@cbm/domain";
import { bestFitSeaProfile, EQUIPMENT_PROFILES, getProfileById } from "@cbm/catalog";
import { computeAxleWarnings, computeMetrics, resolveLoadSpace } from "@cbm/packing-engine";
import { verifyPlacementPlan } from "@cbm/plan-verifier";
import { evaluateRules } from "@cbm/rules-engine";
import { getServerLimits } from "@/lib/server-limits";
import { reconcilePlannerAccessWarnings } from "@/lib/planner-dropoff-warnings";

export interface PlannerSnapshot {
  version: 1;
  lines: CargoLine[];
  plan: PlanSettings;
  loadSpace: LoadSpaceSelection;
  measurement: MeasurementContext;
  sceneViewMode: "operational" | "realistic" | "xray";
  result?: PackingResult;
}

export function createPlannerSnapshot(input: {
  lines: CargoLine[];
  plan: PlanSettings;
  loadSpace: LoadSpaceSelection;
  measurement: MeasurementContext;
  sceneViewMode?: PlannerSnapshot["sceneViewMode"];
  result?: PackingResult | null;
}): PlannerSnapshot {
  return {
    version: 1,
    lines: input.lines,
    plan: input.plan,
    loadSpace: input.loadSpace,
    measurement: input.measurement,
    sceneViewMode: input.sceneViewMode ?? "operational",
    ...(input.result ? { result: input.result } : {}),
  };
}

export function parsePlannerSnapshot(raw: string, maxCargoLines = getServerLimits().maxCargoLines): PlannerSnapshot {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object") throw new Error("Invalid saved plan.");
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.lines) || record.lines.length === 0 || record.lines.length > maxCargoLines) {
    throw new Error(`The saved plan must contain between 1 and ${maxCargoLines} cargo rows.`);
  }
  const lines = record.lines.map((line) => CargoLineSchema.parse(line));
  if (new Set(lines.map((line) => line.lineId)).size !== lines.length) {
    throw new Error("Saved plan contains duplicate cargo row identifiers.");
  }
  const plan = PlanSettingsSchema.parse(record.plan);
  const loadSpace = LoadSpaceSelectionSchema.parse(record.loadSpace);
  if (loadSpace.mode === "manual_profile" && !getProfileById(loadSpace.profileId)) {
    throw new Error("Saved load-space profile does not exist.");
  }
  const measurementRaw = record.measurement;
  let measurement = defaultMeasurementContext();
  if (measurementRaw && typeof measurementRaw === "object") {
    const candidate = measurementRaw as Record<string, unknown>;
    if (
      (candidate.lengthSystem === "metric" || candidate.lengthSystem === "imperial") &&
      (candidate.weightSystem === "metric" || candidate.weightSystem === "imperial")
    ) {
      measurement = {
        lengthSystem: candidate.lengthSystem,
        weightSystem: candidate.weightSystem,
      };
    }
  }
  const sceneViewMode: PlannerSnapshot["sceneViewMode"] =
    record.sceneViewMode === "realistic" || record.sceneViewMode === "xray"
      ? record.sceneViewMode
      : "operational";
  let result: PackingResult | undefined;
  if (record.result != null) {
    const candidate = PackingResultSchema.parse(record.result);
    const lineById = new Map(lines.map((line) => [line.lineId, line]));
    const used = new Set<string>();
    const orders = new Set<number>();
    const requested = lines.filter(isLineComplete).reduce((sum, line) => sum + line.quantity, 0);
    if (candidate.placed !== candidate.placements.length || candidate.requested !== requested || candidate.unplaced !== candidate.requested - candidate.placed) throw new Error("Invalid saved placement totals.");
    for (const placement of candidate.placements) {
      const line = lineById.get(placement.lineId); const key = `${placement.lineId}:${placement.instanceIndex}`;
      if (!line || placement.instanceIndex >= line.quantity || used.has(key) || orders.has(placement.placementOrder) || (!plan.allowMultipleContainers && (placement.containerIndex ?? 0) !== 0) || (plan.allowMultipleContainers && (placement.containerIndex ?? 0) >= plan.maxContainers)) throw new Error("Invalid saved cargo placement.");
      used.add(key); orders.add(placement.placementOrder);
    }
    const placements: PackingResult["placements"] = candidate.placements.map((placement) => {
      const unitWeightG = lineById.get(placement.lineId)?.unitWeightG;
      if (unitWeightG == null) {
        // Older snapshots may contain weightG: 0 because unknown mass was
        // previously coerced to zero. Treat the cargo row as authoritative and
        // remove that fabricated value while reopening the plan.
        const { weightG: _unknownWeight, ...withoutWeight } = placement;
        return withoutWeight;
      }
      return { ...placement, weightG: unitWeightG };
    });
    const estimatedVolumeM3 = lines.reduce((sum, line) => sum + lineVolumeMm3(line) / 1e9, 0);
    const estimatedWeightG = knownCargoWeightG(lines) ?? 0;
    const profileId = loadSpace.mode === "manual_profile" ? loadSpace.profileId : loadSpace.mode === "custom" ? "custom" : bestFitSeaProfile(estimatedVolumeM3, estimatedWeightG, lines).id;
    const baseProfile = getProfileById(profileId) ?? EQUIPMENT_PROFILES[0]!;
    const profile = loadSpace.mode === "custom" ? { ...baseProfile, id: "custom", innerMm: loadSpace.innerMm, payloadG: loadSpace.payloadG } : baseProfile;
    const resolved = resolveLoadSpace(profile, plan, profile.id);
    const equipmentWarnings = evaluateRules({
      lines,
      profile,
      plan,
      measurement,
      mode: "planner",
    });
    const blockingWarnings = equipmentWarnings.filter((warning) => [
      "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS",
      "DOOR_CARGO_NO_ORIENTATION_FITS",
      "PALLETIZATION_REQUIRED",
    ].includes(warning.code));
    if (blockingWarnings.some((warning) => warning.code === "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS")) {
      throw new Error("Saved equipment restrictions exceed the selected load-space bounds.");
    }
    if (blockingWarnings.some((warning) => warning.code === "DOOR_CARGO_NO_ORIENTATION_FITS")) {
      throw new Error("Saved cargo has no permitted orientation that fits the selected door opening.");
    }
    if (blockingWarnings.some((warning) => warning.code === "PALLETIZATION_REQUIRED")) {
      throw new Error("Saved cargo requires palletization before it can be placed.");
    }
    const blocked = resolved.blockedVolumes.map(({ x, y, z, l, w, h }) => ({ xMm: x, yMm: y, zMm: z, lengthMm: l, widthMm: w, heightMm: h }));
    const containerIds = [...new Set(placements.map((placement) => placement.containerIndex ?? 0))];
    const violations = containerIds.flatMap((containerIndex) => verifyPlacementPlan({ placements: placements.filter((placement) => (placement.containerIndex ?? 0) === containerIndex), lines, space: resolved.space, settings: plan, blockedVolumes: blocked }).violations);
    if (violations.length) throw new Error("Saved placement does not pass cargo and load-space validation.");
    const lineMap = new Map(lines.map((line) => [line.lineId, line]));
    let weightG = 0; let volumeUsedMm3 = 0;
    for (const placement of placements) {
      const line = lineMap.get(placement.lineId)!; const itemWeight = placement.weightG ?? line.unitWeightG ?? 0;
      weightG += itemWeight;
      // A placement stores its oriented bounding box; cylinders occupy less
      // volume than that box. Use the source row's exact per-item volume.
      volumeUsedMm3 += line.quantity > 0 ? lineVolumeMm3(line) / line.quantity : 0;
    }
    const engineWarnings = candidate.warnings.filter((warning) => ["UNPLACED_ITEMS", "SEARCH_BUDGET_EXHAUSTED"].includes(warning.code));
    result = { ...candidate, placements, warnings: [...reconcilePlannerAccessWarnings([...engineWarnings, ...equipmentWarnings], lines, placements, profile).filter((warning) => !["AXLE_MODEL_REQUIRED", "AXLE_SUPPORT_SPAN_EXCEEDED", "AXLE_LIMIT_EXCEEDED"].includes(warning.code)), ...computeAxleWarnings(placements, plan.equipmentOverrides.axleModel, lines)], metrics: computeMetrics(placements, weightG, volumeUsedMm3, resolved.space, plan.equipmentOverrides.axleModel, lines), containerSummaries: containerIds.sort((a, b) => a - b).map((index) => {
      const inContainer = placements.filter((placement) => (placement.containerIndex ?? 0) === index);
      return { index, placed: inContainer.length, volumeUsedMm3: inContainer.reduce((sum, placement) => { const line = lineMap.get(placement.lineId); return sum + (line && line.quantity > 0 ? lineVolumeMm3(line) / line.quantity : 0); }, 0), weightG: inContainer.reduce((sum, placement) => sum + (placement.weightG ?? lineMap.get(placement.lineId)?.unitWeightG ?? 0), 0) };
    }) };
  }
  return { version: 1, lines, plan, loadSpace, measurement, sceneViewMode, ...(result ? { result } : {}) };
}
