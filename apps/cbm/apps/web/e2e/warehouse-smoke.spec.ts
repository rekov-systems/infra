import { expect, test } from "@playwright/test";
import { startGuestSession } from "./session-helpers";

test("warehouse capacity does not certify payload when assigned stock has unknown weight", async ({ page }) => {
  await startGuestSession(page);
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.goto("/tools/warehouse-capacity");

  await page.getByRole("button", { name: "Add row" }).click();
  const stockSection = page.locator("section").filter({ has: page.getByRole("heading", { name: "Inventory lines" }) });
  const stockRow = stockSection.locator("tbody tr").last();
  const stockInputs = stockRow.locator("input");
  await stockInputs.nth(2).fill("50");
  await stockInputs.nth(3).fill("50");
  await stockInputs.nth(4).fill("50");
  await stockInputs.nth(5).fill("1");

  await page.getByRole("button", { name: "Add location" }).click();
  await page.getByRole("textbox", { name: "Location label" }).fill("A-01");
  await page.getByLabel("Usable capacity").fill("1");
  await page.getByLabel("Maximum load").fill("10");
  await page.getByLabel("Location length").fill("100");
  await page.getByLabel("Location width").fill("100");
  await page.getByLabel("Location clear height").fill("100");
  await stockSection.locator("tbody tr").last().locator("input").nth(7).fill("A-01");

  const statusRow = page.locator("tbody").first().locator("tr").filter({ hasText: "A-01" });
  await expect(statusRow).toContainText("Weight check incomplete");
  await expect(statusRow).not.toContainText("3D fit checked");
  await expect(page.getByText(/Inventory totals/)).toContainText("Weight check incomplete");
});
