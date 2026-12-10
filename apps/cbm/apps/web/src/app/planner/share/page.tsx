"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parsePlannerSnapshot, openPlannerSnapshot } from "@/lib/planner-payload";
import { useLocale } from "@/components/shell/locale";

function SharedPlan() {
  const params = useSearchParams();
  const router = useRouter();
  const { t, td  } = useLocale();
  const token = params.get("token") ?? "";
  const [payload, setPayload] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const snapshot = (() => {
    if (!payload) return null;
    try { return parsePlannerSnapshot(payload); } catch { return null; }
  })();

  useEffect(() => {
    if (!token) { setError("share.expired"); setLoading(false); return; }
    let active = true;
    void fetch(`/api/share/${encodeURIComponent(token)}`)
      .then((r) => { if (!r.ok) throw new Error("Not found"); return r.json(); })
      .then((data: { payload: string }) => { if (active) setPayload(data.payload); })
      .catch(() => { if (active) setError("share.expired"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  return <main>
    <h1 className="page-title">{t("share.title")}</h1>
    {loading ? <p className="mt-3 text-slate-600">{t("share.loading")}</p> : null}
    {error ? <p className="text-red-600">{td(error)}</p> : null}
    {snapshot ? <section className="card mt-4 p-4">
      <h2 className="font-semibold">{t("share.summary")}</h2>
      <p className="mt-2">{snapshot.lines.length} {t("share.rows")} · {t(`mode.${snapshot.plan.transportMode}`)} · {snapshot.loadSpace.mode === "manual_profile" ? snapshot.loadSpace.profileId : snapshot.loadSpace.mode === "custom" ? t("share.customSpace") : t("share.bestFit")}</p>
      {snapshot.result ? <p className="mt-1">{t("share.savedPlacement")}: {snapshot.result.placed}/{snapshot.result.requested} · {snapshot.result.containerSummaries?.length ?? 1} {t("planner.container")}</p> : null}
      <p className="mt-1 text-sm text-slate-600">{t("share.explanation")}</p>
      {snapshot.result ? <p className="mt-2 text-sm text-slate-600" role="note">{t("share.savedLayoutNote")}</p> : null}
      <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="note">{t("share.privacyNote")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {snapshot.result ? <button type="button" className="btn btn-primary" onClick={() => {
          try { openPlannerSnapshot(payload!); router.push("/planner"); }
          catch { setOpenError("share.invalidSnapshot"); }
        }}>{t("share.openSaved")}</button> : null}
        <button type="button" className={snapshot.result ? "btn btn-ghost" : "btn btn-primary"} onClick={() => {
          try { openPlannerSnapshot(payload!); router.push("/planner?recalculate=shared"); }
          catch { setOpenError("share.invalidSnapshot"); }
        }}>{t("share.open")}</button>
      </div>
      {openError ? <p role="alert" className="mt-2 text-sm text-red-600">{td(openError)}</p> : null}
    </section> : payload ? <p role="alert" className="mt-4 text-red-600">{t("share.invalidSnapshot")}</p> : null}
  </main>;
}

function ShareLoading() {
  const { t } = useLocale();
  return <main><p className="mt-3 text-slate-600">{t("share.loading")}</p></main>;
}

export default function SharePage() {
  return <Suspense fallback={<ShareLoading />}><SharedPlan /></Suspense>;
}
