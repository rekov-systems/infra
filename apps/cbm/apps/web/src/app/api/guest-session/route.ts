import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { GUEST_SESSION_COOKIE } from "@/lib/session-constants";
import { createGuestSession, guestSessionMaxAge } from "@/lib/guest-session";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  let session: string;
  try { session = await createGuestSession(process.env.SESSION_SECRET); }
  catch { return NextResponse.json({ error: "GUEST_SESSION_UNAVAILABLE" }, { status: 503 }); }
  const response = NextResponse.json({ ok: true, access: "guest" }, { headers: { "cache-control": "no-store" } });
  response.cookies.set(GUEST_SESSION_COOKIE, session, { ...cookieOptions(), maxAge: guestSessionMaxAge() });
  return response;
}

export async function DELETE(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const response = NextResponse.json({ ok: true, access: "anonymous" }, { headers: { "cache-control": "no-store" } });
  response.cookies.set(GUEST_SESSION_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
  return response;
}
