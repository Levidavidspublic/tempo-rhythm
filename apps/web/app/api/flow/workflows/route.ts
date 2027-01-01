import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_WORKFLOWS !== "1") return new Response(null, { status: 404 });
  const { handle } = await import("@/lib/server/ops/parts/workflows");
  return handle(request);
}
