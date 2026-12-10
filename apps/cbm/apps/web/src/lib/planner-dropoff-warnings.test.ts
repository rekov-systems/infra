import { describe, expect, it } from "vitest";
import { getProfileById } from "@cbm/catalog";
import { createEmptyCargoLine } from "@cbm/domain";
import { reconcilePlannerAccessWarnings } from "./planner-dropoff-warnings";

describe("reconcilePlannerAccessWarnings", () => {
  const profile = getProfileById("20DC")!;
  const earlier = Object.assign(createEmptyCargoLine("early"), {
    lengthMm: 600, widthMm: 400, heightMm: 400, stopOrder: 1,
  });
  const later = Object.assign(createEmptyCargoLine("late"), {
    lengthMm: 600, widthMm: 400, heightMm: 400, stopOrder: 2,
  });
  const placement = (lineId: string, xMm: number, placementOrder = xMm) => ({
    lineId, instanceIndex: 0, xMm, yMm: 0, zMm: 0,
    lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder,
  });
  const staleWarning = {
    code: "DROP_OFF_ORDER_BLOCKED" as const,
    severity: "warn" as const,
    lineId: "early",
    message: "stale saved warning",
  };

  it("recomputes the route warning when saved placements block an earlier stop", () => {
    const warnings = reconcilePlannerAccessWarnings([], [earlier, later], [placement("early", 0), placement("late", 1000)], profile);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe("DROP_OFF_ORDER_BLOCKED");
    expect(warnings[0]?.lineId).toBe("early");
  });

  it("removes a saved route warning after the restored layout clears the lane", () => {
    const warnings = reconcilePlannerAccessWarnings([staleWarning], [earlier, later], [placement("early", 1000), placement("late", 0)], profile);
    expect(warnings).toEqual([]);
  });

  it("rebuilds loading access warnings and removes stale ones when the path is clear", () => {
    const noStops = [{ ...earlier, stopOrder: undefined }, { ...later, stopOrder: undefined }];
    const blocked = reconcilePlannerAccessWarnings([], noStops, [
      placement("early", 1000, 0), placement("late", 0, 1),
    ], profile);
    expect(blocked.map((warning) => [warning.code, warning.lineId])).toEqual([["LOADING_ACCESS_BLOCKED", "late"]]);

    const staleLoading = { code: "LOADING_ACCESS_BLOCKED" as const, severity: "warn" as const, lineId: "late", message: "stale" };
    const clear = reconcilePlannerAccessWarnings([staleLoading], noStops, [
      placement("early", 0, 0), placement("late", 1000, 1),
    ], profile);
    expect(clear).toEqual([]);
  });
});
