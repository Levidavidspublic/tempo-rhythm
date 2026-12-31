import type { NextRequest } from "next/server";
import { takesWords } from "@/lib/server/help-door";

// Both preference routes use this adapter. Load only the requested, enabled operation.
async function answer(request: NextRequest) {
  const path = new URL(request.url).pathname;
  const operation =
    path === "/api/flow/looks" && process.env.NEXT_PUBLIC_TEMPO_PART_LOOKS === "1"
      ? (await import("@/lib/server/ops/parts/looks")).looks
      : path === "/api/flow/controls" && process.env.NEXT_PUBLIC_TEMPO_PART_CONTROLS === "1"
        ? (await import("@/lib/server/ops/parts/controls")).controls
        : null;
  if (!operation) return new Response(null, { status: 404 });

  const { flowRoute } = await import("@/lib/server/ops/flow/proposals");
  const { owner, reply, rpc } = await import("@/lib/server/ops/connect");
  const { isAgent, readBetaIdentity } = await import("@/lib/access/session");
  const { fail, reason } = await import("@/lib/insforge/flow/contract");

  let conflict: { error: string; current: unknown } | undefined;
  const response = await flowRoute(
    request,
    async (call) => {
      const { op, input } = call;
      if (path === "/api/flow/controls") {
        const fields = op === "save" ? ["version", "values"] : op === "example" ? ["feature"] : [];
        if (Object.keys(input).some((key) => !fields.includes(key))) return fail("validation");
        // Multi-select values can otherwise repeat a valid choice without bound.
        if (op === "save" && input.values && typeof input.values === "object") {
          const { choices, rowFor } = await import("@/lib/parts/controls/table");
          for (const [id, value] of Object.entries(input.values)) {
            if (id.endsWith("-READ") && typeof value === "string" &&
                value.length > choices(rowFor(id)).join("|").length)
              return fail("validation");
          }
        }
      }
      const args = { ...call, db: rpc };
      try {
        return await operation(args);
      } catch (error) {
        const code = reason(error);
        if (op === "save" && (code === "conflict" || code === "stale")) {
          const current = await operation({ ...args, op: "read", input: {} });
          conflict = { error: code, current };
        }
        throw error;
      }
    },
    // Flow's shared proposal decisions do not belong to preference endpoints.
    async () => fail("validation"),
    (req) =>
      owner(req, false, async () => {
        if (req.headers.has("authorization")) return null;
        const identity = await readBetaIdentity(req);
        return isAgent(identity) ? null : identity;
      })
  );
  return conflict ? reply(conflict, 409) : response;
}

// The latest copy after a conflict leaves beside flowRoute, so the door stands here.
export const POST = takesWords(answer);
