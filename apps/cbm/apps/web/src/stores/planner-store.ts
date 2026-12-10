"use client";

import {
  createEmptyCargoLine,
  defaultMeasurementContext,
  getIndustryPreset,
  lineVolumeMm3,
  knownCargoWeightG,
  newLineId,
  PlanSettingsSchema,
  type CargoLine,
  type LoadSpaceSelection,
  type MeasurementContext,
  type PackingResult,
  type PlanSettings,
} from "@cbm/domain";
import {
  EQUIPMENT_PROFILES,
  getProfileById,
  bestFitSeaProfile,
} from "@cbm/catalog";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

const bootPlan = PlanSettingsSchema.parse({});
const bootLines = [createEmptyCargoLine(newLineId())];
export type PlannerSceneViewMode = "operational" | "realistic" | "xray";

function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function pushSnap(
  history: Array<{ lines: CargoLine[]; plan: PlanSettings }>,
  historyIndex: number,
  lines: CargoLine[],
  plan: PlanSettings,
) {
  const past = history.slice(0, historyIndex + 1);
  past.push(cloneData({ lines, plan }));
  const trimmed = past.length > 40 ? past.slice(past.length - 40) : past;
  return { history: trimmed, historyIndex: trimmed.length - 1 };
}

export interface PlannerState {
  measurement: MeasurementContext;
  lines: CargoLine[];
  loadSpace: LoadSpaceSelection;
  plan: PlanSettings;
  result: PackingResult | null;
  sequenceMax: number | null;
  sceneViewMode: PlannerSceneViewMode;
  libraryFilter: string;
  presetUndo: { lines: CargoLine[]; plan: PlanSettings } | null;
  history: Array<{ lines: CargoLine[]; plan: PlanSettings }>;
  historyIndex: number;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  setMeasurement: (m: MeasurementContext) => void;
  setLine: (id: string, patch: Partial<CargoLine>) => void;
  addLine: () => void;
  replaceLines: (lines: CargoLine[]) => void;
  duplicateLine: (id: string) => void;
  removeLine: (id: string) => void;
  setLoadSpace: (sel: LoadSpaceSelection) => void;
  setPlan: (patch: Partial<PlanSettings>) => void;
  setGlobalRules: (patch: Partial<PlanSettings["globalRules"]>) => void;
  applyPreset: (presetId: string) => void;
  undoPreset: () => void;
  setResult: (r: PackingResult | null) => void;
  setSequenceMax: (v: number | null) => void;
  setSceneViewMode: (mode: PlannerSceneViewMode) => void;
  setLibraryFilter: (c: string) => void;
  loadSnapshot: (snapshot: {
    lines: CargoLine[];
    plan: PlanSettings;
    loadSpace: LoadSpaceSelection;
    measurement: MeasurementContext;
    sceneViewMode?: PlannerSceneViewMode;
    result?: PackingResult;
  }) => void;
  resolvedProfileId: () => string;
}

export const usePlannerStore = create<PlannerState>()(
  immer((set, get) => ({
    measurement: defaultMeasurementContext(),
    lines: bootLines,
    loadSpace: { mode: "best_fit_sea" },
    plan: bootPlan,
    result: null,
    sequenceMax: null,
    sceneViewMode: "operational",
    libraryFilter: "all",
    presetUndo: null,
    history: [cloneData({ lines: bootLines, plan: bootPlan })],
    historyIndex: 0,
    pushHistory: () => {
      const { lines, plan, history, historyIndex } = get();
      set(pushSnap(history, historyIndex, lines, plan));
    },
    undo: () => {
      const { history, historyIndex } = get();
      if (historyIndex <= 0) return;
      const snap = history[historyIndex - 1];
      if (!snap) return;
      set({
        historyIndex: historyIndex - 1,
        lines: cloneData(snap.lines),
        plan: cloneData(snap.plan),
        result: null,
        sequenceMax: null,
      });
    },
    redo: () => {
      const { history, historyIndex } = get();
      const snap = history[historyIndex + 1];
      if (!snap) return;
      set({
        historyIndex: historyIndex + 1,
        lines: cloneData(snap.lines),
        plan: cloneData(snap.plan),
        result: null,
        sequenceMax: null,
      });
    },
    setMeasurement: (m) => set({ measurement: m }),
    setLine: (id, patch) =>
      set((s) => {
        const line = s.lines.find((l) => l.lineId === id);
        if (line) { Object.assign(line, patch); s.presetUndo = null; s.result = null; s.sequenceMax = null; }
      }),
    addLine: () => {
      const { lines, plan, history, historyIndex } = get();
      if (lines.length >= 1000) return;
      const next = [...lines, createEmptyCargoLine(newLineId())];
      set({ ...pushSnap(history, historyIndex, next, plan), lines: next, result: null, sequenceMax: null, presetUndo: null });
    },
    replaceLines: (nextLines) => {
      const { lines, plan, history, historyIndex } = get();
      const bounded = cloneData(nextLines.slice(0, 1000));
      set({ ...pushSnap(history, historyIndex, bounded, plan), lines: bounded, result: null, sequenceMax: null, presetUndo: null });
    },
    duplicateLine: (id) => {
      const { lines, plan, history, historyIndex } = get();
      if (lines.length >= 1000) return;
      const source = lines.find((line) => line.lineId === id);
      if (!source) return;
      const copy = cloneData(source);
      copy.lineId = newLineId();
      const next = [...lines, copy];
      set({ ...pushSnap(history, historyIndex, next, plan), lines: next, result: null, sequenceMax: null, presetUndo: null });
    },
    removeLine: (id) => {
      const { lines, plan, history, historyIndex } = get();
      const next = lines.filter((l) => l.lineId !== id);
      set({ ...pushSnap(history, historyIndex, next, plan), lines: next, result: null, sequenceMax: null, presetUndo: null });
    },
    setLoadSpace: (sel) => set({ loadSpace: sel, result: null, sequenceMax: null }),
    setPlan: (patch) =>
      set((s) => {
        Object.assign(s.plan, patch);
        s.presetUndo = null;
        s.result = null;
        s.sequenceMax = null;
      }),
    setGlobalRules: (patch) =>
      set((s) => {
        Object.assign(s.plan.globalRules, patch);
        s.presetUndo = null;
        s.result = null;
        s.sequenceMax = null;
      }),
    applyPreset: (presetId) => {
      const preset = getIndustryPreset(presetId);
      const { lines, plan } = get();
      const nextLines = lines.map((line) => ({
        ...line,
        permissions: { ...line.permissions, ...preset.rowDefaults },
      }));
      const nextPlan = {
        ...plan,
        industryPresetId: presetId,
        globalRules: { ...plan.globalRules, ...preset.planPatch.globalRules },
      };
      set({
        presetUndo: cloneData({ lines, plan }),
        lines: nextLines,
        plan: nextPlan,
        result: null,
        sequenceMax: null,
      });
    },
    undoPreset: () => {
      const snapshot = get().presetUndo;
      if (!snapshot) return;
      set({ lines: cloneData(snapshot.lines), plan: cloneData(snapshot.plan), presetUndo: null, result: null, sequenceMax: null });
    },
    setResult: (r) => set({ result: r }),
    setSequenceMax: (v) => set({ sequenceMax: v }),
    setSceneViewMode: (mode) => set({ sceneViewMode: mode }),
    setLibraryFilter: (c) => set({ libraryFilter: c }),
    loadSnapshot: (snapshot) => {
      const lines = cloneData(snapshot.lines);
      const plan = cloneData(snapshot.plan);
      const loadSpace = cloneData(snapshot.loadSpace);
      const measurement = cloneData(snapshot.measurement);
      const sceneViewMode = snapshot.sceneViewMode ?? "operational";
      set({
        lines,
        plan,
        loadSpace,
        measurement,
        sceneViewMode,
        result: snapshot.result ? cloneData(snapshot.result) : null,
        sequenceMax: snapshot.result?.placements.length ? snapshot.result.placements.length : null,
        history: [cloneData({ lines, plan })],
        historyIndex: 0,
      });
    },
    resolvedProfileId: () => {
      const st = get();
      if (st.loadSpace.mode === "manual_profile") return st.loadSpace.profileId;
      if (st.loadSpace.mode === "custom") return "custom";
      const vol = st.lines.reduce((sum, line) => sum + lineVolumeMm3(line), 0);
      const w = knownCargoWeightG(st.lines) ?? 0;
      return vol > 0 || w > 0 ? bestFitSeaProfile(vol / 1e9, w, st.lines).id : "20DC";
    },
  })),
);

export function resolveProfile(state: PlannerState) {
  const id = state.resolvedProfileId();
  const profile = getProfileById(id) ?? EQUIPMENT_PROFILES[0];
  if (state.loadSpace.mode === "custom") {
    return {
      ...profile,
      id: "custom",
      innerMm: state.loadSpace.innerMm,
      payloadG: state.loadSpace.payloadG,
    };
  }
  return profile;
}
