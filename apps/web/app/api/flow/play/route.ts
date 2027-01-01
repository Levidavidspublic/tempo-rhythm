import type { NextRequest } from "next/server";
import type { Command, Snapshot } from "@/lib/parts/play/book";
import { takesWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_PLAY !== "1") return new Response(null, { status: 404 });

  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { owner, reply } = await import("@/lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const { reason } = await import("@/lib/insforge/flow/contract");
  const { play } = await import("@/lib/server/ops/parts/play");

  let conflict: Response | undefined;
  const response = await flowRoute(
    request,
    async (call) => {
      const read = () =>
        play({ ...call, op: "read", input: { expectedUser: call.u } }) as Promise<Snapshot>;
      try {
        return await play({
          ...call,
          async db(name, args) {
            // play has validated the command and owner. SQL still compares versions atomically.
            const cmd = args.a as Command;
            if (cmd.op !== "save") return call.db(name, args);
            const current = await read();
            if (current.version !== cmd.version) return { error: "stale" };
            if (!cmd.data.settings.on) {
              if (!current.data.settings.on) return current;
              // Record only the choice. Keep prior words and discard any incoming activity.
              cmd.data = { ...current.data, settings: { ...current.data.settings, on: false } };
            } else if (!current.data.settings.on) {
              cmd.data.stamps = current.data.stamps;
            }
            return call.db(name, args);
          },
        });
      } catch (error) {
        if (reason(error) !== "stale") throw error;
        conflict = reply({ ...(await read()), error: "stale" }, 409);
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
