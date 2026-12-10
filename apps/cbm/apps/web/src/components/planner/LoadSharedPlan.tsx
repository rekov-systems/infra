"use client";

import { useState, type FormEvent } from "react";
import { useLocale } from "@/components/shell/locale";
import { parsePlannerSnapshot } from "@/lib/planner-snapshot";

function shareToken(value: string): string | null {
  const trimmed = value.trim();
  if (/^[A-Za-z0-9_-]{16,128}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/\/planner\/share\/([A-Za-z0-9_-]{16,128})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function LoadSharedPlan({ onApply }: { onApply: (payload: string) => void }) {
  const { t, td  } = useLocale();
  const [input, setInput] = useState("");
  const [payload, setPayload] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ rows: number; pieces: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPayload(null);
    setSummary(null);
    const token = shareToken(input);
    if (!token) { setError("share.invalidCode"); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" });
      if (!response.ok) {
        setError(response.status === 404 ? "share.expired" : response.status >= 500 ? "share.unavailable" : "share.failure");
        return;
      }
      const data = await response.json() as { payload?: unknown };
      if (typeof data.payload !== "string") throw new Error("invalid");
      const snapshot = parsePlannerSnapshot(data.payload);
      setPayload(data.payload);
      setSummary({ rows: snapshot.lines.length, pieces: snapshot.lines.reduce((total, line) => total + line.quantity, 0) });
    } catch {
      setError("share.invalidSnapshot");
    } finally {
      setBusy(false);
    }
  }

  return <section className="result-panel mb-4" aria-labelledby="load-shared-plan-title">
    <h2 id="load-shared-plan-title">{t("share.loadByCode")}</h2>
    <p className="mt-1 text-sm text-slate-600">{t("share.loadHelp")}</p>
    <form className="mt-3 flex flex-wrap gap-2" onSubmit={(event) => void load(event)}>
      <label className="sr-only" htmlFor="share-code-input">{t("share.enterCode")}</label>
      <input id="share-code-input" className="min-w-64 flex-1" autoComplete="url" value={input} onChange={(event) => setInput(event.target.value)} placeholder={t("share.enterCode")} maxLength={2048} />
      <button type="submit" className="btn btn-ghost" disabled={busy || !input.trim()}>{busy ? t("share.loading") : t("share.lookup")}</button>
    </form>
    {error ? <p className="mt-2 text-sm text-red-700" role="alert">{td(error)}</p> : null}
    {payload && summary ? <div className="mt-3 rounded-lg border border-cyan-200 bg-cyan-50 p-3" aria-live="polite">
      <p className="text-sm font-medium">{t("share.loadedPlan")}: {summary.rows} {t("share.rows")} · {summary.pieces} {t("calculator.pieces")}</p>
      <p className="mt-1 text-xs text-slate-600">{t("share.replaceNote")}</p>
      <button type="button" className="btn btn-primary mt-3" onClick={() => onApply(payload)}>{t("share.open")}</button>
    </div> : null}
  </section>;
}
