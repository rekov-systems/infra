import { exportPlannerTemplateXlsx33 } from "@cbm/import-export";

export function GET() {
  const buffer = exportPlannerTemplateXlsx33();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="planner-33-template.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
