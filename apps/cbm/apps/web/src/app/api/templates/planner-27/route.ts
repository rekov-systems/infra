import { exportPlannerTemplateXlsx27 } from "@cbm/import-export";

export function GET() {
  const buffer = exportPlannerTemplateXlsx27();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="planner-27-template.xlsx"',
      "Cache-Control": "public, max-age=86400",
    },
  });
}
