import { describe, expect, it } from "vitest";
import { createPlannerOperationGate } from "./planner-operation-gate";

describe("planner worker operation gate", () => {
  it("allows one worker-backed operation at a time", () => {
    const gate = createPlannerOperationGate();

    expect(gate.tryAcquire("plan")).toBe(true);
    expect(gate.tryAcquire("compare")).toBe(false);
    expect(gate.active).toBe("plan");
  });

  it("only lets the active operation release its lock", () => {
    const gate = createPlannerOperationGate();

    expect(gate.tryAcquire("compare")).toBe(true);
    gate.release("plan");
    expect(gate.active).toBe("compare");
    gate.release("compare");
    expect(gate.active).toBeNull();
    expect(gate.tryAcquire("plan")).toBe(true);
  });
});
