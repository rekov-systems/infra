import {
  aabbMm,
  isLineComplete,
  lineToDims,
  lineVolumeMm3,
  lineWeightG,
  minFootprintHeightMm,
  orientationsForBox,
  rotationPolicyFromLine,
  type CargoLine,
  type EquipmentProfile,
  type MeasurementContext,
  type PlanSettings,
  type RuleWarning,
} from "@cbm/domain";
import { profileUsableVolumeM3 } from "@cbm/catalog";
import { mergeWarnings } from "./precedence";

export interface EvaluateContext {
  lines: CargoLine[];
  profile?: EquipmentProfile;
  plan: PlanSettings;
  measurement: MeasurementContext;
  mode: "calculator" | "planner";
}

export function evaluateRules(ctx: EvaluateContext): RuleWarning[] {
  const warnings: RuleWarning[] = [];

  if (ctx.mode === "calculator") {
    warnings.push({
      code: "CAPACITY_NOT_FIT_PROOF",
      severity: "info",
      message: "Capacity-only planning estimate.",
    });
  }

  const doorWidth = ctx.plan.equipmentOverrides.doorClearWidthMm;
  const doorHeight = ctx.plan.equipmentOverrides.doorClearHeightMm;
  const hasDoorRestriction = doorWidth != null || doorHeight != null;

  if (ctx.profile && !(doorWidth != null && doorHeight != null && doorWidth > 0 && doorHeight > 0)) {
    warnings.push({
      code: "DOOR_NOT_VERIFIED",
      severity: "warn",
      message: "Door opening not verified.",
    });
  }

  if (ctx.profile?.flags.isAirUld && ctx.plan.equipmentOverrides.wheelArch) {
    warnings.push({
      code: "WHEEL_ARCH_IGNORED_AIR",
      severity: "info",
      message: "Wheel-arch restrictions do not apply to air cargo ULD profiles.",
    });
  }

  if (ctx.profile && ctx.mode === "planner") {
    const space = ctx.profile.innerMm;
    const overrides = ctx.plan.equipmentOverrides;
    const invalidDoor =
      (overrides.doorClearWidthMm != null && (overrides.doorClearWidthMm <= 0 || overrides.doorClearWidthMm > space.w)) ||
      (overrides.doorClearHeightMm != null && (overrides.doorClearHeightMm <= 0 || overrides.doorClearHeightMm > space.h));
    const arch = overrides.wheelArch;
    const invalidArch = Boolean(arch && !ctx.profile.flags.isAirUld && (
      arch.startXMm + arch.lengthMm > space.l ||
      arch.intrusionPerSideMm * 2 > space.w ||
      arch.heightMm > space.h
    ));
    const invalidObstacle = overrides.obstacles.some((obstacle) =>
      obstacle.xMm < 0 || obstacle.yMm < 0 || obstacle.zMm < 0 ||
      obstacle.xMm + obstacle.lengthMm > space.l ||
      obstacle.yMm + obstacle.heightMm > space.h ||
      obstacle.zMm + obstacle.widthMm > space.w
    );
    const axle = overrides.axleModel;
    const invalidAxle = Boolean(axle && (
      axle.frontXMm < 0 ||
      axle.frontXMm >= axle.rearXMm ||
      axle.rearXMm > space.l
    ));
    if (invalidDoor || invalidArch || invalidObstacle || invalidAxle) {
      warnings.push({
        code: "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS",
        severity: "error",
        message: "A door, wheel-arch, or obstacle restriction is outside the selected equipment bounds.",
      });
    }
  }

  let totalVol = 0;
  let totalWeight = 0;
  for (const line of ctx.lines) {
    if (!isLineComplete(line)) continue;
    totalVol += lineVolumeMm3(line);
    totalWeight += lineWeightG(line);

    if (ctx.mode === "planner" && line.unitWeightG == null) {
      warnings.push({
        code: "MISSING_UNIT_WEIGHT",
        severity: "warn",
        lineId: line.lineId,
        message: "Unit weight is missing; cargo weight, payload, and axle estimates are incomplete for this row.",
      });
    }

    if (line.permissions.palletMode === "pallet_required" && !line.loadedPallet) {
      warnings.push({
        code: "PALLETIZATION_REQUIRED",
        severity: "error",
        lineId: line.lineId,
        message: "This cargo row must be converted to a loaded pallet before planning.",
      });
    }

    if (
      line.permissions.palletMode === "already_on_pallet" &&
      line.permissions.rotation === "full_3d_allowed"
    ) {
      warnings.push({
        code: "PALLET_FULL3D_BLOCKED",
        severity: "error",
        lineId: line.lineId,
        message: "Loaded pallets cannot use full 3D rotation.",
      });
    }

    if (ctx.profile && ctx.mode === "planner") {
      const dims = lineToDims(line);
      if (!dims) continue;
      const innerH = ctx.profile.innerMm.h;
      const aabb = aabbMm(dims);
      const upright =
        line.permissions.uprightRequired || line.permissions.palletMode === "already_on_pallet";
      const rotation = rotationPolicyFromLine(line.permissions.rotation, upright);
      const orientations =
        dims.shape === "box"
          ? orientationsForBox(aabb.l, aabb.w, aabb.h, rotation, upright)
          : [{ l: aabb.l, w: aabb.w, h: aabb.h, id: "CYL" }];
      const fits = orientations.some((o) => o.h <= innerH);
      if (!fits) {
        warnings.push({
          code: "HEIGHT_NO_ORIENTATION_FITS",
          severity: "error",
          lineId: line.lineId,
          message: `No orientation fits profile height (${innerH} mm).`,
        });
      }
      if (hasDoorRestriction) {
        const passesDoor = orientations.some((o) => (doorWidth == null || o.w <= doorWidth) && (doorHeight == null || o.h <= doorHeight));
        if (!passesDoor) {
          warnings.push({
            code: "DOOR_CARGO_NO_ORIENTATION_FITS",
            severity: "error",
            lineId: line.lineId,
            message: `No permitted orientation fits the entered door restriction (${doorWidth ?? "—"} x ${doorHeight ?? "—"} mm).`,
          });
        }
      }
      void minFootprintHeightMm(dims);
    }
  }

  if (ctx.profile) {
    const usableM3 = profileUsableVolumeM3(ctx.profile);
    const totalM3 = totalVol / 1e9;
    if (totalM3 > usableM3) {
      warnings.push({
        code: "VOLUME_EXCEEDS_USABLE",
        severity: "warn",
        message: "Total volume exceeds usable equipment volume.",
      });
    }
    // Shipment-wide mass can exceed a single profile's payload when the plan
    // intentionally splits cargo across multiple containers. The packer checks
    // payload per generated container; this aggregate preflight must not reject it.
    if (totalWeight > ctx.profile.payloadG && !ctx.plan.allowMultipleContainers) {
      warnings.push({
        code: "PAYLOAD_EXCEEDS",
        severity: "error",
        message: "Total weight exceeds equipment payload.",
      });
    }
  }

  if (ctx.plan.freight.enabled && totalVol > 0) {
    warnings.push({
      code: "CHARGEABLE_WM_APPLIED",
      severity: "info",
      message: "Chargeable W/M basis applied.",
    });
  }

  return mergeWarnings(warnings);
}

export function methodEligibility(
  method: string,
  lines: CargoLine[],
): { eligible: boolean; reason?: string } {
  const hasPalletRequired = lines.some((l) => l.permissions.palletMode === "pallet_required");
  if (hasPalletRequired && ["deeper_search", "pro_optimization"].includes(method)) {
    return { eligible: false, reason: "Palletized workflow uses a separate plan." };
  }
  return { eligible: true };
}
