import type { Page } from "@playwright/test";

export async function startGuestSession(page: Page) {
  await page.goto("/");
  const status = await page.evaluate(async () => (await fetch("/api/guest-session", { method: "POST" })).status);
  if (status !== 200) throw new Error(`Guest session could not be started (${status})`);
}

export async function endGuestSession(page: Page) {
  await page.goto("/");
  const status = await page.evaluate(async () => (await fetch("/api/guest-session", { method: "DELETE" })).status);
  if (status !== 200) throw new Error(`Guest session could not be ended (${status})`);
}
