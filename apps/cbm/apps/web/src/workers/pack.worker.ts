/// <reference lib="webworker" />
import type { PackingRequest, PackingResult } from "@cbm/domain";
import { findEqualQuantityFcl, runPacking } from "@cbm/packing-engine";

export type PackWorkerRequest = PackingRequest & {
  supportsAxleCards: boolean;
  profileJson?: string;
  task?: "pack" | "equal_quantity_fcl";
  maxQty?: number;
  budgetMs?: number;
};

self.onmessage = (ev: MessageEvent<PackWorkerRequest>) => {
  const msg = ev.data;
  const profile = msg.profileJson ? JSON.parse(msg.profileJson) : undefined;
  if (msg.task === "equal_quantity_fcl") {
    const result = findEqualQuantityFcl(
      msg.lines,
      msg.space,
      msg.settings,
      msg.maxQty,
      (msg.blockedVolumes ?? []).map((volume) => ({ x: volume.xMm, y: volume.yMm, z: volume.zMm, l: volume.lengthMm, w: volume.widthMm, h: volume.heightMm })),
      profile,
      msg.budgetMs,
    );
    self.postMessage(result);
    return;
  }
  const result: PackingResult = runPacking(
    {
      lines: msg.lines,
      space: msg.space,
      settings: msg.settings,
      method: msg.method,
      seed: msg.seed,
      budgetMs: msg.budgetMs,
      blockedVolumes: msg.blockedVolumes,
    },
    msg.supportsAxleCards,
    profile,
  );
  self.postMessage(result);
};
