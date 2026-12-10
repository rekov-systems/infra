const STORAGE_KEY = "cbm-guest-share-owner-v1";

/** A browser-local capability used to list/revoke anonymous share links. Never put it in the share URL. */
export function getGuestShareOwnerKey(): string | null {
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const key = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(STORAGE_KEY, key);
    return key;
  } catch {
    return null;
  }
}
