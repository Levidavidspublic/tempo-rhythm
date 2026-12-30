import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { pages } from "@/lib/server/ops/flow/pages";

export async function POST(request: NextRequest) {
  return flowRoute(request, async call => {
    if (!call.op.startsWith("journal.")) return pages(call);
    if (process.env.NEXT_PUBLIC_TEMPO_PART_JOURNAL !== "1") throw { code: "missing" };
    return (await import("@/lib/server/ops/parts/journal")).journal(call);
  });
}
