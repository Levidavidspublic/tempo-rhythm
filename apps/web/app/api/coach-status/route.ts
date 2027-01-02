import type { NextRequest } from "next/server";
import { coachStatus } from "@/lib/server/coach-status";

export function GET(request: NextRequest) {
  return coachStatus(request);
}

export const POST = GET;
