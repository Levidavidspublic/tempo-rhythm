import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { updates } from "@/lib/server/ops/flow/updates";

export async function POST(request: NextRequest) {
  return flowRoute(request, updates);
}
