import type { NextRequest } from "next/server";
import { dashboards } from "@/lib/server/ops/flow/dashboards";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
export function POST(request: NextRequest) {
  return flowRoute(request, dashboards);
}
