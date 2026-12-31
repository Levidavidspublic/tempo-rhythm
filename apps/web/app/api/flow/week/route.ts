import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { week } from "@/lib/server/ops/flow/week";

export async function POST(request: NextRequest) {
  return flowRoute(request, week);
}
