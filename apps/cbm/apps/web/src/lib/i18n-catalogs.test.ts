import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const catalogDirectory = fileURLToPath(new URL("../messages/", import.meta.url));
const locales = readdirSync(catalogDirectory)
  .filter((file) => file.endsWith(".json"))
  .map((file) => file.slice(0, -5))
  .sort();

function readCatalog(locale: string): Record<string, string> {
  return JSON.parse(
    readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8").replace(/^\uFEFF/, ""),
  ) as Record<string, string>;
}

describe("translated message catalogs", () => {
  const english = readCatalog("en");

  it("keeps all catalogs aligned and every message non-empty", () => {
    for (const locale of locales) {
      const catalog = readCatalog(locale);
      expect(Object.keys(catalog).sort(), `${locale} keys`).toEqual(Object.keys(english).sort());
      for (const [key, message] of Object.entries(catalog)) {
        expect(typeof message, `${locale}.${key} type`).toBe("string");
        expect(message.trim(), `${locale}.${key} must not be empty`).not.toBe("");
      }
    }
  });

  it("preserves every interpolation placeholder in each translated message", () => {
    const placeholders = (message: string) => [...message.matchAll(/\{([^{}]+)\}/g)]
      .map((match) => match[1]!)
      .sort();

    for (const locale of locales) {
      const catalog = readCatalog(locale);
      for (const [key, source] of Object.entries(english)) {
        expect(placeholders(catalog[key]!), `${locale}.${key} placeholders`).toEqual(placeholders(source));
      }
    }
  });
});
