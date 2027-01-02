import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { pages } from "@/lib/server/ops/flow/pages";

export async function POST(request: NextRequest) {
  return flowRoute(request, pages);
}
