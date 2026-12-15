import { expect, test } from "@playwright/test";
import { startGuestSession } from "./session-helpers";

test("CBM volume keeps missing item mass unassessed through payload and freight handoff", async ({ page }) => {
  await startGuestSession(page);
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.goto("/cbm-calculator");

  const row = page.locator("tbody tr").first();
  const inputs = row.locator("input");
  await inputs.nth(1).fill("40");
  await inputs.nth(2).fill("60");
  await inputs.nth(3).fill("40");

  const total = page.locator(".cluster").filter({ hasText: "Total" }).first();
  await expect(total).toContainText("Not checked");
  const screening = page.locator("section").filter({ has: page.getByRole("heading", { name: "Volume and payload screening" }) });
  const result = screening.locator("tbody tr").first();
  await expect(result.locator("td").nth(3)).toHaveText("Not checked");
  await expect(result.locator("td").nth(5)).toHaveText("Not checked");

  await page.getByRole("button", { name: "Open detailed freight estimator" }).click();
  await expect(page).toHaveURL(/\/tools\/freight-cost/);
  await expect(page.getByRole("note")).toContainText("Unit weight is missing");
});
