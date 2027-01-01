import type { NextRequest } from "next/server";
import { conversationRoute, crisis } from "@/lib/ai/crisis";
import { doseReply } from "@/lib/ai/dose";
import { failureCodes, reason, type FailureCode } from "@/lib/insforge/flow/contract";
import { readWords, takesWords } from "@/lib/server/help-door";
import { owner, reply, rpc } from "@/lib/server/ops/connect";
import { sendtask } from "@/lib/server/ops/parts/sendtask";
import { flowSql } from "@/lib/server/ops/flow/proposals";

function helpOf(value: unknown): string | null {
  if (typeof value === "string" && value) {
    if (crisis(value)) return doseReply("emergency", value);
    return conversationRoute(value, []).own ?? null;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) {
      const help = helpOf(item);
      if (help) return help;
    }
  }
  return null;
}

async function answer(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_SENDTASK !== "1") return new Response(null, { status: 404 });
  if (
    request.headers.get("x-tempo-session") !== "1" ||
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "forbidden" }, 403);
  try {
    const u = await owner(request);
    if (!u) return reply({ error: "session" }, 403);
    const raw = await readWords(request, 64 * 1024);
    if (raw === null) return reply({ error: "validation" }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ error: "validation" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "validation" }, 400);
    const help = helpOf(body);
    if (help) return reply({ help });
    const { op, ...input } = body as Record<string, unknown>;
    if (typeof op !== "string") return reply({ error: "validation" }, 400);
    if (op.startsWith("proposals.")) {
      const decision = op.slice("proposals.".length);
      if (!["list", "accept", "reject", "undo"].includes(decision)) return reply({ error: "validation" }, 400);
      return reply(await flowSql(rpc, "flow_proposal", u, decision, input));
    }
    return reply(await sendtask({ u, op, input, db: rpc, request }));
  } catch (error) {
    const code = reason(error);
    const status: Partial<Record<FailureCode, number>> = {
      validation: 400, session: 403, approval: 403, forbidden: 403, missing: 404, conflict: 409, stale: 409,
    };
    return reply({ error: failureCodes.includes(code) ? code : "unavailable" }, status[code] ?? 503);
  }
}

/** A refusal never hides the help numbers. */
export const POST = takesWords(answer);
