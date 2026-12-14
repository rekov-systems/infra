import { NextResponse, type NextRequest } from "next/server";
import { GUEST_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/session-constants";
import { isValidGuestSession } from "@/lib/guest-session";

const APP_ROUTES = [
  "/cbm-calculator", "/planner", "/freight-class", "/pallet", "/co2", "/fba",
  "/dashboard", "/transport", "/tools", "/desktop", "/account",
];
const ACCESS_ROUTES = ["/login"];
// Public editorial routes also need to leave the workspace when a session is
// active. Article sections are locale-specific legacy URLs generated from the
// content catalog; keeping them here prevents them from bypassing the app shell.
const MARKETING_ROUTES = [
  "/", "/pricing", "/guides", "/articles", "/about-us", "/contact", "/sales",
  "/info", "/ai", "/logistics", "/languages", "/disclaimer", "/legal",
  "/ar-blog", "/ja-blog", "/nl-blog", "/pt-blog", "/it-blog", "/es-blog",
  "/ru-blog", "/kr-blog", "/vi-blog", "/chinese-article", "/de-blog",
  "/tr-blog", "/fr-blog", "/english-articles", "/hi-blog",
];

function isWithin(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function safeInternalPath(path: string) {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return false;
  try { return new URL(path, "https://cbm.invalid").origin === "https://cbm.invalid"; }
  catch { return false; }
}

async function hasValidAccountSession(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  const baseUrl = process.env.CBM_CLOUD_API_URL?.replace(/\/$/, "");
  const internalKey = process.env.CBM_CLOUD_API_TOKEN;
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token) || !baseUrl || !internalKey) return false;
  try {
    const response = await fetch(`${baseUrl}/v1/accounts/session`, {
      headers: { "x-cbm-internal-key": internalKey, "x-cbm-session-token": token },
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return false;
    const data = await response.json() as { user?: { id?: string } | null };
    return Boolean(data.user?.id);
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/") || /\.[^/]+$/.test(pathname)) return NextResponse.next();

  const guestSession = await isValidGuestSession(request.cookies.get(GUEST_SESSION_COOKIE)?.value, process.env.SESSION_SECRET);
  const accountToken = request.cookies.get(SESSION_COOKIE)?.value;
  const accountCookiePresent = Boolean(accountToken && /^[A-Za-z0-9_-]{40,50}$/.test(accountToken));
  // A stale guest cookie must never downgrade a valid account session.
  const accountSession = await hasValidAccountSession(request);
  const clearStaleAccountCookie = (response: NextResponse) => {
    if (accountCookiePresent && !accountSession) {
      response.cookies.set(SESSION_COOKIE, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }
    return response;
  };
  const hasWorkspaceSession = guestSession || accountSession;
  const appRoute = APP_ROUTES.some((prefix) => isWithin(pathname, prefix));
  const accessRoute = ACCESS_ROUTES.some((prefix) => isWithin(pathname, prefix));

  if (pathname === "/register" || pathname === "/sign-in" || pathname === "/sign-up") {
    const destination = new URL("/login", request.url);
    if (pathname !== "/sign-in") destination.searchParams.set("register", "1");
    request.nextUrl.searchParams.forEach((value, key) => destination.searchParams.set(key, value));
    return clearStaleAccountCookie(NextResponse.redirect(destination));
  }

  if (pathname === "/start") {
    const destination = hasWorkspaceSession ? "/dashboard" : "/login?next=%2Fplanner";
    return clearStaleAccountCookie(NextResponse.redirect(new URL(destination, request.url)));
  }

  if (appRoute && !hasWorkspaceSession) {
    const intendedPath = `${pathname}${search}`;
    const accessUrl = new URL("/login", request.url);
    accessUrl.searchParams.set("next", safeInternalPath(intendedPath) ? intendedPath : "/dashboard");
    for (const key of ["buy", "units", "checkout", "order", "register"]) {
      const value = request.nextUrl.searchParams.get(key);
      if (value) accessUrl.searchParams.set(key, value);
    }
    if (accountCookiePresent) accessUrl.searchParams.set("session", "refresh");
    return clearStaleAccountCookie(NextResponse.redirect(accessUrl));
  }

  const purchaseFlow = request.nextUrl.searchParams.has("buy");
  if (hasWorkspaceSession && accessRoute && !purchaseFlow) {
    return clearStaleAccountCookie(NextResponse.redirect(new URL("/dashboard", request.url)));
  }
  if (accountSession && accessRoute && purchaseFlow) {
    const destination = new URL("/account", request.url);
    request.nextUrl.searchParams.forEach((value, key) => destination.searchParams.set(key, value));
    return clearStaleAccountCookie(NextResponse.redirect(destination));
  }

  if (accountCookiePresent && !accountSession && !guestSession && !appRoute && MARKETING_ROUTES.some((prefix) => isWithin(pathname, prefix))) {
    const accessUrl = new URL("/login", request.url);
    accessUrl.searchParams.set("session", "refresh");
    return clearStaleAccountCookie(NextResponse.redirect(accessUrl));
  }

  if (hasWorkspaceSession && MARKETING_ROUTES.some((prefix) => isWithin(pathname, prefix))) {
    return clearStaleAccountCookie(NextResponse.redirect(new URL("/dashboard", request.url)));
  }

  return clearStaleAccountCookie(NextResponse.next());
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
