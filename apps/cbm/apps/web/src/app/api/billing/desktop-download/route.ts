import { NextResponse } from "next/server";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const PLATFORMS = new Set(["windows-x64", "windows-x64-msi", "linux-x64-appimage", "linux-x64-deb"]);

export async function GET(request: Request) {
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const platform = new URL(request.url).searchParams.get("platform") ?? "";
    if (!PLATFORMS.has(platform)) return NextResponse.json({ error: "UNSUPPORTED_PLATFORM" }, { status: 400 });
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30 * 60_000)]);
    const response = await cloudApi(`/v1/desktop/download/${platform}`, { headers: { "x-cbm-owner-id": user.id }, signal });
    if (!response.ok) return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    return new Response(response.body, { status: 200, headers: { "content-type": response.headers.get("content-type") ?? "application/octet-stream", "content-disposition": response.headers.get("content-disposition") ?? "attachment", "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch {
    return NextResponse.json({ error: "DOWNLOAD_UNAVAILABLE" }, { status: 503 });
  }
}
