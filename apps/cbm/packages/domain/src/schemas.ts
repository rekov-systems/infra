import { z } from "zod";
import { TECH_LIMITS } from "./limits";

export const ProductCategorySchema = z.enum([
  "electronics",
  "furniture",
  "clothing",
  "food",
  "industrial",
  "other",
]);

export const RotationModeSchema = z.enum(["horizontal_only", "full_3d_allowed", "none"]);
export const PalletModeSchema = z.enum([
  "none",
  "pallet_required",
  "floor_load_ok",
  "already_on_pallet",
]);

export const PalletSharePolicySchema = z.enum(["allow", "forbid", "same_row_only"]);
export const LoadedPalletSchema = z.object({
  palletTypeId: z.string(),
  baseHeightMm: z.number().int().nonnegative().default(0),
  tareWeightG: z.number().int().nonnegative().default(0),
  loadedHeightMm: z.number().int().positive(),
});

export const LoadingPermissionsSchema = z.object({
  rotation: RotationModeSchema.default("horizontal_only"),
  uprightRequired: z.boolean().default(false),
  stackable: z.boolean().default(true),
  fragile: z.boolean().default(false),
  maxStackLayers: z.number().int().positive().optional(),
  maxStackKg: z.number().nonnegative().optional(),
  palletMode: PalletModeSchema.default("none"),
});

export const CargoLineSchema = z.object({
  lineId: z.string(),
  name: z.string().default(""),
  category: ProductCategorySchema.default("other"),
  sku: z.string().optional(),
  color: z.string().optional(),
  groupId: z.string().optional(),
  groupName: z.string().optional(),
  stopOrder: z.number().int().positive().optional(),
  stopName: z.string().optional(),
  shape: z.enum(["box", "cylinder"]),
  lengthMm: z.number().int().nonnegative().default(0),
  widthMm: z.number().int().nonnegative().default(0),
  heightMm: z.number().int().nonnegative().default(0),
  diameterMm: z.number().int().nonnegative().optional(),
  quantity: z.number().int().nonnegative().default(1),
  unitWeightG: z.number().int().nonnegative().optional(),
  permissions: LoadingPermissionsSchema.default({}),
  loadPriority: z.number().int().optional(),
  loadNote: z.string().optional(),
  lineCode: z.string().optional(),
  supportProfilePro: z.enum(["auto", "strict", "relaxed"]).default("auto"),
  palletTypeId: z.string().optional(),
  maxLoadedPalletHeightMm: z.number().int().positive().optional(),
  palletSharePolicy: PalletSharePolicySchema.default("allow"),
  mixingGroup: z.string().optional(),
  loadedPallet: LoadedPalletSchema.optional(),
});

export const GlobalRulesSchema = z.object({
  keepGroupsSeparate: z.boolean().default(false),
  strictStopOrder: z.boolean().default(false),
  allowPartialSupport: z.boolean().default(false),
  preferEasyUnloading: z.boolean().default(false),
  partialSupportThreshold: z.number().min(0).max(1).default(0.75),
});

export const TransportModeSchema = z.enum(["sea", "air", "road", "rail"]);

export const PlanningModeSchema = z.enum(["standard", "equal_quantity_fcl"]);

export const PackingMethodSchema = z.enum([
  "greedy",
  "max_volume",
  "best_balance",
  "easy_loading",
  "stability_first",
  "route_first",
  "deeper_search",
  "pro_optimization",
  "max_volume_v2",
  "layer_build",
  "sequence_feasible",
  "axle_aware",
]);

export const EquipmentOverrideSchema = z.object({
  doorClearWidthMm: z.number().int().nonnegative().optional(),
  doorClearHeightMm: z.number().int().nonnegative().optional(),
  wheelArch: z
    .object({
      startXMm: z.number().int().nonnegative(),
      lengthMm: z.number().int().positive(),
      intrusionPerSideMm: z.number().int().nonnegative(),
      heightMm: z.number().int().positive(),
    })
    .optional(),
  axleModel: z.object({
    frontXMm: z.number().int().nonnegative(),
    rearXMm: z.number().int().positive(),
    frontBaseLoadG: z.number().int().nonnegative(),
    rearBaseLoadG: z.number().int().nonnegative(),
    frontLimitG: z.number().int().positive(),
    rearLimitG: z.number().int().positive(),
  }).refine((model) => model.frontXMm < model.rearXMm, "Front support must be before rear support").optional(),
  obstacles: z
    .array(
      z.object({
        id: z.string(),
        xMm: z.number().int(),
        yMm: z.number().int(),
        zMm: z.number().int(),
        lengthMm: z.number().int().positive(),
        widthMm: z.number().int().positive(),
        heightMm: z.number().int().positive(),
      }),
    )
    .default([]),
});

export const PlanSettingsSchema = z.object({
  transportMode: TransportModeSchema.default("sea"),
  planningMode: PlanningModeSchema.default("standard"),
  globalRules: GlobalRulesSchema.default({}),
  industryPresetId: z.string().default("custom"),
  freight: z
    .object({
      enabled: z.boolean().default(false),
      ratePerWM: z.number().nonnegative().default(0),
      currency: z.string().default("USD"),
      rateBasis: z.enum(["wm", "chargeable_kg"]).default("wm"),
      divisor: z.number().positive().default(6000),
      fuelPct: z.number().nonnegative().default(0),
      fees: z.number().nonnegative().default(0),
      quoteId: z.string().default(""),
      quoteName: z.string().default(""),
      quoteValidFrom: z.string().default(""),
      quoteValidTo: z.string().default(""),
    })
    .default({}),
  packingMethod: PackingMethodSchema.default("greedy"),
  allowMultipleContainers: z.boolean().default(false),
  maxContainers: z.number().int().min(1).max(TECH_LIMITS.maxContainers).default(10),
  searchBudgetMs: z.number().int().min(1).max(TECH_LIMITS.maxSearchBudgetMs).default(90_000),
  equipmentOverrides: EquipmentOverrideSchema.default({}),
});

export const LoadSpaceSelectionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("best_fit_sea") }),
  z.object({ mode: z.literal("manual_profile"), profileId: z.string() }),
  z.object({
    mode: z.literal("custom"),
    innerMm: z.object({ l: z.number().int().positive(), w: z.number().int().positive(), h: z.number().int().positive() }),
    payloadG: z.number().int().positive(),
  }),
]);

export const EffectiveLoadSpaceSchema = z.object({
  originMm: z.object({ x: z.number().int(), y: z.number().int(), z: z.number().int() }),
  innerMm: z.object({ l: z.number().int().positive(), w: z.number().int().positive(), h: z.number().int().positive() }),
  maxPayloadG: z.number().int().positive(),
  profileId: z.string().min(1).max(128),
});

export const BlockedVolumeMmSchema = z.object({
  xMm: z.number().int(), yMm: z.number().int(), zMm: z.number().int(),
  lengthMm: z.number().int().positive(), widthMm: z.number().int().positive(), heightMm: z.number().int().positive(),
});

export const EquipmentProfileSchema = z.object({
  id: z.string(),
  label: z.string(),
  shortCode: z.string(),
  category: z.enum(["sea", "road", "air", "rail", "custom"]),
  innerMm: z.object({
    l: z.number().int().positive(),
    w: z.number().int().positive(),
    h: z.number().int().positive(),
  }),
  payloadG: z.number().int().positive(),
  usableVolumeM3Official: z.number().positive().optional(),
  doorMm: z
    .object({
      clearW: z.number().int().positive(),
      clearH: z.number().int().positive(),
    })
    .optional(),
  flags: z.object({
    isAirUld: z.boolean().default(false),
    supportsAxleCards: z.boolean().default(false),
  }),
});

export const PackCalculationRequestSchema = z.object({
  lines: z.array(CargoLineSchema).min(1).max(TECH_LIMITS.maxCargoLines),
  space: EffectiveLoadSpaceSchema,
  settings: PlanSettingsSchema,
  method: PackingMethodSchema,
  profile: EquipmentProfileSchema.optional(),
  budgetMs: z.number().int().min(1).max(TECH_LIMITS.workerTimeoutMs).optional(),
  blockedVolumes: z.array(BlockedVolumeMmSchema).max(500).optional(),
}).superRefine((request, context) => {
  const itemCount = request.lines.reduce((sum, line) => sum + line.quantity, 0);
  if (itemCount > TECH_LIMITS.maxExpandedPackingItems) {
    context.addIssue({ code: "custom", path: ["lines"], message: "PACK_ITEM_LIMIT_EXCEEDED" });
  }
});

export const RuleWarningCodeSchema = z.enum([
  "VOLUME_EXCEEDS_USABLE",
  "PAYLOAD_EXCEEDS",
  "HEIGHT_NO_ORIENTATION_FITS",
  "DOOR_NOT_VERIFIED",
  "DOOR_CARGO_NO_ORIENTATION_FITS",
  "PLACEMENT_DOOR_OPENING_EXCEEDED",
  "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS",
  "PALLET_FULL3D_BLOCKED",
  "PALLETIZATION_REQUIRED",
  "WHEEL_ARCH_IGNORED_AIR",
  "CAPACITY_NOT_FIT_PROOF",
  "CHARGEABLE_WM_APPLIED",
  "UNPLACED_ITEMS",
  "MISSING_UNIT_WEIGHT",
  "SEARCH_BUDGET_EXHAUSTED",
  "UNKNOWN_LINE",
  "DUPLICATE_INSTANCE",
  "DUPLICATE_PLACEMENT_ORDER",
  "INSTANCE_OUT_OF_RANGE",
  "PLACEMENT_WEIGHT_MISMATCH",
  "INVALID_PLACEMENT_GEOMETRY",
  "OUT_OF_SPACE",
  "OVERLAP",
  "UPRIGHT_REQUIRED",
  "ORIENTATION_NOT_ALLOWED",
  "NOT_STACKABLE",
  "ON_NON_STACKABLE",
  "ON_FRAGILE",
  "MAX_STACK_LAYERS_EXCEEDED",
  "MAX_STACK_WEIGHT_EXCEEDED",
  "STACK_WEIGHT_UNASSESSED",
  "INSUFFICIENT_SUPPORT",
  "UNBALANCED_RIGID_SUPPORT",
  "GROUPS_NOT_SEPARATE",
  "PAYLOAD_EXCEEDED",
  "DROP_OFF_ORDER_BLOCKED",
  "LOADING_ACCESS_BLOCKED",
  "AXLE_MODEL_REQUIRED",
  "AXLE_SUPPORT_SPAN_EXCEEDED",
  "AXLE_LIMIT_EXCEEDED",
]);

export const RuleWarningSchema = z.object({
  code: RuleWarningCodeSchema,
  severity: z.enum(["info", "warn", "error", "hard"]),
  lineId: z.string().optional(),
  message: z.string(),
});

export type CargoLine = z.infer<typeof CargoLineSchema>;
export type PlanSettings = z.infer<typeof PlanSettingsSchema>;
export type LoadingPermissions = z.infer<typeof LoadingPermissionsSchema>;
export type EquipmentProfile = z.infer<typeof EquipmentProfileSchema>;
export type LoadSpaceSelection = z.infer<typeof LoadSpaceSelectionSchema>;
export type RuleWarning = z.infer<typeof RuleWarningSchema>;
