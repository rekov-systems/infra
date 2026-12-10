import { describe, expect, it } from "vitest";
import { normalizeProjectTags, projectMatchesSearch } from "./project-tags";

describe("normalizeProjectTags", () => {
  it("collapses whitespace and removes blank or case-insensitive duplicates", () => {
    expect(normalizeProjectTags(["  North\t America  ", "north america", "\n", "Fragile\nGoods"]))
      .toEqual(["North America", "Fragile Goods"]);
  });

  it("limits tag size and count", () => {
    const tags = normalizeProjectTags([...Array.from({ length: 25 }, (_, index) => `tag ${index}`), "x".repeat(60)]);
    expect(tags).toHaveLength(20);
    expect(tags.every((tag) => tag.length <= 40)).toBe(true);
  });

  it("searches names, customers, and normalized tags using the active locale", () => {
    const project = { name: "Export run", customer: "Bogotá Foods", tags: ["Fragile cargo"] };
    expect(projectMatchesSearch(project, "EXPORT", "en")).toBe(true);
    expect(projectMatchesSearch(project, "bogotá", "es")).toBe(true);
    expect(projectMatchesSearch(project, "fragile", "en")).toBe(true);
    expect(projectMatchesSearch(project, "   ", "en")).toBe(true);
    expect(projectMatchesSearch(project, "warehouse", "en")).toBe(false);
  });
});
