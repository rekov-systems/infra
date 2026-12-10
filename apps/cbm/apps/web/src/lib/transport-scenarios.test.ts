import { describe, expect, it } from "vitest";
import { mergeTransportScenarios } from "./transport-scenarios";

describe("mergeTransportScenarios", () => {
  it("keeps a newer offline edit and queues it for cloud sync", () => {
    const cloud = [{ id: "sea", savedAt: 100, label: "old" }];
    const local = [{ id: "sea", savedAt: 200, label: "edited" }];
    expect(mergeTransportScenarios(cloud, local)).toEqual({
      scenarios: local,
      localUpdates: local,
    });
  });

  it("keeps a newer cloud version and does not upload stale local data", () => {
    const cloud = [{ id: "sea", savedAt: 200, label: "new" }];
    const local = [{ id: "sea", savedAt: 100, label: "old" }];
    expect(mergeTransportScenarios(cloud, local)).toEqual({
      scenarios: cloud,
      localUpdates: [],
    });
  });

  it("uploads local-only scenarios, prefers cloud on equal versions, and orders by edit time", () => {
    const cloud = [{ id: "same", savedAt: 100, label: "cloud" }];
    const local = [
      { id: "same", savedAt: 100, label: "local" },
      { id: "offline", savedAt: 300, label: "offline" },
    ];
    expect(mergeTransportScenarios(cloud, local)).toEqual({
      scenarios: [local[1], cloud[0]],
      localUpdates: [local[1]],
    });
  });
});
