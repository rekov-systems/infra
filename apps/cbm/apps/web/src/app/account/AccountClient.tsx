"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type User = { id: string; email: string };
type Access = { plan: string; webProActive: boolean; currentPeriodEnd: string | null; cloudProjects: number; cloudProjectLimit: number; desktopInstallations: number; adsEnabled: boolean };
type Product = { id: string; billingType: string };
type Purchase = "web_pro" | "desktop" | null;

export function AccountClient() {
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [purchase, setPurchase] = useState<Purchase>(null);
  const [units, setUnits] = useState(1);
  const started = useRef(false);

  async function startCheckout(account: User, intendedPurchase: Purchase = purchase, installCount = units) {
    if (!intendedPurchase || started.current) return;
    started.current = true;
    setBusy(true); setNotice("");
    try {
      const catalogResponse = await fetch("/api/billing/products", { cache: "no-store" });
      if (!catalogResponse.ok) throw new Error("CATALOG_UNAVAILABLE");
      const catalog = await catalogResponse.json() as { products?: Product[] };
      const billingType = intendedPurchase === "web_pro" ? "recurring" : "onetime";
      const product = catalog.products?.find((item) => item.billingType === billingType);
      if (!product) throw new Error("PRODUCT_UNAVAILABLE");
      const checkoutResponse = await fetch("/api/billing/checkout", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId: product.id, email: account.email, units: intendedPurchase === "desktop" ? installCount : 1 }),
      });
      const checkout = await checkoutResponse.json() as { checkoutUrl?: string; error?: string };
      if (!checkoutResponse.ok || !checkout.checkoutUrl) throw new Error(checkout.error ?? "CHECKOUT_UNAVAILABLE");
      window.location.assign(checkout.checkoutUrl);
    } catch {
      started.current = false;
      setBusy(false);
      setNotice(es ? "No se pudo abrir el pago seguro de Creem. Inténtalo otra vez." : "Could not open Creem’s secure checkout. Please try again.");
    }
  }

  async function refreshAccess() {
    const response = await fetch("/api/billing/access", { cache: "no-store" });
    if (!response.ok) throw new Error("ACCESS_STATUS_UNAVAILABLE");
    setAccess(await response.json() as Access);
  }

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const intendedPurchase: Purchase = params.get("buy") === "web_pro" ? "web_pro" : params.get("buy") === "desktop" ? "desktop" : null;
    const installCount = Math.max(1, Math.min(100, Number(params.get("units") ?? "1") || 1));
    setPurchase(intendedPurchase); setUnits(installCount);
    void fetch("/api/auth", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { user?: User | null };
      if (!active || !data.user) return;
      setUser(data.user);
      setEmail(data.user.email);
      await refreshAccess();
      if (intendedPurchase) void startCheckout(data.user, intendedPurchase, installCount);
    }).catch(() => { if (active) setNotice(es ? "No se pudo consultar la sesión." : "Could not load the current session."); });
    return () => { active = false; };
  // The purchase comes from the URL and is intentionally handled once per page load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function authenticate(action: "login" | "register") {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, email, password }) });
      const result = await response.json() as { user?: User; error?: string };
      if (!response.ok || !result.user) {
        const errors: Record<string, string> = {
          AUTH_RATE_LIMITED: es ? "Demasiados intentos; espera 15 minutos." : "Too many attempts; wait 15 minutes.",
          AUTH_INVALID_CREDENTIALS: es ? "Correo o contraseña incorrectos." : "Email or password is incorrect.",
          AUTH_EMAIL_IN_USE: es ? "Ese correo ya tiene cuenta. Inicia sesión." : "That email already has an account. Sign in.",
          INVALID_CREDENTIALS_FORMAT: es ? "Usa un correo válido y una contraseña de al menos 12 caracteres." : "Enter a valid email and a password with at least 12 characters.",
        };
        throw new Error(errors[result.error ?? ""] ?? (es ? "No se pudo validar la cuenta." : "Account could not be verified."));
      }
      setUser(result.user); setEmail(result.user.email); setPassword("");
      await refreshAccess();
      if (purchase) await startCheckout(result.user, purchase, units);
      else setNotice(action === "register" ? (es ? "Cuenta creada." : "Account created.") : (es ? "Sesión iniciada." : "Signed in."));
    } catch (error) { setNotice(error instanceof Error ? error.message : (es ? "No se pudo validar la cuenta." : "Account could not be verified.")); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
      setUser(null); setAccess(null); setNotice(es ? "Sesión cerrada." : "Signed out.");
    } finally { setBusy(false); }
  }

  async function manageSubscription() {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const result = await response.json() as { portalUrl?: string };
      if (!response.ok || !result.portalUrl) throw new Error();
      window.location.assign(result.portalUrl);
    } catch {
      setBusy(false);
      setNotice(es ? "No se pudo abrir el portal de facturación de Creem." : "Could not open Creem’s billing portal.");
    }
  }

  async function deleteAccount() {
    const confirmed = window.confirm(es
      ? "¿Eliminar la cuenta? Se borrarán los proyectos y datos sincronizados. Las instalaciones Desktop vinculadas dejarán de validar. Esta acción no se puede deshacer."
      : "Delete your account? Synced projects and account data will be erased. Desktop installations linked to it will stop validating. This cannot be undone.");
    if (!confirmed) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "delete" }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        if (result.error === "CANCEL_SUBSCRIPTION_FIRST") throw new Error(es ? "Cancela primero tu suscripción desde el portal de Creem." : "Cancel your subscription in Creem’s billing portal first.");
        throw new Error(es ? "No se pudo eliminar la cuenta." : "Account could not be deleted.");
      }
      setUser(null); setAccess(null); setEmail(""); setPassword("");
      setNotice(es ? "Cuenta eliminada y sesión cerrada." : "Account deleted and signed out.");
    } catch (error) { setNotice(error instanceof Error ? error.message : (es ? "No se pudo eliminar la cuenta." : "Account could not be deleted.")); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-4xl px-5 py-12 sm:px-8">
    <p className="text-xs font-semibold uppercase tracking-[.18em] text-emerald-800">CBM by Rekov <span className="mx-2 text-slate-300">/</span>{es ? "Cuenta" : "Account"}</p>
    <div className="mt-4 grid gap-8 md:grid-cols-[1fr_1fr]">
      <div><h1 className="text-4xl font-semibold tracking-tight text-slate-950">{user ? (es ? "Tu cuenta" : "Your account") : (es ? "Inicia sesión o crea tu cuenta" : "Sign in or create an account")}</h1><p className="mt-4 text-sm leading-6 text-slate-600">{purchase ? (es ? "La compra se abrirá en Creem y quedará asociada a esta sesión." : "Checkout opens on Creem and is linked to this account session.") : (es ? "Puedes usar las herramientas gratuitas sin cuenta. La cuenta sirve para compras, sincronización y licencias." : "You can use free tools without an account. Accounts are for purchases, sync and licenses.")}</p></div>
      <div className="border border-slate-200 bg-white p-6">
        {user ? <>
          <p className="text-sm text-slate-600">{es ? "Sesión activa" : "Signed in as"}</p><p className="mt-1 font-semibold text-slate-950">{user.email}</p>
          {access ? <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-slate-200 py-4 text-sm"><div><dt className="text-slate-500">{es ? "Plan web" : "Web plan"}</dt><dd className="mt-1 font-semibold">{access.webProActive ? "Web Pro" : "Web Free"}</dd></div><div><dt className="text-slate-500">{es ? "Proyectos en nube" : "Cloud projects"}</dt><dd className="mt-1 font-semibold">{access.cloudProjects}/{access.cloudProjectLimit}</dd></div><div><dt className="text-slate-500">{es ? "Instalaciones Desktop" : "Desktop installations"}</dt><dd className="mt-1 font-semibold">{access.desktopInstallations}</dd></div><div><dt className="text-slate-500">{es ? "Anuncios" : "Ads"}</dt><dd className="mt-1 font-semibold">{access.adsEnabled ? (es ? "Activos" : "On") : (es ? "Desactivados" : "Off")}</dd></div></dl> : null}
          <div className="mt-5 flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={() => void refreshAccess().catch(() => setNotice(es ? "No se pudo actualizar el estado de compra." : "Could not refresh purchase status."))} className="border border-slate-300 px-4 py-2 text-sm font-semibold">{es ? "Validar compras" : "Refresh purchases"}</button>{access?.webProActive ? <button type="button" disabled={busy} onClick={() => void manageSubscription()} className="border border-slate-300 px-4 py-2 text-sm font-semibold">{es ? "Administrar suscripción" : "Manage subscription"}</button> : null}<button type="button" disabled={busy} onClick={() => void logout()} className="px-4 py-2 text-sm font-semibold text-slate-600">{es ? "Cerrar sesión" : "Sign out"}</button></div>
          <button type="button" disabled={busy} onClick={() => void deleteAccount()} className="mt-7 border-t border-slate-200 pt-4 text-left text-xs text-red-700 underline underline-offset-2">{es ? "Eliminar mi cuenta y datos sincronizados" : "Delete my account and synced data"}</button>
          <Link href="/dashboard" className="mt-5 inline-flex text-sm font-semibold text-emerald-800 underline underline-offset-4">{es ? "Abrir mis proyectos" : "Open my projects"} →</Link>
        </> : <>
          <div className="grid gap-4"><label className="form-field">{es ? "Correo electrónico" : "Email address"}<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label className="form-field">{es ? "Contraseña" : "Password"}<input type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />{registering ? <span className="text-xs text-slate-500">{es ? "Usa al menos 12 caracteres." : "Use at least 12 characters."}</span> : null}</label></div>
          <div className="mt-5 flex flex-wrap gap-3"><button type="button" disabled={busy || !email || !password} onClick={() => void authenticate(registering ? "register" : "login")} className="bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? (es ? "Validando…" : "Checking…") : registering ? (es ? "Crear cuenta" : "Create account") : (es ? "Iniciar sesión" : "Sign in")}</button><button type="button" disabled={busy} onClick={() => setRegistering((value) => !value)} className="border border-slate-300 px-4 py-2 text-sm font-semibold">{registering ? (es ? "Ya tengo una cuenta" : "I have an account") : (es ? "Crear cuenta" : "Create account")}</button></div>
        </>}
        {notice ? <p role="status" className="mt-4 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700">{notice}</p> : null}
      </div>
    </div>
    {!purchase ? <div className="mt-8 flex flex-wrap gap-4 border-t border-slate-200 pt-5 text-sm"><Link href="/pricing" className="font-semibold text-emerald-800 underline underline-offset-4">{es ? "Ver planes" : "View plans"}</Link><Link href="/planner" className="font-semibold text-slate-700 underline underline-offset-4">{es ? "Seguir sin cuenta" : "Continue without an account"}</Link></div> : null}
  </section>;
}
