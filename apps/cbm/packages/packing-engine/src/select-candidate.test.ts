import { describe, expect, it } from "vitest";
import { selectSequenceFeasibleCandidate } from "./select-candidate";

const candidate = (placed: number, sequenceIssues: number, volumeMm3: number) => ({
  pack: { placements: [], placed, requested: 10, weightG: 0, volumeMm3 },
  sequenceIssues,
});

describe("sequence-feasible candidate selection", () => {
  it("does not sacrifice placed cargo to avoid a sequence warning", () => {
    const fullCargoWithWarning = candidate(10, 1, 10_000);
    const partialCargoWithoutWarning = candidate(3, 0, 3_000);

    expect(selectSequenceFeasibleCandidate([partialCargoWithoutWarning, fullCargoWithWarning]))
      .toBe(fullCargoWithWarning);
  });

  it("uses fewer unloading and loading conflicts to break ties in placed quantity", () => {
    const blocked = candidate(8, 2, 9_000);
    const clear = candidate(8, 0, 8_000);

    expect(selectSequenceFeasibleCandidate([blocked, clear])).toBe(clear);
  });

  it("uses placed volume only after quantity and sequence conflicts tie", () => {
    const lowerVolume = candidate(8, 0, 8_000);
    const higherVolume = candidate(8, 0, 9_000);

    expect(selectSequenceFeasibleCandidate([lowerVolume, higherVolume])).toBe(higherVolume);
  });
});
