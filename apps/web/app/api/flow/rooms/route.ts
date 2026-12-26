import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { rooms } from "@/lib/server/ops/flow/rooms";

export async function POST(request: NextRequest) {
  return flowRoute(request, rooms);
}
