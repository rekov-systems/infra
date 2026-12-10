import { lineVolumeMm3, type CargoLine, type PackingResult } from "@cbm/domain";

export function containerReportTotals(
  result: PackingResult,
  lines: CargoLine[],
  containerIndex: number,
) {
  const lineById = new Map(lines.map((line) => [line.lineId, line]));
  const placements = result.placements.filter((placement) => (placement.containerIndex ?? 0) === containerIndex);
  let volumeUsedMm3 = 0;
  let weightG = 0;
  let massKnown = true;
  for (const placement of placements) {
    const line = lineById.get(placement.lineId);
    if (!line) {
      massKnown = false;
      continue;
    }
    volumeUsedMm3 += line.quantity > 0 ? lineVolumeMm3(line) / line.quantity : 0;
    const unitWeightG = line.unitWeightG;
    if (unitWeightG == null) massKnown = false;
    else weightG += unitWeightG;
  }
  return { placed: placements.length, volumeUsedMm3, weightG, massKnown };
}
