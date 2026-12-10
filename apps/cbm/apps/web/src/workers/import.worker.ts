/// <reference lib="webworker" />
import { parseVolumeXlsx } from "@cbm/import-export";

self.onmessage = async (ev: MessageEvent<ArrayBuffer>) => {
  const result = parseVolumeXlsx(ev.data);
  self.postMessage(result);
};