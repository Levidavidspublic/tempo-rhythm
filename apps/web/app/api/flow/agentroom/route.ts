import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENTROOM !== "1") return new Response(null, { status: 404 });
  const { answer } = await import("@/lib/server/ops/parts/agentroom");
  return answer(request);
}
