"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export function PlanPreview() {
  const { locale, t } = useLocale();
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => {
    fetch("/api/billing/products", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (Array.isArray(data?.products)) setProducts(data.products); })
      .catch(() => undefined);
  }, []);
  const pro = products.find((product) => product.billingType === "recurring");
  const desktop = products.find((product) => product.billingType === "onetime");
  const price = (product: Product | undefined, fallback: number) => new Intl.NumberFormat(locale === "es" ? "es-CO" : locale, {
    style: "currency", currency: product?.currency ?? "USD", maximumFractionDigits: 2,
  }).format((product?.price ?? fallback) / 100);

  return <section className="mx-auto max-w-7xl px-5 pb-14 sm:px-8" aria-labelledby="plans-title">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">{t("marketing.plans.eyebrow")}</p>
        <h2 id="plans-title" className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{t("marketing.plans.title")}</h2>
      </div>
      <Link href="/pricing" className="text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700">{t("marketing.plans.compare")}</Link>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <article className="flex flex-col border border-slate-200 bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Web · Free</p>
        <p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">$0</p>
        <p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{t("marketing.free.description")}</p>
        <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm leading-5 text-slate-600">
          <li>{t("marketing.free.planning")}</li><li>{t("marketing.free.optimization")}</li><li>{t("marketing.free.calculators")}</li><li>{t("marketing.free.ads")}</li>
        </ul>
        <Link href="/login?next=%2Fplanner" className="mt-auto inline-block pt-5 text-sm font-semibold text-emerald-800">{t("home.ctaFree")}</Link>
      </article>
      <article className="flex flex-col border border-slate-200 bg-[#f7f9f6] p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-800">Web · Pro</p>
        <p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">{price(pro, 1499)}<span className="ml-1 text-sm font-normal text-slate-500">/{t("marketing.pro.month")}</span></p>
        <p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{t("marketing.pro.description")}</p>
        <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm leading-5 text-slate-600">
          <li>{t("marketing.pro.noAds")}</li><li>{t("marketing.pro.projects")}</li><li>{t("marketing.pro.unlimited")}</li>
        </ul>
        <Link href="/login?buy=web_pro" className="mt-auto inline-block pt-5 text-sm font-semibold text-emerald-800">{t("marketing.pro.cta")}</Link>
      </article>
      <article className="flex flex-col border border-slate-900 bg-slate-950 p-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-lime-300">{t("marketing.desktop.eyebrow")}</p>
        <p className="mt-5 text-3xl font-semibold tracking-tight">{price(desktop, 49900)}<span className="ml-1 text-sm font-normal text-slate-400">/{t("marketing.desktop.perComputer")}</span></p>
        <p className="mt-2 min-h-12 text-sm leading-6 text-slate-300">{t("marketing.desktop.description")}</p>
        <ul className="mt-4 space-y-2 border-t border-slate-800 pt-4 text-sm leading-5 text-slate-300">
          <li>{t("marketing.desktop.installers")}</li><li>{t("marketing.desktop.downloads")}</li><li>{t("marketing.desktop.onePerComputer")}</li>
        </ul>
        <Link href="/login?buy=desktop&units=1" className="mt-auto inline-block pt-5 text-sm font-semibold text-lime-300">{t("marketing.desktop.cta")}</Link>
      </article>
    </div>
  </section>;
}
