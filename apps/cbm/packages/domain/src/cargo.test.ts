import { describe, expect, it } from "vitest";
import { createEmptyCargoLine, knownCargoWeightG } from "./cargo";
import { CargoLineSchema } from "./schemas";

function cargo(id: string, unitWeightG?: number) {
  return {
    ...createEmptyCargoLine(id),
    lengthMm: 600,
    widthMm: 400,
    heightMm: 400,
    quantity: 1,
    unitWeightG,
  };
}

describe("knownCargoWeightG", () => {
  it("returns undefined instead of a partial subtotal when an active row has no weight", () => {
    expect(knownCargoWeightG([cargo("known", 30_000_000), cargo("unknown")])).toBeUndefined();
  });

  it("ignores empty rows and sums all known active cargo weights", () => {
    expect(knownCargoWeightG([cargo("known", 30_000_000), createEmptyCargoLine("empty")])).toBe(30_000_000);
  });
});

describe("cargo stop order", () => {
  it("accepts only positive integer delivery stops", () => {
    const line = createEmptyCargoLine("route-row");
    expect(CargoLineSchema.safeParse({ ...line, stopOrder: 1 }).success).toBe(true);
    expect(CargoLineSchema.safeParse({ ...line, stopOrder: 0 }).success).toBe(false);
    expect(CargoLineSchema.safeParse({ ...line, stopOrder: -1 }).success).toBe(false);
    expect(CargoLineSchema.safeParse({ ...line, stopOrder: 1.5 }).success).toBe(false);
  });
});
