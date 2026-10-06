import { NextRequest } from "next/server";
import { forwardAdminJson } from "@/lib/admin-api";

export async function PATCH(request: NextRequest, context: { params: Promise<{ metricId: string }> }) {
  const { metricId } = await context.params;
  const body = await request.json();
  return forwardAdminJson(request, `/admin/clinical-metrics/${encodeURIComponent(metricId)}/status`, {
    method: "PATCH",
    body,
    requireSameOrigin: true,
  });
}
