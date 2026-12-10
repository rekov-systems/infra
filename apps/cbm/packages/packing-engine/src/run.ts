import type { CargoLine, PackingMethod, PackingResult, Placement, PlanSettings, RuleWarning } from "@cbm/domain";
import type { EffectiveLoadSpace, EquipmentProfile, PackingRequest } from "@cbm/domain";
import { evaluateRules } from "@cbm/rules-engine";
import { defaultMeasurementContext, isLineComplete, TECH_LIMITS } from "@cbm/domain";
import { packGreedy } from "./greedy";
import { computeAxleLoads, computeAxleWarnings, computeMetrics } from "./metrics";
import { packMaxVolumeBaseline, runMaxVolumeV2, runProSearch, runSeedSearch } from "./seed-search";
import { packWithStrategy } from "./pack-hybrid";
import { blockedVolumesToAabb } from "./space";
import type { PackOutput } from "./extreme-points";
import type { AABB } from "./placement-utils";
import { verifyPlacementPlan } from "@cbm/plan-verifier";
import { selectPackingCandidate, selectSequenceFeasibleCandidate } from "./select-candidate";

function runGreedyVariant(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  variant: PackingMethod,
  blocked: AABB[],
  deadlineMs?: number,
) {
  const opts =
    variant === "easy_loading"
      ? { preferFloor: true, sortMode: "footprint" as const, sortByStop: true, placementMode: "loading" as const }
      : variant === "route_first"
        ? { sortByStop: true, preferFloor: true, sortMode: "volume" as const }
        : variant === "stability_first"
          ? { preferFloor: true, sortMode: "weight" as const, sortByStop: settings.globalRules.strictStopOrder, placementMode: "stability" as const }
          : settings.globalRules.preferEasyUnloading
            ? { preferFloor: true, sortMode: "footprint" as const, sortByStop: settings.globalRules.strictStopOrder }
          : variant === "max_volume"
            ? { sortMode: "volume" as const, sortByStop: settings.globalRules.strictStopOrder }
            : variant === "best_balance"
              ? { sortMode: "longestEdge" as const, preferFloor: true, sortByStop: settings.globalRules.strictStopOrder }
              : { sortByStop: settings.globalRules.strictStopOrder };
  return packGreedy(lines, space, settings, deadlineMs == null ? opts : { ...opts, deadlineMs }, "hybrid", blocked);
}

export function dropOffOrderWarnings(
  lines: CargoLine[],
  placements: Placement[],
  profile?: import("@cbm/domain").EquipmentProfile,
): RuleWarning[] {
  // The planner's longitudinal axis points toward the rear doors only for
  // conventional sea containers and road trailers. Other equipment needs its
  // own loading-direction model before this check can make a useful claim.
  if (!profile || !["sea", "road"].includes(profile.category)) return [];
  const lineById = new Map(lines.map((line) => [line.lineId, line]));
  const warnings: RuleWarning[] = [];
  const warnedLines = new Set<string>();
  for (let i = 0; i < placements.length; i++) {
    const a = placements[i]!;
    const lineA = lineById.get(a.lineId);
    if (!lineA?.stopOrder) continue;
    for (let j = i + 1; j < placements.length; j++) {
      const b = placements[j]!;
      if ((a.containerIndex ?? 0) !== (b.containerIndex ?? 0)) continue;
      const lineB = lineById.get(b.lineId);
      if (!lineB?.stopOrder || lineA.stopOrder === lineB.stopOrder) continue;
      const earlier = lineA.stopOrder < lineB.stopOrder ? { placement: a, line: lineA } : { placement: b, line: lineB };
      const later = lineA.stopOrder < lineB.stopOrder ? { placement: b, line: lineB } : { placement: a, line: lineA };
      const sharesLane =
        earlier.placement.zMm < later.placement.zMm + later.placement.widthMm &&
        earlier.placement.zMm + earlier.placement.widthMm > later.placement.zMm &&
        earlier.placement.yMm < later.placement.yMm + later.placement.heightMm &&
        earlier.placement.yMm + earlier.placement.heightMm > later.placement.yMm;
      const laterIsCloserToDoor =
        later.placement.xMm + later.placement.lengthMm / 2 >
        earlier.placement.xMm + earlier.placement.lengthMm / 2;
      const laterIsStackedOnEarlier =
        later.placement.yMm >= earlier.placement.yMm + earlier.placement.heightMm - 1 &&
        earlier.placement.xMm < later.placement.xMm + later.placement.lengthMm &&
        earlier.placement.xMm + earlier.placement.lengthMm > later.placement.xMm &&
        earlier.placement.zMm < later.placement.zMm + later.placement.widthMm &&
        earlier.placement.zMm + earlier.placement.widthMm > later.placement.zMm;
      if ((sharesLane && laterIsCloserToDoor || laterIsStackedOnEarlier) && !warnedLines.has(earlier.line.lineId)) {
        warnings.push({
          code: "DROP_OFF_ORDER_BLOCKED",
          severity: "warn",
          lineId: earlier.line.lineId,
          message: laterIsStackedOnEarlier
            ? "A later-stop item is stacked over an earlier-stop item, blocking its removal."
            : "A later-stop item is positioned closer to the loading door in the same lane.",
        });
        warnedLines.add(earlier.line.lineId);
      }
    }
  }
  return warnings;
}

/** Warn when an earlier placed unit blocks a later unit's path from rear doors. */
export function loadingAccessWarnings(
  lines: CargoLine[],
  placements: Placement[],
  profile?: import("@cbm/domain").EquipmentProfile,
): RuleWarning[] {
  if (!profile || !["sea", "road"].includes(profile.category)) return [];
  const lineById = new Map(lines.map((line) => [line.lineId, line]));
  const ordered = [...placements].sort((a, b) => a.placementOrder - b.placementOrder);
  const warnings: RuleWarning[] = [];
  const warnedLines = new Set<string>();
  for (let i = 0; i < ordered.length; i++) {
    const placedEarlier = ordered[i]!;
    for (let j = i + 1; j < ordered.length; j++) {
      const loadedLater = ordered[j]!;
      if ((placedEarlier.containerIndex ?? 0) !== (loadedLater.containerIndex ?? 0)) continue;
      // Cargo is inserted through the rear doors toward decreasing x. An
      // earlier placement blocks the later unit only when it intersects the
      // longitudinal corridor between that unit and the door. A center-point
      // comparison alone creates false positives for non-overlapping spans.
      const corridorStart = loadedLater.xMm + loadedLater.lengthMm;
      const corridorEnd = profile.innerMm.l;
      const blocksDoorCorridor =
        placedEarlier.xMm < corridorEnd &&
        placedEarlier.xMm + placedEarlier.lengthMm > corridorStart;
      if (!blocksDoorCorridor) continue;
      const sharesAccessLane =
        placedEarlier.zMm < loadedLater.zMm + loadedLater.widthMm &&
        placedEarlier.zMm + placedEarlier.widthMm > loadedLater.zMm &&
        placedEarlier.yMm < loadedLater.yMm + loadedLater.heightMm &&
        placedEarlier.yMm + placedEarlier.heightMm > loadedLater.yMm;
      if (!sharesAccessLane || warnedLines.has(loadedLater.lineId)) continue;
      warnings.push({
        code: "LOADING_ACCESS_BLOCKED",
        severity: "warn",
        lineId: loadedLater.lineId,
        message: "An earlier-loaded item blocks a later item's path from the loading door in the same lane.",
      });
      warnedLines.add(loadedLater.lineId);
    }
  }
  return warnings;
}

/** Count declared stop-order and door-access conflicts for candidate ranking. */
export function sequenceConflictCount(
  lines: CargoLine[],
  placements: Placement[],
  profile?: import("@cbm/domain").EquipmentProfile,
): number {
  if (!profile || !["sea", "road"].includes(profile.category)) return 0;
  return dropOffOrderWarnings(lines, placements, profile).length +
    loadingAccessWarnings(lines, placements, profile).length;
}

export function runPacking(
  request: PackingRequest,
  _supportsAxleCards: boolean,
  profileForRules?: import("@cbm/domain").EquipmentProfile,
): PackingResult {
  const start = performance.now();
  const seed = request.seed ?? 1;
  const method = request.method;
  const deadlineMs = request.budgetMs == null ? undefined : start + Math.max(1, request.budgetMs);
  const blocked = blockedVolumesToAabb(request.blockedVolumes ?? []);
  const palletizationRequired = request.lines.filter(
    (line) => isLineComplete(line) && line.permissions.palletMode === "pallet_required" && !line.loadedPallet,
  );

  if (palletizationRequired.length) {
    const requested = request.lines.filter(isLineComplete).reduce((sum, line) => sum + line.quantity, 0);
    const warnings = evaluateRules({
      lines: request.lines,
      profile: profileForRules,
      plan: request.settings,
      measurement: defaultMeasurementContext(),
      mode: "planner",
    });
    warnings.push({ code: "UNPLACED_ITEMS", severity: "warn", message: `${requested} items unplaced until palletization is complete.` });
    return {
      requested,
      placed: 0,
      unplaced: requested,
      placements: [],
      warnings,
      metrics: computeMetrics([], 0, 0, request.space),
      methodUsed: method,
      elapsedMs: performance.now() - start,
      seed,
    };
  }

  const restrictionWarnings = evaluateRules({
    lines: request.lines,
    profile: profileForRules,
    plan: request.settings,
    measurement: defaultMeasurementContext(),
    mode: "planner",
  });
  // A profile-bound error makes the restriction set invalid. A cargo-door
  // error means no permitted cargo orientation can enter the declared opening;
  // the placement solver does not model swept entry paths, so it must not
  // return a seemingly feasible plan for that cargo.
  if (restrictionWarnings.some((warning) =>
    warning.code === "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS" ||
    warning.code === "DOOR_CARGO_NO_ORIENTATION_FITS"
  )) {
    const requested = request.lines.filter(isLineComplete).reduce((sum, line) => sum + line.quantity, 0);
    if (requested) restrictionWarnings.push({ code: "UNPLACED_ITEMS", severity: "warn", message: `${requested} items unplaced until cargo or equipment restrictions are corrected.` });
    return {
      requested, placed: 0, unplaced: requested, placements: [], warnings: restrictionWarnings,
      metrics: computeMetrics([], 0, 0, request.space), methodUsed: method,
      elapsedMs: performance.now() - start, seed,
    };
  }

  const requestedItems = request.lines.filter(isLineComplete).reduce((sum, line) => sum + line.quantity, 0);
  // Search strategies own their baseline; avoid an unbudgeted greedy pass
  // before their requested deadline begins.
  const searchOwnsBaseline = ["deeper_search", "pro_optimization", "max_volume_v2", "max_volume", "best_balance", "layer_build", "easy_loading", "stability_first", "route_first"].includes(method);
  let best: PackOutput = searchOwnsBaseline
    ? {
        placements: [], placed: 0, requested: requestedItems, weightG: 0, volumeMm3: 0,
      }
    : runGreedyVariant(request.lines, request.space, request.settings, "greedy", blocked, deadlineMs);
  let methodUsed: PackingMethod = "greedy";
  let axleFallback = false;

  if (method === "max_volume" || method === "best_balance") {
    if (method === "max_volume") {
      best = packMaxVolumeBaseline(
        request.lines,
        request.space,
        request.settings,
        {
          sortByStop: request.settings.globalRules.strictStopOrder,
          ...(deadlineMs == null ? {} : { deadlineMs }),
        },
        blocked,
      );
      methodUsed = "max_volume";
    } else {
      const a = runGreedyVariant(request.lines, request.space, request.settings, "max_volume", blocked, deadlineMs);
      const b = runGreedyVariant(request.lines, request.space, request.settings, "best_balance", blocked, deadlineMs);
      const c = packGreedy(request.lines, request.space, request.settings, {
        sortMode: "footprint",
        sortByStop: request.settings.globalRules.strictStopOrder,
        ...(deadlineMs == null ? {} : { deadlineMs }),
      }, "hybrid", blocked);
      const candidates = [
        { pack: a, m: "max_volume" as const },
        { pack: b, m: "best_balance" as const },
        { pack: c, m: "max_volume" as const },
      ];
      const winner = selectPackingCandidate(
        candidates.map(({ pack, m }) => ({ pack, method: m })),
        method,
        request.lines,
        request.space,
      );
      best = winner.pack;
      methodUsed = winner.method === "best_balance" ? "best_balance" : "max_volume";
    }
  } else if (
    method === "easy_loading" ||
    method === "stability_first" ||
    method === "route_first"
  ) {
    best = runGreedyVariant(request.lines, request.space, request.settings, method, blocked, deadlineMs);
    methodUsed = method;
  } else if (method === "pro_optimization") {
    const budget = Math.min(request.budgetMs ?? TECH_LIMITS.proOptimizationCapMs, TECH_LIMITS.proOptimizationCapMs);
    best = runProSearch(
      request.lines,
      request.space,
      request.settings,
      seed,
      budget,
      { sortByStop: request.settings.globalRules.strictStopOrder },
      blocked,
    );
    methodUsed = method;
  } else if (method === "deeper_search") {
    const budget = request.budgetMs ?? 5000;
    best = runSeedSearch(
      request.lines,
      request.space,
      request.settings,
      seed,
      budget,
      { sortByStop: request.settings.globalRules.strictStopOrder },
      blocked,
    );
    methodUsed = method;
  } else if (method === "max_volume_v2") {
    const budget = request.budgetMs ?? 5000;
    best = runMaxVolumeV2(
      request.lines,
      request.space,
      request.settings,
      seed,
      budget,
      { sortByStop: request.settings.globalRules.strictStopOrder },
      blocked,
    );
    methodUsed = method;
  } else if (method === "layer_build") {
    best = packWithStrategy(
      request.lines,
      request.space,
      request.settings,
      {
        sortMode: "footprint",
        preferFloor: true,
        sortByStop: request.settings.globalRules.strictStopOrder,
        placementMode: "layers",
        ...(deadlineMs == null ? {} : { deadlineMs }),
      },
      "maximal_rectangles",
      blocked,
    );
    methodUsed = method;
  } else if (method === "sequence_feasible") {
    const strategies = ["hybrid", "extreme_points", "maximal_rectangles"] as const;
    const candidates: Array<{ pack: PackOutput; sequenceIssues: number }> = [];
    for (const strategy of strategies) {
      if (deadlineMs != null && candidates.length > 0 && performance.now() >= deadlineMs) break;
      const pack = packWithStrategy(request.lines, request.space, request.settings, {
        sortMode: "footprint",
        preferFloor: true,
        sortByStop: true,
        ...(deadlineMs == null ? {} : { deadlineMs }),
      }, strategy, blocked);
      const sequenceIssues = sequenceConflictCount(request.lines, pack.placements, profileForRules);
      candidates.push({ pack, sequenceIssues });
    }
    best = selectSequenceFeasibleCandidate(candidates).pack;
    methodUsed = method;
  } else if (method === "axle_aware") {
    const model = request.settings.equipmentOverrides.axleModel;
    const activeLines = request.lines.filter((line) => isLineComplete(line) && line.quantity > 0);
    if (!model || activeLines.some((line) => line.unitWeightG == null)) {
      best = runGreedyVariant(request.lines, request.space, request.settings, "max_volume", blocked, deadlineMs);
      methodUsed = "max_volume";
      axleFallback = true;
    } else {
      const candidates: PackOutput[] = [];
      candidateSearch: for (const sortMode of ["weight", "volume", "footprint", "longestEdge"] as const) {
        for (const strategy of ["hybrid", "extreme_points", "maximal_rectangles"] as const) {
          if (candidates.length > 0 && deadlineMs != null && performance.now() >= deadlineMs) break candidateSearch;
          const candidate = packWithStrategy(request.lines, request.space, request.settings, {
            sortMode,
            preferFloor: true,
            sortByStop: request.settings.globalRules.strictStopOrder,
            ...(deadlineMs == null ? {} : { deadlineMs }),
          }, strategy, blocked);
          candidates.push(candidate);
          if (candidate.budgetExhausted && deadlineMs != null && performance.now() >= deadlineMs) break candidateSearch;
        }
      }
      const violations = (candidate: PackOutput) => {
        const byContainer = new Map<number, Placement[]>();
        for (const placement of candidate.placements) {
          const index = placement.containerIndex ?? 0;
          byContainer.set(index, [...(byContainer.get(index) ?? []), placement]);
        }
        return [...byContainer.values()].reduce((count, placements) => {
          const axle = computeAxleLoads(placements, model, request.lines);
          return count + Number(axle.outsideSupportSpan) + Number(axle.missingWeight) + axle.loads.filter((load) => load.loadKg > load.limitKg).length;
        }, 0);
      };
      best = candidates.reduce((winner, candidate) => {
        const candidateViolations = violations(candidate);
        const winnerViolations = violations(winner);
        if (candidateViolations !== winnerViolations) return candidateViolations < winnerViolations ? candidate : winner;
        if (candidate.placed !== winner.placed) return candidate.placed > winner.placed ? candidate : winner;
        return candidate.volumeMm3 > winner.volumeMm3 ? candidate : winner;
      });
      methodUsed = method;
    }
  } else if (method !== "greedy") {
    best = runGreedyVariant(request.lines, request.space, request.settings, method, blocked, deadlineMs);
    methodUsed = method;
  }

  const warnings = evaluateRules({
    lines: request.lines,
    profile: profileForRules,
    plan: request.settings,
    measurement: defaultMeasurementContext(),
    mode: "planner",
  });

  if (axleFallback) {
    warnings.push({
      code: "AXLE_MODEL_REQUIRED",
      severity: "warn",
      message: "Axle-aware placement needs front/rear support positions, measured base loads, group limits, and known cargo weights. A Max Volume plan is returned without an axle assessment.",
    });
  }

  const axleModel = request.settings.equipmentOverrides.axleModel;
  if (axleModel && best.placements.length && !axleFallback) warnings.push(...computeAxleWarnings(best.placements, axleModel, request.lines));

  if (best.requested > best.placed) {
    warnings.push({
      code: "UNPLACED_ITEMS",
      severity: "warn",
      message: `${best.requested - best.placed} items unplaced.`,
    });
    if (best.budgetExhausted) {
      warnings.push({
        code: "SEARCH_BUDGET_EXHAUSTED",
        severity: "warn",
        message: "The search reached its time or candidate limit before placing every requested unit. Unplaced units are not proof that the cargo cannot fit.",
      });
    }
  }

  // Stop order is advisory whenever the cargo declares destinations. The
  // strict flag changes the packer's sort strategy; it should not hide a
  // detected unloading conflict from standard plans or saved reports.
  warnings.push(...dropOffOrderWarnings(request.lines, best.placements, profileForRules));
  warnings.push(...loadingAccessWarnings(request.lines, best.placements, profileForRules));

  // Run an independent placement check before returning a plan. Verify each
  // load space separately so identical coordinates in different containers
  // are not mistaken for overlaps and payload is assessed per unit.
  const containers = [...new Set(best.placements.map((placement) => placement.containerIndex ?? 0))];
  const verificationViolations = containers.flatMap((containerIndex) =>
    verifyPlacementPlan({
      placements: best.placements.filter((placement) => (placement.containerIndex ?? 0) === containerIndex),
      lines: request.lines,
      space: request.space,
      settings: request.settings,
      blockedVolumes: (request.blockedVolumes ?? []).map((volume) => ({
        xMm: volume.xMm,
        yMm: volume.yMm,
        zMm: volume.zMm,
        lengthMm: volume.lengthMm,
        widthMm: volume.widthMm,
        heightMm: volume.heightMm,
      })),
    }).violations,
  );
  const reported = new Set(warnings.map((warning) => `${warning.code}:${warning.lineId ?? ""}`));
  for (const violation of verificationViolations) {
    const key = `${violation.code}:${violation.lineId ?? ""}`;
    if (reported.has(key)) continue;
    reported.add(key);
    warnings.push({
      code: violation.code as RuleWarning["code"],
      severity: "error",
      ...(violation.lineId ? { lineId: violation.lineId } : {}),
      message: violation.message,
    });
  }

  const metrics = computeMetrics(
    best.placements,
    best.weightG,
    best.volumeMm3,
    request.space,
    axleModel,
    request.lines,
  );

  return {
    requested: best.requested,
    placed: best.placed,
    unplaced: best.requested - best.placed,
    placements: best.placements,
    warnings,
    metrics,
    methodUsed,
    elapsedMs: performance.now() - start,
    seed,
  };
}

export function equalFclSearchCeiling(activeRows: number, requestedCeiling = 10_000): number {
  const rowCount = Math.floor(activeRows);
  if (!Number.isFinite(rowCount) || rowCount <= 0) return 0;
  const requested = Number.isFinite(requestedCeiling) ? Math.max(0, Math.floor(requestedCeiling)) : 0;
  return Math.min(
    requested,
    Math.floor(TECH_LIMITS.equalFclMaxTrialItems / rowCount),
  );
}

export function findEqualQuantityFcl(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  maxQty = 10000,
  blockedVolumes: AABB[] = [],
  profile?: EquipmentProfile,
  budgetMs = 10_000,
): { qty: number; result: PackingResult; limitReached: boolean; activeRows: number; searchCeiling: number; budgetExhausted: boolean } {
  const boundedBudgetMs = Number.isFinite(budgetMs)
    ? Math.max(1, Math.min(TECH_LIMITS.workerTimeoutMs, Math.floor(budgetMs)))
    : 10_000;
  const deadlineMs = performance.now() + boundedBudgetMs;
  // Treat zero as an intentionally inactive row, but keep negative/fractional
  // quantities in validation so invalid rows cannot disappear from the FCL
  // trial while other rows are still planned.
  const active = lines.filter((l) => l.quantity !== 0);
  const emptyResult = (requested: number): PackingResult => ({
    requested, placed: 0, unplaced: requested, placements: [], warnings: [],
    metrics: { volumeUsedMm3: 0, weightG: 0 }, methodUsed: "max_volume", elapsedMs: 0, seed: 1,
  });
  if (!active.length || active.some((line) => !isLineComplete(line))) {
    return { qty: 0, result: emptyResult(active.length), limitReached: false, activeRows: active.length, searchCeiling: 0, budgetExhausted: false };
  }
  // Bound the expanded item count in every binary-search trial. `maxQty` is a
  // per-row ceiling; without this cap, 1,000 rows × 10,000 units creates ten
  // million pack items for a single trial before any placement begins.
  const searchCeiling = equalFclSearchCeiling(active.length, maxQty);
  if (!searchCeiling) return { qty: 0, result: emptyResult(active.length), limitReached: false, activeRows: active.length, searchCeiling, budgetExhausted: false };
  let lo = 1;
  let hi = searchCeiling;
  let bestQty = 0;
  let bestResult: PackingResult | null = null;
  let budgetExhausted = false;
  const trial = (qty: number): PackingResult | null => {
    const remainingMs = Math.floor(deadlineMs - performance.now());
    if (remainingMs <= 0) { budgetExhausted = true; return null; }
    const trialLines = active.map((l) => ({ ...l, quantity: qty }));
    const result = runPacking(
      {
        lines: trialLines,
        space,
        settings,
        method: "max_volume",
        seed: 1,
        budgetMs: remainingMs,
        blockedVolumes: blockedVolumes.map((b) => ({
          xMm: b.x,
          yMm: b.y,
          zMm: b.z,
          lengthMm: b.l,
          widthMm: b.w,
          heightMm: b.h,
        })),
      },
      profile?.flags.supportsAxleCards ?? false,
      profile,
    );
    if (result.warnings.some((warning) => warning.code === "SEARCH_BUDGET_EXHAUSTED")) budgetExhausted = true;
    return result;
  };

  // Confirm one feasible unit per active row before probing higher quantities.
  // If this first trial consumes the budget, report an incomplete search instead
  // of treating a timed-out candidate as proof that it does not fit.
  const first = trial(1);
  if (first?.unplaced === 0) { bestQty = 1; bestResult = first; }
  if (budgetExhausted || bestQty === 0 || searchCeiling === 1) {
    return { qty: bestQty, result: bestResult ?? first ?? emptyResult(active.length), limitReached: bestQty === searchCeiling, activeRows: active.length, searchCeiling, budgetExhausted };
  }

  lo = 2;
  while (lo <= hi && !budgetExhausted) {
    const mid = Math.floor((lo + hi) / 2);
    const r = trial(mid);
    if (!r) break;
    if (budgetExhausted) break;
    if (r.unplaced === 0 && mid > 0) {
      bestQty = mid;
      bestResult = r;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return {
    qty: bestQty,
    result: bestResult ?? emptyResult(active.length),
    limitReached: bestQty === searchCeiling && searchCeiling > 0,
    activeRows: active.length,
    searchCeiling,
    budgetExhausted,
  };
}
