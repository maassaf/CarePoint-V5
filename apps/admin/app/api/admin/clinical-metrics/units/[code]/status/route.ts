import { NextRequest } from "next/server";
import { forwardAdminJson } from "@/lib/admin-api";

export async function PATCH(request: NextRequest, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const body = await request.json();
  return forwardAdminJson(request, `/admin/clinical-metrics/units/${encodeURIComponent(code)}/status`, {
    method: "PATCH",
    body,
    requireSameOrigin: true,
  });
}
