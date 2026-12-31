import type { NextRequest } from "next/server";
import { takesWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_START !== "1") return new Response(null, { status: 404 });

  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { owner, reply } = await import("@/lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const { reason } = await import("@/lib/insforge/flow/contract");
  const { start } = await import("@/lib/server/ops/parts/start");

  let conflict: Response | undefined;
  const response = await flowRoute(
    request,
    async (call) => {
      try {
        return await start(call);
      } catch (error) {
        if (reason(error) !== "stale") throw error;
        // Keep the client's draft in conflict mode even when we can return the latest sheet.
        const current = await start({ ...call, op: "read" });
        conflict = reply({ ...(current as object), error: "stale" }, 409);
        throw error;
      }
    },
    undefined,
    (req) =>
      owner(req, false, async (r) => {
        if (r.headers.has("authorization")) return null;
        const identity = await readBetaIdentity(r);
        return isAgent(identity) ? null : identity;
      })
  );
  return conflict ?? response;
}

// The latest copy after a conflict leaves beside flowRoute, so the door stands here.
export const POST = takesWords(answer);
