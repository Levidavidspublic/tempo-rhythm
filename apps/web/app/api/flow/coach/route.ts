import type { NextRequest } from "next/server";
import { flowRoute } from "@/lib/server/ops/flow/proposals";
import { coach } from "@/lib/server/ops/flow/coach";

export async function POST(request: NextRequest) {
  return flowRoute(request, async call => {
    if (process.env.NEXT_PUBLIC_TEMPO_PART_SKILLS === "1" &&
        ["skills.read", "skills.save", "skills.review"].includes(call.op))
      return (await import("@/lib/server/ops/parts/skills")).personalSkills(call);
    return coach(call);
  });
}
