"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export default function PricingClient() {
  const { locale, t } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [units, setUnits] = useState(1);

  useEffect(() => {
    setProductsLoading(true);
    fetch("/api/billing/products", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("PRODUCT_CATALOG_UNAVAILABLE");
      return response.json() as Promise<{ products?: Product[] }>;
    }).then((data) => {
      if (Array.isArray(data.products)) setProducts(data.products);
    }).catch(() => undefined).finally(() => setProductsLoading(false));
  }, []);

  const webProduct = useMemo(() => products.find((item) => item.billingType === "recurring"), [products]);
  const desktopProduct = useMemo(() => products.find((item) => item.billingType === "onetime"), [products]);
  const money = (product: Product, count = 1) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product.currency, maximumFractionDigits: 2 }).format(product.price * count / 100);
  const displayPrice = (product: Product | undefined, fallbackCents: number, count = 1) => product ? money(product, count) : new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(fallbackCents * count / 100);

  return <main className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8">
    <header className="grid gap-8 border-b border-slate-200 pb-10 md:grid-cols-[1fr_auto] md:items-end">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">CBM by Rekov <span className="mx-2 text-slate-300">/</span> {es ? "Planes" : "Plans"}</p>
        <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">{es ? "Planes y precios." : "Plans and pricing."}</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">{es ? "Prueba CBM gratis, sin registrarte. Elige un plan cuando quieras más." : "Try CBM free, no account needed. Choose a plan when you need more."}</p>
      </div>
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
        <Link href="/login?next=%2Fplanner" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{t("home.ctaFree")}</Link>
      </article>

      <article className="flex min-h-[390px] flex-col bg-[#f7f9f6] p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">{es ? "Web · renovación mensual" : "Web · monthly renewal"}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Pro</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{es ? "Para quienes planifican envíos recurrentes y necesitan guardar y retomar proyectos desde la web." : "For teams planning recurring shipments that need to save and resume projects on the web."}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">{displayPrice(webProduct, 1499)} <span className="text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{es ? "Sin anuncios" : "No ads"}</li><li>{es ? "Hasta 200 proyectos sincronizados" : "Up to 200 synced projects"}</li><li>{es ? "Planificación y optimización sin límite diario" : "No daily planning or optimization limit"}</li>
        </ul>
        <div className="mt-auto pt-6">{webProduct ? <Link href="/login?buy=web_pro" className="block w-full bg-slate-950 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-800">{es ? "Elegir Web Pro" : "Choose Web Pro"}</Link> : productsLoading ? <p role="status" className="text-sm text-slate-500">{es ? "Consultando el plan…" : "Checking plan…"}</p> : <p role="alert" className="text-sm text-amber-700">{es ? "No se pudo cargar este plan." : "This plan could not be loaded."}</p>}</div>
      </article>

      <article className="flex min-h-[390px] flex-col bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">{es ? "Escritorio · pago único" : "Desktop · one-time"}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">CBM Desktop</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-300">{es ? "Para dedicar un computador a la planificación de carga. Conservas una licencia permanente para ese equipo." : "For a dedicated cargo-planning computer. Keep a permanent license for that machine."}</p>
        <div className="mt-7"><p className="text-4xl font-semibold tracking-tight">{displayPrice(desktopProduct, 49900)}</p><p className="mt-1 text-sm text-slate-400">{es ? "por computador" : "per computer"}</p></div>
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
        {desktopProduct ? <Link href={`/login?buy=desktop&units=${units}`} className="mt-auto block w-full bg-lime-300 px-5 py-3 text-center text-sm font-semibold text-slate-950">{es ? "Comprar CBM Desktop" : "Buy CBM Desktop"}</Link> : productsLoading ? <p role="status" className="mt-auto pt-6 text-sm text-lime-200">{es ? "Consultando el plan…" : "Checking plan…"}</p> : <p role="alert" className="mt-auto pt-6 text-sm text-amber-200">{es ? "No se pudo cargar este plan." : "This plan could not be loaded."}</p>}
      </article>
    </section>

  </main>;
}
