import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_SEARCH !== "1") return new Response(null, { status: 404 });
  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { search } = await import("@/lib/server/ops/parts/search");
  return flowRoute(request, search);
}
