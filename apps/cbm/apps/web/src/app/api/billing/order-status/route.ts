import { NextResponse } from "next/server";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  const user = await getRequestUser(request).catch(() => null);
  if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const body = await request.json().catch(() => null) as { orderRef?: unknown } | null;
  if (typeof body?.orderRef !== "string") return NextResponse.json({ error: "INVALID_ORDER_REFERENCE" }, { status: 400 });
  try {
    const response = await cloudApi("/v1/accounts/order-status", { method: "POST", headers: { "content-type": "application/json", "x-cbm-owner-id": user.id }, body: JSON.stringify({ orderRef: body.orderRef }) });
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "ORDER_STATUS_UNAVAILABLE" }, { status: 503 });
  }
}
