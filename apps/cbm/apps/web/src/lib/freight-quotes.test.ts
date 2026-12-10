import { describe, expect, it } from "vitest";
import { PlanSettingsSchema } from "@cbm/domain";
import { calculateSavedFreightQuoteAmount, freightQuoteHasUnknownCargoWeight, freightQuoteValidityMessage, parseSavedFreightQuotes, type SavedFreightQuote } from "./freight-quotes";

const quote: SavedFreightQuote = {
  id: "fq_test_1", name: "Test", createdAt: 1, weight: "1000", volume: "2", rate: "50",
  rateBasis: "wm", divisor: "6000", fuel: "10", fees: "5", currency: "USD", scenarioId: "",
  amount: 115,
};

describe("saved freight quotes", () => {
  it("recalculates W/M and chargeable kilogram estimates", () => {
    expect(calculateSavedFreightQuoteAmount(quote)).toBeCloseTo(115);
    expect(calculateSavedFreightQuoteAmount({ ...quote, rateBasis: "chargeable_kg", divisor: "500", rate: "0.2", fuel: "0", fees: "0" })).toBeCloseTo(800);
  });

  it("rejects invalid numbers and amounts inconsistent with quote inputs", () => {
    expect(parseSavedFreightQuotes(JSON.stringify([quote]))).toHaveLength(1);
    expect(parseSavedFreightQuotes(JSON.stringify([{ ...quote, amount: 999 }]))).toHaveLength(0);
    expect(parseSavedFreightQuotes(JSON.stringify([{ ...quote, weight: "Infinity" }]))).toHaveLength(0);
    expect(parseSavedFreightQuotes(JSON.stringify([{ ...quote, currency: "usd" }]))).toHaveLength(0);
  });

  it("preserves unknown cargo mass as an unassessed freight quote input", () => {
    const draft = (unitWeightG?: number) => ({
      version: 1 as const,
      lines: [{ unitWeightG }],
      measurement: { lengthSystem: "metric" as const, weightSystem: "metric" as const },
    });
    expect(freightQuoteHasUnknownCargoWeight({ cargoDraft: draft() })).toBe(true);
    expect(freightQuoteHasUnknownCargoWeight({ cargoDraft: draft(0) })).toBe(false);
    expect(freightQuoteHasUnknownCargoWeight({ cargoDraft: draft(1200) })).toBe(false);
  });

  it("preserves tariff dates and reports future or expired sources", () => {
    const dated = { ...quote, sourceValidFrom: "2026-12-01", sourceValidTo: "2026-12-31" };
    expect(parseSavedFreightQuotes(JSON.stringify([dated]))[0]?.sourceValidTo).toBe("2026-12-31");
    expect(freightQuoteValidityMessage(dated, "2026-11-30")).toBe("transport.scenarioFuture");
    expect(freightQuoteValidityMessage(dated, "2027-01-01")).toBe("transport.scenarioExpired");
    expect(parseSavedFreightQuotes(JSON.stringify([{ ...dated, sourceValidTo: "2026-99-99" }]))).toHaveLength(0);
    expect(PlanSettingsSchema.parse({ freight: { quoteValidFrom: dated.sourceValidFrom, quoteValidTo: dated.sourceValidTo } }).freight).toMatchObject({ quoteValidFrom: "2026-12-01", quoteValidTo: "2026-12-31" });
  });
});
