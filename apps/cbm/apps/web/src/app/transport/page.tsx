"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import Link from "next/link";
import { FREIGHT_QUOTES_KEY, FREIGHT_QUOTE_DELETIONS_KEY, mergeSavedFreightQuotes, parseFreightQuoteDeletionIds, parseSavedFreightQuotes, type SavedFreightQuote } from "@/lib/freight-quotes";
import { FreightQuotePdfButton } from "@/components/tools/FreightQuotePdfButton";
import { TRANSPORT_SCENARIOS_KEY, TRANSPORT_SCENARIO_DELETIONS_KEY, mergeTransportScenarios, parseTransportScenarioDeletionIds } from "@/lib/transport-scenarios";
import { syncTransportCloud } from "@/lib/transport-cloud-sync";

type TransportMode = "sea" | "air" | "road" | "rail";

interface Scenario {
  id: string;
  mode: TransportMode;
  label: string;
  ratePerWM: number;
  rateBasis?: "wm" | "chargeable_kg";
  divisor?: number;
  currency: string;
  savedAt: number;
  validFrom?: string;
  validTo?: string;
}

const MODES: TransportMode[] = ["sea", "air", "road", "rail"];

export default function TransportPage() {
  const { t, td, locale  } = useLocale();
  const [mode, setMode] = useState<TransportMode>("sea");
  const [label, setLabel] = useState("");
  const [rate, setRate] = useState(0);
  const [rateBasis, setRateBasis] = useState<"wm" | "chargeable_kg">("wm");
  const [divisor, setDivisor] = useState(6000);
  const [currency, setCurrency] = useState("USD");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [compareWeight, setCompareWeight] = useState("");
  const [compareVolume, setCompareVolume] = useState("");
  const [quotes, setQuotes] = useState<SavedFreightQuote[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [accountSynced, setAccountSynced] = useState(false);

  useEffect(() => {
    let active = true;
    try {
      const deletedQuoteIds = new Set(parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)));
      const localQuotes = parseSavedFreightQuotes(localStorage.getItem(FREIGHT_QUOTES_KEY)).filter((quote) => !deletedQuoteIds.has(quote.id));
      setQuotes(localQuotes);
      const deletedScenarioIds = new Set(parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY)));
      const raw = localStorage.getItem(TRANSPORT_SCENARIOS_KEY);
      let local: Scenario[] = [];
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          local = parsed.filter((row): row is Scenario =>
            row && typeof row === "object" &&
            typeof row.id === "string" &&
            ["sea", "air", "road", "rail"].includes(row.mode) &&
            typeof row.label === "string" &&
            Number.isFinite(row.ratePerWM) && row.ratePerWM >= 0 &&
            (row.currency == null || typeof row.currency === "string") &&
            Number.isFinite(row.savedAt),
          ).filter((row) => !deletedScenarioIds.has(row.id)).map((row) => ({ ...row, currency: row.currency || "USD", rateBasis: row.rateBasis === "chargeable_kg" ? "chargeable_kg" as const : "wm" as const, divisor: Number.isFinite(row.divisor) && Number(row.divisor) > 0 ? Number(row.divisor) : 6000 }));
        }
      }
      setScenarios(local);
      void fetch("/api/transport/scenarios", { cache: "no-store" }).then(async (response) => {
        if (!response.ok) throw new Error("cloud");
        const data = await response.json() as { scenarios?: Scenario[]; authenticated?: boolean };
        if (!active) return;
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
          if (deletionResults.some((result) => result.status === "rejected") && active) setError("transport.cloudSaveError");
        }
        const hiddenIds = new Set([...deletedScenarioIdsThisSync, ...pendingDeletions]);
        cloud = cloud.filter((scenario) => !hiddenIds.has(scenario.id));
        const latestLocalRaw = localStorage.getItem(TRANSPORT_SCENARIOS_KEY);
        const latestLocalParsed: unknown = latestLocalRaw ? JSON.parse(latestLocalRaw) : local;
        const latestLocal = Array.isArray(latestLocalParsed)
          ? latestLocalParsed.filter((item): item is Scenario => item && typeof item === "object" && typeof item.id === "string" && Number.isSafeInteger(item.savedAt) && item.savedAt > 0 && !hiddenIds.has(item.id))
          : local;
        const { scenarios: merged } = mergeTransportScenarios(cloud, latestLocal);
        const canSync = data.authenticated === true;
        setAccountSynced(canSync); setScenarios(merged);
        try { localStorage.setItem(TRANSPORT_SCENARIOS_KEY, JSON.stringify(merged)); } catch { /* In-memory merge remains available. */ }
      }).catch(() => { if (active) setError("transport.cloudUnavailable"); });
      void fetch("/api/transport/quotes", { cache: "no-store" }).then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { quotes?: unknown[]; authenticated?: boolean };
        if (!active) return;
        let cloud = parseSavedFreightQuotes(JSON.stringify(data.quotes ?? []));
        let pendingDeletions = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY));
        const deletedQuoteIdsThisSync = [...pendingDeletions];
        if (data.authenticated === true && pendingDeletions.length) {
          const deletionResults = await Promise.allSettled(pendingDeletions.map(async (id) => {
            const deleted = await fetch(`/api/transport/quotes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
            if (!deleted.ok && deleted.status !== 404) throw new Error("quote deletion sync failed");
            return id;
          }));
          const deletedIds = new Set(deletionResults.flatMap((result) => result.status === "fulfilled" ? [result.value] : []));
          pendingDeletions = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)).filter((id) => !deletedIds.has(id));
          try { localStorage.setItem(FREIGHT_QUOTE_DELETIONS_KEY, JSON.stringify(pendingDeletions)); } catch { /* Tombstones still suppress stale records for this view. */ }
        }
        const hiddenIds = new Set([...deletedQuoteIdsThisSync, ...pendingDeletions]);
        cloud = cloud.filter((quote) => !hiddenIds.has(quote.id));
        const currentLocal = parseSavedFreightQuotes(localStorage.getItem(FREIGHT_QUOTES_KEY)).filter((quote) => !hiddenIds.has(quote.id));
        const merged = mergeSavedFreightQuotes(cloud, currentLocal);
        if (!active) return;
        setQuotes(merged);
        try { localStorage.setItem(FREIGHT_QUOTES_KEY, JSON.stringify(merged)); } catch { /* Cloud list remains available in memory. */ }
      }).catch(() => undefined);
    } catch {
      setScenarios([]);
    }
    let syncing = false;
    const reconcile = async () => {
      if (!active || syncing || !navigator.onLine) return;
      syncing = true;
      try {
        const snapshot = await syncTransportCloud();
        if (!active || !snapshot) return;
        setScenarios(snapshot.scenarios);
        setQuotes(snapshot.quotes);
        setAccountSynced(snapshot.authenticated);
        if (snapshot.hadErrors) setError("transport.cloudSaveError");
      } catch { if (active) setError("transport.cloudUnavailable"); }
      finally { syncing = false; }
    };
    window.addEventListener("online", reconcile);
    window.addEventListener("focus", reconcile);
    void reconcile();
    return () => {
      active = false;
      window.removeEventListener("online", reconcile);
      window.removeEventListener("focus", reconcile);
    };
  }, [t]);

  function deleteQuote(id: string) {
    const next = quotes.filter((quote) => quote.id !== id);
    try {
      const pending = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY));
      localStorage.setItem(FREIGHT_QUOTE_DELETIONS_KEY, JSON.stringify([...new Set([...pending, id])].slice(-1000)));
      localStorage.setItem(FREIGHT_QUOTES_KEY, JSON.stringify(next));
      setQuotes(next);
      void fetch(`/api/transport/quotes?id=${encodeURIComponent(id)}`, { method: "DELETE" }).then((response) => {
        if (response.ok || response.status === 404) {
          const remaining = parseFreightQuoteDeletionIds(localStorage.getItem(FREIGHT_QUOTE_DELETIONS_KEY)).filter((item) => item !== id);
          localStorage.setItem(FREIGHT_QUOTE_DELETIONS_KEY, JSON.stringify(remaining));
        } else setError("transport.cloudSaveError");
      }).catch(() => setError("transport.cloudSaveError"));
    } catch {
      setError("transport.storageError");
    }
  }

  function persist(next: Scenario[]): boolean {
    try {
      localStorage.setItem(TRANSPORT_SCENARIOS_KEY, JSON.stringify(next));
      setScenarios(next);
      return true;
    } catch {
      setError("transport.storageError");
      return false;
    }
  }

  function saveScenario() {
    setError("");
    if (!label.trim()) {
      setError("transport.nameRequired");
      return;
    }
    if (!Number.isFinite(rate) || rate < 0 || (rateBasis === "chargeable_kg" && (!Number.isFinite(divisor) || divisor <= 0))) {
      setError("transport.invalidRate");
      return;
    }
    const entry: Scenario = {
      id: editingId ?? `sc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      mode,
      label: label.trim(),
      ratePerWM: rate,
      rateBasis,
      divisor,
      currency,
      validFrom: validFrom || undefined,
      validTo: validTo || undefined,
      savedAt: Math.max(Date.now(), (editingId ? scenarios.find((scenario) => scenario.id === editingId)?.savedAt ?? 0 : 0) + 1),
    };
    if (validFrom && validTo && validFrom > validTo) { setError("transport.invalidValidity"); return; }
    const next = editingId
      ? scenarios.map((scenario) => scenario.id === editingId ? entry : scenario)
      : [entry, ...scenarios];
    if (persist(next)) {
      setLabel(""); setEditingId(null); setValidFrom(""); setValidTo("");
      if (accountSynced) {
      void fetch("/api/transport/scenarios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) })
        .then((response) => { if (!response.ok) throw new Error("cloud"); })
        .catch(() => setError("transport.cloudSaveError"));
      }
    }
  }

  function editScenario(scenario: Scenario) {
    setEditingId(scenario.id);
    setMode(scenario.mode);
    setLabel(scenario.label);
    setRate(scenario.ratePerWM);
    setRateBasis(scenario.rateBasis ?? "wm");
    setDivisor(scenario.divisor ?? 6000);
    setCurrency(scenario.currency || "USD");
    setValidFrom(scenario.validFrom ?? "");
    setValidTo(scenario.validTo ?? "");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setLabel("");
    setRate(0);
    setRateBasis(mode === "air" ? "chargeable_kg" : "wm");
    setDivisor(6000);
    setValidFrom(""); setValidTo("");
    setError("");
  }

  function deleteScenario(id: string) {
    try {
      const pending = parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY));
      localStorage.setItem(TRANSPORT_SCENARIO_DELETIONS_KEY, JSON.stringify([...new Set([...pending, id])].slice(-1000)));
    } catch { setError("transport.storageError"); return; }
    const saved = persist(scenarios.filter((scenario) => scenario.id !== id));
    if (saved && editingId === id) cancelEdit();
    if (saved && accountSynced) void fetch(`/api/transport/scenarios/${encodeURIComponent(id)}`, { method: "DELETE" }).then((response) => {
      if (response.ok || response.status === 404) {
        const remaining = parseTransportScenarioDeletionIds(localStorage.getItem(TRANSPORT_SCENARIO_DELETIONS_KEY)).filter((item) => item !== id);
        localStorage.setItem(TRANSPORT_SCENARIO_DELETIONS_KEY, JSON.stringify(remaining));
      } else setError("transport.cloudSaveError");
    }).catch(() => setError("transport.cloudSaveError"));
  }

  return (
    <main>
      <h1 className="page-title">{t("transport.title")}</h1>
      {accountSynced ? <p className="mt-2 text-sm text-emerald-700">{t("transport.accountSynced")}</p> : <p className="mt-2 text-sm text-slate-600">{t("transport.localOnly")}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {MODES.map((item) => (
          <button
            key={item}
            type="button"
            className={`btn ${mode === item ? "btn-primary" : "btn-ghost"}`}
            onClick={() => { setMode(item); setRateBasis(item === "air" ? "chargeable_kg" : "wm"); }}
          >
            {t(`mode.${item}`)}
          </button>
        ))}
      </div>
      <div className="mt-6 card p-4 grid gap-3 md:grid-cols-2">
        <label>
          {t("transport.scenarioName")}
          <input className="block w-full mt-1" value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label>
          {rateBasis === "chargeable_kg" ? t("tool.ratePerKg") : t("transport.rate")}
          <input
            type="number"
            min="0"
            step="0.01"
            className="block w-full mt-1"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          />
        </label>
        <label>{t("transport.rateBasis")}<select className="block w-full mt-1" value={rateBasis} onChange={(e) => setRateBasis(e.target.value as "wm" | "chargeable_kg")}><option value="wm">{t("tool.ratePerWM")}</option><option value="chargeable_kg">{t("tool.ratePerKg")}</option></select></label>
        {rateBasis === "chargeable_kg" ? <label>{t("tool.divisor")}<input type="number" min="1" step="1" className="block w-full mt-1" value={divisor} onChange={(e) => setDivisor(Number(e.target.value))} /></label> : null}
        <label>{t("tool.currency")}<select className="block w-full mt-1" value={currency} onChange={(e) => setCurrency(e.target.value)}><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option><option>COP</option></select></label>
        <label>{t("transport.validFrom")}<input type="date" className="block w-full mt-1" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} /></label>
        <label>{t("transport.validTo")}<input type="date" className="block w-full mt-1" value={validTo} onChange={(e) => setValidTo(e.target.value)} /></label>
        <button type="button" className="btn btn-primary" onClick={saveScenario}>
          {t(editingId ? "transport.update" : "transport.save")}
        </button>
        {editingId ? <button type="button" className="btn btn-ghost" onClick={cancelEdit}>{t("transport.cancelEdit")}</button> : null}
      </div>
      {error ? <p className="mt-3 text-sm text-red-700" role="alert">{td(error)}</p> : null}
      <ul className="mt-6 space-y-2">
        {scenarios
          .filter((s) => s.mode === mode)
          .map((s) => (
            <li key={s.id} className="card p-4">
              <span>{s.label} · {s.ratePerWM} {s.rateBasis === "chargeable_kg" ? t("tool.ratePerKg") : t("tool.ratePerWM")} · {s.currency} · {s.validFrom || "…"} — {s.validTo || "…"}</span>
              <button type="button" className="btn btn-ghost ml-3" onClick={() => editScenario(s)}>{t("transport.edit")}</button>
              <button type="button" className="btn btn-ghost ml-2" onClick={() => deleteScenario(s.id)}>{t("transport.delete")}</button>
              <Link className="btn btn-ghost ml-3" href={`/tools/freight-cost?scenario=${encodeURIComponent(s.id)}`}>{t("transport.useScenario")}</Link>
            </li>
          ))}
      </ul>
      {scenarios.filter((s) => s.mode === mode).length === 0 ? <p className="mt-4 text-sm text-slate-500">{t("transport.empty")}</p> : null}
      <section className="mt-8 card p-4" aria-labelledby="transport-compare-heading">
        <h2 id="transport-compare-heading" className="text-lg font-semibold">{t("transport.compareTitle")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("transport.compareHint")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="form-field">{t("transport.compareWeight")} (kg)<input className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" type="number" min="0" step="0.01" value={compareWeight} onChange={(event) => setCompareWeight(event.target.value)} /></label>
          <label className="form-field">{t("transport.compareVolume")} (m³)<input className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" type="number" min="0" step="0.001" value={compareVolume} onChange={(event) => setCompareVolume(event.target.value)} /></label>
        </div>
        {(() => {
          const rows = scenarios.filter((scenario) => scenario.mode === mode).map((scenario) => {
            const weightValue = compareWeight.trim() === "" ? Number.NaN : Number(compareWeight);
            const volumeValue = compareVolume.trim() === "" ? Number.NaN : Number(compareVolume);
            const entered = [weightValue, volumeValue].filter(Number.isFinite);
            const valid = entered.length > 0 && entered.every((value) => value >= 0) && entered.some((value) => value > 0);
            const weightKg = Number.isFinite(weightValue) ? weightValue : 0;
            const volumeM3 = Number.isFinite(volumeValue) ? volumeValue : 0;
            const basis = scenario.rateBasis === "chargeable_kg" ? "chargeable_kg" : "wm";
            const divisorValue = Number.isFinite(scenario.divisor) && Number(scenario.divisor) > 0 ? Number(scenario.divisor) : 6000;
            const chargeable = basis === "chargeable_kg" ? Math.max(weightKg, volumeM3 * 1_000_000 / divisorValue) : Math.max(volumeM3, weightKg / 1000);
            const amount = chargeable * scenario.ratePerWM;
            const expired = scenario.validTo && new Date(`${scenario.validTo}T23:59:59`).getTime() < Date.now();
            const future = scenario.validFrom && new Date(`${scenario.validFrom}T00:00:00`).getTime() > Date.now();
            return { scenario, basis, chargeable, amount, valid: valid && Number.isFinite(amount), expired: Boolean(expired), future: Boolean(future) };
          });
          return rows.length ? <div className="mt-4 overflow-x-auto"><table className="data w-full text-sm"><thead><tr><th>{t("transport.scenarioName")}</th><th>{t("transport.compareBasis")}</th><th>{t("transport.compareChargeable")}</th><th>{t("transport.compareCost")}</th><th>{t("transport.validFrom")} / {t("transport.validTo")}</th></tr></thead><tbody>{rows.map(({ scenario, basis, chargeable, amount, valid, expired, future }) => <tr key={scenario.id}><th scope="row">{scenario.label}<span className="block text-xs font-normal text-slate-500">{scenario.currency} {scenario.ratePerWM} / {basis === "wm" ? t("tool.ratePerWM") : t("tool.ratePerKg")}{future ? ` · ${t("transport.scenarioFuture")}` : expired ? ` · ${t("transport.scenarioExpired")}` : ""}</span></th><td>{basis === "wm" ? t("tool.ratePerWM") : t("tool.ratePerKg")}</td><td>{valid ? `${formatNumber(locale, chargeable, basis === "wm" ? 3 : 2)} ${basis === "wm" ? "W/M" : "kg"}` : t("transport.compareInvalid")}</td><td>{valid ? `${scenario.currency} ${formatNumber(locale, amount, 2)}` : "—"}</td><td>{scenario.validFrom || "—"} / {scenario.validTo || "—"}</td></tr>)}</tbody></table></div> : <p className="mt-4 text-sm text-slate-500">{t("transport.empty")}</p>;
        })()}
      </section>
      <p className="mt-3 text-sm text-slate-500">{t("transport.note")}</p>
      <section className="mt-10" aria-labelledby="freight-quotes-heading">
        <h2 id="freight-quotes-heading" className="text-xl font-semibold">{t("transport.quote.title")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("transport.quote.localNote")}</p>
        {quotes.length ? <ul className="mt-4 space-y-2">{quotes.map((quote) => <li key={quote.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div><p className="font-medium">{quote.name}</p><p className="text-sm text-slate-600">{new Date(quote.createdAt).toLocaleDateString(locale)} · {quote.currency} {formatNumber(locale, quote.amount, 2)}</p></div>
          <div className="flex flex-wrap gap-2"><Link className="btn btn-primary" href={`/tools/freight-cost?quote=${encodeURIComponent(quote.id)}`}>{t("transport.quote.openCalculator")}</Link>{quote.cargoDraft?.lines.length ? <a className="btn btn-ghost" href={`/planner?freightQuote=${encodeURIComponent(quote.id)}`} onClick={() => {
            try { sessionStorage.setItem("cbm-planner-freight-handoff-v1", JSON.stringify({ quote })); } catch { /* The planner can fall back to the browser-saved quote. */ }
          }}>{t("calculator.planIn3dAction")}</a> : null}<FreightQuotePdfButton quote={quote} /><button type="button" className="btn btn-ghost" onClick={() => deleteQuote(quote.id)}>{t("transport.quote.delete")}</button></div>
        </li>)}</ul> : <p className="mt-3 text-sm text-slate-500">{t("transport.quote.empty")}</p>}
      </section>
    </main>
  );
}
