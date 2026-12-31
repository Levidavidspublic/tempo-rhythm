import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_MEDTIMES !== "1") return new Response(null, { status: 404 });
  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { medtimes } = await import("@/lib/server/ops/parts/medtimes");
  return flowRoute(request, medtimes);
}
