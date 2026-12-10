"use client";

import type { CargoLine, PackingResult } from "@cbm/domain";
import { pdf, Document, Page, Text, Image, StyleSheet } from "@react-pdf/renderer";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { WARNING_MESSAGE_KEYS } from "@/lib/warning-message-keys";
import { containerReportTotals } from "@/lib/planner-report";
import { useState } from "react";

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10 },
  title: { fontSize: 16, marginBottom: 8 },
});

export function PlannerPdfButton({
  result,
  profileId,
  mode,
  lines,
  getSceneSnapshot,
  containerIndex,
}: {
  result: PackingResult;
  profileId: string;
  mode: "summary" | "warehouse";
  lines: CargoLine[];
  getSceneSnapshot?: () => Promise<string | null>;
  containerIndex: number;
}) {
  const { t, td, locale  } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const methodKey: Record<string, string> = {
    max_volume: "method.maxVolume", max_volume_v2: "method.maxVolumeV2", best_balance: "method.balance", easy_loading: "method.easy",
    stability_first: "method.stability", route_first: "method.route", deeper_search: "method.deep",
    sequence_feasible: "method.sequence",
    pro_optimization: "method.pro", layer_build: "method.layers", axle_aware: "method.axleAware",
  };
  async function download() {
    setBusy(true);
    setError(false);
    try {
    const sceneSnapshot = await getSceneSnapshot?.().catch(() => null) ?? null;
    const placedByLine = result.placements.reduce<Record<string, number>>((counts, placement) => {
      counts[placement.lineId] = (counts[placement.lineId] ?? 0) + 1;
      return counts;
    }, {});
    const lineById = new Map(lines.map((line) => [line.lineId, line]));
    const placedMassKnown = (placements: PackingResult["placements"]) => placements.every((placement) => lineById.get(placement.lineId)?.unitWeightG != null);
    const containerIndices = result.containerSummaries?.length
      ? result.containerSummaries.map((summary) => summary.index)
      : [...new Set(result.placements.map((placement) => placement.containerIndex ?? 0))];
    if (!containerIndices.length) containerIndices.push(0);
    const multipleContainers = containerIndices.length > 1 || containerIndices.some((index) => index > 0);
    const doc = (
      <Document>
        <Page size="A4" style={styles.page}>
          <Text style={styles.title}>
            {mode === "warehouse" ? t("pdf.warehouseTitle") : t("pdf.planTitle")} — {profileId}
          </Text>
          <Text>
            {t("pdf.placed")}: {result.placed} {t("pdf.of")} {result.requested} · {t("pdf.unplaced")}: {result.unplaced}
          </Text>
          {result.containerSummaries?.length ? <Text>{t("pdf.container")}: {result.containerSummaries.length}</Text> : null}
          <Text>{t("pdf.placedVolume")}: {formatNumber(locale, result.metrics.volumeUsedMm3 / 1e9, 3)} m³</Text>
          <Text>{t("pdf.placedWeight")}: {placedMassKnown(result.placements) ? `${formatNumber(locale, result.metrics.weightG / 1000, 1)} kg` : t("calculator.notChecked")}</Text>
          <Text style={{ marginTop: 10, fontSize: 11 }}>{t("pdf.assumptions")}</Text>
          <Text>{t("pdf.nonCertification")}</Text>
          <Text>{t("pdf.method")}: {td(methodKey[result.methodUsed] ?? result.methodUsed)}</Text>
          {result.metrics.axleLoads?.map((axle) => <Text key={`axle-${axle.axleIndex}`}>{t("pdf.axle")}{formatNumber(locale, axle.axleIndex + 1, 0)}: {formatNumber(locale, axle.loadKg, 1)} kg{axle.limitKg != null ? ` / ${t("pdf.limit")}: ${formatNumber(locale, axle.limitKg, 1)} kg` : ""}</Text>)}
          <Text>{t("pdf.positionUnit")}: cm</Text>
          {!multipleContainers && sceneSnapshot ? <>
            <Text style={{ marginTop: 12, fontSize: 13 }}>{t("pdf.sceneSnapshot")} · {t("pdf.container")} {containerIndex + 1}</Text>
            <Image src={sceneSnapshot} style={{ width: "100%", height: 220, objectFit: "contain", marginBottom: 8 }} />
          </> : !multipleContainers ? <Text style={{ marginTop: 10 }}>{t("pdf.snapshotUnavailable")}</Text> : null}
          {multipleContainers ? <Text style={{ marginTop: 10 }}>{t("pdf.containerBreakdown")}</Text> : null}
          {!multipleContainers ? result.placements.map((p) => (
            <Text key={`${p.lineId}-${p.instanceIndex}`}>
              {p.containerIndex != null ? `${t("pdf.container")} ${formatNumber(locale, p.containerIndex + 1, 0)} · ` : ""}#{formatNumber(locale, p.placementOrder + 1, 0)} {lines.find((line) => line.lineId === p.lineId)?.name || p.lineId} · {t("pdf.position")} {formatNumber(locale, p.xMm / 10, 1)} × {formatNumber(locale, p.yMm / 10, 1)} × {formatNumber(locale, p.zMm / 10, 1)} cm
            </Text>
          )) : null}
          {mode === "warehouse" && !multipleContainers ? <>
            <Text style={{ marginTop: 12, fontSize: 13 }}>{t("pdf.warehouseHandling")}</Text>
            {lines.map((line) => {
              const placed = placedByLine[line.lineId] ?? 0;
              const unplaced = Math.max(0, line.quantity - placed);
              return <Text key={`handling-${line.lineId}`}>
                {line.name || line.lineId}{line.sku ? ` · ${t("pdf.sku")}: ${line.sku}` : ""} · {t("pdf.placedUnits")}: {placed}/{line.quantity} · {t("pdf.unplacedUnits")}: {unplaced}
                {line.groupName ? ` · ${t("pdf.group")}: ${line.groupName}` : ""}
                {line.stopOrder ? ` · ${t("pdf.stop")}: ${line.stopOrder}${line.stopName ? ` — ${line.stopName}` : ""}` : line.stopName ? ` · ${t("pdf.stop")}: ${line.stopName}` : ""}
                {line.loadNote ? `\n${t("pdf.instructions")}: ${line.loadNote}` : ""}
              </Text>;
            })}
          </> : null}
          {result.warnings.length ? <Text style={{ marginTop: 12 }}>{t("pdf.warnings")}</Text> : null}
          {result.warnings.map((warning, index) => <Text key={`${warning.code}-${warning.lineId ?? index}`}>{t(WARNING_MESSAGE_KEYS[warning.code])}{warning.lineId ? ` · ${lines.find((line) => line.lineId === warning.lineId)?.name || warning.lineId}` : ""}</Text>)}
        </Page>
        {multipleContainers ? containerIndices.map((index) => {
          const placements = result.placements.filter((placement) => (placement.containerIndex ?? 0) === index);
          const countsByLine = placements.reduce<Record<string, number>>((counts, placement) => {
            counts[placement.lineId] = (counts[placement.lineId] ?? 0) + 1;
            return counts;
          }, {});
          const summary = containerReportTotals(result, lines, index);
          return <Page key={`container-${index}`} size="A4" style={styles.page}>
            <Text style={styles.title}>{mode === "warehouse" ? t("pdf.warehouseTitle") : t("pdf.planTitle")} — {t("pdf.container")} {formatNumber(locale, index + 1, 0)} — {profileId}</Text>
            <Text>{t("pdf.placed")}: {formatNumber(locale, summary.placed, 0)} · {t("pdf.placedVolume")}: {formatNumber(locale, summary.volumeUsedMm3 / 1e9, 3)} m³ · {t("pdf.placedWeight")}: {summary.massKnown && placedMassKnown(placements) ? `${formatNumber(locale, summary.weightG / 1000, 1)} kg` : t("calculator.notChecked")}</Text>
            {sceneSnapshot && index === containerIndex ? <>
              <Text style={{ marginTop: 12, fontSize: 13 }}>{t("pdf.sceneSnapshot")} · {t("pdf.container")} {formatNumber(locale, index + 1, 0)}</Text>
              <Image src={sceneSnapshot} style={{ width: "100%", height: 220, objectFit: "contain", marginBottom: 8 }} />
            </> : null}
            <Text style={{ marginTop: 10 }}>{t("pdf.positionUnit")}: cm</Text>
            {placements.map((p) => (
              <Text key={`${p.lineId}-${p.instanceIndex}`}>
                #{formatNumber(locale, p.placementOrder + 1, 0)} {lines.find((line) => line.lineId === p.lineId)?.name || p.lineId} · {t("pdf.position")} {formatNumber(locale, p.xMm / 10, 1)} × {formatNumber(locale, p.yMm / 10, 1)} × {formatNumber(locale, p.zMm / 10, 1)} cm
              </Text>
            ))}
            {mode === "warehouse" ? <>
              <Text style={{ marginTop: 12, fontSize: 13 }}>{t("pdf.warehouseHandling")}</Text>
              {lines.filter((line) => countsByLine[line.lineId]).map((line) => (
                <Text key={`handling-${line.lineId}`}>
                  {line.name || line.lineId}{line.sku ? ` · ${t("pdf.sku")}: ${line.sku}` : ""} · {t("pdf.placedUnits")}: {countsByLine[line.lineId]}/{line.quantity}
                  {line.groupName ? ` · ${t("pdf.group")}: ${line.groupName}` : ""}
                  {line.stopOrder ? ` · ${t("pdf.stop")}: ${line.stopOrder}${line.stopName ? ` — ${line.stopName}` : ""}` : line.stopName ? ` · ${t("pdf.stop")}: ${line.stopName}` : ""}
                  {line.loadNote ? `\n${t("pdf.instructions")}: ${line.loadNote}` : ""}
                </Text>
              ))}
            </> : null}
          </Page>;
        }) : null}
      </Document>
    );
    const blob = await pdf(doc).toBlob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `cargo-plan-${mode}.pdf`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
      <div className="mt-2 mr-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download()}>
          {busy ? t("pdf.creating") : mode === "warehouse" ? t("pdf.downloadWarehouse") : t("pdf.downloadSummary")}
        </button>
        {error ? <p role="alert" className="mt-1 text-sm text-red-700">{t("pdf.error")}</p> : null}
      </div>
  );
}
