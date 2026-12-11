import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { cloudApi } from "@/lib/cloud-api";
import { getSessionToken, SESSION_COOKIE } from "@/lib/account-session";
import { accountStorageReady } from "@/lib/account-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE_TTL_SECONDS = 30 * 24 * 60 * 60;

function setSessionCookie(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge });
}

export async function GET(request: Request) {
  if (!accountStorageReady()) return NextResponse.json({ configured: false, user: null });
  try {
    const token = getSessionToken(request);
    const upstream = await cloudApi("/v1/accounts/session", { headers: token ? { "x-cbm-session-token": token } : {} });
    return new Response(await upstream.text(), { status: upstream.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ configured: false, user: null }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  const body = await request.json().catch(() => null) as { action?: unknown; email?: unknown; password?: unknown } | null;
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  const payload: Record<string, unknown> = { action: body.action };
  if (typeof body.email === "string") payload.email = body.email;
  if (typeof body.password === "string") payload.password = body.password;
  if (body.action === "logout" || body.action === "delete") payload.sessionToken = getSessionToken(request);
  try {
    const upstream = await cloudApi("/v1/accounts/action", {
      method: "POST", headers: { "content-type": "application/json", "x-cbm-client-ip": request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "unknown" }, body: JSON.stringify(payload),
    });
    const result = await upstream.json().catch(() => ({})) as { user?: { id: string; email: string }; sessionToken?: string; error?: string };
    const response = NextResponse.json({ user: result.user, error: result.error, ok: upstream.ok && (body.action === "logout" || body.action === "delete") ? true : undefined }, { status: upstream.status, headers: { "cache-control": "no-store" } });
    if ((body.action === "logout" || body.action === "delete") && upstream.ok) response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    else if (upstream.ok && typeof result.sessionToken === "string") setSessionCookie(response, result.sessionToken, COOKIE_TTL_SECONDS);
    return response;
  } catch {
    return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
