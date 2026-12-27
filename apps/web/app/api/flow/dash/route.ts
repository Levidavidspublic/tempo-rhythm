import type { NextRequest } from "next/server";
import { dash } from "@/lib/server/ops/flow/dash";
import { flowRoute } from "@/lib/server/ops/flow/proposals";

export async function POST(request: NextRequest) {
  return flowRoute(request, dash);
}
