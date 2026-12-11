import { NextResponse, type NextRequest } from "next/server";
import { GUEST_SESSION_COOKIE, SESSION_COOKIE, isGuestSessionId } from "@/lib/session-constants";

const APP_ROUTES = [
  "/cbm-calculator", "/planner", "/freight-class", "/pallet", "/co2", "/fba",
  "/dashboard", "/transport", "/tools", "/desktop", "/guides",
];
const ACCOUNT_ROUTES = ["/account", "/pricing", "/legal", "/disclaimer"];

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

  const guestSession = isGuestSessionId(request.cookies.get(GUEST_SESSION_COOKIE)?.value);
  const accountToken = request.cookies.get(SESSION_COOKIE)?.value;
  const accountCookiePresent = Boolean(accountToken && /^[A-Za-z0-9_-]{40,50}$/.test(accountToken));
  // A stale guest cookie must never downgrade a valid account session.
  const accountSession = await hasValidAccountSession(request);
  const hasWorkspaceSession = guestSession || accountSession;
  const appRoute = APP_ROUTES.some((prefix) => isWithin(pathname, prefix))
    && !isWithin(pathname, "/planner/share");
  const publicShareRoute = isWithin(pathname, "/planner/share");

  if (pathname === "/start") {
    const destination = hasWorkspaceSession ? "/dashboard" : "/account?entry=free&next=%2Fplanner";
    return NextResponse.redirect(new URL(destination, request.url));
  }

  if (appRoute && !hasWorkspaceSession) {
    const intendedPath = `${pathname}${search}`;
    const accessUrl = new URL("/account", request.url);
    accessUrl.searchParams.set("next", safeInternalPath(intendedPath) ? intendedPath : "/dashboard");
    return NextResponse.redirect(accessUrl);
  }

  // Marketing and editorial pages are the public front door. Once a visitor
  // chose guest mode or signed in, keep them in the application. Pricing,
  // account, legal, and shared-plan pages remain available from the app.
  const accountPage = ACCOUNT_ROUTES.some((prefix) => isWithin(pathname, prefix));
  if (accountCookiePresent && !accountSession && !guestSession && !accountPage && !publicShareRoute) {
    const accessUrl = new URL("/account", request.url);
    accessUrl.searchParams.set("session", "refresh");
    return NextResponse.redirect(accessUrl);
  }
  if (hasWorkspaceSession && !appRoute && !accountPage && !publicShareRoute && pathname !== "/") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  if (hasWorkspaceSession && pathname === "/") return NextResponse.redirect(new URL("/dashboard", request.url));

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
