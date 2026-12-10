import { describe, expect, it } from "vitest";
import { CargoLineSchema } from "@cbm/domain";
import { bestFitSeaProfile } from "./index";

const line = (overrides: Record<string, unknown>) => CargoLineSchema.parse({
  lineId: "cargo-1",
  shape: "box",
  lengthMm: 600,
  widthMm: 400,
  heightMm: 400,
  quantity: 1,
  permissions: { rotation: "horizontal_only", stackable: true },
  ...overrides,
});

describe("bestFitSeaProfile", () => {
  it("selects the smallest sea profile that meets volume, payload, dimensions, rotation and door constraints", () => {
    const tall = line({
      lengthMm: 800,
      widthMm: 480,
      heightMm: 2500,
      permissions: { rotation: "horizontal_only", uprightRequired: true },
    });
    expect(bestFitSeaProfile(0.96, 120_000, [tall]).id).toBe("20OT_HC");
  });

  it("chooses a high payload profile when no unit can carry the entered mass", () => {
    const heavy = line({ unitWeightG: 30_000_000 });
    expect(bestFitSeaProfile(1, 30_000_000, [heavy]).id).toBe("40FR");
  });

  it("minimizes usable volume before using payload as a tie-breaker", () => {
    // 40FR (64.3 m³) can carry this load; the old mixed-unit score selected
    // 40OT (66.4 m³) because payload grams outweighed the volume difference.
    expect(bestFitSeaProfile(63, 10_000_000).id).toBe("40FR");
  });

  it("chooses the closest dimensional profile when the cargo exceeds every profile", () => {
    const tooTall = line({
      lengthMm: 800,
      widthMm: 480,
      heightMm: 3000,
      permissions: { rotation: "horizontal_only", uprightRequired: true },
    });
    expect(bestFitSeaProfile(1.152, 100_000, [tooTall]).id).toBe("45HC");
  });
});
