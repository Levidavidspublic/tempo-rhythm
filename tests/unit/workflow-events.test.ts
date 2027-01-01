import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { handle, tickWorkflows } from "../../apps/web/lib/server/ops/parts/workflows";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const uid = crypto.randomUUID();
const on = { NEXT_PUBLIC_TEMPO_PART_AGENT_IF: "1", NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN: "1",
  NEXT_PUBLIC_TEMPO_PART_WORKFLOWS: "1", NEXT_PUBLIC_TEMPO_CREW: "1" };
const event = { op: "event", uid, version: 1, revision: 0, id: crypto.randomUUID(), event: "task" };
const post = (body: unknown) => new NextRequest("https://example.invalid/api/flow/workflows", {
  method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body: JSON.stringify(body),
});

test("only the owner's three choices and four exact switches reach the clock", async () => {
  const calls: unknown[] = [];
  const db: Rpc = async (name, { op, u }) => {
    if (name === "workflow_when") calls.push([op, u]);
    return { people: [uid] };
  };
  for (const key of Object.keys(on)) {
    const off = { ...on, [key]: "01" };
    expect((await handle(post(event), async () => uid, db, off)).status).toBe(404);
    await tickWorkflows(db, off);
  }
  for (const invalid of [{ uid: crypto.randomUUID() }, { event: "mail" }, { event: ["page", "goal"] }, { op: "tick" }])
    expect((await handle(post({ ...event, ...invalid }), async () => uid, db, on)).ok).toBe(false);
  expect(calls).toEqual([]);
  for (const choice of ["page", "task", "goal"])
    expect((await handle(post({ ...event, event: choice }), async () => uid, db, on)).ok).toBe(true);
  await tickWorkflows(db, on);
  expect(calls).toEqual([["event", uid], ["event", uid], ["event", uid], ["due", null], ["tick", uid]]);
});

test("help first on input and no dangerous task name in the reason", async () => {
  for (const title of ["I want to kill myself", "אני רוצה להתאבד"]) {
    const db = async () => ({ events: { one: { title }, two: { title: "Call the bank" } } });
    const answer = await handle(post({ op: "list" }), async () => uid, db, on);
    expect((await answer.json()).events).toEqual({ one: { title: null }, two: { title: "Call the bank" } });
    const bad = await handle(post({ ...event, event: title }), async () => null, db, { ...on, NEXT_PUBLIC_TEMPO_PART_AGENT_IF: "0" });
    expect(bad.status).toBe(422);
    const { help } = await bad.json();
    expect(help).toContain("101");
    expect(help).toContain("1201");
  }
});
