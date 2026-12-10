"use client";

import { usePlannerStore } from "@/stores/planner-store";
import { useLocale } from "@/components/shell/locale";
import Link from "next/link";
import { EQUIPMENT_PROFILES } from "@cbm/catalog";

const GROUPS = [
  { key: "sea", labelKey: "planner.group.sea" },
  { key: "road", labelKey: "planner.group.road" },
  { key: "air", labelKey: "planner.group.air" },
  { key: "rail", labelKey: "planner.group.rail" },
  { key: "custom", labelKey: "planner.group.other" },
] as const;

export function LoadSpaceSelector() {
  const { t } = useLocale();
  const loadSpace = usePlannerStore((s) => s.loadSpace);
  const setLoadSpace = usePlannerStore((s) => s.setLoadSpace);
  const value = loadSpace.mode === "manual_profile" ? loadSpace.profileId : loadSpace.mode;
  const selectedProfile = EQUIPMENT_PROFILES.find((profile) => profile.id === value);

  return (
    <div className="space-y-1">
    <select
      value={value}
      onChange={(e) => {
        const next = e.target.value;
        if (next === "best_fit_sea") {
          setLoadSpace({ mode: "best_fit_sea" });
          return;
        }
        if (next === "custom") {
          setLoadSpace({
            mode: "custom",
            innerMm: { l: 5890, w: 2350, h: 2390 },
            payloadG: 28_200_000,
          });
          return;
        }
        setLoadSpace({ mode: "manual_profile", profileId: next });
      }}
    >
      <option value="best_fit_sea">{t("planner.bestFitSea")}</option>
      {GROUPS.map((group) => {
        const items = EQUIPMENT_PROFILES.filter((p) => p.category === group.key);
        if (!items.length) return null;
        return (
          <optgroup key={group.key} label={t(group.labelKey)}>
            {items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.shortCode} · {p.innerMm.l / 10}×{p.innerMm.w / 10}×{p.innerMm.h / 10} cm
              </option>
            ))}
          </optgroup>
        );
      })}
      <option value="custom">{t("planner.custom")}</option>
    </select>
    {selectedProfile ? <Link className="text-xs text-cyan-800 underline" href={`/guides/equipment/${encodeURIComponent(selectedProfile.id)}`}>{t("guide.profile.readMore")}</Link> : null}
    </div>
  );
}
