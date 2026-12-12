import { findAccountSession } from "@/lib/account-store";
import type { AccountUser } from "@/lib/account-store";
import { cloudApiReady } from "@/lib/cloud-api";
import { GUEST_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/session-constants";
import { isValidGuestSession } from "@/lib/guest-session";
export { GUEST_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/session-constants";

export function getSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  const part = header.split(";").map((value) => value.trim()).find((value) => value.startsWith(`${SESSION_COOKIE}=`));
  if (!part) return null;
  const token = part.slice(SESSION_COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{40,50}$/.test(token) ? token : null;
}

export async function hasGuestSession(request: Request): Promise<boolean> {
  const header = request.headers.get("cookie") ?? "";
  const part = header.split(";").map((value) => value.trim()).find((value) => value.startsWith(`${GUEST_SESSION_COOKIE}=`));
  return isValidGuestSession(part?.slice(GUEST_SESSION_COOKIE.length + 1), process.env.SESSION_SECRET);
}

export async function getRequestUser(request: Request): Promise<AccountUser | null> {
  const token = getSessionToken(request);
  return token ? findAccountSession(token) : null;
}

export function accountStorageReady() {
  return cloudApiReady();
}
