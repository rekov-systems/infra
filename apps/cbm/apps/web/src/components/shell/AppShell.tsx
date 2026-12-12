"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LOCALES, LocaleProvider, useLocale } from "./locale";
import { FreeAdPlacements } from "@/components/ads/Adsterra";

const PRIMARY_LINKS = [
  { href: "/planner", key: "nav.planner" },
  { href: "/guides", key: "nav.guides" },
  { href: "/transport", key: "nav.quotes" },
  { href: "/dashboard", key: "nav.dashboard" },
];

const MENUS = [
  {
    id: "tools",
    label: "nav.tools",
    items: [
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
    ],
  },
];

type AccessState = "checking" | "anonymous" | "guest" | "account";

function Bar({ accessState }: { accessState: AccessState }) {
  const path = usePathname();
  const { locale, setLocale, t, td  } = useLocale();
  const hasWorkspaceSession = accessState === "guest" || accessState === "account";
  const applicationRoute = isApplicationRoute(path) || (hasWorkspaceSession && path === "/account");
  const marketingOnly = !applicationRoute;
  const navigationReady = accessState !== "checking";
  const appLinks = accessState === "checking" ? [] : hasWorkspaceSession ? PRIMARY_LINKS : PRIMARY_LINKS.map((item) => item.href === "/dashboard" ? { ...item, key: "account.login" } : item);
  const menus = accessState === "checking" ? [] : hasWorkspaceSession ? MENUS : [];
  const navigationLinks = () => <>
    {navigationReady && (marketingOnly ? [
      { href: "/pricing", key: "info.pricing" },
      { href: "/account", key: accessState === "account" ? "account.title" : "account.login" },
    ] : appLinks).map((item) => {
      const active = path === item.href || path.startsWith(`${item.href}/`);
      return <Link key={item.href} href={item.href} className={active ? "nav-link primary-nav-link is-active" : "nav-link primary-nav-link"} aria-current={active ? "page" : undefined}>{td(item.key)}</Link>;
    })}
    {navigationReady && !marketingOnly && menus.map((group) => {
      const groupActive = group.items.some(({ href }) => path === href || path.startsWith(`${href}/`));
      return <details key={group.id} className="nav-menu">
        <summary className={groupActive ? "nav-menu-trigger is-active" : "nav-menu-trigger"}>{td(group.label)}</summary>
        <div className="nav-menu-panel">
          {group.items.map((item) => {
            const active = path === item.href || path.startsWith(`${item.href}/`);
            return <Link key={item.href} href={item.href} className={active ? "nav-link is-active" : "nav-link"} aria-current={active ? "page" : undefined}>{td(item.key)}</Link>;
          })}
        </div>
      </details>;
    })}
    {navigationReady && !marketingOnly ? <Link href="/account" className={path === "/account" ? "nav-link primary-nav-link is-active" : "nav-link primary-nav-link"} aria-current={path === "/account" ? "page" : undefined}>{td(hasWorkspaceSession ? "account.title" : "account.login")}</Link> : null}
  </>;

  return (
    <header className="topbar">
      <Link href={hasWorkspaceSession ? "/dashboard" : "/"} className="brand" aria-label="CBM by Rekov">
        <span className="brand-mark">cbm.</span><span className="brand-by">by Rekov</span>
      </Link>
      <details className="mobile-nav" key={path}>
        <summary className="nav-toggle" aria-label={t("nav.primary")}><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg></summary>
        <nav id="primary-navigation-mobile" className="top-nav mobile-nav-panel" aria-label={t("nav.primary")} aria-busy={!navigationReady}>{navigationLinks()}</nav>
      </details>
      <nav id="primary-navigation-desktop" className="top-nav desktop-nav" aria-label={t("nav.primary")} aria-busy={!navigationReady}>{navigationLinks()}</nav>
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

const PRODUCT_ROUTES = ["/cbm-calculator", "/planner", "/freight-class", "/pallet", "/co2", "/fba", "/dashboard", "/transport", "/tools", "/desktop", "/guides"];

function isApplicationRoute(path: string) {
  if (path === "/planner/share" || path.startsWith("/planner/share/")) return false;
  return PRODUCT_ROUTES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function ShellContent({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // Middleware only serves workspace routes to a valid guest or account
  // session, and both states share the same workspace navigation. Public
  // marketing routes have no workspace session, so render their navigation
  // immediately. Account, pricing and share routes need the actual session
  // before choosing a shell to avoid flashing the wrong navigation.
  const [accessState, setAccessState] = useState<AccessState>(() => {
    if (isApplicationRoute(path)) return "guest";
    if (path === "/account" || path === "/pricing" || path === "/disclaimer" || path.startsWith("/legal") || path.startsWith("/planner/share")) return "checking";
    return "anonymous";
  });

  useEffect(() => {
    let live = true;
    const refresh = () => {
      void fetch("/api/auth", { cache: "no-store" }).then((response) => response.json()).then((result: { user?: unknown; guestActive?: boolean }) => {
      if (!live) return;
      setAccessState(result.user ? "account" : result.guestActive ? "guest" : "anonymous");
      }).catch(() => { if (live) setAccessState("anonymous"); });
    };
    refresh();
    const onAuthChange = () => refresh();
    window.addEventListener("cbm:auth-change", onAuthChange);
    window.addEventListener("cbm:guest-session", onAuthChange);
    window.addEventListener("cbm:billing-change", onAuthChange);
    return () => { live = false; window.removeEventListener("cbm:auth-change", onAuthChange); window.removeEventListener("cbm:guest-session", onAuthChange); window.removeEventListener("cbm:billing-change", onAuthChange); };
  }, []);

  const applicationRoute = isApplicationRoute(path) || ((accessState === "account" || accessState === "guest") && path === "/account");

  return <div className="app-shell">
    <Bar accessState={accessState} />
    {applicationRoute ? <FreeAdPlacements placement="top" /> : null}
    <div className="app-main">{children}</div>
    {applicationRoute ? <FreeAdPlacements /> : null}
  </div>;
}

export function AppShell({ children, initialLocale }: { children: React.ReactNode; initialLocale: string }) {
  return (
    <LocaleProvider initialLocale={initialLocale}>
      <ShellContent>{children}</ShellContent>
    </LocaleProvider>
  );
}
