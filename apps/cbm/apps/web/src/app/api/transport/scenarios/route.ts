import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { listTariffScenarios, saveTariffScenario } from "@/lib/account-store";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import type { CloudTariffScenario } from "@/lib/account-store";

export const runtime = "nodejs";

function validDate(value: unknown): value is string {
  if (value == null || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function userFor(request: Request) {
  if (!accountStorageReady()) return null;
  return getRequestUser(request);
}

export async function GET(request: Request) {
  try {
    const user = await userFor(request);
    if (!user) return NextResponse.json({ scenarios: [], authenticated: false });
    return NextResponse.json({ scenarios: await listTariffScenarios(user.id), authenticated: true });
  } catch { return NextResponse.json({ error: "SCENARIO_STORAGE_UNAVAILABLE" }, { status: 503 }); }
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await userFor(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const body = await request.json() as Partial<CloudTariffScenario>;
    const divisor = Number.isFinite(body.divisor) && (body.divisor ?? 0) > 0
      ? body.divisor!
      : body.rateBasis === "wm" ? 6000 : null;
    if (typeof body.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id) || !["sea", "air", "road", "rail"].includes(body.mode ?? "") || typeof body.label !== "string" || !body.label.trim() || body.label.length > 120 || !Number.isFinite(body.ratePerWM) || (body.ratePerWM ?? -1) < 0 || !["wm", "chargeable_kg"].includes(body.rateBasis ?? "") || divisor == null || typeof body.currency !== "string" || !/^[A-Z]{3}$/.test(body.currency) || typeof body.savedAt !== "number" || !Number.isSafeInteger(body.savedAt) || body.savedAt <= 0 || body.savedAt > Date.now() + 86_400_000 || !validDate(body.validFrom) || !validDate(body.validTo) || (body.validFrom && body.validTo && body.validFrom > body.validTo)) {
      return NextResponse.json({ error: "INVALID_SCENARIO" }, { status: 400 });
    }
    const scenario: CloudTariffScenario = { id: body.id, mode: body.mode as CloudTariffScenario["mode"], label: body.label.trim(), ratePerWM: body.ratePerWM!, rateBasis: body.rateBasis as CloudTariffScenario["rateBasis"], divisor, currency: body.currency, savedAt: body.savedAt, validFrom: body.validFrom || undefined, validTo: body.validTo || undefined };
    if (!await saveTariffScenario(user.id, scenario)) return NextResponse.json({ error: "SCENARIO_VERSION_CONFLICT" }, { status: 409 });
    return NextResponse.json({ scenario });
  } catch { return NextResponse.json({ error: "SCENARIO_STORAGE_UNAVAILABLE" }, { status: 503 }); }
}
