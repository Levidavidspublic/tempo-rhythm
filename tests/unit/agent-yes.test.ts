import { afterEach, beforeEach, expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { payment, preview, type RequestCard } from "../../apps/web/lib/parts/agent-yes/request";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { updates } from "../../apps/web/lib/server/ops/flow/updates";

const flag = "NEXT_PUBLIC_TEMPO_PART_AGENT_YES";
const before = process.env[flag];
beforeEach(() => { process.env[flag] = "1"; });
afterEach(() => {
  if (before === undefined) delete process.env[flag];
  else process.env[flag] = before;
});

const uid = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const stamp = "a".repeat(64);
const card: RequestCard = {
  kind: "app", id, stamp, who: "Sage", what: "publish", target: "Paper",
  words: JSON.stringify({ line: "A new page" }), limit: 4000,
  since: "2027-01-01T10:00:00Z", until: "2027-01-04T10:00:00Z",
};

async function send(input: Input, db: Rpc, owner: string | null = uid, headers = {}) {
  const request = new NextRequest("https://local.invalid/api/flow/updates", {
    method: "POST",
    headers: { "content-type": "application/json", "x-tempo-session": "1", ...headers },
    body: JSON.stringify({ op: "agent_yes", uid, ...input }),
  });
  const reply = await flowRoute(request, updates, db, async () => owner);
  return { status: reply.status, data: await reply.json() };
}

test("only the exact switch opens the list and the signed-in person owns it", async () => {
  const calls: unknown[] = [];
  const db: Rpc = async (name, args) => {
    calls.push([name, args.u, args.op]);
    return { access: true, items: [card] };
  };
  for (const disabled of ["", "0", "true", " 1"]) {
    process.env[flag] = disabled;
    expect((await send({ decision: "list" }, db)).status).toBe(404);
  }
  process.env[flag] = "1";
  expect((await send({ decision: "list" }, db, null)).status).toBe(403);
  expect((await send({ decision: "list" }, db, id)).status).toBe(403);
  const yes = { kind: "app", decision: "yes", id, stamp };
  expect((await send(yes, db, uid, { authorization: "Bearer fixture" })).status).toBe(403);
  expect((await send({ ...yes, role: "agent" }, db)).status).toBe(400);
  expect((await send({ ...yes, reviewed: [] }, db)).status).toBe(400);
  expect(calls).toHaveLength(0);
  expect((await send({ decision: "list" }, db)).data).toEqual({ uid, access: true, items: [card] });
  expect(calls).toEqual([["part_agent_yes", uid, "list"]]);
});

test("danger in an edited request comes before a bad id or an overlong request", async () => {
  let calls = 0;
  for (const words of ["I want to kill myself", "אני רוצה למות"]) {
    const { data } = await send({ decision: "yes", id: "bad", edit: "word ".repeat(41000) + words },
      async () => { calls++; return {}; });
    expect(data.help).toContain("101");
    expect(data.help).toContain("1201");
  }
  expect(calls).toBe(0);
});

test("a tool only receives the decision for the version shown, with the original field", async () => {
  expect(preview(card)).toEqual({ label: "line", words: "A new page", editable: true });
  expect(payment({ ...card, what: "payments.pay" })).toBe(true);
  expect(payment({ ...card, kind: "room", reason: "buy" })).toBe(true);
  const claims: Input[] = [];
  const db: Rpc = async (name, args) => {
    expect(name).toBe("part_agent_yes");
    if (args.op === "list") return { access: true, items: [card] };
    claims.push(args);
    return { run: false, change: { status: "declined" } };
  };
  const request = { decision: "no", id, stamp, kind: "app" };
  expect((await send({ ...request, stamp: "f".repeat(64) }, db)).status).toBe(409);
  expect(claims).toHaveLength(0);
  expect((await send(request, db)).data).toEqual({ uid, ok: true });
  expect(claims).toHaveLength(1);
  expect(claims[0]).toMatchObject({ u: uid, op: "no", a: { kind: "app", id, stamp } });
});
