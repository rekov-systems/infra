import { expect, test } from "@playwright/test";

test("free access passes through the access screen and persists a guest session", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Empezar gratis|Start free/i }).first().click();
  await expect(page).toHaveURL(/\/account\?entry=free&next=%2Fplanner/);
  await expect(page.getByRole("button", { name: /Continuar como invitado|Continue as a guest/i })).toBeVisible();

  await page.getByRole("button", { name: /Continuar como invitado|Continue as a guest/i }).click();
  await expect(page).toHaveURL(/\/planner$/, { timeout: 30_000 });
  await expect.poll(async () => page.context().cookies()).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "cbm_guest", httpOnly: true }),
  ]));

  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await page.goto("/account");
  await expect(page.getByText(/Sesión de invitado activa|Guest session active/i)).toBeVisible();
  await page.getByRole("button", { name: /Salir del modo invitado|Exit guest mode/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /Cada carga tiene un plan|Every load has a plan/i })).toBeVisible();
});

test("private app routes require guest or account access", async ({ page }) => {
  await page.goto("/planner");
  await expect(page).toHaveURL(/\/account\?next=%2Fplanner$/);
});

test("guest session opens a focused app navigation and keeps marketing out of the workspace", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Empezar gratis|Start free/i }).first().click();
  await page.getByRole("button", { name: /Continuar como invitado|Continue as a guest/i }).click();
  await expect(page).toHaveURL(/\/planner$/);
  const nav = page.getByRole("navigation", { name: /Navegación principal|Primary navigation/i });
  await expect(nav.getByRole("link", { name: /Planificador|Planner/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Cotizaciones|Quotes/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Cuenta|Account/i })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Precios|Pricing/i })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const actions = page.locator(".planner-heading-actions");
  await expect(actions).toHaveCSS("display", "grid");
  expect(await actions.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(await actions.evaluate((element) => element.clientWidth));
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("a desktop purchase requires an account and never offers guest access", async ({ page }) => {
  await page.goto("/account?buy=desktop&units=3");
  await expect(page.getByText(/3 computadores · pago único|3 computers · one time/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar como invitado|Continue as a guest/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Crear cuenta|Create account/i })).toBeVisible();
});
