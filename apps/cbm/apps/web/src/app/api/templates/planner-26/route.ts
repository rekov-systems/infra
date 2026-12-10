import { exportPlannerTemplateXlsx26 } from "@cbm/import-export";
import { NextResponse } from "next/server";

export async function GET() {
  const buf = exportPlannerTemplateXlsx26();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="planner-26-template.xlsx"',
    },
  });
}