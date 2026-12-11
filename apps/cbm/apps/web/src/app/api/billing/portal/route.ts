import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "BILLING_NOT_CONFIGURED" }, { status: 503 });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const response = await cloudApi("/v1/customers/billing", { method: "POST", headers: { "x-cbm-owner-id": user.id } });
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "BILLING_PORTAL_UNAVAILABLE" }, { status: 503 });
  }
}
