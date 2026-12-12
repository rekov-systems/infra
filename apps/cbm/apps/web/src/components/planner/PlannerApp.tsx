"use client";

import { PackApiError, runEqualQuantityFclAsync, runPackAsync } from "@/lib/run-pack-async";
import { checkUsage, commitUsage } from "@/lib/usage-client";
import { createPlannerOperationGate } from "@/lib/planner-operation-gate";
import { resolveProfile, usePlannerStore } from "@/stores/planner-store";
import {
  computeAxleWarnings,
  computeCenterOfGravity,
  computeMetrics,
  dropOffOrderWarnings,
  loadingAccessWarnings,
  resolveLoadSpace,
} from "@cbm/packing-engine";
import { computeUiVisibility, evaluateRules } from "@cbm/rules-engine";
import { verifyPlacementPlan } from "@cbm/plan-verifier";
import { EQUIPMENT_PROFILES } from "@cbm/catalog";
import { CargoLineSchema, INDUSTRY_PRESETS, SHIPPED_PACKING_METHODS, TECH_LIMITS, aabbMm, isLineComplete, lineVolumeMm3, orientationsForBox, rotationPolicyFromLine, type CargoLine, type MeasurementContext, type PackingMethod, type PackingResult, type Placement } from "@cbm/domain";
import {
  exportPlannerXlsx33,
  exportPlannerCsv33,
  parsePlannerCsv,
  parsePlannerXlsx33,
  type PlannerImportPreview,
} from "@cbm/import-export";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductLibrary } from "./ProductLibrary";
import { CargoRows } from "./CargoRows";
import { LoadSpaceSelector } from "./LoadSpaceSelector";
import { EquipmentRestrictions } from "./EquipmentRestrictions";
import { PlannerPdfButton } from "./PlannerPdfButton";
import { SharePlanButton } from "./SharePlanButton";
import { LoadSharedPlan } from "./LoadSharedPlan";
import { useLocale } from "@/components/shell/locale";
import { formatNumber } from "@/lib/i18n";
import { getProject, saveProject } from "@/lib/product-db";
import { displayLengthToMm, gToDisplayWeight, displayWeightToG, lengthUnitLabel, weightUnitLabel } from "@cbm/domain";
import type { LocalProject } from "@/lib/product-db";

async function getConfiguredImportLimits(): Promise<{ maxCargoLines: number; maxImportBytes: number }> {
  try {
    const response = await fetch("/api/config", { cache: "no-store" });
    if (response.ok) {
      const config = await response.json() as { maxCargoLines?: unknown; maxImportBytes?: unknown };
      return {
        maxCargoLines: typeof config.maxCargoLines === "number" ? config.maxCargoLines : TECH_LIMITS.maxCargoLines,
        maxImportBytes: typeof config.maxImportBytes === "number" ? config.maxImportBytes : TECH_LIMITS.maxImportBytes,
      };
    }
  } catch { /* Keep local import usable if the config endpoint is offline. */ }
  return { maxCargoLines: TECH_LIMITS.maxCargoLines, maxImportBytes: TECH_LIMITS.maxImportBytes };
}
import { createPlannerSnapshot, openPlannerSnapshot } from "@/lib/planner-payload";
import { FREIGHT_QUOTES_KEY, parseSavedFreightQuotes, type SavedFreightQuote } from "@/lib/freight-quotes";
import { WARNING_MESSAGE_KEYS } from "@/lib/warning-message-keys";

const LINE_COLORS = ["#c45c26", "#2f6f4e", "#3d4f8a", "#8a3d6b", "#a6842c", "#2f6f7a", "#6b4a2a", "#4a628a"];
const METHOD_LABELS: Record<string, string> = {
  max_volume: "method.maxVolume", max_volume_v2: "method.maxVolumeV2", best_balance: "method.balance", easy_loading: "method.easy",
  stability_first: "method.stability", route_first: "method.route", deeper_search: "method.deep",
  sequence_feasible: "method.sequence",
  pro_optimization: "method.pro", layer_build: "method.layers", axle_aware: "method.axleAware",
  greedy: "method.greedy",
};
const METHOD_HINTS: Partial<Record<PackingMethod, string>> = {
  max_volume: "methodHint.maxVolume",
  easy_loading: "methodHint.easy",
  max_volume_v2: "methodHint.maxVolumeV2",
  best_balance: "methodHint.balance",
  deeper_search: "methodHint.deeperSearch",
  stability_first: "methodHint.stability",
  route_first: "methodHint.route",
  sequence_feasible: "methodHint.sequence",
  pro_optimization: "methodHint.pro",
  layer_build: "methodHint.layers",
  axle_aware: "methodHint.axleAware",
};
const IMPORT_ERROR_KEYS: Record<string, string> = {
  QTY_ZERO: "planner.importErr.integer", QTY_DECIMAL: "planner.importErr.integer",
  INVALID_INTEGER: "planner.importErr.integer", INVALID_NUMBER: "planner.importErr.number",
  NEGATIVE_WIDTH: "planner.importErr.number", NEGATIVE_VALUE: "planner.importErr.number",
  INVALID_WEIGHT: "planner.importErr.number", UNKNOWN_ROTATION: "planner.importErr.rotation",
  INVALID_SHAPE: "planner.importErr.shape", NO_DIMS: "planner.importErr.dimensions",
  SCHEMA: "planner.importErr.category", INVALID_CATEGORY: "planner.importErr.category",
  INVALID_BOOLEAN: "planner.importErr.category", INVALID_PALLET_MODE: "planner.importErr.category",
  INVALID_SHARING_RULE: "planner.importErr.category", INVALID_SUPPORT_PROFILE: "planner.importErr.category",
  INCOMPLETE_LOADED_PALLET: "planner.importErr.dimensions",
};

function manualOrientations(line?: CargoLine) {
  if (!line) return [] as Array<{ id: string; l: number; w: number; h: number }>;
  if (line.shape === "cylinder") {
    const dims = aabbMm({ shape: "cylinder", diameterMm: line.diameterMm ?? line.widthMm, heightMm: line.heightMm });
    return [{ id: "CYL", l: dims.l, w: dims.w, h: dims.h }];
  }
  const upright = line.permissions.uprightRequired || line.permissions.palletMode === "already_on_pallet";
  return orientationsForBox(line.lengthMm, line.widthMm, line.heightMm, rotationPolicyFromLine(line.permissions.rotation, upright), upright);
}

function colorForLine(lineId: string): string {
  let h = 0;
  for (let i = 0; i < lineId.length; i++) h = (h * 33 + lineId.charCodeAt(i)) >>> 0;
  return LINE_COLORS[h % LINE_COLORS.length] ?? LINE_COLORS[0];
}
const LoadPlanScene = dynamic(
  () => import("@cbm/3d-scenes").then((m) => m.LoadPlanScene),
  { ssr: false, loading: () => <div className="h-96 bg-slate-200 animate-pulse rounded-lg" /> },
);

export function PlannerApp() {
  const router = useRouter();
  const { t, td, locale  } = useLocale();
  const translateStatus = (message: string) => {
    const separator = message.indexOf("::");
    return separator < 0 ? td(message) : `${td(message.slice(0, separator))}${message.slice(separator + 2)}`;
  };
  const state = usePlannerStore();
  const profile = useMemo(() => resolveProfile(state), [state]);
  const hasCompleteCargo = state.lines.some(isLineComplete);
  const customSpace = state.loadSpace.mode === "custom" ? state.loadSpace : null;
  const visibility = computeUiVisibility(state.plan, profile);
  const preflightWarnings = evaluateRules({ lines: state.lines, profile, plan: state.plan, measurement: state.measurement, mode: "planner" });
  const [importErr, setImportErr] = useState<string[]>([]);
  const [xlsxPreview, setXlsxPreview] = useState<PlannerImportPreview | null>(null);
  const [cbmDraft, setCbmDraft] = useState<{ lines: CargoLine[]; measurement: MeasurementContext; freightQuote?: SavedFreightQuote } | null>(null);
  const [busy, setBusy] = useState(false);
  const packAbortRef = useRef<AbortController | null>(null);
  // State updates are batched, so a synchronous lock prevents two worker
  // pipelines from starting before React has disabled the competing action.
  const packOperationGateRef = useRef(createPlannerOperationGate());
  const [planError, setPlanError] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectStatus, setProjectStatus] = useState("");
  const [pendingSharedRecalc, setPendingSharedRecalc] = useState(false);
  const [scenarioResults, setScenarioResults] = useState<Array<{ method: PackingMethod; result: PackingResult }> | null>(null);
  const [scenarioSignature, setScenarioSignature] = useState("");
  const [scenarioProgress, setScenarioProgress] = useState(0);
  const [scenarioBusy, setScenarioBusy] = useState(false);
  const [scenarioError, setScenarioError] = useState("");
  const scenarioAbortRef = useRef<AbortController | null>(null);
  const [selectedContainerIndex, setSelectedContainerIndex] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<"operational" | "top" | "side">("operational");
  const [focusTargetMm, setFocusTargetMm] = useState<{ x: number; y: number; z: number }>();
  const [hoveredPlacement, setHoveredPlacement] = useState<Placement | null>(null);
  const [manualPlacementIndex, setManualPlacementIndex] = useState(0);
  const [manualOrientation, setManualOrientation] = useState("LWH");
  const [manualPosition, setManualPosition] = useState({ x: "0", y: "0", z: "0", container: "0" });
  const [manualStatus, setManualStatus] = useState("");
  const [manualUndo, setManualUndo] = useState<PackingResult[]>([]);
  const [manualRedo, setManualRedo] = useState<PackingResult[]>([]);
  const [sequencePlaying, setSequencePlaying] = useState(false);
  const [sequenceSpeed, setSequenceSpeed] = useState(1);
  const [sequenceProgress, setSequenceProgress] = useState(0);
  const sequenceProgressRef = useRef(0);
  const sceneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [screenshotStatus, setScreenshotStatus] = useState("");
  const [equalFclQty, setEqualFclQty] = useState<number | null>(null);
  const [equalFclLimitReached, setEqualFclLimitReached] = useState(false);
  const [equalFclBudgetExhausted, setEqualFclBudgetExhausted] = useState(false);
  const [equalFclSearchCeiling, setEqualFclSearchCeiling] = useState(0);

  useEffect(() => () => {
    packAbortRef.current?.abort();
    scenarioAbortRef.current?.abort();
  }, []);

  // Keep a shared plan available across the App Router transition. The store
  // normally survives client navigation, but a browser reload or route cache
  // restore can create a fresh store before the planner mounts.
  useEffect(() => {
    const raw = sessionStorage.getItem("cbm-pending-shared-snapshot-v1");
    if (!raw) return;
    try {
      openPlannerSnapshot(raw);
      sessionStorage.removeItem("cbm-pending-shared-snapshot-v1");
    } catch {
      sessionStorage.removeItem("cbm-pending-shared-snapshot-v1");
      setProjectStatus("share.invalidSnapshot");
    }
  }, []);

  useEffect(() => {
    setEqualFclQty(null);
    setEqualFclLimitReached(false);
    setEqualFclBudgetExhausted(false);
    setEqualFclSearchCeiling(0);
  }, [state.lines, state.plan.planningMode, state.plan.packingMethod, state.loadSpace]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("project");
    if (!id) {
      const equipment = params.get("equipment");
      const profile = EQUIPMENT_PROFILES.find((item) => item.id === equipment);
      if (profile) {
        usePlannerStore.getState().setLoadSpace(profile.id === "custom"
          ? { mode: "custom", innerMm: profile.innerMm, payloadG: profile.payloadG }
          : { mode: "manual_profile", profileId: profile.id });
        window.history.replaceState({}, "", "/planner");
      }
      return;
    }
    let active = true;
    void getProject(id).catch(() => undefined).then(async (localProject) => {
      if (!active) return;
      let project: LocalProject | undefined = localProject;
      if (!project) {
        try {
          const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, { cache: "no-store" });
          if (response.ok) project = (await response.json() as { project: LocalProject }).project;
        } catch { /* Account projects require a configured server connection. */ }
      }
      if (!active) return;
      if (!project) { setProjectStatus("project.notFoundLocal"); return; }
      try {
        openPlannerSnapshot(project.payload);
        setProjectId(project.id);
        setProjectStatus(`project.opened::${project.name}`);
        window.history.replaceState({}, "", "/planner");
      } catch {
        setProjectStatus("project.openError");
      }
    }).catch(() => setProjectStatus("project.readError"));
    return () => { active = false; };
  }, [t]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const freightQuoteId = params.get("freightQuote");
    const fromCbm = params.get("from") === "cbm";
    if (!fromCbm && !freightQuoteId) return;
    try {
      let raw = fromCbm ? sessionStorage.getItem("cbm-planner-draft") : null;
      if (fromCbm) sessionStorage.removeItem("cbm-planner-draft");
      let freightQuote: SavedFreightQuote | undefined;
      if (freightQuoteId) {
        const handoff = sessionStorage.getItem("cbm-planner-freight-handoff-v1");
        if (handoff) {
          sessionStorage.removeItem("cbm-planner-freight-handoff-v1");
          try {
            const parsed = JSON.parse(handoff) as { quote?: SavedFreightQuote };
            if (parsed.quote?.id === freightQuoteId) freightQuote = parsed.quote;
          } catch { /* Fall back to the saved browser quote. */ }
        }
        freightQuote ??= parseSavedFreightQuotes(localStorage.getItem(FREIGHT_QUOTES_KEY)).find((item) => item.id === freightQuoteId);
        if (freightQuote?.cargoDraft) raw = JSON.stringify(freightQuote.cargoDraft);
      }
      if (raw) {
        const value = JSON.parse(raw) as { version?: number; lines?: unknown; measurement?: MeasurementContext };
        const parsed = Array.isArray(value.lines) ? CargoLineSchema.array().safeParse(value.lines) : null;
        const measurement = value.measurement;
        if (value.version === 1 && parsed?.success && parsed.data.length > 0 && measurement &&
          ["metric", "imperial"].includes(measurement.lengthSystem) && ["metric", "imperial"].includes(measurement.weightSystem)) {
          const lines = parsed.data.filter((line) => line.lengthMm > 0 && line.widthMm > 0 && line.heightMm > 0 && line.quantity > 0).slice(0, TECH_LIMITS.maxCargoLines);
          if (lines.length) setCbmDraft({ lines, measurement, ...(freightQuote ? { freightQuote } : {}) });
        }
      }
    } catch { /* Keep the planner usable if this browser blocks session storage. */ }
    params.delete("from");
    params.delete("freightQuote");
    router.replace(`${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`, { scroll: false });
  }, [router]);

  function applyCbmDraft() {
    if (!cbmDraft) return;
    state.setMeasurement(cbmDraft.measurement);
    state.replaceLines(cbmDraft.lines);
    state.setResult(null);
    if (cbmDraft.freightQuote) {
      const quote = cbmDraft.freightQuote;
      state.setPlan({ freight: {
        ...state.plan.freight,
        enabled: true,
        ratePerWM: Number(quote.rate) || 0,
        rateBasis: quote.rateBasis,
        divisor: Number(quote.divisor) > 0 ? Number(quote.divisor) : 6000,
        fuelPct: Number(quote.fuel) || 0,
        fees: Number(quote.fees) || 0,
        currency: quote.currency || "USD",
        quoteId: quote.id,
        quoteName: quote.name,
        quoteValidFrom: quote.sourceValidFrom ?? "",
        quoteValidTo: quote.sourceValidTo ?? "",
      } });
    }
    setCbmDraft(null);
  }

  const freightSettings = state.plan.freight;
  const currentDate = new Date();
  const today = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(currentDate.getDate()).padStart(2, "0")}`;
  const placedWeightKg = (state.result?.metrics.weightG ?? 0) / 1000;
  const placedVolumeM3 = (state.result?.metrics.volumeUsedMm3 ?? 0) / 1e9;
  const freightWeightIncomplete = (state.result?.placements ?? []).some((placement) => {
    const line = state.lines.find((candidate) => candidate.lineId === placement.lineId);
    return !line || line.unitWeightG == null;
  });
  const cargoWeightIncomplete = state.lines.some((line) => isLineComplete(line) && line.unitWeightG == null);
  const chargeableFreight = freightSettings.rateBasis === "chargeable_kg"
    ? Math.max(placedWeightKg, placedVolumeM3 * 1_000_000 / Math.max(1, freightSettings.divisor))
    : Math.max(placedVolumeM3, placedWeightKg / 1000);
  const freightEstimate = chargeableFreight * freightSettings.ratePerWM * (1 + freightSettings.fuelPct / 100) + freightSettings.fees;

  async function saveCurrentProject() {
    try {
      const current = projectId ? await getProject(projectId) : undefined;
      const name = window.prompt(t("project.namePrompt"), current?.name ?? t("project.defaultName"));
      if (!name?.trim()) return;
      const id = projectId ?? `proj_${crypto.randomUUID()}`;
      const project = {
        id,
        name: name.trim(),
        tags: current?.tags ?? [],
        updatedAt: Date.now(),
        payload: JSON.stringify(createPlannerSnapshot(state)),
      };
      await saveProject(project);
      setProjectId(id);
      try {
        const authResponse = await fetch("/api/auth", { cache: "no-store" });
        const auth = await authResponse.json() as { user?: { id: string } | null };
        if (auth.user) {
          const response = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(project) });
          setProjectStatus(response.ok ? "project.savedCloud" : "project.savedLocalCloudError");
        } else setProjectStatus("project.savedLocal");
      } catch { setProjectStatus("project.savedLocalCloudError"); }
    } catch {
      setProjectStatus("project.saveError");
    }
  }

  async function saveNamedSnapshot() {
    try {
      const current = projectId ? await getProject(projectId) : undefined;
      const stamp = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date());
      const suggestedName = `${current?.name ?? t("project.defaultName")} · ${stamp}`;
      const name = window.prompt(t("project.snapshotNamePrompt"), suggestedName);
      if (!name?.trim()) return;
      const snapshot = {
        id: `snap_${crypto.randomUUID()}`,
        name: name.trim().slice(0, 120),
        tags: current?.tags ?? [],
        updatedAt: Date.now(),
        payload: JSON.stringify(createPlannerSnapshot(state)),
      };
      await saveProject(snapshot);
      try {
        const authResponse = await fetch("/api/auth", { cache: "no-store" });
        const auth = await authResponse.json() as { user?: { id: string } | null };
        if (auth.user) {
          const response = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(snapshot) });
          setProjectStatus(response.ok ? "project.snapshotSavedCloud" : "project.savedLocalCloudError");
        } else setProjectStatus("project.snapshotSavedLocal");
      } catch { setProjectStatus("project.savedLocalCloudError"); }
    } catch {
      setProjectStatus("project.saveError");
    }
  }

  const resolvedSpace = useMemo(
    () => resolveLoadSpace(profile, state.plan, profile.id),
    [profile, state.plan],
  );
  const effectiveSpace = resolvedSpace.space;
  const currentScenarioSignature = JSON.stringify({ lines: state.lines, plan: state.plan, space: effectiveSpace });
  const blockedVolumes = resolvedSpace.blockedVolumes;
  const blockedPayload = useMemo(
    () =>
      blockedVolumes.map((b) => ({
        xMm: b.x,
        yMm: b.y,
        zMm: b.z,
        lengthMm: b.l,
        widthMm: b.w,
        heightMm: b.h,
      })),
    [blockedVolumes],
  );
  const cargoSummary = useMemo(() => state.lines.reduce((total, line) => {
    const unitVolume = line.shape === "cylinder"
      ? Math.PI * (line.diameterMm ?? line.widthMm) ** 2 * line.heightMm / 4
      : line.lengthMm * line.widthMm * line.heightMm;
    return {
      volumeM3: total.volumeM3 + unitVolume * line.quantity / 1e9,
      weightKg: total.weightKg + (line.unitWeightG ?? 0) * line.quantity / 1000,
      items: total.items + line.quantity,
      incomplete: total.incomplete + (unitVolume > 0 ? 0 : 1),
    };
  }, { volumeM3: 0, weightKg: 0, items: 0, incomplete: 0 }), [state.lines]);
  const containerSummaries = state.result?.containerSummaries ?? [];
  const visibleContainerPlacements = state.result
    ? containerSummaries.length
      ? state.result.placements.filter((placement) => placement.containerIndex === selectedContainerIndex)
      : state.result.placements
    : [];
  const hoveredLine = hoveredPlacement ? state.lines.find((line) => line.lineId === hoveredPlacement.lineId) : undefined;
  const selectedManualPlacement = state.result?.placements[manualPlacementIndex];
  const selectedManualLine = selectedManualPlacement ? state.lines.find((line) => line.lineId === selectedManualPlacement.lineId) : undefined;
  const allowedManualOrientations = useMemo(() => manualOrientations(selectedManualLine), [selectedManualLine]);
  const selectedCog = useMemo(() => {
    const selected = state.result?.containerSummaries?.length
      ? state.result.placements.filter((placement) => placement.containerIndex === selectedContainerIndex)
      : state.result?.placements ?? [];
    return computeCenterOfGravity(selected, state.lines);
  }, [state.result, state.lines, selectedContainerIndex]);

  useEffect(() => {
    if (!sequencePlaying) return;
    const timer = window.setInterval(() => {
      const placements = state.result?.containerSummaries?.length
        ? state.result.placements.filter((placement) => placement.containerIndex === selectedContainerIndex)
        : state.result?.placements ?? [];
      const next = placements.find((placement) => placement.placementOrder > (state.sequenceMax ?? -1));
      if (!next) { setSequencePlaying(false); return; }
      const updated = sequenceProgressRef.current + (20 * sequenceSpeed) / 500;
      if (updated >= 1) {
        sequenceProgressRef.current = 0;
        setSequenceProgress(0);
        state.setSequenceMax(next.placementOrder);
      } else {
        sequenceProgressRef.current = updated;
        setSequenceProgress(updated);
      }
    }, 20);
    return () => window.clearInterval(timer);
  }, [sequencePlaying, sequenceSpeed, state.result, state.sequenceMax, selectedContainerIndex, state.plan.allowMultipleContainers]);

  useEffect(() => {
    const placement = state.result?.placements[manualPlacementIndex];
    if (!placement) return;
    setManualPosition({ x: String(placement.xMm), y: String(placement.yMm), z: String(placement.zMm), container: String(placement.containerIndex ?? 0) });
    setManualOrientation(placement.orientationId);
  }, [manualPlacementIndex, state.result]);

  function applyManualPlacement(placementIndex = manualPlacementIndex, position = manualPosition) {
    if (!state.result) return;
    const original = state.result.placements[placementIndex];
    if (!original) return;
    const x = Number(position.x); const y = Number(position.y); const z = Number(position.z);
    const destination = Number(position.container);
    const maxContainers = state.plan.allowMultipleContainers ? state.plan.maxContainers : 1;
    if (![x, y, z, destination].every(Number.isFinite) || Math.min(x, y, z, destination) < 0 || !Number.isInteger(destination) || destination >= maxContainers) {
      setManualStatus("planner.manualInvalid"); return;
    }
    const orientation = allowedManualOrientations.find((item) => item.id === manualOrientation);
    if (!orientation) { setManualStatus("planner.manualInvalid"); return; }
    const placement: Placement = { ...original, xMm: Math.round(x), yMm: Math.round(y), zMm: Math.round(z), lengthMm: orientation.l, widthMm: orientation.w, heightMm: orientation.h, orientationId: orientation.id, ...(state.plan.allowMultipleContainers ? { containerIndex: destination } : { containerIndex: undefined }) };
    const placements = state.result.placements.map((item, index) => index === placementIndex ? placement : item);
    const indices = [...new Set(placements.map((item) => item.containerIndex ?? 0))].sort((a, b) => a - b);
    const violations = indices.flatMap((index) => verifyPlacementPlan({
      placements: placements.filter((item) => (item.containerIndex ?? 0) === index), lines: state.lines, space: effectiveSpace,
      settings: state.plan, blockedVolumes: blockedPayload,
    }).violations);
    if (violations.length) { setManualStatus("planner.manualInvalid"); return; }
    const lineMap = new Map(state.lines.map((line) => [line.lineId, line]));
    let weightG = 0; let volumeUsedMm3 = 0;
    for (const item of placements) {
      const line = lineMap.get(item.lineId); if (!line) continue;
      const itemWeight = item.weightG ?? line.unitWeightG ?? 0;
      weightG += itemWeight;
      const volume = line.quantity > 0 ? lineVolumeMm3(line) / line.quantity : 0;
      volumeUsedMm3 += volume;
    }
    const axleModel = state.plan.equipmentOverrides.axleModel;
    const result: PackingResult = { ...state.result, placements, warnings: [...state.result.warnings.filter((warning) => !["DROP_OFF_ORDER_BLOCKED", "LOADING_ACCESS_BLOCKED", "AXLE_MODEL_REQUIRED", "AXLE_SUPPORT_SPAN_EXCEEDED", "AXLE_LIMIT_EXCEEDED"].includes(warning.code)), ...dropOffOrderWarnings(state.lines, placements, profile), ...loadingAccessWarnings(state.lines, placements, profile), ...computeAxleWarnings(placements, axleModel, state.lines)], metrics: computeMetrics(placements, weightG, volumeUsedMm3, effectiveSpace, axleModel, state.lines), containerSummaries: indices.map((index) => {
      const items = placements.filter((item) => (item.containerIndex ?? 0) === index);
      return { index, placed: items.length, volumeUsedMm3: items.reduce((sum, item) => { const line = lineMap.get(item.lineId); return sum + (line && line.quantity > 0 ? lineVolumeMm3(line) / line.quantity : 0); }, 0), weightG: items.reduce((sum, item) => sum + (item.weightG ?? lineMap.get(item.lineId)?.unitWeightG ?? 0), 0) };
    }) };
    setManualUndo((history) => [...history.slice(-19), state.result!]); setManualRedo([]); state.setResult(result);
    setSelectedContainerIndex(destination); setManualPosition(position); setManualStatus("planner.manualApplied");
  }

  function movePlacementFromScene(original: Placement, centerMm: { x: number; y: number; z: number }) {
    if (!state.result) return;
    const placementIndex = state.result.placements.findIndex((item) => item.lineId === original.lineId && item.instanceIndex === original.instanceIndex);
    if (placementIndex < 0) return;
    setManualPlacementIndex(placementIndex);
    const position = {
      x: String(Math.round(centerMm.x - original.lengthMm / 2)),
      y: String(Math.round(centerMm.y - original.heightMm / 2)),
      z: String(Math.round(centerMm.z - original.widthMm / 2)),
      container: String(original.containerIndex ?? 0),
    };
    setManualPosition(position);
    applyManualPlacement(placementIndex, position);
  }

  function undoManualPlacement() {
    const previous = manualUndo.at(-1); if (!previous || !state.result) return;
    setManualUndo((history) => history.slice(0, -1)); setManualRedo((history) => [...history, state.result!]); state.setResult(previous); setManualStatus("");
  }

  function redoManualPlacement() {
    const next = manualRedo.at(-1); if (!next || !state.result) return;
    setManualRedo((history) => history.slice(0, -1)); setManualUndo((history) => [...history, state.result!]); state.setResult(next); setManualStatus("");
  }

  async function calculate() {
    if (busy || scenarioBusy || packOperationGateRef.current.active) return;
    if (!state.lines.some(isLineComplete)) {
      setPlanError("planner.noCargoToPlan");
      return;
    }
    const inputSnapshot = JSON.stringify({ lines: state.lines, plan: state.plan, loadSpace: state.loadSpace });
    const palletRequired = state.lines.filter((line) => line.permissions.palletMode === "pallet_required" && !line.loadedPallet && isLineComplete(line));
    if (palletRequired.length) {
      setPlanError("pallet.requiredBeforePlan");
      return;
    }
    const usageOperation = state.plan.packingMethod === "deeper_search" || state.plan.planningMode === "equal_quantity_fcl" ? "advanced" : "planner";
    const usageCheck = await checkUsage(usageOperation);
    if (usageCheck !== "allowed") {
      setPlanError(usageCheck === "limit" ? "quota.limit" : "quota.unavailable");
      return;
    }
    if (!packOperationGateRef.current.tryAcquire("plan")) return;
    const controller = new AbortController();
    packAbortRef.current = controller;
    setBusy(true);
    setPlanError("");
    try {
      let result: PackingResult;
      let verifiedWarnings: PackingResult["warnings"] | null = null;
      if (state.plan.planningMode === "equal_quantity_fcl") {
        const fcl = await runEqualQuantityFclAsync(state.lines, effectiveSpace, state.plan, profile, blockedPayload, 10000, controller.signal);
        setEqualFclQty(fcl.qty);
        setEqualFclLimitReached(fcl.limitReached);
        setEqualFclBudgetExhausted(fcl.budgetExhausted);
        setEqualFclSearchCeiling(fcl.searchCeiling);
        result = fcl.result;
      } else if (state.plan.allowMultipleContainers) {
        const requested = state.lines.reduce((sum, line) => sum + line.quantity, 0);
        const operationDeadline = performance.now() + Math.min(state.plan.searchBudgetMs, TECH_LIMITS.workerTimeoutMs);
        let remaining = state.lines.map((line) => ({ ...line }));
        const batches: Array<{ result: PackingResult; index: number }> = [];
        const placementWarnings: PackingResult["warnings"] = [];
        let operationBudgetExhausted = false;

        for (let index = 0; index < state.plan.maxContainers; index++) {
          const activeLines = remaining.filter((line) => line.quantity > 0);
          if (!activeLines.length) break;
          const remainingBudgetMs = Math.floor(operationDeadline - performance.now());
          if (remainingBudgetMs <= 0) { operationBudgetExhausted = true; break; }
          const batch = await runPackAsync(
            activeLines, effectiveSpace, state.plan, state.plan.packingMethod, profile,
            remainingBudgetMs, "worker", blockedPayload, controller.signal,
          );
          if (batch.warnings.some((warning) => warning.code === "SEARCH_BUDGET_EXHAUSTED")) operationBudgetExhausted = true;
          if (batch.placed <= 0) break;
          batches.push({ result: batch, index });
          for (const warning of batch.warnings) if (warning.code !== "UNPLACED_ITEMS") placementWarnings.push(warning);
          const batchCounts: Record<string, number> = {};
          for (const placement of batch.placements) batchCounts[placement.lineId] = (batchCounts[placement.lineId] ?? 0) + 1;
          remaining = remaining.map((line) => {
            const count = batchCounts[line.lineId] ?? 0;
            return { ...line, quantity: Math.max(0, line.quantity - count) };
          });
        }

        let placementOrderOffset = 0;
        const instanceOffsets: Record<string, number> = {};
        const placements = batches.flatMap(({ result: batch, index }) => {
          const batchPlacements = batch.placements.map((placement) => ({
            ...placement,
            containerIndex: index,
            instanceIndex: placement.instanceIndex + (instanceOffsets[placement.lineId] ?? 0),
            placementOrder: placement.placementOrder + placementOrderOffset,
          }));
          for (const placement of batch.placements) instanceOffsets[placement.lineId] = (instanceOffsets[placement.lineId] ?? 0) + 1;
          placementOrderOffset += batch.placements.length;
          return batchPlacements;
        });
        const placed = placements.length;
        const unplaced = Math.max(0, requested - placed);
        const violations = batches.flatMap(({ result: batch }) => verifyPlacementPlan({
          placements: batch.placements, lines: state.lines, space: effectiveSpace, settings: state.plan, blockedVolumes: blockedPayload,
        }).violations);
        const verificationWarnings = violations.map((violation) => ({
          code: violation.code as PackingResult["warnings"][number]["code"], severity: "error" as const,
          lineId: violation.lineId, message: violation.message,
        }));
        const uniqueWarnings = [...placementWarnings, ...verificationWarnings];
        verifiedWarnings = [...new Map(uniqueWarnings.map((warning) => [`${warning.code}:${warning.lineId ?? ""}`, warning])).values()];
        if (unplaced > 0) verifiedWarnings.push({ code: "UNPLACED_ITEMS", severity: "warn", message: `${unplaced} items unplaced after ${batches.length} load spaces.` });
        if (unplaced > 0 && operationBudgetExhausted) verifiedWarnings.push({
          code: "SEARCH_BUDGET_EXHAUSTED", severity: "warn",
          message: "The search reached its time or candidate limit before placing every requested unit. Unplaced units are not proof that the cargo cannot fit.",
        });
        result = {
          requested, placed, unplaced, placements, warnings: [],
          metrics: {
            volumeUsedMm3: batches.reduce((sum, batch) => sum + batch.result.metrics.volumeUsedMm3, 0),
            weightG: batches.reduce((sum, batch) => sum + batch.result.metrics.weightG, 0),
          },
          methodUsed: batches[0]?.result.methodUsed ?? state.plan.packingMethod,
          elapsedMs: batches.reduce((sum, batch) => sum + batch.result.elapsedMs, 0),
          seed: batches[0]?.result.seed ?? 1,
          containerSummaries: batches.map(({ result: batch, index }) => ({ index, placed: batch.placed, volumeUsedMm3: batch.metrics.volumeUsedMm3, weightG: batch.metrics.weightG })),
        };
      } else {
        result = await runPackAsync(
          state.lines,
          effectiveSpace,
          state.plan,
          state.plan.packingMethod,
          profile,
          Math.min(state.plan.searchBudgetMs, TECH_LIMITS.workerTimeoutMs),
          "worker",
          blockedPayload,
          controller.signal,
        );
      }
      if (!verifiedWarnings) {
        const verification = verifyPlacementPlan({
          placements: result.placements, lines: state.lines, space: effectiveSpace, settings: state.plan, blockedVolumes: blockedPayload,
        });
        verifiedWarnings = [...new Map(verification.violations.map((violation) => {
          const key = `${violation.code}:${violation.lineId ?? ""}`;
          return [key, { code: violation.code as PackingResult["warnings"][number]["code"], severity: "error" as const, lineId: violation.lineId, message: violation.message }];
        })).values()];
      }
      const latest = usePlannerStore.getState();
      if (JSON.stringify({ lines: latest.lines, plan: latest.plan, loadSpace: latest.loadSpace }) !== inputSnapshot) return;
      const usageCommit = await commitUsage(usageOperation);
      if (usageCommit !== "allowed") {
        setPlanError(usageCommit === "limit" ? "quota.limit" : "quota.unavailable");
        return;
      }
      state.setResult({ ...result, warnings: [...result.warnings, ...verifiedWarnings] });
      setManualUndo([]); setManualRedo([]); setManualStatus("");
      setSelectedContainerIndex(0);
      setSequencePlaying(false);
      sequenceProgressRef.current = 0;
      setSequenceProgress(0);
      state.setSequenceMax(
        result.placements.length ? result.placements[result.placements.length - 1].placementOrder : 0,
      );
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") {
        setPlanError("planner.calculationCancelled");
        return;
      }
      const detailKey = cause instanceof PackApiError
        ? cause.code === "PACK_ITEM_LIMIT_EXCEEDED"
          ? "planner.packItemLimit"
          : cause.code === "PACK_REQUEST_TOO_LARGE"
          ? "planner.packRequestTooLarge"
          : cause.code === "CARGO_ROW_LIMIT_EXCEEDED"
          ? "planner.cargoRowLimit"
          : "planner.packInvalidRequest"
        : "planner.calculationError";
      setPlanError(detailKey);
    } finally {
      if (packAbortRef.current === controller) packAbortRef.current = null;
      packOperationGateRef.current.release("plan");
      setBusy(false);
    }
  }

  const calculateRef = useRef(calculate);
  calculateRef.current = calculate;

  function applySharedPlan(payload: string) {
    try {
      openPlannerSnapshot(payload);
      setProjectId(null);
      setProjectStatus("");
      setPendingSharedRecalc(true);
    } catch {
      setProjectStatus("share.invalidSnapshot");
    }
  }

  useEffect(() => {
    if (!pendingSharedRecalc) return;
    const timer = window.setTimeout(() => {
      setPendingSharedRecalc(false);
      void calculateRef.current();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [pendingSharedRecalc, state.lines, state.plan, state.loadSpace, state.measurement]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("recalculate") !== "shared") return;
    params.delete("recalculate");
    router.replace(`${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`, { scroll: false });
    const timer = window.setTimeout(() => { void calculateRef.current(); }, 300);
    return () => window.clearTimeout(timer);
  }, [router]);

  async function compareStrategies() {
    if (busy || scenarioBusy || !cargoSummary.items || cargoSummary.incomplete || state.plan.planningMode !== "standard") return;
    const usageCheck = await checkUsage("advanced");
    if (usageCheck !== "allowed") {
      setScenarioError(usageCheck === "limit" ? "quota.limit" : "quota.unavailable");
      return;
    }
    if (!packOperationGateRef.current.tryAcquire("compare")) return;
    const controller = new AbortController();
    scenarioAbortRef.current = controller;
    setScenarioBusy(true);
    setScenarioError("");
    setScenarioResults(null);
    setScenarioProgress(0);
    const candidates = SHIPPED_PACKING_METHODS;
    const totalBudgetMs = Math.min(state.plan.searchBudgetMs, TECH_LIMITS.workerTimeoutMs);
    const candidateBudgetMs = Math.max(1, Math.floor(totalBudgetMs / candidates.length));
    const results: Array<{ method: PackingMethod; result: PackingResult }> = [];
    try {
      for (let i = 0; i < candidates.length; i++) {
        const method = candidates[i]!.id;
        const result = await runPackAsync(
          state.lines,
          effectiveSpace,
          state.plan,
          method,
          profile,
          candidateBudgetMs,
          "worker",
          blockedPayload,
          controller.signal,
        );
        results.push({ method, result });
        setScenarioProgress(i + 1);
      }
      const usageCommit = await commitUsage("advanced");
      if (usageCommit !== "allowed") {
        setScenarioError(usageCommit === "limit" ? "quota.limit" : "quota.unavailable");
        return;
      }
      setScenarioResults(results);
      setScenarioSignature(currentScenarioSignature);
    } catch (cause) {
      setScenarioError(cause instanceof DOMException && cause.name === "AbortError" ? "scenario.cancelled" : "scenario.error");
    } finally {
      if (scenarioAbortRef.current === controller) scenarioAbortRef.current = null;
      packOperationGateRef.current.release("compare");
      setScenarioBusy(false);
    }
  }

  function issueText(code: string, lineId?: string) {
    const index = lineId ? state.lines.findIndex((line) => line.lineId === lineId) : -1;
    const line = index >= 0 ? state.lines[index] : undefined;
    const where = line
      ? `${t("notice.row")} ${String.fromCharCode(65 + (index % 26))} · ${line.name || t("notice.unnamed")}`
      : t("notice.plan");
    const messageKey = WARNING_MESSAGE_KEYS[code as keyof typeof WARNING_MESSAGE_KEYS];
    const detail = messageKey ? t(messageKey) : code;
    let fact = "";
    if (line && code === "HEIGHT_NO_ORIENTATION_FITS") {
      fact = ` ${Math.round(line.heightMm / 10)} cm / ${Math.round(profile.innerMm.h / 10)} cm.`;
    }
    if (line && code === "DOOR_CARGO_NO_ORIENTATION_FITS") {
      fact = ` ${state.plan.equipmentOverrides.doorClearWidthMm ?? 0}×${state.plan.equipmentOverrides.doorClearHeightMm ?? 0} mm.`;
    }
    if (code === "VOLUME_EXCEEDS_USABLE") fact = ` ${formatNumber(locale, cargoSummary.volumeM3, 3)} m³.`;
    if (code === "PAYLOAD_EXCEEDS") fact = ` ${formatNumber(locale, cargoSummary.weightKg, 0)} kg / ${formatNumber(locale, profile.payloadG / 1000, 0)} kg.`;
    if (code === "DOOR_NOT_VERIFIED") fact = ` ${t("notice.doorFields")}`;
    return `${where}: ${detail}${fact}`;
  }
  function importErrorText(code: string) {
    return td(IMPORT_ERROR_KEYS[code] ?? "planner.importErr.generic");
  }
  const issuesByLine = preflightWarnings.reduce<Record<string, string[]>>((groups, warning) => {
    if (!warning.lineId) return groups;
    groups[warning.lineId] = [...(groups[warning.lineId] ?? []), issueText(warning.code, warning.lineId)];
    return groups;
  }, {});

  const obstaclesActive =
    state.plan.equipmentOverrides.doorClearWidthMm != null ||
    state.plan.equipmentOverrides.doorClearHeightMm != null ||
    state.plan.equipmentOverrides.wheelArch != null ||
    state.plan.equipmentOverrides.obstacles.length > 0;

  function downloadSceneScreenshot() {
    const canvas = sceneCanvasRef.current;
    if (!canvas) { setScreenshotStatus("planner.screenshotUnavailable"); return; }
    setScreenshotStatus("");
    try {
      canvas.toBlob((blob) => {
        if (!blob) { setScreenshotStatus("planner.screenshotUnavailable"); return; }
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `cbm-load-plan-container-${selectedContainerIndex + 1}.png`;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setScreenshotStatus("planner.screenshotDownloaded");
      }, "image/png");
    } catch { setScreenshotStatus("planner.screenshotUnavailable"); }
  }

  function getCurrentSceneSnapshot(): Promise<string | null> {
    return new Promise((resolve) => {
      const deadline = Date.now() + 5_000;
      const capture = () => {
        const canvas = sceneCanvasRef.current;
        if (!canvas && Date.now() < deadline) {
          window.setTimeout(capture, 100);
          return;
        }
        if (!canvas) { resolve(null); return; }
        try {
          canvas.toBlob((blob) => {
            if (!blob) { resolve(null); return; }
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          }, "image/png");
        } catch {
          resolve(null);
        }
      };
      capture();
    });
  }

  return (
    <PlannerPageLayout>
      <section className="planner-heading">
        <div><span className="eyebrow">REKOV · {t("planner.logistics")}</span><h1>{t("planner.title")}</h1><p>{t("planner.intro")}</p></div>
        <div className="planner-heading-actions"><button type="button" className="btn btn-ghost" onClick={() => state.undo()}>{t("btn.undo")}</button><button type="button" className="btn btn-ghost" onClick={() => state.redo()}>{t("btn.redo")}</button><button type="button" className="btn btn-ghost" onClick={() => void saveCurrentProject()}>{t("project.saveButton")}</button><button type="button" className="btn btn-ghost" onClick={() => void saveNamedSnapshot()}>{t("project.saveSnapshot")}</button></div>
      </section>
      {projectStatus ? <p className="quiet-copy" role="status">{translateStatus(projectStatus)}</p> : null}
      <LoadSharedPlan onApply={applySharedPlan} />
      {cbmDraft ? <section className="result-panel mb-4" aria-live="polite"><h2>{t("calculator.planIn3d")}</h2><p>{cbmDraft.lines.length} {t("calculator.importPreviewLines")} · {cbmDraft.lines.reduce((sum, line) => sum + line.quantity, 0)} {t("calculator.pieces")}</p>{cbmDraft.freightQuote ? <p className="mt-1">{t("calculator.freightEstimate")}: {cbmDraft.freightQuote.currency} {formatNumber(locale, cbmDraft.freightQuote.amount, 2)} · {t("transport.rateBasis")}: {cbmDraft.freightQuote.rateBasis === "wm" ? t("tool.ratePerWM") : t("tool.ratePerKg")}</p> : null}<p className="mt-1">{t("calculator.planIn3dHint")}</p><div className="mt-3 flex gap-2"><button type="button" className="btn btn-primary" onClick={applyCbmDraft}>{t("calculator.planIn3dApply")}</button><button type="button" className="btn btn-ghost" onClick={() => setCbmDraft(null)}>{t("calculator.importCancel")}</button></div></section> : null}
      <div className="planner-config-grid">
        <section className="config-card space-config">
          <div className="config-heading"><span className="config-icon">01</span><div><h2>{t("planner.space")}</h2><p>{t("planner.spaceHint")}</p></div></div>
          <label className="config-field">{t("planner.equipment")}<LoadSpaceSelector /></label>
          <div className="profile-facts"><span><b>{[profile.innerMm.l, profile.innerMm.w, profile.innerMm.h].map((mm) => state.measurement.lengthSystem === "metric" ? (mm / 10).toLocaleString(locale) : (mm / 25.4).toLocaleString(locale, { maximumFractionDigits: 1 })).join(" × ")}</b> {lengthUnitLabel(state.measurement)} · {t("planner.internalDimensions")}</span><span><b>{gToDisplayWeight(profile.payloadG, state.measurement).toLocaleString(locale, { maximumFractionDigits: 0 })} {weightUnitLabel(state.measurement)}</b> {t("planner.configuredPayload")}</span></div>
          {customSpace ? <div className="custom-space-fields">{([ ["l", "calculator.length"], ["w", "calculator.width"], ["h", "calculator.height"] ] as const).map(([axis, key]) => <label key={axis}>{t(key)} ({lengthUnitLabel(state.measurement)})<input type="number" min="0.1" step="any" value={state.measurement.lengthSystem === "metric" ? customSpace.innerMm[axis] / 10 : customSpace.innerMm[axis] / 25.4} onChange={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) state.setLoadSpace({ ...customSpace, innerMm: { ...customSpace.innerMm, [axis]: displayLengthToMm(value, state.measurement) } }); }} /></label>)}<label>{t("planner.customPayload")} ({weightUnitLabel(state.measurement)})<input type="number" min="0.1" step="any" value={gToDisplayWeight(customSpace.payloadG, state.measurement)} onChange={(e) => { const value = Number(e.target.value); if (Number.isFinite(value) && value > 0) state.setLoadSpace({ ...customSpace, payloadG: displayWeightToG(value, state.measurement) }); }} /></label></div> : null}
        </section>
        <section className="config-card plan-config">
          <div className="config-heading"><span className="config-icon">02</span><div><h2>{t("planner.parameters")}</h2><p>{t("planner.parametersHint")}</p></div></div>
          <div className="config-fields-two">
          <label className="config-field">{t("planner.transport")}
          <select
            value={state.plan.transportMode}
            onChange={(e) =>
              state.setPlan({ transportMode: e.target.value as typeof state.plan.transportMode })
            }
          >
            <option value="sea">{t("mode.sea")}</option>
            <option value="air">{t("mode.air")}</option>
            <option value="road">{t("mode.road")}</option>
            <option value="rail">{t("mode.rail")}</option>
          </select>
          </label>
          {METHOD_HINTS[state.plan.packingMethod] ? <p className="text-xs text-slate-500">{td(METHOD_HINTS[state.plan.packingMethod]!)}</p> : null}
          <label className="config-field">{t("planner.mode")}
          <select
            value={state.plan.planningMode}
            onChange={(e) =>
              state.setPlan({ planningMode: e.target.value as typeof state.plan.planningMode })
            }
          >
            <option value="standard">{t("planner.enteredQuantities")}</option>
            <option value="equal_quantity_fcl">{t("planner.equalFcl")}</option>
          </select>
          {state.plan.planningMode === "equal_quantity_fcl" ? <small className="quiet-copy">{t("planner.equalFclHelp")}</small> : null}
          </label>
          <label className="config-field">{t("planner.strategy")}
          <select
            value={state.plan.packingMethod}
            disabled={state.plan.planningMode === "equal_quantity_fcl"}
            onChange={(e) =>
              state.setPlan({ packingMethod: e.target.value as typeof state.plan.packingMethod })
            }
          >
            {SHIPPED_PACKING_METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {td(METHOD_LABELS[m.id] ?? m.label)}
              </option>
            ))}
          </select>
          </label>
          </div>
        </section>
        <section className="config-card run-config">
          <div className="config-heading"><span className="config-icon">03</span><div><h2>{t("planner.execution")}</h2><p>{t("planner.recalculateHint")}</p></div></div>
          <button type="button" className="btn btn-primary calculate-button" disabled={busy || scenarioBusy || !hasCompleteCargo || preflightWarnings.some((warning) => warning.code === "EQUIPMENT_RESTRICTION_OUT_OF_BOUNDS" || warning.code === "DOOR_CARGO_NO_ORIENTATION_FITS")} onClick={() => void calculate()}>{busy ? t("planner.calculating") : t("btn.calculatePlan")}</button>
          {busy ? <button type="button" className="btn btn-ghost" onClick={() => packAbortRef.current?.abort()}>{t("btn.cancel")}</button> : null}
          {planError ? <p className="result-unplaced" role="alert">{planError === "planner.noCargoToPlan" ? t(planError) : planError === "quota.limit" ? (locale.startsWith("es") ? "Llegaste al límite diario del plan gratuito. Inicia sesión para ampliar el cupo o cambia a Web Pro." : "You reached the free plan’s daily limit. Sign in for a higher allowance or upgrade to Web Pro.") : planError === "quota.unavailable" ? (locale.startsWith("es") ? "No se pudo validar el cupo. Inténtalo de nuevo cuando el servicio esté disponible." : "The usage allowance could not be checked. Try again when the service is available.") : `${t("planner.calculationError")}: ${td(planError).replace("{max}", String(TECH_LIMITS.maxExpandedPackingItems))}`}</p> : null}
          {state.result ? <div className="run-result"><b>{state.result.placed} / {state.result.requested}</b><span>{t("planner.placed")}</span><span className={state.result.unplaced ? "result-unplaced" : "result-ok"}>{state.result.unplaced} {t("planner.unplaced")}</span></div> : <p className="quiet-copy">{t("planner.emptyHint")}</p>}
          {state.result && state.plan.planningMode === "equal_quantity_fcl" && equalFclQty != null ? <p className={equalFclQty ? "units-note" : "result-unplaced"} role="status">
            {equalFclQty ? `${t("planner.equalFclResult")}: ${equalFclQty}` : t("planner.equalFclNoFit")}
            {equalFclLimitReached ? ` · ${t("planner.equalFclAtLimit").replace("{qty}", formatNumber(locale, equalFclSearchCeiling))}` : ""}
            {equalFclBudgetExhausted ? ` · ${t("planner.equalFclBudgetExhausted")}` : ""}
          </p> : null}
        </section>
      </div>

      <section className="cargo-summary" aria-label={t("planner.loadSummary")}>
        <div><span>{t("planner.totalItems")}</span><strong>{formatNumber(locale, cargoSummary.items)}</strong></div>
        <div><span>{t("planner.totalVolume")}</span><strong>{formatNumber(locale, cargoSummary.volumeM3, 3)} <small>m³</small></strong></div>
        <div><span>{t("planner.totalWeight")}</span><strong>{cargoWeightIncomplete ? t("calculator.notChecked") : <>{(state.measurement.weightSystem === "metric" ? cargoSummary.weightKg : cargoSummary.weightKg * 2.2046226218).toLocaleString(locale, { maximumFractionDigits: 1 })} <small>{state.measurement.weightSystem === "metric" ? "kg" : "lb"}</small></>}</strong></div>
        <div><span>{t("planner.selectedEquipment")}</span><strong>{profile.shortCode}</strong></div>
        {cargoSummary.incomplete ? <p className="summary-hint">{cargoSummary.incomplete} · {t("planner.needsDimensions")}</p> : null}
      </section>
      <CargoRows lockQty={visibility.lockRowQuantities} issuesByLine={issuesByLine} />
      {preflightWarnings.length ? <section className="preflight-panel" aria-label={t("planner.beforePlanning")}><strong>{t("planner.beforePlanning")}</strong><ul className="warns">{preflightWarnings.map((warning) => <li key={`${warning.code}${warning.lineId ?? ""}`}>{issueText(warning.code, warning.lineId)}</li>)}</ul></section> : null}
      <div className="file-actions">
        <label className="btn btn-ghost">
          {t("planner.importCsv")}
          <input
            type="file"
            accept=".csv"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              e.currentTarget.value = "";
              try {
                const limits = await getConfiguredImportLimits();
                if (f.size > Math.min(limits.maxImportBytes, TECH_LIMITS.maxImportBytes)) throw new Error("IMPORT_TOO_LARGE");
                const text = await f.text();
                const preview = parsePlannerCsv(text, state.measurement);
                if (preview.valid.length > limits.maxCargoLines) {
                  setXlsxPreview({ valid: [], invalid: [{ row: 0, code: "ROW_LIMIT", message: t("planner.importErr.rowLimit").replace("{limit}", formatNumber(locale, limits.maxCargoLines)) }], warnings: [] });
                  return;
                }
                setImportErr([]);
                setXlsxPreview(preview);
              } catch {
                setXlsxPreview({ valid: [], invalid: [{ row: 0, code: "IMPORT_READ_ERROR", message: t("planner.importReadError") }], warnings: [] });
              }
            }}
          />
        </label>
        <label className="btn btn-ghost">
          {t("planner.importExcel")}
          <input
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              e.currentTarget.value = "";
              try {
                const limits = await getConfiguredImportLimits();
                if (f.size > Math.min(limits.maxImportBytes, TECH_LIMITS.maxImportBytes)) throw new Error("IMPORT_TOO_LARGE");
                const buf = await f.arrayBuffer();
                const preview = parsePlannerXlsx33(buf, state.measurement);
                if (preview.valid.length > limits.maxCargoLines) {
                  setXlsxPreview({ valid: [], invalid: [{ row: 0, code: "ROW_LIMIT", message: t("planner.importErr.rowLimit").replace("{limit}", formatNumber(locale, limits.maxCargoLines)) }], warnings: [] });
                  return;
                }
                setXlsxPreview(preview);
              } catch {
                setXlsxPreview({ valid: [], invalid: [{ row: 0, code: "IMPORT_READ_ERROR", message: t("planner.importReadError") }], warnings: [] });
              }
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            const buf = exportPlannerXlsx33(state.lines, state.measurement, state.plan.globalRules);
            const blob = new Blob([buf], {
              type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "planner-export-33.xlsx";
            a.click();
          }}
        >
          {t("planner.exportExcel")}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => {
          const blob = new Blob([exportPlannerCsv33(state.lines, state.measurement)], { type: "text/csv;charset=utf-8" });
          const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "planner-export-33.csv"; a.click(); URL.revokeObjectURL(a.href);
        }}>{t("planner.exportCsv")}</button>
        <a className="btn btn-ghost" href="/api/templates/planner-33">
          {t("planner.template")}
        </a>
        <a className="btn btn-ghost" href="/guides/planner-import">
          {t("planner.importGuide")}
        </a>
        <a className="btn btn-ghost" href="/guides/planner-faq">
          {t("planner.faqGuide")}
        </a>
        {importErr.map((err) => (
          <span key={err} className="text-sm text-[var(--danger)]">
            {err}
          </span>
        ))}
      </div>

      <details className="adjust">
        <summary>{t("planner.adjustments")}</summary>
        <div className="adjust-grid">
          <div>
            <div className="cluster-name">{t("planner.loadRules")}</div>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={state.plan.allowMultipleContainers} disabled={state.plan.planningMode === "equal_quantity_fcl"} onChange={(e) => state.setPlan({ allowMultipleContainers: e.target.checked })} />
              {t("planner.multipleContainers")}
            </label>
            <label className="form-field">{t("planner.maxContainers")}
              <input type="number" min="1" max={TECH_LIMITS.maxContainers} value={state.plan.maxContainers} disabled={!state.plan.allowMultipleContainers || state.plan.planningMode === "equal_quantity_fcl"} onChange={(e) => state.setPlan({ maxContainers: Math.min(TECH_LIMITS.maxContainers, Math.max(1, Number(e.target.value) || 1)) })} />
            </label>
            <label className="form-field">{t("planner.searchBudget")}
              <input type="number" min="1" max={TECH_LIMITS.maxSearchBudgetMs / 1000} step="1" value={Math.ceil(state.plan.searchBudgetMs / 1000)} onChange={(e) => state.setPlan({ searchBudgetMs: Math.min(TECH_LIMITS.maxSearchBudgetMs, Math.max(1000, (Number(e.target.value) || 1) * 1000)) })} />
            </label>
            <p className="units-note">{t("planner.searchBudgetNote")} ({TECH_LIMITS.maxSearchBudgetMs / 1000} s; {TECH_LIMITS.maxContainers} {t("planner.maxContainers").toLowerCase()})</p>
            <p className="units-note">{t("planner.multipleContainerNote")}</p>
            {(
              [
                ["keepGroupsSeparate", t("planner.separateGroups")],
                ["strictStopOrder", t("planner.strictStops")],
                ["allowPartialSupport", t("planner.partialSupport")],
                ["preferEasyUnloading", t("planner.easyUnload")],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={state.plan.globalRules[key]}
                  onChange={(e) => state.setGlobalRules({ [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
            {state.plan.globalRules.allowPartialSupport ? <label className="form-field">{t("planner.partialSupportThreshold")}
              <input type="number" min="1" max="100" step="1" value={Math.round(state.plan.globalRules.partialSupportThreshold * 100)} onChange={(e) => state.setGlobalRules({ partialSupportThreshold: Math.min(1, Math.max(0.01, (Number(e.target.value) || 1) / 100)) })} />
            </label> : null}
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={state.plan.freight.enabled}
                onChange={(e) =>
                  state.setPlan({ freight: { ...state.plan.freight, enabled: e.target.checked } })
                }
              />
              {t("planner.calculateFreight")}
            </label>
            {state.plan.freight.enabled ? <div className="mt-2 grid gap-2">
              <label className="form-field">{t("transport.rateBasis")}
                <select value={freightSettings.rateBasis} onChange={(e) => state.setPlan({ freight: { ...freightSettings, rateBasis: e.target.value as "wm" | "chargeable_kg" } })}>
                  <option value="wm">{t("tool.ratePerWM")}</option><option value="chargeable_kg">{t("tool.ratePerKg")}</option>
                </select>
              </label>
              <label className="form-field">{freightSettings.rateBasis === "wm" ? t("tool.ratePerWM") : t("tool.ratePerKg")}
                <input type="number" min="0" step="any" value={freightSettings.ratePerWM} onChange={(e) => state.setPlan({ freight: { ...freightSettings, ratePerWM: Math.max(0, Number(e.target.value) || 0) } })} />
              </label>
              {freightSettings.rateBasis === "chargeable_kg" ? <label className="form-field">{t("tool.divisor")}
                <input type="number" min="1" step="any" value={freightSettings.divisor} onChange={(e) => state.setPlan({ freight: { ...freightSettings, divisor: Math.max(1, Number(e.target.value) || 1) } })} />
              </label> : null}
              <label className="form-field">{t("tool.fuel")}
                <input type="number" min="0" step="any" value={freightSettings.fuelPct} onChange={(e) => state.setPlan({ freight: { ...freightSettings, fuelPct: Math.max(0, Number(e.target.value) || 0) } })} />
              </label>
              <label className="form-field">{t("tool.fees")}
                <input type="number" min="0" step="any" value={freightSettings.fees} onChange={(e) => state.setPlan({ freight: { ...freightSettings, fees: Math.max(0, Number(e.target.value) || 0) } })} />
              </label>
              <label className="form-field">{t("tool.currency")}
                <input maxLength={8} value={freightSettings.currency} onChange={(e) => state.setPlan({ freight: { ...freightSettings, currency: e.target.value.toUpperCase() } })} />
              </label>
              {freightSettings.quoteId ? <p className="units-note">{freightSettings.quoteName} · <a href={`/tools/freight-cost?quote=${encodeURIComponent(freightSettings.quoteId)}`}>{t("transport.quote.openCalculator")}</a></p> : null}
            </div> : null}
          </div>
          <div>
            <div className="cluster-name">{t("planner.industryPreset")}</div>
            <select
              value={state.plan.industryPresetId}
              onChange={(e) => state.setPlan({ industryPresetId: e.target.value })}
            >
              {INDUSTRY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {td(`planner.preset.${p.id}`)}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-ghost" onClick={() => state.applyPreset(state.plan.industryPresetId)}>
              {t("planner.applyRules")}
            </button>
            {state.presetUndo ? <button type="button" className="btn btn-ghost" onClick={() => state.undoPreset()}>{t("btn.undo")}</button> : null}
            <div className="cluster-name" style={{ marginTop: 8 }}>
              {t("planner.productLibrary")}
            </div>
            <ProductLibrary />
          </div>
          <div>
            <div className="cluster-name">{t("planner.equipmentRestrictions")} {obstaclesActive ? t("planner.active") : ""}</div>
            <EquipmentRestrictions showWheelArches={visibility.showWheelArches} profile={profile} measurement={state.measurement} />
          </div>
        </div>
      </details>

      {state.result ? (
        <section className="planner-result">
          <div className="result-panel">
            <h2>{t("planner.view3d")}</h2><p>{t("planner.view3dDescription")}</p>
            {containerSummaries.length ? <div className="cluster-row" role="group" aria-label={t("planner.container")}>
              {containerSummaries.map((container) => <button
                key={container.index}
                type="button"
                className={selectedContainerIndex === container.index ? "btn" : "btn btn-ghost"}
                aria-pressed={selectedContainerIndex === container.index}
                onClick={() => { state.setSequenceMax(null); sequenceProgressRef.current = 0; setSequenceProgress(0); setSequencePlaying(false); setSelectedContainerIndex(container.index); }}
              >{t("planner.container")} {formatNumber(locale, container.index + 1)} · {formatNumber(locale, container.placed)}</button>)}
            </div> : null}
            {containerSummaries[selectedContainerIndex] ? <p className="units-note">{t("planner.containerStats")}: {formatNumber(locale, containerSummaries[selectedContainerIndex]!.placed)} · {formatNumber(locale, containerSummaries[selectedContainerIndex]!.volumeUsedMm3 / 1e9, 3)} m³ · {visibleContainerPlacements.some((placement) => state.lines.find((line) => line.lineId === placement.lineId)?.unitWeightG == null) ? t("calculator.notChecked") : `${formatNumber(locale, containerSummaries[selectedContainerIndex]!.weightG / 1000, 1)} kg`}</p> : null}
            <div className="cluster-row" role="group" aria-label={t("planner.cameraPreset")}>
              <span className="cluster-name">{t("planner.cameraPreset")}</span>
              {(["operational", "top", "side"] as const).map((preset) => <button
                key={preset}
                type="button"
                className={cameraPreset === preset ? "btn" : "btn btn-ghost"}
                aria-pressed={cameraPreset === preset}
                onClick={() => setCameraPreset(preset)}
              >{t(preset === "operational" ? "planner.viewMode.operational" : `planner.camera.${preset}`)}</button>)}
            </div>
            {selectedManualPlacement ? <div className="cluster-row">
              <button type="button" className="btn btn-ghost" onClick={() => setFocusTargetMm({
                x: selectedManualPlacement.xMm + selectedManualPlacement.lengthMm / 2,
                y: selectedManualPlacement.yMm + selectedManualPlacement.heightMm / 2,
                z: selectedManualPlacement.zMm + selectedManualPlacement.widthMm / 2,
              })}>{t("planner.focusCargo")}</button>
            </div> : null}
            <div className="cluster-row" role="group" aria-label={t("planner.viewMode")}>
              {(["operational", "realistic", "xray"] as const).map((mode) => <button
                key={mode}
                type="button"
                className={state.sceneViewMode === mode ? "btn" : "btn btn-ghost"}
                aria-pressed={state.sceneViewMode === mode}
                onClick={() => state.setSceneViewMode(mode)}
              >{t(`planner.viewMode.${mode}`)}</button>)}
            </div>
            <div className="cluster-row">
              <button type="button" className="btn btn-ghost" onClick={downloadSceneScreenshot}>{t("planner.screenshot")}</button>
              {screenshotStatus ? <span className="units-note" role="status">{td(screenshotStatus)}</span> : null}
            </div>
            <div className="result-view">
            {hasCompleteCargo ? <LoadPlanScene
              space={effectiveSpace}
              placements={visibleContainerPlacements}
              cargoLines={state.lines}
              blockedVolumes={blockedPayload}
              doorClearance={resolvedSpace.doorClearMm}
              cameraPreset={cameraPreset}
              focusTargetMm={focusTargetMm}
              onHoverPlacement={setHoveredPlacement}
              onCanvasReady={(canvas) => { sceneCanvasRef.current = canvas; }}
              cogMm={selectedCog}
              maxSequence={state.sequenceMax ?? undefined}
              sequenceProgress={sequencePlaying || sequenceProgress > 0 ? sequenceProgress : undefined}
              fallbackMessage={t("planner.webglUnavailable")}
              emptyMessage={t("planner.noCargoPreview")}
              viewMode={state.sceneViewMode}
              selectedPlacementKey={selectedManualPlacement ? `${selectedManualPlacement.lineId}-${selectedManualPlacement.instanceIndex}` : undefined}
              onPlacementMove={movePlacementFromScene}
            /> : <div role="status" className="flex h-full min-h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
              <span aria-hidden="true" className="text-3xl">📦</span>
              <span>{t("planner.noCargoPreview")}</span>
            </div>}
            </div>
            <p className="units-note" role="status" aria-live="polite">
              {hoveredPlacement ? <>{t("planner.hoveredCargo")}: {hoveredLine?.name || hoveredLine?.sku || hoveredPlacement.lineId}{hoveredLine?.sku ? ` · ${hoveredLine.sku}` : ""}</> : t("planner.hoverInstruction")}
            </p>
            {blockedPayload.length > 0 ? <p className="units-note">{t("planner.equipmentRestrictions")}: {blockedPayload.length} · {t("equipment.obstacles")}</p> : null}
            {state.result.placements.length ? <div className="result-panel mt-4">
              <h3 className="font-semibold">{t("planner.manualPlacement")}</h3>
              <p className="mt-1 text-sm text-slate-600">{t("planner.manualPlacementHint")}</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className="form-field">{t("planner.manualSelect")}<select value={manualPlacementIndex} onChange={(event) => setManualPlacementIndex(Number(event.target.value))}>{state.result.placements.map((placement, index) => { const line = state.lines.find((item) => item.lineId === placement.lineId); return <option key={`${placement.lineId}-${placement.instanceIndex}-${index}`} value={index}>{line?.name || placement.lineId} · {placement.instanceIndex + 1} · {t("planner.container")} {(placement.containerIndex ?? 0) + 1}</option>; })}</select></label>
                <label className="form-field">{t("planner.manualOrientation")}<select value={manualOrientation} onChange={(event) => setManualOrientation(event.target.value)}>{allowedManualOrientations.map((orientation) => <option key={orientation.id} value={orientation.id}>{orientation.id} · {orientation.l} × {orientation.w} × {orientation.h} mm</option>)}</select></label>
                <label className="form-field">{t("planner.container")}<select disabled={!state.plan.allowMultipleContainers} value={manualPosition.container} onChange={(event) => setManualPosition((position) => ({ ...position, container: event.target.value }))}>{Array.from({ length: state.plan.allowMultipleContainers ? state.plan.maxContainers : 1 }, (_, index) => <option key={index} value={index}>{t("planner.container")} {index + 1}</option>)}</select></label>
                {(["x", "y", "z"] as const).map((axis) => <label className="form-field" key={axis}>{t(`planner.manual.${axis}`)} (mm)<input type="number" min="0" step="1" value={manualPosition[axis]} onChange={(event) => setManualPosition((position) => ({ ...position, [axis]: event.target.value }))} /></label>)}
              </div>
              <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="btn btn-primary" onClick={() => applyManualPlacement()}>{t("planner.manualApply")}</button><button type="button" className="btn btn-ghost" disabled={!manualUndo.length} onClick={undoManualPlacement}>{t("btn.undo")}</button><button type="button" className="btn btn-ghost" disabled={!manualRedo.length} onClick={redoManualPlacement}>{t("btn.redo")}</button></div>
              {manualStatus ? <p className="mt-2 text-sm" role="status">{td(manualStatus)}</p> : null}
              <p className="mt-2 text-xs text-slate-500">{t("planner.manualBalanceNote")}</p>
            </div> : null}
            <ul className="legend">
              {state.lines
                .map((line) => ({ line, count: visibleContainerPlacements.filter((p) => p.lineId === line.lineId).length }))
                .filter((row) => row.count > 0)
                .map((row) => <li key={row.line.lineId}><i style={{ background: row.line.color || colorForLine(row.line.lineId) }} /><span>{row.line.name || row.line.lineId}</span><b>{row.count}</b></li>)}
            </ul>
            <div className="seq"><div className="flex flex-wrap items-center gap-2"><span>{t("planner.loadSequence")}</span><button type="button" className="btn btn-ghost" onClick={() => {
              if (sequencePlaying) { setSequencePlaying(false); return; }
              const first = visibleContainerPlacements[0];
              if (!first) return;
              if (state.sequenceMax == null || !visibleContainerPlacements.some((placement) => placement.placementOrder > state.sequenceMax!)) { state.setSequenceMax(first.placementOrder - 1); sequenceProgressRef.current = 0; setSequenceProgress(0); }
              setSequencePlaying(true);
            }}>{sequencePlaying ? t("planner.sequencePause") : t("planner.sequencePlay")}</button><label className="text-sm">{t("planner.sequenceSpeed")} <select value={sequenceSpeed} onChange={(event) => setSequenceSpeed(Number(event.target.value))}><option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option></select></label></div><input aria-label={t("planner.loadSequence")} type="range" min={0} max={state.result.placements.length} value={state.sequenceMax ?? state.result.placements.length} onChange={(e) => { setSequencePlaying(false); sequenceProgressRef.current = 0; setSequenceProgress(0); state.setSequenceMax(Number(e.target.value)); }} /><p className="text-xs text-slate-500">{t("planner.sequencePathNote")}</p></div>
          </div>
          <div className="result-side">
            <div className="result-panel"><h2>{t("planner.placementSummary")}</h2><p>{formatNumber(locale, state.result.placed)} {t("planner.placedValue")} · {formatNumber(locale, state.result.unplaced)} {t("planner.unplacedValue")} · {formatNumber(locale, state.result.requested)} {t("planner.requested")}</p><p>{t("planner.method")}: {td(METHOD_LABELS[state.result.methodUsed] ?? state.result.methodUsed)} · {formatNumber(locale, state.result.elapsedMs)} ms</p><p>{t("planner.placedVolume")}: {formatNumber(locale, state.result.metrics.volumeUsedMm3 / 1e9, 3)} m³</p><p>{t("planner.placedWeight")}: {freightWeightIncomplete ? t("calculator.notChecked") : `${formatNumber(locale, state.result.metrics.weightG / 1000, 1)} kg`}</p></div>
            <div className="result-panel"><h2>{t("planner.planReview")}</h2><ul className="warns">{state.result.warnings.map((w) => <li key={`${w.code}${w.lineId ?? ""}`}>{issueText(w.code, w.lineId)}</li>)}</ul>{state.result.metrics.axleLoads ? <div className="cluster-row">{state.result.metrics.axleLoads.map((a) => <span key={a.axleIndex} className="stat">{t("planner.axle")} {formatNumber(locale, a.axleIndex + 1)}: {formatNumber(locale, gToDisplayWeight(a.loadKg * 1000, state.measurement), 0)}{a.limitKg != null ? ` / ${formatNumber(locale, gToDisplayWeight(a.limitKg * 1000, state.measurement), 0)}` : ""} {weightUnitLabel(state.measurement)}</span>)}</div> : null}</div>
            <div className="result-panel"><h2>{t("planner.reportsShare")}</h2><div className="cluster-row"><PlannerPdfButton result={state.result} profileId={profile.id} mode="summary" lines={state.lines} getSceneSnapshot={getCurrentSceneSnapshot} containerIndex={selectedContainerIndex} /><PlannerPdfButton result={state.result} profileId={profile.id} mode="warehouse" lines={state.lines} getSceneSnapshot={getCurrentSceneSnapshot} containerIndex={selectedContainerIndex} /><SharePlanButton /></div></div>
            {state.plan.freight.enabled ? <div className="result-panel"><h2>{t("planner.freightNext")}</h2>{freightWeightIncomplete ? <p role="status">{t("planner.freightWeightRequired")}</p> : <><p className="text-lg font-semibold">{freightSettings.currency} {formatNumber(locale, freightEstimate, 2)}</p><p>{t("planner.freightEstimateNote")}</p></>}{freightSettings.quoteValidFrom && today < freightSettings.quoteValidFrom ? <p role="status" className="mt-2 text-amber-800">{t("transport.scenarioFuture")}</p> : null}{freightSettings.quoteValidTo && today > freightSettings.quoteValidTo ? <p role="status" className="mt-2 text-amber-800">{t("transport.scenarioExpired")}</p> : null}{freightSettings.quoteId ? <a className="btn btn-ghost mt-2 inline-flex" href={`/tools/freight-cost?quote=${encodeURIComponent(freightSettings.quoteId)}`}>{t("transport.quote.openCalculator")} · {freightSettings.quoteName}</a> : null}</div> : null}
            <div className="result-panel"><h2>{t("planner.freightNext")}</h2><p>{t("planner.freightNextHint")}</p>{freightWeightIncomplete ? <p role="status" className="mt-3">{t("planner.freightWeightRequired")}</p> : <><a className="btn btn-primary mt-3 inline-flex" href={`/tools/freight-cost?weightKg=${encodeURIComponent(String(state.result.metrics.weightG / 1000))}&volumeM3=${encodeURIComponent(String(state.result.metrics.volumeUsedMm3 / 1e9))}`}>{t("planner.createFreightEstimate")}</a><a className="btn btn-ghost mt-3 ml-2 inline-flex" href={`/co2?weightKg=${encodeURIComponent(String(state.result.metrics.weightG / 1000))}&volumeM3=${encodeURIComponent(String(state.result.metrics.volumeUsedMm3 / 1e9))}`}>{t("planner.co2Estimate")}</a></>}</div>
          </div>
        </section>
      ) : null}

      <section className="result-panel mt-6" aria-labelledby="scenario-comparison-title">
        <h2 id="scenario-comparison-title">{t("scenario.title")}</h2>
        <p>{t("scenario.intro")}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-ghost" disabled={busy || scenarioBusy || !cargoSummary.items || !!cargoSummary.incomplete || state.plan.planningMode !== "standard"} onClick={() => void compareStrategies()}>
            {scenarioBusy ? t("scenario.comparing") : t("scenario.compare")}
          </button>
          {scenarioBusy ? <span role="status">{t("scenario.progress")}: {scenarioProgress}/{SHIPPED_PACKING_METHODS.length}</span> : null}
          {scenarioBusy ? <button type="button" className="btn btn-ghost" onClick={() => scenarioAbortRef.current?.abort()}>{t("btn.cancel")}</button> : null}
          {state.plan.planningMode !== "standard" ? <span className="quiet-copy">{t("scenario.standardOnly")}</span> : null}
          {scenarioError ? <span className="result-unplaced" role="alert">{scenarioError === "quota.limit" ? (locale.startsWith("es") ? "Llegaste al límite diario de optimización avanzada del plan gratuito." : "You reached the free plan’s daily advanced optimization limit.") : scenarioError === "quota.unavailable" ? (locale.startsWith("es") ? "No se pudo validar el cupo. Inténtalo de nuevo cuando el servicio esté disponible." : "The usage allowance could not be checked. Try again when the service is available.") : `${t("scenario.error")}: ${td(scenarioError)}`}</span> : null}
        </div>
        {scenarioResults ? <>
          {scenarioSignature !== currentScenarioSignature ? <p className="mt-3 text-sm text-amber-800" role="status">{t("scenario.stale")}</p> : null}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead><tr><th>{t("scenario.method")}</th><th>{t("scenario.placed")}</th><th>{t("scenario.unplaced")}</th><th>{t("scenario.volume")}</th><th>{t("scenario.elapsed")}</th></tr></thead>
              <tbody>{[...scenarioResults].sort((a, b) => b.result.placed - a.result.placed || a.result.elapsedMs - b.result.elapsedMs).map(({ method, result }) => <tr key={method}>
                <td>{td(METHOD_LABELS[method] ?? method)}</td><td>{formatNumber(locale, result.placed)}</td><td>{formatNumber(locale, result.unplaced)}</td><td>{formatNumber(locale, result.metrics.volumeUsedMm3 / 1e9, 3)} m³</td><td>{formatNumber(locale, result.elapsedMs, 0)} ms</td>
              </tr>)}</tbody>
            </table>
          </div>
        </> : null}
      </section>

      {xlsxPreview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="card max-w-md w-full p-4">
            <h2 className="font-bold">{t("planner.importPreview")}</h2>
            <p className="mt-2">
              {t("planner.valid")}: {xlsxPreview.valid.length} · {t("planner.invalid")}: {xlsxPreview.invalid.length}
            </p>
            {xlsxPreview.warnings.length ? <p className="mt-2 text-sm text-amber-800">{t("planner.importWarningDuplicateHeaders")}</p> : null}
            {xlsxPreview.invalid.length ? (
              <ul className="warns">
                {xlsxPreview.invalid.map((row) => (
                  <li key={`${row.row}-${row.code}`}>{row.code === "ROW_LIMIT" ? row.message : <>{t("notice.fileRow")} {row.row}: {importErrorText(row.code)}</>}</li>
                ))}
              </ul>
            ) : null}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!xlsxPreview.valid.length}
                onClick={() => {
                  state.pushHistory();
                  const current = usePlannerStore.getState();
                  usePlannerStore.setState({
                    lines: xlsxPreview.valid,
                    plan: xlsxPreview.globalRules
                      ? { ...current.plan, globalRules: xlsxPreview.globalRules }
                      : current.plan,
                  });
                  setXlsxPreview(null);
                }}
              >
                {t("planner.applyValid")}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setXlsxPreview(null)}>
                {t("btn.cancel")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </PlannerPageLayout>
  );
}

function PlannerPageLayout({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}
