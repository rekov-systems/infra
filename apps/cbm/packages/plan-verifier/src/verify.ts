import {
  aabbMm,
  centeredLoadHasSupport,
  cargoShapesIntersect,
  footprintAreaMm2,
  lineToDims,
  orientationsForBox,
  rotationPolicyFromLine,
  supportOverlapAreaMm2,
  type BlockedVolumeMm,
  type CargoLine,
  type EffectiveLoadSpace,
  type Placement,
  type PlanSettings,
} from "@cbm/domain";

export interface PlanViolation {
  code: string;
  message: string;
  placementIndex?: number;
  lineId?: string;
}

export interface VerifyPlacementPlanInput {
  placements: Placement[];
  lines: CargoLine[];
  space: EffectiveLoadSpace;
  settings: PlanSettings;
  blockedVolumes?: BlockedVolumeMm[];
}

interface AABB {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
}

function placementToAabb(p: Placement): AABB {
  return {
    x: p.xMm,
    y: p.yMm,
    z: p.zMm,
    l: p.lengthMm,
    w: p.widthMm,
    h: p.heightMm,
  };
}

function blockedToAabb(v: BlockedVolumeMm): AABB {
  return {
    x: v.xMm,
    y: v.yMm,
    z: v.zMm,
    l: v.lengthMm,
    w: v.widthMm,
    h: v.heightMm,
  };
}

function intersects(a: AABB, b: AABB): boolean {
  return (
    a.x < b.x + b.l &&
    a.x + a.l > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y &&
    a.z < b.z + b.w &&
    a.z + a.w > b.z
  );
}

function fitsInInner(
  box: AABB,
  origin: { x: number; y: number; z: number },
  inner: { l: number; w: number; h: number },
  blocked: AABB[] = [],
): boolean {
  const minX = origin.x;
  const minY = origin.y;
  const minZ = origin.z;
  const maxX = origin.x + inner.l;
  const maxY = origin.y + inner.h;
  const maxZ = origin.z + inner.w;

  if (
    box.x < minX ||
    box.y < minY ||
    box.z < minZ ||
    box.x + box.l > maxX ||
    box.y + box.h > maxY ||
    box.z + box.w > maxZ
  ) {
    return false;
  }
  return !blocked.some((b) => intersects(box, b));
}

function countStackLayers(items: Array<{ box: AABB }>): number {
  const levels = items.map(({ box }) => box.y).sort((a, b) => a - b);
  let count = 0;
  let previous = Number.NEGATIVE_INFINITY;
  for (const level of levels) {
    if (level - previous <= 1) continue;
    count += 1;
    previous = level;
  }
  return count;
}

function supportRatio(box: AABB, shape: CargoLine["shape"], others: Array<{ box: AABB; shape?: CargoLine["shape"] }>): number {
  if (box.y < 1) return 1;
  const baseY = box.y;
  const below = others.filter((item) => Math.abs(item.box.y + item.box.h - baseY) <= 1);
  if (below.length === 0) return 0;
  const footprint = footprintAreaMm2(box, shape);
  const supported = below.reduce((sum, item) => sum + supportOverlapAreaMm2(box, shape, item.box, item.shape), 0);
  return footprint > 0 ? Math.min(1, supported / footprint) : 0;
}

function footprintIntersects(a: AABB, b: AABB): boolean {
  return a.x < b.x + b.l && a.x + a.l > b.x && a.z < b.z + b.w && a.z + a.w > b.z;
}

function lineById(lines: CargoLine[]): Map<string, CargoLine> {
  return new Map(lines.map((l) => [l.lineId, l]));
}

function orientationAllowed(
  line: CargoLine,
  placement: Placement,
): { ok: boolean; uprightViolation: boolean } {
  const dims = lineToDims(line);
  if (!dims) return { ok: false, uprightViolation: false };

  if (dims.shape === "cylinder") {
    const aabb = aabbMm(dims);
    const ok =
      placement.lengthMm === aabb.l &&
      placement.widthMm === aabb.w &&
      placement.heightMm === aabb.h &&
      placement.orientationId === "CYL";
    return { ok, uprightViolation: false };
  }

  const aabb = aabbMm(dims);
  const upright =
    line.permissions.uprightRequired || line.permissions.palletMode === "already_on_pallet";
  const rotation = rotationPolicyFromLine(line.permissions.rotation, upright);
  const allowed = orientationsForBox(aabb.l, aabb.w, aabb.h, rotation, upright);

  const match = allowed.find(
    (o) =>
      o.l === placement.lengthMm &&
      o.w === placement.widthMm &&
      o.h === placement.heightMm &&
      o.id === placement.orientationId,
  );
  if (!match) return { ok: false, uprightViolation: upright };

  if (upright && placement.heightMm !== line.heightMm) {
    return { ok: false, uprightViolation: true };
  }
  return { ok: true, uprightViolation: false };
}

function touchesDifferentGroupAtSameLevel(
  candidate: AABB,
  line: CargoLine,
  allBoxes: AABB[],
  linesAtIndex: Array<CargoLine | undefined>,
  placements: Placement[],
  settings: PlanSettings,
  selfIndex: number,
): boolean {
  if (!settings.globalRules.keepGroupsSeparate || !line.groupId) return false;
  for (let j = 0; j < allBoxes.length; j++) {
    if (j === selfIndex) continue;
    if ((placements[j]?.containerIndex ?? 0) !== (placements[selfIndex]?.containerIndex ?? 0)) continue;
    const b = allBoxes[j];
    const other = linesAtIndex[j];
    if (!other?.groupId || other.groupId === line.groupId) continue;
    const sameLevel = Math.abs(b.y - candidate.y) <= 1;
    const stackedContact = Math.abs(b.y + b.h - candidate.y) <= 1 || Math.abs(candidate.y + candidate.h - b.y) <= 1;
    // Use cargo footprints instead of AABBs: include support contact between
    // groups, while allowing separated circular footprints whose bounds overlap.
    if ((sameLevel || stackedContact) && supportOverlapAreaMm2(candidate, line.shape, b, other.shape) > 0) return true;
  }
  return false;
}

function unitWeightGForLine(line: CargoLine): number {
  // Cargo-row data is authoritative. The placement copy is only checked for
  // consistency and must never fill a missing row weight.
  return line.unitWeightG ?? 0;
}

function hasValidPlacementNumbers(placement: Placement): boolean {
  return [placement.xMm, placement.yMm, placement.zMm].every((value) => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER) &&
    [placement.lengthMm, placement.widthMm, placement.heightMm].every((value) => Number.isSafeInteger(value) && value > 0) &&
    Number.isSafeInteger(placement.instanceIndex) && placement.instanceIndex >= 0 &&
    Number.isSafeInteger(placement.placementOrder) && placement.placementOrder >= 0 &&
    (placement.weightG == null || (Number.isSafeInteger(placement.weightG) && placement.weightG >= 0)) &&
    (placement.containerIndex == null || (Number.isInteger(placement.containerIndex) && placement.containerIndex >= 0));
}

export function verifyPlacementPlan(input: VerifyPlacementPlanInput): {
  ok: boolean;
  violations: PlanViolation[];
} {
  const { placements, lines, space, settings, blockedVolumes = [] } = input;
  const lineCounts = new Map<string, number>();
  for (const line of lines) lineCounts.set(line.lineId, (lineCounts.get(line.lineId) ?? 0) + 1);
  const duplicateLineIds = new Set([...lineCounts].filter(([, count]) => count > 1).map(([lineId]) => lineId));
  const violations: PlanViolation[] = [...duplicateLineIds].map((lineId) => ({
    code: "UNKNOWN_LINE",
    message: `Cargo row identifier ${lineId} is ambiguous.`,
    lineId,
  }));
  const lineMap = lineById(lines);
  const blocked = blockedVolumes.map(blockedToAabb);
  const boxes = placements.map(placementToAabb);
  const linesAtIndex = placements.map((p) => lineMap.get(p.lineId));
  const seenInstances = new Set<string>();
  const seenPlacementOrders = new Set<string>();

  // Sweep on the longitudinal axis to check only pairs whose x-ranges can
  // overlap. Generated plans commonly contain thousands of floor cartons;
  // comparing every pair made independent verification quadratic even when
  // the boxes were in separate lanes.
  const overlapPartners = new Map<number, number[]>();
  const xOrder = boxes.map((_, index) => index).sort((a, b) => boxes[a]!.x - boxes[b]!.x);
  const active: number[] = [];
  for (const index of xOrder) {
    const box = boxes[index]!;
    for (let i = active.length - 1; i >= 0; i--) {
      if (boxes[active[i]!]!.x + boxes[active[i]!]!.l <= box.x) active.splice(i, 1);
    }
    for (const otherIndex of active) {
      if ((placements[index]?.containerIndex ?? 0) !== (placements[otherIndex]?.containerIndex ?? 0)) continue;
      const other = boxes[otherIndex]!;
      if (box.y >= other.y + other.h || box.y + box.h <= other.y || box.z >= other.z + other.w || box.z + box.w <= other.z) continue;
      if (!cargoShapesIntersect(box, linesAtIndex[index]?.shape, other, linesAtIndex[otherIndex]?.shape)) continue;
      const first = Math.min(index, otherIndex), second = Math.max(index, otherIndex);
      const partners = overlapPartners.get(first);
      if (partners) partners.push(second);
      else overlapPartners.set(first, [second]);
    }
    active.push(index);
  }

  for (let i = 0; i < placements.length; i++) {
    const placement = placements[i];
    const line = lineMap.get(placement.lineId);
    const box = boxes[i];

    // The verifier is also called at API and manual-edit boundaries. Keep it
    // defensive even when normal callers have already parsed PlacementSchema:
    // NaN/negative extents can otherwise poison the sweep and payload totals.
    if (!hasValidPlacementNumbers(placement)) {
      violations.push({
        code: "INVALID_PLACEMENT_GEOMETRY",
        message: "Placement coordinates, dimensions, indices, or weight are invalid.",
        placementIndex: i,
        lineId: placement.lineId,
      });
      continue;
    }

    const placementOrderKey = `${placement.containerIndex ?? 0}:${placement.placementOrder}`;
    if (seenPlacementOrders.has(placementOrderKey)) {
      violations.push({
        code: "DUPLICATE_PLACEMENT_ORDER",
        message: "Placement sequence numbers must be unique.",
        placementIndex: i,
        lineId: placement.lineId,
      });
    }
    seenPlacementOrders.add(placementOrderKey);

    if (!line) {
      violations.push({
        code: "UNKNOWN_LINE",
        message: `Placement references unknown line ${placement.lineId}.`,
        placementIndex: i,
        lineId: placement.lineId,
      });
      continue;
    }
    if (duplicateLineIds.has(line.lineId)) continue;

    const instanceKey = `${line.lineId}:${placement.instanceIndex}`;
    if (seenInstances.has(instanceKey)) {
      violations.push({ code: "DUPLICATE_INSTANCE", message: "The same cargo unit appears more than once in the placement plan.", placementIndex: i, lineId: line.lineId });
    }
    seenInstances.add(instanceKey);
    if (!Number.isInteger(placement.instanceIndex) || placement.instanceIndex < 0 || placement.instanceIndex >= line.quantity) {
      violations.push({ code: "INSTANCE_OUT_OF_RANGE", message: "The placement references a cargo unit outside the row quantity.", placementIndex: i, lineId: line.lineId });
    }
    // A placement is a derived layout record, not an alternate source of cargo
    // mass. In particular, an imported/shared snapshot must not be able to
    // invent a weight for a row whose unit weight is unknown and thereby make
    // payload or stack-load checks appear assessed.
    if (placement.weightG != null && placement.weightG !== line.unitWeightG) {
      violations.push({ code: "PLACEMENT_WEIGHT_MISMATCH", message: "The placement weight does not match the cargo row's unit weight.", placementIndex: i, lineId: line.lineId });
    }

    if (!fitsInInner(box, space.originMm, space.innerMm, blocked)) {
      violations.push({
        code: "OUT_OF_SPACE",
        message: "Placement is outside the load space or intersects a blocked volume.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    for (const j of overlapPartners.get(i) ?? []) {
      violations.push({
        code: "OVERLAP",
        message: `Placement overlaps with placement ${j}.`,
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    const orient = orientationAllowed(line, placement);
    if (!orient.ok) {
      violations.push({
        code: orient.uprightViolation ? "UPRIGHT_REQUIRED" : "ORIENTATION_NOT_ALLOWED",
        message: orient.uprightViolation
          ? "Item must remain upright with original height vertical."
          : "Orientation does not match line rotation rules.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    const doorWidth = settings.equipmentOverrides.doorClearWidthMm;
    const doorHeight = settings.equipmentOverrides.doorClearHeightMm;
    if (
      orient.ok &&
      ((doorWidth != null && placement.widthMm > doorWidth) || (doorHeight != null && placement.heightMm > doorHeight))
    ) {
      violations.push({
        code: "PLACEMENT_DOOR_OPENING_EXCEEDED",
        message: "The placed orientation exceeds the declared clear door opening.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    const others = box.y > 0
      ? boxes.flatMap((other, idx) => idx === i || (placements[idx]?.containerIndex ?? 0) !== (placement.containerIndex ?? 0) ? [] : [{ box: other, shape: linesAtIndex[idx]?.shape }])
      : [];
    const carriers: CargoLine[] = [];
    if (box.y > 0) {
      const baseY = box.y;
      for (let j = 0; j < boxes.length; j++) {
        if (j === i || (placements[j]?.containerIndex ?? 0) !== (placement.containerIndex ?? 0)) continue;
        const b = boxes[j];
        if (Math.abs(b.y + b.h - baseY) > 1) continue;
        const carrier = linesAtIndex[j];
        const supportArea = supportOverlapAreaMm2(box, line.shape, b, carrier?.shape);
        // Cylinders have no load-bearing flat top. Still recognize a cargo unit
        // positioned directly above their footprint so partial-support rules
        // (including a zero threshold) cannot make an unsupported stack pass.
        if (supportArea <= 0 && !(carrier?.shape === "cylinder" && footprintIntersects(box, b))) continue;
        if (carrier) carriers.push(carrier);
      }
    }

    if (box.y > 0 && !line.permissions.stackable) {
      violations.push({
        code: "NOT_STACKABLE",
        message: "Non-stackable item is not on the floor.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    if (carriers.some((c) => c.shape === "cylinder" || !c.permissions.stackable)) {
      violations.push({
        code: "ON_NON_STACKABLE",
        message: "Placement rests on a non-stackable item below.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    if (carriers.some((c) => c.permissions.fragile)) {
      violations.push({
        code: "ON_FRAGILE",
        message: "Placement rests on fragile cargo below.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    // Mirror the packing engine's conservative per-carrier checks so imported or
    // manually edited placements receive the same scrutiny as generated plans.
    if (box.y > 0) {
      for (let j = 0; j < boxes.length; j++) {
        if (j === i || (placements[j]?.containerIndex ?? 0) !== (placement.containerIndex ?? 0)) continue;
        const carrier = linesAtIndex[j];
        if (!carrier) continue;
        const base = boxes[j];
        if (Math.abs(base.y + base.h - box.y) > 1) continue;
        const overlap = supportOverlapAreaMm2(box, line.shape, base, carrier.shape);
        if (overlap <= 0) continue;
        const above = boxes.flatMap((upper, k) => {
          if (k === j || (placements[k]?.containerIndex ?? 0) !== (placement.containerIndex ?? 0) || upper.y < base.y + base.h - 1) return [];
          const upperLine = linesAtIndex[k];
          const area = upperLine ? supportOverlapAreaMm2(upper, upperLine.shape, base, carrier.shape) : 0;
          return area > 0 ? [{ index: k, area }] : [];
        });
        let carrierLimitExceeded = false;
        if (carrier.permissions.maxStackLayers != null && countStackLayers(above.map(({ index }) => ({ box: boxes[index]! }))) > carrier.permissions.maxStackLayers) {
          violations.push({ code: "MAX_STACK_LAYERS_EXCEEDED", message: "Cargo exceeds the allowed stack-layer limit.", placementIndex: i, lineId: line.lineId });
          carrierLimitExceeded = true;
        }
        if (carrier.permissions.maxStackKg != null) {
          const loadG = above.reduce((sum, item) => {
            const upper = boxes[item.index];
            const upperLine = linesAtIndex[item.index];
            if (!upper || !upperLine) return sum;
            return sum + unitWeightGForLine(upperLine) * item.area / Math.max(1, footprintAreaMm2(upper, upperLine.shape));
          }, 0);
          const hasUnknownLoad = above.some(({ index }) => {
            const upperLine = linesAtIndex[index];
            return upperLine != null && placements[index]?.weightG == null && upperLine.unitWeightG == null;
          });
          if (loadG / 1000 > carrier.permissions.maxStackKg) {
            violations.push({ code: "MAX_STACK_WEIGHT_EXCEEDED", message: "Cargo exceeds the allowed stack load.", placementIndex: i, lineId: line.lineId });
            carrierLimitExceeded = true;
          }
          if (hasUnknownLoad) {
            violations.push({ code: "STACK_WEIGHT_UNASSESSED", message: "A supported unit has no known weight, so the carrier's maximum stack load cannot be verified.", placementIndex: i, lineId: carrier.lineId });
            carrierLimitExceeded = true;
          }
        }
        if (carrierLimitExceeded) break;
      }
    }

    const ratio = supportRatio(box, line.shape, others);
    if (
      box.y > 0 &&
      line.shape === "box" &&
      line.supportProfilePro === "strict" &&
      !centeredLoadHasSupport(
        box,
        others.filter((item) => item.shape === "box").map((item) => item.box),
      )
    ) {
      violations.push({
        code: "UNBALANCED_RIGID_SUPPORT",
        message: "The centered load center of gravity falls outside the convex hull of rigid support faces.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }
    const threshold = settings.globalRules.partialSupportThreshold;
    if (box.y > 0 && !settings.globalRules.allowPartialSupport && ratio < 1) {
      violations.push({
        code: "INSUFFICIENT_SUPPORT",
        message: "Placement does not have full support below.",
        placementIndex: i,
        lineId: line.lineId,
      });
    } else if (
      box.y > 0 &&
      settings.globalRules.allowPartialSupport &&
      ratio < threshold
    ) {
      violations.push({
        code: "INSUFFICIENT_SUPPORT",
        message: `Support ratio ${ratio.toFixed(2)} is below threshold ${threshold}.`,
        placementIndex: i,
        lineId: line.lineId,
      });
    }

    if (touchesDifferentGroupAtSameLevel(box, line, boxes, linesAtIndex, placements, settings, i)) {
      violations.push({
        code: "GROUPS_NOT_SEPARATE",
        message: "Different cargo groups touch at the same level.",
        placementIndex: i,
        lineId: line.lineId,
      });
    }

  }

  const weightByContainer = new Map<number, number>();
  for (let i = 0; i < placements.length; i++) {
    if (!hasValidPlacementNumbers(placements[i]!)) continue;
    const placement = placements[i]!;
    const line = lineMap.get(placement.lineId);
    if (!line) continue;
    const containerIndex = placement.containerIndex ?? 0;
    weightByContainer.set(containerIndex, (weightByContainer.get(containerIndex) ?? 0) + unitWeightGForLine(line));
  }
  for (const [containerIndex, totalWeightG] of weightByContainer) {
    if (totalWeightG <= space.maxPayloadG) continue;
    violations.push({
      code: "PAYLOAD_EXCEEDED",
      message: `Container ${containerIndex + 1} placed weight ${totalWeightG} g exceeds max payload ${space.maxPayloadG} g.`,
    });
  }

  return { ok: violations.length === 0, violations };
}
