import type { NextRequest } from "next/server";
import { sourcesLinkRoute } from "@/lib/server/ops/source-links";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return sourcesLinkRoute(request);
}
