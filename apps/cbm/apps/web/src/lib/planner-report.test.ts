import { describe, expect, it } from "vitest";
import { createEmptyCargoLine, type PackingResult } from "@cbm/domain";
import { containerReportTotals } from "./planner-report";

describe("containerReportTotals", () => {
  it("rebuilds multi-container PDF totals from placements when cached summaries are absent", () => {
    const line = Object.assign(createEmptyCargoLine("case"), {
      lengthMm: 1_000,
      widthMm: 500,
      heightMm: 400,
      quantity: 2,
      unitWeightG: 12_500,
    });
    const placement = {
      lineId: "case",
      instanceIndex: 1,
      xMm: 0,
      yMm: 0,
      zMm: 0,
      lengthMm: 1_000,
      widthMm: 500,
      heightMm: 400,
      orientationId: "LWH",
      placementOrder: 1,
      containerIndex: 1,
    };
    const result: PackingResult = {
      requested: 2,
      placed: 2,
      unplaced: 0,
      placements: [{ ...placement, instanceIndex: 0, placementOrder: 0, containerIndex: 0 }, placement],
      warnings: [],
      metrics: { volumeUsedMm3: 400_000_000, weightG: 25_000 },
      methodUsed: "greedy",
      elapsedMs: 1,
      seed: 1,
    };

    expect(containerReportTotals(result, [line], 0)).toEqual({
      placed: 1, volumeUsedMm3: 200_000_000, weightG: 12_500, massKnown: true,
    });
    expect(containerReportTotals(result, [line], 1)).toEqual({
      placed: 1, volumeUsedMm3: 200_000_000, weightG: 12_500, massKnown: true,
    });
  });

  it("keeps the per-container mass unassessed if any placed row has unknown weight", () => {
    const line = Object.assign(createEmptyCargoLine("unknown"), {
      lengthMm: 600, widthMm: 400, heightMm: 400, quantity: 1,
    });
    const result: PackingResult = {
      requested: 1,
      placed: 1,
      unplaced: 0,
      placements: [{ lineId: "unknown", instanceIndex: 0, xMm: 0, yMm: 0, zMm: 0, lengthMm: 600, widthMm: 400, heightMm: 400, orientationId: "LWH", placementOrder: 0, containerIndex: 0 }],
      warnings: [],
      metrics: { volumeUsedMm3: 96_000_000, weightG: 0 },
      methodUsed: "greedy",
      elapsedMs: 1,
      seed: 1,
      containerSummaries: [{ index: 0, placed: 99, volumeUsedMm3: 999, weightG: 999 }],
    };

    expect(containerReportTotals(result, [line], 0)).toEqual({
      placed: 1, volumeUsedMm3: 96_000_000, weightG: 0, massKnown: false,
    });
  });
});
