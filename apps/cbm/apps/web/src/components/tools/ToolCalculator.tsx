"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { palletTypeLabel } from "@/lib/pallet-labels";
import { WarehouseCapacityCalculator } from "./WarehouseCapacityCalculator";
import { calculateSavedFreightQuoteAmount, freightQuoteHasUnknownCargoWeight, freightQuoteValidityMessage, FREIGHT_QUOTES_KEY, FREIGHT_QUOTE_DELETIONS_KEY, isDateOnly, mergeSavedFreightQuotes, parseFreightQuoteDeletionIds, parseSavedFreightQuotes, type SavedFreightQuote } from "@/lib/freight-quotes";
import { TRANSPORT_SCENARIOS_KEY, TRANSPORT_SCENARIO_DELETIONS_KEY, mergeTransportScenarios, parseTransportScenarioDeletionIds } from "@/lib/transport-scenarios";
import { FreightQuotePdfButton } from "./FreightQuotePdfButton";
import { calculateMixedPalletContainerPlan, calculatePalletContainerPlan, PALLET_LIBRARY } from "@cbm/pallets";
import { syncTransportCloud } from "@/lib/transport-cloud-sync";

type Kind = "freight-density" | "chargeable-weight" | "freight-cost" | "stowage-factor" | "boxes-fit" | "container-count" | "cbm-converter" | "volume-converter" | "inches-decimal" | "warehouse-capacity" | "pallet-container" | "warehouse-storage-cost" | "pallet-storage-cost";
const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900";
type FreightScenario = { id: string; mode: "sea" | "air" | "road" | "rail"; label: string; ratePerWM: number; rateBasis?: "wm" | "chargeable_kg"; divisor?: number; currency: string; validFrom?: string; validTo?: string; savedAt: number };
type PalletFormRow = { id: string; type: string; length: string; width: string; height: string; count: string; weight: string };

export function ToolCalculator({ kind }: { kind: Kind }) {
  const [weight, setWeight] = useState("1000");
  const [quantity, setQuantity] = useState("1");
  const [volume, setVolume] = useState("2");
  const [divisor, setDivisor] = useState("6000");
  const [rate, setRate] = useState("50");
  const [rateBasis, setRateBasis] = useState<"wm" | "chargeable_kg">("wm");
  const [fuel, setFuel] = useState("0");
  const [fees, setFees] = useState("0");
  const [currency, setCurrency] = useState("USD");
  const [scenarios, setScenarios] = useState<FreightScenario[]>([]);
  const [scenarioId, setScenarioId] = useState("");
  const [quoteName, setQuoteName] = useState("");
  const [savedQuotes, setSavedQuotes] = useState<SavedFreightQuote[]>([]);
  const [cloudQuotesEnabled, setCloudQuotesEnabled] = useState(false);
  const [cargoDraft, setCargoDraft] = useState<SavedFreightQuote["cargoDraft"]>();
  const [quoteNotice, setQuoteNotice] = useState("");
  const [length, setLength] = useState("60");
  const [width, setWidth] = useState("40");
  const [height, setHeight] = useState("40");
  const [unit, setUnit] = useState("cm");
  const [containerL, setContainerL] = useState("589");
  const [containerW, setContainerW] = useState("235");
  const [containerH, setContainerH] = useState("239");
  const [doorClearWidth, setDoorClearWidth] = useState("234");
  const [doorClearHeight, setDoorClearHeight] = useState("228");
  const [area, setArea] = useState("1000");
  const [utilization, setUtilization] = useState("65");
  const [clearHeight, setClearHeight] = useState("10");
  const [palletRows, setPalletRows] = useState<PalletFormRow[]>([{ id: "pallet-row-1", type: "custom", length: "120", width: "100", height: "150", count: "20", weight: "" }]);
  const [palletCount, setPalletCount] = useState("20");
  const [containerPayload, setContainerPayload] = useState("28000");
  const [storageRate, setStorageRate] = useState("10");
  const [periodCount, setPeriodCount] = useState("1");
  const [sourceVolume, setSourceVolume] = useState("1");
  const [sourceVolumeUnit, setSourceVolumeUnit] = useState("l");
  const [wholeInches, setWholeInches] = useState("0");
  const [fractionNumerator, setFractionNumerator] = useState("1");
  const [fractionDenominator, setFractionDenominator] = useState("2");
  const { t, td, locale  } = useLocale();
  const selectedScenario = scenarios.find((scenario) => scenario.id === scenarioId);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const scenarioValidity = selectedScenario?.validFrom && today < selectedScenario.validFrom
    ? t("transport.scenarioFuture")
    : selectedScenario?.validTo && today > selectedScenario.validTo
      ? t("transport.scenarioExpired")
      : "";
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("scenario") ?? "";
    const requestedQuoteId = params.get("quote") ?? "";
    const incomingWeight = Number(params.get("weightKg"));
    const incomingVolume = Number(params.get("volumeM3"));
    if (params.has("weightKg") && Number.isFinite(incomingWeight) && incomingWeight >= 0) setWeight(String(incomingWeight));
    if (params.has("volumeM3") && Number.isFinite(incomingVolume) && incomingVolume >= 0) setVolume(String(incomingVolume));
    if (kind === "freight-cost") {
      try {
        const rawDraft = sessionStorage.getItem("cbm-freight-cargo-draft");
        sessionStorage.removeItem("cbm-freight-cargo-draft");
        if (rawDraft) {
          const draft = JSON.parse(rawDraft) as SavedFreightQuote["cargoDraft"];
          if (draft?.version === 1 && Array.isArray(draft.lines) && draft.measurement) setCargoDraft(draft);
        }
      } catch { /* Aggregate freight estimate remains usable without a cargo draft. */ }
    }
    let local: FreightScenario[] = [];
    let localQuotes: SavedFreightQuote[] = [];
    try {
      const deletedIds = new Set(parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)));
      localQuotes = parseSavedFreightQuotes(localStorage.getItem(FREIGHT_QUOTES_KEY)).filter((quote) => !deletedIds.has(quote.id));
      setSavedQuotes(localQuotes);
      const requestedQuote = localQuotes.find((quote) => quote.id === requestedQuoteId);
      if (requestedQuote) {
        setWeight(requestedQuote.weight); setVolume(requestedQuote.volume); setRate(requestedQuote.rate); setRateBasis(requestedQuote.rateBasis); setDivisor(requestedQuote.divisor); setFuel(requestedQuote.fuel); setFees(requestedQuote.fees); setCurrency(requestedQuote.currency);
      }
      const deletedScenarioIds = new Set(parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY)));
      const raw = localStorage.getItem(TRANSPORT_SCENARIOS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) local = parsed.filter((row): row is FreightScenario => row && typeof row === "object" && typeof row.id === "string" && ["sea", "air", "road", "rail"].includes(row.mode) && typeof row.label === "string" && Number.isFinite(row.ratePerWM) && row.ratePerWM >= 0 && Number.isSafeInteger(row.savedAt) && row.savedAt > 0 && (row.currency == null || typeof row.currency === "string") && !deletedScenarioIds.has(row.id)).map((row) => ({ ...row, currency: row.currency || "USD", rateBasis: row.rateBasis === "chargeable_kg" ? "chargeable_kg" as const : "wm" as const, divisor: Number.isFinite(row.divisor) && Number(row.divisor) > 0 ? Number(row.divisor) : 6000 }));
    } catch { /* Keep using the cloud list if local storage is unavailable. */ }
    void fetch("/api/transport/quotes", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json() as { quotes?: unknown[]; authenticated?: boolean };
      const cloud = parseSavedFreightQuotes(JSON.stringify(data.quotes ?? []));
      if (!active) return;
      const latestLocal = parseSavedFreightQuotes(localStorage.getItem(FREIGHT_QUOTES_KEY));
      const canSync = data.authenticated === true;
      setCloudQuotesEnabled(canSync);
      let pendingDeletes = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY));
      const deletedQuoteIdsThisSync = [...pendingDeletes];
      if (canSync && pendingDeletes.length) {
        const deletionResults = await Promise.allSettled(pendingDeletes.map(async (id) => {
          const response = await fetch(`/api/transport/quotes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
          if (!response.ok && response.status !== 404) throw new Error("quote deletion sync failed");
          return id;
        }));
        const deletedIds = new Set(deletionResults.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
        pendingDeletes = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)).filter((id) => !deletedIds.has(id));
        try { localStorage.setItem(FREIGHT_QUOTE_DELETIONS_KEY, JSON.stringify(pendingDeletes)); } catch { /* Keep hiding tombstoned records for this session. */ }
      }
      const hiddenIds = new Set([...deletedQuoteIdsThisSync, ...pendingDeletes]);
      const visibleCloud = cloud.filter((quote) => !hiddenIds.has(quote.id));
      const visibleLocal = latestLocal.filter((quote) => !hiddenIds.has(quote.id));
      const merged = mergeSavedFreightQuotes(visibleCloud, visibleLocal);
      if (canSync) await Promise.allSettled(visibleLocal.filter((item) => !visibleCloud.some((saved) => saved.id === item.id)).map((quote) => fetch("/api/transport/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quote }) })));
      setSavedQuotes(merged);
      try { localStorage.setItem(FREIGHT_QUOTES_KEY, JSON.stringify(merged)); } catch { /* Local cache is optional. */ }
      const requestedQuote = cloud.find((quote) => quote.id === requestedQuoteId);
      if (requestedQuote) { setWeight(requestedQuote.weight); setVolume(requestedQuote.volume); setRate(requestedQuote.rate); setRateBasis(requestedQuote.rateBasis); setDivisor(requestedQuote.divisor); setFuel(requestedQuote.fuel); setFees(requestedQuote.fees); setCurrency(requestedQuote.currency); }
    }).catch(() => undefined);
    const applyScenarios = (rows: FreightScenario[]) => {
      if (!active) return;
      setScenarios(rows);
      const selected = rows.find((row) => row.id === requestedId);
      if (selected) { setScenarioId(selected.id); setRate(String(selected.ratePerWM)); setCurrency(selected.currency); setRateBasis(selected.rateBasis ?? (selected.mode === "air" ? "chargeable_kg" : "wm")); setDivisor(String(selected.divisor ?? 6000)); }
    };
    applyScenarios(local);
    void fetch("/api/transport/scenarios", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json() as { scenarios?: FreightScenario[]; authenticated?: boolean };
      let cloud = data.scenarios ?? [];
      let pendingDeletions = parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY));
      const deletedScenarioIdsThisSync = [...pendingDeletions];
      if (data.authenticated === true && pendingDeletions.length) {
        const deletionResults = await Promise.allSettled(pendingDeletions.map(async (id) => {
          const deleted = await fetch(`/api/transport/scenarios/${encodeURIComponent(id)}`, { method: "DELETE" });
          if (!deleted.ok && deleted.status !== 404) throw new Error("scenario deletion sync failed");
          return id;
        }));
        const deletedIds = new Set(deletionResults.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
        pendingDeletions = parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY)).filter((id) => !deletedIds.has(id));
        try { localStorage.setItem(TRANSPORT_SCENARIO_DELETIONS_KEY, JSON.stringify(pendingDeletions)); } catch { /* Tombstones still suppress stale records for this view. */ }
        if (active && deletionResults.some((result) => result.status === "rejected")) setQuoteNotice("transport.cloudSaveError");
      }
      const hiddenIds = new Set([...deletedScenarioIdsThisSync, ...pendingDeletions]);
      cloud = cloud.filter((scenario) => !hiddenIds.has(scenario.id));
      const latestLocalRaw = localStorage.getItem(TRANSPORT_SCENARIOS_KEY);
      const latestLocalParsed: unknown = latestLocalRaw ? JSON.parse(latestLocalRaw) : local;
      const latestLocal = Array.isArray(latestLocalParsed)
        ? latestLocalParsed.filter((item): item is FreightScenario => item && typeof item === "object" && typeof item.id === "string" && typeof item.label === "string" && Number.isFinite(item.ratePerWM) && Number.isSafeInteger(item.savedAt) && item.savedAt > 0 && !hiddenIds.has(item.id))
        : local;
      const { scenarios: merged, localUpdates } = mergeTransportScenarios(cloud, latestLocal);
      applyScenarios(merged);
      try { localStorage.setItem(TRANSPORT_SCENARIOS_KEY, JSON.stringify(merged)); } catch { /* Local cache is optional. */ }
      if (data.authenticated === true && localUpdates.length > 0) {
        const results = await Promise.allSettled(localUpdates.map((scenario) => fetch("/api/transport/scenarios", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(scenario),
        }).then((saved) => { if (!saved.ok) throw new Error("scenario sync failed"); })));
        if (active && results.some((result) => result.status === "rejected")) setQuoteNotice("transport.cloudSaveError");
      }
    }).catch(() => undefined);
    let syncing = false;
    const reconcile = async () => {
      if (!active || syncing || !navigator.onLine) return;
      syncing = true;
      try {
        const snapshot = await syncTransportCloud();
        if (!active || !snapshot) return;
        setSavedQuotes(snapshot.quotes);
        setScenarios(snapshot.scenarios);
        setCloudQuotesEnabled(snapshot.authenticated);
        if (snapshot.hadErrors) setQuoteNotice("transport.cloudSaveError");
      } catch { /* Keep the local queue; retry on the next online or focus event. */ }
      finally { syncing = false; }
    };
    window.addEventListener("online", reconcile);
    window.addEventListener("focus", reconcile);
    return () => {
      active = false;
      window.removeEventListener("online", reconcile);
      window.removeEventListener("focus", reconcile);
    };
  }, []);
  const w = weight.trim() === "" ? Number.NaN : Number(weight);
  const v = volume.trim() === "" ? Number.NaN : Number(volume);
  const quoteAmount = useMemo(() => {
    if (kind !== "freight-cost") return null;
    return calculateSavedFreightQuoteAmount({ weight, volume, rate, rateBasis, divisor, fuel, fees });
  }, [kind, weight, volume, rate, rateBasis, divisor, fuel, fees]);

  function saveQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quoteName.trim() || quoteAmount === null || scenarioValidity) return;
    const quote: SavedFreightQuote = { id: `fq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, name: quoteName.trim(), createdAt: Date.now(), weight, volume, rate, rateBasis, divisor, fuel, fees, currency, scenarioId, amount: quoteAmount, ...(isDateOnly(selectedScenario?.validFrom) ? { sourceValidFrom: selectedScenario.validFrom } : {}), ...(isDateOnly(selectedScenario?.validTo) ? { sourceValidTo: selectedScenario.validTo } : {}), ...(cargoDraft ? { cargoDraft } : {}) };
    const next = [quote, ...savedQuotes].slice(0, 100);
    try {
      localStorage.setItem(FREIGHT_QUOTES_KEY, JSON.stringify(next));
      setSavedQuotes(next);
      if (cloudQuotesEnabled) void fetch("/api/transport/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quote }) }).then((response) => { if (!response.ok) setQuoteNotice("transport.cloudSaveError"); }).catch(() => setQuoteNotice("transport.cloudSaveError"));
      setQuoteName("");
      setQuoteNotice("transport.quote.saved");
    } catch {
      setQuoteNotice("transport.storageError");
    }
  }

  function restoreQuote(quote: SavedFreightQuote) {
    setWeight(quote.weight); setVolume(quote.volume); setRate(quote.rate); setRateBasis(quote.rateBasis); setDivisor(quote.divisor); setFuel(quote.fuel); setFees(quote.fees); setCurrency(quote.currency);
    setCargoDraft(quote.cargoDraft);
    setScenarioId(scenarios.some((scenario) => scenario.id === quote.scenarioId) ? quote.scenarioId : "");
    setQuoteNotice("transport.quote.restored");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function removeQuote(id: string) {
    const next = savedQuotes.filter((quote) => quote.id !== id);
    try {
      const pending = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY));
      localStorage.setItem(FREIGHT_QUOTE_DELETIONS_KEY, JSON.stringify([...new Set([...pending, id])].slice(-1000)));
      localStorage.setItem(FREIGHT_QUOTES_KEY, JSON.stringify(next));
      setSavedQuotes(next);
      void fetch(`/api/transport/quotes?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((response) => {
        if (response.ok || response.status === 404) {
          const remaining = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)).filter((item) => item !== id);
          localStorage.setItem(FREIGHT_QUOTE_DELETIONS_KEY, JSON.stringify(remaining));
          setQuoteNotice("");
        } else setQuoteNotice("transport.cloudSaveError");
      }).catch(() => setQuoteNotice("transport.cloudSaveError"));
      setQuoteNotice("");
    }
    catch { setQuoteNotice("transport.storageError"); }
  }

  function sendPalletUnitsToPlanner() {
    const parsed = palletRows.map((row) => ({ row, l: Number(row.length), w: Number(row.width), h: Number(row.height), count: Number(row.count), weight: row.weight.trim() ? Number(row.weight) : null }));
    if (parsed.some(({ count }) => !Number.isSafeInteger(count) || count < 0)) return;
    const lines = parsed.filter(({ count }) => count > 0);
    if (!lines.length || lines.some(({ l, w, h, weight }) => ![l, w, h].every((value) => Number.isFinite(value) && value > 0) || (weight !== null && (!Number.isFinite(weight) || weight <= 0)))) return;
    const cargoLines = lines.map(({ row, l, w, h, count, weight }) => ({
      lineId: `pallet-${row.id}-${Date.now()}`, name: `${t("tool.pallet")} ${row.type === "custom" ? "" : row.type}`.trim(), category: "other", shape: "box",
      lengthMm: Math.round(l * 10), widthMm: Math.round(w * 10), heightMm: Math.round(h * 10), quantity: count,
      ...(weight !== null ? { unitWeightG: Math.round(weight * 1000) } : {}),
      permissions: { rotation: "horizontal_only", uprightRequired: true, stackable: false, fragile: false, palletMode: "none" },
    }));
    try {
      sessionStorage.setItem("cbm-planner-draft", JSON.stringify({ version: 1, lines: cargoLines, measurement: { lengthSystem: "metric", weightSystem: "metric" } }));
      window.location.assign("/planner?from=cbm");
    } catch { setQuoteNotice("calculator.planIn3dError"); }
  }
  const result = useMemo(() => {
    const read = (value: string) => value.trim() === "" ? Number.NaN : Number(value);
    const nonNegative = (...values: number[]) => values.every((value) => Number.isFinite(value) && value >= 0);
    const positive = (...values: number[]) => values.every((value) => Number.isFinite(value) && value > 0);
    const invalid = t("tool.invalidValue");
    if (kind === "volume-converter") {
      const toM3: Record<string, number> = { l: 0.001, m3: 1, in3: 0.000016387064, ft3: 0.028316846592, cm3: 0.000001 };
      const input = read(sourceVolume);
      if (!nonNegative(input) || !toM3[sourceVolumeUnit]) return invalid;
      const m3 = input * toM3[sourceVolumeUnit];
      return `${formatNumber(locale, m3, 6)} m³ · ${formatNumber(locale, m3 * 1000, 3)} L · ${formatNumber(locale, m3 * 35.314666721, 3)} ft³`;
    }
    if (kind === "inches-decimal") {
      const whole = read(wholeInches), numerator = read(fractionNumerator), denominatorValue = read(fractionDenominator);
      if (!Number.isSafeInteger(whole) || whole < 0 || !Number.isSafeInteger(numerator) || numerator < 0 || !Number.isSafeInteger(denominatorValue) || denominatorValue <= 0) return t("tool.invalidDenominator");
      const decimal = whole + numerator / denominatorValue;
      return `${formatNumber(locale, decimal, 6)} in`;
    }
    if (kind === "cbm-converter") {
      const factor = unit === "cm" ? 1e-6 : 0.000016387064;
      const dimensions = [read(length), read(width), read(height)];
      const count = read(quantity);
      if (!positive(...dimensions) || !Number.isSafeInteger(count) || count <= 0) return invalid;
      const cbm = dimensions.reduce((product, dimension) => product * dimension, factor * count);
      return `${formatNumber(locale, cbm, 3)} m³ · ${formatNumber(locale, cbm * 35.3146667, 2)} ft³`;
    }
    if (kind === "container-count") {
      const capacity = read(rate);
      if (!positive(v, capacity)) return invalid;
      return `${Math.ceil(v / capacity)} ${t("tool.containers")}`;
    }
    if (kind === "warehouse-capacity") {
      const floorArea = read(area), height = read(clearHeight), occupancy = read(utilization);
      if (!positive(floorArea, height) || !Number.isFinite(occupancy) || occupancy < 0 || occupancy > 100) return invalid;
      const cubic = floorArea * height * occupancy / 100;
      return `${formatNumber(locale, cubic, 1)} m³ ${t("tool.effectiveCapacity")}`;
    }
    if (kind === "pallet-container") {
      const l = read(containerL), w = read(containerW), cH = read(containerH);
      const doorW = read(doorClearWidth), doorH = read(doorClearHeight);
      const payload = read(containerPayload);
      const parsedRows = palletRows.map((row) => ({ palletLengthCm: read(row.length), palletWidthCm: read(row.width), palletHeightCm: read(row.height), palletCount: read(row.count), palletGrossWeightKg: row.weight.trim() === "" ? null : read(row.weight) }));
      if (parsedRows.some((row) => !Number.isSafeInteger(row.palletCount) || row.palletCount < 0)) return invalid;
      const rows = parsedRows.filter((row) => row.palletCount > 0);
      if (rows.length === 0) return invalid;
      const format = (value: number) => new Intl.NumberFormat(locale).format(value);
      if (rows.length > 1) {
        const plan = calculateMixedPalletContainerPlan({ containerLengthCm: l, containerWidthCm: w, containerHeightCm: cH, doorClearWidthCm: doorW, doorClearHeightCm: doorH, containerPayloadKg: payload, rows });
        if (!plan.ok) {
          if (plan.reason === "containerHeight") return t("tool.palletTooTall");
          if (plan.reason === "doorOpening") return t("tool.palletDoorNoFit");
          if (plan.reason === "payload") return t("tool.palletPayloadNoFit");
          if (plan.reason === "floorFit") return `0 ${t("tool.palletPositions")}`;
          return invalid;
        }
        const payloadLabel = plan.payloadChecked ? t("tool.payloadChecked") : t("tool.payloadNotChecked");
        const distribution = plan.containerPalletCounts.map(format).join(" / ");
        return `${format(plan.totalPallets)} ${t("tool.palletPositions")} · ${format(plan.containersRequired)} ${t(plan.containersRequired === 1 ? "tool.container" : "tool.containers")} (${distribution}) · ${payloadLabel}`;
      }
      const plan = calculatePalletContainerPlan({ containerLengthCm: l, containerWidthCm: w, containerHeightCm: cH, doorClearWidthCm: doorW, doorClearHeightCm: doorH, ...rows[0]!, containerPayloadKg: payload });
      if (!plan.ok) {
        if (plan.reason === "containerHeight") return t("tool.palletTooTall");
        if (plan.reason === "doorOpening") return t("tool.palletDoorNoFit");
        if (plan.reason === "payload") return t("tool.palletPayloadNoFit");
        if (plan.reason === "floorFit") return `0 ${t("tool.palletPositions")}`;
        return invalid;
      }
      return `${format(plan.floorPositions)} ${t("tool.palletFloorPositions")} · ${plan.positionsByPayload == null ? t("tool.payloadNotChecked") : `${format(plan.palletsPerContainer)} ${t("tool.palletPositionsByPayload")}`} · ${format(plan.containersRequired)} ${t("tool.containers")}`;
    }
    if (kind === "warehouse-storage-cost") {
      const floorArea = read(area), unitRate = read(storageRate), periods = read(periodCount);
      if (!nonNegative(floorArea, unitRate, periods)) return invalid;
      const cost = floorArea * unitRate * periods;
      return `${currency} ${formatNumber(locale, cost, 2)}`;
    }
    if (kind === "pallet-storage-cost") {
      const count = read(palletCount), unitRate = read(storageRate), periods = read(periodCount);
      if (!nonNegative(count, unitRate, periods) || !Number.isSafeInteger(count) || !Number.isSafeInteger(periods)) return invalid;
      const cost = count * unitRate * periods;
      return `${currency} ${formatNumber(locale, cost, 2)}`;
    }
    if (kind === "boxes-fit") {
      const dims = [read(length), read(width), read(height)];
      if (!positive(...dims)) return invalid;
      const space = [read(containerL), read(containerW), read(containerH)];
      if (!positive(...space)) return invalid;
      const perms = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]] as const;
      const best = Math.max(...perms.map(([a,b,c]) => Math.floor(space[0] / dims[a]) * Math.floor(space[1] / dims[b]) * Math.floor(space[2] / dims[c])));
      return `${best.toLocaleString(locale)} ${t("tool.boxes")}`;
    }
    if (kind === "freight-density") {
      if (!nonNegative(w) || !positive(v)) return invalid;
      return `${formatNumber(locale, w / v, 2)} kg/m³`;
    }
    if (kind === "stowage-factor") {
      if (!positive(w) || !nonNegative(v)) return invalid;
      return `${formatNumber(locale, v / (w / 1000), 3)} m³/tonne`;
    }
    const divisorValue = read(divisor);
    if (!nonNegative(w, v) || (kind === "chargeable-weight" || (kind === "freight-cost" && rateBasis === "chargeable_kg")) && !positive(divisorValue)) return invalid;
    const volumetricKg = v * 1_000_000 / divisorValue;
    const chargeable = Math.max(w, volumetricKg);
    if (kind === "chargeable-weight") return `${formatNumber(locale, chargeable, 2)} kg (${t(w >= volumetricKg ? "tool.actualBasis" : "tool.volumetricBasis")})`;
    if (kind === "freight-cost") {
      const enteredRate = read(rate), fuelPercent = read(fuel), otherFees = read(fees);
      if (!nonNegative(enteredRate, fuelPercent, otherFees)) return invalid;
      const chargeable = rateBasis === "chargeable_kg"
        ? Math.max(w, v * 1_000_000 / divisorValue)
        : Math.max(v, w / 1000);
      const base = chargeable * enteredRate;
      const basisLabel = rateBasis === "chargeable_kg" ? t("tool.ratePerKg") : t("tool.ratePerWM");
      return `${currency} ${formatNumber(locale, base + base * fuelPercent / 100 + otherFees, 2)} (${formatNumber(locale, chargeable, rateBasis === "chargeable_kg" ? 2 : 3)} ${basisLabel})`;
    }
    const enteredRate = read(rate), fuelPercent = read(fuel), otherFees = read(fees);
    if (!nonNegative(enteredRate, fuelPercent, otherFees)) return invalid;
    const base = chargeable * enteredRate;
    return `${currency} ${formatNumber(locale, base + base * fuelPercent / 100 + otherFees, 2)}`;
  }, [kind, w, v, divisor, rate, rateBasis, fuel, fees, currency, t, locale, length, width, height, unit, containerL, containerW, containerH, doorClearWidth, doorClearHeight, area, utilization, clearHeight, quantity, palletRows, palletCount, containerPayload, storageRate, periodCount, sourceVolume, sourceVolumeUnit, wholeInches, fractionNumerator, fractionDenominator]);
  const palletDistribution = useMemo(() => {
    if (kind !== "pallet-container") return [];
    const read = (value: string) => value.trim() === "" ? Number.NaN : Number(value);
    const activeRows = palletRows.map((row) => ({ row, count: read(row.count) })).filter(({ count }) => Number.isSafeInteger(count) && count > 0);
    if (activeRows.length < 2) return [];
    const rows = activeRows.map(({ row, count }) => ({
      palletLengthCm: read(row.length), palletWidthCm: read(row.width), palletHeightCm: read(row.height),
      palletCount: count, palletGrossWeightKg: row.weight.trim() === "" ? null : read(row.weight),
    }));
    const plan = calculateMixedPalletContainerPlan({
      containerLengthCm: read(containerL), containerWidthCm: read(containerW), containerHeightCm: read(containerH),
      doorClearWidthCm: read(doorClearWidth), doorClearHeightCm: read(doorClearHeight),
      containerPayloadKg: read(containerPayload), rows,
    });
    if (!plan.ok) return [];
    return plan.containerRowCounts.map((counts, containerIndex) => {
      const units = counts.flatMap((count, rowIndex) => {
        if (!count) return [];
        const { row } = activeRows[rowIndex]!;
        const type = row.type === "custom" ? td("planner.custom") : palletTypeLabel(row.type, t);
        return [`${t("tool.pallet")} ${formatNumber(locale, rowIndex + 1, 0)} (${type}): ${formatNumber(locale, count, 0)}`];
      });
      return `${t("tool.container")} ${formatNumber(locale, containerIndex + 1, 0)}: ${units.join(", ")}`;
    });
  }, [kind, palletRows, containerL, containerW, containerH, doorClearWidth, doorClearHeight, containerPayload, t, locale]);
  const dimensionsForm = kind === "boxes-fit" || kind === "cbm-converter";
  const toolCopy: Record<string, readonly [string, string]> = {
    "freight-density": ["tool.density.title", "tool.density.description"],
    "chargeable-weight": ["tool.chargeable.title", "tool.chargeable.description"],
    "freight-cost": ["tool.cost.title", "tool.cost.description"],
    "stowage-factor": ["tool.stowage.title", "tool.stowage.description"],
  };
  const [titleKey, descriptionKey] = toolCopy[kind] ?? [`tool.${kind}.title`, `tool.${kind}.description`];

  if (kind === "warehouse-capacity") return <WarehouseCapacityCalculator />;

  return <main>
    <p className="eyebrow">REKOV · {t("planner.tools")}</p>
    <h1 className="page-title">{td(titleKey)}</h1>
    <p className="lead">{td(descriptionKey)}</p>
    <section className="card mt-5 max-w-3xl p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {kind === "volume-converter" ? <>
          <label className="form-field">{t("tool.volumeValue")}<input className={inputClass} type="number" min="0" step="any" value={sourceVolume} onChange={(e) => setSourceVolume(e.target.value)} /></label>
          <label className="form-field">{t("tool.volumeUnit")}<select className={inputClass} value={sourceVolumeUnit} onChange={(e) => setSourceVolumeUnit(e.target.value)}><option value="l">L</option><option value="m3">m³</option><option value="in3">in³</option><option value="ft3">ft³</option><option value="cm3">cm³</option></select></label>
        </> : kind === "inches-decimal" ? <>
          <label className="form-field">{t("tool.wholeInches")}<input className={inputClass} type="number" value={wholeInches} onChange={(e) => setWholeInches(e.target.value)} /></label>
          <label className="form-field">{t("tool.fractionNumerator")}<input className={inputClass} type="number" min="0" value={fractionNumerator} onChange={(e) => setFractionNumerator(e.target.value)} /></label>
          <label className="form-field">{t("tool.fractionDenominator")}<input className={inputClass} type="number" min="1" value={fractionDenominator} onChange={(e) => setFractionDenominator(e.target.value)} /></label>
        </> : kind === "pallet-container" ? <>
          <div className="sm:col-span-2 space-y-3">
            {palletRows.map((row, index) => <fieldset key={row.id} className="rounded-xl border border-slate-200 p-4">
              <legend className="px-2 text-sm font-semibold">{t("tool.pallet")} {index + 1}</legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="form-field">{t("pallet.type")}<select className={inputClass} value={row.type} onChange={(event) => {
                  const selected = event.target.value;
                  const preset = PALLET_LIBRARY.find((item) => item.id === selected);
                  setPalletRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, type: selected, ...(preset ? { length: String(preset.lengthMm / 10), width: String(preset.widthMm / 10) } : {}) } : entry));
                }}>
                  <option value="custom">{t("planner.custom")}</option>
                  {PALLET_LIBRARY.map((item) => <option key={item.id} value={item.id}>{palletTypeLabel(item.id, t)}</option>)}
                </select></label>
                <label className="form-field">{t("tool.palletLength")} (cm)<input className={inputClass} type="number" min="1" step="any" value={row.length} onChange={(event) => setPalletRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, type: "custom", length: event.target.value } : entry))} /></label>
                <label className="form-field">{t("tool.palletWidth")} (cm)<input className={inputClass} type="number" min="1" step="any" value={row.width} onChange={(event) => setPalletRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, type: "custom", width: event.target.value } : entry))} /></label>
                <label className="form-field">{t("tool.palletHeight")} (cm)<input className={inputClass} type="number" min="1" step="any" value={row.height} onChange={(event) => setPalletRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, height: event.target.value } : entry))} /></label>
                <label className="form-field">{t("tool.palletWeight")} (kg)<input className={inputClass} type="number" min="0" step="any" value={row.weight} onChange={(event) => setPalletRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, weight: event.target.value } : entry))} /></label>
                <label className="form-field">{t("tool.palletCount")}<input className={inputClass} type="number" min="0" max="5000" step="1" value={row.count} onChange={(event) => setPalletRows((current) => current.map((entry) => entry.id === row.id ? { ...entry, count: event.target.value } : entry))} /></label>
              </div>
              {palletRows.length > 1 ? <button type="button" className="btn btn-ghost mt-2" aria-label={`${t("inventory.remove")} ${t("tool.pallet")} ${index + 1}`} onClick={() => setPalletRows((current) => current.filter((entry) => entry.id !== row.id))}>× {t("inventory.remove")}</button> : null}
            </fieldset>)}
            <button type="button" className="btn btn-ghost" disabled={palletRows.length >= 20} onClick={() => setPalletRows((current) => [...current, { id: `pallet-row-${Date.now()}-${current.length}`, type: "custom", length: "120", width: "100", height: "150", count: "1", weight: "" }])}>{t("btn.add")}</button>
          </div>
          <label className="form-field">{t("tool.containerLength")} (cm)<input className={inputClass} type="number" min="1" value={containerL} onChange={(e) => setContainerL(e.target.value)} /></label>
          <label className="form-field">{t("tool.containerWidth")} (cm)<input className={inputClass} type="number" min="1" value={containerW} onChange={(e) => setContainerW(e.target.value)} /></label>
          <label className="form-field">{t("tool.containerHeight")} (cm)<input className={inputClass} type="number" min="1" value={containerH} onChange={(e) => setContainerH(e.target.value)} /></label>
          <label className="form-field">{t("equipment.clearWidth")}<input className={inputClass} type="number" min="1" value={doorClearWidth} onChange={(e) => setDoorClearWidth(e.target.value)} /></label>
          <label className="form-field">{t("equipment.clearHeight")}<input className={inputClass} type="number" min="1" value={doorClearHeight} onChange={(e) => setDoorClearHeight(e.target.value)} /></label>
          <label className="form-field">{t("tool.containerPayload")} (kg)<input className={inputClass} type="number" min="1" step="any" value={containerPayload} onChange={(e) => setContainerPayload(e.target.value)} /></label>
        </> : kind === "warehouse-storage-cost" ? <>
          <label className="form-field">{t("tool.floorArea")} (m²)<input className={inputClass} type="number" min="0" step="0.1" value={area} onChange={(e) => setArea(e.target.value)} /></label>
          <label className="form-field">{t("tool.storageRate")} ({t("tool.currency")}/m²/{t("tool.month")})<input className={inputClass} type="number" min="0" step="0.01" value={storageRate} onChange={(e) => setStorageRate(e.target.value)} /></label>
          <label className="form-field">{t("tool.periodCount")} ({t("tool.months")})<input className={inputClass} type="number" min="0" step="1" value={periodCount} onChange={(e) => setPeriodCount(e.target.value)} /></label>
          <label className="form-field">{t("tool.currency")}<select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option><option>COP</option></select></label>
        </> : kind === "pallet-storage-cost" ? <>
          <label className="form-field">{t("tool.palletCount")}<input className={inputClass} type="number" min="0" step="1" value={palletCount} onChange={(e) => setPalletCount(e.target.value)} /></label>
          <label className="form-field">{t("tool.storageRate")} ({t("tool.currency")}/{t("tool.pallet")}/{t("tool.week")})<input className={inputClass} type="number" min="0" step="0.01" value={storageRate} onChange={(e) => setStorageRate(e.target.value)} /></label>
          <label className="form-field">{t("tool.periodCount")} ({t("tool.weeks")})<input className={inputClass} type="number" min="0" step="1" value={periodCount} onChange={(e) => setPeriodCount(e.target.value)} /></label>
          <label className="form-field">{t("tool.currency")}<select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option><option>COP</option></select></label>
        </> : dimensionsForm ? <>
          {[ [t("calculator.length"), length, setLength], [t("calculator.width"), width, setWidth], [t("calculator.height"), height, setHeight] ].map(([label, value, setter]) => <label className="form-field" key={String(label)}>{String(label)} ({kind === "cbm-converter" ? unit : "cm"})<input className={inputClass} type="number" min="0" value={String(value)} onChange={(e) => (setter as (value: string) => void)(e.target.value)} /></label>)}
          {kind === "cbm-converter" ? <><label className="form-field">{t("tool.unitSystem")}<select className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)}><option value="cm">cm</option><option value="in">in</option></select></label><label className="form-field">{t("calculator.quantity")}<input className={inputClass} type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label></> : <>
            <label className="form-field">{t("tool.containerLength")} (cm)<input className={inputClass} type="number" min="1" value={containerL} onChange={(e) => setContainerL(e.target.value)} /></label>
            <label className="form-field">{t("tool.containerWidth")} (cm)<input className={inputClass} type="number" min="1" value={containerW} onChange={(e) => setContainerW(e.target.value)} /></label>
            <label className="form-field">{t("tool.containerHeight")} (cm)<input className={inputClass} type="number" min="1" value={containerH} onChange={(e) => setContainerH(e.target.value)} /></label>
          </>}
        </> : kind === "container-count" ? <>
          <label className="form-field">{t("tool.enterVolume")}<input className={inputClass} type="number" min="0" step="0.001" value={volume} onChange={(e) => setVolume(e.target.value)} /></label>
          <label className="form-field">{t("tool.containerCapacity")} (m³)<input className={inputClass} type="number" min="0.001" step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        </> : <>
          <label className="form-field">{t("tool.enterWeight")}<input className={inputClass} type="number" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
          <label className="form-field">{t("tool.enterVolume")}<input className={inputClass} type="number" min="0" step="0.001" value={volume} onChange={(e) => setVolume(e.target.value)} /></label>
        </>}
        {kind === "chargeable-weight" && <label className="form-field">{t("tool.divisor")}<input className={inputClass} type="number" min="1" value={divisor} onChange={(e) => setDivisor(e.target.value)} /></label>}
        {kind === "freight-cost" && <>
          <label className="form-field">{t("transport.selectScenario")}<select className={inputClass} value={scenarioId} onChange={(e) => { const id = e.target.value; setScenarioId(id); const selected = scenarios.find((scenario) => scenario.id === id); if (selected) { setRate(String(selected.ratePerWM)); setCurrency(selected.currency); setRateBasis(selected.rateBasis ?? (selected.mode === "air" ? "chargeable_kg" : "wm")); setDivisor(String(selected.divisor ?? 6000)); } }}><option value="">{t("transport.customRate")}</option>{scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.label} · {t(`mode.${scenario.mode}`)} · {scenario.currency} {scenario.ratePerWM}/{t(scenario.rateBasis === "chargeable_kg" ? "tool.ratePerKg" : "tool.ratePerWM")} · {scenario.validFrom || "…"}–{scenario.validTo || "…"}</option>)}</select></label>
          <label className="form-field">{rateBasis === "chargeable_kg" ? t("tool.ratePerKg") : t("tool.ratePerWM")}<input className={inputClass} type="number" min="0" step="0.01" value={rate} onChange={(e) => { setRate(e.target.value); setScenarioId(""); }} /></label>
          <label className="form-field">{t("transport.rateBasis")}<select className={inputClass} value={rateBasis} onChange={(e) => { setRateBasis(e.target.value as "wm" | "chargeable_kg"); setScenarioId(""); }}><option value="wm">{t("tool.ratePerWM")}</option><option value="chargeable_kg">{t("tool.ratePerKg")}</option></select></label>
          {rateBasis === "chargeable_kg" ? <label className="form-field">{t("tool.divisor")}<input className={inputClass} type="number" min="1" value={divisor} onChange={(e) => setDivisor(e.target.value)} /></label> : null}
          <label className="form-field">{t("tool.fuel")}<input className={inputClass} type="number" min="0" step="0.1" value={fuel} onChange={(e) => setFuel(e.target.value)} /></label>
          <label className="form-field">{t("tool.fees")}<input className={inputClass} type="number" min="0" step="0.01" value={fees} onChange={(e) => setFees(e.target.value)} /></label>
          <label className="form-field">{t("tool.currency")}<select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option><option>COP</option></select></label>
          {scenarioValidity ? <p role="alert" className="sm:col-span-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{scenarioValidity}</p> : null}
        </>}
      </div>
      <div className="mt-5 rounded-xl bg-slate-950 p-4 text-white"><span className="text-sm text-slate-300">{t("tool.result")}</span><strong className="mt-1 block text-2xl">{result}</strong></div>
      {palletDistribution.length ? <details className="mt-3 rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer font-semibold">{t("tool.palletDistribution")}</summary><ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">{palletDistribution.map((entry, index) => <li key={index}>{entry}</li>)}</ol></details> : null}
      {kind === "chargeable-weight" ? <p className="mt-3 text-xs text-slate-500">{t("tool.calculationNote")}</p> : null}
      {kind === "freight-cost" ? <p className="mt-3 text-xs text-slate-500">{rateBasis === "chargeable_kg" ? t("tool.calculationNote") : t("tool.wmCostNote")}</p> : null}
      {kind === "freight-cost" && freightQuoteHasUnknownCargoWeight({ cargoDraft }) ? <p className="mt-2 text-sm text-amber-800" role="note">{t("warn.missingUnitWeight")}</p> : null}
      {kind === "freight-cost" ? <section className="mt-5 border-t border-slate-200 pt-5" aria-labelledby="saved-quotes-heading">
        <h2 id="saved-quotes-heading" className="text-lg font-semibold">{t("transport.quote.title")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("transport.quote.localNote")}</p>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={saveQuote}>
          <label className="sr-only" htmlFor="freight-quote-name">{t("transport.quote.name")}</label>
          <input id="freight-quote-name" className={`${inputClass} min-w-56 flex-1`} value={quoteName} maxLength={100} onChange={(event) => setQuoteName(event.target.value)} placeholder={t("transport.quote.name")} />
          <button type="submit" className="btn btn-primary" disabled={!quoteName.trim() || quoteAmount === null || Boolean(scenarioValidity)}>{t("transport.quote.save")}</button>
        </form>
        {quoteNotice ? <p className="mt-2 text-sm text-slate-700" role="status">{td(quoteNotice)}</p> : null}
        <ul className="mt-3 space-y-2">
          {savedQuotes.map((quote) => <li key={quote.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
            <div><p className="font-medium">{quote.name}</p><p className="text-sm text-slate-600">{new Date(quote.createdAt).toLocaleDateString(locale)} · {quote.currency} {formatNumber(locale, quote.amount, 2)}</p>{freightQuoteValidityMessage(quote, today) ? <p role="status" className="mt-1 text-sm text-amber-800">{t(freightQuoteValidityMessage(quote, today)!)}</p> : null}</div>
            <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-ghost" onClick={() => restoreQuote(quote)}>{t("transport.quote.restore")}</button><FreightQuotePdfButton quote={quote} /><button type="button" className="btn btn-ghost" onClick={() => removeQuote(quote.id)}>{t("transport.quote.delete")}</button></div>
          </li>)}
        </ul>
        {savedQuotes.length === 0 ? <p className="mt-3 text-sm text-slate-500">{t("transport.quote.empty")}</p> : null}
      </section> : null}
      {kind === "boxes-fit" ? <p className="mt-3 text-xs text-slate-500">{t("tool.boxFitNote")}</p> : null}
      {kind === "container-count" ? <div className="mt-3 text-xs text-slate-600"><p>{t("tool.containerCountNote")}</p><Link className="mt-2 inline-block font-semibold text-cyan-800 underline" href="/planner">{t("nav.planner")} →</Link></div> : null}
      {kind === "pallet-container" ? <><p className="mt-3 text-xs text-slate-500">{t("tool.palletLayoutNote")}</p><button type="button" className="btn btn-primary mt-3" onClick={sendPalletUnitsToPlanner}>{t("pallet.sendToPlanner")}</button>{quoteNotice === "calculator.planIn3dError" ? <p role="alert" className="mt-2 text-sm text-rose-700">{t(quoteNotice)}</p> : null}</> : null}
      {kind === "warehouse-storage-cost" || kind === "pallet-storage-cost" ? <p className="mt-3 text-xs text-slate-500">{t("tool.storageCostNote")}</p> : null}
    </section>
  </main>;
}
