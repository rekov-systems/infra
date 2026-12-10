"use client";

import Link from "next/link";
import { useLocale } from "@/components/shell/locale";

const links = [
  ["/cbm-calculator", "nav.calculator"], ["/planner", "nav.planner"],
  ["/freight-class", "nav.class"], ["/pallet", "nav.pallet"],
  ["/co2", "nav.co2"], ["/fba", "nav.fba"], ["/transport", "nav.quotes"],
  ["/guides", "nav.guides"], ["/tools/freight-density", "tool.density"],
  ["/tools/chargeable-weight", "tool.chargeable"], ["/tools/freight-cost", "tool.freightCost"],
  ["/tools/stowage-factor", "tool.stowage"], ["/tools/boxes-fit", "tool.boxes-fit.title"],
  ["/tools/container-count", "tool.container-count.title"], ["/tools/cbm-converter", "tool.cbm-converter.title"],
  ["/tools/volume-converter", "tool.volume-converter.title"], ["/tools/inches-decimal", "tool.inches-decimal.title"],
  ["/tools/warehouse-capacity", "tool.warehouse-capacity.title"],
  ["/tools/pallet-container", "tool.pallet-container.title"],
  ["/tools/warehouse-storage-cost", "tool.warehouse-storage-cost.title"],
  ["/tools/pallet-storage-cost", "tool.pallet-storage-cost.title"],
] as const;

export default function ToolsPage() {
  const { t } = useLocale();
  return <main>
    <p className="eyebrow">REKOV</p>
    <h1 className="page-title">{t("nav.tools")}</h1>
    <p className="lead">{t("planner.intro")}</p>
    <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {links.map(([href, key]) => <Link key={href} href={href} className="card group p-5 transition hover:-translate-y-0.5 hover:shadow-lg">
        <h2 className="text-lg font-semibold group-hover:text-cyan-800">{t(key)}</h2>
        <span className="mt-3 inline-block text-sm text-cyan-800">{t("btn.calculate")} →</span>
      </Link>)}
    </div>
  </main>;
}
