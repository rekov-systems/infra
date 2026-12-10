import type { CargoLine } from "./schemas";
import type { DimsMm } from "./shapes";
import { volumeMm3 } from "./shapes";

export function lineToDims(line: CargoLine): DimsMm | null {
  if (line.shape === "box") {
    if (![line.lengthMm, line.widthMm, line.heightMm].every((value) => Number.isSafeInteger(value) && value > 0)) return null;
    return {
      shape: "box",
      lengthMm: line.lengthMm,
      widthMm: line.widthMm,
      heightMm: line.heightMm,
    };
  }
  const d = line.diameterMm ?? line.widthMm;
  if (![d, line.heightMm].every((value) => Number.isSafeInteger(value) && value > 0)) return null;
  return { shape: "cylinder", diameterMm: d, heightMm: line.heightMm };
}

export function lineVolumeMm3(line: CargoLine): number {
  const dims = lineToDims(line);
  if (!dims || !Number.isSafeInteger(line.quantity) || line.quantity < 1) return 0;
  const volume = volumeMm3(dims) * line.quantity;
  return Number.isFinite(volume) && volume > 0 ? volume : 0;
}

export function lineWeightG(line: CargoLine): number {
  if (line.unitWeightG == null || !Number.isSafeInteger(line.unitWeightG) || line.unitWeightG < 0 || !Number.isSafeInteger(line.quantity) || line.quantity < 0) return 0;
  const weight = line.unitWeightG * line.quantity;
  return Number.isFinite(weight) ? weight : 0;
}

/** Return a total only when every active, dimensioned cargo row has a weight. */
export function knownCargoWeightG(lines: readonly CargoLine[]): number | undefined {
  const activeLines = lines.filter(isLineComplete);
  if (activeLines.some((line) => line.unitWeightG == null)) return undefined;
  return activeLines.reduce((sum, line) => sum + lineWeightG(line), 0);
}

export function isLineComplete(line: CargoLine): boolean {
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) return false;
  return lineToDims(line) !== null;
}

export function createEmptyCargoLine(lineId: string): CargoLine {
  return {
    lineId,
    name: "",
    category: "other",
    shape: "box",
    lengthMm: 0,
    widthMm: 0,
    heightMm: 0,
    quantity: 1,
    permissions: {
      rotation: "horizontal_only",
      uprightRequired: false,
      stackable: true,
      fragile: false,
      palletMode: "none",
    },
    supportProfilePro: "auto",
    palletSharePolicy: "allow",
  };
}

export function newLineId(): string {
  return `line_${crypto.randomUUID().slice(0, 8)}`;
}
