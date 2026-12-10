import { createEmptyCargoLine, PlanSettingsSchema } from "@cbm/domain";

/** Dense load: uniform small cartons — benefits from MR + seed ordering */
export function manySmallCartonLines(quantity = 120) {
  const line = createEmptyCargoLine("small");
  line.lengthMm = 400;
  line.widthMm = 400;
  line.heightMm = 400;
  line.quantity = quantity;
  return [line];
}

export const densePlanSettings = PlanSettingsSchema.parse({
  globalRules: {
    allowPartialSupport: true,
    partialSupportThreshold: 0.8,
    preferEasyUnloading: false,
    keepGroupsSeparate: false,
    strictStopOrder: false,
  },
});