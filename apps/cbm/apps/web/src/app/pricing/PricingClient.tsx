"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };
type Account = { id: string; email: string };

export default function PricingClient() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [email, setEmail] = useState("");
  const [units, setUnits] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("checkout") === "returned") {
      setNotice(es ? "Pago recibido para verificación. La activación se confirma después de validar el evento de Creem." : "Payment returned for verification. Access is granted after the Creem event is verified.");
    }
    fetch("/api/billing/products", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data.products)) setProducts(data.products);
    }).catch(() => undefined);
    fetch("/api/auth", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { configured?: boolean; user?: Account | null };
      setAccount(data.user ?? null);
      setEmail(data.user?.email ?? "");
    }).catch(() => setAccount(null)).finally(() => setAuthChecked(true));
  }, [es]);

  const webProduct = useMemo(() => products.find((item) => item.billingType === "recurring"), [products]);
  const desktopProduct = useMemo(() => products.find((item) => item.billingType === "onetime"), [products]);
  const money = (product: Product, count = 1) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product.currency, maximumFractionDigits: 2 }).format(product.price * count / 100);
  const displayPrice = (product: Product | undefined, fallbackCents: number, count = 1) => product ? money(product, count) : new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(fallbackCents * count / 100);

  async function checkout(product: Product, count = 1) {
    if (!account) {
      setNotice(es ? "Crea una cuenta o inicia sesión antes de comprar. El acceso se vincula a esta cuenta." : "Create an account or sign in before checkout. Access is linked to this account.");
      return;
    }
    const purchaseEmail = email.trim() || account.email;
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

  return <main className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8">
    <header className="grid gap-8 border-b border-slate-200 pb-10 md:grid-cols-[1fr_auto] md:items-end">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">CBM by Rekov <span className="mx-2 text-slate-300">/</span> {es ? "Planes" : "Plans"}</p>
        <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">{es ? "Planifica a tu manera." : "Plan your cargo your way."}</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">{es ? "Empieza gratis en la web. Web Pro añade sincronización y elimina anuncios. Desktop se vende por instalación y requiere cuenta para descargar." : "Start free on the web. Web Pro adds sync and removes ads. Desktop is sold per installation and requires an account to download."}</p>
      </div>
      <Link href="/" className="inline-flex w-fit items-center border-b border-slate-400 pb-1 text-sm font-medium text-slate-800 hover:border-emerald-600 hover:text-emerald-800">{es ? "Probar las herramientas" : "Explore the tools"}<span aria-hidden="true" className="ml-2">↗</span></Link>
    </header>

    <section aria-label={es ? "Planes disponibles" : "Available plans"} className="mt-9 grid gap-px overflow-hidden border border-slate-200 bg-slate-200 md:grid-cols-3">
      <article className="flex min-h-[390px] flex-col bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">01 <span className="ml-2">{es ? "Para empezar" : "For getting started"}</span></p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Free</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Herramientas web; cálculo básico ilimitado y límites diarios para planificación." : "Web tools; unlimited basic calculations and daily planning limits."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">$0 <span className="text-sm font-normal text-slate-500">/{es ? "siempre" : "forever"}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Calculadoras sin límite" : "Unlimited calculators"}</li><li>{es ? "Planificación: 5 al día como invitado, 20 con cuenta" : "Planning: 5/day as guest, 20 with an account"}</li><li>{es ? "Optimización avanzada: 1 al día como invitado, 5 con cuenta" : "Advanced optimization: 1/day as guest, 5 with an account"}</li><li>{es ? "Hasta 10 proyectos sincronizados con cuenta" : "Up to 10 synced projects with an account"}</li><li>{es ? "Publicidad en herramientas gratuitas" : "Ads in free tools"}</li>
        </ul>
        <Link href="/" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{es ? "Abrir CBM" : "Open CBM"}<span aria-hidden="true" className="ml-2">→</span></Link>
      </article>

      <article className="flex min-h-[390px] flex-col bg-[#f7f9f6] p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">02 <span className="ml-2">{es ? "Web · renovación mensual" : "Web · monthly renewal"}</span></p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Pro</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Una suscripción individual para trabajar sin anuncios y sincronizar proyectos." : "One individual subscription for ad-free work and project sync."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">{displayPrice(webProduct, 1499)} <span className="text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Sin publicidad" : "No advertising"}</li><li>{es ? "Hasta 200 proyectos sincronizados" : "Up to 200 synced projects"}</li><li>{es ? "Planificación y optimización sin límite diario comercial" : "No commercial daily cap on planning and optimization"}</li><li>{es ? "Suscripción mensual administrada con Creem" : "Monthly subscription managed through Creem"}</li>
        </ul>
        {webProduct ? (account ? <button type="button" disabled={busy} onClick={() => void checkout(webProduct)} className="mt-auto w-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Conectando…" : "Connecting…") : (es ? "Elegir Web Pro" : "Choose Web Pro")}</button> : <Link href="/dashboard" className="mt-auto block w-full bg-slate-950 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-800">{authChecked ? (es ? "Crear cuenta / Iniciar sesión" : "Create account / Sign in") : (es ? "Cargando cuenta…" : "Checking account…")}</Link>) : <p className="mt-auto pt-6 text-sm text-amber-700">{es ? "La compra no está habilitada en este entorno." : "Checkout is not enabled in this environment."}</p>}
      </article>

      <article className="flex min-h-[390px] flex-col bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">03 <span className="ml-2">{es ? "Escritorio · pago único" : "Desktop · one-time"}</span></p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">CBM Desktop</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-300">{es ? "Una licencia perpetua por instalación. Compra una unidad por cada equipo que quieras activar." : "A perpetual license per installation. Buy one unit for each computer you want to activate."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight">{displayPrice(desktopProduct, 49900)} <span className="text-sm font-normal text-slate-400">/{es ? "por instalación" : "per installation"}</span></p>
        <label htmlFor="desktop-units" className="mt-6 text-sm text-slate-300">{es ? "Número de instalaciones" : "Number of installations"}</label>
        <div className="mt-2 flex items-center gap-3">
          <button type="button" aria-label={es ? "Quitar una instalación" : "Remove one installation"} disabled={units <= 1} onClick={() => setUnits((value) => Math.max(1, value - 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">−</button>
          <input id="desktop-units" type="number" min={1} max={100} step={1} value={units} onChange={(event) => setUnits(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} className="h-10 w-20 border border-slate-700 bg-slate-900 px-3 text-center text-white" />
          <button type="button" aria-label={es ? "Agregar una instalación" : "Add one installation"} disabled={units >= 100} onClick={() => setUnits((value) => Math.min(100, value + 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">+</button>
          <span className="ml-auto text-sm font-semibold text-lime-300">{displayPrice(desktopProduct, 49900, units)}</span>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-400">{es ? "Cada unidad de prueba se vincula a esta cuenta. Los instaladores aún no están publicados; su descarga requiere una licencia pagada." : "Each test unit is linked to this account. Installers are not published yet; downloads require a paid license."}</p>
        {desktopProduct ? (account ? <button type="button" disabled={busy} onClick={() => void checkout(desktopProduct, units)} className="mt-auto w-full bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Conectando…" : "Connecting…") : (es ? `Comprar ${units} ${units === 1 ? "instalación" : "instalaciones"}` : `Buy ${units} ${units === 1 ? "installation" : "installations"}`)}</button> : <Link href="/dashboard" className="mt-auto block w-full bg-slate-800 px-5 py-3 text-center text-sm font-semibold text-white">{es ? "Crear cuenta / Iniciar sesión" : "Create account / Sign in"}</Link>) : <p className="mt-auto pt-6 text-sm text-amber-200">{es ? "La compra no está habilitada en este entorno." : "Checkout is not enabled in this environment."}</p>}
      </article>
    </section>

    <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-7 text-sm">
      <div><h2 className="font-semibold text-slate-950">{es ? "Cuenta de compra" : "Purchase account"}</h2><p className="mt-1 text-slate-600">{account ? account.email : es ? "Debes crear una cuenta o iniciar sesión antes del checkout." : "Create an account or sign in before checkout."}</p><p className="mt-1 text-xs leading-5 text-slate-500">{es ? "El checkout de staging usa Creem en modo de prueba. El pago no es real." : "Staging checkout uses Creem test mode. No real payment is taken."}</p></div>
      {account ? <Link href="/dashboard" className="border border-slate-300 px-4 py-2 font-medium text-slate-900 hover:border-slate-900">{es ? "Cuenta y acceso" : "Account and access"} →</Link> : <Link href="/dashboard" className="bg-slate-950 px-4 py-2 font-semibold text-white hover:bg-emerald-800">{es ? "Crear cuenta / Iniciar sesión" : "Create account / Sign in"} →</Link>}
    </section>
    {notice && <p role="status" className="mt-5 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700">{notice}</p>}
  </main>;
}
