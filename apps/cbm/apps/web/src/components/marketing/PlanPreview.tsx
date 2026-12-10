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
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "Planes claros" : "Straightforward plans"}</p><h2 id="plans-title" className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{es ? "Empieza gratis. Elige cuando te convenga." : "Start free. Upgrade when it fits."}</h2></div><Link href="/pricing" className="text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700">{es ? "Ver detalles y comprar" : "See details and purchase"} ↗</Link></div>
    <div className="grid gap-3 md:grid-cols-3">
      <article className="border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Web · Free</p><p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">$0</p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{es ? "Herramientas web, límites diarios, anuncios y 10 proyectos sincronizados con cuenta." : "Web tools, daily limits, ads and 10 synced projects with an account."}</p><Link href="/planner" className="mt-5 inline-block text-sm font-semibold text-emerald-800">{es ? "Usar gratis" : "Use for free"} →</Link></article>
      <article className="border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-widest text-emerald-800">Web · Pro</p><p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">{price(pro, 1499)}<span className="ml-1 text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{es ? "Sin anuncios, límites diarios de uso ni comerciales en operaciones; hasta 200 proyectos sincronizados." : "No ads or daily operation caps; up to 200 synced projects."}</p><Link href="/pricing" className="mt-5 inline-block text-sm font-semibold text-emerald-800">{es ? "Ver Web Pro" : "Explore Web Pro"} →</Link></article>
      <article className="border border-slate-900 bg-slate-950 p-5 text-white"><p className="text-xs font-semibold uppercase tracking-widest text-lime-300">Desktop · Permanente</p><p className="mt-5 text-3xl font-semibold tracking-tight">{price(desktop, 49900)}<span className="ml-1 text-sm font-normal text-slate-400">/{es ? "instalación" : "installation"}</span></p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-300">{es ? "Pago único por equipo. Los instaladores están en preparación; descarga solo con cuenta y licencia comprada." : "One-time per computer. Installers are in preparation; downloads require an account and paid license."}</p><Link href="/pricing" className="mt-5 inline-block text-sm font-semibold text-lime-300">{es ? "Ver licencia Desktop" : "Explore Desktop license"} →</Link></article>
    </div>
  </section>;
}
