import type { CargoLine } from "@cbm/domain";

export interface PalletType {
  id: string;
  label: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  tareWeightG: number;
  maxPayloadG: number;
}

export const PALLET_LIBRARY: PalletType[] = [
  { id: "eur", label: "EUR 1200×800", lengthMm: 1200, widthMm: 800, heightMm: 144, tareWeightG: 25_000, maxPayloadG: 1_500_000 },
  { id: "us48", label: "US 48×40 in", lengthMm: 1219, widthMm: 1016, heightMm: 150, tareWeightG: 22_000, maxPayloadG: 2_000_000 },
  { id: "asia", label: "Asia 1100×1100", lengthMm: 1100, widthMm: 1100, heightMm: 140, tareWeightG: 24_000, maxPayloadG: 1_400_000 },
];

export function getPalletType(id: string): PalletType | undefined {
  return PALLET_LIBRARY.find((p) => p.id === id);
}

export function palletAsCargoLine(pallet: PalletType, instanceId: string): CargoLine {
  return {
    lineId: instanceId,
    name: pallet.label,
    category: "industrial",
    shape: "box",
    lengthMm: pallet.lengthMm,
    widthMm: pallet.widthMm,
    heightMm: pallet.heightMm,
    quantity: 1,
    unitWeightG: pallet.tareWeightG,
    permissions: {
      rotation: "none",
      uprightRequired: true,
      // No pallet stacking capacity is assumed unless the user supplies it.
      stackable: false,
      fragile: false,
      palletMode: "already_on_pallet",
    },
    supportProfilePro: "auto",
    palletSharePolicy: "allow",
    palletTypeId: pallet.id,
  };
}
