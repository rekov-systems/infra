import type { EquipmentProfile, PackingMethod, PackingResult } from "@cbm/domain";
import type { CargoLine, PlanSettings } from "@cbm/domain";
import type { BlockedVolumeMm, EffectiveLoadSpace } from "@cbm/domain";
import { findEqualQuantityFcl, runPacking } from "@cbm/packing-engine";
import { TECH_LIMITS } from "@cbm/domain";
import { withIndexedDbLock } from "./browser-coordination-lock";

export class PackApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
    this.name = "PackApiError";
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Packing cancelled", "AbortError");
}

async function runPackViaApi(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  method: PackingMethod,
  profile?: EquipmentProfile,
  budgetMs?: number,
  blockedVolumes?: BlockedVolumeMm[],
  signal?: AbortSignal,
): Promise<PackingResult> {
  const res = await fetch("/api/pack", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      lines,
      space,
      settings,
      method,
      profile,
      budgetMs: Math.min(budgetMs ?? TECH_LIMITS.defaultPackBudgetMs, TECH_LIMITS.workerTimeoutMs),
      blockedVolumes,
    }),
    signal,
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => null) as { error?: unknown } | null;
    const code = typeof payload?.error === "string" ? payload.error : `HTTP_${res.status}`;
    throw new PackApiError(res.status, code);
  }
  return (await res.json()) as PackingResult;
}

function runInBrowserWorker<T>(payload: unknown, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException("Packing cancelled", "AbortError")); return; }
    const worker = new Worker(new URL("../workers/pack.worker.ts", import.meta.url), {
      type: "module",
    });
    const cleanup = () => {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => {
      cleanup();
      reject(new DOMException("Packing cancelled", "AbortError"));
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Pack worker timed out"));
    }, TECH_LIMITS.workerTimeoutMs);
    signal?.addEventListener("abort", abort, { once: true });

    worker.onmessage = (ev) => {
      cleanup();
      resolve(ev.data as T);
    };
    worker.onerror = () => {
      cleanup();
      reject(new Error("Pack worker failed to load"));
    };
    worker.postMessage(payload);
  });
}

/** Keep CPU-heavy packing workers from competing across tabs on the same origin. */
function withBrowserPackingLock<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request<Promise<T>>(
      "cbm-planner-packing-worker", { mode: "exclusive", signal }, run,
    ) as unknown as Promise<T>;
  }
  if (typeof indexedDB === "undefined") return run();
  return withIndexedDbLock("cbm-planner-packing-worker", {
    leaseMs: TECH_LIMITS.workerTimeoutMs + 5_000,
    retryMs: 100,
    signal,
  }, run);
}

async function runPackViaBrowserWorker(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  method: PackingMethod,
  profile?: EquipmentProfile,
  budgetMs?: number,
  blockedVolumes?: BlockedVolumeMm[],
  signal?: AbortSignal,
): Promise<PackingResult> {
  return runInBrowserWorker<PackingResult>({
      lines,
      space,
      settings,
      method,
      budgetMs,
      supportsAxleCards: profile?.flags.supportsAxleCards ?? false,
      profileJson: profile ? JSON.stringify(profile) : undefined,
      blockedVolumes,
    }, signal);
}

export interface EqualQuantityFclResult {
  qty: number;
  result: PackingResult;
  limitReached: boolean;
  activeRows: number;
  searchCeiling: number;
  budgetExhausted: boolean;
}

export async function runEqualQuantityFclAsync(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  profile: EquipmentProfile | undefined,
  blockedVolumes: BlockedVolumeMm[] = [],
  maxQty = 10_000,
  signal?: AbortSignal,
  budgetMs = 10_000,
): Promise<EqualQuantityFclResult> {
  throwIfAborted(signal);
  const toAabb = blockedVolumes.map((volume) => ({ x: volume.xMm, y: volume.yMm, z: volume.zMm, l: volume.lengthMm, w: volume.widthMm, h: volume.heightMm }));
  const local = () => findEqualQuantityFcl(lines, space, settings, maxQty, toAabb, profile, budgetMs);
  if (typeof Worker === "undefined") {
    const result = local();
    throwIfAborted(signal);
    return result;
  }
  try {
    return await withBrowserPackingLock(() => runInBrowserWorker<EqualQuantityFclResult>({
      task: "equal_quantity_fcl",
      lines,
      space,
      settings,
      method: "max_volume",
      seed: 1,
      supportsAxleCards: profile?.flags.supportsAxleCards ?? false,
      profileJson: profile ? JSON.stringify(profile) : undefined,
      blockedVolumes,
      maxQty,
      budgetMs,
    }, signal), signal);
  } catch (cause) {
    throwIfAborted(signal);
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    const result = local();
    throwIfAborted(signal);
    return result;
  }
}

export type PackExecutionMode = "api" | "worker" | "main";

export async function runPackAsync(
  lines: CargoLine[],
  space: EffectiveLoadSpace,
  settings: PlanSettings,
  method: PackingMethod,
  profile?: EquipmentProfile,
  budgetMs?: number,
  mode: PackExecutionMode = "api",
  blockedVolumes?: BlockedVolumeMm[],
  signal?: AbortSignal,
): Promise<PackingResult> {
  throwIfAborted(signal);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  if (itemCount > TECH_LIMITS.maxExpandedPackingItems) throw new PackApiError(413, "PACK_ITEM_LIMIT_EXCEEDED");
  const local = () =>
    runPacking(
      { lines, space, settings, method, budgetMs, blockedVolumes },
      profile?.flags.supportsAxleCards ?? false,
      profile,
    );

  if (mode === "main") {
    const result = local();
    throwIfAborted(signal);
    return result;
  }

  if (mode === "worker" && typeof Worker !== "undefined") {
    try {
      return await withBrowserPackingLock(() => runPackViaBrowserWorker(
        lines,
        space,
        settings,
        method,
        profile,
        budgetMs,
        blockedVolumes,
        signal,
      ), signal);
    } catch (cause) {
      throwIfAborted(signal);
      if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
      const result = await runPackViaApi(lines, space, settings, method, profile, budgetMs, blockedVolumes, signal);
      throwIfAborted(signal);
      return result;
    }
  }

  try {
    const result = await runPackViaApi(lines, space, settings, method, profile, budgetMs, blockedVolumes, signal);
    throwIfAborted(signal);
    return result;
  } catch (cause) {
    throwIfAborted(signal);
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    // A 4xx response is a deterministic request rejection; retrying the same
    // payload in a worker or on the main thread would only hide the defect.
    if (cause instanceof PackApiError && cause.status >= 400 && cause.status < 500) throw cause;
    if (typeof Worker !== "undefined") {
      try {
        return await withBrowserPackingLock(() => runPackViaBrowserWorker(
          lines,
          space,
          settings,
          method,
          profile,
          budgetMs,
          blockedVolumes,
          signal,
        ), signal);
      } catch (workerCause) {
        throwIfAborted(signal);
        if (workerCause instanceof DOMException && workerCause.name === "AbortError") throw workerCause;
        const result = local();
        throwIfAborted(signal);
        return result;
      }
    }
    const result = local();
    throwIfAborted(signal);
    return result;
  }
}
