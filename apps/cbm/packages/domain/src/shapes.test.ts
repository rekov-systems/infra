import { describe, expect, it } from "vitest";
import { circleRectIntersectionAreaMm2, orientationsForBox, rotationPolicyFromLine, supportOverlapAreaMm2 } from "./shapes";

describe("orientationsForBox", () => {
  it("horizontal allows two floor rotations with fixed height", () => {
    const o = orientationsForBox(600, 800, 400, "horizontal", false);
    expect(o).toHaveLength(2);
    expect(o.every((x) => x.h === 400)).toBe(true);
  });

  it("none keeps entered orientation", () => {
    const o = orientationsForBox(600, 800, 400, "none", false);
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ l: 600, w: 800, h: 400 });
  });

  it("maps full_3d_allowed to full3d policy", () => {
    expect(rotationPolicyFromLine("full_3d_allowed", false)).toBe("full3d");
  });

  it("keeps an upright item vertical while allowing a horizontal yaw", () => {
    expect(rotationPolicyFromLine("horizontal_only", true)).toBe("horizontal");
    expect(orientationsForBox(600, 400, 400, "horizontal", true)).toEqual([
      { l: 600, w: 400, h: 400, id: "LWH" },
      { l: 400, w: 600, h: 400, id: "WLH" },
    ]);
  });

  it("restricts upright cargo to horizontal yaw even when full 3D is selected", () => {
    const orientations = orientationsForBox(600, 400, 200, "full3d", true);
    expect(orientations).toHaveLength(2);
    expect(orientations.every((orientation) => orientation.h === 200)).toBe(true);
  });

  it("keeps fixed orientation fixed even when upright is required", () => {
    expect(orientationsForBox(600, 400, 200, "none", true)).toEqual([
      { l: 600, w: 400, h: 200, id: "LWH" },
    ]);
  });
});

describe("cylindrical support geometry", () => {
  it("measures a half-disk supported by a half-plane rectangle", () => {
    const radius = 10;
    const area = circleRectIntersectionAreaMm2(0, 0, radius, { x: 0, z: -10, l: 10, w: 20 });
    expect(area).toBeCloseTo(Math.PI * radius * radius / 2, 6);
  });

  it("does not count a support rectangle touching only the cylinder's AABB corner", () => {
    const area = supportOverlapAreaMm2(
      { x: 0, z: 0, l: 20, w: 20 }, "cylinder",
      { x: 0, z: 0, l: 2, w: 2 }, "box",
    );
    expect(area).toBe(0);
  });

  it("treats a cylinder below as a non-load-bearing support face", () => {
    expect(supportOverlapAreaMm2(
      { x: 0, z: 0, l: 20, w: 20 }, "cylinder",
      { x: 0, z: 0, l: 20, w: 20 }, "cylinder",
    )).toBe(0);
  });
});
