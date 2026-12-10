export const TECH_LIMITS = {
  maxCargoLines: 1000,
  maxContainers: 50,
  maxExpandedPackingItems: 5000,
  maxImportBytes: 10 * 1024 * 1024,
  maxSearchBudgetMs: 120_000,
  defaultPackBudgetMs: 90_000,
  proOptimizationCapMs: 90_000,
  greedyTargetMs: 2000,
  equalFclMaxTrialItems: 5000,
  workerTimeoutMs: 120_000,
} as const;
