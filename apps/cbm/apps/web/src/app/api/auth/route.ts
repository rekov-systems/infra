import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { cloudApi } from "@/lib/cloud-api";
import { getSessionToken, hasGuestSession, GUEST_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/account-session";
import { accountStorageReady } from "@/lib/account-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const COOKIE_TTL_SECONDS = 30 * 24 * 60 * 60;

function setSessionCookie(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge });
}

export async function GET(request: Request) {
  const guestActive = await hasGuestSession(request);
  if (!accountStorageReady()) return NextResponse.json({ configured: false, user: null, guestActive }, { headers: { "cache-control": "no-store" } });
  const token = getSessionToken(request);
  // Anonymous and guest sessions have no account token to validate remotely.
  // Avoid a round trip to the cloud API before rendering the access screen.
  if (!token) return NextResponse.json({ configured: true, user: null, guestActive }, { headers: { "cache-control": "no-store" } });
  try {
    const upstream = await cloudApi("/v1/accounts/session", { headers: { "x-cbm-session-token": token } });
    const data = await upstream.json().catch(() => ({})) as { configured?: boolean; user?: { id: string; email: string } | null };
    return NextResponse.json({ ...data, guestActive }, { status: upstream.status, headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ configured: false, user: null, guestActive }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  const body = await request.json().catch(() => null) as { action?: unknown; email?: unknown; password?: unknown; code?: unknown } | null;
  if (!body || typeof body.action !== "string") return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  const payload: Record<string, unknown> = { action: body.action };
  if (typeof body.email === "string") payload.email = body.email;
  if (typeof body.password === "string") payload.password = body.password;
  if (typeof body.code === "string") payload.code = body.code;
  if (body.action === "logout" || body.action === "delete") payload.sessionToken = getSessionToken(request);
  try {
    const upstream = await cloudApi("/v1/accounts/action", {
      method: "POST", headers: { "content-type": "application/json", "x-cbm-client-ip": request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "unknown" }, body: JSON.stringify(payload),
    });
    const result = await upstream.json().catch(() => ({})) as { user?: { id: string; email: string }; sessionToken?: string; verificationRequired?: boolean; verificationCode?: string; resetRequested?: boolean; resetRequired?: boolean; resetCode?: string; email?: string; error?: string };
    if (upstream.ok && body.action === "register" && result.verificationRequired && typeof result.verificationCode === "string") {
      const relayToken = process.env.CBM_EMAIL_RELAY_TOKEN ?? "";
      const relayUrl = process.env.CBM_EMAIL_RELAY_URL ?? "http://backend:8000/api/v1/internal/email-verification/send";
      if (relayToken.length < 32) return NextResponse.json({ error: "EMAIL_DELIVERY_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "no-store" } });
      const sent = await fetch(relayUrl, {
        method: "POST", headers: { authorization: `Bearer ${relayToken}`, "content-type": "application/json" },
        body: JSON.stringify({ recipient: result.email, code: result.verificationCode }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (!sent?.ok) return NextResponse.json({ error: "EMAIL_DELIVERY_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "no-store" } });
      return NextResponse.json({ verificationRequired: true, email: result.email }, { status: 202, headers: { "cache-control": "no-store" } });
    }
    if (upstream.ok && body.action === "forgot_password" && result.resetRequested) {
      if (result.resetRequired && typeof result.resetCode === "string" && typeof result.email === "string") {
        const relayToken = process.env.CBM_EMAIL_RELAY_TOKEN ?? "";
        const relayUrl = process.env.CBM_EMAIL_RELAY_URL ?? "http://backend:8000/api/v1/internal/email-verification/send";
        if (relayToken.length >= 32) {
          await fetch(relayUrl, {
            method: "POST", headers: { authorization: `Bearer ${relayToken}`, "content-type": "application/json" },
            body: JSON.stringify({ recipient: result.email, code: result.resetCode, purpose: "password_reset" }),
            signal: AbortSignal.timeout(10000),
          }).catch(() => null);
        }
      }
      // Keep the response identical whether or not the email has an account.
      return NextResponse.json({ resetRequested: true }, { status: 202, headers: { "cache-control": "no-store" } });
    }
    const response = NextResponse.json({ user: result.user, error: result.error, ok: upstream.ok && (body.action === "logout" || body.action === "delete") ? true : undefined }, { status: upstream.status, headers: { "cache-control": "no-store" } });
    if ((body.action === "logout" || body.action === "delete") && upstream.ok) {
      const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 0 };
      response.cookies.set(SESSION_COOKIE, "", options);
      response.cookies.set(GUEST_SESSION_COOKIE, "", options);
    } else if (upstream.ok && typeof result.sessionToken === "string") {
      setSessionCookie(response, result.sessionToken, COOKIE_TTL_SECONDS);
      response.cookies.set(GUEST_SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    }
    return response;
  } catch {
    return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
