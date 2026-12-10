import { NextResponse } from "next/server";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.productId !== "string" || typeof body?.email !== "string") return NextResponse.json({ error: "INVALID_CHECKOUT_REQUEST" }, { status: 400 });
  const units = body.units === undefined ? 1 : body.units;
  if (!Number.isInteger(units) || units < 1 || units > 100) return NextResponse.json({ error: "INVALID_UNITS" }, { status: 400 });
  try {
    const response = await cloudApi("/v1/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: body.productId, email: body.email, units }) });
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "CHECKOUT_UNAVAILABLE" }, { status: 503 });
  }
}
