"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/shell/locale";

type User = { id: string; email: string };
type Access = { plan: string; webProActive: boolean; currentPeriodEnd: string | null; cloudProjects: number; cloudProjectLimit: number; desktopInstallations: number; desktopDevicesUsed?: number; adsEnabled: boolean };
type Product = { id: string; billingType: string; price?: number; currency?: string };
type Purchase = "web_pro" | "desktop" | null;

export function AccountClient({ view = "account" }: { view?: "access" | "account" }) {
  const router = useRouter();
  const { locale } = useLocale();
  const es = locale.startsWith("es");
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [registering, setRegistering] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [purchase, setPurchase] = useState<Purchase>(null);
  const [checkoutOrderRef, setCheckoutOrderRef] = useState("");
  const [checkoutWasCancelled, setCheckoutWasCancelled] = useState(false);
  const [units, setUnits] = useState(1);
  const [products, setProducts] = useState<Product[]>([]);
  const [guestActive, setGuestActive] = useState(false);
  const [sessionResolved, setSessionResolved] = useState(false);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [guestAccountMode, setGuestAccountMode] = useState<"none" | "login" | "register">("none");
  const started = useRef(false);
  const checkingReturn = useRef(false);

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
    } catch (error) {
      started.current = false;
      setBusy(false);
      const code = error instanceof Error ? error.message : "";
      setNotice(code === "INVALID_ORIGIN"
        ? (es ? "No se pudo validar el origen de esta página. Recarga e inténtalo de nuevo." : "This page origin could not be verified. Reload and try again.")
        : es ? "No se pudo abrir el pago seguro. Inténtalo otra vez." : "Could not open secure checkout. Please try again.");
    }
  }

  async function refreshAccess() {
    const response = await fetch("/api/billing/access", { cache: "no-store" });
    if (!response.ok) throw new Error("ACCESS_STATUS_UNAVAILABLE");
    setAccess(await response.json() as Access);
  }

  async function reconcileCheckout(orderRef: string, cancelled = checkoutWasCancelled) {
    if (!orderRef || checkingReturn.current) return;
    checkingReturn.current = true;
    let terminal = false;
    let paymentRecorded = false;
    setNotice(es ? "Estamos confirmando tu pago…" : "Confirming your payment…");
    try {
      const maxAttempts = cancelled ? 1 : 12;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const response = await fetch("/api/billing/order-status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderRef }), cache: "no-store" });
        const order = response.ok ? await response.json() as { status?: string; entitlementActive?: boolean } : null;
        if (order?.status === "paid") paymentRecorded = true;
        if (order?.status === "paid" && order.entitlementActive === true) {
          terminal = true;
          await refreshAccess();
          setNotice(es ? "Pago confirmado. Tu cuenta ya tiene el acceso comprado." : "Payment confirmed. Your account now has the purchased access.");
          window.dispatchEvent(new CustomEvent("cbm:billing-change"));
          return;
        }
        if (order?.status === "refunded" || order?.status === "disputed") {
          terminal = true;
          await refreshAccess();
          setNotice(es ? "Este pago está reembolsado o en revisión. Consulta el estado de tu cuenta." : "This payment was refunded or is under review. Check your account status.");
          return;
        }
        if (attempt + 1 < maxAttempts) await new Promise((resolve) => window.setTimeout(resolve, 2500));
      }
      await refreshAccess();
      if (cancelled && !paymentRecorded) {
        terminal = true;
        setNotice(es
          ? "No se confirmó el pago. Tu plan sigue igual; puedes intentarlo de nuevo desde Cuenta."
          : "Payment was not confirmed. Your plan is unchanged; you can try again from Account.");
      } else {
        setNotice(paymentRecorded
          ? (es ? "El pago se confirmó; el acceso aún se está actualizando. Vuelve a revisarlo en un momento." : "Payment is confirmed; access is still updating. Check again in a moment.")
          : (es ? "Tu pago aún se está confirmando. Vuelve a revisarlo en un momento." : "Your payment is still being confirmed. Check again in a moment."));
      }
    } catch {
      setNotice(es ? "No pudimos actualizar el pago ahora. Vuelve a consultar tu cuenta en unos segundos." : "We could not refresh the payment yet. Check this account again in a few seconds.");
    } finally {
      checkingReturn.current = false;
      if (terminal) {
        setCheckoutOrderRef("");
        router.replace("/account");
      }
    }
  }

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("session") === "refresh") setNotice(es ? "Tu sesión venció. Inicia sesión de nuevo." : "Your session expired. Please sign in again.");
    if (params.get("session") === "unavailable") {
      setSessionUnavailable(true);
      setNotice(es ? "No podemos validar tu sesión en este momento. Inténtalo de nuevo en unos segundos; no cerramos tu sesión." : "We cannot validate your session right now. Try again in a few seconds; your session has not been cleared.");
    }
    const checkoutState = params.get("checkout");
    const checkoutWasCancelled = checkoutState === "cancelled";
    setCheckoutWasCancelled(checkoutWasCancelled);
    setCheckoutOrderRef(checkoutState === "returned" || checkoutWasCancelled ? params.get("order") ?? "" : "");
    const intendedPurchase: Purchase = params.get("buy") === "web_pro" ? "web_pro" : params.get("buy") === "desktop" ? "desktop" : null;
    const installCount = Math.max(1, Math.min(100, Number(params.get("units") ?? "1") || 1));
    const nextPath = params.get("next");
    setPurchase(intendedPurchase); setUnits(installCount); setRegistering(Boolean(intendedPurchase) || params.get("register") === "1");
    void fetch("/api/billing/products", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((catalog) => {
      if (Array.isArray(catalog?.products)) setProducts(catalog.products as Product[]);
    }).catch(() => undefined);
    void fetch("/api/auth", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error("SESSION_CHECK_UNAVAILABLE");
      const data = await response.json() as { configured?: boolean; user?: User | null; guestActive?: boolean };
      if (!active) return;
      if (params.get("session") === "unavailable" && data.configured !== true) throw new Error("SESSION_CHECK_UNAVAILABLE");
      setGuestActive(data.guestActive === true);
      setSessionUnavailable(false);
      if (params.get("session") === "unavailable") setNotice("");
      if (!data.user) {
        setSessionResolved(true);
        return;
      }
      setUser(data.user);
      setEmail(data.user.email);
      // The account session is authoritative. A temporary billing API failure
      // must not strand an authenticated user on the access screen.
      await refreshAccess().catch(() => undefined);
      if (!active) return;
      setSessionResolved(true);
      if (checkoutState === "returned" || checkoutWasCancelled) {
        await reconcileCheckout(params.get("order") ?? "", checkoutWasCancelled);
        return;
      }
      if (!intendedPurchase && (params.get("register") === "1" || nextPath)) router.replace(safeNextPath(nextPath) ?? "/dashboard");
    }).catch(() => {
      if (!active) return;
      setSessionResolved(true);
      const accountSessionUncertain = params.get("session") === "unavailable";
      setSessionUnavailable(accountSessionUncertain);
      setNotice(accountSessionUncertain
        ? es ? "No podemos validar tu sesión en este momento. Inténtalo de nuevo en unos segundos; no cerramos tu sesión." : "We cannot validate your session right now. Try again in a few seconds; your session has not been cleared."
        : es ? "No se pudo consultar la cuenta. Puedes intentarlo de nuevo o continuar gratis como invitado." : "We could not check the account service. Try again or continue free as a guest.");
    });
    return () => { active = false; };
  // The purchase comes from the URL and is intentionally handled once per page load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function authenticate(action: "login" | "register" | "verify" | "forgot_password" | "reset_password") {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, email, password, code: verificationCode }) });
      const result = await response.json() as { user?: User; error?: string; verificationRequired?: boolean; resetRequested?: boolean };
      if (response.ok && action === "forgot_password" && result.resetRequested) {
        setRegistering(false); setVerifyingEmail(false); setResettingPassword(true);
        setVerificationCode(""); setPassword("");
        setNotice(es ? "Si existe una cuenta con ese correo, enviaremos un código de recuperación." : "If an account exists for this email, we will send a recovery code.");
        return;
      }
      if (response.ok && action === "register" && result.verificationRequired) {
        setVerifyingEmail(true); setVerificationCode("");
        setNotice(es ? "Te enviamos un código. Revisa tu correo e ingrésalo para activar la cuenta." : "We sent you a code. Check your email and enter it to activate your account.");
        return;
      }
      if (!response.ok || !result.user) {
        if (result.error === "EMAIL_NOT_VERIFIED") {
          setRegistering(true); setVerifyingEmail(true);
          throw new Error(es ? "Confirma tu correo. Si no encuentras el mensaje, solicita otro código." : "Verify your email. If you cannot find the message, request another code.");
        }
        const errors: Record<string, string> = {
          AUTH_RATE_LIMITED: es ? "Demasiados intentos; espera 15 minutos." : "Too many attempts; wait 15 minutes.",
          AUTH_INVALID_CREDENTIALS: es ? "Correo o contraseña incorrectos." : "Email or password is incorrect.",
          AUTH_EMAIL_IN_USE: es ? "Ese correo ya tiene cuenta. Inicia sesión." : "That email already has an account. Sign in.",
          INVALID_CREDENTIALS_FORMAT: es ? "Usa un correo válido y una contraseña de al menos 12 caracteres." : "Enter a valid email and a password with at least 12 characters.",
          INVALID_ORIGIN: es ? "El navegador llegó desde un origen no reconocido. Recarga la página e inténtalo de nuevo." : "The browser came from an unrecognized origin. Reload and try again.",
          ACCOUNT_STORAGE_UNAVAILABLE: es ? "El servicio de cuentas no está disponible ahora. Inténtalo más tarde." : "Account services are temporarily unavailable. Try again shortly.",
          EMAIL_DELIVERY_UNAVAILABLE: es ? "Tu registro quedó pendiente, pero no pudimos enviar el código. Vuelve a intentarlo para solicitar otro." : "Your registration is saved, but we could not send the code. Try again to request a new one.",
          INVALID_VERIFICATION_CODE: es ? "El código no es válido o venció. Solicita uno nuevo." : "That code is invalid or expired. Request a new one.",
        };
        throw new Error(errors[result.error ?? ""] ?? (es ? "No se pudo validar la cuenta." : "Account could not be verified."));
      }
      setUser(result.user); setEmail(result.user.email); setPassword("");
      setGuestAccountMode("none");
      setVerifyingEmail(false); setResettingPassword(false); setVerificationCode("");
      // Update the shared shell as soon as authentication succeeds. Checkout
      // can fail or be unavailable, but that must not leave a signed-in buyer
      // looking at the public marketing navigation.
      window.dispatchEvent(new CustomEvent("cbm:auth-change", { detail: { signedIn: true } }));
      await refreshAccess().catch(() => undefined);
      const returnParams = new URLSearchParams(window.location.search);
      if (returnParams.get("checkout") === "returned" || returnParams.get("checkout") === "cancelled") {
        await reconcileCheckout(returnParams.get("order") ?? "", returnParams.get("checkout") === "cancelled");
        return;
      }
      if (purchase) {
        const checkoutParams = new URLSearchParams({ buy: purchase });
        if (purchase === "desktop") checkoutParams.set("units", String(units));
        // Keep the purchase selection in the account so the buyer can review
        // the current price and explicitly continue to the payment provider.
        router.replace(`/account?${checkoutParams.toString()}`);
      }
      else {
        const nextPath = new URLSearchParams(window.location.search).get("next");
        router.replace(safeNextPath(nextPath) ?? "/dashboard");
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : (es ? "No se pudo validar la cuenta." : "Account could not be verified.")); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
      if (!response.ok) throw new Error(es ? "No se pudo cerrar la sesión. Inténtalo de nuevo." : "We could not sign you out. Please try again.");
      setUser(null); setAccess(null); setGuestActive(false); setGuestAccountMode("none"); setNotice(es ? "Sesión cerrada." : "Signed out.");
      window.dispatchEvent(new CustomEvent("cbm:auth-change", { detail: { signedIn: false } }));
      window.location.assign("/");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : (es ? "No se pudo cerrar la sesión. Inténtalo de nuevo." : "We could not sign you out. Please try again."));
    } finally { setBusy(false); }
  }

  async function continueAsGuest() {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/guest-session", { method: "POST", headers: { "content-type": "application/json" } });
      if (!response.ok) throw new Error();
      setGuestActive(true);
      window.dispatchEvent(new CustomEvent("cbm:guest-session"));
      const nextPath = new URLSearchParams(window.location.search).get("next");
      window.location.assign(safeNextPath(nextPath) ?? "/planner");
    } catch {
      setNotice(es ? "No se pudo iniciar el acceso gratuito. Recarga e inténtalo otra vez." : "Free access could not be started. Reload and try again.");
    } finally { setBusy(false); }
  }

  async function leaveGuestSession() {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/guest-session", { method: "DELETE", headers: { "content-type": "application/json" } });
      if (!response.ok) throw new Error(es ? "No se pudo cerrar el acceso de invitado. Inténtalo de nuevo." : "We could not end guest access. Please try again.");
      setGuestActive(false);
      window.dispatchEvent(new CustomEvent("cbm:guest-session"));
      window.location.assign("/");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : (es ? "No se pudo cerrar el acceso de invitado. Inténtalo de nuevo." : "We could not end guest access. Please try again."));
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
      setNotice(es ? "No se pudo abrir la página de tu suscripción." : "Could not open your subscription page.");
    }
  }

  async function deleteAccount() {
    const confirmed = window.confirm(es
      ? "¿Eliminar la cuenta? Se borrarán tus proyectos y datos sincronizados, y perderás el acceso a tus compras desde esta cuenta. Esta acción no se puede deshacer."
      : "Delete your account? Your synced projects and account data will be erased, and you will lose access to purchases from this account. This cannot be undone.");
    if (!confirmed) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "delete" }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) {
        if (result.error === "CANCEL_SUBSCRIPTION_FIRST") throw new Error(es ? "Cancela primero tu suscripción desde Cuenta." : "Cancel your subscription from Account first.");
        throw new Error(es ? "No se pudo eliminar la cuenta." : "Account could not be deleted.");
      }
      setUser(null); setAccess(null); setEmail(""); setPassword("");
      window.dispatchEvent(new CustomEvent("cbm:auth-change", { detail: { signedIn: false } }));
      window.location.assign("/");
    } catch (error) { setNotice(error instanceof Error ? error.message : (es ? "No se pudo eliminar la cuenta." : "Account could not be deleted.")); }
    finally { setBusy(false); }
  }

  const purchaseLabel = purchase === "desktop" ? (es ? "CBM Desktop · licencia permanente" : "CBM Desktop · permanent license") : purchase === "web_pro" ? (es ? "Web Pro · suscripción mensual" : "Web Pro · monthly subscription") : "";
  const selectedProduct = purchase ? products.find((product) => product.billingType === (purchase === "web_pro" ? "recurring" : "onetime")) : undefined;
  const selectedPriceCents = selectedProduct?.price ?? (purchase === "desktop" ? 49900 : purchase === "web_pro" ? 1499 : undefined);
  const selectedPrice = selectedPriceCents !== undefined ? new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: selectedProduct?.currency ?? "USD", maximumFractionDigits: 2 }).format(selectedPriceCents * (purchase === "desktop" ? units : 1) / 100) : null;
  const pageDescription = purchase
    ? user
      ? es ? "Revisa el plan y el valor. La compra quedará asociada a esta cuenta." : "Review the plan and price. Your purchase will be linked to this account."
      : es ? "Crea una cuenta o inicia sesión para continuar con la compra." : "Create an account or sign in to continue with your purchase."
    : checkoutOrderRef
      ? es ? "Al entrar, revisaremos el estado de tu acceso." : "Sign in to review your access status."
      : user
        ? es ? "Administra tus proyectos, compras y equipos desde aquí." : "Manage your projects, purchases, and devices here."
        : registering
          ? es ? "Verifica tu correo para guardar proyectos y administrar tus compras." : "Verify your email to sync projects and manage purchases."
          : guestActive && guestAccountMode === "none"
            ? es ? "Tus proyectos de invitado están guardados en este navegador." : "Your guest projects are saved in this browser."
            : es ? "Inicia sesión para abrir tus proyectos. También puedes entrar como invitado, sin crear una cuenta." : "Sign in to open your projects, or continue as a guest without creating an account.";
  return <main className="min-h-[75vh] bg-[#f4f6f3] px-4 py-8 sm:px-8 sm:py-14">
    <section className="mx-auto max-w-6xl">
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-800">CBM by Rekov <span className="mx-2 text-slate-300">/</span>{view === "access" ? (es ? "Acceso" : "Access") : (es ? "Cuenta" : "Account")}</p>
    {!sessionResolved ? <div role="status" aria-live="polite" className="mt-6 border border-slate-200 bg-white px-5 py-8 text-sm text-slate-600 shadow-[0_18px_50px_-36px_rgba(15,23,42,.45)] sm:px-8">{es ? "Comprobando tu acceso…" : "Checking your access…"}</div> : <>
    <div className="mt-6 grid items-start gap-8 lg:grid-cols-[.9fr_1.1fr] lg:gap-14">
      <div className="min-w-0 lg:pt-4"><h1 className="max-w-xl text-3xl font-semibold leading-tight tracking-[-.03em] text-slate-950 sm:text-4xl">{user ? purchase ? (es ? "Confirma tu compra." : "Review your purchase.") : (es ? "Tu cuenta CBM." : "Your CBM account.") : purchase ? (es ? "Continúa con tu cuenta." : "Continue with your account.") : checkoutOrderRef ? (es ? "Continúa con tu compra." : "Continue with your purchase.") : registering ? (es ? "Crea tu cuenta." : "Create your account.") : guestActive && guestAccountMode === "none" ? (es ? "Tu acceso a CBM Free." : "Your CBM Free access.") : (es ? "Entra a CBM." : "Sign in to CBM.")}</h1><p className="mt-4 max-w-lg text-base leading-7 text-slate-600">{pageDescription}</p>
        {purchase ? <div className="mt-7 border-l-2 border-emerald-600 bg-white px-5 py-4"><p className="text-xs font-semibold uppercase tracking-[.15em] text-emerald-800">{es ? "Tu selección" : "Your selection"}</p><p className="mt-2 font-semibold text-slate-950">{purchaseLabel}</p>{purchase === "desktop" ? <p className="mt-1 text-sm text-slate-600">{units} {es ? (units === 1 ? "computador · pago único" : "computadores · pago único") : (units === 1 ? "computer · one time" : "computers · one time")}</p> : null}{selectedPrice ? <p className="mt-3 text-xl font-semibold text-slate-950">{selectedPrice}<span className="ml-1 text-sm font-normal text-slate-500">{purchase === "web_pro" ? (es ? "/mes" : "/month") : es ? "pago único" : "one time"}</span></p> : null}</div> : guestActive && guestAccountMode === "none" ? <div className="mt-7 border-l-2 border-emerald-600 bg-white px-5 py-4"><p className="text-sm font-semibold text-slate-950">{es ? "Estás usando CBM gratis en este navegador." : "You are using CBM Free in this browser."}</p><button type="button" disabled={busy} onClick={() => void leaveGuestSession()} className="mt-3 text-sm font-semibold text-slate-600 underline underline-offset-4">{es ? "Salir del modo invitado" : "Exit guest mode"}</button></div> : null}
      </div>
      <div className="border border-slate-200 bg-white p-5 shadow-[0_18px_50px_-36px_rgba(15,23,42,.45)] sm:p-8">
        {user ? <>
          <p className="text-xs font-semibold uppercase tracking-[.15em] text-emerald-800">{es ? "Sesión activa" : "Signed in"}</p><p className="mt-2 break-all text-lg font-semibold text-slate-950">{user.email}</p>
          {access ? <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-slate-200 py-4 text-sm"><div><dt className="text-slate-500">{es ? "Plan web" : "Web plan"}</dt><dd className="mt-1 font-semibold">{access.webProActive ? "Web Pro" : "Web Free"}</dd></div><div><dt className="text-slate-500">{es ? "Proyectos en nube" : "Cloud projects"}</dt><dd className="mt-1 font-semibold">{access.cloudProjects}/{access.cloudProjectLimit}</dd></div><div><dt className="text-slate-500">{es ? "Licencias Desktop" : "Desktop licenses"}</dt><dd className="mt-1 font-semibold">{access.desktopInstallations}</dd></div><div><dt className="text-slate-500">{es ? "Computadores activados" : "Activated computers"}</dt><dd className="mt-1 font-semibold">{access.desktopDevicesUsed ?? 0}/{access.desktopInstallations}</dd></div></dl> : null}
          {purchase ? <div className="mt-5 border-l-2 border-emerald-700 bg-emerald-50/60 p-4 sm:p-5"><p className="text-sm leading-6 text-slate-700">{es ? "El pago se asociará a esta cuenta. Revisa el valor antes de continuar." : "Payment will be linked to this account. Review the price before continuing."}</p><div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" disabled={busy || !selectedProduct} onClick={() => void startCheckout(user, purchase, units)} className="min-h-11 max-w-full bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-50">{busy ? (es ? "Abriendo el pago…" : "Opening checkout…") : es ? "Continuar al pago" : "Continue to payment"}</button><a href="/account" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-slate-600 underline underline-offset-4">{es ? "Cancelar" : "Cancel"}</a></div></div> : null}
          {access && access.desktopInstallations > 0 ? <section className="mt-6 border-t border-slate-200 pt-5"><h2 className="text-sm font-semibold text-slate-950">{es ? "Descargar CBM Desktop" : "Download CBM Desktop"}</h2><p className="mt-1 text-xs leading-5 text-slate-500">{es ? "Elige el instalador para tu equipo. Inicia sesión al abrir la aplicación." : "Choose the installer for your computer. Sign in when you open the app."}</p><div className="mt-3 flex flex-wrap gap-2"><a className="border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-slate-900" href="/api/billing/desktop-download?platform=windows-x64">Windows · EXE</a><a className="border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-slate-900" href="/api/billing/desktop-download?platform=windows-x64-msi">Windows · MSI</a><a className="border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-slate-900" href="/api/billing/desktop-download?platform=linux-x64-appimage">Linux · AppImage</a><a className="border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-slate-900" href="/api/billing/desktop-download?platform=linux-x64-deb">Linux · DEB</a></div><Link className="mt-4 inline-flex text-xs font-semibold text-emerald-800 underline underline-offset-2" href="/desktop">{es ? "Administrar equipos" : "Manage computers"}</Link></section> : null}
          <div className="mt-5 flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={() => void refreshAccess().catch(() => setNotice(es ? "No se pudo actualizar el estado de compra." : "Could not refresh purchase status."))} className="border border-slate-300 px-4 py-2 text-sm font-semibold">{es ? "Validar compras" : "Refresh purchases"}</button>{access?.webProActive ? <button type="button" disabled={busy} onClick={() => void manageSubscription()} className="border border-slate-300 px-4 py-2 text-sm font-semibold">{es ? "Administrar suscripción" : "Manage subscription"}</button> : null}<button type="button" disabled={busy} onClick={() => void logout()} className="px-4 py-2 text-sm font-semibold text-slate-600">{es ? "Cerrar sesión" : "Sign out"}</button></div>
          <div className="mt-6 grid min-w-0 gap-x-6 gap-y-2 border-t border-slate-200 pt-5 sm:grid-cols-2 sm:items-center"><button type="button" disabled={busy} onClick={() => void deleteAccount()} className="min-h-11 min-w-0 justify-self-start whitespace-normal break-words text-left text-xs leading-5 text-red-700 underline underline-offset-2">{es ? "Eliminar mi cuenta y datos sincronizados" : "Delete my account and synced data"}</button><Link href="/dashboard" className="inline-flex min-h-11 min-w-0 items-center justify-self-start whitespace-normal break-words text-sm font-semibold text-emerald-800 underline underline-offset-4 sm:justify-self-end">{es ? "Abrir mis proyectos" : "Open my projects"}</Link></div>
        </> : guestActive && guestAccountMode === "none" && !purchase && !checkoutOrderRef ? <>
          <p className="text-xs font-semibold uppercase tracking-[.15em] text-emerald-800">{es ? "Acceso gratis" : "Free access"}</p>
          <h2 className="mt-2 text-2xl font-semibold text-slate-950">{es ? "Sesión de invitado activa" : "Guest session active"}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{es ? "Tus planes se guardan en este navegador. Crea una cuenta si quieres sincronizarlos y administrar compras." : "Your plans are saved in this browser. Create an account to sync them and manage purchases."}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2"><Link href="/dashboard" className="inline-flex min-h-12 items-center justify-center bg-slate-950 px-5 py-3 text-sm font-semibold text-white">{es ? "Continuar a CBM" : "Continue to CBM"}</Link><button type="button" onClick={() => { setGuestAccountMode("login"); setRegistering(false); }} className="min-h-12 border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">{es ? "Iniciar sesión" : "Sign in"}</button><button type="button" onClick={() => { setGuestAccountMode("register"); setRegistering(true); }} className="min-h-12 border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800 sm:col-span-2">{es ? "Crear cuenta" : "Create account"}</button></div>
        </> : <>
          {!sessionUnavailable && !purchase && !checkoutOrderRef && !guestActive && !verifyingEmail ? <div className="mb-6 border-b border-slate-200 pb-5"><button type="button" disabled={busy} onClick={() => void continueAsGuest()} className="min-h-12 w-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50">{busy ? (es ? "Un momento…" : "Please wait…") : (es ? "Continuar gratis como invitado" : "Continue free as guest")}</button><p className="mt-2 text-center text-xs leading-5 text-slate-500">{es ? "Sin cuenta. Tus planes quedan guardados en este navegador." : "No account needed. Your plans stay in this browser."}</p><p className="mt-4 text-center text-xs font-semibold uppercase tracking-[.12em] text-slate-400">{es ? "O entra con tu cuenta" : "Or sign in to your account"}</p></div> : null}
          <div className="mb-6 border-b border-slate-200 pb-4"><h2 className="font-semibold text-slate-950">{purchase ? (registering ? (es ? "Crea una cuenta" : "Create an account") : (es ? "Inicia sesión" : "Sign in")) : registering ? (es ? "Crear cuenta" : "Create account") : (es ? "Iniciar sesión" : "Sign in")}</h2><p className="mt-1 text-xs text-slate-500">{purchase ? (es ? "La compra quedará asociada a tu cuenta." : "Your purchase will be linked to your account.") : (es ? "Tus proyectos sincronizados y compras quedan en tu cuenta." : "Your synced projects and purchases stay with your account.")}</p></div>
          <form className="grid gap-5" onSubmit={(event) => { event.preventDefault(); void authenticate(verifyingEmail ? "verify" : resettingPassword ? "reset_password" : registering ? "register" : "login"); }}>
            <label className="grid gap-2 text-sm font-medium text-slate-800">{es ? "Correo electrónico" : "Email address"}<input className="h-12 w-full min-w-0 border border-slate-300 bg-white px-3 text-base text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15" type="email" autoComplete="email" placeholder="tu@empresa.com" required readOnly={verifyingEmail} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            {(verifyingEmail || resettingPassword) ? <label className="grid gap-2 text-sm font-medium text-slate-800">{resettingPassword ? (es ? "Código de recuperación" : "Recovery code") : (es ? "Código de verificación" : "Verification code")}<input className="h-12 w-full border border-slate-300 bg-white px-3 font-mono text-lg tracking-[.25em] text-slate-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))} /><span className="text-sm font-normal text-slate-500">{es ? "El código vence en 10 minutos." : "The code expires in 10 minutes."}</span></label> : null}
            {(!verifyingEmail || resettingPassword) ? <label className="grid gap-2 text-sm font-medium text-slate-800">{resettingPassword ? (es ? "Nueva contraseña" : "New password") : (es ? "Contraseña" : "Password")}<input className="h-12 w-full min-w-0 border border-slate-300 bg-white px-3 text-base text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15" type="password" autoComplete={registering || resettingPassword ? "new-password" : "current-password"} minLength={registering || resettingPassword ? 12 : undefined} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />{registering || resettingPassword ? <span className="text-sm font-normal text-slate-500">{es ? "Mínimo 12 caracteres." : "At least 12 characters."}</span> : null}</label> : null}
            <div className="mt-1 grid gap-3 sm:grid-cols-[1fr_auto]"><button type="submit" disabled={busy || !email || (verifyingEmail ? verificationCode.length !== 6 : resettingPassword ? verificationCode.length !== 6 || password.length < 12 : !password)} className="min-h-12 bg-slate-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{busy ? (es ? "Un momento…" : "Please wait…") : verifyingEmail ? (es ? "Verificar correo" : "Verify email") : resettingPassword ? (es ? "Cambiar contraseña" : "Reset password") : purchase ? (registering ? (es ? "Crear cuenta" : "Create account") : (es ? "Iniciar sesión" : "Sign in")) : registering ? (es ? "Crear cuenta" : "Create account") : (es ? "Iniciar sesión" : "Sign in")}</button>{verifyingEmail ? <button type="button" disabled={busy || !password} onClick={() => void authenticate("register")} className="min-h-12 border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-900">{es ? "Enviar otro código" : "Resend code"}</button> : resettingPassword ? <button type="button" disabled={busy} onClick={() => void authenticate("forgot_password")} className="min-h-12 border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800">{es ? "Enviar otro código" : "Resend code"}</button> : purchase || view === "account" || view === "access" || guestAccountMode !== "none" ? <button type="button" disabled={busy} onClick={() => setRegistering((value) => !value)} className="min-h-12 border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-900">{registering ? (es ? "Ya tengo cuenta" : "I already have an account") : (es ? "Crear cuenta" : "Create account")}</button> : null}</div>
          </form>
          {!registering && !verifyingEmail && !resettingPassword ? <button type="button" disabled={busy || !email} onClick={() => void authenticate("forgot_password")} className="mt-3 text-sm font-semibold text-emerald-800 underline underline-offset-4 disabled:opacity-50">{es ? "¿Olvidaste tu contraseña?" : "Forgot your password?"}</button> : null}
          {resettingPassword ? <button type="button" disabled={busy} onClick={() => { setResettingPassword(false); setVerificationCode(""); setPassword(""); setNotice(""); }} className="mt-3 text-sm font-semibold text-slate-600 underline underline-offset-4">{es ? "Volver a iniciar sesión" : "Back to sign in"}</button> : null}
          {guestActive && guestAccountMode !== "none" && !verifyingEmail ? <button type="button" onClick={() => setGuestAccountMode("none")} className="mt-4 min-h-11 text-sm font-semibold text-slate-600 underline underline-offset-4">{es ? "Volver al acceso de invitado" : "Back to guest access"}</button> : null}
        </>}
        {checkoutOrderRef && !user ? <p role="status" className="mt-4 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700">{checkoutWasCancelled ? (es ? "Si alcanzaste a completar el pago, inicia sesión con ese correo para revisar el estado. Si no, tu plan no cambia." : "If you completed payment, sign in with that email to check its status. Otherwise, your plan stays unchanged.") : (es ? "Inicia sesión con el correo que usaste al comprar. Consultaremos el pago y activaremos el acceso en esta cuenta." : "Sign in with the email you used at checkout. We will check the payment and activate access on this account.")}</p> : null}
        {notice ? <div role="status" className="mt-4 border-l-2 border-emerald-700 pl-3 text-sm text-slate-700"><p>{notice}</p>{sessionUnavailable ? <button type="button" onClick={() => window.location.reload()} className="mt-2 block font-semibold text-emerald-900 underline underline-offset-4">{es ? "Volver a intentar" : "Try again"}</button> : null}{checkoutOrderRef && user && !checkingReturn.current ? <button type="button" onClick={() => void reconcileCheckout(checkoutOrderRef)} className="mt-2 block font-semibold text-emerald-900 underline underline-offset-4">{es ? "Volver a revisar mi compra" : "Check my purchase again"}</button> : null}</div> : null}
      </div>
    </div>
    {view === "account" && !purchase && !user && !guestActive ? <div className="mt-8 flex flex-wrap gap-4 border-t border-slate-200 pt-5 text-sm"><Link href="/pricing" className="font-semibold text-emerald-800 underline underline-offset-4">{es ? "Ver planes" : "View plans"}</Link></div> : null}
    {view === "account" && !purchase && ((user && access) || guestActive) ? <section aria-labelledby="account-upgrades" className="mt-8 border-t border-slate-200 pt-6">
      <div className="mb-4"><h2 id="account-upgrades" className="text-lg font-semibold text-slate-950">{es ? "Más opciones para tu cuenta" : "More options for your account"}</h2><p className="mt-1 text-sm leading-6 text-slate-600">{es ? "Elige una opción. Antes de pagar, confirma el acceso y el precio." : "Choose an option. Review the access and price before paying."}</p></div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(!user || !access?.webProActive) ? <article className="border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">Web Pro</p><p className="mt-2 text-sm text-slate-600">{es ? "Uso web sin anuncios ni límites diarios de planificación." : "Ad-free web access with no daily planning limits."}</p><a href="/account?buy=web_pro" className="mt-4 inline-flex min-h-10 items-center bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">{es ? "Ver Web Pro" : "View Web Pro"}</a></article> : null}
        <article className="border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">CBM Desktop</p><p className="mt-2 text-sm text-slate-600">{es ? "Licencia permanente para un computador. Puedes comprar licencias adicionales por equipo." : "Permanent license for one computer. You can buy additional licenses per computer."}</p><a href="/account?buy=desktop&units=1" className="mt-4 inline-flex min-h-10 items-center border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-900 hover:border-slate-900">{es ? "Ver licencia Desktop" : "View Desktop license"}</a></article>
      </div>
    </section> : null}
    </>}
    </section>
  </main>;
}


function safeNextPath(path: string | null) {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  try { return new URL(path, window.location.origin).origin === window.location.origin ? path : null; }
  catch { return null; }
}
