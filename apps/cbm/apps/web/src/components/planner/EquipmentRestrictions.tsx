"use client";

import { useLocale } from "@/components/shell/locale";
import { usePlannerStore } from "@/stores/planner-store";
import type { EquipmentProfile, MeasurementContext } from "@cbm/domain";
import type { MessageKey } from "@/lib/i18n";
import { displayLengthToMm, displayWeightToG, newLineId } from "@cbm/domain";
import { useEffect, useState } from "react";

export function EquipmentRestrictions({
  showWheelArches,
  profile,
  measurement,
}: {
  showWheelArches: boolean;
  profile: EquipmentProfile;
  measurement: MeasurementContext;
}) {
  const { t } = useLocale();
  const plan = usePlannerStore((s) => s.plan);
  const setPlan = usePlannerStore((s) => s.setPlan);
  const ov = plan.equipmentOverrides;
  const [axleDraft, setAxleDraft] = useState({ frontX: "", rearX: "", frontBase: "", rearBase: "", frontLimit: "", rearLimit: "" });
  useEffect(() => {
    const model = ov.axleModel;
    setAxleDraft(model ? {
      frontX: String(measurement.lengthSystem === "metric" ? model.frontXMm / 10 : model.frontXMm / 25.4),
      rearX: String(measurement.lengthSystem === "metric" ? model.rearXMm / 10 : model.rearXMm / 25.4),
      frontBase: String(measurement.weightSystem === "metric" ? model.frontBaseLoadG / 1000 : model.frontBaseLoadG / 453.59237),
      rearBase: String(measurement.weightSystem === "metric" ? model.rearBaseLoadG / 1000 : model.rearBaseLoadG / 453.59237),
      frontLimit: String(measurement.weightSystem === "metric" ? model.frontLimitG / 1000 : model.frontLimitG / 453.59237),
      rearLimit: String(measurement.weightSystem === "metric" ? model.rearLimitG / 1000 : model.rearLimitG / 453.59237),
    } : { frontX: "", rearX: "", frontBase: "", rearBase: "", frontLimit: "", rearLimit: "" });
  }, [ov.axleModel, measurement.lengthSystem, measurement.weightSystem]);

  function setWheelArch(field: "startXMm" | "lengthMm" | "intrusionPerSideMm" | "heightMm", raw: string) {
    const current = ov.wheelArch ?? { startXMm: 0, lengthMm: 2000, intrusionPerSideMm: 200, heightMm: 400 };
    setPlan({ equipmentOverrides: { ...ov, wheelArch: { ...current, [field]: Math.max(0, Math.round((Number(raw) || 0) * 10)) } } });
  }

  const active =
    ov.doorClearWidthMm != null ||
    ov.doorClearHeightMm != null ||
    ov.wheelArch != null ||
    ov.axleModel != null ||
    ov.obstacles.length > 0;
  const invalidDoor =
    (ov.doorClearWidthMm != null && ov.doorClearWidthMm > profile.innerMm.w) ||
    (ov.doorClearHeightMm != null && ov.doorClearHeightMm > profile.innerMm.h);
  const arch = ov.wheelArch;
  const invalidArch = Boolean(arch && (
    arch.startXMm + arch.lengthMm > profile.innerMm.l ||
    arch.intrusionPerSideMm * 2 > profile.innerMm.w ||
    arch.heightMm > profile.innerMm.h
  ));
  const invalidObstacle = ov.obstacles.some((o) =>
    o.xMm + o.lengthMm > profile.innerMm.l ||
    o.yMm + o.heightMm > profile.innerMm.h ||
    o.zMm + o.widthMm > profile.innerMm.w
  );
  const invalidAxle = Boolean(ov.axleModel && (
    ov.axleModel.frontXMm < 0 ||
    ov.axleModel.frontXMm >= ov.axleModel.rearXMm ||
    ov.axleModel.rearXMm > profile.innerMm.l
  ));

  return (
    <div className="grid gap-4">
      <ButtonGroup title={t("equipment.door")}>
        <input
          type="number"
          placeholder={t("equipment.clearWidth")} aria-label={t("equipment.clearWidth")} min="1"
          className="w-40"
          value={ov.doorClearWidthMm ? ov.doorClearWidthMm / 10 : ""}
          onChange={(e) =>
            setPlan({
              equipmentOverrides: {
                ...ov,
                doorClearWidthMm: e.target.value ? Number(e.target.value) * 10 : undefined,
              },
            })
          }
        />
        <input
          type="number"
          placeholder={t("equipment.clearHeight")} aria-label={t("equipment.clearHeight")} min="1"
          className="w-40"
          value={ov.doorClearHeightMm ? ov.doorClearHeightMm / 10 : ""}
          onChange={(e) =>
            setPlan({
              equipmentOverrides: {
                ...ov,
                doorClearHeightMm: e.target.value ? Number(e.target.value) * 10 : undefined,
              },
            })
          }
        />
      </ButtonGroup>
      {invalidDoor ? <p className="text-sm text-amber-800" role="alert">{t("equipment.doorExceedsSpace")}</p> : null}

      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold text-sm">{t("equipment.axleModel")}</h4>{ov.axleModel ? <button type="button" className="btn btn-ghost" onClick={() => setPlan({ equipmentOverrides: { ...ov, axleModel: undefined } })}>{t("equipment.clearAxleModel")}</button> : null}</div>
        <p className="text-xs text-slate-600">{t("equipment.axleModelNote")}</p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {([ ["frontX", "equipment.frontSupportPosition", "length"], ["rearX", "equipment.rearSupportPosition", "length"], ["frontBase", "equipment.frontBaseLoad", "weight"], ["rearBase", "equipment.rearBaseLoad", "weight"], ["frontLimit", "equipment.frontGroupLimit", "weight"], ["rearLimit", "equipment.rearGroupLimit", "weight"] ] as const).map(([field, label, kind]) => <label key={field} className="text-sm">{t(label)} ({kind === "length" ? (measurement.lengthSystem === "metric" ? "cm" : "in") : (measurement.weightSystem === "metric" ? "kg" : "lb")})<input className="block w-full" type="number" min="0" step="any" value={axleDraft[field]} onChange={(event) => setAxleDraft((draft) => ({ ...draft, [field]: event.target.value }))} /></label>)}
        </div>
        {(() => {
          const valid = Object.values(axleDraft).every((value) => value.trim() !== "" && Number.isFinite(Number(value))) &&
            Number(axleDraft.frontX) >= 0 && Number(axleDraft.rearX) > Number(axleDraft.frontX) &&
            displayLengthToMm(Number(axleDraft.rearX), measurement) <= profile.innerMm.l &&
            Number(axleDraft.frontBase) >= 0 && Number(axleDraft.rearBase) >= 0 &&
            Number(axleDraft.frontLimit) > 0 && Number(axleDraft.rearLimit) > 0 &&
            Number(axleDraft.frontBase) <= Number(axleDraft.frontLimit) && Number(axleDraft.rearBase) <= Number(axleDraft.rearLimit);
          return <button type="button" className="btn btn-ghost w-fit" disabled={!valid} onClick={() => setPlan({ equipmentOverrides: { ...ov, axleModel: {
            frontXMm: displayLengthToMm(Number(axleDraft.frontX), measurement), rearXMm: displayLengthToMm(Number(axleDraft.rearX), measurement),
            frontBaseLoadG: displayWeightToG(Number(axleDraft.frontBase), measurement), rearBaseLoadG: displayWeightToG(Number(axleDraft.rearBase), measurement),
            frontLimitG: displayWeightToG(Number(axleDraft.frontLimit), measurement), rearLimitG: displayWeightToG(Number(axleDraft.rearLimit), measurement),
          } } })}>{t("equipment.saveAxleModel")}</button>;
        })()}
      </div>
      {invalidAxle ? <p className="text-sm text-amber-800" role="alert">{t("equipment.invalidOverride")}</p> : null}

      {showWheelArches ? (
        <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2"><h4 className="font-semibold text-sm">{t("equipment.wheelArches")}</h4>{ov.wheelArch ? <button type="button" className="btn btn-ghost" onClick={() => setPlan({ equipmentOverrides: { ...ov, wheelArch: undefined } })}>{t("equipment.clear")}</button> : null}</div>
        <ButtonGroup title={t("equipment.wheelArches")}>
          <input type="number" min="0" aria-label={t("equipment.startX")} placeholder={t("equipment.startX")} className="w-36" value={ov.wheelArch ? ov.wheelArch.startXMm / 10 : ""} onChange={(e) => setWheelArch("startXMm", e.target.value)} />
          <input type="number" min="0" aria-label={t("equipment.archLength")} placeholder={t("equipment.archLength")} className="w-40" value={ov.wheelArch ? ov.wheelArch.lengthMm / 10 : ""} onChange={(e) => setWheelArch("lengthMm", e.target.value)} />
          <input type="number" min="0" aria-label={t("equipment.archIntrusion")} placeholder={t("equipment.archIntrusion")} className="w-40" value={ov.wheelArch ? ov.wheelArch.intrusionPerSideMm / 10 : ""} onChange={(e) => setWheelArch("intrusionPerSideMm", e.target.value)} />
          <input type="number" min="0" aria-label={t("equipment.archHeight")} placeholder={t("equipment.archHeight")} className="w-36" value={ov.wheelArch ? ov.wheelArch.heightMm / 10 : ""} onChange={(e) => setWheelArch("heightMm", e.target.value)} />
        </ButtonGroup>
        {invalidArch ? <p className="text-sm text-amber-800" role="alert">{t("equipment.archExceedsSpace")}</p> : null}
        </div>
      ) : (
        <p className="text-sm text-slate-500">{t("equipment.wheelArchesNA")} ({profile.shortCode})</p>
      )}

      <ObstacleList
        t={t}
        obstacles={ov.obstacles}
        onChange={(id, field, raw) => setPlan({ equipmentOverrides: { ...ov, obstacles: ov.obstacles.map((obstacle) => obstacle.id === id ? { ...obstacle, [field]: Math.max(0, Math.round((Number(raw) || 0) * 10)) } : obstacle) } })}
        onAdd={() =>
          setPlan({
            equipmentOverrides: {
              ...ov,
              obstacles: [
                ...ov.obstacles,
                {
                  id: newLineId(),
                  xMm: 0,
                  yMm: 0,
                  zMm: 0,
                  lengthMm: 500,
                  widthMm: 500,
                  heightMm: 500,
                },
              ],
            },
          })
        }
        onRemove={(id) =>
          setPlan({
            equipmentOverrides: {
              ...ov,
              obstacles: ov.obstacles.filter((o) => o.id !== id),
            },
          })
        }
      />
      {invalidObstacle ? <p className="text-sm text-amber-800" role="alert">{t("equipment.obstacleExceedsSpace")}</p> : null}
      {active ? <button type="button" className="btn btn-ghost w-fit" onClick={() => setPlan({ equipmentOverrides: { doorClearWidthMm: undefined, doorClearHeightMm: undefined, wheelArch: undefined, axleModel: undefined, obstacles: [] } })}>{t("equipment.clearAll")}</button> : null}

      <span className="rounded-full bg-slate-200 px-3 py-1 text-sm inline-block w-fit">
        {active ? t("equipment.active") : t("equipment.noneActive")}
      </span>
    </div>
  );
}

function ButtonGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="font-semibold text-sm mb-1">{title}</h4>
      <div className="flex gap-2 flex-wrap">{children}</div>
    </div>
  );
}

function ObstacleList({
  t,
  obstacles,
  onChange,
  onAdd,
  onRemove,
}: {
  t: (key: MessageKey) => string;
  obstacles: Array<{ id: string; xMm: number; yMm: number; zMm: number; lengthMm: number; widthMm: number; heightMm: number }>;
  onChange: (id: string, field: "xMm" | "yMm" | "zMm" | "lengthMm" | "widthMm" | "heightMm", raw: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div>
      <ObstacleListHeader t={t} onAdd={onAdd} />
      <ul className="mt-2 text-sm">
        {obstacles.map((o) => (
          <li key={o.id} className="border-b border-slate-200 py-2">
            <strong>{t("equipment.obstacle")} · {o.id}</strong>
            <button type="button" onClick={() => onRemove(o.id)}>{t("equipment.remove")}</button>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2 py-2">
              {([["xMm", "equipment.x"], ["yMm", "equipment.y"], ["zMm", "equipment.z"], ["lengthMm", "equipment.length"], ["widthMm", "equipment.width"], ["heightMm", "equipment.height"]] as const).map(([field, label]) => (
                <label key={field}>{t(label)}<input className="block w-full" type="number" min="0" value={o[field] / 10} onChange={(e) => onChange(o.id, field, e.target.value)} /></label>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ObstacleListHeader({ t, onAdd }: { t: (key: MessageKey) => string; onAdd: () => void }) {
  return (
    <div className="flex justify-between items-center">
      <h4 className="font-semibold text-sm">{t("equipment.obstacles")}</h4>
      <button type="button" className="btn btn-primary" onClick={onAdd}>
        {t("equipment.addObstacle")}
      </button>
    </div>
  );
}
