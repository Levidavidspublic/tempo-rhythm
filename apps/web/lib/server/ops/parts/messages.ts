import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { fail, validId } from "../../../insforge/flow/contract";
import { channels, type Channel, type Letter } from "../../../parts/messages/contract";
import { adapter } from "../../../parts/messages/adapters";
import { digest, help, receive } from "../../../parts/messages/delivery";
import { readBodyLimited } from "../../read-body";
import { reply, rpc, type Rpc } from "../connect";
import { flowRoute, flowSql, type AreaHandler } from "../flow/proposals";
import { SERVER } from "../flow/reach";

const isChannel = (x: unknown): x is Channel => x === "mail" || x === "telegram";
export const settings: AreaHandler = async ({ u, op, input, db }) => {
  if (input.owner !== u) fail("forbidden");
  const { channel, morning, reminders, expected, id, history, offset } = input;
  const data = { history: history === true, offset: typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0 ? offset : 0 };
  const addresses = Object.fromEntries(channels.map(c => [c, adapter(c)?.address]));
  let code: string | undefined;
  if (op === "archive" || op === "restore") {
    if (typeof id !== "string" || !validId(id)) fail("validation");
    Object.assign(data, { id });
  } else if (op !== "list") {
    if (!isChannel(channel)) fail("validation");
    if (op === "issue") {
      if (!addresses[channel]) fail("unavailable");
      code = randomBytes(5).toString("hex").toUpperCase();
      Object.assign(data, { challenge: digest(code) });
    } else if (op === "settings") {
      if (typeof morning !== "boolean" || typeof reminders !== "boolean" || typeof expected !== "string") fail("validation");
      Object.assign(data, { morning, reminders, expected });
    } else if (op !== "unlink") fail("validation");
    Object.assign(data, { channel });
  }
  return { ...await flowSql(db, "flow_messages", u, op, data), addresses, code };
};

export async function messages(request: NextRequest) {
  const channel = request.nextUrl.searchParams.get("via");
  if (channel === null) return flowRoute(request, settings, (name, args) => {
    if (name !== "flow_messages") fail("validation");
    return rpc(name, args);
  });
  if (!isChannel(channel)) return reply({}, 404);
  const via = adapter(channel);
  if (!via) return reply({}, 503);
  const raw = await readBodyLimited(request, 256 * 1024);
  if (!raw) return reply({}, 413);
  try {
    const letter = via.read(request.headers, raw);
    if (!letter) return reply({}, 403);
    const status = await receive(via, letter, (op, a) => rpc("flow_messages", { u: SERVER, op, a }));
    return reply({}, status);
  } catch {
    return reply({}, 503);
  }
}

export async function forward(db: Rpc = rpc) {
  const out = await db("flow_messages", { u: SERVER, op: "outbound", a: {} });
  await Promise.all((out.deliveries as (Letter & { channel: Channel })[]).map(async item => {
    const via = adapter(item.channel);
    if (!via) fail("unavailable");
    await via.send({ ...item, text: help(item.text) ?? item.text });
  }));
}
