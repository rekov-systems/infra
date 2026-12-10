"use client";

import Link from "next/link";
import type { EquipmentProfile } from "@cbm/domain";
import { profileUsableVolumeM3 } from "@cbm/catalog";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";

export function EquipmentGuideContent({ profile }: { profile: EquipmentProfile }) {
  const { t, locale } = useLocale();
  const geometricM3 = profile.innerMm.l * profile.innerMm.w * profile.innerMm.h / 1e9;
  const usableM3 = profile.usableVolumeM3Official;
  const dimensions = [profile.innerMm.l, profile.innerMm.w, profile.innerMm.h]
    .map((value) => `${formatNumber(locale, value / 1000, 2)} m`)
    .join(" × ");

  return <main className="mx-auto max-w-4xl">
    <p className="eyebrow">{t("nav.guides")} · {t(`planner.group.${profile.category === "custom" ? "other" : profile.category}`)}</p>
    <h1 className="page-title">{profile.shortCode}</h1>
    <p className="lead">{t("guide.profile.intro")}</p>
    <section className="mt-6 grid gap-3 sm:grid-cols-2">
      <article className="card p-5"><h2 className="font-semibold">{t("guide.profile.dimensions")}</h2><p className="mt-2 text-lg">{dimensions}</p><p className="mt-1 text-sm text-slate-500">{t("guide.profile.dimensionOrder")}</p></article>
      <article className="card p-5"><h2 className="font-semibold">{t("guide.profile.geometricVolume")}</h2><p className="mt-2 text-lg">{formatNumber(locale, geometricM3, 2)} m³</p></article>
      <article className="card p-5"><h2 className="font-semibold">{t("guide.profile.payload")}</h2><p className="mt-2 text-lg">{formatNumber(locale, profile.payloadG / 1000, 0)} kg</p><p className="mt-1 text-sm text-slate-500">{t("guide.profile.payloadNote")}</p></article>
      {usableM3 != null ? <article className="card p-5"><h2 className="font-semibold">{t("guide.profile.usableVolume")}</h2><p className="mt-2 text-lg">{formatNumber(locale, profileUsableVolumeM3(profile), 2)} m³</p></article> : null}
      {profile.doorMm ? <article className="card p-5"><h2 className="font-semibold">{t("guide.profile.door")}</h2><p className="mt-2 text-lg">{formatNumber(locale, profile.doorMm.clearW / 1000, 2)} × {formatNumber(locale, profile.doorMm.clearH / 1000, 2)} m</p></article> : null}
    </section>
    <p className="card mt-4 p-5 text-sm text-slate-600">{t("guide.profile.caveat")}</p>
    <section className="card mt-6 p-5">
      <h2 className="font-semibold">{t("guide.nextSteps")}</h2>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link className="btn btn-primary" href={`/planner?equipment=${encodeURIComponent(profile.id)}`}>{t("guide.profile.planWithEquipment")}</Link>
        <Link className="btn btn-ghost" href="/cbm-calculator">{t("guide.openCalculator")}</Link>
      </div>
    </section>
    <Link className="mt-6 inline-block text-sm text-cyan-800 underline" href="/guides">← {t("guide.back")}</Link>
  </main>;
}
