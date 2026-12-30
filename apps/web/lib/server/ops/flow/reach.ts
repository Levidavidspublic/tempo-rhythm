// Operations of the reach area (docs/contracts/tempo-wave.md section 6): how the coach speaks first.
// The rules live in SQL: insforge/migrations/20261223150100_reach-functions.sql.
import "../../../ai/fakes/reach";
import { validSettings, type Settings } from "../../../quiet";
import { presentZone } from "../../../ai/now";
import { fail } from "../../../insforge/flow/contract";
import { pushService, pushTo, vapid } from "../../../reach/push";
import type { PushTarget, ReachItem } from "../../../reach/types";
import { type Input, type Rpc, rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

/** A browser may still report an old name of its zone. What is no zone stays as it is, and SQL decides. */
function presentNames(op: string, input: Input): Input {
  if (op === "seen") return { ...input, timeZone: presentZone(input.timeZone) ?? input.timeZone };
  const change = input.change as Input | null | undefined;
  if (op !== "settings" || !change || typeof change !== "object" || !("timezone" in change)) return input;
  return { ...input, change: { ...change, timezone: presentZone(change.timezone) ?? change.timezone } };
}

export const reach: AreaHandler = async ({ u, op, input, db }) => {
  if (op === "quiet_read" || op === "quiet_save" || op === "quiet_summary") {
    if (input.owner !== u) return fail("forbidden");
    if (op === "quiet_summary" && (!Number.isSafeInteger(input.start) || !Number.isSafeInteger(input.end)))
      return fail("validation");
    if (op === "quiet_save" && !validSettings(input.settings as Settings)) return fail("validation");
    return flowSql(db, "flow_quiet", u, op, input);
  }
  if (op === "subscribe" && !pushService(input.endpoint)) fail("validation");
  const out = await flowSql(db, "flow_reach", u, op, presentNames(op, input));
  if (op !== "settings") return out;
  return { ...out, settings: { ...(out.settings as object), pushKey: vapid()?.publicKey ?? null } };
};

/** Stands for the server itself. No account has this id, so no signed-in person can ask for its work. */
export const SERVER = "00000000-0000-0000-0000-000000000000";
async function work(db: Rpc, op: "tick" | "job" | "gone", a: Record<string, unknown>) {
  const out = await db("flow_reach", { u: SERVER, op, a });
  if ("error" in out) throw Error(`reach ${op}`);
  return out;
}

/**
 * Called by POST /api/flow/tick, about once a minute. Running twice for one moment changes nothing:
 * SQL saves a message as sent before it is handed over here, so a crash loses a browser message and never doubles it.
 */
export async function reachTick(now: number, db: Rpc = rpc, push = pushTo): Promise<{ receiptMissing: true } | void> {
  // A server with no database at all has nobody to write to. With only half of the settings it must fail aloud.
  if (db === rpc && !process.env.NEXT_PUBLIC_INSFORGE_URL && !process.env.INSFORGE_API_KEY) return;
  const out = await work(db, "tick", { now });
  const sent = out.sent as (ReachItem & { subscriptions: PushTarget[] })[];
  const gone: string[] = [];
  let receiptMissing = false;
  await Promise.all(
    sent.filter(item => String(item.state) !== "waiting").flatMap((item) =>
      item.subscriptions.map(async (target) => {
        const result = await push(target, item);
        if (result === "gone") gone.push(target.id);
        if (result === "sent") {
          try {
            const receipt = await db("coach_receipt", { kind: "push", ref: target.id });
            if ("error" in receipt) throw Error();
          } catch {
            console.warn("coach_receipt push failed");
            receiptMissing = true;
          }
        }
      })
    )
  );
  if (gone.length) await work(db, "gone", { ids: gone });
  // Everyone else got their messages. The tick still says that something is wrong.
  if (out.failed) throw Error("reach tick");
  if (receiptMissing) return { receiptMissing: true };
}

/**
 * For the jobs area: a job is done, or needs a yes. The coach says it at the next fitting moment.
 * `key` names the moment, for example `<run id>:done`. The same key is never said twice.
 */
export async function announceJob(
  db: Rpc,
  u: string,
  job: { key: string; body: string; targetId?: string | null }
): Promise<{ queued: boolean }> {
  const out = await work(db, "job", { userId: u, key: job.key, body: job.body, targetId: job.targetId ?? null });
  return { queued: out.queued === true };
}
