import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { cloudApi } from "@/lib/cloud-api";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.productId !== "string" || typeof body?.email !== "string") return NextResponse.json({ error: "INVALID_CHECKOUT_REQUEST" }, { status: 400 });
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  let user;
  try { user = await getRequestUser(request); } catch { return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 }); }
  if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  if (body.email.trim().toLowerCase() !== user.email.toLowerCase()) return NextResponse.json({ error: "CHECKOUT_EMAIL_MISMATCH" }, { status: 400 });
  const units = body.units === undefined ? 1 : body.units;
  if (!Number.isInteger(units) || units < 1 || units > 100) return NextResponse.json({ error: "INVALID_UNITS" }, { status: 400 });
  try {
    const response = await cloudApi("/v1/checkout", { method: "POST", headers: { "content-type": "application/json", "x-cbm-owner-id": user.id }, body: JSON.stringify({ productId: body.productId, email: body.email, units }) });
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "CHECKOUT_UNAVAILABLE" }, { status: 503 });
  }
}
