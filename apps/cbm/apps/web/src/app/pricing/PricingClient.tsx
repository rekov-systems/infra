"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export default function PricingClient() {
  const { locale, t } = useLocale();
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [units, setUnits] = useState(1);

  useEffect(() => {
    setProductsLoading(true);
    fetch("/api/billing/products", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("PRODUCT_CATALOG_UNAVAILABLE");
        return response.json() as Promise<{ products?: Product[] }>;
      })
      .then((data) => { if (Array.isArray(data.products)) setProducts(data.products); })
      .catch(() => undefined)
      .finally(() => setProductsLoading(false));
  }, []);

  const webProduct = useMemo(() => products.find((item) => item.billingType === "recurring"), [products]);
  const desktopProduct = useMemo(() => products.find((item) => item.billingType === "onetime"), [products]);
  const numberLocale = locale === "es" ? "es-CO" : locale;
  const money = (product: Product, count = 1) => new Intl.NumberFormat(numberLocale, {
    style: "currency", currency: product.currency, maximumFractionDigits: 2,
  }).format(product.price * count / 100);
  const fallbackMoney = (cents: number, count = 1) => new Intl.NumberFormat(numberLocale, {
    style: "currency", currency: "USD", maximumFractionDigits: 2,
  }).format(cents * count / 100);
  const displayPrice = (product: Product | undefined, fallbackCents: number, count = 1) =>
    product ? money(product, count) : fallbackMoney(fallbackCents, count);

  return <main className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-8">
    <header className="grid gap-8 border-b border-slate-200 pb-10 md:grid-cols-[1fr_auto] md:items-end">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">CBM by Rekov <span className="mx-2 text-slate-300">/</span> {t("marketing.pricing.eyebrow")}</p>
        <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-slate-950 sm:text-6xl">{t("marketing.pricing.title")}</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">{t("marketing.pricing.subtitle")}</p>
      </div>
    </header>

    <section aria-label={t("marketing.pricing.eyebrow")} className="mt-9 grid gap-px overflow-hidden border border-slate-200 bg-slate-200 md:grid-cols-3">
      <article className="flex min-h-[390px] flex-col bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">{t("marketing.free.eyebrow")}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Free</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{t("marketing.free.description")}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">$0 <span className="text-sm font-normal text-slate-500">/{t("marketing.free.forever")}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{t("marketing.free.calculators")}</li><li>{t("marketing.free.planning")}</li><li>{t("marketing.free.optimization")}</li><li>{t("marketing.free.local")}</li><li>{t("marketing.free.ads")}</li>
        </ul>
        <Link href="/login?next=%2Fplanner" className="mt-auto inline-flex w-fit border-b border-slate-400 pb-1 pt-8 text-sm font-semibold text-slate-900 hover:border-emerald-700">{t("home.ctaFree")}</Link>
      </article>

      <article className="flex min-h-[390px] flex-col bg-[#f7f9f6] p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">{t("marketing.pro.eyebrow")}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight text-slate-950">Web Pro</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-600">{t("marketing.pro.description")}</p>
        <p className="mt-7 text-4xl font-semibold tracking-tight text-slate-950">{displayPrice(webProduct, 1499)} <span className="text-sm font-normal text-slate-500">/{t("marketing.pro.month")}</span></p>
        <ul className="mt-7 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
          <li>{t("marketing.pro.noAds")}</li><li>{t("marketing.pro.projects")}</li><li>{t("marketing.pro.unlimited")}</li>
        </ul>
        <div className="mt-auto pt-6">
          {webProduct ? <Link href="/login?buy=web_pro" className="block w-full bg-slate-950 px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-800">{t("marketing.pro.cta")}</Link>
            : productsLoading ? <p role="status" className="text-sm text-slate-500">{t("marketing.catalog.loading")}</p>
              : <p role="alert" className="text-sm text-amber-700">{t("marketing.catalog.error")}</p>}
        </div>
      </article>

      <article className="flex min-h-[390px] flex-col bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-lime-300">{t("marketing.desktop.eyebrow")}</p>
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">CBM Desktop</h2>
        <p className="mt-3 min-h-12 text-sm leading-6 text-slate-300">{t("marketing.desktop.description")}</p>
        <div className="mt-7"><p className="text-4xl font-semibold tracking-tight">{displayPrice(desktopProduct, 49900)}</p><p className="mt-1 text-sm text-slate-400">{t("marketing.desktop.perComputer")}</p></div>
        <ul className="mt-6 space-y-3 border-t border-slate-800 pt-5 text-sm text-slate-200">
          <li>{t("marketing.desktop.installers")}</li><li>{t("marketing.desktop.onePerComputer")}</li><li>{t("marketing.desktop.downloads")}</li>
        </ul>
        <label htmlFor="desktop-units" className="mt-6 text-sm text-slate-300">{t("marketing.desktop.quantity")}</label>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" aria-label={t("marketing.desktop.remove")} disabled={units <= 1} onClick={() => setUnits((value) => Math.max(1, value - 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">−</button>
          <input id="desktop-units" type="number" min={1} max={100} step={1} value={units} onChange={(event) => setUnits(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} className="h-10 w-20 border border-slate-700 bg-slate-900 px-3 text-center text-white" />
          <button type="button" aria-label={t("marketing.desktop.add")} disabled={units >= 100} onClick={() => setUnits((value) => Math.min(100, value + 1))} className="grid h-10 w-10 place-items-center border border-slate-700 text-lg hover:border-lime-300 disabled:opacity-40">+</button>
          <span className="ml-auto text-sm font-semibold text-lime-300">{displayPrice(desktopProduct, 49900, units)}</span>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-400">{t("marketing.desktop.oneTime")}</p>
        {desktopProduct ? <Link href={`/login?buy=desktop&units=${units}`} className="mt-auto block w-full bg-lime-300 px-5 py-3 text-center text-sm font-semibold text-slate-950">{t("marketing.desktop.cta")}</Link>
          : productsLoading ? <p role="status" className="mt-auto pt-6 text-sm text-lime-200">{t("marketing.catalog.loading")}</p>
            : <p role="alert" className="mt-auto pt-6 text-sm text-amber-200">{t("marketing.catalog.error")}</p>}
      </article>
    </section>
  </main>;
}
