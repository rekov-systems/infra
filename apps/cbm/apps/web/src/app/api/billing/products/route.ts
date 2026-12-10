import { NextResponse } from "next/server";
import { cloudApi } from "@/lib/cloud-api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const response = await cloudApi("/v1/products");
    return new Response(await response.text(), { status: response.status, headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
  } catch {
    return NextResponse.json({ error: "PRODUCTS_UNAVAILABLE" }, { status: 503 });
  }
}
