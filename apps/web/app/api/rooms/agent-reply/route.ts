import type { NextRequest } from "next/server";
import { agentReplyRoute } from "@/lib/server/ops/rooms";
import { noWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  return agentReplyRoute(request);
}
export const POST = noWords("A signed answer of an agent.", answer);
