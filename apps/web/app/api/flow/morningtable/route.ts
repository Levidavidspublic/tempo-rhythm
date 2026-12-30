import type { NextRequest } from "next/server";
import type { Deck } from "@/lib/parts/morningtable/plan";

export async function POST(request: NextRequest) {
  if (
    process.env.NEXT_PUBLIC_TEMPO_PART_MORNINGTABLE !== "1" ||
    process.env.NEXT_PUBLIC_TEMPO_PART_TABLETALK !== "1"
  )
    return new Response(null, { status: 404 });
  const characters: Deck = [];
  const { morningTable } = await import("@/lib/server/ops/parts/morningtable");
  return morningTable(request, characters);
}
