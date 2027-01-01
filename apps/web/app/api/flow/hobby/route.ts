import type { NextRequest } from "next/server";
import { takesWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_HOBBY !== "1") return new Response(null, { status: 404 });
  const started = Date.now();
  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { owner } = await import("@/lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const { hobby } = await import("@/lib/server/ops/parts/hobby");
  // Only a signed-in person. Never the agent account or a token.
  return flowRoute(request, (call) => hobby(call, started), undefined, (req) =>
    owner(req, false, async (r) => {
      if (r.headers.has("authorization")) return null;
      const identity = await readBetaIdentity(r);
      return isAgent(identity) ? null : identity;
    })
  );
}
export const POST = takesWords(answer);
