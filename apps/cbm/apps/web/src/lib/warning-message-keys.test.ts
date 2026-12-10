import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WARNING_MESSAGE_KEYS } from "./warning-message-keys";

const locales = ["en", "es", "pt", "fr", "hi", "de", "it", "nl", "pl", "ru", "tr", "ar", "zh", "ja", "ko", "vi"];
// Keep this list aligned with every code emitted by packages/plan-verifier.
// A newly added verifier violation must not leak its internal code in the UI.
const verifierCodes = [
  "UNKNOWN_LINE", "PLACEMENT_DOOR_OPENING_EXCEEDED", "DUPLICATE_INSTANCE", "DUPLICATE_PLACEMENT_ORDER", "INSTANCE_OUT_OF_RANGE",
  "PLACEMENT_WEIGHT_MISMATCH", "INVALID_PLACEMENT_GEOMETRY", "OUT_OF_SPACE",
  "OVERLAP", "UPRIGHT_REQUIRED", "ORIENTATION_NOT_ALLOWED", "NOT_STACKABLE",
  "ON_NON_STACKABLE", "ON_FRAGILE", "MAX_STACK_LAYERS_EXCEEDED",
  "MAX_STACK_WEIGHT_EXCEEDED", "STACK_WEIGHT_UNASSESSED", "INSUFFICIENT_SUPPORT",
  "UNBALANCED_RIGID_SUPPORT", "GROUPS_NOT_SEPARATE", "PAYLOAD_EXCEEDED",
] as const;
const verifierSource = readFileSync(
  fileURLToPath(new URL("../../../../packages/plan-verifier/src/verify.ts", import.meta.url)),
  "utf8",
);
const catalogs = Object.fromEntries(locales.map((locale) => [
  locale,
  JSON.parse(readFileSync(fileURLToPath(new URL(`../messages/${locale}.json`, import.meta.url)), "utf8").replace(/^\uFEFF/, "")) as Record<string, string>,
]));

describe("independent verifier warning translations", () => {
  it("keeps its audited code list aligned with codes emitted by the verifier", () => {
    const emittedCodes = new Set(
      [...verifierSource.matchAll(/"([A-Z][A-Z_]+)"/g)]
        .map((match) => match[1]!)
        .filter((code) => Object.hasOwn(WARNING_MESSAGE_KEYS, code)),
    );
    expect([...emittedCodes].sort()).toEqual([...verifierCodes].sort());
  });

  it("maps every emitted verifier code to translated copy in all supported locales", () => {
    for (const code of verifierCodes) {
      const key = WARNING_MESSAGE_KEYS[code];
      const english = catalogs.en![key]!;
      expect(english).not.toBe(key);
      for (const locale of locales) {
        const message = catalogs[locale]![key]!;
        expect(message, `${code} in ${locale}`).not.toBe(key);
        if (locale !== "en") expect(message, `${code} fallback in ${locale}`).not.toBe(english);
      }
    }
  });
});
