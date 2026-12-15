import { expect, test, type Page } from "@playwright/test";
import { createEmptyCargoLine } from "@cbm/domain";
import { exportPlannerXlsx33 } from "@cbm/import-export";
import { readFile, stat } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { endGuestSession, startGuestSession as startWorkspaceGuestSession } from "./session-helpers";

async function addCargoAndCalculate(page: Page) {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("60");
  await page.getByLabel("Width", { exact: true }).fill("40");
  await page.getByLabel("Height", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
}

async function holdFutureWorkerRuns(page: Page) {
  await page.evaluate(() => {
    class PendingWorker extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      postMessage(message: unknown) {
        const target = window as Window & { __packWorkerMessages?: unknown[] };
        target.__packWorkerMessages = [...(target.__packWorkerMessages ?? []), message];
      }
      terminate() { (window as Window & { __packWorkerTerminated?: boolean }).__packWorkerTerminated = true; }
    }
    window.Worker = PendingWorker as unknown as typeof Worker;
  });
}

function extractPdfTextStreams(pdf: Buffer): string {
  const chunks: string[] = [];
  const marker = Buffer.from("stream");
  let offset = 0;
  while (true) {
    const stream = pdf.indexOf(marker, offset);
    if (stream < 0) break;
    let start = stream + marker.length;
    if (pdf[start] === 13 && pdf[start + 1] === 10) start += 2;
    else if (pdf[start] === 10) start += 1;
    const end = pdf.indexOf(Buffer.from("endstream"), start);
    if (end < 0) break;
    let data = pdf.subarray(start, end);
    if (data[data.length - 2] === 13 && data[data.length - 1] === 10) data = data.subarray(0, -2);
    else if (data[data.length - 1] === 10) data = data.subarray(0, -1);
    try { chunks.push(inflateSync(data).toString("latin1")); }
    catch { chunks.push(data.toString("latin1")); }
    offset = end + Buffer.byteLength("endstream");
  }
  const streams = chunks.join("\n");
  const encodedText = [...streams.matchAll(/<([0-9a-f]+)>/gi)]
    .map((match) => Buffer.from(match[1]!, "hex").toString("latin1"))
    .join("");
  return `${streams}\n${encodedText}`;
}

async function startGuestSession(page: Page) {
  await startWorkspaceGuestSession(page);
}

test.beforeEach(async ({ page }) => {
  await startGuestSession(page);
  await page.context().route("**/api/billing/usage", (route) => route.fulfill({ json: { allowed: true, plan: "guest", limit: 5, consumed: 0 } }));
});

test("planner page loads title", async ({ page }) => {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/planner");
  await expect(page).toHaveTitle("Plan cargo before dispatch | CBM by Rekov");
  await expect(page.getByRole("heading", { level: 1, name: "Cargo planner" })).toBeVisible();
});

test("planner keeps the 3D action disabled until a cargo row is complete", async ({ page }) => {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/planner");
  await expect(page.getByRole("button", { name: "Plan 3D cargo" })).toBeDisabled();
  await expect(page.getByRole("heading", { name: "3D view and placement" })).toHaveCount(0);
  await expect(page.locator(".result-view canvas")).toHaveCount(0);
});

test("planner blocks a run when no permitted cargo orientation fits the declared door", async ({ page }) => {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("60");
  await page.getByLabel("Width", { exact: true }).fill("70");
  await page.getByLabel("Height", { exact: true }).fill("50");
  await page.getByText("Global rules, library and restrictions").click();
  await page.getByLabel("Clear width (cm)").fill("50");
  await page.getByLabel("Clear height (cm)").fill("60");
  await expect(page.getByRole("region", { name: "Before planning" }).getByText(/No permitted orientation fits the entered door opening/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan 3D cargo" })).toBeDisabled();
});

test("planner enforces a supplied door width or height before planning", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("60");
  await page.getByLabel("Width", { exact: true }).fill("70");
  await page.getByLabel("Height", { exact: true }).fill("50");
  await page.getByText("Global rules, library and restrictions").click();
  await page.getByLabel("Clear width (cm)").fill("50");
  await expect(page.getByRole("region", { name: "Before planning" }).getByText(/No permitted orientation fits the entered door opening/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan 3D cargo" })).toBeDisabled();
  await page.getByLabel("Clear width (cm)").fill("");
  await page.getByLabel("Clear height (cm)").fill("30");
  await expect(page.getByRole("region", { name: "Before planning" }).getByText(/No permitted orientation fits the entered door opening/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan 3D cargo" })).toBeDisabled();
});

test("planner degrades cleanly when WebGL is unavailable", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type: string, ...args: unknown[]) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") return null;
      return original.call(this, type as "2d", ...args as []);
    };
  });
  await addCargoAndCalculate(page);
  await expect(page.locator(".result-view [role=status]")).toContainText("3D view is unavailable in this browser");
  expect(consoleErrors.filter((message) => message.includes("WebGLRenderer"))).toEqual([]);
  expect(pageErrors.filter((message) => message.includes("WebGL"))).toEqual([]);
});

test("planner falls back when sandbox reports WebGL but disables its renderer", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    let probeSucceeded = false;
    HTMLCanvasElement.prototype.getContext = function(type: string, ...args: unknown[]) {
      if (type === "webgl2" || type === "webgl" || type === "experimental-webgl") {
        if (!probeSucceeded) {
          probeSucceeded = true;
          return {
            getParameter: (parameter: number) => parameter === 0x1f00 || parameter === 0x1f01 ? "WebKit WebGL" : "Disabled",
            getExtension: (name: string) => name === "WEBGL_debug_renderer_info"
              ? { UNMASKED_RENDERER_WEBGL: 0x9246, UNMASKED_VENDOR_WEBGL: 0x9245 }
              : { loseContext() {} },
          } as unknown as WebGLRenderingContext;
        }
        return null;
      }
      return original.call(this, type as "2d", ...args as []);
    };
  });
  await addCargoAndCalculate(page);
  await expect(page.locator(".result-view [role=status]")).toContainText("3D view is unavailable in this browser");
  expect(consoleErrors.filter((message) => message.includes("WebGLRenderer"))).toEqual([]);
  expect(pageErrors.filter((message) => message.includes("WebGL"))).toEqual([]);
});

test("manual placement validates the whole plan and rejects out-of-bounds edits", async ({ page }) => {
  await addCargoAndCalculate(page);
  const x = page.getByLabel("Length axis X (mm)");
  await x.fill("1000");
  await page.getByRole("button", { name: "Apply adjustment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Manual placement updated" })).toBeVisible();
  await expect(x).toHaveValue("1000");

  await x.fill("6000");
  await page.getByRole("button", { name: "Apply adjustment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "This adjustment violates a load space or cargo rule" })).toBeVisible();
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).nth(1).click();
  await expect(x).toHaveValue("0");
  await page.getByRole("button", { name: "Redo" }).nth(1).click();
  await expect(x).toHaveValue("1000");
});

test("manual placement rejects an overlap with another cargo unit", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("60");
  await page.getByLabel("Width", { exact: true }).fill("40");
  await page.getByLabel("Height", { exact: true }).fill("40");
  await page.getByLabel("Quantity", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByText("2 / 2", { exact: true })).toBeVisible();

  await page.getByLabel("Cargo unit").selectOption("1");
  await page.getByLabel("Length axis X (mm)").fill("0");
  await page.getByLabel("Vertical axis Y (mm)").fill("0");
  await page.getByLabel("Width axis Z (mm)").fill("0");
  await page.getByRole("button", { name: "Apply adjustment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "This adjustment violates a load space or cargo rule" })).toBeVisible();
  await expect(page.getByText("2 / 2", { exact: true })).toBeVisible();
});

test("summary and warehouse reports download after a manual placement edit", async ({ page }) => {
  await addCargoAndCalculate(page);
  await page.getByLabel("Length axis X (mm)").fill("1000");
  await page.getByRole("button", { name: "Apply adjustment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Manual placement updated" })).toBeVisible();

  for (const [label, filename] of [
    ["Download plan summary PDF", "cargo-plan-summary.pdf"],
    ["Download warehouse PDF", "cargo-plan-warehouse.pdf"],
  ] as const) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(filename);
    const file = await download.path();
    expect(file).not.toBeNull();
    const [header, fileStat] = await Promise.all([readFile(file!), stat(file!)]);
    expect(header.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(fileStat.size).toBeGreaterThan(1000);
    expect(extractPdfTextStreams(header)).toContain("100.0");
  }
});

test("multi-container PDFs separate placement and warehouse details by container", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByLabel("Equipment").selectOption("20DC");
  await page.getByLabel("Length", { exact: true }).fill("580");
  await page.getByLabel("Width", { exact: true }).fill("220");
  await page.getByLabel("Height", { exact: true }).fill("220");
  await page.getByLabel("Quantity", { exact: true }).fill("2");
  await page.locator("details.adjust > summary").click();
  await page.getByLabel("Use multiple load spaces").check();
  await page.getByLabel("Maximum load spaces").fill("2");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByText("2 / 2", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /Load space 1 · 1/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Load space 2 · 1/ })).toBeVisible();

  for (const [label, filename] of [
    ["Download plan summary PDF", "cargo-plan-summary.pdf"],
    ["Download warehouse PDF", "cargo-plan-warehouse.pdf"],
  ] as const) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(filename);
    const file = await download.path();
    expect(file).not.toBeNull();
    const contents = await readFile(file!);
    expect(contents.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const reportText = extractPdfTextStreams(contents);
    expect(reportText).toContain("Container-by-container details follow");
    expect(reportText).toContain("Load space 1");
    expect(reportText).toContain("Load space 2");
  }
});

test("manual placement survives shared snapshot open and can also be recalculated", async ({ page, context }) => {
  await startGuestSession(page);
  await context.route("**/api/billing/usage", (route) => route.fulfill({ json: { allowed: true, plan: "guest", limit: 5, consumed: 0 } }));
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByRole("button", { name: "Add row" }).click();
  await page.getByLabel("Length", { exact: true }).nth(0).fill("60");
  await page.getByLabel("Width", { exact: true }).nth(0).fill("40");
  await page.getByLabel("Height", { exact: true }).nth(0).fill("40");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
  const x = page.getByLabel("Length axis X (mm)");
  await x.fill("1000");
  await page.getByRole("button", { name: "Apply adjustment" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Manual placement updated" })).toBeVisible();

  let shareToken: string | undefined;
  try {
    await page.getByRole("button", { name: "Create share link" }).click();
    const sharePanel = page.locator(".result-panel").filter({ has: page.getByRole("button", { name: "Create share link" }) });
    const link = sharePanel.locator("p.break-all");
    await expect.poll(async () => (await link.count()) + (await sharePanel.getByRole("alert").count())).toBeGreaterThan(0);
    if (!(await link.count())) throw new Error(`Share creation failed: ${await sharePanel.getByRole("alert").innerText()}`);
    await expect(link).toBeVisible();
    const shareUrl = await link.innerText();
    shareToken = new URL(shareUrl).pathname.split("/").at(-1);
    expect(shareToken).toBeTruthy();

    const sharedPage = await context.newPage();
    await sharedPage.goto(shareUrl);
    await expect(sharedPage.getByText(/Saved placement: 1\/1/)).toBeVisible();
    await sharedPage.getByRole("button", { name: "View saved layout" }).click();
    await expect(sharedPage).toHaveURL(/\/planner$/);
    await expect(sharedPage.getByText("1 / 1", { exact: true })).toBeVisible();
    await expect(sharedPage.getByLabel("Length axis X (mm)")).toHaveValue("1000");
    await expect(sharedPage.getByLabel("Length", { exact: true }).nth(0)).toHaveValue("60");
    await expect(sharedPage.getByLabel("Length", { exact: true })).toHaveCount(2);

    await sharedPage.goto(shareUrl);
    await expect(sharedPage.getByText(/Saved placement: 1\/1/)).toBeVisible();
    await sharedPage.getByRole("button", { name: "Open and recalculate" }).click();
    await expect(sharedPage).toHaveURL(/\/planner$/);
    await expect(sharedPage.getByText("1 / 1", { exact: true })).toBeVisible();
    await expect(sharedPage.getByLabel("Length", { exact: true }).nth(0)).toHaveValue("60");
    await expect(sharedPage.getByLabel("Width", { exact: true }).nth(0)).toHaveValue("40");
    await expect(sharedPage.getByLabel("Height", { exact: true }).nth(0)).toHaveValue("40");
    await sharedPage.close();
  } finally {
    if (shareToken) {
      await page.evaluate(async (token) => {
        const ownerKey = localStorage.getItem("cbm-guest-share-owner-v1");
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 3000);
        try {
          await fetch(`/api/share/${token}`, {
            method: "DELETE",
            headers: ownerKey ? { "x-share-owner-key": ownerKey } : {},
            signal: controller.signal,
          });
        } catch {
          // Cleanup is best effort; the public share expires automatically.
        } finally {
          window.clearTimeout(timeout);
        }
      }, shareToken);
    }
  }
});

test("empty planner does not request WebGL before cargo is placed", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type: string, ...args: unknown[]) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") return null;
      return original.call(this, type as "2d", ...args as []);
    };
  });
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await expect(page.getByRole("button", { name: "Plan 3D cargo" })).toBeDisabled();
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(consoleErrors.filter((message) => message.includes("WebGLRenderer"))).toEqual([]);
  expect(pageErrors.filter((message) => message.includes("WebGL"))).toEqual([]);
});

test("empty shared recalculation stops before starting packing or WebGL", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  let packRequests = 0;
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/api/pack") packRequests += 1; });
  await page.addInitScript(() => {
    const scope = window as Window & { __packWorkerStarts?: number };
    scope.__packWorkerStarts = 0;
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(scriptURL: string | URL, options?: WorkerOptions) {
        scope.__packWorkerStarts! += 1;
        super(scriptURL, options);
      }
    };
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type: string, ...args: unknown[]) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") return null;
      return original.call(this, type as "2d", ...args as []);
    };
  });
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner?recalculate=shared");
  await expect(page.locator(".run-config [role=alert]")).toContainText("Add at least one complete cargo row with dimensions and quantity before planning.");
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __packWorkerStarts?: number }).__packWorkerStarts)).toBe(0);
  expect(packRequests).toBe(0);
  expect(consoleErrors.filter((message) => message.includes("WebGLRenderer"))).toEqual([]);
  expect(pageErrors.filter((message) => message.includes("WebGL"))).toEqual([]);
});

test("CSV import, plan, and shared snapshot preserve accepted cargo", async ({ page, context }) => {
  await startGuestSession(page);
  await context.route("**/api/billing/usage", (route) => route.fulfill({ json: { allowed: true, plan: "guest", limit: 5, consumed: 0 } }));
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  const csv = [
    "name,length,width,height,qty,unitweight,rotation,stackable",
    "Imported cartons,60,40,40,3,12,horizontal_only,1",
    "Rejected row,60,-1,40,1,12,horizontal_only,1",
  ].join("\n");
  await page.locator('input[type="file"][accept=".csv"]').setInputFiles({
    name: "shipment.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  const preview = page.locator(".card").filter({ has: page.getByRole("heading", { name: "Import preview" }) });
  await expect(preview).toContainText("Valid: 1");
  await expect(preview).toContainText("Invalid: 1");
  await preview.getByRole("button", { name: "Apply valid only" }).click();
  await expect(page.getByLabel("Length", { exact: true })).toHaveValue("60");
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("3");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByText("3 / 3", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Item name")).toHaveValue("Imported cartons");

  let shareToken: string | undefined;
  try {
    await page.getByRole("button", { name: "Create share link" }).click();
    const link = page.locator(".result-panel").filter({ has: page.getByRole("button", { name: "Create share link" }) }).locator("p.break-all");
    await expect(link).toBeVisible();
    const shareUrl = await link.innerText();
    shareToken = new URL(shareUrl).pathname.split("/").at(-1);
    expect(shareToken).toBeTruthy();
    const sharedPage = await context.newPage();
    await sharedPage.goto(shareUrl);
    await expect(sharedPage.getByText(/Saved placement: 3\/3/)).toBeVisible();
    await sharedPage.getByRole("button", { name: "Open and recalculate" }).click();
    await expect(sharedPage).toHaveURL(/\/planner$/);
    await expect(sharedPage.getByText("3 / 3", { exact: true })).toBeVisible();
    await expect(sharedPage.getByLabel("Item name")).toHaveValue("Imported cartons");
    await expect(sharedPage.getByLabel("Length", { exact: true })).toHaveValue("60");
    await expect(sharedPage.getByLabel("Quantity", { exact: true })).toHaveValue("3");
    await sharedPage.close();
  } finally {
    if (shareToken) {
      await page.evaluate(async (token) => {
        const ownerKey = localStorage.getItem("cbm-guest-share-owner-v1");
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 3000);
        try {
          await fetch(`/api/share/${token}`, {
            method: "DELETE",
            headers: ownerKey ? { "x-share-owner-key": ownerKey } : {},
            signal: controller.signal,
          });
        } catch {
          // Cleanup is best effort; the public share expires automatically.
        } finally {
          window.clearTimeout(timeout);
        }
      }, shareToken);
    }
  }
});

test("XLSX import previews invalid rows and independently verifies the accepted plan", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  const valid = createEmptyCargoLine("xlsx-valid");
  Object.assign(valid, { name: "XLSX crates", lengthMm: 500, widthMm: 400, heightMm: 300, quantity: 2, unitWeightG: 15_000 });
  const invalid = createEmptyCargoLine("xlsx-invalid");
  Object.assign(invalid, { name: "Rejected XLSX row", lengthMm: 500, widthMm: -10, heightMm: 300, quantity: 1 });
  const workbook = exportPlannerXlsx33([valid, invalid]);
  await page.locator('input[type="file"][accept=".xlsx"]').setInputFiles({
    name: "shipment.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(workbook),
  });
  const preview = page.locator(".card").filter({ has: page.getByRole("heading", { name: "Import preview" }) });
  await expect(preview).toContainText("Valid: 1");
  await expect(preview).toContainText("Invalid: 1");
  await preview.getByRole("button", { name: "Apply valid only" }).click();
  await expect(page.getByLabel("Length", { exact: true })).toHaveValue("50");
  await expect(page.getByLabel("Quantity", { exact: true })).toHaveValue("2");
  await expect(page.getByLabel("Item name")).toHaveValue("XLSX crates");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByText("2 / 2", { exact: true })).toBeVisible();
});

test("planner explains when a bounded search leaves cargo unplaced", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("10");
  await page.getByLabel("Width", { exact: true }).fill("10");
  await page.getByLabel("Height", { exact: true }).fill("10");
  await page.getByLabel("Quantity", { exact: true }).fill("5000");
  await page.getByRole("combobox", { name: /Packing strategy/ }).selectOption("deeper_search");
  await page.locator("details.adjust > summary").click();
  await page.getByLabel("Search time budget (seconds)").fill("1");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  const warnings = page.locator(".result-panel .warns");
  await expect(warnings).toContainText("reached its time or candidate limit", { timeout: 15_000 });
  await expect(warnings).toContainText("not proof that the cargo cannot fit");
});

test("experimental Max Volume v2 can be selected and run with a visible method label", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("10");
  await page.getByLabel("Width", { exact: true }).fill("10");
  await page.getByLabel("Height", { exact: true }).fill("10");
  await page.getByRole("combobox", { name: "Packing strategy" }).selectOption("max_volume_v2");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  const placementSummary = page.locator(".result-panel").filter({ hasText: "Method:" });
  await expect(placementSummary).toContainText("Max Volume v2 (experimental)", { timeout: 15_000 });
  await expect(placementSummary).toContainText("1 placed");
});

test("freight estimate is withheld when any placed cargo item has no unit weight", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.getByLabel("Length", { exact: true }).fill("10");
  await page.getByLabel("Width", { exact: true }).fill("10");
  await page.getByLabel("Height", { exact: true }).fill("10");
  await page.getByText("Global rules, library and restrictions").click();
  await page.getByLabel("Clear width (cm)").fill("220");
  await page.getByLabel("Clear height (cm)").fill("210");
  await page.getByLabel("Calculate freight", { exact: true }).check();
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.locator(".cargo-summary")).toContainText("Not checked");
  const placementSummary = page.locator(".result-panel").filter({ hasText: "Placed weight:" });
  await expect(placementSummary).toContainText("Not checked");
  await expect(page.getByRole("link", { name: "Create freight estimate" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Estimate CO₂" })).toHaveCount(0);
  const missingWeightNotices = page.getByText("Freight estimate unavailable: add a unit weight for every placed item.", { exact: true });
  await expect(missingWeightNotices).toHaveCount(2);
  await expect(missingWeightNotices.first().locator("..")).not.toContainText("USD");
  for (const label of ["Download plan summary PDF", "Download warehouse PDF"]) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: label }).click();
    const download = await downloadPromise;
    const file = await download.path();
    expect(file).not.toBeNull();
    const contents = await readFile(file!);
    const reportText = extractPdfTextStreams(contents);
    expect(reportText).toContain("Not checked");
    expect(reportText).not.toContain("Placed cargo mass: 0.0 kg");
  }
  await page.getByLabel("Weight per item (kg)").fill("12");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(missingWeightNotices).toHaveCount(0);
  await expect(page.getByText("USD 0.00", { exact: true })).toBeVisible();
});

test("CBM calculator controls follow live locale changes", async ({ page }) => {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/cbm-calculator");
  await expect(page.getByRole("heading", { level: 1, name: "CBM Calculator" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add row" })).toBeVisible();
  const locales = [
    ["en", "CBM Calculator", "Add row"],
    ["es", "Calculadora CBM", "Agregar fila"],
    ["pt", "Calculadora CBM", "Adicionar linha"],
    ["fr", "Calculateur CBM", "Ajouter une ligne"],
    ["hi", "सीबीएम कैलकुलेटर", "पंक्ति जोड़ें"],
    ["de", "CBM-Rechner", "Zeile hinzufügen"],
    ["it", "Calcolatore CBM", "Aggiungi riga"],
    ["nl", "CBM-calculator", "Rij toevoegen"],
    ["pl", "Kalkulator CBM", "Dodaj wiersz"],
    ["ru", "Калькулятор CBM", "Добавить строку"],
    ["tr", "CBM Hesaplayıcı", "Satır ekle"],
    ["ar", "حاسبة CBM", "إضافة صف"],
    ["zh", "CBM 计算器", "添加行"],
    ["ja", "CBM計算機", "行を追加"],
    ["ko", "CBM 계산기", "행 추가"],
    ["vi", "Máy tính CBM", "Thêm hàng"],
  ] as const;

  for (const [locale, title, addRow] of locales) {
    await page.locator("select.lang").selectOption(locale);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("button", { name: addRow })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    const catalog = JSON.parse(await readFile(`src/messages/${locale}.json`, "utf8")) as { "site.title": string };
    await expect(page).toHaveTitle(catalog["site.title"]);
  }
});

test("planner controls follow live locale changes across all supported languages", async ({ page }) => {
  const locales = ["en", "es", "pt", "fr", "hi", "de", "it", "nl", "pl", "ru", "tr", "ar", "zh", "ja", "ko", "vi"];
  const catalogs = Object.fromEntries(await Promise.all(locales.map(async (locale) => [
    locale,
    JSON.parse(await readFile(`src/messages/${locale}.json`, "utf8")) as Record<string, string>,
  ])));
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/planner");
  for (const locale of locales) {
    const messages = catalogs[locale]!;
    await page.locator("select.lang").selectOption(locale);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages["planner.title"]!);
    await expect(page.getByRole("button", { name: messages["cargo.addRows"], exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: messages["cargo.handlingRoute"], exact: true })).toBeVisible();
    const maxVolumeV2 = page.locator('select').filter({ has: page.locator('option[value="max_volume_v2"]') });
    await expect(maxVolumeV2.locator('option[value="max_volume_v2"]')).toHaveText(messages["method.maxVolumeV2"]!);
    await maxVolumeV2.selectOption("max_volume_v2");
    await expect(page.getByText(messages["methodHint.maxVolumeV2"]!, { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    await expect(page).toHaveTitle(messages["site.title"]!);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", messages["site.description"]!);
  }
});

test("logistics surfaces keep their headings, actions, and metadata in the selected locale", async ({ page }) => {
  test.setTimeout(360_000);
  const expectHydrated = expect.configure({ timeout: 15_000 });
  const locales = ["en", "es", "pt", "fr", "hi", "de", "it", "nl", "pl", "ru", "tr", "ar", "zh", "ja", "ko", "vi"];
  const catalogs = Object.fromEntries(await Promise.all(locales.map(async (locale) => [
    locale,
    JSON.parse(await readFile(`src/messages/${locale}.json`, "utf8")) as Record<string, string>,
  ])));
  const surfaces = [
    { route: "/", heading: "home.hero.title", action: "home.ctaFree", role: "link" },
    { route: "/tools", heading: "nav.tools", action: "tool.density", role: "link" },
    { route: "/logistics", heading: "info.logistics", action: "info.openPlanner", role: "link" },
    { route: "/about-us", heading: "info.about", action: "info.openTools", role: "link" },
    { route: "/sales", heading: "info.pricing", action: "info.openCalculator", role: "link" },
    { route: "/contact", heading: "info.contact", action: "info.copyDraft", role: "button" },
    { route: "/disclaimer", heading: "info.disclaimer", action: "info.openGuides", role: "link" },
    { route: "/languages", heading: "info.languages", action: "nav.language", role: "combobox" },
    { route: "/legal/privacy", heading: "legal.privacy.title", action: "legal.privacy.section1.heading", role: "heading" },
    { route: "/guides/planner-import", heading: "guide.planner-import.title", action: "guide.openPlanner", role: "link" },
    { route: "/guides/20dc", heading: "guide.20dc.title", action: "guide.openPlanner", role: "link" },
    { route: "/guides/equipment/20DC", heading: "guide.profile.intro", headingLiteral: "20DC", action: "guide.profile.planWithEquipment", role: "link" },
    { route: "/tools/freight-density", heading: "tool.density.title", action: "tool.result", actionText: true },
    { route: "/tools/chargeable-weight", heading: "tool.chargeable.title", action: "tool.result", actionText: true },
    { route: "/tools/stowage-factor", heading: "tool.stowage.title", action: "tool.result", actionText: true },
    { route: "/tools/boxes-fit", heading: "tool.boxes-fit.title", action: "tool.result", actionText: true },
    { route: "/tools/container-count", heading: "tool.container-count.title", action: "tool.result", actionText: true },
    { route: "/tools/cbm-converter", heading: "tool.cbm-converter.title", action: "tool.result", actionText: true },
    { route: "/tools/inches-decimal", heading: "tool.inches-decimal.title", action: "tool.result", actionText: true },
    { route: "/tools/pallet-container", heading: "tool.pallet-container.title", action: "tool.result", actionText: true },
    { route: "/tools/warehouse-storage-cost", heading: "tool.warehouse-storage-cost.title", action: "tool.result", actionText: true },
    { route: "/tools/pallet-storage-cost", heading: "tool.pallet-storage-cost.title", action: "tool.result", actionText: true },
    { route: "/transport", heading: "transport.title", action: "transport.save", role: "button" },
    { route: "/pallet", heading: "pallet.title", action: "pallet.sendToPlanner", role: "button" },
    { route: "/dashboard", heading: "dashboard.heroTitle", action: "dashboard.savedTitle", role: "heading" },
    { route: "/tools/freight-cost", heading: "tool.cost.title", action: "tool.currency", role: "combobox" },
    { route: "/tools/volume-converter", heading: "tool.volume-converter.title", action: "tool.volumeUnit", role: "combobox" },
    { route: "/tools/warehouse-capacity", heading: "tool.warehouse-capacity.title", action: "tool.floorArea", role: "spinbutton" },
    { route: "/co2", heading: "co2.title", action: "co2.addLeg", role: "button" },
    { route: "/fba", heading: "fba.title", action: "calculator.length", role: "spinbutton" },
    { route: "/freight-class", heading: "freightClass.title", action: "freightClass.units", role: "combobox" },
    { route: "/legal/terms", heading: "legal.terms.title", action: "legal.terms.section1.heading", role: "heading" },
    { route: "/articles", heading: "article.archiveTitle", action: "article.open", role: "link" },
    { route: "/guides", heading: "guide.indexTitle", action: "guide.openGuide", role: "link" },
  ] as const;
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  let activeLocale = "en";
  const publicRoutes = ["/", "/logistics", "/about-us", "/sales", "/contact", "/disclaimer", "/languages", "/legal", "/articles", "/guides"];
  const expectedSurfaceHeading = (surface: (typeof surfaces)[number], locale: string, messages: Record<string, string>) => {
    if (surface.route === "/" && locale === "en") return "Know what fits before loading day.";
    if (surface.route === "/" && locale === "es") return "Comprueba qué cabe antes de coordinar el cargue.";
    const literal = "headingLiteral" in surface ? surface.headingLiteral : undefined;
    return literal ?? messages[surface.heading]!;
  };

  for (const surface of surfaces) {
    const publicSurface = publicRoutes.some((prefix) => surface.route === prefix || (prefix !== "/" && surface.route.startsWith(`${prefix}/`)));
    if (publicSurface) await endGuestSession(page);
    else await startWorkspaceGuestSession(page);
    // A slow optional asset in the dev server must not block the content and
    // hydration assertions for every route/locale pair.
    await page.goto(`${surface.route}?locale=${activeLocale}`, { waitUntil: "domcontentloaded" });
    // Let the persisted locale and its metadata hydrate before simulating a
    // user change; Playwright can otherwise race the first client effects.
    const persistedMessages = catalogs[activeLocale]!;
    await expectHydrated(page.locator("select.lang")).toHaveValue(activeLocale);
    await expectHydrated(page.getByRole("heading", { level: 1 })).toHaveText(expectedSurfaceHeading(surface, activeLocale, persistedMessages));
    await expect(page).toHaveTitle(persistedMessages["site.title"]!);
    for (const locale of locales) {
      const messages = catalogs[locale]!;
      await page.locator("select.lang").selectOption(locale);
      await expect(page.locator("select.lang"), `${surface.route} locale selector`).toHaveValue(locale);
      await expect(page.getByRole("heading", { level: 1 }), `${surface.route} heading in ${locale}`).toHaveText(expectedSurfaceHeading(surface, locale, messages));
      // Archive and guide card links include both the title and the action in
      // their accessible name, so assert that the localized action is present.
      if ("actionText" in surface) {
        await expect(page.getByText(messages[surface.action]!, { exact: true }).first()).toBeVisible();
      } else {
        await expect(page.getByRole(surface.role, { name: messages[surface.action]! }).first()).toBeVisible();
      }
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      await expect(page, `${surface.route} locale ${locale}`).toHaveTitle(messages["site.title"]!);
      const descriptions = page.locator('meta[name="description"]');
      await expect(descriptions).toHaveCount(1);
      await expect(descriptions).toHaveAttribute("content", messages["site.description"]!);
    }
    activeLocale = locales.at(-1)!;
  }
});

test("English article headings follow the selected locale in all 16 languages", async ({ page }) => {
  test.setTimeout(240_000);
  const locales = ["en", "es", "pt", "fr", "hi", "de", "it", "nl", "pl", "ru", "tr", "ar", "zh", "ja", "ko", "vi"];
  const articles = JSON.parse(await readFile("src/content/articles.json", "utf8")) as Array<{
    locale: string;
    path: string;
    title: string;
  }>;
  const localizedTitles = JSON.parse(await readFile("src/content/article-titles.i18n.json", "utf8")) as Record<string, Record<string, string>>;
  const polishTitles = JSON.parse(await readFile("src/content/article-titles.pl.json", "utf8")) as Record<string, string>;
  const legacyRedirects = new Set([
    "/english-articles/container-loading-calculator",
    "/english-articles/how-many-boxes-fit-in-a-container",
    "/english-articles/how-many-containers-do-i-need",
  ]);
  await endGuestSession(page);
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);

  for (const article of articles.filter((entry) => entry.locale === "en" && !legacyRedirects.has(entry.path))) {
    await page.goto(`${article.path}?locale=en`, { waitUntil: "domcontentloaded" });
    const language = page.locator("select.lang");
    await expect(language).toHaveValue("en");
    for (const locale of locales) {
      await language.selectOption(locale);
      await expect(language).toHaveValue(locale);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      const title = localizedTitles[article.path]?.[locale]
        ?? (locale === "pl" ? polishTitles[article.path] : undefined)
        ?? article.title;
      await expect(page.getByRole("heading", { level: 1 }), `${article.path} title in ${locale}`).toHaveText(title);
    }
  }
});

test("Arabic, Hindi, and Vietnamese article headings use their native scripts", async ({ page }) => {
  const locales = ["ar", "hi", "vi"] as const;
  const articles = JSON.parse(await readFile("src/content/articles.json", "utf8")) as Array<{
    locale: string;
    path: string;
    title: string;
  }>;
  const localizedTitles = JSON.parse(await readFile("src/content/article-titles.i18n.json", "utf8")) as Record<string, Record<string, string>>;
  const targets = articles.filter((article) => locales.includes(article.locale as (typeof locales)[number])
    && localizedTitles[article.path]?.[article.locale]);
  await endGuestSession(page);
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);

  for (const article of targets) {
    const locale = article.locale;
    await page.goto(`${article.path}?locale=${locale}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("select.lang")).toHaveValue(locale);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(localizedTitles[article.path]![locale]!);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
  }
  expect(targets).toHaveLength(12);
});

test("planner snapshot suggestion formats its timestamp in the selected language", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-29T15:00:00Z") });
  await page.context().addCookies([{ name: "cbm-locale", value: "es", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  let suggestedName = "";
  page.once("dialog", async (dialog) => {
    suggestedName = dialog.defaultValue();
    await dialog.dismiss();
  });
  await page.getByRole("button", { name: "Guardar snapshot" }).click();
  expect(suggestedName).toContain("29 nov 2026");
});

test("CBM example transfers its rows and units into the 3D planner", async ({ page }) => {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/cbm-calculator");
  await page.getByRole("button", { name: "Load example" }).click();
  await page.getByRole("button", { name: "Open 3D planner" }).click();
  await page.waitForURL("**/planner?from=cbm");
  await expect(page.getByText("55 pcs", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Load these rows" }).click();

  await expect(page.locator(".cargo-name")).toHaveCount(2);
  await expect(page.locator(".cargo-name").nth(0)).toHaveValue("Cartons");
  await expect(page.locator(".cargo-name").nth(1)).toHaveValue("Cases");
  await expect(page.locator(".cargo-card").nth(0).locator(".cargo-input-grid input").nth(3)).toHaveValue("45");
  await expect(page.locator(".cargo-card").nth(1).locator(".cargo-input-grid input").nth(3)).toHaveValue("10");
  await expect(page.getByText("20.640 m³", { exact: true })).toBeVisible();
});

test("pallet container estimate transfers the completed pallet units intact to the planner", async ({ page }) => {
  await page.context().addCookies([{
    name: "cbm-locale",
    value: "en",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
  }]);
  await page.goto("/tools/pallet-container");
  await page.getByLabel("Loaded pallet weight (kg)").fill("1250");
  await page.getByLabel("Pallet count").fill("2");
  await page.getByRole("button", { name: "Send pallet units to planner" }).click();
  await page.waitForURL("**/planner?from=cbm");
  await page.getByRole("button", { name: "Load these rows" }).click();

  const cargo = page.locator(".cargo-card").first();
  await expect(page.locator(".cargo-card")).toHaveCount(1);
  await expect(page.locator(".cargo-name")).toHaveValue("pallet");
  const inputs = cargo.locator(".cargo-input-grid input");
  await expect(inputs.nth(0)).toHaveValue("120");
  await expect(inputs.nth(1)).toHaveValue("100");
  await expect(inputs.nth(2)).toHaveValue("150");
  await expect(inputs.nth(3)).toHaveValue("2");
  await expect(inputs.nth(4)).toHaveValue("1250");
  await cargo.getByRole("button", { name: "Handling & route" }).click();
  await expect(page.getByLabel("This side up")).toBeChecked();
  await expect(page.getByLabel("Stackable")).not.toBeChecked();
  await inputs.nth(4).fill("");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.locator(".result-panel .warns")).toContainText("Unit weight is missing");
});

test("pallet container estimate combines different footprints and separates their input rows", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/tools/pallet-container");
  await page.getByLabel("Pallet count").fill("2");
  await page.getByLabel("Loaded pallet weight (kg)").fill("200");
  await page.getByRole("button", { name: "Add row" }).click();
  await page.getByLabel("Pallet length (cm)").nth(1).fill("100");
  await page.getByLabel("Pallet width (cm)").nth(1).fill("80");
  await page.getByLabel("Loaded height (cm)").nth(1).fill("130");
  await page.getByLabel("Loaded pallet weight (kg)").nth(1).fill("150");
  await page.getByLabel("Pallet count").nth(1).fill("1");
  await expect(page.getByText("3 pallet positions · 1 container (3) · payload checked", { exact: true })).toBeVisible();
  await page.getByText("Show pallet mix by container").click();
  await expect(page.getByRole("listitem").filter({ hasText: /container 1: pallet 1 \(Custom\): 2, pallet 2 \(Custom\): 1/i })).toBeVisible();

  await page.getByLabel("Pallet count").nth(1).fill("0");
  await expect(page.getByText("9 floor positions · 9 positions within payload · 1 containers", { exact: true })).toBeVisible();
  await page.getByLabel("Pallet count").nth(1).fill("1");
  await page.getByRole("button", { name: "Send pallet units to planner" }).click();
  await page.waitForURL("**/planner?from=cbm");
  await page.getByRole("button", { name: "Load these rows" }).click();
  await expect(page.locator(".cargo-card")).toHaveCount(2);
  await expect(page.locator(".cargo-input-grid input").nth(0)).toHaveValue("120");
  await expect(page.locator(".cargo-input-grid input").nth(3)).toHaveValue("2");
  await expect(page.locator(".cargo-card").nth(1).locator(".cargo-input-grid input").nth(0)).toHaveValue("100");
  await expect(page.locator(".cargo-card").nth(1).locator(".cargo-input-grid input").nth(3)).toHaveValue("1");
});

test("Best Fit chooses the smallest feasible sea profile when payload capacities differ", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.locator(".space-config select").selectOption("best_fit_sea");
  await page.getByLabel("Length", { exact: true }).fill("100");
  await page.getByLabel("Width", { exact: true }).fill("100");
  await page.getByLabel("Height", { exact: true }).fill("100");
  const cargoInputs = page.locator(".cargo-input-grid input");
  await cargoInputs.nth(3).fill("63");
  await cargoInputs.nth(4).fill("158");

  await expect(page.locator(".cargo-summary")).toContainText("40FR");
  await expect(page.locator(".profile-facts")).toContainText("40,200 kg");
});

test("Best Fit explains in Spanish when the suggested profile cannot hold the entered volume", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "es", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.locator(".space-config select").selectOption("best_fit_sea");
  await page.getByLabel("Largo", { exact: true }).fill("100");
  await page.getByLabel("Ancho", { exact: true }).fill("100");
  await page.getByLabel("Alto", { exact: true }).fill("100");
  const cargoInputs = page.locator(".cargo-input-grid input");
  await cargoInputs.nth(3).fill("100");

  await expect(page.locator(".preflight-panel")).toContainText("Antes de planificar");
  await expect(page.locator(".preflight-panel")).toContainText("El volumen total supera el volumen utilizable del equipo.");
  await expect(page.locator(".preflight-panel")).toContainText("100");
  await expect(page.locator(".preflight-panel")).toContainText("m³");
  await expect(page.getByRole("button", { name: "Planificar carga 3D" })).toBeEnabled();
});

test("cancelling a worker calculation keeps the previous plan visible", async ({ page }) => {
  await addCargoAndCalculate(page);
  await holdFutureWorkerRuns(page);
  const calculate = page.getByRole("button", { name: "Plan 3D cargo" });
  await calculate.click();
  await expect(page.getByRole("button", { name: "Compare strategies" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".run-config [role=alert]")).toContainText("Calculation cancelled");
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { __packWorkerTerminated?: boolean }).__packWorkerTerminated)).toBe(true);
});

test("packing workers wait for the same-origin lock held by another tab", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/planner");
  await page.evaluate(async () => {
    const host = window as Window & { __releasePackingLock?: () => void };
    await new Promise<void>((ready) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      host.__releasePackingLock = release;
      void navigator.locks.request("cbm-planner-packing-worker", async () => {
        ready();
        await held;
      });
    });
  });

  const planner = await page.context().newPage();
  await planner.goto("/planner");
  await planner.getByLabel("Length", { exact: true }).fill("60");
  await planner.getByLabel("Width", { exact: true }).fill("40");
  await planner.getByLabel("Height", { exact: true }).fill("40");
  await planner.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect.poll(() => planner.evaluate(async () => {
    const state = await navigator.locks.query();
    return state.pending.filter((lock) => lock.name === "cbm-planner-packing-worker").length;
  })).toBe(1);

  await planner.getByRole("button", { name: "Cancel" }).click();
  await expect(planner.locator(".run-config [role=alert]")).toContainText("Calculation cancelled");
  await expect.poll(() => planner.evaluate(async () => {
    const state = await navigator.locks.query();
    return state.pending.filter((lock) => lock.name === "cbm-planner-packing-worker").length;
  })).toBe(0);

  await page.evaluate(() => (window as Window & { __releasePackingLock?: () => void }).__releasePackingLock?.());
  await planner.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(planner.getByText("1 / 1", { exact: true })).toBeVisible({ timeout: 20_000 });
  await planner.close();
});

test("packing workers use IndexedDB coordination when Web Locks are unavailable", async ({ page }) => {
  await page.context().addCookies([{ name: "cbm-locale", value: "en", url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000" }]);
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, "locks", { configurable: true, value: undefined });
    class PendingWorker extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      postMessage(message: unknown) {
        const host = window as Window & { __packWorkerMessages?: unknown[] };
        host.__packWorkerMessages = [...(host.__packWorkerMessages ?? []), message];
      }
      terminate() {}
    }
    window.Worker = PendingWorker as unknown as typeof Worker;
  });

  const tabs = [page, await page.context().newPage()];
  for (const tab of tabs) {
    await tab.goto("/planner");
    await tab.getByLabel("Length", { exact: true }).fill("60");
    await tab.getByLabel("Width", { exact: true }).fill("40");
    await tab.getByLabel("Height", { exact: true }).fill("40");
  }

  await tabs[0]!.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect.poll(() => tabs[0]!.evaluate(() =>
    (window as Window & { __packWorkerMessages?: unknown[] }).__packWorkerMessages?.length ?? 0,
  )).toBe(1);

  await tabs[1]!.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect.poll(() => tabs[1]!.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("cbm-coordination", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("locks", "readonly");
    const lock = await new Promise<{ owner: string } | undefined>((resolve, reject) => {
      const request = tx.objectStore("locks").get("cbm-planner-packing-worker");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return lock?.owner;
  })).toBeTruthy();
  expect(await tabs[1]!.evaluate(() =>
    (window as Window & { __packWorkerMessages?: unknown[] }).__packWorkerMessages?.length ?? 0,
  )).toBe(0);

  await tabs[0]!.getByRole("button", { name: "Cancel" }).click();
  await expect(tabs[0]!.locator(".run-config [role=alert]")).toContainText("Calculation cancelled");
  await expect.poll(() => tabs[1]!.evaluate(() =>
    (window as Window & { __packWorkerMessages?: unknown[] }).__packWorkerMessages?.length ?? 0,
  )).toBe(1);
  await tabs[1]!.getByRole("button", { name: "Cancel" }).click();
  await expect(tabs[1]!.locator(".run-config [role=alert]")).toContainText("Calculation cancelled");
  await tabs[1]!.close();
});

test("cancelling strategy comparison preserves the current plan", async ({ page }) => {
  await addCargoAndCalculate(page);
  await holdFutureWorkerRuns(page);

  await page.getByRole("button", { name: "Compare strategies" }).click();
  await expect(page.getByRole("button", { name: "Plan 3D cargo" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { __packWorkerMessages?: unknown[] }).__packWorkerMessages?.length ?? 0)).toBe(1);
  const comparisonBudget = await page.evaluate(() => {
    const messages = (window as Window & { __packWorkerMessages?: Array<{ budgetMs?: number }> }).__packWorkerMessages ?? [];
    return messages[0]?.budgetMs ?? Number.POSITIVE_INFINITY;
  });
  expect(comparisonBudget).toBeLessThan(90_000);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Strategy comparison cancelled." })).toBeVisible();
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { __packWorkerTerminated?: boolean }).__packWorkerTerminated)).toBe(true);
});

test("cancelling equal-quantity FCL search preserves the current plan", async ({ page }) => {
  await addCargoAndCalculate(page);
  await page.getByLabel("Planning mode").selectOption("equal_quantity_fcl");
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.locator(".run-result")).toBeVisible({ timeout: 20_000 });
  const previousResult = await page.locator(".run-result").innerText();
  await holdFutureWorkerRuns(page);
  await page.getByRole("button", { name: "Plan 3D cargo" }).click();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { __packWorkerMessages?: unknown[] }).__packWorkerMessages?.length ?? 0)).toBe(1);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".run-config [role=alert]")).toContainText("Calculation cancelled");
  await expect.poll(async () => (await page.locator(".run-result").innerText()).replace(/\s+/g, " ").trim())
    .toBe(previousResult.replace(/\s+/g, " ").trim());
  await expect.poll(() => page.evaluate(() => (window as Window & { __packWorkerTerminated?: boolean }).__packWorkerTerminated)).toBe(true);
});

test("equal-quantity FCL shows a translated best-so-far warning when the worker budget expires", async ({ page }) => {
  await addCargoAndCalculate(page);
  await page.getByLabel("Planning mode").selectOption("equal_quantity_fcl");
  await page.locator("select").first().selectOption("es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await page.evaluate(() => {
    class BudgetExpiredWorker extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      static request: unknown;
      postMessage(message: unknown) {
        BudgetExpiredWorker.request = message;
        window.setTimeout(() => this.onmessage?.({ data: {
          qty: 0,
          result: { requested: 1, placed: 0, unplaced: 1, placements: [], warnings: [], metrics: { volumeUsedMm3: 0, weightG: 0 }, methodUsed: "max_volume", elapsedMs: 1, seed: 1 },
          limitReached: false,
          activeRows: 1,
          searchCeiling: 10000,
          budgetExhausted: true,
        } } as MessageEvent), 0);
      }
      terminate() {}
    }
    window.Worker = BudgetExpiredWorker as unknown as typeof Worker;
    (window as Window & { __fclWorkerRequest?: unknown }).__fclWorkerRequest = () => BudgetExpiredWorker.request;
  });

  await page.getByRole("button", { name: "Planificar carga 3D" }).click();
  const status = page.locator(".run-config [role=status]");
  await expect(status).toContainText("Se agotó el tiempo de búsqueda");
  await expect(status).toContainText("no un máximo comprobado");
  const request = await page.evaluate(() => (window as Window & { __fclWorkerRequest?: () => { task?: string; budgetMs?: number } }).__fclWorkerRequest?.());
  expect(request?.task).toBe("equal_quantity_fcl");
  expect(request?.budgetMs).toBe(10_000);
});
