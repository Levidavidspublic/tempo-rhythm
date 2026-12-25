import type { NextRequest } from "next/server";
import { habits } from "@/lib/server/ops/flow/habits";
import { flowRoute } from "@/lib/server/ops/flow/proposals";

export async function POST(request: NextRequest) {
  return flowRoute(request, habits);
}
