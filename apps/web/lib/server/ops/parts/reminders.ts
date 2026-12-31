import type { NextRequest } from "next/server";
import { concern } from "../../../ai/crisis";
import { saysMedicine } from "../../../ai/dose";
import { fail } from "../../../insforge/flow/contract";
import { letter, previewMail, type Mail } from "../../../parts/reminders/mail";
import { pushTo } from "../../../reach/push";
import type { PushTarget } from "../../../reach/types";
import { rpc, type Rpc } from "../connect";
import { flowRoute, flowSql, type AreaHandler } from "../flow/proposals";
import { SERVER } from "../flow/reach";

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export const reminders: AreaHandler = async ({ u, db, op, input }) => {
  if (u === SERVER || !["list", "add", "later", "done", "undo"].includes(op)) fail("validation");
  if (op === "add") {
    const { step, due, channel, follow } = input;
    if (typeof step !== "string" || !step.trim() || step.length > 240) return fail("validation");
    const risk = concern(step);
    if (risk === "clear" || (risk && input.dismissed !== true)) return { help: true };
    if (saysMedicine(step)) return { medicine: true };
    if (typeof due !== "number" || !Number.isSafeInteger(due) || due > 8640000000000000 ||
      !["app", "push", "mail"].includes(String(channel)) ||
      !["once", "small", "tonight", "stop"].includes(String(follow))) fail("validation");
  } else if (op !== "list" && !uuid.test(String(input.id))) fail("validation");
  if (op === "later" && !["ten", "hour", "tomorrow"].includes(String(input.delay))) fail("validation");
  return flowSql(db, "flow_reminders", u, op, input);
};

export function post(request: NextRequest) {
  return flowRoute(request, reminders);
}

export async function stop(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("stop");
  if (!token || !uuid.test(token)) return new Response(null, { status: 404 });
  await flowSql(rpc, "flow_reminders", SERVER, "stop", { token });
  return new Response("If this link was active, reminder emails are now off.", {
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}

type Batch = {
  id: string;
  targets: PushTarget[];
  phone: boolean;
  mail: boolean;
  to: string | null;
  token: string | null;
};

export async function reminderTick(now: number, db: Rpc = rpc, mail: Mail = previewMail, push = pushTo,
  origin = process.env.TEMPO_REMINDERS_ORIGIN) {
  const { work } = await flowSql(db, "flow_reminders", SERVER, "tick", { now });
  await Promise.all((work as Batch[]).map(async (batch) => {
    const { id, targets, to, token } = batch;
    const results = await Promise.all(targets.map(target => push(target, { id, kind: "start" })));
    const phone = !batch.phone ? null : results.includes("sent") ? "accepted" : "failed";
    let email: string | null = batch.mail ? "unavailable" : null;
    if (batch.mail && to && token && origin) {
      try {
        email = await mail.send(letter(to, origin, token));
      } catch {
        email = "failed";
      }
    }
    await flowSql(db, "flow_reminders", SERVER, "receipt", { id, phone, mail: email });
    const ids = targets.filter((_, i) => results[i] === "gone").map(target => target.id);
    if (ids.length) await flowSql(db, "flow_reach", SERVER, "gone", { ids });
  }));
}
