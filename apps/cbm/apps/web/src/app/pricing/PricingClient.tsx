"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type Product = { id: string; name: string; description: string; price: number; currency: string; billingType: string; billingPeriod: string | null };

export default function PricingClient() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [products, setProducts] = useState<Product[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("checkout") === "returned") {
      setNotice(es ? "Regresaste de Creem. La confirmación del pago llega por webhook; revisa el correo de compra para la licencia." : "You returned from Creem. Payment confirmation is verified by webhook; check your purchase email for the license.");
    }
    fetch("/api/billing/products", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data.products)) setProducts(data.products);
    }).catch(() => undefined);
  }, []);

  async function checkout(product: Product) {
    if (!email.trim()) {
      setNotice(es ? "Escribe tu correo para continuar." : "Enter your email to continue.");
      return;
    }
    setBusy(product.id); setNotice("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: product.id, email }) });
      const data = await response.json();
      if (!response.ok || typeof data.checkoutUrl !== "string") throw new Error();
      window.location.assign(data.checkoutUrl);
    } catch {
      setNotice(es ? "No fue posible iniciar el pago. Inténtalo de nuevo más tarde." : "Checkout could not be started. Please try again later.");
      setBusy(null);
    }
  }

  const money = (product: Product) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: product.currency, maximumFractionDigits: 2 }).format(product.price / 100);
  return <main className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6">
    <header className="max-w-3xl">
      <p className="eyebrow">CBM BY REKOV</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight">{es ? "Planes y licencias" : "Plans and licenses"}</h1>
      <p className="mt-4 text-lg leading-8 text-slate-600">{es ? "Elige un producto disponible. Los precios y la modalidad se consultan directamente desde Creem." : "Choose an available product. Prices and billing terms are retrieved from Creem."}</p>
    </header>
    <section className="card max-w-xl p-5">
      <label htmlFor="purchase-email" className="block text-sm font-semibold">{es ? "Correo de compra" : "Purchase email"}</label>
      <input id="purchase-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3" placeholder="you@example.com" />
    </section>
    {products.length ? <section className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{products.map((product) => <article key={product.id} className="card flex flex-col p-6">
      <h2 className="text-xl font-bold">{product.name}</h2><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{product.description}</p>
      <p className="mt-5 text-3xl font-bold">{money(product)} <span className="text-sm font-medium text-slate-500">{product.billingType === "recurring" ? `/${product.billingPeriod ?? ""}` : es ? "pago único" : "one-time"}</span></p>
      <button className="btn btn-primary mt-6 w-full" disabled={busy !== null} onClick={() => checkout(product)}>{busy === product.id ? (es ? "Conectando…" : "Connecting…") : (es ? "Continuar con Creem" : "Continue with Creem")}</button>
    </article>)}</section> : <div className="card max-w-3xl p-6 text-slate-600">{es ? "No hay productos de Creem configurados para mostrar todavía." : "There are no Creem products configured to display yet."}</div>}
    {notice && <p role="status" className="text-sm font-medium text-rose-700">{notice}</p>}
    <p className="text-xs leading-5 text-slate-500">{es ? "Creem procesa el pago. La confirmación se registra mediante webhook firmado; la activación de licencias requiere configurar el catálogo y el flujo de entrega." : "Creem processes the payment. Confirmation is recorded through a signed webhook; license activation requires product catalog and fulfillment setup."}</p>
  </main>;
}
