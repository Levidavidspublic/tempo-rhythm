import type { NextRequest } from "next/server";
import { noWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PLANS !== "1") return new Response(null, { status: 404 });
  const { plans } = await import("@/lib/server/ops/parts/plans");
  return plans(request);
}
export const POST = noWords("A choice of plan by its name, or a signed notice from the payment service.", answer);
