import type { LoadingPermissions } from "./schemas";
import type { PlanSettings } from "./schemas";

export interface IndustryPreset {
  id: string;
  label: string;
  rowDefaults: Partial<LoadingPermissions>;
  planPatch: Partial<PlanSettings>;
}

export const INDUSTRY_PRESETS: IndustryPreset[] = [
  {
    id: "custom",
    label: "Custom rules",
    rowDefaults: {},
    planPatch: {},
  },
  {
    id: "paper_rolls",
    label: "Paper rolls",
    rowDefaults: { uprightRequired: true, stackable: false, rotation: "horizontal_only" },
    planPatch: {},
  },
  {
    id: "barrels",
    label: "Barrels",
    rowDefaults: { uprightRequired: true, stackable: true, rotation: "horizontal_only" },
    planPatch: {},
  },
  {
    id: "furniture",
    label: "Furniture",
    rowDefaults: {
      fragile: true,
      stackable: false,
      rotation: "horizontal_only",
      uprightRequired: true,
    },
    planPatch: {
      globalRules: {
        keepGroupsSeparate: false,
        strictStopOrder: false,
        allowPartialSupport: false,
        preferEasyUnloading: true,
        partialSupportThreshold: 0.75,
      },
    },
  },
  {
    id: "mixed_warehouse",
    label: "Mixed warehouse picks",
    rowDefaults: {},
    planPatch: {
      globalRules: {
        keepGroupsSeparate: true,
        strictStopOrder: true,
        allowPartialSupport: false,
        preferEasyUnloading: true,
        partialSupportThreshold: 0.75,
      },
    },
  },
];

export function getIndustryPreset(id: string): IndustryPreset {
  return INDUSTRY_PRESETS.find((p) => p.id === id) ?? INDUSTRY_PRESETS[0];
}