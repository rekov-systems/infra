export const TRANSPORT_SCENARIOS_KEY = "cbm-transport-scenarios";
export const TRANSPORT_SCENARIO_DELETIONS_KEY = "cbm-transport-scenario-deletions";

export type TransportScenarioVersion = {
  id: string;
  savedAt: number;
};

/** Merge browser/account copies by ID; the newest edited version wins (cloud on ties). */
export function mergeTransportScenarios<T extends TransportScenarioVersion>(
  cloud: T[],
  local: T[],
  limit = 500,
): { scenarios: T[]; localUpdates: T[] } {
  const cloudById = new Map(cloud.map((scenario) => [scenario.id, scenario]));
  const merged = new Map(cloudById);
  const localUpdates: T[] = [];
  const newestLocalById = new Map<string, T>();
  for (const scenario of local) {
    const existing = newestLocalById.get(scenario.id);
    if (!existing || scenario.savedAt > existing.savedAt) newestLocalById.set(scenario.id, scenario);
  }
  for (const scenario of newestLocalById.values()) {
    const saved = cloudById.get(scenario.id);
    if (!saved || scenario.savedAt > saved.savedAt) {
      merged.set(scenario.id, scenario);
      localUpdates.push(scenario);
    }
  }
  return {
    scenarios: [...merged.values()].sort((a, b) => b.savedAt - a.savedAt).slice(0, limit),
    localUpdates: localUpdates.filter((scenario) => merged.has(scenario.id)).slice(0, limit),
  };
}

export function parseTransportScenarioDeletionIds(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)))].slice(0, 1000);
  } catch {
    return [];
  }
}
