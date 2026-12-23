import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { coach } from "@/lib/server/ops/flow/coach";

export async function POST(request: NextRequest) {
  return flowRoute(request, coach);
}
