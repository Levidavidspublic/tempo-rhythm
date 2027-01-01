import type { NextRequest } from "next/server";
import { takesWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_AGENTTALK !== "1") return new Response(null, { status: 404 });
  const { handle } = await import("@/lib/server/ops/parts/agenttalk");
  return handle(request);
}

/** A refusal never hides the help numbers. */
export const POST = takesWords(answer);
