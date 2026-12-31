import type { NextRequest } from "next/server";
import { GONE_HEADER } from "@/lib/access/client";
import { goneRoute } from "@/lib/access/delete";
import { connect, owner, reply, rpc } from "@/lib/server/ops/connect";
import { enabled } from "@/lib/server/ops/crew";
import { readWords, takesWords } from "@/lib/server/help-door";
import { z } from "zod";

const journal = z.strictObject({
  op: z.literal("crew"),
  command: z.union([
    z.strictObject({
      op: z.literal("list"),
      before: z.uuid().optional(),
      permissionBefore: z.string().regex(/^[1-9][0-9]{0,17}$/).optional(),
      project: z.string().min(1).max(100).optional(),
      phase: z.enum(["review", "working", "waiting", "return", "completed", "failed", "canceled"]).optional(),
    }),
    z.strictObject({ op: z.literal("member"), id: z.uuid(), to: z.uuid(), revision: z.uuid(), adding: z.boolean() }),
    z.strictObject({ op: z.literal("limit"), id: z.uuid(), to: z.uuid(), previous: z.uuid().nullable() }),
    z.strictObject({ op: z.literal("restrict"), id: z.uuid() }),
  ]),
});

async function history(request: NextRequest) {
  if (!enabled()) return reply({}, 404);
  const h = request.headers;
  if (
    h.has("authorization") ||
    h.get("x-tempo-session") !== "1" ||
    (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin") ||
    h.get("content-type") !== "application/json"
  ) return reply({}, 403);
  try {
    const u = await owner(request);
    if (!u) return reply({}, 403);
    const raw = await readWords(request, 1024);
    if (raw === null) return reply({}, 413);
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return reply({}, 400);
    }
    const a = journal.safeParse(value).data?.command;
    if (!a) return reply({}, 400);
    const out = a.op === "member"
      ? await rpc("crew_member", { u, sender_id: a.id, destination: a.to, expected: a.revision, adding: a.adding })
      : a.op === "limit"
        ? await rpc("crew_limit", { u, sender_id: a.id, destination: a.to, previous_id: a.previous })
        : a.op === "restrict"
          ? await rpc("crew_history", { u, before_id: null, restrict_id: a.id })
          : await rpc("crew_journal", {
              u, before_id: a.before ?? null, project_name: a.project ?? null, phase: a.phase ?? null,
              permission_before: a.permissionBefore ?? null,
            });
    return reply(out, typeof out.status === "number" ? out.status : 200);
  } catch {
    return reply({}, 503);
  }
}

async function answer(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  // Was this account deleted? Whoever asks has no session any more, and this is an address the proxy opens without one.
  if (action === "tokens" && request.headers.has(GONE_HEADER)) return goneRoute(request);
  if (action === "agents" && request.headers.get("x-tempo-journal") === "1")
    return history(request);
  return connect(request, action);
}
export const POST = takesWords(answer);
