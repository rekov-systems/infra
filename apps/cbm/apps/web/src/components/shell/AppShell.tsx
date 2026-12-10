"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LOCALES, LocaleProvider, useLocale } from "./locale";
import { FreeAdPlacements } from "@/components/ads/Adsterra";

const PRIMARY_LINKS = [
  { href: "/cbm-calculator", key: "nav.calculator" },
  { href: "/planner", key: "nav.planner" },
  { href: "/freight-class", key: "nav.class" },
  { href: "/pallet", key: "nav.pallet" },
  { href: "/co2", key: "nav.co2" },
  { href: "/fba", key: "nav.fba" },
  { href: "/dashboard", key: "nav.dashboard" },
  { href: "/transport", key: "nav.quotes" },
  { href: "/guides", key: "nav.guides" },
];

const MENUS = [
  {
    id: "tools",
    label: "nav.tools",
    items: [
      { href: "/tools", key: "nav.allTools" },
      { href: "/tools/freight-density", key: "tool.density" },
      { href: "/tools/chargeable-weight", key: "tool.chargeable" },
      { href: "/tools/freight-cost", key: "tool.freightCost" },
      { href: "/tools/stowage-factor", key: "tool.stowage" },
      { href: "/tools/boxes-fit", key: "tool.boxes-fit.title" },
      { href: "/tools/container-count", key: "tool.container-count.title" },
      { href: "/tools/cbm-converter", key: "tool.cbm-converter.title" },
      { href: "/tools/volume-converter", key: "tool.volume-converter.title" },
      { href: "/tools/inches-decimal", key: "tool.inches-decimal.title" },
      { href: "/tools/warehouse-capacity", key: "tool.warehouse-capacity.title" },
      { href: "/tools/pallet-container", key: "tool.pallet-container.title" },
      { href: "/tools/warehouse-storage-cost", key: "tool.warehouse-storage-cost.title" },
      { href: "/tools/pallet-storage-cost", key: "tool.pallet-storage-cost.title" },
    ],
  },
  {
    id: "company",
    label: "info.product",
    items: [
      { href: "/about-us", key: "info.about" },
      { href: "/logistics", key: "info.logistics" },
      { href: "/pricing", key: "info.pricing" },
      { href: "/contact", key: "info.contact" },
      { href: "/disclaimer", key: "info.disclaimer" },
      { href: "/languages", key: "info.languages" },
      { href: "/articles", key: "article.archiveEyebrow" },
    ],
  },
];

function Bar() {
  const path = usePathname();
  const { locale, setLocale, t, td  } = useLocale();

  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="CBM by Rekov">
        <span className="brand-mark">cbm.</span><span className="brand-by">by Rekov</span>
      </Link>
      <nav className="top-nav" aria-label={t("nav.primary")}>
        {PRIMARY_LINKS.map((item) => {
          const active = path === item.href || path.startsWith(`${item.href}/`);
          return <Link key={item.href} href={item.href} className={active ? "nav-link primary-nav-link is-active" : "nav-link primary-nav-link"} aria-current={active ? "page" : undefined}>{td(item.key)}</Link>;
        })}
        {MENUS.map((group) => {
          const groupActive = group.items.some(({ href }) => path === href || path.startsWith(`${href}/`));
          return <details key={group.id} className="nav-menu">
            <summary className={groupActive ? "nav-menu-trigger is-active" : "nav-menu-trigger"}>{td(group.label)}</summary>
            <div className="nav-menu-panel">
            {group.items.map((item) => {
              const active =
                path === item.href || path.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={active ? "nav-link is-active" : "nav-link"}
                  aria-current={active ? "page" : undefined}
                >
                  {td(item.key)}
                </Link>
              );
            })}
            </div>
          </details>;
        })}
      </nav>
      <select
        className="lang"
        aria-label={t("nav.language")}
        value={locale}
        onChange={(e) => setLocale(e.target.value)}
      >
        {LOCALES.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </header>
  );
}

export function AppShell({ children, initialLocale }: { children: React.ReactNode; initialLocale: string }) {
  return (
    <LocaleProvider initialLocale={initialLocale}>
      <div className="app-shell">
        <Bar />
        <div className="app-main">{children}</div>
        <FreeAdPlacements />
      </div>
    </LocaleProvider>
  );
}
