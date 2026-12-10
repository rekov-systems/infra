export type PalletContainerError = "invalid" | "containerHeight" | "doorOpening" | "payload" | "floorFit";

export type PalletContainerPlan =
  | { ok: true; floorPositions: number; positionsByPayload: number | null; palletsPerContainer: number; containersRequired: number }
  | { ok: false; reason: PalletContainerError };

/** Bounded floor-position estimate for one rectangular pallet size. */
export function calculatePalletContainerPlan(input: {
  containerLengthCm: number;
  containerWidthCm: number;
  containerHeightCm: number;
  doorClearWidthCm: number;
  doorClearHeightCm: number;
  palletLengthCm: number;
  palletWidthCm: number;
  palletHeightCm: number;
  palletGrossWeightKg: number | null;
  containerPayloadKg: number;
  palletCount: number;
}): PalletContainerPlan {
  const { containerLengthCm: length, containerWidthCm: width, containerHeightCm: containerHeight,
    doorClearWidthCm: doorWidth, doorClearHeightCm: doorHeight, palletLengthCm: palletLength,
    palletWidthCm: palletWidth, palletHeightCm: palletHeight, palletGrossWeightKg: palletWeight,
    containerPayloadKg: payload, palletCount } = input;
  const positive = [length, width, containerHeight, doorWidth, doorHeight, palletLength, palletWidth, palletHeight, payload];
  if (!positive.every((value) => Number.isFinite(value) && value > 0) ||
      !Number.isSafeInteger(palletCount) || palletCount <= 0 ||
      (palletWeight !== null && (!Number.isFinite(palletWeight) || palletWeight <= 0)) ||
      Math.max(...positive, palletCount, palletWeight ?? 0) > 1_000_000 ||
      doorWidth > width || doorHeight > containerHeight) return { ok: false, reason: "invalid" };
  if (palletHeight > containerHeight) return { ok: false, reason: "containerHeight" };
  if (palletHeight > doorHeight || Math.min(palletLength, palletWidth) > doorWidth) return { ok: false, reason: "doorOpening" };

  const floorPositions = floorLayout(length, width, palletLength, palletWidth);
  if (floorPositions < 0) return { ok: false, reason: "invalid" };
  if (!floorPositions) return { ok: false, reason: "floorFit" };
  // Integer milligrams avoid false payload failures from decimal kg sums/division.
  const positionsByPayload = palletWeight === null ? null : Math.floor(
    Math.floor(payload * 1_000_000) / Math.max(1, Math.ceil(palletWeight * 1_000_000)),
  );
  const palletsPerContainer = positionsByPayload === null ? floorPositions : Math.min(floorPositions, positionsByPayload);
  if (palletsPerContainer < 1) return { ok: false, reason: "payload" };
  return { ok: true, floorPositions, positionsByPayload, palletsPerContainer, containersRequired: Math.ceil(palletCount / palletsPerContainer) };
}

function floorLayout(length: number, width: number, palletLength: number, palletWidth: number): number {
  const layouts = [
    [length, width, palletLength, palletWidth],
    [length, width, palletWidth, palletLength],
    [width, length, palletLength, palletWidth],
    [width, length, palletWidth, palletLength],
  ];
  let best = 0;
  for (const [floorL, floorW, sideA, sideB] of layouts) {
    const rowsA = Math.floor(floorW! / sideB!);
    const rowsB = Math.floor(floorW! / sideA!);
    if (rowsA + rowsB > 100_000) return -1;
    const perRowA = Math.floor(floorL! / sideA!);
    const perRowB = Math.floor(floorL! / sideB!);
    for (let countA = 0; countA <= rowsA; countA++) {
      const countB = Math.min(rowsB, Math.floor((floorW! - countA * sideB!) / sideA!));
      best = Math.max(best, countA * perRowA + countB * perRowB);
    }
  }
  return best;
}
