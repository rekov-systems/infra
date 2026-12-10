import type { EquipmentProfile, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import type { AABB } from "./placement-utils";

function toBlocked(a: {
  xMm: number;
  yMm: number;
  zMm: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}): AABB {
  return {
    x: a.xMm,
    y: a.yMm,
    z: a.zMm,
    l: a.lengthMm,
    w: a.widthMm,
    h: a.heightMm,
  };
}

export function buildEffectiveSpace(
  profile: EquipmentProfile,
  plan: PlanSettings,
  profileId: string,
): EffectiveLoadSpace {
  const inner = { ...profile.innerMm };
  return {
    originMm: { x: 0, y: 0, z: 0 },
    innerMm: inner,
    maxPayloadG: profile.payloadG,
    profileId,
  };
}

export interface ResolvedSpace {
  space: EffectiveLoadSpace;
  blockedVolumes: AABB[];
  doorClearMm?: { w: number; h: number };
}

export function blockedVolumesToAabb(
  volumes: Array<{
    xMm: number;
    yMm: number;
    zMm: number;
    lengthMm: number;
    widthMm: number;
    heightMm: number;
  }>,
): AABB[] {
  return volumes.map((v) => ({
    x: v.xMm,
    y: v.yMm,
    z: v.zMm,
    l: v.lengthMm,
    w: v.widthMm,
    h: v.heightMm,
  }));
}

export function resolveLoadSpace(
  profile: EquipmentProfile,
  plan: PlanSettings,
  profileId: string,
): ResolvedSpace {
  const space = buildEffectiveSpace(profile, plan, profileId);
  const blocked: AABB[] = [];

  for (const o of plan.equipmentOverrides.obstacles) {
    blocked.push(toBlocked(o));
  }

  const arch = plan.equipmentOverrides.wheelArch;
  if (arch && !profile.flags.isAirUld) {
    blocked.push({
      x: arch.startXMm,
      y: 0,
      z: 0,
      l: arch.lengthMm,
      w: arch.intrusionPerSideMm,
      h: arch.heightMm,
    });
    blocked.push({
      x: arch.startXMm,
      y: 0,
      z: space.innerMm.w - arch.intrusionPerSideMm,
      l: arch.lengthMm,
      w: arch.intrusionPerSideMm,
      h: arch.heightMm,
    });
  }

  const door =
    plan.equipmentOverrides.doorClearWidthMm != null &&
    plan.equipmentOverrides.doorClearHeightMm != null
      ? {
          w: plan.equipmentOverrides.doorClearWidthMm,
          h: plan.equipmentOverrides.doorClearHeightMm,
        }
      : undefined;

  return { space, blockedVolumes: blocked, doorClearMm: door };
}

/** @deprecated use resolveLoadSpace */
export function subtractObstacles(
  space: EffectiveLoadSpace,
  plan: PlanSettings,
): EffectiveLoadSpace {
  void plan;
  return space;
}