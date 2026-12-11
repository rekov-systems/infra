import { NextResponse } from "next/server";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";
import { hasAllowedRequestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function currentUser(request: Request) {
  if (!accountStorageReady()) return { error: "ACCOUNT_STORAGE_UNAVAILABLE" as const };
  try {
    const user = await getRequestUser(request);
    return user ? { user } : { error: "AUTH_REQUIRED" as const };
  } catch {
    return { error: "ACCOUNT_STORAGE_UNAVAILABLE" as const };
  }
}

async function proxy(request: Request, method: "GET" | "POST" | "DELETE") {
  const auth = await currentUser(request);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.error === "AUTH_REQUIRED" ? 401 : 503 });
  const body = method === "GET" ? undefined : await request.json().catch(() => null);
  const response = await cloudApi("/v1/desktop/devices", {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), "x-cbm-owner-id": auth.user.id },
    body: body ? JSON.stringify(body) : undefined,
  });
  return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

export async function GET(request: Request) {
  try { return await proxy(request, "GET"); }
  catch { return NextResponse.json({ error: "DEVICE_SERVICE_UNAVAILABLE" }, { status: 503 }); }
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try { return await proxy(request, "POST"); }
  catch { return NextResponse.json({ error: "DEVICE_SERVICE_UNAVAILABLE" }, { status: 503 }); }
}

export async function DELETE(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try { return await proxy(request, "DELETE"); }
  catch { return NextResponse.json({ error: "DEVICE_SERVICE_UNAVAILABLE" }, { status: 503 }); }
}
