import { findAccountSession } from "@/lib/account-store";
import type { AccountUser } from "@/lib/account-store";

export const SESSION_COOKIE = "cbm_session";

export function getSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  const part = header.split(";").map((value) => value.trim()).find((value) => value.startsWith(`${SESSION_COOKIE}=`));
  if (!part) return null;
  const token = part.slice(SESSION_COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{40,50}$/.test(token) ? token : null;
}

export async function getRequestUser(request: Request): Promise<AccountUser | null> {
  const token = getSessionToken(request);
  return token ? findAccountSession(token) : null;
}

export function accountStorageReady() {
  return Boolean(process.env.DATABASE_URL?.trim()) && (process.env.SESSION_SECRET ?? "").length >= 32;
}
