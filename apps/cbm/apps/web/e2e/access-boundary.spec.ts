import { expect, test } from "@playwright/test";

test("marketing home stays separate from the workspace and presents the plans", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Comprueba qué cabe antes de coordinar el cargue|Know what fits before loading day/i })).toBeVisible();
  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Precios|Pricing/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Iniciar sesión|Sign in/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Planificador|Planner|Calculadora|Calculator/i })).toHaveCount(0);
  await expect(page.locator("main input, main select, main textarea, main button")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Ajusta la carga y mira cómo cambia el acomodo|Change the cargo and see the arrangement update/i })).toHaveCount(0);
  await expect(page.getByText(/Sin cuenta para empezar; los planes quedan guardados en este navegador|Start without an account; plans stay saved in this browser/i)).toBeVisible();
  await expect(page.getByText("Web · Free", { exact: true })).toBeVisible();
  await expect(page.getByText("Web · Pro", { exact: true })).toBeVisible();
  // Spanish uses the localized category name; English retains the product label.
  await expect(page.getByText(/(Escritorio · Pago único|Desktop · One-time payment)/i)).toBeVisible();
  await expect(page.getByText(/Hasta 5 planificaciones al día|Up to 5 plans per day/i)).toBeVisible();
  await expect(page.getByText(/1 optimización avanzada al día|1 advanced optimization per day/i)).toBeVisible();
  await expect(page.getByText(/Hasta 200 proyectos sincronizados|Up to 200 synced projects/i)).toBeVisible();
  await expect(page.getByText(/Instaladores para Windows y Linux|Installers for Windows and Linux/i)).toBeVisible();
});

test("pricing shows a loading state while the current products are fetched", async ({ page }) => {
  let authRequests = 0;
  await page.route("**/api/auth", (route) => {
    authRequests += 1;
    return route.fulfill({ json: { configured: true, user: null, guestActive: false } });
  });
  await page.route("**/api/billing/products", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.fulfill({ json: { products: [
      { id: "web-pro-test", name: "CBM Web Pro", price: 1499, currency: "USD", billingType: "recurring", billingPeriod: "every-month" },
      { id: "desktop-test", name: "CBM Desktop", price: 49900, currency: "USD", billingType: "onetime", billingPeriod: "once" },
    ] } });
  });
  await page.goto("/pricing");
  await expect(page.getByRole("status").filter({ hasText: /Consultando el plan|Checking plan/i })).toHaveCount(2);
  await expect(page.getByText(/No se pudo cargar este plan|This plan could not be loaded/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Elegir Web Pro|Choose Web Pro/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Comprar CBM Desktop|Buy CBM Desktop/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Elegir Web Pro|Choose Web Pro/i })).toHaveAttribute("href", "/login?buy=web_pro");
  await expect(page.getByRole("link", { name: /Comprar CBM Desktop|Buy CBM Desktop/i })).toHaveAttribute("href", "/login?buy=desktop&units=1");
  expect(authRequests).toBe(0);
});

test("public marketing navigation does not request client session state", async ({ page }) => {
  let authRequests = 0;
  await page.route("**/api/auth", async (route) => {
    authRequests += 1;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ json: { configured: true, user: null, guestActive: false } });
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Precios|Pricing/i })).toBeVisible({ timeout: 750 });
  await expect(nav.getByRole("link", { name: /Iniciar sesión|Sign in/i })).toBeVisible({ timeout: 750 });
  await expect(nav.getByRole("link", { name: /Planificador|Planner/i })).toHaveCount(0);
  expect(authRequests).toBe(0);
});

test("free access passes through the access screen and persists a guest session", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Probar gratis|Try it free/i }).first().click();
  await expect(page).toHaveURL(/\/login\?next=%2Fplanner/);
  await page.setViewportSize({ width: 390, height: 844 });
  const guestEntry = page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i });
  await expect(guestEntry).toBeVisible();
  expect((await guestEntry.boundingBox())?.y ?? Infinity).toBeLessThan(844);

  await guestEntry.click();
  await expect(page).toHaveURL(/\/planner$/, { timeout: 30_000 });
  await expect.poll(async () => page.context().cookies()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "cbm_guest", httpOnly: true }),
  ]));
  const guestPacking = await page.evaluate(async () => {
    const response = await fetch("/api/pack", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    return { status: response.status, body: await response.json() as { error?: string } };
  });
  expect(guestPacking).toEqual({ status: 400, body: expect.objectContaining({ error: "INVALID_PACK_REQUEST" }) });

  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await page.goto("/account");
  await expect(page.getByText(/Sesión de invitado activa|Guest session active/i)).toBeVisible();
  await page.getByRole("button", { name: /Salir del modo invitado|Exit guest mode/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /Comprueba qué cabe antes de coordinar el cargue|Know what fits before loading day/i })).toBeVisible();
});

test("account waits for the persisted guest session before showing account actions", async ({ page }) => {
  await page.goto("/");
  const created = await page.evaluate(async () => {
    const response = await fetch("/api/guest-session", { method: "POST" });
    return response.ok;
  });
  expect(created).toBe(true);
  await page.route("**/api/auth", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({ json: { configured: true, user: null, guestActive: true } });
  });
  await page.goto("/account");
  await expect(page.getByRole("status")).toContainText(/Comprobando tu acceso|Checking your access/i);
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toHaveCount(0);
  await expect(page.getByText(/Sesión de invitado activa|Guest session active/i)).toBeVisible();
  await expect(page.getByRole("link", { name: /Ver Web Pro|View Web Pro/i })).toBeVisible();
});

test("authenticated account copy reflects the active session", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.route("**/api/auth", (route) => route.request().method() === "GET"
    ? route.fulfill({ json: { configured: true, user: { id: "account-copy-test", email: "buyer@example.com" }, guestActive: false } })
    : route.continue());
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: {
    plan: "free", webProActive: false, currentPeriodEnd: null, cloudProjects: 0,
    cloudProjectLimit: 10, desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: true,
  } }));

  await page.goto("/account");
  await expect(page.getByText("Administra tus proyectos, compras y equipos desde aquí.")).toBeVisible();
  await expect(page.getByText("Inicia sesión para abrir tus proyectos.")).toHaveCount(0);
  await expect(page.getByText("También puedes entrar como invitado, sin crear una cuenta.")).toHaveCount(0);
});

test("sign-in state stays visible and reports an error when sign out cannot reach the account service", async ({ page }) => {
  await page.route("**/api/auth", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { configured: true, user: { id: "logout-failure-test", email: "buyer@example.com" }, guestActive: false } });
    return route.fulfill({ status: 503, json: { error: "ACCOUNT_STORAGE_UNAVAILABLE" } });
  });
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: {
    plan: "free", webProActive: false, currentPeriodEnd: null, cloudProjects: 0,
    cloudProjectLimit: 10, desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: true,
  } }));

  await page.goto("/login");
  await expect(page.getByText("buyer@example.com")).toBeVisible();
  await page.getByRole("button", { name: /Cerrar sesión|Sign out/i }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("buyer@example.com")).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/No se pudo cerrar la sesión|We could not sign you out/i);
});

test("guest access stays active and reports an error when ending the session fails", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Probar gratis|Try it free/i }).first().click();
  await page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i }).click();
  await expect(page).toHaveURL(/\/planner$/, { timeout: 30_000 });
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: null, guestActive: true } }));
  await page.route("**/api/guest-session", (route) => route.request().method() === "DELETE"
    ? route.fulfill({ status: 503, json: { error: "GUEST_SESSION_UNAVAILABLE" } })
    : route.continue());

  await page.goto("/account");
  await expect(page.getByText(/Sesión de invitado activa|Guest session active/i)).toBeVisible();
  await page.getByRole("button", { name: /Salir del modo invitado|Exit guest mode/i }).click();

  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText(/Sesión de invitado activa|Guest session active/i)).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/No se pudo cerrar el acceso de invitado|We could not end guest access/i);
});

test("private app routes require guest or account access", async ({ page }) => {
  await page.goto("/planner");
  await expect(page).toHaveURL(/\/login\?next=%2Fplanner$/);
});

test("shared plan links pass through access and use workspace navigation", async ({ page }) => {
  await page.route("**/api/share/access-boundary-test", (route) => route.fulfill({ status: 404, json: { error: "NOT_FOUND" } }));
  await page.goto("/planner/share/access-boundary-test");
  await expect(page).toHaveURL(/\/login\?next=%2Fplanner%2Fshare%2Faccess-boundary-test$/);
  await page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i }).click();
  await expect(page).toHaveURL(/\/planner\/share\/access-boundary-test$/, { timeout: 30_000 });

  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Planificador|Planner/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Precios|Pricing/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("a forged guest cookie cannot open the app or use the planner API", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm_guest", value: `123e4567-e89b-42d3-a456-426614174000.${Math.floor(Date.now() / 1000)}.${"0".repeat(64)}`, url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000", httpOnly: true }]);
  await page.goto("/planner");
  await expect(page).toHaveURL(/\/login\?next=%2Fplanner$/);
  const status = await page.evaluate(async () => {
    const response = await fetch("/api/pack", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    return response.status;
  });
  expect(status).toBe(401);
});

test("an unverifiable account session is preserved until the account service can respond", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm_session", value: "A".repeat(43), url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000", httpOnly: true }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login\?session=unavailable$/);
  await expect(page.getByText(/No podemos validar tu sesión en este momento|cannot validate your session right now/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Volver a intentar|Try again/i })).toBeVisible();
  expect(await page.context().cookies()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "cbm_session", value: "A".repeat(43) }),
  ]));

  await page.context().clearCookies();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Comprueba qué cabe antes de coordinar el cargue|Know what fits before loading day/i })).toBeVisible();
  await expect(page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i }).getByRole("link", { name: /Precios|Pricing/i })).toBeVisible();
});

test("a temporarily unavailable account check keeps the sign-in retry state and hides guest downgrade", async ({ page }) => {
  await page.route("**/api/auth", (route) => route.fulfill({ status: 503, json: { error: "ACCOUNT_STORAGE_UNAVAILABLE" } }));
  await page.goto("/login?session=unavailable&next=%2Fplanner");

  await expect(page.getByText(/no podemos validar tu sesión en este momento|cannot validate your session right now/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Volver a intentar|Try again/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toHaveCount(0);
});

test("a visitor with no account session can still start Free when account services are unavailable", async ({ page }) => {
  await page.route("**/api/auth", (route) => route.fulfill({ status: 503, json: { error: "ACCOUNT_STORAGE_UNAVAILABLE" } }));
  await page.goto("/login?next=%2Fplanner");

  await expect(page.getByText(/puedes intentarlo de nuevo o continuar gratis como invitado|try again or continue free as a guest/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toBeVisible();
});

test("packing and usage APIs cannot create or use an anonymous workspace session", async ({ page }) => {
  await page.goto("/");
  const responses = await page.evaluate(async () => {
    const [usage, packing, share, revoke] = await Promise.all([
      fetch("/api/billing/usage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: "planner", phase: "check" }) }),
      fetch("/api/pack", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
      fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ payload: "{}" }) }),
      fetch("/api/share/1234567890abcdef1234567890abcdef", { method: "DELETE" }),
    ]);
    return { usage: usage.status, packing: packing.status, share: share.status, revoke: revoke.status };
  });
  expect(responses).toEqual({ usage: 401, packing: 401, share: 401, revoke: 401 });
  expect(await page.context().cookies()).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "cbm_guest" }),
  ]));
});

test("legacy free-entry route sends visitors through the access screen", async ({ page }) => {
  await page.goto("/start");
  await expect(page).toHaveURL(/\/login\?next=%2Fplanner$/);
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toBeVisible();
});

test("guest session opens a focused app navigation and keeps marketing out of the workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Probar gratis|Try it free/i }).first().click();
  await page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i }).click();
  await expect(page).toHaveURL(/\/planner$/);
  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Planificador|Planner/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Guías|Guides/i })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: /Cotizaciones|Quotes/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Cuenta|Account/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Precios|Pricing/i })).toHaveCount(0);
  await expect(nav.getByText(/Información del producto|Product information/i)).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const menuToggle = page.locator(".mobile-nav > summary");
  await expect(menuToggle).toBeVisible();
  await expect(page.locator(".mobile-nav-panel")).toBeHidden();
  await menuToggle.click();
  await expect(page.locator(".mobile-nav")).toHaveAttribute("open", "");
  await expect(page.locator(".mobile-nav-panel")).toBeVisible();
  const actions = page.locator(".planner-heading-actions");
  await expect(actions).toHaveCSS("display", "grid");
  expect(await actions.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await actions.evaluate((element) => element.clientWidth));
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/guides");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/disclaimer");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/legal/terms");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/es-blog/fcl-vs-lcl");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("a guest cannot reopen storefront pricing and can start an account-bound purchase", async ({ page }) => {
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: null, guestActive: true } }));
  await page.route("**/api/billing/products", (route) => route.fulfill({ json: { products: [
    { id: "web-pro-test", name: "CBM Web Pro", price: 1499, currency: "USD", billingType: "recurring", billingPeriod: "every-month" },
    { id: "desktop-test", name: "CBM Desktop", price: 49900, currency: "USD", billingType: "onetime", billingPeriod: "once" },
  ] } }));
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));

  await page.goto("/pricing");
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/account");
  await expect(page.getByRole("heading", { name: /Más opciones para tu cuenta|More options for your account/i })).toBeVisible();
  await page.getByRole("link", { name: /Ver licencia Desktop|View Desktop license/i }).click();
  await expect(page).toHaveURL(/\/account\?buy=desktop&units=1$/);
  await expect(page.getByText(/CBM Desktop · licencia permanente|CBM Desktop · permanent license/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Crear cuenta|Create account/i })).toBeVisible();
});

test("workspace navigation is present while account status is loading", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.route("**/api/auth", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ json: { configured: true, user: null, guestActive: true } });
  });
  await page.goto("/planner");
  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Planificador|Planner/i })).toBeVisible({ timeout: 750 });
  await expect(nav.getByRole("link", { name: /Guías|Guides/i })).toHaveCount(0);
});

test("guest dashboard gives a clear first action and fits mobile width", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Probar gratis|Try it free/i }).first().click();
  await page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: /Tus planes de carga|Your cargo plans/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Nuevo plan|New plan/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Crear mi primer plan|Create my first plan/i })).toBeVisible();
  await page.screenshot({ path: "/tmp/cbm-guest-dashboard.png", fullPage: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByRole("heading", { name: /Tus planes de carga|Your cargo plans/i })).toBeVisible();
  expect(await page.locator("body").evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(360);
});

test("Adsterra tags are served from a real publisher-origin document", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Probar gratis|Try it free/i }).first().click();
  await page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i }).click();
  await expect(page).toHaveURL(/\/planner$/);
  const frame = await page.request.get("/ad-frame/leaderboard.html");
  expect(frame.status()).toBe(200);
  expect(frame.headers()["content-type"]).toContain("text/html");
  const markup = await frame.text();
  expect(markup).toContain("atOptions");
  expect(markup).toContain("8f46bb5ee90b027497c19ac29801c16b");
  const invalidFrame = await page.request.get("/ad-frame/not-a-tag.html");
  expect(invalidFrame.status()).toBe(404);
});

test("public guides receive a responsive free ad placement", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: { adsEnabled: true } }));
  await page.goto("/guides");
  const ad = page.locator('aside[aria-label="Publicidad"] iframe');
  await expect(ad).toHaveAttribute("src", "/ad-frame/mobile.html");

  await page.setViewportSize({ width: 640, height: 844 });
  await expect(ad).toHaveAttribute("src", "/ad-frame/wide.html");

  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(ad).toHaveAttribute("src", "/ad-frame/native.html");
});

test("account app suppresses free placements when its access response disables ads", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: { adsEnabled: false } }));
  await page.goto("/planner");
  await expect(page.getByRole("heading", { name: /Planificador de carga|Load planner/i })).toBeVisible();
  await expect(page.locator('aside[aria-label="Publicidad"]')).toHaveCount(0);
});

test("a desktop purchase requires an account and never offers guest access", async ({ page }) => {
  await page.goto("/account?buy=desktop&units=3");
  await expect(page.getByText(/3 computadores · pago único|3 computers · one time/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Crear cuenta|Create account/i })).toBeVisible();
});

test("account registration stays pending until the email code is verified", async ({ page }) => {
  let lastAction = "";
  await page.route("**/api/auth", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { configured: true, user: null, guestActive: false } });
      return;
    }
    const body = route.request().postDataJSON() as { action?: string };
    lastAction = body.action ?? "";
    if (lastAction === "register") {
      await route.fulfill({ status: 202, json: { verificationRequired: true, email: "new-user@example.test" } });
      return;
    }
    await route.fulfill({ status: 400, json: { error: "INVALID_VERIFICATION_CODE" } });
  });

  await page.goto("/login?register=1&next=%2Fplanner");
  await page.getByLabel("Correo electrónico").fill("new-user@example.test");
  await page.getByLabel("Contraseña").fill("long-test-password-2026");
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();

  await expect(page.getByLabel("Código de verificación")).toBeVisible();
  await expect(page.getByText("Te enviamos un código. Revisa tu correo e ingrésalo para activar la cuenta.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar como invitado/i })).toHaveCount(0);
  expect(lastAction).toBe("register");
  expect(await page.context().cookies()).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "cbm_session" }),
  ]));

  await page.getByLabel("Código de verificación").fill("123456");
  await page.getByRole("button", { name: "Verificar correo" }).click();
  await expect(page.getByText("El código no es válido o venció. Solicita uno nuevo.")).toBeVisible();
  expect(lastAction).toBe("verify");
  expect(await page.context().cookies()).not.toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "cbm_session" }),
  ]));
});

test("password recovery is generic and returns the user to the signed-in app", async ({ page }) => {
  let lastAction = "";
  let authenticated = false;
  await page.route("**/api/auth", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { configured: true, user: authenticated ? { id: "recovered-user", email: "recover@example.test" } : null, guestActive: !authenticated } });
      return;
    }
    const body = route.request().postDataJSON() as { action?: string };
    lastAction = body.action ?? "";
    if (lastAction === "forgot_password") {
      await route.fulfill({ status: 202, json: { resetRequested: true } });
      return;
    }
    authenticated = true;
    await route.fulfill({ json: { user: { id: "recovered-user", email: "recover@example.test" } }, headers: { "set-cookie": "cbm_session=recovered-test; Path=/; HttpOnly; SameSite=Lax" } });
  });
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: {
    plan: "free", webProActive: false, cloudProjects: 0, cloudProjectLimit: 10,
    desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: true,
  } }));

  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.goto("/account");
  await page.getByRole("button", { name: /^Iniciar sesión$|^Sign in$/i }).click();
  await page.getByLabel("Correo electrónico").fill("recover@example.test");
  await page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click();
  await expect(page.getByText("Si existe una cuenta con ese correo, enviaremos un código de recuperación.")).toBeVisible();
  await expect(page.getByLabel("Código de recuperación")).toBeVisible();
  expect(lastAction).toBe("forgot_password");

  await page.getByLabel("Código de recuperación").fill("123456");
  await page.getByLabel("Nueva contraseña").fill("long-recovered-password-2026");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: /Tus planes de carga|Your cargo plans/i })).toBeVisible();
  expect(lastAction).toBe("reset_password");
  await expect(page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i }).getByRole("link", { name: /Cuenta|Account/i })).toBeVisible();
});

test("a buyer reviews the selection before checkout and stays in the app if checkout cannot start", async ({ page }) => {
  let authenticated = false;
  let checkoutCalls = 0;
  await page.route("**/api/auth", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { configured: true, user: authenticated ? { id: "buyer-test", email: "buyer@example.test" } : null, guestActive: false } });
      return;
    }
    authenticated = true;
    await route.fulfill({ json: { user: { id: "buyer-test", email: "buyer@example.test" } } });
  });
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: {
    plan: "free", webProActive: false, cloudProjects: 0, cloudProjectLimit: 10,
    desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: true,
  } }));
  await page.route("**/api/billing/products", (route) => route.fulfill({ json: { products: [{ id: "desktop-test", billingType: "onetime", price: 49900, currency: "USD" }] } }));
  await page.route("**/api/billing/checkout", (route) => { checkoutCalls += 1; return route.fulfill({ status: 503, json: { error: "CHECKOUT_UNAVAILABLE" } }); });

  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.goto("/account?buy=desktop&units=1");
  await page.getByRole("button", { name: /Ya tengo cuenta|I already have an account/i }).click();
  await page.getByLabel(/Correo electrónico|Email address/i).fill("buyer@example.test");
  await page.getByLabel(/Contraseña|Password/i).fill("correct-horse-battery-staple");
  await page.getByRole("button", { name: /Iniciar sesión|Sign in/i }).first().click();

  await expect(page).toHaveURL(/\/account\?buy=desktop&units=1$/);
  await expect(page.getByText(/CBM Desktop · licencia permanente|CBM Desktop · permanent license/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar al pago|Continue to payment/i })).toBeVisible();
  expect(checkoutCalls).toBe(0);
  await page.getByRole("button", { name: /Continuar al pago|Continue to payment/i }).click();
  await expect(page.getByText(/No se pudo abrir el pago seguro|Could not open secure checkout/i)).toBeVisible();
  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Planificador|Planner/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Cuenta|Account/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Precios|Pricing/i })).toHaveCount(0);
});

test("a successful sign-in continues into the app if billing status is temporarily unavailable", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.route("**/api/auth", (route) => route.fulfill({ json: {
    configured: true,
    user: route.request().method() === "GET" ? null : { id: "signed-in-user", email: "person@example.test" },
    guestActive: true,
  } }));
  await page.route("**/api/billing/access", (route) => route.fulfill({ status: 503, json: { error: "ACCESS_STATUS_UNAVAILABLE" } }));

  await page.goto("/account");
  await page.getByRole("button", { name: /^Iniciar sesión$|^Sign in$/i }).click();
  await page.getByLabel(/Correo electrónico|Email address/i).fill("person@example.test");
  await page.getByLabel(/Contraseña|Password/i).fill("correct-horse-battery-staple");
  await page.getByRole("button", { name: /Iniciar sesión|Sign in/i }).first().click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i }).getByRole("link", { name: /Planificador|Planner/i })).toBeVisible();
});

test("an existing account reviews its selected plan before starting checkout", async ({ page }) => {
  let checkoutCalls = 0;
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: { id: "buyer-test", email: "buyer@example.test" }, guestActive: false } }));
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: {
    plan: "free", webProActive: false, currentPeriodEnd: null, cloudProjects: 0,
    cloudProjectLimit: 10, desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: true,
  } }));
  await page.route("**/api/billing/products", (route) => route.fulfill({ json: { products: [
    { id: "web-pro-test", name: "CBM Web Pro", price: 1499, currency: "USD", billingType: "recurring", billingPeriod: "every-month" },
  ] } }));
  await page.route("**/api/billing/checkout", async (route) => {
    checkoutCalls += 1;
    await route.fulfill({ json: { checkoutUrl: "https://checkout.kelviq.test/session" } });
  });
  await page.route("https://checkout.kelviq.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Checkout test</title>" }));

  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.goto("/account?buy=web_pro");
  await expect(page.getByText(/Web Pro · suscripción mensual|Web Pro · monthly subscription/i)).toBeVisible();
  await expect(page.getByText(/14[.,]99/)).toBeVisible();
  await page.waitForTimeout(300);
  expect(checkoutCalls).toBe(0);
  await page.getByRole("button", { name: /Continuar al pago|Continue to payment/i }).click();
  await expect(page).toHaveURL("https://checkout.kelviq.test/session");
  expect(checkoutCalls).toBe(1);
});

test("returning from checkout without a session is sent to sign in", async ({ page }) => {
  await page.goto("/account?checkout=returned&order=order-test");
  await expect(page.getByText(/Inicia sesión con el correo que usaste al comprar|Sign in with the email you used at checkout/i)).toBeVisible();
  await expect(page).toHaveURL(/\/login\?.*checkout=returned.*order=order-test/);
  await expect(page.getByRole("button", { name: /Continuar gratis como invitado|Continue free as guest/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Iniciar sesión$|^Sign in$/i }).first()).toBeVisible();
});

test("a confirmed checkout refreshes Web Pro access before showing the account", async ({ page }) => {
  let accessChecks = 0;
  let orderChecks = 0;
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: { id: "paid-user", email: "paid@example.test" }, guestActive: true } }));
  await page.route("**/api/billing/access", (route) => {
    accessChecks += 1;
    const active = accessChecks > 1;
    return route.fulfill({ json: {
      plan: active ? "web_pro" : "free", webProActive: active, currentPeriodEnd: null,
      cloudProjects: 0, cloudProjectLimit: active ? 200 : 10,
      desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: !active,
    } });
  });
  await page.route("**/api/billing/order-status", (route) => {
    orderChecks += 1;
    return route.fulfill({ json: { status: "paid", productType: "web_pro", units: 1, entitlementActive: true } });
  });

  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.goto("/account?checkout=returned&order=paid-web-order");

  await expect(page.locator("dl dd").filter({ hasText: "Web Pro" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /Pago confirmado\. Tu cuenta ya tiene el acceso comprado|Payment confirmed\. Your account now has the purchased access/i })).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  expect(orderChecks).toBe(1);
  expect(accessChecks).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("button", { name: /Administrar suscripción|Manage subscription/i })).toBeVisible();
});

test("a cancelled checkout explains that Free access stays unchanged", async ({ page }) => {
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: { id: "cancelled-user", email: "cancelled@example.test" }, guestActive: true } }));
  await page.route("**/api/billing/access", (route) => route.fulfill({ json: {
    plan: "free", webProActive: false, currentPeriodEnd: null, cloudProjects: 0,
    cloudProjectLimit: 10, desktopInstallations: 0, desktopDevicesUsed: 0, adsEnabled: true,
  } }));
  await page.route("**/api/billing/order-status", (route) => route.fulfill({ json: { status: "pending", productType: "web_pro", units: 1, entitlementActive: false } }));

  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.goto("/account?checkout=cancelled&order=cancelled-web-order");

  await expect(page.getByRole("status").filter({ hasText: /No se confirmó el pago\. Tu plan sigue igual|Payment was not confirmed\. Your plan is unchanged/i })).toBeVisible();
  await expect(page.locator("dl dd").filter({ hasText: "Web Free" })).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
});

test("a guest can switch to sign in or account creation from the account area", async ({ page }) => {
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: null, guestActive: true } }));
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: /Sesión de invitado activa|Guest session active/i })).toBeVisible();
  await expect(page.getByText(/Estás usando CBM gratis en este navegador|You are using CBM Free in this browser/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Salir del modo invitado|Exit guest mode/i })).toBeVisible();
  await page.getByRole("button", { name: /^Iniciar sesión$|^Sign in$/i }).click();
  await expect(page.getByRole("heading", { name: /Entra a CBM\.|Sign in to CBM\./i })).toBeVisible();
  await expect(page.getByLabel(/Correo electrónico|Email address/i)).toBeVisible();
  await page.getByRole("button", { name: /Volver al acceso de invitado|Back to guest access/i }).click();
  await page.getByRole("button", { name: /^Crear cuenta$|^Create account$/i }).click();
  await expect(page.getByRole("heading", { name: /Crea tu cuenta\.|Create your account\./i })).toBeVisible();
  await expect(page.getByLabel(/Correo electrónico|Email address/i)).toBeVisible();
});

test("a guest choosing a desktop license sees the account form, not the guest workspace prompt", async ({ page }) => {
  await page.route("**/api/auth", (route) => route.fulfill({ json: { configured: true, user: null, guestActive: true } }));
  await page.goto("/");
  await page.evaluate(() => fetch("/api/guest-session", { method: "POST" }));

  await page.goto("/account?buy=desktop&units=2");
  await expect(page.getByText(/CBM Desktop · licencia permanente|CBM Desktop · permanent license/i)).toBeVisible();
  await expect(page.getByText(/2 computadores · pago único|2 computers · one time/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: /Sesión de invitado activa|Guest session active/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Continuar a CBM|Continue to CBM/i })).toHaveCount(0);
  await expect(page.getByLabel(/Correo electrónico|Email address/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Crear cuenta|Create account/i }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Ya tengo cuenta|I already have an account/i })).toBeVisible();
});
