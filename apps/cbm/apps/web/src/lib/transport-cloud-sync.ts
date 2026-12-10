import {
  FREIGHT_QUOTES_KEY,
  FREIGHT_QUOTE_DELETIONS_KEY,
  mergeSavedFreightQuotes,
  parseFreightQuoteDeletionIds,
  parseSavedFreightQuotes,
  type SavedFreightQuote,
} from "./freight-quotes";
import {
  TRANSPORT_SCENARIOS_KEY,
  TRANSPORT_SCENARIO_DELETIONS_KEY,
  mergeTransportScenarios,
  parseTransportScenarioDeletionIds,
} from "./transport-scenarios";

export type SyncedTransportScenario = {
  id: string;
  mode: "sea" | "air" | "road" | "rail";
  label: string;
  ratePerWM: number;
  rateBasis?: "wm" | "chargeable_kg";
  divisor?: number;
  currency: string;
  savedAt: number;
  validFrom?: string;
  validTo?: string;
};

export type TransportCloudSnapshot = {
  authenticated: boolean;
  scenarios: SyncedTransportScenario[];
  quotes: SavedFreightQuote[];
  hadErrors: boolean;
};

function localScenarios(): SyncedTransportScenario[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TRANSPORT_SCENARIOS_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    const deleted = new Set(parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY)));
    return parsed.filter((row): row is SyncedTransportScenario => row && typeof row === "object" &&
      typeof row.id === "string" && typeof row.label === "string" &&
      ["sea", "air", "road", "rail"].includes(row.mode) &&
      Number.isFinite(row.ratePerWM) && row.ratePerWM >= 0 && Number.isFinite(row.savedAt) && !deleted.has(row.id))
      .map((row) => ({ ...row, currency: row.currency || "USD", rateBasis: row.rateBasis === "chargeable_kg" ? "chargeable_kg" : "wm", divisor: Number.isFinite(row.divisor) && Number(row.divisor) > 0 ? Number(row.divisor) : 6000 }));
  } catch { return []; }
}

async function syncDeletions(key: string, parse: (value: string | null) => string[], endpoint: (id: string) => string): Promise<boolean> {
  const pending = parse(localStorage.getItem(key));
  const results = await Promise.allSettled(pending.map(async (id) => {
    const response = await fetch(endpoint(id), { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new Error("delete sync failed");
    return id;
  }));
  const deleted = new Set(results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
  try { localStorage.setItem(key, JSON.stringify(parse(localStorage.getItem(key)).filter((id) => !deleted.has(id)))); } catch { /* Keep the existing tombstones for the next retry. */ }
  return results.some((result) => result.status === "rejected");
}

async function reconcileTransportCloud(): Promise<TransportCloudSnapshot | null> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return null;
  const [scenarioResponse, quoteResponse] = await Promise.all([
    fetch("/api/transport/scenarios", { cache: "no-store" }),
    fetch("/api/transport/quotes", { cache: "no-store" }),
  ]);
  if (!scenarioResponse.ok || !quoteResponse.ok) throw new Error("Transport cloud is unavailable");
  const [scenarioData, quoteData] = await Promise.all([
    scenarioResponse.json() as Promise<{ scenarios?: SyncedTransportScenario[]; authenticated?: boolean }>,
    quoteResponse.json() as Promise<{ quotes?: unknown[]; authenticated?: boolean }>,
  ]);
  const authenticated = scenarioData.authenticated === true || quoteData.authenticated === true;
  let hadErrors = false;
  const scenarioIdsBeingDeleted = new Set(parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY)));
  const quoteIdsBeingDeleted = new Set(parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)));
  if (authenticated) {
    hadErrors = await syncDeletions(TRANSPORT_SCENARIO_DELETIONS_KEY, parseTransportScenarioDeletionIds, (id) => `/api/transport/scenarios/${encodeURIComponent(id)}`) || hadErrors;
    hadErrors = await syncDeletions(FREIGHT_QUOTE_DELETIONS_KEY, parseFreightQuoteDeletionIds, (id) => `/api/transport/quotes?id=${encodeURIComponent(id)}`) || hadErrors;
  }

  const deletedScenarios = new Set([...scenarioIdsBeingDeleted, ...parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY))]);
  const cloudScenarios = (scenarioData.scenarios ?? []).filter((row) => !deletedScenarios.has(row.id));
  const locals = localScenarios().filter((row) => !deletedScenarios.has(row.id));
  const { scenarios, localUpdates: localScenarioUpdates } = mergeTransportScenarios(cloudScenarios, locals);
  if (authenticated) {
    const pendingUpdates = localScenarioUpdates.filter((scenario) => syncedScenarioVersions.get(scenario.id) !== scenario.savedAt);
    const results = await Promise.allSettled(pendingUpdates.map(async (scenario) => {
      const response = await fetch("/api/transport/scenarios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(scenario) });
      if (!response.ok) throw new Error("scenario sync failed");
      rememberSyncedScenarioVersion(scenario.id, scenario.savedAt);
    }));
    hadErrors = results.some((result) => result.status === "rejected") || hadErrors;
  }
  try { localStorage.setItem(TRANSPORT_SCENARIOS_KEY, JSON.stringify(scenarios)); } catch { /* Account snapshot remains usable in memory. */ }

  const deletedQuotes = new Set([...quoteIdsBeingDeleted, ...parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY))]);
  const cloudQuotes = parseSavedFreightQuotes(JSON.stringify(quoteData.quotes ?? [])).filter((quote) => !deletedQuotes.has(quote.id));
  const localQuotes = parseSavedFreightQuotes(localStorage.getItem(FREIGHT_QUOTES_KEY)).filter((quote) => !deletedQuotes.has(quote.id));
  const localOnlyQuotes = localQuotes.filter((quote) => !cloudQuotes.some((saved) => saved.id === quote.id));
  const quotes = mergeSavedFreightQuotes(cloudQuotes, localQuotes);
  if (authenticated) {
    const results = await Promise.allSettled(localOnlyQuotes.map(async (quote) => {
      const response = await fetch("/api/transport/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quote }) });
      if (!response.ok) throw new Error("quote sync failed");
    }));
    hadErrors = results.some((result) => result.status === "rejected") || hadErrors;
  }
  try { localStorage.setItem(FREIGHT_QUOTES_KEY, JSON.stringify(quotes)); } catch { /* Account snapshot remains usable in memory. */ }
  return { authenticated, scenarios, quotes, hadErrors };
}

// React Strict Mode, a window focus event, and the initial load can all request
// reconciliation in the same tick. Share one request so the same offline edit
// is never posted twice before the server response becomes visible to readers.
let inFlightSync: Promise<TransportCloudSnapshot | null> | null = null;
const SYNCED_SCENARIO_VERSIONS_KEY = "cbm-transport-synced-scenario-versions-v1";
function readSyncedScenarioVersions(): Map<string, number> {
  if (typeof window === "undefined") return new Map();
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(SYNCED_SCENARIO_VERSIONS_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
    const entries = Object.entries(parsed).filter(([id, savedAt]) =>
      id.length > 0 && id.length <= 128 && Number.isSafeInteger(savedAt) && (savedAt as number) >= 0,
    ) as [string, number][];
    return new Map(entries.slice(-500));
  } catch { return new Map(); }
}
const syncedScenarioVersions = readSyncedScenarioVersions();
function rememberSyncedScenarioVersion(id: string, savedAt: number): void {
  syncedScenarioVersions.set(id, savedAt);
  // Survive a same-tab reload while cloud reconciliation catches up, while a
  // new browser session can retry if the server still lacks this version.
  try {
    window.sessionStorage.setItem(SYNCED_SCENARIO_VERSIONS_KEY, JSON.stringify(Object.fromEntries([...syncedScenarioVersions].slice(-500))));
  } catch { /* In-memory deduplication still covers concurrent requests. */ }
}
export function syncTransportCloud(): Promise<TransportCloudSnapshot | null> {
  if (inFlightSync) return inFlightSync;
  const current = reconcileTransportCloud();
  inFlightSync = current;
  const clear = () => {
    if (inFlightSync === current) inFlightSync = null;
  };
  void current.then(clear, clear);
  return current;
}
