import type { CargoLine, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import { buildPackItems, type GreedyOptions, type PackItem } from "./build-items";
import { packItemsCore } from "./pack-core";
import { packBestOfStrategies } from "./pack-hybrid";
import { packGreedy } from "./greedy";
import type { PackOutput } from "./extreme-points";
import type { AABB } from "./placement-utils";
import { mulberry32, seededShuffle } from "./rng";
import type { PlacementStrategy, SortMode } from "./strategies";
import { SORT_MODES } from "./strategies";
import { stableSortWithinDeadline } from "./sort-with-deadline";

export interface SeedSearchOptions extends GreedyOptions {
  strategy?: PlacementStrategy;
  tryBestOfStrategies?: boolean;
}

export function boundedProSearchBudgetMs(budgetMs: number): number {
  return Number.isFinite(budgetMs)
    ? Math.max(1, Math.min(90_000, Math.floor(budgetMs)))
    : 90_000;
}

const STRATEGIES: PlacementStrategy[] = ["hybrid", "extreme_points", "maximal_rectangles"];

/** The shipped Max Volume baseline, shared with V2 so search cannot regress it. */
export function packMaxVolumeBaseline(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  options: GreedyOptions = {},
  blockedVolumes: AABB[] = [],
): PackOutput {
  if (settings.globalRules.preferEasyUnloading) {
    return packGreedy(
      lines,
      space,
      settings,
      { ...options, sortMode: "footprint", preferFloor: true },
      "hybrid",
      blockedVolumes,
    );
  }
  const candidates = [
    packGreedy(lines, space, settings, { ...options, sortMode: "volume" }, "hybrid", blockedVolumes),
    packGreedy(lines, space, settings, { ...options, sortMode: "longestEdge", preferFloor: true }, "hybrid", blockedVolumes),
    packGreedy(lines, space, settings, { ...options, sortMode: "footprint" }, "hybrid", blockedVolumes),
  ];
  return candidates.reduce((best, candidate) =>
    candidate.placed > best.placed || (candidate.placed === best.placed && candidate.volumeMm3 > best.volumeMm3)
      ? candidate
      : best,
  );
}

export function packWithSeed(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  seed: number,
  options: SeedSearchOptions = {},
  blockedVolumes: AABB[] = [],
): PackOutput {
  const sortMode = options.sortMode ?? pickSortMode(seed);
  if (options.tryBestOfStrategies) {
    return packBestOfStrategies(lines, space, settings, { ...options, sortMode }, blockedVolumes);
  }

  const items = buildPackItems(lines, settings, { ...options, sortMode });
  const ordered = orderItemsForSeed(items, seed, sortMode, options.sortByStop === true, options.deadlineMs);
  if (!ordered) {
    items.budgetExhausted = true;
    return packItemsCore(items, space, settings, options.strategy ?? STRATEGIES[seed % STRATEGIES.length] ?? "hybrid", options.preferFloor === true, blockedVolumes, options.placementMode, options.deadlineMs, items.requested, true);
  }
  const preferFloor =
    options.preferFloor === true ||
    seed % 3 === 0 ||
    settings.globalRules.preferEasyUnloading;
  const strategy =
    options.strategy ?? STRATEGIES[seed % STRATEGIES.length] ?? "hybrid";

  return packItemsCore(
    ordered,
    space,
    settings,
    strategy,
    preferFloor === true,
    blockedVolumes,
    options.placementMode,
    options.deadlineMs,
    items.requested,
    items.budgetExhausted,
  );
}

function pickSortMode(seed: number): SortMode {
  return SORT_MODES[Math.abs(seed) % SORT_MODES.length] ?? "volume";
}

function orderItemsForSeed(
  items: PackItem[],
  seed: number,
  sortMode: SortMode,
  sortByStop: boolean,
  deadlineMs?: number,
): PackItem[] | null {
  const shuffled = seededShuffle(items, seed);
  const compare = (a: PackItem, b: PackItem) => {
    if (sortByStop && a.stopOrder !== b.stopOrder) return b.stopOrder - a.stopOrder;
    const primary = compareSortKey(a, b, sortMode);
    if (primary !== 0) return primary;
    return seedTieBreak(seed, a) - seedTieBreak(seed, b);
  };
  if (deadlineMs == null) return [...shuffled].sort(compare);
  return stableSortWithinDeadline(shuffled, compare, deadlineMs);
}

function seedTieBreak(seed: number, item: ReturnType<typeof buildPackItems>[0]): number {
  let h = seed ^ item.instanceIndex;
  for (let i = 0; i < item.line.lineId.length; i++) {
    h = (h * 31 + item.line.lineId.charCodeAt(i)) | 0;
  }
  return mulberry32(h)();
}

function compareSortKey(
  a: PackItem,
  b: PackItem,
  sortMode: SortMode,
): number {
  if (sortMode === "weight") return b.weightG - a.weightG || b.volumeMm3 - a.volumeMm3;
  if (sortMode === "volume") return b.volumeMm3 - a.volumeMm3;
  if (sortMode === "footprint") {
    return (
      b.orientations[0].l * b.orientations[0].w - a.orientations[0].l * a.orientations[0].w
    );
  }
  const ea = Math.max(a.orientations[0].l, a.orientations[0].w, a.orientations[0].h);
  const eb = Math.max(b.orientations[0].l, b.orientations[0].w, b.orientations[0].h);
  return eb - ea;
}

export function runSeedSearch(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  baseSeed: number,
  budgetMs: number,
  options: GreedyOptions = {},
  blockedVolumes: AABB[] = [],
  shouldCancel?: () => boolean,
): PackOutput & { seedsTried: number } {
  const start = performance.now();
  const deadlineMs = start + Math.max(1, budgetMs);
  let best: PackOutput | null = null;
  let seedsTried = 0;
  let iter = 0;

  const baseline = packBestOfStrategies(lines, space, settings, { ...options, deadlineMs }, blockedVolumes);
  best = baseline;
  seedsTried = 1;

  while (performance.now() < deadlineMs && iter < 500) {
    if (shouldCancel?.()) break;
    iter++;
    const seed = baseSeed + iter * 9973;
    const trial = packWithSeed(lines, space, settings, seed, {
      ...options,
      deadlineMs,
      tryBestOfStrategies: iter % 5 === 0,
    }, blockedVolumes);
    seedsTried++;
    if (
      !best ||
      trial.placed > best.placed ||
      (trial.placed === best.placed && trial.volumeMm3 > best.volumeMm3)
    ) {
      best = trial;
    }
    if (best.requested > 0 && best.placed >= best.requested) break;
  }

  return { ...best!, seedsTried, budgetExhausted: best!.budgetExhausted === true || performance.now() >= deadlineMs || iter >= 500 };
}

/**
 * Max Volume v2 keeps volume as the primary cargo ordering throughout its
 * search. It varies the placement strategy and seeded tie breaks, so it is a
 * distinct search from Deeper Search, which deliberately varies sort modes.
 */
export function runMaxVolumeV2(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  baseSeed: number,
  budgetMs: number,
  options: GreedyOptions = {},
  blockedVolumes: AABB[] = [],
  shouldCancel?: () => boolean,
): PackOutput & { seedsTried: number } {
  const start = performance.now();
  const deadlineMs = start + Math.max(1, budgetMs);
  let best: PackOutput | null = packMaxVolumeBaseline(
    lines, space, settings, { ...options, deadlineMs }, blockedVolumes,
  );
  let seedsTried = 1;
  let iter = 0;
  while (performance.now() < deadlineMs && iter < 500) {
    if (shouldCancel?.()) break;
    iter++;
    const strategy = STRATEGIES[(iter - 1) % STRATEGIES.length]!;
    const trial = packWithSeed(lines, space, settings, baseSeed + iter * 9973, {
      ...options,
      sortMode: "volume",
      strategy,
      preferFloor: iter % 2 === 0,
      deadlineMs,
    }, blockedVolumes);
    seedsTried++;
    if (
      trial.placed > best.placed ||
      (trial.placed === best.placed && trial.volumeMm3 > best.volumeMm3)
    ) best = trial;
    if (best.requested > 0 && best.placed >= best.requested) break;
  }
  return { ...best, seedsTried, budgetExhausted: best.budgetExhausted === true || performance.now() >= deadlineMs || iter >= 500 };
}

/**
 * Search broader ordering/placement combinations and prefer a centered static
 * cargo mass distribution when placed count and packed volume are tied. This
 * remains a heuristic candidate search, not a transport stability check.
 */
export function runProSearch(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  baseSeed: number,
  budgetMs: number,
  options: GreedyOptions = {},
  blockedVolumes: AABB[] = [],
): PackOutput & { seedsTried: number } {
  const start = performance.now();
  const budget = boundedProSearchBudgetMs(budgetMs);
  const deadlineMs = start + budget;
  let best: PackOutput | null = null;
  let bestBalance = Number.POSITIVE_INFINITY;
  let seedsTried = 0;
  const modes: SortMode[] = ["volume", "footprint", "longestEdge", "weight"];
  const strategies: PlacementStrategy[] = ["hybrid", "extreme_points", "maximal_rectangles"];

  const consider = (candidate: PackOutput) => {
    const totalWeight = candidate.placements.reduce((sum, p) => sum + (p.weightG ?? 0), 0);
    const cog = totalWeight > 0
      ? candidate.placements.reduce((point, p) => {
          const weight = p.weightG ?? 0;
          point.x += (p.xMm + p.lengthMm / 2) * weight;
          point.y += (p.yMm + p.heightMm / 2) * weight;
          point.z += (p.zMm + p.widthMm / 2) * weight;
          return point;
        }, { x: 0, y: 0, z: 0 })
      : null;
    const balance = cog
      ? Math.hypot(
          cog.x / totalWeight / space.innerMm.l - 0.5,
          cog.y / totalWeight / space.innerMm.h - 0.5,
          cog.z / totalWeight / space.innerMm.w - 0.5,
        )
      : Number.POSITIVE_INFINITY;
    if (!best || candidate.placed > best.placed ||
      (candidate.placed === best.placed && candidate.volumeMm3 > best.volumeMm3) ||
      (candidate.placed === best.placed && candidate.volumeMm3 === best.volumeMm3 && balance < bestBalance)) {
      best = candidate;
      bestBalance = balance;
    }
  };

  // A valid deterministic baseline exists even with a very small time budget.
  consider(packWithSeed(lines, space, settings, baseSeed, { ...options, deadlineMs, sortMode: "volume", tryBestOfStrategies: true }, blockedVolumes));
  seedsTried++;
  let iter = 0;
  while (performance.now() - start < budget && iter < 500) {
    iter++;
    const seed = baseSeed + iter * 9973;
    const mode = modes[(iter - 1) % modes.length]!;
    const strategy = strategies[Math.floor((iter - 1) / modes.length) % strategies.length]!;
    const candidate = packWithSeed(lines, space, settings, seed, {
      ...options,
      deadlineMs,
      sortMode: mode,
      strategy,
      preferFloor: iter % 2 === 0,
      tryBestOfStrategies: iter % 12 === 0,
    }, blockedVolumes);
    consider(candidate);
    seedsTried++;
  }
  return { ...best!, seedsTried, budgetExhausted: best!.budgetExhausted === true || performance.now() >= deadlineMs || iter >= 500 };
}
