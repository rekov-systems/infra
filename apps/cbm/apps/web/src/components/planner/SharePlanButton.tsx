"use client";

import { usePlannerStore } from "@/stores/planner-store";
import { createPlannerSnapshot } from "@/lib/planner-snapshot";
import { useState } from "react";
import { useLocale } from "@/components/shell/locale";
import { getGuestShareOwnerKey } from "@/lib/guest-share-owner";

export function SharePlanButton() {
  const state = usePlannerStore();
  const { t, td  } = useLocale();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function share() {
    setBusy(true);
    setError(null);
    setUrl(null);
    try {
      const payload = JSON.stringify(createPlannerSnapshot({
        lines: state.lines,
        plan: state.plan,
        loadSpace: state.loadSpace,
        measurement: state.measurement,
        sceneViewMode: state.sceneViewMode,
        result: state.result,
      }));
      const ownerKey = getGuestShareOwnerKey();
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(ownerKey ? { "x-share-owner-key": ownerKey } : {}) },
        body: JSON.stringify({ payload }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(res.status === 413 ? "share.tooLarge" : res.status >= 500 ? "share.unavailable" : "share.failure");
      }
      setUrl(`${window.location.origin}${data.url}`);
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("share.") ? cause.message : "share.failure");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("share.copyFailed");
    }
  }

  return (
    <div className="mt-2">
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void share()}>
        {busy ? t("share.creating") : t("share.create")}
      </button>
      {url ? <div className="mt-2"><p className="text-sm break-all">{url}</p><p className="mt-1 text-xs text-slate-600">{t("share.privacyNote")}</p><button type="button" className="btn btn-ghost mt-1" onClick={() => void copyLink()}>{copied ? t("share.copied") : t("share.copy")}</button></div> : null}
      {error ? <p className="text-sm mt-1 text-red-600" role="alert">{td(error)}</p> : null}
    </div>
  );
}
