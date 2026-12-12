"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export function PlanPreview() {
  const { locale, t } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => { fetch("/api/billing/products", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((data) => { if (Array.isArray(data?.products)) setProducts(data.products); }).catch(() => undefined); }, []);
  const pro = products.find((product) => product.billingType === "recurring");
  const desktop = products.find((product) => product.billingType === "onetime");
  const price = (product: Product | undefined, fallback: number) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product?.currency ?? "USD", maximumFractionDigits: 2 }).format((product?.price ?? fallback) / 100);
  return <section className="mx-auto max-w-7xl px-5 pb-14 sm:px-8" aria-labelledby="plans-title">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{es ? "Planes" : "Plans"}</p><h2 id="plans-title" className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{es ? "Elige cómo trabajar." : "Choose how you work."}</h2></div><Link href="/pricing" className="text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700">{es ? "Ver planes y precios" : "Plans and pricing"}</Link></div>
    <div className="grid gap-3 md:grid-cols-3">
      <article className="flex flex-col border border-slate-200 bg-white p-5"><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Web · Free</p><p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">$0</p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{es ? "Prueba CBM sin cuenta. Tus planes quedan en este navegador." : "Try CBM without an account. Your plans stay in this browser."}</p><ul className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm leading-5 text-slate-600"><li>{es ? "5 planificaciones y 1 optimización avanzada al día" : "5 plans and 1 advanced optimization per day"}</li><li>{es ? "Calculadoras sin límite" : "Unlimited calculators"}</li><li>{es ? "Con anuncios" : "Ad-supported"}</li></ul><Link href="/login?next=%2Fplanner" className="mt-auto inline-block pt-5 text-sm font-semibold text-emerald-800">{t("home.ctaFree")}</Link></article>
      <article className="flex flex-col border border-slate-200 bg-[#f7f9f6] p-5"><p className="text-xs font-semibold uppercase tracking-widest text-emerald-800">Web · Pro</p><p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">{price(pro, 1499)}<span className="ml-1 text-sm font-normal text-slate-500">/{es ? "mes" : "month"}</span></p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{es ? "Para trabajar a diario y mantener tus proyectos sincronizados." : "For daily planning with your projects synced."}</p><ul className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm leading-5 text-slate-600"><li>{es ? "Sin anuncios ni límites diarios de planificación" : "No ads or daily planning limits"}</li><li>{es ? "Hasta 200 proyectos sincronizados" : "Up to 200 synced projects"}</li><li>{es ? "Se renueva cada mes" : "Renews monthly"}</li></ul><Link href="/login?buy=web_pro" className="mt-auto inline-block pt-5 text-sm font-semibold text-emerald-800">{es ? "Elegir Web Pro" : "Choose Web Pro"}</Link></article>
      <article className="flex flex-col border border-slate-900 bg-slate-950 p-5 text-white"><p className="text-xs font-semibold uppercase tracking-widest text-lime-300">Desktop · {es ? "Pago único" : "One-time payment"}</p><p className="mt-5 text-3xl font-semibold tracking-tight">{price(desktop, 49900)}<span className="ml-1 text-sm font-normal text-slate-400">/{es ? "por computador" : "per computer"}</span></p><p className="mt-2 min-h-12 text-sm leading-6 text-slate-300">{es ? "Licencia permanente para un computador." : "Permanent license for one computer."}</p><ul className="mt-4 space-y-2 border-t border-slate-800 pt-4 text-sm leading-5 text-slate-300"><li>{es ? "Instaladores para Windows y Linux" : "Installers for Windows and Linux"}</li><li>{es ? "Descargas disponibles en tu cuenta tras la compra" : "Downloads available in your account after purchase"}</li><li>{es ? "Una licencia por computador" : "One license per computer"}</li></ul><Link href="/login?buy=desktop&units=1" className="mt-auto inline-block pt-5 text-sm font-semibold text-lime-300">{es ? "Comprar CBM Desktop" : "Buy CBM Desktop"}</Link></article>
    </div>
  </section>;
}
