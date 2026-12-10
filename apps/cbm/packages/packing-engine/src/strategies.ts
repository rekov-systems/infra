export type PlacementStrategy = "extreme_points" | "maximal_rectangles" | "hybrid";

export const SORT_MODES = ["volume", "footprint", "longestEdge", "weight"] as const;
export type SortMode = (typeof SORT_MODES)[number];
