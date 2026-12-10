import { exportPlannerTemplateXlsx30 } from "@cbm/import-export";

export function GET() {
  const buffer = exportPlannerTemplateXlsx30();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="planner-30-template.xlsx"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
