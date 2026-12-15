import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { endGuestSession, startGuestSession } from "./session-helpers";

const locales = ["en", "es", "pt", "fr", "hi", "de", "it", "nl", "pl", "ru", "tr", "ar", "zh", "ja", "ko", "vi"];

test.beforeEach(async ({ page }) => startGuestSession(page));

function messages(locale: string): Record<string, string> {
  return JSON.parse(readFileSync(resolve(process.cwd(), "src/messages", `${locale}.json`), "utf8")) as Record<string, string>;
}

test("planner language selector translates the active controls and document metadata in every locale", async ({ page }) => {
  const localeHmrErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /\[Turbopack HMR\].*Expected module to match pattern/.test(message.text())) {
      localeHmrErrors.push(message.text());
    }
  });
  await page.goto("/planner?locale=en");
  const language = page.locator("select").first();
  const heading = page.getByRole("heading", { level: 1 });

  for (const locale of locales) {
    await language.selectOption(locale);
    const catalog = messages(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    await expect(language).toHaveValue(locale);
    await expect(heading).toHaveText(catalog["planner.title"]);
    await expect(page).toHaveTitle(catalog["site.title"]);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", catalog["site.description"]);
    await expect(page.getByText(catalog["cargo.addRows"], { exact: true })).toBeVisible();
  }
  expect(localeHmrErrors).toEqual([]);
});

test("primary and tools navigation translate in every locale", async ({ page }) => {
  await page.goto("/planner?locale=en");
  const language = page.locator("select").first();
  const appNavKeys = ["nav.planner", "nav.dashboard", "nav.quotes"];
  const toolNavKeys = [
    "nav.calculator", "nav.class", "nav.pallet", "nav.co2", "nav.fba", "nav.allTools",
  ];

  for (const locale of locales) {
    await language.selectOption(locale);
    const catalog = messages(locale);
    const nav = page.getByRole("navigation", { name: catalog["nav.primary"] });
    for (const key of appNavKeys) {
      await expect(nav.getByRole("link", { name: catalog[key], exact: true }), `${locale}: ${key}`).toBeVisible();
    }
    const toolsMenu = nav.locator("details.nav-menu");
    await toolsMenu.locator("summary").click();
    for (const key of toolNavKeys) {
      await expect(toolsMenu.getByRole("link", { name: catalog[key], exact: true }), `${locale}: ${key}`).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: catalog["nav.guides"], exact: true })).toHaveCount(0);
    await nav.getByText(catalog["nav.tools"], { exact: true }).click();
  }
});

test("pallet library options follow the active language in every locale", async ({ page }) => {
  await page.goto("/pallet?locale=en");
  const language = page.locator("select").first();
  for (const locale of locales) {
    await language.selectOption(locale);
    const catalog = messages(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator('option[value="eur"]')).toHaveText(catalog["pallet.typeEur"]!);
    await expect(page.locator('option[value="us48"]')).toHaveText(catalog["pallet.typeUs48"]!);
    await expect(page.locator('option[value="asia"]')).toHaveText(catalog["pallet.typeAsia"]!);
  }
});

test("pallet presets stay translated in planner rules and the mixed pallet tool", async ({ page }) => {
  await page.goto("/planner?locale=en");
  await page.getByLabel("Length", { exact: true }).fill("60");
  await page.getByLabel("Width", { exact: true }).fill("40");
  await page.getByLabel("Height", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Handling & route" }).click();
  await page.getByLabel("Loading method").selectOption("pallet_required");

  const language = page.locator("select").first();
  for (const locale of locales) {
    await language.selectOption(locale);
    const catalog = messages(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    const palletType = page.locator(".cargo-rules select").nth(2);
    await expect(palletType.locator('option[value="eur"]')).toHaveText(catalog["pallet.typeEur"]!);
    await expect(palletType.locator('option[value="us48"]')).toHaveText(catalog["pallet.typeUs48"]!);
    await expect(palletType.locator('option[value="asia"]')).toHaveText(catalog["pallet.typeAsia"]!);
  }

  await page.goto("/tools/pallet-container?locale=en");
  const toolLanguage = page.locator("select").first();
  for (const locale of locales) {
    await toolLanguage.selectOption(locale);
    const catalog = messages(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    const palletType = page.locator('select option[value="eur"]');
    await expect(palletType).toHaveText(catalog["pallet.typeEur"]!);
    await expect(page.locator('select option[value="us48"]')).toHaveText(catalog["pallet.typeUs48"]!);
    await expect(page.locator('select option[value="asia"]')).toHaveText(catalog["pallet.typeAsia"]!);
  }
});

test("article archive titles match the selected locale", async ({ page }) => {
  await endGuestSession(page);
  test.setTimeout(180_000);
  page.setDefaultNavigationTimeout(90_000);
  const articles = JSON.parse(readFileSync("src/content/articles.json", "utf8")) as Array<{
    locale: string;
    path: string;
    title: string;
  }>;
  const localizedTitles = JSON.parse(readFileSync("src/content/article-titles.i18n.json", "utf8")) as Record<string, Record<string, string>>;
  const polishTitles = JSON.parse(readFileSync("src/content/article-titles.pl.json", "utf8")) as Record<string, string>;
  await page.goto("/articles?locale=en", { waitUntil: "domcontentloaded" });
  const language = page.locator("select.lang");
  await expect(language).toHaveValue("en");

  for (const locale of locales) {
    await language.selectOption(locale);
    await expect(language).toHaveValue(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    let visible = articles.filter((article) => article.locale === locale);
    if (locale !== "en" && visible.length === 0) visible = articles.filter((article) => article.locale === "en");
    const cardTitles = page.locator("main a.card h2");
    await expect(cardTitles, `${locale} article count`).toHaveCount(visible.length);
    for (let index = 0; index < visible.length; index++) {
      const article = visible[index]!;
      const title = localizedTitles[article.path]?.[locale]
        ?? (locale === "pl" ? polishTitles[article.path] : undefined)
        ?? article.title;
      await expect(cardTitles.nth(index), `${locale} ${article.path}`).toHaveText(title);
    }
  }
});
