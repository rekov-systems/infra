import { createEmptyCargoLine, PlanSettingsSchema, type CargoLine } from "@cbm/domain";

/** CBM3 documented example: 45 cartons + 10 cases in 20DC, 55 placed */
export function cbm3TwentyDc55Lines(): CargoLine[] {
  const cartons = createEmptyCargoLine("cartons");
  cartons.name = "Carton";
  cartons.lengthMm = 600;
  cartons.widthMm = 800;
  cartons.heightMm = 400;
  cartons.quantity = 45;
  cartons.unitWeightG = 20_000;

  const cases = createEmptyCargoLine("cases");
  cases.name = "Case";
  cases.lengthMm = 1000;
  cases.widthMm = 1200;
  cases.heightMm = 1000;
  cases.quantity = 10;
  cases.unitWeightG = 125_000;

  return [cases, cartons];
}

export const cbm3TwentyDcPlanSettings = PlanSettingsSchema.parse({
  packingMethod: "max_volume",
  globalRules: {
    keepGroupsSeparate: false,
    strictStopOrder: false,
    allowPartialSupport: true,
    preferEasyUnloading: false,
    partialSupportThreshold: 0.75,
  },
});