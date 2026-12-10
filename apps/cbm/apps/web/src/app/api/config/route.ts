import { NextResponse } from "next/server";
import { getServerLimits } from "@/lib/server-limits";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getServerLimits(), { headers: { "Cache-Control": "no-store" } });
}
