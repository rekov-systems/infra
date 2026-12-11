"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export function PlanPreview() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => { fetch("/api/billing/products", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((data) => { if (Array.isArray(data?.products)) setProducts(data.products); }).catch(() => undefined); }, []);
  const pro = products.find((product) => product.billingType === "recurring");
  const desktop = products.find((product) => product.billingType === "onetime");
  const price = (product: Product | undefined, fallback: number) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product?.currency ?? "USD", maximumFractionDigits: 2 }).format((product?.price ?? fallback) / 100);
  return <section className="mx-auto max-w-7xl px-5 pb-14 sm:px-8" aria-labelledby="plans-title">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "Planes" : "Plans"}</p><h2 id="plans-title" className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{es ? "Elige cómo trabajar." : "Choose how you work."}</h2></div><Link href="/pricing" className="text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700">{es ? "Ver planes y precios" : "Plans and pricing"} ↗</Link></div>
    <div className="grid gap-3 md:grid-cols-3">
      <article className="flex flex-col border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Web · Free</p><p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">$0</p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{es ? "Incluye anuncios, hasta 5 planes diarios y guardado local en este navegador." : "Includes ads, up to 5 plans per day and local saving in this browser."}</p><Link href="/account?entry=free&next=%2Fplanner" className="mt-auto inline-block pt-5 text-sm font-semibold text-emerald-800">{es ? "Usar gratis" : "Start free"} →</Link></article>
      <article className="flex flex-col border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-widest text-emerald-800">Web · Pro</p><p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">{price(pro, 1499)}<span className="ml-1 text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{es ? "Sin anuncios, planificación sin límite diario y hasta 200 proyectos sincronizados." : "No ads, unlimited daily planning and up to 200 synced projects."}</p><Link href="/account?buy=web_pro" className="mt-auto inline-block pt-5 text-sm font-semibold text-emerald-800">{es ? "Comprar Web Pro" : "Buy Web Pro"} →</Link></article>
      <article className="flex flex-col border border-slate-900 bg-slate-950 p-5 text-white"><p className="text-xs font-semibold uppercase tracking-widest text-lime-300">Desktop · {es ? "Pago único" : "One-time payment"}</p><p className="mt-5 text-3xl font-semibold tracking-tight">{price(desktop, 49900)}<span className="ml-1 text-sm font-normal text-slate-400">/{es ? "por computador" : "per computer"}</span></p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-300">{es ? "Licencia permanente para 1 computador. Cada computador adicional requiere su propia licencia." : "A permanent license for one computer. Each additional computer needs its own license."}</p><Link href="/account?buy=desktop&units=1" className="mt-auto inline-block pt-5 text-sm font-semibold text-lime-300">{es ? "Comprar CBM Desktop" : "Buy CBM Desktop"} →</Link></article>
    </div>
  </section>;
}
