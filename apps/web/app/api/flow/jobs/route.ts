import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { jobs } from "@/lib/server/ops/flow/jobs";

export async function POST(request: NextRequest) {
  return flowRoute(request, jobs);
}
