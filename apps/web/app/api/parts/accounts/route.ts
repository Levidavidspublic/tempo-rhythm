import type { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS !== "1") return new Response(null, { status: 404 });
  return (await import("@/lib/server/ops/parts/accounts")).accountsRoute(request);
}
