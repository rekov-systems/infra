"use client";

import { usePlannerStore } from "@/stores/planner-store";
import { parsePlannerSnapshot } from "./planner-snapshot";

export { createPlannerSnapshot, parsePlannerSnapshot } from "./planner-snapshot";
export type { PlannerSnapshot } from "./planner-snapshot";

export function openPlannerSnapshot(raw: string): void {
  const snapshot = parsePlannerSnapshot(raw);
  usePlannerStore.getState().loadSnapshot(snapshot);
}
