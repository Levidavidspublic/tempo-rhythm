import type { NextRequest } from "next/server";
import { aiKeysRoute } from "@/lib/server/ops/ai-keys";

export async function POST(request: NextRequest) {
  return aiKeysRoute(request);
}
