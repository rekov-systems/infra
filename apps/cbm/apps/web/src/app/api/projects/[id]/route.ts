import { NextResponse } from "next/server";
import { deleteCloudProject, getCloudProject, updateCloudProjectTags } from "@/lib/account-store";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { MAX_PROJECT_TAGS, normalizeProjectTags } from "@/lib/project-tags";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return NextResponse.json({ error: "INVALID_PROJECT_ID" }, { status: 400 });
    const project = await getCloudProject(user.id, id);
    return project ? NextResponse.json({ project }) : NextResponse.json({ error: "PROJECT_NOT_FOUND" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "PROJECT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return NextResponse.json({ error: "INVALID_PROJECT_ID" }, { status: 400 });
    const length = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(length) && length > 4096) return NextResponse.json({ error: "INVALID_PROJECT_TAGS" }, { status: 413 });
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return NextResponse.json({ error: "INVALID_PROJECT_TAGS" }, { status: 413 });
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (!Array.isArray(body.tags) || body.tags.length > MAX_PROJECT_TAGS || body.tags.some((tag) => typeof tag !== "string")) return NextResponse.json({ error: "INVALID_PROJECT_TAGS" }, { status: 400 });
    const tags = normalizeProjectTags(body.tags as string[]);
    const updated = await updateCloudProjectTags(user.id, id, tags);
    return updated ? NextResponse.json({ tags }) : NextResponse.json({ error: "PROJECT_NOT_FOUND" }, { status: 404 });
  } catch (cause) {
    if (cause instanceof SyntaxError) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    return NextResponse.json({ error: "PROJECT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  if (!accountStorageReady()) return NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 });
  try {
    const user = await getRequestUser(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const { id } = await context.params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return NextResponse.json({ error: "INVALID_PROJECT_ID" }, { status: 400 });
    const deleted = await deleteCloudProject(user.id, id);
    return deleted ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "PROJECT_NOT_FOUND" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "PROJECT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
