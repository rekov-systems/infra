"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };
type Account = { id: string; email: string };
type Access = { plan: string; webProActive: boolean; cloudProjectLimit: number; desktopInstallations: number; adsEnabled: boolean };

export default function PricingClient() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [units, setUnits] = useState(1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const returnedFromCheckout = new URLSearchParams(window.location.search).get("checkout") === "returned";
    const returnedOrderRef = new URLSearchParams(window.location.search).get("order") ?? "";
    if (returnedFromCheckout) setNotice(es ? "Estamos validando el pago con Creem…" : "Checking the payment with Creem…");
    fetch("/api/billing/products", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data.products)) setProducts(data.products);
    }).catch(() => undefined);
    fetch("/api/auth", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { configured?: boolean; user?: Account | null };
      setAccount(data.user ?? null);
      if (data.user) {
        const checkAccess = async () => {
          const accessResponse = await fetch("/api/billing/access", { cache: "no-store" });
          if (!accessResponse.ok) return null;
          return await accessResponse.json() as Access;
        };
        const initialAccess = await checkAccess();
        if (initialAccess) setAccess(initialAccess);
        if (returnedFromCheckout) {
          const checkOrder = async () => {
            if (!returnedOrderRef) return null;
            const response = await fetch("/api/billing/order-status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderRef: returnedOrderRef }), cache: "no-store" });
            if (!response.ok) return null;
            return await response.json() as { status?: string };
          };
          // Creem confirms asynchronously through its signed webhook. Check this
          // account-owned order reference, then refresh the entitlement.
          for (let attempt = 0; attempt < 8; attempt += 1) {
            const order = await checkOrder();
            if (order?.status === "paid") {
              const current = await checkAccess();
              if (current) setAccess(current);
              setNotice(es ? "Compra confirmada. El acceso ya está vinculado a tu cuenta." : "Purchase confirmed. Access is now linked to your account.");
              return;
            }
            if (order?.status === "refunded" || order?.status === "disputed") {
              setNotice(es ? "El pedido figura como reembolsado o en disputa. Revisa tu cuenta antes de volver a comprar." : "This order is refunded or disputed. Review your account before purchasing again.");
              return;
            }
            if (attempt < 7) await new Promise((resolve) => window.setTimeout(resolve, 2500));
          }
          setNotice(es ? "Creem aún no ha confirmado el evento. Tu cuenta se actualizará cuando llegue la confirmación; puedes volver a validar desde Cuenta." : "Creem has not confirmed the event yet. Your account will update when confirmation arrives; you can refresh it from Account.");
        }
      } else if (returnedFromCheckout) {
        setNotice(es ? "Inicia sesión con la cuenta usada en la compra para validar el acceso." : "Sign in with the account used for checkout to validate access.");
      }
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

  return <main className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8">
    <header className="grid gap-8 border-b border-slate-200 pb-10 md:grid-cols-[1fr_auto] md:items-end">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">CBM by Rekov <span className="mx-2 text-slate-300">/</span> {es ? "Planes" : "Plans"}</p>
        <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">{es ? "Planifica a tu manera." : "Plan your cargo your way."}</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">{es ? "Empieza gratis sin registro. Web Pro se suscribe desde Creem. Desktop es un pago único por equipo y queda vinculado a tu cuenta." : "Start free without registering. Subscribe to Web Pro through Creem. Desktop is a one-time payment per computer linked to your account."}</p>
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
        {webProduct ? (account ? <button type="button" disabled={busy} onClick={() => void checkout(webProduct)} className="mt-auto w-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Conectando…" : "Connecting…") : (es ? "Continuar a Creem" : "Continue to Creem")}</button> : <Link href={authChecked ? "/account?buy=web_pro" : "/account?buy=web_pro"} className="mt-auto block w-full bg-slate-950 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-800">{authChecked ? (es ? "Iniciar sesión y comprar" : "Sign in and buy") : (es ? "Continuar" : "Continue")}</Link>) : <p className="mt-auto pt-6 text-sm text-amber-700">{es ? "La compra no está habilitada en este entorno." : "Checkout is not enabled in this environment."}</p>}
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
        <p className="mt-3 text-xs leading-5 text-slate-400">{es ? "Cada unidad queda asociada a tu cuenta. En staging, el pago de prueba permite validar el vínculo y las unidades; los binarios se publicarán al terminar las compilaciones de escritorio." : "Each unit is linked to your account. Staging test checkout validates the purchase and units; desktop binaries will be published after the desktop builds are ready."}</p>
        {desktopProduct ? (account ? <button type="button" disabled={busy} onClick={() => void checkout(desktopProduct, units)} className="mt-auto w-full bg-lime-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-lime-200 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Conectando…" : "Connecting…") : (es ? `Continuar a Creem · ${units} ${units === 1 ? "equipo" : "equipos"}` : `Continue to Creem · ${units} ${units === 1 ? "device" : "devices"}`)}</button> : <Link href={`/account?buy=desktop&units=${units}`} className="mt-auto block w-full bg-slate-800 px-5 py-3 text-center text-sm font-semibold text-white">{es ? "Iniciar sesión y comprar" : "Sign in and buy"}</Link>) : <p className="mt-auto pt-6 text-sm text-amber-200">{es ? "La compra no está habilitada en este entorno." : "Checkout is not enabled in this environment."}</p>}
      </article>
    </section>

    <section className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-7 text-sm">
      <div><h2 className="font-semibold text-slate-950">{es ? "Tu cuenta" : "Your account"}</h2><p className="mt-1 text-slate-600">{account ? account.email : es ? "Necesitas cuenta para vincular una compra." : "Purchases are linked to your account."}</p><p className="mt-1 text-xs leading-5 text-slate-500">{es ? "Checkout de staging en Creem Test: no se realizan cobros reales." : "Staging uses Creem Test; no real payment is taken."}</p></div>
      <Link href="/account" className="border border-slate-300 px-4 py-2 font-medium text-slate-900 hover:border-slate-900">{account ? (es ? "Ver mi cuenta" : "View my account") : (es ? "Iniciar sesión / Crear cuenta" : "Sign in / Create account")} →</Link>
    </section>
    {account && access ? <section aria-live="polite" className="mt-6 border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-[.16em] text-emerald-800">{es ? "Acceso de esta cuenta" : "This account’s access"}</p><div className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm"><span>{es ? "Web" : "Web"}: <strong>{access.webProActive ? "Pro" : "Free"}</strong></span><span>{es ? "Proyectos en nube" : "Cloud projects"}: <strong>{access.cloudProjectLimit}</strong></span><span>{es ? "Instalaciones Desktop" : "Desktop installations"}: <strong>{access.desktopInstallations}</strong></span><span>{es ? "Anuncios" : "Ads"}: <strong>{access.adsEnabled ? (es ? "activos" : "on") : (es ? "desactivados" : "off")}</strong></span></div><Link href="/account" className="mt-3 inline-flex text-sm font-semibold text-emerald-800 underline underline-offset-4">{es ? "Administrar cuenta y compras" : "Manage account and purchases"} →</Link></section> : null}
    {notice && <p role="status" className="mt-5 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700">{notice}</p>}
  </main>;
}
