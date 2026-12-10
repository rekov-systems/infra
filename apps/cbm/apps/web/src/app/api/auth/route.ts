import { NextResponse } from "next/server";
import { authenticateAccount, createAccountSession, registerAccount, revokeAccountSession } from "@/lib/account-store";
import { accountStorageReady, getRequestUser, getSessionToken, SESSION_COOKIE } from "@/lib/account-session";

export const runtime = "nodejs";
const COOKIE_TTL_SECONDS = 30 * 24 * 60 * 60;

function clientIdentity(request: Request) {
  return request.headers.get("x-real-ip")?.slice(0, 128) ?? "unknown";
}

function setSessionCookie(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function GET(request: Request) {
  if (!accountStorageReady()) return NextResponse.json({ configured: false, user: null });
  try {
    return NextResponse.json({ configured: true, user: await getRequestUser(request) });
  } catch {
    return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  let body: { action?: unknown; email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  }
  if (body.action === "logout") {
    const token = getSessionToken(request);
    try { if (token) await revokeAccountSession(token); } catch { /* Expire the browser cookie even if the database is temporarily unavailable. */ }
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
    return response;
  }
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 128) {
    return NextResponse.json({ error: "INVALID_CREDENTIALS_FORMAT" }, { status: 400 });
  }
  if (body.action !== "register" && body.action !== "login") return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  try {
    const user = body.action === "register"
      ? await registerAccount(email, password, clientIdentity(request))
      : await authenticateAccount(email, password, clientIdentity(request));
    const session = await createAccountSession(user.id);
    const response = NextResponse.json({ user });
    setSessionCookie(response, session.token, COOKIE_TTL_SECONDS);
    return response;
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "";
    if (message === "AUTH_RATE_LIMITED") return NextResponse.json({ error: "AUTH_RATE_LIMITED" }, { status: 429 });
    if (message === "AUTH_INVALID_CREDENTIALS") return NextResponse.json({ error: "AUTH_INVALID_CREDENTIALS" }, { status: 401 });
    return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
