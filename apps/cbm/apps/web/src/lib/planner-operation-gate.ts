export type PlannerWorkerOperation = "plan" | "compare";

/** Synchronous lock for worker-backed planner operations. */
export function createPlannerOperationGate() {
  let active: PlannerWorkerOperation | null = null;

  return {
    tryAcquire(operation: PlannerWorkerOperation): boolean {
      if (active !== null) return false;
      active = operation;
      return true;
    },
    release(operation: PlannerWorkerOperation): void {
      if (active === operation) active = null;
    },
    get active(): PlannerWorkerOperation | null {
      return active;
    },
  };
}
