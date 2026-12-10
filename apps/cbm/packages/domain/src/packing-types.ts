import type { RuleWarning } from "./schemas";
import { z } from "zod";
import { RuleWarningSchema } from "./schemas";

export const PlacementSchema = z.object({
  lineId: z.string().min(1).max(128), instanceIndex: z.number().int().nonnegative(),
  // Circle tangencies can produce sub-millimetre coordinates even though
  // cargo dimensions remain whole millimetres.
  xMm: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER), yMm: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER), zMm: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
  lengthMm: z.number().safe().int().positive(), widthMm: z.number().safe().int().positive(), heightMm: z.number().safe().int().positive(),
  shape: z.enum(["box", "cylinder"]).optional(),
  orientationId: z.string().max(128), placementOrder: z.number().int().nonnegative(),
  supportRatio: z.number().finite().optional(), weightG: z.number().safe().int().nonnegative().optional(),
  containerIndex: z.number().int().nonnegative().optional(),
});

export const PackingResultSchema = z.object({
  requested: z.number().int().nonnegative(), placed: z.number().int().nonnegative(), unplaced: z.number().int().nonnegative(),
  placements: z.array(PlacementSchema).max(100_000), warnings: z.array(RuleWarningSchema).max(10_000),
  metrics: z.object({ volumeUsedMm3: z.number().finite().nonnegative(), weightG: z.number().finite().nonnegative(),
    cogMm: z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() }).optional(),
    axleLoads: z.array(z.object({ axleIndex: z.number().int().nonnegative(), loadKg: z.number().finite().nonnegative(), limitKg: z.number().finite().nonnegative().optional() })).optional(),
  }), methodUsed: z.string().max(128), elapsedMs: z.number().finite().nonnegative(), seed: z.number().finite(),
  containerSummaries: z.array(z.object({ index: z.number().int().nonnegative(), placed: z.number().int().nonnegative(), volumeUsedMm3: z.number().finite().nonnegative(), weightG: z.number().finite().nonnegative() })).optional(),
});

export interface Placement {
  lineId: string;
  instanceIndex: number;
  xMm: number;
  yMm: number;
  zMm: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  /** Optional for compatibility with plans saved before shape-aware placement. */
  shape?: "box" | "cylinder";
  orientationId: string;
  placementOrder: number;
  supportRatio?: number;
  weightG?: number;
  /** Zero-based load-space index for plans split across identical units. */
  containerIndex?: number;
}

export interface PackingMetrics {
  volumeUsedMm3: number;
  weightG: number;
  cogMm?: { x: number; y: number; z: number };
  axleLoads?: Array<{ axleIndex: number; loadKg: number; limitKg?: number }>;
}

export interface PackingResult {
  requested: number;
  placed: number;
  unplaced: number;
  placements: Placement[];
  warnings: RuleWarning[];
  metrics: PackingMetrics;
  methodUsed: string;
  elapsedMs: number;
  seed: number;
  containerSummaries?: Array<{ index: number; placed: number; volumeUsedMm3: number; weightG: number }>;
}

export interface EffectiveLoadSpace {
  originMm: { x: number; y: number; z: number };
  innerMm: { l: number; w: number; h: number };
  maxPayloadG: number;
  profileId: string;
}

export interface BlockedVolumeMm {
  xMm: number;
  yMm: number;
  zMm: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}

export interface PackingRequest {
  lines: import("./schemas").CargoLine[];
  space: EffectiveLoadSpace;
  settings: import("./schemas").PlanSettings;
  method: PackingMethod;
  seed?: number;
  budgetMs?: number;
  blockedVolumes?: BlockedVolumeMm[];
}

export type PackingMethod =
  | "greedy"
  | "max_volume"
  | "best_balance"
  | "easy_loading"
  | "stability_first"
  | "route_first"
  | "deeper_search"
  | "pro_optimization"
  | "max_volume_v2"
  | "layer_build"
  | "sequence_feasible"
  | "axle_aware";
