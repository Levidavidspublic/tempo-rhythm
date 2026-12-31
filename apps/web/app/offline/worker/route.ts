import type { NextRequest } from "next/server";

export async function GET() {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_OFFLINE !== "1")
    return new Response(null, { status: 404 });
  const { worker } = await import("../../../lib/parts/offline/shell");
  return new Response(worker, {
    headers: {
      "content-type": "text/javascript",
      "service-worker-allowed": "/offline",
      "cache-control": "no-store",
    },
  });
}

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_OFFLINE !== "1")
    return new Response(null, { status: 404 });
  const { offline } = await import("../../../lib/server/ops/parts/offline");
  const { flowRoute } = await import("../../../lib/server/ops/flow/proposals");
  return flowRoute(request, offline);
}
