import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { keys } from "@/lib/server/ops/flow/keys";

export async function POST(request: NextRequest) {
  return flowRoute(request, keys);
}
