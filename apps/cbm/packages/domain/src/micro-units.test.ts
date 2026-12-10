import { describe, expect, it } from "vitest";
import { G_PER_LB } from "./units";
import { gToMg, mgToG, mmToUm, umToMm } from "./micro-units";

describe("micro-units", () => {
  it("round-trips mm and g", () => {
    expect(umToMm(mmToUm(5890))).toBe(5890);
    expect(mgToG(gToMg(4535))).toBe(4535);
  });

  it("matches CBM3 lb conversion (10 lb)", () => {
    const g = Math.round(10 * G_PER_LB);
    expect(g).toBe(4536);
    expect(mgToG(gToMg(g))).toBe(g);
  });
});