import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { createShare, listOwnedShares } from "@/lib/share-store-fs";
import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { parsePlannerSnapshot } from "@/lib/planner-snapshot";
import { accountStorageReady, getRequestUser, hasGuestSession } from "@/lib/account-session";
import { getServerLimits } from "@/lib/server-limits";
import { cloudApi, cloudApiReady } from "@/lib/cloud-api";

export const runtime = "nodejs";

async function guestOwnerId(request: Request): Promise<string | undefined> {
  if (!await hasGuestSession(request)) return undefined;
  const key = request.headers.get("x-share-owner-key") ?? "";
  if (!/^[a-f0-9]{64}$/.test(key)) return undefined;
  return `guest:${createHash("sha256").update(key).digest("hex")}`;
}

export async function GET(request: Request) {
  try {
    const user = accountStorageReady() ? await getRequestUser(request).catch(() => null) : null;
    const ownerId = user?.id ?? await guestOwnerId(request);
    if (!ownerId) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    if (cloudApiReady()) {
      const response = await cloudApi("/v1/shares", { headers: { "x-cbm-owner-id": ownerId } });
      return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
    return NextResponse.json({ shares: await listOwnedShares(ownerId) });
  } catch { return NextResponse.json({ error: "SHARE_STORAGE_UNAVAILABLE" }, { status: 503 }); }
}

export async function POST(req: Request) {
  if (!hasAllowedRequestOrigin(req)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const user = accountStorageReady() ? await getRequestUser(req).catch(() => null) : null;
  const ownerId = user?.id ?? await guestOwnerId(req);
  if (!ownerId) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  const maxPayloadBytes = Math.min(2 * 1024 * 1024, getServerLimits().maxImportBytes);
  if (contentLength > maxPayloadBytes + 4096) {
    return NextResponse.json({ error: "Share payload exceeds the 2 MB limit." }, { status: 413 });
  }
  let normalizedPayload: string;
  try {
    const body = (await req.json()) as { payload?: unknown };
    if (typeof body.payload !== "string" || body.payload.length === 0) {
      return NextResponse.json({ error: "payload required" }, { status: 400 });
    }
    if (new TextEncoder().encode(body.payload).byteLength > maxPayloadBytes) {
      return NextResponse.json({ error: "Share payload exceeds the 2 MB limit." }, { status: 413 });
    }
    const snapshot = parsePlannerSnapshot(body.payload, getServerLimits().maxCargoLines);
    normalizedPayload = JSON.stringify(snapshot);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Invalid planner snapshot.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  try {
    if (cloudApiReady()) {
      const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
      const response = await cloudApi("/v1/shares", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payload: normalizedPayload, ownerId, expiresAt }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.token !== "string") return NextResponse.json({ error: "SHARE_STORAGE_UNAVAILABLE" }, { status: 503 });
      return NextResponse.json({ token: data.token, url: `/planner/share/${data.token}`, expiresAt: data.expiresAt });
    }
    const record = await createShare(normalizedPayload, undefined, ownerId);
    return NextResponse.json({ token: record.token, url: `/planner/share/${record.token}`, expiresAt: record.expiresAt });
  } catch {
    return NextResponse.json({ error: "SHARE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
