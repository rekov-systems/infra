const baseUrl = () => process.env.CBM_CLOUD_API_URL?.replace(/\/$/, "");

export function cloudApiReady() {
  return Boolean(baseUrl() && process.env.CBM_CLOUD_API_TOKEN);
}

export async function cloudApi(path: string, init: RequestInit = {}) {
  const base = baseUrl();
  const token = process.env.CBM_CLOUD_API_TOKEN;
  if (!base || !token) throw new Error("CBM_CLOUD_API_NOT_CONFIGURED");
  const headers = new Headers(init.headers);
  headers.set("x-cbm-internal-key", token);
  return fetch(`${base}${path}`, { ...init, headers, cache: "no-store", signal: init.signal ?? AbortSignal.timeout(10_000) });
}
