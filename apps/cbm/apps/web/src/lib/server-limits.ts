import { TECH_LIMITS } from "@cbm/domain";

/** Runtime request limits may be tightened but never exceed hard safety caps. */
function boundedInteger(value: string | undefined, fallback: number, hardMaximum: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, hardMaximum);
}

export function getServerLimits() {
  return {
    maxCargoLines: boundedInteger(process.env.CBM_MAX_CARGO_LINES, TECH_LIMITS.maxCargoLines, TECH_LIMITS.maxCargoLines),
    maxImportBytes: boundedInteger(process.env.CBM_MAX_IMPORT_BYTES, TECH_LIMITS.maxImportBytes, TECH_LIMITS.maxImportBytes),
  };
}
