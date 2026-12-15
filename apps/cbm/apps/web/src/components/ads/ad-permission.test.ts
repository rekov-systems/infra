import { describe, expect, it } from "vitest";
import { hasActiveAdPermission } from "./ad-permission";

describe("free ad permission", () => {
  it("allows ads only for the route whose access status was checked", () => {
    expect(hasActiveAdPermission({ pathname: "/planner", enabled: true }, "/planner")).toBe(true);
    expect(hasActiveAdPermission({ pathname: "/planner", enabled: true }, "/cbm-calculator")).toBe(false);
    expect(hasActiveAdPermission({ pathname: "/planner", enabled: false }, "/planner")).toBe(false);
    expect(hasActiveAdPermission(null, "/planner")).toBe(false);
  });
});
