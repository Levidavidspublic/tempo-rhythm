import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { reach } from "@/lib/server/ops/flow/reach";

export async function POST(request: NextRequest) {
  return flowRoute(request, reach);
}
