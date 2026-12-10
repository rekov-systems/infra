import { describe, expect, it } from "vitest";
import { displayLengthToMm, mm3ToM3, volumeMm3 } from "./index";

describe("volume regression CBM3 example", () => {
  it("totals 20.640 m3 for carton + case mix", () => {
    const cartons = volumeMm3({
      shape: "box",
      lengthMm: 600,
      widthMm: 800,
      heightMm: 400,
    });
    const cases = volumeMm3({
      shape: "box",
      lengthMm: 1000,
      widthMm: 1200,
      heightMm: 1000,
    });
    const total = cartons * 45 + cases * 10;
    expect(mm3ToM3(total)).toBeCloseTo(20.64, 3);
  });
});

describe("units", () => {
  it("converts cm to mm", () => {
    expect(displayLengthToMm(250, { lengthSystem: "metric", weightSystem: "metric" })).toBe(2500);
  });
});