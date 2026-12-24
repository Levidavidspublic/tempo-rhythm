import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { guide } from "@/lib/server/ops/flow/guide";

export async function POST(request: NextRequest) {
  return flowRoute(request, guide);
}
