import type { NextRequest } from "next/server";
import { agentReplyRoute } from "@/lib/server/ops/rooms";

export async function POST(request: NextRequest) {
  return agentReplyRoute(request);
}
