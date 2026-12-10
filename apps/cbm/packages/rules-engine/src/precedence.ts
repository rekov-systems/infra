import type { RuleWarning } from "@cbm/domain";

const RANK: Record<RuleWarning["severity"], number> = {
  info: 0,
  warn: 1,
  error: 2,
  hard: 3,
};

export function mergeWarnings(...groups: RuleWarning[][]): RuleWarning[] {
  const map = new Map<string, RuleWarning>();
  for (const g of groups) {
    for (const w of g) {
      const key = `${w.code}:${w.lineId ?? ""}`;
      const prev = map.get(key);
      if (!prev || RANK[w.severity] > RANK[prev.severity]) {
        map.set(key, w);
      }
    }
  }
  return [...map.values()].sort((a, b) => RANK[b.severity] - RANK[a.severity]);
}

export function hasHardBlock(warnings: RuleWarning[]): boolean {
  return warnings.some((w) => w.severity === "hard" || w.severity === "error");
}