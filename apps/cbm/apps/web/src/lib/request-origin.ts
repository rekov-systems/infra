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
    const parsed = new URL(origin);
    if (ALLOWED_BROWSER_ORIGINS.has(parsed.origin)) return true;
    // Permit the local development server on an alternate port when the
    // default port is occupied. Production remains restricted to the exact
    // configured public origins above.
    return process.env.NODE_ENV !== "production"
      && parsed.protocol === "http:"
      && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}
