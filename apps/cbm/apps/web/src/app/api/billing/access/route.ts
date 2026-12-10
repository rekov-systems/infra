import { NextResponse } from "next/server";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!accountStorageReady()) return NextResponse.json({ plan: "guest", webProActive: false, desktopInstallations: 0, adsEnabled: true }, { headers: { "cache-control": "no-store" } });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ plan: "guest", webProActive: false, desktopInstallations: 0, adsEnabled: true }, { headers: { "cache-control": "no-store" } });
    const response = await cloudApi("/v1/accounts/access", { headers: { "x-cbm-owner-id": user.id } });
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "ACCESS_STATUS_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
