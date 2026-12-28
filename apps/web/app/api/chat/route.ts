import type { NextRequest } from "next/server";
import { chatRoute } from "@/lib/server/ops/chat";

export async function POST(request: NextRequest) {
  return chatRoute(request);
}
