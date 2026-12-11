import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { cloudApi } from "@/lib/cloud-api";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";

export const dynamic = "force-dynamic";

export async function POST(request: Request, ctx: { params: Promise<{ action: string }> }) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const { action } = await ctx.params;
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  let user;
  try { user = await getRequestUser(request); } catch { return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 }); }
  if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const accessResponse = await cloudApi("/v1/accounts/access", { headers: { "x-cbm-owner-id": user.id } });
    const access = await accessResponse.json() as { desktopInstallations?: number };
    if (!accessResponse.ok || (access.desktopInstallations ?? 0) < 1) return NextResponse.json({ error: "DESKTOP_LICENSE_REQUIRED" }, { status: 403 });
  } catch { return NextResponse.json({ error: "LICENSING_UNAVAILABLE" }, { status: 503 }); }
  if (!(["activate", "validate", "deactivate"] as string[]).includes(action)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  try {
    const response = await cloudApi(`/v1/licenses/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "LICENSING_UNAVAILABLE" }, { status: 503 });
  }
}
