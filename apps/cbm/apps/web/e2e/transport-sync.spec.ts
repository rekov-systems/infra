import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  const guestStatus = await page.evaluate(async () => (await fetch("/api/guest-session", { method: "POST" })).status);
  expect(guestStatus).toBe(200);
  await page.route("**/api/billing/usage", (route) => route.fulfill({ json: { allowed: true, plan: "guest", limit: 5, consumed: 0 } }));
});

test("CBM calculator cargo survives quote save, reopen, 3D planning, and shared snapshot", async ({ page }) => {
  let sharedSnapshot: { plan?: { freight?: { quoteName?: string } }; lines?: Array<{ name?: string; quantity?: number }> } | null = null;
  let sharedPayload = "";
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.route("**/api/transport/scenarios**", (route) => route.fulfill({ json: { authenticated: false, scenarios: [] } }));
  await page.route("**/api/transport/quotes**", (route) => route.fulfill({ json: { authenticated: false, quotes: [] } }));
  await page.route("**/api/share", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as { payload: string };
    sharedPayload = body.payload;
    sharedSnapshot = JSON.parse(sharedPayload) as typeof sharedSnapshot;
    return route.fulfill({ json: { url: "/planner/share/cbm-quote-flow" } });
  });

  await page.goto("/cbm-calculator");
  const row = page.locator("table tbody tr").first();
  await row.locator('input[type="text"]').fill("CBM handoff carton");
  const dimensions = row.locator('input[type="number"]');
  await dimensions.nth(0).fill("60");
  await dimensions.nth(1).fill("80");
  await dimensions.nth(2).fill("40");
  await dimensions.nth(3).fill("3");
  await dimensions.nth(4).fill("25");
  await page.getByRole("button", { name: /Open detailed freight estimator/ }).click();

  await expect(page).toHaveURL(/\/tools\/freight-cost/);
  await expect(page.getByLabel("Weight")).toHaveValue("75");
  await expect(page.getByLabel("Volume")).toHaveValue("0.576");
  await page.getByLabel("Quote name").fill("CBM handoff quote");
  await page.getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Quote saved" })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("cbm-freight-quotes") ?? "[]"));
  expect(saved[0]).toMatchObject({
    name: "CBM handoff quote",
    weight: "75",
    volume: "0.576",
    cargoDraft: { lines: [{ name: "CBM handoff carton", quantity: 3, widthMm: 600, lengthMm: 800, heightMm: 400, unitWeightG: 25000 }] },
  });

  await page.goto("/transport");
  await expect(page.getByText("CBM handoff quote", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open 3D planner" }).click();
  await expect(page.getByRole("button", { name: "Load these rows" })).toBeVisible();
  await page.getByRole("button", { name: "Load these rows" }).click();
  await expect(page.getByRole("textbox", { name: "Item name" }).first()).toHaveValue("CBM handoff carton");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByRole("link", { name: "Open calculator · CBM handoff quote" })).toBeVisible();
  await page.getByRole("button", { name: "Create share link" }).click();
  await expect.poll(() => sharedSnapshot).toMatchObject({
    plan: { freight: { quoteName: "CBM handoff quote" } },
    lines: [{ name: "CBM handoff carton", quantity: 3 }],
  });
  await page.route("**/api/share/cbm-quote-flow", (route) => route.fulfill({ json: { payload: sharedPayload } }));
  await page.goto("/planner/share/cbm-quote-flow");
  await expect(page.getByRole("button", { name: "View saved layout" })).toBeVisible();
  await page.getByRole("button", { name: "View saved layout" }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await expect(page.getByRole("link", { name: "Open calculator · CBM handoff quote" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Item name" })).toHaveValue("CBM handoff carton");
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download plan summary PDF" }).click();
  expect((await pdfDownload).suggestedFilename()).toMatch(/\.pdf$/);
});

test("expired selected tariff cannot be saved as a current freight quote", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.addInitScript(() => {
    localStorage.setItem("cbm-transport-scenarios", JSON.stringify([{
      id: "expired_tariff", mode: "sea", label: "Expired tariff", ratePerWM: 12,
      rateBasis: "wm", divisor: 6000, currency: "USD", validTo: "2000-01-01", savedAt: 1,
    }]));
    localStorage.setItem("cbm-freight-quotes", JSON.stringify([{
      id: "archived_expired_quote", name: "Archived expired quote", createdAt: 1,
      weight: "1000", volume: "2", rate: "50", rateBasis: "wm", divisor: "6000",
      fuel: "0", fees: "0", currency: "USD", scenarioId: "expired_tariff", amount: 100,
      sourceValidTo: "2000-01-01",
    }]));
  });
  await page.route("**/api/transport/scenarios**", (route) => route.fulfill({ json: { authenticated: false, scenarios: [] } }));
  await page.route("**/api/transport/quotes**", (route) => route.fulfill({ json: { authenticated: false, quotes: [] } }));
  await page.goto("/tools/freight-cost");
  await expect(page.getByText("Archived expired quote", { exact: true })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "This tariff has expired" })).toBeVisible();
  await page.getByLabel("Saved rate scenario").selectOption("expired_tariff");
  await expect(page.getByRole("alert").filter({ hasText: "This tariff has expired" })).toBeVisible();
  await page.getByLabel("Quote name").fill("Stale quote attempt");
  await expect(page.getByRole("button", { name: "Save quote" })).toBeDisabled();
  await page.getByLabel("Saved rate scenario").selectOption("");
  await expect(page.getByRole("button", { name: "Save quote" })).toBeEnabled();
});

test("archived tariff expiry survives freight quote handoff into the 3D planner", async ({ page }) => {
  let sharedSnapshot: { plan?: { freight?: { quoteValidTo?: string } } } | null = null;
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.addInitScript(() => localStorage.setItem("cbm-freight-quotes", JSON.stringify([{
    id: "expired_quote_handoff", name: "Expired quote handoff", createdAt: 1,
    weight: "1", volume: "0.001", rate: "25", rateBasis: "wm", divisor: "6000",
    fuel: "0", fees: "0", currency: "USD", scenarioId: "deleted_tariff", amount: 0.025,
    sourceValidTo: "2000-01-01",
    cargoDraft: {
      version: 1,
      lines: [{
        lineId: "quote-cargo", name: "Quote cargo", category: "other", shape: "box",
        lengthMm: 100, widthMm: 100, heightMm: 100, quantity: 1, unitWeightG: 1000,
        permissions: { rotation: "horizontal_only", uprightRequired: false, stackable: true, fragile: false, palletMode: "none" },
        supportProfilePro: "auto", palletSharePolicy: "allow",
      }],
      measurement: { lengthSystem: "metric", weightSystem: "metric" },
    },
  }])));
  await page.route("**/api/transport/quotes**", (route) => route.fulfill({ json: { authenticated: false, quotes: [] } }));
  await page.route("**/api/share", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON() as { payload: string };
    sharedSnapshot = JSON.parse(body.payload) as { plan?: { freight?: { quoteValidTo?: string } } };
    return route.fulfill({ json: { url: "/planner/share/expiry-check" } });
  });
  await page.goto("/planner?freightQuote=expired_quote_handoff");
  await page.getByRole("button", { name: "Load these rows" }).click();
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByRole("link", { name: "Open calculator · Expired quote handoff" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "This tariff has expired" })).toBeVisible();
  await page.getByRole("button", { name: "Create share link" }).click();
  await expect.poll(() => sharedSnapshot).toMatchObject({ plan: { freight: { quoteValidTo: "2000-01-01" } } });
});

test("newer offline tariff edit wins over the stale cloud copy and syncs by version", async ({ page }) => {
  const staleCloudScenario = {
    id: "sc_shared_edit", mode: "sea", label: "Cloud before edit", ratePerWM: 10,
    rateBasis: "wm", divisor: 6000, currency: "USD", savedAt: 100,
  };
  const synced: unknown[] = [];
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.route("**/api/transport/scenarios**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      synced.push(request.postDataJSON());
      return route.fulfill({ json: { scenario: request.postDataJSON() } });
    }
    return route.fulfill({ json: { authenticated: true, scenarios: [staleCloudScenario] } });
  });
  await page.route("**/api/transport/quotes**", (route) => route.fulfill({ json: { authenticated: true, quotes: [] } }));

  await page.goto("/transport");
  await page.evaluate(() => localStorage.setItem("cbm-transport-scenarios", JSON.stringify([{
    id: "sc_shared_edit", mode: "sea", label: "Offline newer edit", ratePerWM: 25,
    rateBasis: "wm", divisor: 6000, currency: "USD", savedAt: 200,
  }])));
  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: "Offline newer edit" })).toBeVisible();
  await expect.poll(() => synced).toEqual([{
    id: "sc_shared_edit", mode: "sea", label: "Offline newer edit", ratePerWM: 25,
    rateBasis: "wm", divisor: 6000, currency: "USD", savedAt: 200,
  }]);
  await expect(page.getByRole("listitem").filter({ hasText: "Cloud before edit" })).toHaveCount(0);
});

test("transport deletions made offline stay hidden and sync after reconnect", async ({ page, context }) => {
  const scenario = {
    id: "sc_offline_delete", mode: "sea", label: "Delete offline tariff", ratePerWM: 19,
    rateBasis: "wm", divisor: 6000, currency: "USD", savedAt: 1,
  };
  const quote = {
    id: "fq_offline_delete", name: "Delete offline quote", createdAt: 1, weight: "10", volume: "1", rate: "19",
    rateBasis: "wm", divisor: "6000", fuel: "0", fees: "0", currency: "USD", scenarioId: "", amount: 19,
  };
  const deletedScenarioIds: string[] = [];
  const deletedQuoteIds: string[] = [];
  let disconnected = false;
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.route("**/api/transport/scenarios**", async (route) => {
    if (route.request().method() === "DELETE") {
      if (disconnected) return route.abort("internetdisconnected");
      deletedScenarioIds.push(new URL(route.request().url()).pathname.split("/").at(-1) ?? "");
      return route.fulfill({ status: 404, json: { error: "already deleted" } });
    }
    return route.fulfill({ json: { authenticated: true, scenarios: [scenario] } });
  });
  await page.route("**/api/transport/quotes**", async (route) => {
    if (route.request().method() === "DELETE") {
      if (disconnected) return route.abort("internetdisconnected");
      deletedQuoteIds.push(new URL(route.request().url()).searchParams.get("id") ?? "");
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: { authenticated: true, quotes: [quote] } });
  });

  await page.goto("/transport");
  await expect(page.getByText(/Delete offline tariff/).first()).toBeVisible();
  await expect(page.getByText("Delete offline quote", { exact: true })).toBeVisible();
  await context.setOffline(true);
  disconnected = true;
  await page.locator("li").filter({ hasText: "Delete offline tariff" }).getByRole("button", { name: "Delete", exact: true }).click();
  await page.locator("li").filter({ hasText: "Delete offline quote" }).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/Delete offline tariff/)).toHaveCount(0);
  await expect(page.getByText("Delete offline quote", { exact: true })).toHaveCount(0);
  const queued = await page.evaluate(() => ({
    scenarios: localStorage.getItem("cbm-transport-scenario-deletions"),
    quotes: localStorage.getItem("cbm-freight-quote-deletions"),
  }));
  expect(JSON.parse(queued.scenarios ?? "[]")).toContain("sc_offline_delete");
  expect(JSON.parse(queued.quotes ?? "[]")).toContain("fq_offline_delete");

  disconnected = false;
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => deletedScenarioIds).toEqual(["sc_offline_delete"]);
  await expect.poll(() => deletedQuoteIds).toEqual(["fq_offline_delete"]);
  await expect(page.getByText(/Delete offline tariff/)).toHaveCount(0);
  await expect(page.getByText("Delete offline quote", { exact: true })).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => ({
    scenarios: localStorage.getItem("cbm-transport-scenario-deletions"),
    quotes: localStorage.getItem("cbm-freight-quote-deletions"),
  }))).toEqual({ scenarios: "[]", quotes: "[]" });
});

test("transport reconnect reconciles queued records without replacing an open form", async ({ page }) => {
  let authenticated = false;
  const uploadedScenarios: unknown[] = [];
  const uploadedQuotes: unknown[] = [];
  const deletedScenarioIds: string[] = [];
  const deletedQuoteIds: string[] = [];
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: "http://localhost:3000" }]);
  await page.route("**/api/transport/scenarios**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { authenticated, scenarios: [{
      id: "sc_removed_1", mode: "sea", label: "Stale tariff", ratePerWM: 1, currency: "USD", savedAt: 1,
    }] } });
    if (request.method() === "POST") { uploadedScenarios.push(request.postDataJSON()); return route.fulfill({ json: { ok: true } }); }
    if (request.method() === "DELETE") { deletedScenarioIds.push(new URL(request.url()).pathname.split("/").at(-1) ?? ""); return route.fulfill({ status: 404, json: { error: "already deleted" } }); }
    return route.fulfill({ status: 404, json: { error: "not found" } });
  });
  await page.route("**/api/transport/quotes**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { authenticated, quotes: [{
      id: "fq_removed_1", name: "Stale quote", createdAt: 1, weight: "1", volume: "1", rate: "1",
      rateBasis: "wm", divisor: "6000", fuel: "0", fees: "0", currency: "USD", scenarioId: "", amount: 1,
    }] } });
    if (request.method() === "POST") { uploadedQuotes.push(request.postDataJSON()); return route.fulfill({ json: { ok: true } }); }
    if (request.method() === "DELETE") { deletedQuoteIds.push(new URL(request.url()).searchParams.get("id") ?? ""); return route.fulfill({ status: 204 }); }
    return route.fulfill({ status: 404, json: { error: "not found" } });
  });

  await page.goto("/transport");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByLabel("Scenario name").fill("Unsaved form value");
  await page.getByRole("spinbutton", { name: "Rate per W/M unit" }).fill("77");
  await page.evaluate(() => {
    localStorage.setItem("cbm-transport-scenarios", JSON.stringify([{
      id: "sc_offline_1", mode: "sea", label: "Queued tariff", ratePerWM: 12,
      rateBasis: "wm", divisor: 6000, currency: "USD", savedAt: Date.now(),
    }]));
    localStorage.setItem("cbm-transport-scenario-deletions", JSON.stringify(["sc_removed_1"]));
    localStorage.setItem("cbm-freight-quotes", JSON.stringify([{
      id: "fq_offline_1", name: "Queued quote", createdAt: Date.now(), weight: "100", volume: "1",
      rate: "12", rateBasis: "wm", divisor: "6000", fuel: "0", fees: "0", currency: "USD",
      scenarioId: "", amount: 12,
    }]));
    localStorage.setItem("cbm-freight-quote-deletions", JSON.stringify(["fq_removed_1"]));
  });
  authenticated = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => uploadedScenarios.length).toBe(1);
  await expect.poll(() => uploadedQuotes.length).toBe(1);
  await expect.poll(() => deletedScenarioIds).toEqual(["sc_removed_1"]);
  await expect.poll(() => deletedQuoteIds).toEqual(["fq_removed_1"]);
  await expect(page.getByRole("rowheader", { name: /Queued tariff/ })).toBeVisible();
  await expect(page.getByText(/Stale tariff/)).toHaveCount(0);
  const syncState = await page.evaluate(() => ({
    scenarioDeletes: localStorage.getItem("cbm-transport-scenario-deletions"),
    quoteDeletes: localStorage.getItem("cbm-freight-quote-deletions"),
    quotes: localStorage.getItem("cbm-freight-quotes"),
  }));
  expect(syncState.scenarioDeletes).toBe("[]");
  expect(syncState.quoteDeletes).toBe("[]");
  expect(syncState.quotes).not.toContain("fq_removed_1");
  await expect(page.getByLabel("Scenario name")).toHaveValue("Unsaved form value");
  await expect(page.getByRole("spinbutton", { name: "Rate per W/M unit" })).toHaveValue("77");
});
