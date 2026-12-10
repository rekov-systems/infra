import type { CargoLine } from "@cbm/domain";
import { createEmptyCargoLine, newLineId } from "@cbm/domain";
import { getPalletType, palletAsCargoLine, type PalletType } from "./library";

export interface BuiltPallet {
  palletLine: CargoLine;
  cartonLines: CargoLine[];
  loadedHeightMm: number;
  totalWeightG: number;
  levels: number;
}

export function buildLoadedPallet(
  palletTypeId: string,
  cartons: CargoLine[],
  maxHeightMm?: number,
): BuiltPallet | { error: string } {
  const pallet = getPalletType(palletTypeId);
  if (!pallet) return { error: "Unknown pallet type" };
  const cap = maxHeightMm ?? pallet.heightMm + 2000;
  let stackH = pallet.heightMm;
  let weight = pallet.tareWeightG;
  let levels = 0;
  const outCartons: CargoLine[] = [];

  for (const c of cartons) {
    if (!c.heightMm || c.shape !== "box") continue;
    if (stackH + c.heightMm > cap) break;
    const onPallet = createEmptyCargoLine(newLineId());
    Object.assign(onPallet, { ...c, quantity: 1, permissions: { ...c.permissions, stackable: true } });
    outCartons.push(onPallet);
    stackH += c.heightMm;
    weight += (c.unitWeightG ?? 0);
    levels++;
  }

  const palletLine = palletAsCargoLine(pallet, `pallet_${newLineId()}`);
  palletLine.loadedPallet = {
    palletTypeId: pallet.id,
    baseHeightMm: pallet.heightMm,
    tareWeightG: pallet.tareWeightG,
    loadedHeightMm: stackH,
  };
  palletLine.heightMm = stackH;
  palletLine.unitWeightG = weight;

  return { palletLine, cartonLines: outCartons, loadedHeightMm: stackH, totalWeightG: weight, levels };
}

export function linesRequiringPalletization(lines: CargoLine[]): CargoLine[] {
  return lines.filter((l) => l.permissions.palletMode === "pallet_required" && !l.loadedPallet);
}