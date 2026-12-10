"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export default function PricingClient() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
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
  }, [es]);

  const webProduct = useMemo(() => products.find((item) => item.billingType === "recurring"), [products]);
  const desktopProduct = useMemo(() => products.find((item) => item.billingType === "onetime"), [products]);
  const money = (product: Product, count = 1) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product.currency, maximumFractionDigits: 2 }).format(product.price * count / 100);

  async function checkout(product: Product, count = 1) {
    if (!email.trim()) {
      setNotice(es ? "Escribe el correo donde quieres recibir la confirmación de compra." : "Enter the email address for your purchase confirmation.");
      return;
    }
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: product.id, email, units: count }) });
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
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">{es ? "Empieza gratis en la web. Pasa a Pro cuando necesites sincronizar tu trabajo o compra la versión de escritorio cuando esté disponible." : "Start free on the web. Move to Pro when you need synced work, or choose desktop when it is available."}</p>
      </div>
      <Link href="/" className="inline-flex w-fit items-center border-b border-slate-400 pb-1 text-sm font-medium text-slate-800 hover:border-emerald-600 hover:text-emerald-800">{es ? "Probar las herramientas" : "Explore the tools"}<span aria-hidden="true" className="ml-2">↗</span></Link>
    </header>

    <section aria-label={es ? "Planes disponibles" : "Available plans"} className="mt-9 grid gap-px overflow-hidden border border-slate-200 bg-slate-200 md:grid-cols-3">
      <article className="flex min-h-[390px] flex-col bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">01 <span className="ml-2">{es ? "Para empezar" : "For getting started"}</span></p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Free</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Herramientas de cálculo y planificación para probar CBM." : "Calculation and planning tools to try CBM."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">$0 <span className="text-sm font-normal text-slate-500">/{es ? "siempre" : "forever"}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Calculadoras CBM" : "CBM calculators"}</li><li>{es ? "Planificación 3D" : "3D planning"}</li><li>{es ? "Importar y exportar archivos" : "File import and export"}</li><li>{es ? "Publicidad en la versión gratuita" : "Advertising in the free edition"}</li>
        </ul>
        <Link href="/" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{es ? "Abrir CBM" : "Open CBM"}<span aria-hidden="true" className="ml-2">→</span></Link>
      </article>

      <article className="flex min-h-[390px] flex-col bg-[#f7f9f6] p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">02 <span className="ml-2">{es ? "Web · renovación mensual" : "Web · monthly renewal"}</span></p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Pro</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Una suscripción individual para trabajar sin anuncios y sincronizar proyectos." : "One individual subscription for ad-free work and project sync."}</p>
        {webProduct ? <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">{money(webProduct)} <span className="text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p> : <p className="mt-7 text-2xl font-semibold text-slate-400">{es ? "Próximamente" : "Coming soon"}</p>}
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Sin publicidad" : "No advertising"}</li><li>{es ? "Sincronización en la nube" : "Cloud sync"}</li><li>{es ? "Una cuenta, una sesión web" : "One account, one web session"}</li><li>{es ? "Cobro mensual; gestión desde Creem" : "Monthly billing; manage through Creem"}</li>
        </ul>
        {webProduct && <button type="button" disabled={busy} onClick={() => void checkout(webProduct)} className="mt-auto w-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">{busy ? (es ? "Conectando…" : "Connecting…") : (es ? "Elegir Web Pro" : "Choose Web Pro")}</button>}
      </article>

      <article className="flex min-h-[390px] flex-col bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">03 <span className="ml-2">{es ? "Escritorio · pago único" : "Desktop · one-time"}</span></p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">CBM Desktop</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-300">{es ? "Una licencia perpetua por instalación. Compra una unidad por cada equipo que quieras activar." : "A perpetual license per installation. Buy one unit for each computer you want to activate."}</p>
        {desktopProduct ? <p className="mt-7 text-4xl font-semibold tracking-tight">{money(desktopProduct)} <span className="text-sm font-normal text-slate-400">/{es ? "por instalación" : "per installation"}</span></p> : <p className="mt-7 text-2xl font-semibold text-slate-500">{es ? "En preparación" : "In preparation"}</p>}
        <label htmlFor="desktop-units" className="mt-6 text-sm text-slate-300">{es ? "Número de instalaciones" : "Number of installations"}</label>
        <div className="mt-2 flex items-center gap-3">
          <button type="button" aria-label={es ? "Quitar una instalación" : "Remove one installation"} disabled={units <= 1} onClick={() => setUnits((value) => Math.max(1, value - 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">−</button>
          <input id="desktop-units" type="number" min={1} max={100} step={1} value={units} onChange={(event) => setUnits(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} className="h-10 w-20 border border-slate-700 bg-slate-900 px-3 text-center text-white" />
          <button type="button" aria-label={es ? "Agregar una instalación" : "Add one installation"} disabled={units >= 100} onClick={() => setUnits((value) => Math.min(100, value + 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">+</button>
          {desktopProduct && <span className="ml-auto text-sm font-semibold text-lime-300">{money(desktopProduct, units)}</span>}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-400">{es ? "El servidor validará cada activación contra las unidades compradas. La app de escritorio y su activación aún están en desarrollo." : "The server will validate activations against purchased units. The desktop app and activation flow are still in development."}</p>
        {desktopProduct && <button type="button" disabled className="mt-auto w-full bg-slate-800 px-5 py-3 text-sm font-semibold text-slate-400" title={es ? "La compra se habilitará al publicar los instaladores y la activación" : "Purchases open when installers and activation are ready"}>{es ? "Instalador próximamente" : "Installer coming soon"}</button>}
      </article>
    </section>

    <section className="mt-8 grid gap-4 border-t border-slate-200 pt-7 md:grid-cols-[1fr_2fr] md:items-start">
      <h2 className="text-sm font-semibold text-slate-950">{es ? "Correo para el checkout" : "Checkout email"}</h2>
      <div className="max-w-xl">
        <label htmlFor="purchase-email" className="sr-only">{es ? "Correo de compra" : "Purchase email"}</label>
        <input id="purchase-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="w-full border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-700" placeholder={es ? "tu@correo.com" : "you@example.com"} />
        <p className="mt-2 text-xs leading-5 text-slate-500">{es ? "Creem procesa el pago. El acceso se confirma mediante su webhook firmado." : "Creem processes the payment. Access is confirmed through its signed webhook."}</p>
      </div>
    </section>
    {notice && <p role="status" className="mt-5 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700">{notice}</p>}
  </main>;
}
