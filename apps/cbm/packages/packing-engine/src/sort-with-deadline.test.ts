import { describe, expect, it } from "vitest";
import { stableSortWithinDeadline } from "./sort-with-deadline";

describe("stableSortWithinDeadline", () => {
  it("sorts stably when the deadline allows the merge passes", () => {
    const values = [{ key: 2, id: "a" }, { key: 1, id: "b" }, { key: 2, id: "c" }];
    expect(stableSortWithinDeadline(values, (a, b) => a.key - b.key, performance.now() + 1000))
      .toEqual([{ key: 1, id: "b" }, { key: 2, id: "a" }, { key: 2, id: "c" }]);
    expect(values.map(({ id }) => id)).toEqual(["a", "b", "c"]);
  });

  it("stops without returning a partial order after the deadline", () => {
    expect(stableSortWithinDeadline([3, 2, 1], (a, b) => a - b, performance.now() - 1)).toBeNull();
  });
});
