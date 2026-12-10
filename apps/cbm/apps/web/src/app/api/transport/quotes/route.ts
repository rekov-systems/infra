import { NextResponse } from "next/server";
import { deleteFreightQuote, listFreightQuotes, saveFreightQuote } from "@/lib/account-store";
import { accountStorageReady, getRequestUser } from "@/lib/account-session";
import { parseSavedFreightQuotes, type SavedFreightQuote } from "@/lib/freight-quotes";

export const runtime = "nodejs";

async function userFor(request: Request) {
  if (!accountStorageReady()) return null;
  return getRequestUser(request);
}

export async function GET(request: Request) {
  try {
    const user = await userFor(request);
    if (!user) return NextResponse.json({ quotes: [], authenticated: false });
    return NextResponse.json({ quotes: await listFreightQuotes(user.id), authenticated: true });
  } catch {
    return NextResponse.json({ error: "QUOTE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await userFor(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const body: unknown = await request.json();
    const candidate = body && typeof body === "object" ? (body as { quote?: unknown }).quote ?? null : null;
    const serialized = JSON.stringify(candidate);
    if (serialized.length > 200_000) return NextResponse.json({ error: "QUOTE_TOO_LARGE" }, { status: 413 });
    const [quote] = parseSavedFreightQuotes(JSON.stringify([candidate]));
    if (!quote || !/^[A-Za-z0-9_-]{1,128}$/.test(quote.id) || quote.name.length > 120 || !/^[A-Z]{3}$/.test(quote.currency) || quote.amount < 0) return NextResponse.json({ error: "INVALID_QUOTE" }, { status: 400 });
    await saveFreightQuote(user.id, quote as SavedFreightQuote);
    return NextResponse.json({ quote });
  } catch {
    return NextResponse.json({ error: "QUOTE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  try {
    const user = await userFor(request);
    if (!user) return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) return NextResponse.json({ error: "INVALID_QUOTE_ID" }, { status: 400 });
    const deleted = await deleteFreightQuote(user.id, id);
    return deleted ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "QUOTE_NOT_FOUND" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "QUOTE_STORAGE_UNAVAILABLE" }, { status: 503 });
  }
}
