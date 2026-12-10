export interface PalletCapacity {
  layers: number;
  byHeight: number;
  byPayload: number;
  unitsPerPallet: number;
}

/** Returns carton capacity after the usable height and payload limits are both applied. */
export function calculatePalletCapacity(input: {
  palletBaseHeightMm: number;
  maxLoadedHeightMm: number;
  cartonHeightMm: number;
  cartonsPerLayer: number;
  palletTareWeightG: number;
  palletMaxPayloadG: number;
  cartonUnitWeightG: number;
}): PalletCapacity {
  const { palletBaseHeightMm, maxLoadedHeightMm, cartonHeightMm, cartonsPerLayer,
    palletTareWeightG, palletMaxPayloadG, cartonUnitWeightG } = input;
  if (![palletBaseHeightMm, maxLoadedHeightMm, cartonHeightMm, cartonsPerLayer,
      palletTareWeightG, palletMaxPayloadG, cartonUnitWeightG].every(Number.isFinite) ||
      palletBaseHeightMm < 0 || maxLoadedHeightMm <= palletBaseHeightMm || cartonHeightMm <= 0 ||
      cartonsPerLayer <= 0 || palletTareWeightG < 0 || palletMaxPayloadG < palletTareWeightG ||
      cartonUnitWeightG <= 0) {
    return { layers: 0, byHeight: 0, byPayload: 0, unitsPerPallet: 0 };
  }
  const layers = Math.floor((maxLoadedHeightMm - palletBaseHeightMm) / cartonHeightMm);
  const byHeight = cartonsPerLayer * layers;
  const byPayload = Math.floor((palletMaxPayloadG - palletTareWeightG) / cartonUnitWeightG);
  return { layers, byHeight, byPayload, unitsPerPallet: Math.min(byHeight, byPayload) };
}
