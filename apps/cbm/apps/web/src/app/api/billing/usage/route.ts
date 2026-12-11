import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";
const GUEST_COOKIE = "cbm_guest";

function guestIdentity(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const value = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${GUEST_COOKIE}=`))?.slice(GUEST_COOKIE.length + 1) ?? "";
  return /^[A-Za-z0-9_-]{36}$/.test(value) ? { id: value, fresh: false } : { id: randomUUID(), fresh: true };
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "USAGE_STORAGE_UNAVAILABLE" }, { status: 503 });
  const body = await request.json().catch(() => null) as { operation?: unknown; phase?: unknown } | null;
  if (!body || !["planner", "advanced"].includes(String(body.operation)) || !["check", "commit"].includes(String(body.phase))) return NextResponse.json({ error: "INVALID_USAGE_REQUEST" }, { status: 400 });
  try {
    const user = await getRequestUser(request);
    const guest = user ? null : guestIdentity(request);
    const identity = user ? `user-${user.id}` : `guest-${guest!.id}`;
    const upstream = await cloudApi("/v1/usage/consume", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identity, userId: user?.id, operation: body.operation, phase: body.phase }) });
    const result = NextResponse.json(await upstream.json(), { status: upstream.status, headers: { "cache-control": "no-store" } });
    if (guest?.fresh) result.cookies.set(GUEST_COOKIE, guest.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 365 * 24 * 60 * 60 });
    return result;
  } catch {
    return NextResponse.json({ error: "USAGE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
