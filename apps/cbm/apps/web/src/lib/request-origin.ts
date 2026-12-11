const ALLOWED_BROWSER_ORIGINS = new Set([
  "https://cbm.rekov.co",
  "https://staging.cbm.rekov.co",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

/** Validate the browser's public Origin. request.url may be the internal proxy URL. */
export function hasAllowedRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return ALLOWED_BROWSER_ORIGINS.has(new URL(origin).origin);
  } catch {
    return false;
  }
}
