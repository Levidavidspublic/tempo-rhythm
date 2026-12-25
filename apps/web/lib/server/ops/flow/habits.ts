import { headers } from "next/headers";
import { fail } from "../../../insforge/flow/contract";
import { rpc } from "../connect";
import { type AreaHandler, flowSql } from "./proposals";

export const habits: AreaHandler = async ({ u, op, input, db }) => {
  const { u: _owner, userId: _user, browserZone: _zone, ...args } = input;
  const browserZone = db === rpc ? (await headers()).get("x-tempo-zone") : null;
  if (browserZone) args.browserZone = browserZone;
  const call = () => flowSql(db, "flow_habits", u, op, args);
  if (op !== "list" && !(["create", "edit"].includes(op) && args.blockId)) return call();

  const data = op === "list" ? await call() : await flowSql(db, "flow_habits", u, "list", { browserZone });
  const { plan, blocks } = await flowSql(db, "flow_today", u, "open_day", {
    date: data.day, browserZone,
  }) as { plan: { mood: number | null }, blocks: { id: string; title: string; status: string }[] };
  const choices = blocks.filter(b => b.status !== "skipped").map(({ id, title }) => ({ id, title }));
  if (op === "list") return { ...data, mood: plan.mood, blocks: choices };
  const block = choices.find(b => b.id === args.blockId);
  if (!block || block.title !== args.after) fail("stale");
  return call();
};
