import type { NextRequest } from "next/server";
import { coachRoute } from "@/lib/server/coach-turn";

export async function POST(request: NextRequest) {
  return coachRoute(request);
}
