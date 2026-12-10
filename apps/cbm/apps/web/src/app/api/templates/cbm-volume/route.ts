import { exportVolumeTemplateXlsx } from "@cbm/import-export";
import { NextResponse } from "next/server";

export async function GET() {
  const buf = exportVolumeTemplateXlsx();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="cbm-volume-template.xlsx"',
    },
  });
}