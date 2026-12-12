import {
  PackCalculationRequestSchema,
  TECH_LIMITS,
} from "@cbm/domain";
import type { CargoLine, PackingMethod, PlanSettings } from "@cbm/domain";
import type { EffectiveLoadSpace } from "@cbm/domain";
import type { EquipmentProfile } from "@cbm/domain";
import { runPacking } from "@cbm/packing-engine";
import { NextResponse } from "next/server";
import { getServerLimits } from "@/lib/server-limits";
import { getRequestUser, hasGuestSession } from "@/lib/account-session";

export const maxDuration = 120;
const HARD_MAX_REQUEST_BYTES = 2 * 1024 * 1024;

export interface PackApiBody {
  lines: CargoLine[];
  space: EffectiveLoadSpace;
  settings: PlanSettings;
  method: PackingMethod;
  profile?: EquipmentProfile;
  budgetMs?: number;
  blockedVolumes?: import("@cbm/domain").BlockedVolumeMm[];
}

export async function POST(req: Request) {
  try {
    const user = await getRequestUser(req);
    if (!user && !await hasGuestSession(req)) {
      return NextResponse.json({ error: "SESSION_REQUIRED" }, { status: 401, headers: { "cache-control": "no-store" } });
    }
    const maxRequestBytes = Math.min(HARD_MAX_REQUEST_BYTES, getServerLimits().maxImportBytes);
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
      return NextResponse.json({ error: "PACK_REQUEST_TOO_LARGE" }, { status: 413 });
    }
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > maxRequestBytes) {
      return NextResponse.json({ error: "PACK_REQUEST_TOO_LARGE" }, { status: 413 });
    }
    let input: unknown;
    try { input = JSON.parse(raw); }
    catch { return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 }); }
    const request = PackCalculationRequestSchema.safeParse(input);
    if (!request.success && request.error.issues.some((issue) => issue.message === "PACK_ITEM_LIMIT_EXCEEDED")) {
      return NextResponse.json({ error: "PACK_ITEM_LIMIT_EXCEEDED", maximum: TECH_LIMITS.maxExpandedPackingItems }, { status: 413 });
    }
    if (!request.success) return NextResponse.json({
      error: "INVALID_PACK_REQUEST",
      details: request.error.issues.slice(0, 30).map(({ path, message }) => ({ path, message })),
    }, { status: 400 });
    const { lines, space, settings, method, profile, blockedVolumes } = request.data;
    if (lines.length > getServerLimits().maxCargoLines) {
      return NextResponse.json({ error: "CARGO_ROW_LIMIT_EXCEEDED", maximum: getServerLimits().maxCargoLines }, { status: 413 });
    }
    const budgetMs = request.data.budgetMs ?? TECH_LIMITS.defaultPackBudgetMs;
    const result = runPacking(
      {
        lines,
        space,
        settings,
        method,
        budgetMs,
        blockedVolumes,
      },
      profile?.flags.supportsAxleCards ?? false,
      profile,
    );
    return NextResponse.json(result);
  } catch (cause) {
    console.error("Packing calculation failed", cause);
    return NextResponse.json({ error: "PACKING_CALCULATION_FAILED" }, { status: 500 });
  }
}
