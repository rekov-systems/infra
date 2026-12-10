"use client";

import Link from "next/link";
import guides from "@/content/guides.json";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { EQUIPMENT_PROFILES } from "@cbm/catalog";

export default function GuidesPage() {
  const { t, td, locale  } = useLocale();
  return <main>
    <p className="eyebrow">REKOV</p>
    <h1 className="page-title">{t("guide.indexTitle")}</h1>
    <p className="lead">{t("guide.indexIntro")}</p>
    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {guides.map(({ slug }) => <Link key={slug} href={`/guides/${slug}`} className="card group p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
        <h2 className="text-lg font-semibold group-hover:text-cyan-800">{td(`guide.${slug}.title`)}</h2>
        <p className="mt-2 text-sm text-slate-600">{td(`guide.${slug}.body`)}</p>
        <span className="mt-4 inline-block text-sm text-cyan-800">{t("guide.openGuide")} →</span>
      </Link>)}
    </div>
    <section className="mt-10">
      <h2 className="text-xl font-bold">{t("guide.equipmentProfilesTitle")}</h2>
      <p className="mt-2 text-sm text-slate-600">{t("guide.equipmentProfilesIntro")}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {EQUIPMENT_PROFILES.map((profile) => <Link key={profile.id} href={`/guides/equipment/${encodeURIComponent(profile.id)}`} className="card group p-4 transition hover:-translate-y-0.5 hover:shadow-lg">
          <span className="text-xs font-semibold uppercase tracking-wide text-cyan-700">{t(`planner.group.${profile.category === "custom" ? "other" : profile.category}`)}</span>
          <h3 className="mt-1 font-semibold group-hover:text-cyan-800">{profile.shortCode}</h3>
          <p className="mt-1 text-sm text-slate-600">{formatNumber(locale, profile.innerMm.l / 1000, 2)} × {formatNumber(locale, profile.innerMm.w / 1000, 2)} × {formatNumber(locale, profile.innerMm.h / 1000, 2)} m</p>
          <span className="mt-2 inline-block text-sm text-cyan-800">{t("guide.profile.readMore")} →</span>
        </Link>)}
      </div>
    </section>
  </main>;
}
