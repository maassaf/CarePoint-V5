import { NextRequest } from "next/server";
import { forwardAdminJson } from "@/lib/admin-api";

/** Same authenticated, no-store admin proxy as the finance workspace. */
export async function GET(request: NextRequest) {
  return forwardAdminJson(request, "/admin/finance/refund-reconciliation");
}
