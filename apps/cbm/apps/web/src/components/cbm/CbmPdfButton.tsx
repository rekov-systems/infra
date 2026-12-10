"use client";

import { gToDisplayWeight, inputUnitsLabel, mmToDisplayLength, type CargoLine, type MeasurementContext } from "@cbm/domain";
import type { ContainerRecommendation, VolumeTotals, WmResult } from "@cbm/volume-engine";
import { pdf, Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { useState } from "react";

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10 },
  title: { fontSize: 16, marginBottom: 12 },
});

export function CbmPdfButton({
  lines,
  totals,
  wm,
  freight,
  recommendations,
  measurement,
}: {
  lines: CargoLine[];
  totals: VolumeTotals;
  wm: WmResult;
  freight: number;
  recommendations: ContainerRecommendation[];
  measurement: MeasurementContext;
}) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function download() {
    setBusy(true);
    setError(false);
    try {
    const doc = (
      <Document>
        <Page size="A4" style={styles.page}>
          <Text style={styles.title}>{t("pdf.cbmTitle")}</Text>
          <Text>{t("pdf.pieces")}: {formatNumber(locale, totals.pieces, 0)}</Text>
          <Text>{t("pdf.volume")}: {formatNumber(locale, totals.volumeM3, 3)} m³</Text>
          <Text>{t("pdf.weight")}: {totals.weightKnown ? `${formatNumber(locale, totals.weightKg, 1)} kg` : t("calculator.notChecked")}</Text>
          {!totals.weightKnown ? <Text>{t("warn.missingUnitWeight")}</Text> : null}
          <Text>{t("pdf.recommended")}: {recommendations[0]?.profileId ?? "—"}</Text>
          <Text>{t("pdf.chargeable")}: {formatNumber(locale, wm.chargeableWM, 3)}</Text>
          <Text>{t("pdf.freightEstimate")}: {formatNumber(locale, freight, 2)}</Text>
          <Text>{t("pdf.unitsNote")}: {inputUnitsLabel(measurement)}</Text>
          <View style={{ marginTop: 12 }}>
            {lines.map((l, i) => (
              <Text key={l.lineId}>
                #{formatNumber(locale, i + 1, 0)} {l.name || l.lineId} · {formatNumber(locale, mmToDisplayLength(l.lengthMm, measurement), 1)} × {formatNumber(locale, mmToDisplayLength(l.widthMm, measurement), 1)} × {formatNumber(locale, mmToDisplayLength(l.heightMm, measurement), 1)} {measurement.lengthSystem === "metric" ? "cm" : "in"} · {t("pdf.quantity")} {formatNumber(locale, l.quantity, 0)} · {t("pdf.lineVolume")} {formatNumber(locale, l.lengthMm * l.widthMm * l.heightMm * l.quantity / 1_000_000_000, 3)} m³ · {t("pdf.lineWeight")} {l.unitWeightG == null ? t("calculator.notChecked") : `${formatNumber(locale, gToDisplayWeight(l.unitWeightG * l.quantity, measurement), 1)} ${measurement.weightSystem === "metric" ? "kg" : "lb"}`}
              </Text>
            ))}
          </View>
        </Page>
      </Document>
    );
    const blob = await pdf(doc).toBlob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "cbm-report.pdf";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download()}>
        {busy ? t("pdf.creating") : t("pdf.downloadCbm")}
      </button>
      {error ? <p role="alert" className="mt-1 text-sm text-red-700">{t("pdf.error")}</p> : null}
    </div>
  );
}
