import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { getShare, revokeOwnedShare } from "@/lib/share-store-fs";
import { createHash } from "crypto";
import { accountStorageReady, getRequestUser, hasGuestSession } from "@/lib/account-session";
import { NextResponse } from "next/server";
import { cloudApi, cloudApiReady } from "@/lib/cloud-api";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!/^[a-f0-9]{32}$/.test(token)) return NextResponse.json({ error: "not found" }, { status: 404 });
  try {
    if (cloudApiReady()) {
      const response = await cloudApi(`/v1/shares/${token}`);
      if (!response.ok) return NextResponse.json({ error: "not found" }, { status: response.status });
      const payload = await response.text();
      return NextResponse.json({ payload, createdAt: Number(response.headers.get("x-cbm-created-at") ?? Date.now()), expiresAt: Number(response.headers.get("x-cbm-expires-at") ?? 0) || undefined });
    }
    const record = await getShare(token);
    if (!record) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ payload: record.payload, createdAt: record.createdAt, expiresAt: record.expiresAt });
  } catch {
    return NextResponse.json({ error: "SHARE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ token: string }> }) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = accountStorageReady() ? await getRequestUser(request).catch(() => null) : null;
    const key = request.headers.get("x-share-owner-key") ?? "";
    const guestOwnerId = await hasGuestSession(request) && /^[a-f0-9]{64}$/.test(key)
      ? `guest:${createHash("sha256").update(key).digest("hex")}`
      : undefined;
    const ownerId = user?.id ?? guestOwnerId;
    if (!ownerId) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const { token } = await ctx.params;
    if (!/^[a-f0-9]{32}$/.test(token)) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (cloudApiReady()) {
      const response = await cloudApi(`/v1/shares/${token}`, { method: "DELETE", headers: { "x-cbm-owner-id": ownerId } });
      return response.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: response.status });
    }
    const revoked = await revokeOwnedShare(ownerId, token);
    return revoked ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "SHARE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
