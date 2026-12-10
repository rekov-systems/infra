import type { PackingMethod } from "./packing-types";

/** Packing methods exposed in the planner UI. Experimental methods carry an explicit caveat. */
export const SHIPPED_PACKING_METHODS: Array<{ id: PackingMethod; label: string }> = [
  { id: "max_volume", label: "Max Volume" },
  { id: "max_volume_v2", label: "Max Volume v2 (experimental)" },
  { id: "best_balance", label: "Best Balance" },
  { id: "easy_loading", label: "Easy Loading" },
  { id: "stability_first", label: "Stability First" },
  { id: "route_first", label: "Route First" },
  { id: "sequence_feasible", label: "Sequence Feasible" },
  { id: "deeper_search", label: "Deeper Search" },
  { id: "pro_optimization", label: "PRO Optimization" },
  { id: "layer_build", label: "Layer Build" },
  { id: "axle_aware", label: "Axle-aware planning" },
];
