import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { capture } from "@/lib/server/ops/flow/capture";

export async function POST(request: NextRequest) {
  return flowRoute(request, capture);
}
