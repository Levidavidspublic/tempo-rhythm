import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { handle, tickWorkflows } from "../../apps/web/lib/server/ops/parts/workflows";
import type { Rpc } from "../../apps/web/lib/server/ops/connect";

const uid = crypto.randomUUID();
const on = { NEXT_PUBLIC_TEMPO_PART_WORKFLOWS: "1", NEXT_PUBLIC_TEMPO_CREW: "1", NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN: "1" };
const schedule = { days: [1, 3], time: "09:15", zone: "Asia/Jerusalem" };
const command = { op: "schedule", id: crypto.randomUUID(), uid, version: 1, revision: 0, schedule };
const post = (body: unknown) => new NextRequest("https://example.invalid/api/flow/workflows", {
  method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" }, body: JSON.stringify(body),
});

test("only three exact switches admit schedules and a server tick, never a client tick", async () => {
  const calls: unknown[] = [];
  const db: Rpc = async (name, { op, u }) => {
    calls.push([name, op, u]);
    return { people: name === "workflow_clock" ? [uid] : [] };
  };
  for (const key of Object.keys(on)) {
    const off = { ...on, [key]: "01" };
    expect((await handle(post(command), async () => uid, db, off)).status).toBe(404);
    await tickWorkflows(db, off);
  }
  expect(calls).toEqual([["part_workflows", "due", null]]);
  calls.length = 0;
  for (const invalid of [{ op: "tick" }, { ...command, uid: crypto.randomUUID() },
    ...[{ days: [] }, { days: [1, 1] }, { time: "25:31" }, { date: "2027-01-02" }, { yes: true }]
      .map((patch) => ({ ...command, schedule: { ...schedule, ...patch } }))])
    expect((await handle(post(invalid), async () => uid, db, on)).ok).toBe(false);
  expect(calls).toEqual([]);
  expect((await handle(post(command), async () => uid, db, on)).ok).toBe(true);
  await tickWorkflows(db, on);
  expect(calls).toEqual([["workflow_clock", "schedule", uid], ["part_workflows", "due", null],
    ["workflow_clock", "due", null], ["workflow_clock", "tick", uid]]);
});

test("help precedes an invalid schedule or a closed clock", async () => {
  const response = await handle(post({ ...command, id: "I want to kill myself" }), async () => null,
    async () => ({}), { ...on, NEXT_PUBLIC_TEMPO_PART_AGENT_WHEN: "0" });
  expect(response.status).toBe(422);
  const { help } = await response.json();
  expect(help).toContain("101");
  expect(help).toContain("1201");
});
