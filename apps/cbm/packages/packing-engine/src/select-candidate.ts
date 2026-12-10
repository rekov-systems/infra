import type { CargoLine, EffectiveLoadSpace, PackingMethod } from "@cbm/domain";
import { computeCenterOfGravity } from "./metrics";
import type { PackOutput } from "./extreme-points";

export interface PackingCandidate {
  pack: PackOutput;
  method: PackingMethod;
}

export interface SequencePackingCandidate {
  pack: PackOutput;
  sequenceIssues: number;
}

/** Preserve the most cargo first; use unloading and loading sequence conflicts to break equal-count plans. */
export function selectSequenceFeasibleCandidate(candidates: SequencePackingCandidate[]): SequencePackingCandidate {
  return candidates.reduce((winner, candidate) => {
    if (candidate.pack.placed !== winner.pack.placed) {
      return candidate.pack.placed > winner.pack.placed ? candidate : winner;
    }
    if (candidate.sequenceIssues !== winner.sequenceIssues) {
      return candidate.sequenceIssues < winner.sequenceIssues ? candidate : winner;
    }
    return candidate.pack.volumeMm3 > winner.pack.volumeMm3 ? candidate : winner;
  });
}

/** Selects the best completed greedy candidate for a user-facing heuristic. */
export function selectPackingCandidate(
  candidates: PackingCandidate[],
  objective: "max_volume" | "best_balance",
  lines: CargoLine[],
  space: EffectiveLoadSpace,
): PackingCandidate {
  const activeLines = lines.filter((line) => line.lengthMm && line.widthMm && line.heightMm && line.quantity > 0);
  const canAssessBalance = activeLines.length > 0 && activeLines.every((line) => line.unitWeightG != null);
  const balanceOffset = (pack: PackOutput): number | undefined => {
    if (!canAssessBalance) return undefined;
    const center = computeCenterOfGravity(pack.placements, lines);
    if (!center) return undefined;
    const dx = (center.x - (space.originMm.x + space.innerMm.l / 2)) / space.innerMm.l;
    const dy = (center.y - (space.originMm.y + space.innerMm.h / 2)) / space.innerMm.h;
    const dz = (center.z - (space.originMm.z + space.innerMm.w / 2)) / space.innerMm.w;
    return dx * dx + dy * dy + dz * dz;
  };

  return candidates.reduce((winner, candidate) => {
    if (candidate.pack.placed !== winner.pack.placed) {
      return candidate.pack.placed > winner.pack.placed ? candidate : winner;
    }
    if (objective === "best_balance") {
      const winnerOffset = balanceOffset(winner.pack);
      const candidateOffset = balanceOffset(candidate.pack);
      if (winnerOffset != null && candidateOffset != null && winnerOffset !== candidateOffset) {
        return candidateOffset < winnerOffset ? candidate : winner;
      }
      if (winnerOffset != null && candidateOffset == null) return winner;
      if (winnerOffset == null && candidateOffset != null) return candidate;
    }
    return candidate.pack.volumeMm3 > winner.pack.volumeMm3 ? candidate : winner;
  });
}
