import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { deleteTariffScenario } from "@/lib/account-store";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";

export const runtime = "nodejs";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    const deleted = await deleteTariffScenario(user.id, id);
    return deleted ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "SCENARIO_NOT_FOUND" }, { status: 404 });
  } catch { return NextResponse.json({ error: "SCENARIO_STORAGE_UNAVAILABLE" }, { status: 503 }); }
}
