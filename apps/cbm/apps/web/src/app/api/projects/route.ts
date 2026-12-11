import { hasAllowedRequestOrigin } from "@/lib/request-origin";
import { NextResponse } from "next/server";
import { listCloudProjects, saveCloudProject } from "@/lib/account-store";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { parsePlannerSnapshot } from "@/lib/planner-snapshot";
import { getServerLimits } from "@/lib/server-limits";

export const runtime = "nodejs";
const MAX_PROJECT_BYTES = 2 * 1024 * 1024;

async function authorized(request: Request) {
  if (!accountStorageReady()) return { response: NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 }) };
  try {
    const user = await getRequestUser(request);
    return user ? { user } : { response: NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 }) };
  } catch {
    return { response: NextResponse.json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, { status: 503 }) };
  }
}

export async function GET(request: Request) {
  const auth = await authorized(request);
  if (auth.response) return auth.response;
  try {
    const projects = await listCloudProjects(auth.user.id);
    return NextResponse.json({ projects: projects.map(({ payload: _payload, ...project }) => project) });
  } catch {
    return NextResponse.json({ error: "PROJECT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!hasAllowedRequestOrigin(request)) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const auth = await authorized(request);
  if (auth.response) return auth.response;
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_PROJECT_BYTES + 4096) return NextResponse.json({ error: "PROJECT_TOO_LARGE" }, { status: 413 });
  try {
    const body = await request.json() as Record<string, unknown>;
    if (typeof body.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.id)) return NextResponse.json({ error: "INVALID_PROJECT_ID" }, { status: 400 });
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 120) return NextResponse.json({ error: "INVALID_PROJECT_NAME" }, { status: 400 });
    if (typeof body.updatedAt !== "number" || !Number.isSafeInteger(body.updatedAt) || body.updatedAt <= 0 || body.updatedAt > Date.now() + 86_400_000) return NextResponse.json({ error: "INVALID_PROJECT_VERSION" }, { status: 400 });
    if (typeof body.payload !== "string" || new TextEncoder().encode(body.payload).byteLength > Math.min(MAX_PROJECT_BYTES, getServerLimits().maxImportBytes)) return NextResponse.json({ error: "PROJECT_TOO_LARGE" }, { status: 413 });
    const snapshot = parsePlannerSnapshot(body.payload, getServerLimits().maxCargoLines);
    const tags = Array.isArray(body.tags) ? body.tags.filter((tag): tag is string => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 20) : [];
    const customer = typeof body.customer === "string" ? body.customer.trim().slice(0, 120) || undefined : undefined;
    const project = { id: body.id, name: body.name.trim(), tags, customer, updatedAt: body.updatedAt, payload: JSON.stringify(snapshot) };
    const saved = await saveCloudProject(auth.user.id, project);
    if (!saved) return NextResponse.json({ error: "PROJECT_VERSION_CONFLICT" }, { status: 409 });
    return NextResponse.json({ project: { ...project, payload: undefined } });
  } catch (cause) {
    if (cause instanceof Error && cause.message === "CLOUD_PROJECT_LIMIT") return NextResponse.json({ error: "CLOUD_PROJECT_LIMIT" }, { status: 403 });
    if (cause instanceof SyntaxError) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    return NextResponse.json({ error: "PROJECT_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
