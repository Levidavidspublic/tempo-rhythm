import { z } from "zod";
import { concern } from "../../../ai/crisis";
import { doseTalk } from "../../../ai/dose";
import { fail } from "../../../insforge/flow/contract";
import { pushTo } from "../../../reach/push";
import type { PushTarget } from "../../../reach/types";
import type { Rpc } from "../connect";
import { type AreaHandler, flowSql } from "../flow/proposals";
import { SERVER } from "../flow/reach";

const key = { id: z.uuid(), revision: z.number().int().positive() };
const occurrence = { ...key, day: z.iso.date() };
const commands = z.discriminatedUnion("op", [
  z.strictObject({ op: z.enum(["today", "history"]) }),
  z.strictObject({
    op: z.literal("add"),
    name: z
      .string()
      .max(100)
      .refine((s) => !!s.trim() && !/[\p{Cc}\p{Bidi_Control}]/u.test(s)),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    zone: z.string().min(1).max(80),
    dismissed: z.boolean().optional(),
    background: z.boolean().optional(),
  }),
  z.strictObject({ op: z.enum(["pause", "resume"]), ...key }),
  z.strictObject({ op: z.literal("claim"), ...occurrence }),
  z.strictObject({
    op: z.literal("mark"),
    ...occurrence,
    state: z.enum(["taken", "later", "skipped", "unsure"]),
  }),
]);

export const medtimes: AreaHandler = async ({ u, op, input, db }) => {
  const { account, ...args } = input;
  if (account !== u) return fail("session");
  const cmd = commands.safeParse({ ...args, op }).data;
  if (!cmd) return fail("validation");
  if (cmd.op === "add") {
    const risk = concern(cmd.name);
    if (doseTalk(cmd.name) === "dose" || risk === "clear" || (risk && !cmd.dismissed))
      return fail("validation");
  }
  return flowSql(db, "flow_medtimes", u, op, cmd);
};

/**
 * One notice per claim. Reach sends its neutral message, never a schedule. Only a browser that says it is gone
 * passes the notice on to the next one and leaves the list. After "failed" it may still arrive, so nobody else gets it.
 */
export async function medicineTick(db: Rpc, push = pushTo) {
  const { sent } = await db("medtimes_tick", {});
  const deliveries = sent as { id: string; target: PushTarget; others?: PushTarget[] }[];
  const gone = new Set<string>();
  const results = await Promise.all(
    deliveries.map(async ({ id, target, others = [] }) => {
      for (const browser of [target, ...others]) {
        const result = await push(browser, { id, kind: "start" });
        if (result !== "gone") return result === "sent";
        gone.add(browser.id);
      }
      return false;
    })
  );
  if (gone.size) await flowSql(db, "flow_reach", SERVER, "gone", { ids: [...gone] });
  return results.every(Boolean);
}
