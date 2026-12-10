export type SavedFreightQuote = {
  id: string;
  name: string;
  createdAt: number;
  weight: string;
  volume: string;
  rate: string;
  rateBasis: "wm" | "chargeable_kg";
  divisor: string;
  fuel: string;
  fees: string;
  currency: string;
  scenarioId: string;
  amount: number;
  sourceValidFrom?: string;
  sourceValidTo?: string;
  /** Optional source cargo for returning a CBM-origin quote to 3D planning. */
  cargoDraft?: { version: 1; lines: unknown[]; measurement: { lengthSystem: "metric" | "imperial"; weightSystem: "metric" | "imperial" } };
};

export const FREIGHT_QUOTES_KEY = "cbm-freight-quotes";
export const FREIGHT_QUOTE_DELETIONS_KEY = "cbm-freight-quote-deletions";

export function freightQuoteHasUnknownCargoWeight(quote: Pick<SavedFreightQuote, "cargoDraft">): boolean {
  return quote.cargoDraft?.lines.some((line) => {
    if (!line || typeof line !== "object" || !("unitWeightG" in line)) return true;
    const weight = (line as { unitWeightG?: unknown }).unitWeightG;
    return weight == null || !Number.isSafeInteger(weight) || (weight as number) < 0;
  }) ?? false;
}

/** Recalculate a saved estimate from its inputs so stale/tampered amounts are never trusted. */
export function calculateSavedFreightQuoteAmount(row: Pick<SavedFreightQuote, "weight" | "volume" | "rate" | "rateBasis" | "divisor" | "fuel" | "fees">): number | null {
  const read = (value: string) => value.trim() === "" ? Number.NaN : Number(value);
  const [weight, volume, rate, fuel, fees, divisor] = [row.weight, row.volume, row.rate, row.fuel, row.fees, row.divisor].map(read);
  if (![weight, volume, rate, fuel, fees].every((value) => Number.isFinite(value) && value >= 0)) return null;
  if (row.rateBasis === "chargeable_kg" && !(Number.isFinite(divisor) && divisor > 0)) return null;
  const chargeable = row.rateBasis === "chargeable_kg" ? Math.max(weight, volume * 1_000_000 / divisor) : Math.max(volume, weight / 1000);
  const amount = chargeable * rate * (1 + fuel / 100) + fees;
  return Number.isFinite(amount) ? amount : null;
}

export function freightQuoteValidityMessage(quote: Pick<SavedFreightQuote, "sourceValidFrom" | "sourceValidTo">, today: string): "transport.scenarioFuture" | "transport.scenarioExpired" | null {
  if (quote.sourceValidFrom && today < quote.sourceValidFrom) return "transport.scenarioFuture";
  if (quote.sourceValidTo && today > quote.sourceValidTo) return "transport.scenarioExpired";
  return null;
}

export function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseFreightQuoteDeletionIds(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)))].slice(0, 1000);
  } catch {
    return [];
  }
}

export function parseSavedFreightQuotes(value: string | null): SavedFreightQuote[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row): row is SavedFreightQuote =>
      row && typeof row === "object" &&
      typeof row.id === "string" && typeof row.name === "string" &&
      Number.isFinite(row.createdAt) && typeof row.weight === "string" &&
      typeof row.volume === "string" && typeof row.rate === "string" &&
      (row.rateBasis === "wm" || row.rateBasis === "chargeable_kg") &&
      typeof row.divisor === "string" && typeof row.fuel === "string" &&
      typeof row.fees === "string" && typeof row.currency === "string" &&
      typeof row.scenarioId === "string" && Number.isFinite(row.amount) && row.amount >= 0 &&
      (row.sourceValidFrom === undefined || isDateOnly(row.sourceValidFrom)) &&
      (row.sourceValidTo === undefined || isDateOnly(row.sourceValidTo)) &&
      (row.sourceValidFrom === undefined || row.sourceValidTo === undefined || row.sourceValidFrom <= row.sourceValidTo) &&
      /^[A-Z]{3}$/.test(row.currency) && row.name.trim().length > 0 && row.name.length <= 120 &&
      /^[A-Za-z0-9_-]{1,128}$/.test(row.id) && Number.isSafeInteger(row.createdAt) && row.createdAt > 0 &&
      (() => { const calculated = calculateSavedFreightQuoteAmount(row); return calculated !== null && Math.abs(calculated - row.amount) <= Math.max(0.005, Math.abs(calculated) * 1e-9); })() &&
      (row.cargoDraft === undefined || (row.cargoDraft && typeof row.cargoDraft === "object" && row.cargoDraft.version === 1 && Array.isArray(row.cargoDraft.lines) && row.cargoDraft.measurement && ["metric", "imperial"].includes(row.cargoDraft.measurement.lengthSystem) && ["metric", "imperial"].includes(row.cargoDraft.measurement.weightSystem))),
    ).slice(0, 100);
  } catch {
    return [];
  }
}

/** Merge account and browser copies by ID, keeping the newest 100 records. */
export function mergeSavedFreightQuotes(cloud: SavedFreightQuote[], local: SavedFreightQuote[]): SavedFreightQuote[] {
  const byId = new Map<string, SavedFreightQuote>();
  for (const quote of local) byId.set(quote.id, quote);
  for (const quote of cloud) byId.set(quote.id, quote);
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
}
