"use client";

import { useLocale } from "@/components/shell/locale";
import { usePlannerStore } from "@/stores/planner-store";
import { displayWeightToG } from "@cbm/domain";
import { PALLET_LIBRARY } from "@cbm/pallets";
import { palletTypeLabel } from "@/lib/pallet-labels";

export function CargoRowRules({ lineId }: { lineId: string }) {
  const { t } = useLocale();
  const line = usePlannerStore((s) => s.lines.find((l) => l.lineId === lineId));
  const measurement = usePlannerStore((s) => s.measurement);
  const setLine = usePlannerStore((s) => s.setLine);
  const lines = usePlannerStore((s) => s.lines);
  if (!line) return null;
  const perms = line.permissions;
  const field = "block w-full mt-1";

  return (
    <section className="cargo-rules" aria-label={t("rules.heading")}>
      <div className="cargo-rules-heading">
        <strong>{t("rules.heading")}</strong>
        <span>{t("rules.description")}</span>
      </div>
      <div className="cargo-rules-grid">
        <label>{t("rules.rotation")}
          <select className={field} value={perms.rotation} onChange={(e) => setLine(lineId, { permissions: { ...perms, rotation: e.target.value as typeof perms.rotation } })}>
            <option value="horizontal_only">{t("rules.horizontal")}</option><option value="full_3d_allowed">{t("rules.full3d")}</option><option value="none">{t("rules.noRotation")}</option>
          </select>
        </label>
        <label>{t("rules.loadingMethod")}
          <select className={field} value={perms.palletMode} onChange={(e) => setLine(lineId, { permissions: { ...perms, palletMode: e.target.value as typeof perms.palletMode } })}>
            <option value="none">{t("rules.standard")}</option><option value="floor_load_ok">{t("rules.floorOnly")}</option><option value="pallet_required">{t("rules.requiresPallet")}</option><option value="already_on_pallet">{t("rules.alreadyPalletized")}</option>
          </select>
        </label>
        {perms.palletMode === "pallet_required" ? <>
          <label>{t("pallet.type")}
            <select className={field} value={line.palletTypeId ?? PALLET_LIBRARY[0]?.id ?? "eur"} onChange={(e) => setLine(lineId, { palletTypeId: e.target.value })}>
              {PALLET_LIBRARY.map((pallet) => <option key={pallet.id} value={pallet.id}>{palletTypeLabel(pallet.id, t)}</option>)}
            </select>
          </label>
          <button className="btn btn-ghost span-two" type="button" onClick={() => {
            try {
              sessionStorage.setItem("cbm-pallet-flow", JSON.stringify({ version: 1, lines, targetLineId: lineId, measurement }));
              window.location.assign("/pallet?from=planner");
            } catch {
              window.alert(t("pallet.handoffError"));
            }
          }}>{t("pallet.configureFromRow")}</button>
        </> : null}
        <label className="span-two">{t("rules.supportProfile")}
          <select className={field} value={line.supportProfilePro} disabled={line.shape === "cylinder"} onChange={(e) => setLine(lineId, { supportProfilePro: e.target.value as typeof line.supportProfilePro })}>
            <option value="auto">{t("rules.supportAuto")}</option>
            <option value="strict">{t("rules.supportRigid")}</option>
            <option value="relaxed">{t("rules.supportRelaxed")}</option>
          </select>
        </label>
        {line.supportProfilePro === "strict" ? <p className="rule-note span-two">{t("rules.supportRigidDescription")}</p> : null}
        <label className="check-field"><input type="checkbox" checked={perms.uprightRequired} onChange={(e) => setLine(lineId, { permissions: { ...perms, uprightRequired: e.target.checked } })} /> {t("rules.thisSideUp")}</label>
        <label className="check-field"><input type="checkbox" checked={perms.fragile} onChange={(e) => setLine(lineId, { permissions: { ...perms, fragile: e.target.checked } })} /> {t("rules.fragile")}</label>
        <label className="check-field"><input type="checkbox" checked={line.shape === "cylinder" ? false : perms.stackable} disabled={line.shape === "cylinder"} onChange={(e) => setLine(lineId, { permissions: { ...perms, stackable: e.target.checked } })} /> {t("rules.stackable")}</label>
        <label>{t("rules.maxStackLoad")} ({measurement.weightSystem === "metric" ? "kg" : "lb"})
          <input aria-label={t("rules.maxStackLoad")} className={field} type="number" min="0" placeholder={t("rules.unlimited")} value={perms.maxStackKg == null ? "" : measurement.weightSystem === "metric" ? perms.maxStackKg : (perms.maxStackKg * 2.2046226218).toFixed(1)} onChange={(e) => setLine(lineId, { permissions: { ...perms, maxStackKg: e.target.value ? displayWeightToG(Number(e.target.value), measurement) / 1000 : undefined } })} />
        </label>
        <label>{t("rules.maxLayers")}<input aria-label={t("rules.maxLayers")} className={field} type="number" min="1" placeholder={t("rules.unlimited")} value={perms.maxStackLayers ?? ""} onChange={(e) => setLine(lineId, { permissions: { ...perms, maxStackLayers: e.target.value ? Math.max(1, Number(e.target.value)) : undefined } })} /></label>
        <label>{t("rules.priority")}
          <select className={field} value={line.loadPriority ?? 0} onChange={(e) => setLine(lineId, { loadPriority: Number(e.target.value) || undefined })}><option value="0">{t("rules.normal")}</option><option value="1">{t("rules.high")}</option><option value="2">{t("rules.loadFirst")}</option><option value="-1">{t("rules.loadLast")}</option></select>
        </label>
        <label>{t("rules.stopNumber")}
          <input aria-label={t("rules.stopNumber")} className={field} type="number" min="1" placeholder={t("rules.stopPlaceholder")} value={line.stopOrder ?? ""} onChange={(e) => setLine(lineId, { stopOrder: e.target.value ? Math.max(1, Number(e.target.value)) : undefined })} />
        </label>
        <label>{t("rules.stopName")}<input aria-label={t("rules.stopName")} className={field} value={line.stopName ?? ""} placeholder={t("rules.labelPlaceholder")} onChange={(e) => setLine(lineId, { stopName: e.target.value || undefined })} /></label>
        <label>{t("rules.groupName")}<input aria-label={t("rules.groupName")} className={field} value={line.groupName ?? ""} placeholder={t("rules.labelPlaceholder")} onChange={(e) => setLine(lineId, { groupName: e.target.value || undefined })} /></label>
        <label>{t("rules.separationKey")}<input aria-label={t("rules.separationKey")} className={field} value={line.groupId ?? ""} placeholder={t("rules.optionalPlaceholder")} onChange={(e) => setLine(lineId, { groupId: e.target.value || undefined })} /></label>
        <label className="span-two">{t("rules.instructions")}<textarea aria-label={t("rules.instructions")} className={field} rows={2} maxLength={300} placeholder={t("rules.instructionsPlaceholder")} value={line.loadNote ?? ""} onChange={(e) => setLine(lineId, { loadNote: e.target.value || undefined })} /></label>
      </div>
      {line.shape === "cylinder" ? <p className="rule-note">{t("rules.cylinderTopNote")}</p> : null}
      <p className="rule-note">{t("rules.ruleNote")}</p>
    </section>
  );
}
