import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { accountStorageReady, getRequestUser, hasGuestSession } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";
const GUEST_COOKIE = "cbm_guest";

function guestIdentity(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  const value = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${GUEST_COOKIE}=`))?.slice(GUEST_COOKIE.length + 1) ?? "";
  return /^[0-9a-f-]{36}\.\d{10}\.[0-9a-f]{64}$/i.test(value) ? value : null;
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const user = await getRequestUser(request);
  const guest = user ? null : await hasGuestSession(request) ? guestIdentity(request) : null;
  if (!user && !guest) return NextResponse.json({ error: "SESSION_REQUIRED" }, { status: 401, headers: { "cache-control": "no-store" } });
  if (!accountStorageReady()) return NextResponse.json({ error: "USAGE_STORAGE_UNAVAILABLE" }, { status: 503 });
  const body = await request.json().catch(() => null) as { operation?: unknown; phase?: unknown } | null;
  if (!body || !["planner", "advanced"].includes(String(body.operation)) || !["check", "commit"].includes(String(body.phase))) return NextResponse.json({ error: "INVALID_USAGE_REQUEST" }, { status: 400 });
  try {
    const identity = user ? `user-${user.id}` : `guest-${guest}`;
    const upstream = await cloudApi("/v1/usage/consume", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identity, userId: user?.id, operation: body.operation, phase: body.phase }) });
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "USAGE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
