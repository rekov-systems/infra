export const SESSION_COOKIE = "cbm_session";
export const GUEST_SESSION_COOKIE = "cbm_guest";

export function isGuestSessionId(value: string | undefined): value is string {
  return Boolean(value && /^[A-Za-z0-9_-]{36}$/.test(value));
}
