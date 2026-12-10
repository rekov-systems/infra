"use client";

import { Document, Page, StyleSheet, Text, pdf } from "@react-pdf/renderer";
import { useLocale } from "@/components/shell/locale";
import { freightQuoteHasUnknownCargoWeight, freightQuoteValidityMessage, type SavedFreightQuote } from "@/lib/freight-quotes";
import { useState } from "react";

const styles = StyleSheet.create({ page: { padding: 36, fontSize: 10, color: "#172033" }, title: { fontSize: 18, marginBottom: 16, color: "#0f172a" }, row: { marginBottom: 7 }, note: { marginTop: 18, paddingTop: 10, borderTop: "1 solid #cbd5e1", fontSize: 9, lineHeight: 1.5, color: "#475569" } });

export function FreightQuotePdfButton({ quote }: { quote: SavedFreightQuote }) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function download() {
    setBusy(true); setError(false);
    try {
      const weight = Number(quote.weight), volume = Number(quote.volume), rate = Number(quote.rate);
      const divisor = Number(quote.divisor);
      const chargeable = quote.rateBasis === "chargeable_kg"
        ? Math.max(weight, volume * 1_000_000 / divisor)
        : Math.max(volume, weight / 1000);
      const unit = quote.rateBasis === "chargeable_kg" ? t("tool.ratePerKg") : t("tool.ratePerWM");
      const currentDate = new Date();
      const today = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(currentDate.getDate()).padStart(2, "0")}`;
      const validityMessage = freightQuoteValidityMessage(quote, today);
      const doc = <Document><Page size="A4" style={styles.page}>
        <Text style={styles.title}>{t("transport.quote.title")}: {quote.name}</Text>
        <Text style={styles.row}>{t("tool.result")}: {quote.currency} {quote.amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
        <Text style={styles.row}>{t("tool.enterWeight")}: {weight.toLocaleString(locale)} kg</Text>
        <Text style={styles.row}>{t("tool.enterVolume")}: {volume.toLocaleString(locale)} m³</Text>
        <Text style={styles.row}>{t("transport.rateBasis")}: {unit}</Text>
        <Text style={styles.row}>{t("tool.chargeable")}: {chargeable.toLocaleString(locale, { maximumFractionDigits: 3 })} {quote.rateBasis === "chargeable_kg" ? "kg" : "W/M"}</Text>
        <Text style={styles.row}>{unit}: {rate.toLocaleString(locale)} {quote.currency}</Text>
        {quote.rateBasis === "chargeable_kg" ? <Text style={styles.row}>{t("tool.divisor")}: {divisor.toLocaleString(locale)}</Text> : null}
        <Text style={styles.row}>{t("tool.fuel")}: {Number(quote.fuel).toLocaleString(locale)}%</Text>
        <Text style={styles.row}>{t("tool.fees")}: {quote.currency} {Number(quote.fees).toLocaleString(locale)}</Text>
        <Text style={styles.row}>{t("transport.quote.created")}: {new Date(quote.createdAt).toLocaleDateString(locale)}</Text>
        {validityMessage ? <Text style={styles.row}>{t(validityMessage)}</Text> : null}
        {freightQuoteHasUnknownCargoWeight(quote) ? <Text style={styles.row}>{t("warn.missingUnitWeight")}</Text> : null}
        <Text style={styles.note}>{t(quote.rateBasis === "chargeable_kg" ? "tool.calculationNote" : "tool.wmCostNote")}</Text>
      </Page></Document>;
      const blob = await pdf(doc).toBlob();
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `freight-quote-${quote.id}.pdf`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { setError(true); } finally { setBusy(false); }
  }

  return <span><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void download()}>{busy ? t("pdf.creating") : t("transport.quote.exportPdf")}</button>{error ? <span role="alert" className="ml-2 text-sm text-red-700">{t("pdf.error")}</span> : null}</span>;
}
