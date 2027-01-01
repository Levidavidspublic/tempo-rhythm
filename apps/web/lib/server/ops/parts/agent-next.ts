import type { NextRequest } from "next/server";
import { fail } from "../../../insforge/flow/contract";
import { rpc, type Rpc } from "../connect";
import { flowRoute, flowSql, type AreaHandler } from "../flow/proposals";
import { SERVER } from "../flow/reach";

const key = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 200;

/** What waits for the person from their agents. Nothing here answers, starts or sends anything. */
export const agentnext: AreaHandler = async ({ db, u, op, input }) => {
  if (u === SERVER || !["read", "later", "seen", "undo", "day"].includes(op)) return fail("validation");
  if (op === "read") return flowSql(db, "agent_next", u, op, {});
  if (op === "day") return Number.isSafeInteger(input.cut) ? flowSql(db, "agent_next", u, op, { cut: input.cut }) : fail("validation");
  return key(input.key) ? flowSql(db, "agent_next", u, op, { key: input.key }) : fail("validation");
};

export const post = (request: NextRequest) => flowRoute(request, agentnext);

/** Once a minute. It only puts one line in the coach's list. The coach decides when, and if, it goes out. */
export async function nextTick(now: number, db: Rpc = rpc) {
  const out = await db("agent_next", { u: SERVER, op: "tick", a: { now } });
  if ("error" in out || out.failed) throw Error("agent next tick");
}
