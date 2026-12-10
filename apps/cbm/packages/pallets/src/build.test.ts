import { describe, expect, it } from "vitest";
import { createEmptyCargoLine } from "@cbm/domain";
import { buildLoadedPallet } from "./build";

describe("pallet build", () => {
  it("stacks cartons on EUR pallet", () => {
    const c = createEmptyCargoLine("c1");
    c.lengthMm = 400;
    c.widthMm = 600;
    c.heightMm = 300;
    c.quantity = 5;
    c.unitWeightG = 10_000;
    const built = buildLoadedPallet("eur", [c, c, c]);
    expect("error" in built).toBe(false);
    if ("error" in built) return;
    expect(built.levels).toBeGreaterThan(0);
    expect(built.loadedHeightMm).toBeGreaterThan(144);
  });
});