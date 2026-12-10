import type { CargoLine, EquipmentProfile } from "@cbm/domain";
import { aabbMm, isLineComplete, lineToDims, mm3ToM3, orientationsForBox, rotationPolicyFromLine } from "@cbm/domain";
import { EQUIPMENT_PROFILES } from "./profiles";

export { EQUIPMENT_PROFILES };

export function getProfileById(id: string): EquipmentProfile | undefined {
  return EQUIPMENT_PROFILES.find((p) => p.id === id);
}

export function profilesByCategory(category: EquipmentProfile["category"]): EquipmentProfile[] {
  return EQUIPMENT_PROFILES.filter((p) => p.category === category);
}

export function seaProfiles(): EquipmentProfile[] {
  return profilesByCategory("sea");
}

export function profileUsableVolumeM3(p: EquipmentProfile): number {
  if (p.usableVolumeM3Official != null) return p.usableVolumeM3Official;
  return mm3ToM3(p.innerMm.l * p.innerMm.w * p.innerMm.h);
}

export function bestFitSeaProfile(totalVolumeM3: number, totalWeightG: number, lines?: CargoLine[]): EquipmentProfile {
  const candidates = seaProfiles();
  const completeLines = lines?.filter(isLineComplete) ?? [];
  const fitsCargo = (profile: EquipmentProfile) => completeLines.every((line) => {
    const dims = lineToDims(line);
    if (!dims) return true;
    const bounds = aabbMm(dims);
    const upright = line.permissions.uprightRequired || line.permissions.palletMode === "already_on_pallet";
    const orientations = dims.shape === "box"
      ? orientationsForBox(bounds.l, bounds.w, bounds.h, rotationPolicyFromLine(line.permissions.rotation, upright), upright)
      : [{ l: bounds.l, w: bounds.w, h: bounds.h, id: "CYL" }];
    return orientations.some((o) =>
      o.l <= profile.innerMm.l && o.w <= profile.innerMm.w && o.h <= profile.innerMm.h &&
      (!profile.doorMm || (o.w <= profile.doorMm.clearW && o.h <= profile.doorMm.clearH)),
    );
  });
  let best = candidates[0];
  let bestVolume = Number.POSITIVE_INFINITY;
  let bestPayload = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    const vol = profileUsableVolumeM3(c);
    const volOk = vol >= totalVolumeM3;
    const weightOk = c.payloadG >= totalWeightG;
    if (!volOk || !weightOk || (completeLines.length > 0 && !fitsCargo(c))) continue;
    // Volume and payload have different units. Compare them lexicographically
    // so a larger payload can never outweigh the smaller-volume objective.
    if (vol < bestVolume || (vol === bestVolume && c.payloadG < bestPayload)) {
      bestVolume = vol;
      bestPayload = c.payloadG;
      best = c;
    }
  }
  if (bestVolume === Number.POSITIVE_INFINITY) {
    // There is no fully feasible profile. Return the closest candidate instead
    // of blindly choosing the largest volume: an auto-selected unit should
    // still account for door clearance, piece dimensions, payload and volume.
    const violation = (profile: EquipmentProfile) => {
      const volumeRatio = totalVolumeM3 / Math.max(profileUsableVolumeM3(profile), 0.001);
      const weightRatio = totalWeightG / Math.max(profile.payloadG, 1);
      let dimensionPenalty = 0;
      for (const line of completeLines) {
        const dims = lineToDims(line);
        if (!dims) continue;
        const bounds = aabbMm(dims);
        const upright = line.permissions.uprightRequired || line.permissions.palletMode === "already_on_pallet";
        const orientations = dims.shape === "box"
          ? orientationsForBox(bounds.l, bounds.w, bounds.h, rotationPolicyFromLine(line.permissions.rotation, upright), upright)
          : [{ l: bounds.l, w: bounds.w, h: bounds.h, id: "CYL" }];
        const bestOrientationPenalty = Math.min(...orientations.map((o) => {
          const innerRatio = Math.max(o.l / profile.innerMm.l, o.w / profile.innerMm.w, o.h / profile.innerMm.h);
          const doorRatio = profile.doorMm ? Math.max(o.w / profile.doorMm.clearW, o.h / profile.doorMm.clearH) : 1;
          return Math.max(innerRatio, doorRatio);
        }));
        // Oversized individual pieces dominate aggregate capacity estimates.
        dimensionPenalty = Math.max(dimensionPenalty, bestOrientationPenalty);
      }
      return Math.max(1, volumeRatio, weightRatio, dimensionPenalty);
    };
    return [...candidates].sort((a, b) => {
      const delta = violation(a) - violation(b);
      return Math.abs(delta) > 1e-9 ? delta : profileUsableVolumeM3(a) - profileUsableVolumeM3(b);
    })[0];
  }
  return best;
}

export const CALCULATOR_DEFAULT_EQUIPMENT_IDS = ["20DC", "40DC", "40HC"] as const;
