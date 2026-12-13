"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };
type Account = { id: string; email: string };
type Access = { plan: string; webProActive: boolean; desktopInstallations: number; adsEnabled: boolean };

export default function PricingClient() {
  const { locale, t } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [guestActive, setGuestActive] = useState(false);
  const [units, setUnits] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setProductsLoading(true);
    const returnedFromCheckout = new URLSearchParams(window.location.search).get("checkout") === "returned";
    const returnedOrderRef = new URLSearchParams(window.location.search).get("order") ?? "";
    if (returnedFromCheckout) setNotice(es ? "Estamos confirmando tu pago…" : "Confirming your payment…");
    fetch("/api/billing/products", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("PRODUCT_CATALOG_UNAVAILABLE");
      return response.json() as Promise<{ products?: Product[] }>;
    }).then((data) => {
      if (Array.isArray(data.products)) setProducts(data.products);
    }).catch(() => undefined).finally(() => setProductsLoading(false));
    fetch("/api/auth", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { configured?: boolean; user?: Account | null; guestActive?: boolean };
      setAccount(data.user ?? null);
      setGuestActive(data.guestActive === true);
      if (data.user) {
        if (returnedFromCheckout && returnedOrderRef) {
          window.location.replace(`/account?checkout=returned&order=${encodeURIComponent(returnedOrderRef)}`);
          return;
        }
        const accessResponse = await fetch("/api/billing/access", { cache: "no-store" });
        if (accessResponse.ok) setAccess(await accessResponse.json() as Access);
      } else if (returnedFromCheckout) {
        setNotice(es ? "Inicia sesión con la cuenta usada en la compra para ver tu plan." : "Sign in with the account used for your purchase to see your plan.");
      }
    }).catch(() => setAccount(null));
  }, [es]);

  const webProduct = useMemo(() => products.find((item) => item.billingType === "recurring"), [products]);
  const desktopProduct = useMemo(() => products.find((item) => item.billingType === "onetime"), [products]);
  const money = (product: Product, count = 1) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product.currency, maximumFractionDigits: 2 }).format(product.price * count / 100);
  const displayPrice = (product: Product | undefined, fallbackCents: number, count = 1) => product ? money(product, count) : new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(fallbackCents * count / 100);

  async function checkout(product: Product, count = 1) {
    if (!account) {
      setNotice(es ? "Inicia sesión para continuar." : "Sign in to continue.");
      return;
    }
    const purchaseEmail = account.email;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: product.id, email: purchaseEmail, units: count }) });
      const data = await response.json();
      if (!response.ok || typeof data.checkoutUrl !== "string") throw new Error();
      window.location.assign(data.checkoutUrl);
    } catch {
      setNotice(es ? "No se pudo iniciar el checkout. Inténtalo otra vez." : "Checkout could not be started. Please try again.");
      setBusy(false);
    }
  }

  async function manageSubscription() {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const data = await response.json() as { portalUrl?: string };
      if (!response.ok || !data.portalUrl) throw new Error();
      window.location.assign(data.portalUrl);
    } catch {
      setBusy(false);
      setNotice(es ? "No se pudo abrir la administración de tu plan." : "Could not open plan management.");
    }
  }

  return <main className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8">
    <header className="grid gap-8 border-b border-slate-200 pb-10 md:grid-cols-[1fr_auto] md:items-end">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">CBM by Rekov <span className="mx-2 text-slate-300">/</span> {es ? "Planes" : "Plans"}</p>
        <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">{es ? "Planes y precios." : "Plans and pricing."}</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">{account ? (es ? "Consulta lo que tienes activo y cambia de plan cuando lo necesites." : "See your current access and change plans whenever you need.") : guestActive ? (es ? "Estás usando Web Free. Elige un plan cuando necesites más capacidad." : "You are using Web Free. Choose a plan when you need more capacity.") : (es ? "Prueba CBM gratis, sin registrarte. Elige un plan cuando quieras más." : "Try CBM free, no account needed. Choose a plan when you need more.")}</p>
      </div>
      {account || guestActive ? <Link href={account ? "/account" : "/dashboard"} className="inline-flex w-fit items-center border-b border-slate-400 pb-1 text-sm font-medium text-slate-800 hover:border-emerald-600 hover:text-emerald-800">{account ? (es ? "Mi cuenta" : "My account") : (es ? "Volver a CBM" : "Back to CBM")}</Link> : null}
    </header>

    <section aria-label={es ? "Planes disponibles" : "Available plans"} className="mt-9 grid gap-px overflow-hidden border border-slate-200 bg-slate-200 md:grid-cols-3">
      <article className="flex min-h-[390px] flex-col bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{es ? "Para empezar" : "For getting started"}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Free</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Para revisar un envío ocasional: calcula volúmenes y prueba una planificación antes de coordinar el cargue." : "For occasional shipments: calculate volume and try a load plan before dispatch."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">$0 <span className="text-sm font-normal text-slate-500">/{es ? "siempre" : "forever"}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Calculadoras sin límite" : "Unlimited calculators"}</li><li>{es ? "Planificación: hasta 5 al día" : "Planning: up to 5 per day"}</li><li>{es ? "Optimización avanzada: 1 al día" : "Advanced optimization: 1 per day"}</li><li>{es ? "Planes guardados en este navegador" : "Plans saved in this browser"}</li><li>{es ? "Anuncios incluidos" : "Ads included"}</li>
        </ul>
        {account ? <Link href="/planner" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{access?.webProActive ? (es ? "Plan actual" : "Current plan") : (es ? "Abrir Web Free" : "Open Web Free")}</Link> : guestActive ? <Link href="/planner" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{es ? "Abrir Web Free" : "Open Web Free"}</Link> : <Link href="/login?next=%2Fplanner" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{t("home.ctaFree")}</Link>}
      </article>

      <article className="flex min-h-[390px] flex-col bg-[#f7f9f6] p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">{es ? "Web · renovación mensual" : "Web · monthly renewal"}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Pro</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Para quienes planifican envíos recurrentes y necesitan guardar y retomar proyectos desde la web." : "For teams planning recurring shipments that need to save and resume projects on the web."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">{displayPrice(webProduct, 1499)} <span className="text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Sin anuncios" : "No ads"}</li><li>{es ? "Hasta 200 proyectos sincronizados" : "Up to 200 synced projects"}</li><li>{es ? "Planificación y optimización sin límite diario" : "No daily planning or optimization limit"}</li>
        </ul>
        {webProduct ? (access?.webProActive ? <button type="button" disabled={busy} onClick={() => void manageSubscription()} className="mt-auto w-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-900 transition hover:border-slate-900">{es ? "Administrar plan" : "Manage plan"}</button> : account ? <button type="button" disabled={busy} onClick={() => void checkout(webProduct)} className="mt-auto w-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Un momento…" : "Please wait…") : (es ? "Elegir Web Pro" : "Choose Web Pro")}</button> : <Link href="/login?buy=web_pro" className="mt-auto block w-full bg-slate-950 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-800">{es ? "Elegir Web Pro" : "Choose Web Pro"}</Link>) : productsLoading ? <p role="status" className="mt-auto pt-6 text-sm text-slate-500">{es ? "Consultando el plan…" : "Checking plan…"}</p> : <p role="alert" className="mt-auto pt-6 text-sm text-amber-700">{es ? "No se pudo cargar este plan." : "This plan could not be loaded."}</p>}
      </article>

      <article className="flex min-h-[390px] flex-col bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">{es ? "Escritorio · pago único" : "Desktop · one-time"}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">CBM Desktop</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-300">{es ? "Para dedicar un computador a la planificación de carga. Conservas una licencia permanente para ese equipo." : "For a dedicated cargo-planning computer. Keep a permanent license for that machine."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight">{displayPrice(desktopProduct, 49900)} <span className="text-sm font-normal text-slate-400">/{es ? "por computador" : "per computer"}</span></p>
        <ul className="mt-6 space-y-3 border-t border-slate-800 pt-5 text-sm text-slate-200">
          <li>{es ? "Instaladores para Windows y Linux" : "Installers for Windows and Linux"}</li>
          <li>{es ? "Un computador por cada licencia" : "One computer per license"}</li>
          <li>{es ? "Descargas disponibles en tu cuenta después de la compra" : "Downloads available in your account after purchase"}</li>
        </ul>
        <label htmlFor="desktop-units" className="mt-6 text-sm text-slate-300">{es ? "Cantidad de computadores" : "Number of computers"}</label>
        <div className="mt-2 flex items-center gap-3">
          <button type="button" aria-label={es ? "Quitar un computador" : "Remove one computer"} disabled={units <= 1} onClick={() => setUnits((value) => Math.max(1, value - 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">−</button>
          <input id="desktop-units" type="number" min={1} max={100} step={1} value={units} onChange={(event) => setUnits(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} className="h-10 w-20 border border-slate-700 bg-slate-900 px-3 text-center text-white" />
          <button type="button" aria-label={es ? "Agregar un computador" : "Add one computer"} disabled={units >= 100} onClick={() => setUnits((value) => Math.min(100, value + 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">+</button>
          <span className="ml-auto text-sm font-semibold text-lime-300">{displayPrice(desktopProduct, 49900, units)}</span>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-400">{es ? "Pago único. Sin renovación mensual." : "One-time payment. No monthly renewal."}</p>
        {desktopProduct ? (account ? <button type="button" disabled={busy} onClick={() => void checkout(desktopProduct, units)} className="mt-auto w-full bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Un momento…" : "Please wait…") : (es ? "Comprar CBM Desktop" : "Buy CBM Desktop")}</button> : <Link href={`/login?buy=desktop&units=${units}`} className="mt-auto block w-full bg-lime-300 px-5 py-3 text-center text-sm font-semibold text-slate-950">{es ? "Comprar CBM Desktop" : "Buy CBM Desktop"}</Link>) : productsLoading ? <p role="status" className="mt-auto pt-6 text-sm text-lime-200">{es ? "Consultando el plan…" : "Checking plan…"}</p> : <p role="alert" className="mt-auto pt-6 text-sm text-amber-200">{es ? "No se pudo cargar este plan." : "This plan could not be loaded."}</p>}
      </article>
    </section>

    {notice && <div role="status" className="mt-5 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700"><p>{notice}</p>{new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("checkout") === "returned" && !account ? <Link className="mt-2 inline-block font-semibold text-emerald-900 underline underline-offset-4" href={`/login?checkout=returned&order=${encodeURIComponent(new URLSearchParams(window.location.search).get("order") ?? "")}`}>{es ? "Iniciar sesión" : "Sign in"}</Link> : null}</div>}
  </main>;
}
