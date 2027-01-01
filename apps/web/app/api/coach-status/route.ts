import type { NextRequest } from "next/server";
import { coachStatus } from "@/lib/server/coach-status";
import { noWords } from "@/lib/server/help-door";

export function GET(request: NextRequest) {
  return coachStatus(request);
}

export const POST = noWords("No body is read.", GET);
