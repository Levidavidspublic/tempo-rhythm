import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { today } from "@/lib/server/ops/flow/today";

export async function POST(request: NextRequest) {
  return flowRoute(request, today);
}
