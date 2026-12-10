import type { CargoLine, EquipmentProfile, PlanSettings, TransportMode } from "@cbm/domain";
import {
  isLineComplete,
  kgToLb,
  lineVolumeMm3,
  lineWeightG,
  mm3ToM3,
  m3ToFt3,
  volumetricKgPerM3,
} from "@cbm/domain";
import { profileUsableVolumeM3 } from "@cbm/catalog";

export interface VolumeLineSummary {
  lineId: string;
  volumeM3: number;
  weightKg: number;
}

export interface VolumeTotals {
  pieces: number;
  volumeM3: number;
  volumeFt3: number;
  weightKg: number;
  weightLb: number;
  /** False when any complete cargo row has no declared unit weight. */
  weightKnown: boolean;
  lines: VolumeLineSummary[];
}

export interface EquipmentCapacityRow {
  profileId: string;
  usableVolumeM3: number;
  payloadKg: number;
  lengthM: number;
  widthM: number;
  heightM: number;
}

export interface ContainerRecommendation {
  profileId: string;
  fitsVolume: boolean;
  /** Null means payload cannot be checked because at least one row is unweighed. */
  fitsPayload: boolean | null;
  score: number;
}

export interface WmResult {
  volumeBasisM3: number;
  weightBasisT: number;
  chargeableWM: number;
}

export function computeVolumeTotals(lines: CargoLine[]): VolumeTotals {
  const summaries: VolumeLineSummary[] = [];
  let pieces = 0;
  let volMm3 = 0;
  let weightG = 0;
  let weightKnown = true;
  for (const line of lines) {
    if (!isLineComplete(line)) continue;
    pieces += line.quantity;
    volMm3 += lineVolumeMm3(line);
    if (line.unitWeightG == null) weightKnown = false;
    weightG += lineWeightG(line);
    summaries.push({
      lineId: line.lineId,
      volumeM3: mm3ToM3(lineVolumeMm3(line)),
      weightKg: lineWeightG(line) / 1000,
    });
  }
  const volumeM3 = mm3ToM3(volMm3);
  const weightKg = weightG / 1000;
  return {
    pieces,
    volumeM3,
    volumeFt3: m3ToFt3(volumeM3),
    weightKg,
    weightLb: kgToLb(weightKg),
    weightKnown,
    lines: summaries,
  };
}

export function recommendContainers(
  totals: VolumeTotals,
  equipmentRows: EquipmentCapacityRow[],
): ContainerRecommendation[] {
  if (totals.pieces === 0) return [];
  return equipmentRows
    .map((row) => {
      const fitsVolume = row.usableVolumeM3 >= totals.volumeM3;
      const fitsPayload = totals.weightKnown ? row.payloadKg >= totals.weightKg : null;
      const volumeRatio = (row.usableVolumeM3 - totals.volumeM3) / Math.max(row.usableVolumeM3, Number.EPSILON);
      const payloadRatio = (row.payloadKg - totals.weightKg) / Math.max(row.payloadKg, Number.EPSILON);
      const failedLimits = Number(!fitsVolume) + Number(fitsPayload === false);
      // A capacity pass is always ranked ahead of a failed one. Among passes,
      // compare normalized spare volume and payload instead of adding m³ to kg.
      const score = failedLimits * 1000 + Math.abs(volumeRatio) + (totals.weightKnown ? Math.abs(payloadRatio) : 0);
      return { profileId: row.profileId, fitsVolume, fitsPayload, score };
    })
    .sort((a, b) => a.score - b.score);
}

export function computeWm(totals: VolumeTotals, transport: TransportMode): WmResult {
  const volumeBasisM3 = totals.volumeM3;
  const weightBasisT = totals.weightKg / 1000;
  const ratio = volumetricKgPerM3(transport);
  const volumetricT = volumeBasisM3 * (ratio / 1000);
  const chargeableWM = Math.max(volumeBasisM3, weightBasisT, volumetricT);
  return { volumeBasisM3, weightBasisT, chargeableWM };
}

export function estimateFreightCost(chargeableWM: number, ratePerWM: number): number {
  return chargeableWM * ratePerWM;
}

export function profileToCapacityRow(p: EquipmentProfile): EquipmentCapacityRow {
  return {
    profileId: p.id,
    usableVolumeM3: profileUsableVolumeM3(p),
    payloadKg: p.payloadG / 1000,
    lengthM: p.innerMm.l / 1000,
    widthM: p.innerMm.w / 1000,
    heightM: p.innerMm.h / 1000,
  };
}

export function pieceFitsInnerAnyRotation(
  line: CargoLine,
  inner: { l: number; w: number; h: number },
): boolean {
  if (!isLineComplete(line)) return false;
  const { lengthMm: l, widthMm: w, heightMm: h } = line;
  const orientations = [
    [l, w, h],
    [l, h, w],
    [w, l, h],
    [w, h, l],
    [h, l, w],
    [h, w, l],
  ];
  return orientations.some(
    ([a, b, c]) => a <= inner.l && b <= inner.w && c <= inner.h,
  );
}
