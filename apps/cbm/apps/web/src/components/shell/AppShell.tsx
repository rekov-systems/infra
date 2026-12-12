"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LOCALES, LocaleProvider, useLocale } from "./locale";
import { FreeAdPlacements } from "@/components/ads/Adsterra";

const APP_LINKS = [
  { href: "/planner", key: "nav.planner" },
  { href: "/dashboard", key: "nav.dashboard" },
  { href: "/transport", key: "nav.quotes" },
];

const TOOL_LINKS = [
  { href: "/cbm-calculator", key: "nav.calculator" },
  { href: "/pallet", key: "nav.pallet" },
  { href: "/freight-class", key: "nav.class" },
  { href: "/co2", key: "nav.co2" },
  { href: "/fba", key: "nav.fba" },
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
];

type AccessState = "checking" | "anonymous" | "guest" | "account";

function activeLink(path: string, href: string) {
  return path === href || path.startsWith(`${href}/`);
}

function LanguagePicker() {
  const { locale, setLocale, t } = useLocale();
  return <select className="lang" aria-label={t("nav.language")} value={locale} onChange={(event) => setLocale(event.target.value)}>
    {LOCALES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
  </select>;
}

function Brand({ href = "/" }: { href?: string }) {
  return <Link href={href} className="brand" aria-label="CBM by Rekov"><span className="brand-mark">cbm.</span><span className="brand-by">by Rekov</span></Link>;
}

function MarketingLinks({ mobile = false }: { mobile?: boolean }) {
  const { t, td, locale } = useLocale();
  const links = <>
    <Link href="/#workflow" className="nav-link primary-nav-link">{locale.startsWith("es") ? "Producto" : "Product"}</Link>
    <Link href="/guides" className="nav-link primary-nav-link">{td("nav.guides")}</Link>
    <Link href="/pricing" className="nav-link primary-nav-link">{td("info.pricing")}</Link>
    <Link href="/login" className="nav-link primary-nav-link marketing-signin">{t("account.login")}</Link>
    <Link href="/login?next=%2Fplanner" className="nav-link primary-nav-link marketing-free">{t("home.ctaFree")}</Link>
  </>;
  if (!mobile) return <nav className="top-nav desktop-nav marketing-nav" aria-label={t("nav.primary")}>{links}</nav>;
  return <details className="mobile-nav">
    <summary className="nav-toggle" aria-label={t("nav.primary")}><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg></summary>
    <nav className="top-nav mobile-nav-panel" aria-label={t("nav.primary")}>{links}</nav>
  </details>;
}

function AppLinks({ mobile = false, accessState }: { mobile?: boolean; accessState: AccessState }) {
  const path = usePathname();
  const { td, t } = useLocale();
  const links = <>
    {APP_LINKS.map(({ href, key }) => {
      const current = activeLink(path, href);
      return <Link key={href} href={href} className={current ? "nav-link primary-nav-link is-active" : "nav-link primary-nav-link"} aria-current={current ? "page" : undefined}>{td(key)}</Link>;
    })}
    <details className="nav-menu">
      <summary className={TOOL_LINKS.some(({ href }) => activeLink(path, href)) ? "nav-menu-trigger is-active" : "nav-menu-trigger"}>{td("nav.tools")}</summary>
      <div className="nav-menu-panel">{TOOL_LINKS.map(({ href, key }) => <Link key={href} href={href} className={activeLink(path, href) ? "nav-link is-active" : "nav-link"}>{td(key)}</Link>)}</div>
    </details>
    <Link href="/account" className={path === "/account" ? "nav-link primary-nav-link is-active" : "nav-link primary-nav-link"} aria-current={path === "/account" ? "page" : undefined}>{td("account.title")}</Link>
  </>;
  if (!mobile) return <nav className="top-nav desktop-nav app-nav" aria-label={t("nav.primary")}>{links}</nav>;
  return <details className="mobile-nav" key={path}>
    <summary className="nav-toggle" aria-label={t("nav.primary")}><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg></summary>
    <nav className="top-nav mobile-nav-panel" aria-label={t("nav.primary")}>{links}</nav>
  </details>;
}

function Header({ accessState }: { accessState: AccessState }) {
  const path = usePathname();
  const { t } = useLocale();
  const accessPage = path === "/login" || path === "/register";
  const applicationRoute = isApplicationRoute(path) || ((accessState === "account" || accessState === "guest") && path === "/account");
  if (accessPage) return <header className="topbar access-topbar">
    <Brand />
    <LanguagePicker />
  </header>;

  if (applicationRoute) return <header className="topbar app-topbar">
    <Brand href="/dashboard" />
    <AppLinks accessState={accessState} />
    <LanguagePicker />
    <AppLinks mobile accessState={accessState} />
  </header>;

  return <header className="topbar marketing-topbar">
    <Brand />
    <MarketingLinks />
    <LanguagePicker />
    <MarketingLinks mobile />
  </header>;
}

const PRODUCT_ROUTES = ["/cbm-calculator", "/planner", "/freight-class", "/pallet", "/co2", "/fba", "/dashboard", "/transport", "/tools", "/desktop"];

function isApplicationRoute(path: string) {
  if (path === "/planner/share" || path.startsWith("/planner/share/")) return false;
  return path === "/account" || PRODUCT_ROUTES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function ShellContent({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [accessState, setAccessState] = useState<AccessState>(() => isApplicationRoute(path) ? "guest" : "anonymous");

  useEffect(() => {
    let live = true;
    const refresh = () => {
      void fetch("/api/auth", { cache: "no-store" }).then((response) => response.json()).then((result: { user?: unknown; guestActive?: boolean }) => {
        if (!live) return;
        setAccessState(result.user ? "account" : result.guestActive ? "guest" : "anonymous");
      }).catch(() => { if (live) setAccessState("anonymous"); });
    };
    refresh();
    window.addEventListener("cbm:auth-change", refresh);
    window.addEventListener("cbm:guest-session", refresh);
    window.addEventListener("cbm:billing-change", refresh);
    return () => { live = false; window.removeEventListener("cbm:auth-change", refresh); window.removeEventListener("cbm:guest-session", refresh); window.removeEventListener("cbm:billing-change", refresh); };
  }, []);

  const applicationRoute = isApplicationRoute(path);
  return <div className="app-shell">
    <Header accessState={accessState} />
    {applicationRoute ? <FreeAdPlacements placement="top" /> : null}
    <div className="app-main">{children}</div>
    {applicationRoute ? <FreeAdPlacements /> : null}
  </div>;
}

export function AppShell({ children, initialLocale }: { children: React.ReactNode; initialLocale: string }) {
  return <LocaleProvider initialLocale={initialLocale}><ShellContent>{children}</ShellContent></LocaleProvider>;
}
