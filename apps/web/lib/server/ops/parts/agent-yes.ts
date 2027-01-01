import { z } from "zod";
import { conversationRoute } from "../../../ai/crisis";
import { findDanger } from "../../../ai/help-scan";
import { doseReply } from "../../../ai/dose";
import { fail } from "../../../insforge/flow/contract";
import { payment, type RequestCard } from "../../../parts/agent-yes/request";
import { agents } from "../agents";
import type { Input, Rpc } from "../connect";
import { type AreaHandler, flowSql } from "../flow/proposals";
import { answerChange, reviewedTools } from "../room-apps";
import { decideApproval, liveDeps } from "../rooms";

const command = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("list"), uid: z.uuid() }),
  z.strictObject({
    decision: z.enum(["yes", "no"]),
    uid: z.uuid(),
    kind: z.enum(["room", "app", "tool", "step", "handoff", "crew", "proposal"]),
    id: z.uuid(),
    stamp: z.string().regex(/^[0-9a-f]{64}$/),
    edit: z.string().max(200000).optional(),
  }),
]);

/** Use the normal delivery code. Only its decision goes through the locked
 * comparison, in the same transaction that consumes the original request. */
function guarded(db: Rpc, name: string, operation: string, decide: (args: Input) => Promise<Input>): Rpc {
  return (key, args) => key === name && args.op === operation ? decide(args.a as Input) : db(key, args);
}

export const agentYes: AreaHandler = async ({ u, input, db, request }) => {
  if (typeof input.edit === "string") {
    const danger = findDanger(input.edit);
    const help = danger ? doseReply("emergency", danger.words) : conversationRoute(input.edit, []).own;
    if (help) return { uid: u, help };
  }
  if (request?.headers.has("authorization")) return fail("forbidden");
  const parsed = command.safeParse(input);
  if (!parsed.success) return fail("validation");
  const { uid } = parsed.data;
  if (u !== uid) return fail("session");
  const crew = process.env.NEXT_PUBLIC_TEMPO_CREW === "1";
  const list = () => flowSql(db, "part_agent_yes", u, "list", { crew });
  const rooms = process.env.NEXT_PUBLIC_TEMPO_PART_ROOMS === "1" &&
    process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS === "1";
  async function inbox(answer?: { id: string; stamp: string; yes: boolean; edit?: string }) {
    if (!rooms) return fail("forbidden");
    const { handoffs } = await import("../agent-yes-inbox");
    const { accounts } = await import("./rooms");
    const book = await accounts(u, db);
    if (book?.plan !== 50) return fail("forbidden");
    return handoffs(async (_, expected, next_body) => {
      const row = await flowSql(db, "part_agent_yes", u, "inbox", { expected, next_body });
      return row as unknown as import("../../../parts/rooms/session").Snapshot;
    }, u, book, answer);
  }
  if (parsed.data.decision === "list") {
    const out = await list();
    if (out.access === false) return { uid, access: false, items: [] };
    if (out.access !== true || !Array.isArray(out.items)) return fail("unavailable");
    const items = out.items as RequestCard[];
    if (rooms) items.push(...await inbox());
    return { uid, access: true, items: items.sort((a, b) => Date.parse(a.since) - Date.parse(b.since)) };
  }
  const { id, kind, edit, stamp, decision } = parsed.data;
  const yes = decision === "yes";
  if (edit !== undefined && (!yes || !edit.trim())) return fail("validation");
  if (kind === "handoff") {
    await inbox({ id, stamp, yes, edit });
    return { uid, ok: true };
  }
  const decide = (extra: Input = {}) => flowSql(db, "part_agent_yes", u, decision, { id, kind, edit, stamp, crew, ...extra });
  if (kind === "crew" || kind === "step" || kind === "proposal") {
    if (kind === "crew" && !crew) return fail("forbidden");
    const result = await decide();
    if (!(result.ok || result.run || result.proposal)) return fail("unavailable");
    return { uid, ok: true };
  }

  // Never obtain an Executor session for a request this person cannot see.
  const current = await list();
  const card = (current.items as RequestCard[] | undefined)?.find(
    item => item.kind === kind && item.id === id && item.stamp === stamp
  );
  if (!current.access || !card) return fail("stale");
  if (yes && payment(card)) return fail("forbidden");
  if (kind === "app") {
    const tools = reviewedTools();
    const checked = guarded(db, "flow_rooms", "answer_change", () => decide({ reviewed: tools }));
    await answerChange({ u, db: checked, tools }, { id, digest: card.digest, yes });
  } else if (kind === "room") {
    const checked = guarded(db, "room", "decide", () => decide());
    const out = await decideApproval(u, { id, decision: yes ? "approved" : "declined" }, liveDeps(u, checked));
    if (!out.ok) return fail("stale");
    if (out.results.some(item => item.outcome === "failed")) return { uid, uncertain: true };
  } else {
    const checked = guarded(db, "connect_job", yes ? "claim" : "decline",
      args => decide({ connection: args.connection }));
    const out = await agents(u, {
      op: yes ? "run" : "decline", decision, id, task: card.task, version: card.version,
    }, checked);
    const jobs = out.jobs as Input[] | undefined;
    if (yes && jobs?.find(job => job.id === id)?.state !== "done") return { uid, uncertain: true };
  }
  return { uid, ok: true };
};
