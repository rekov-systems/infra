import type { EquipmentProfile, PlanSettings } from "@cbm/domain";

export interface UiVisibility {
  showFreightFields: boolean;
  showWheelArches: boolean;
  lockRowQuantities: boolean;
}

export function computeUiVisibility(
  plan: PlanSettings,
  profile: EquipmentProfile | undefined,
): UiVisibility {
  return {
    showFreightFields: plan.freight.enabled,
    showWheelArches: profile != null && !profile.flags.isAirUld,
    lockRowQuantities: plan.planningMode === "equal_quantity_fcl",
  };
}