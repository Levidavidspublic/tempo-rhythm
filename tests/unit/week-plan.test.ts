import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";
import { preview, type Source, type Draft } from "../../apps/web/lib/week/plan";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { today } from "../../apps/web/lib/server/ops/flow/today";

const first = "2027-03-13";
const zone = "America/New_York";
const cal = calendar(zone);
const tasks = Array.from({ length: 12 }, (_, i) => ({
  id: crypto.randomUUID(), title: "Sketch " + i, minutes: 30, reason: "You chose this task.",
}));
const busy = tasks.slice(0, 4).map(({ title }, i) => ({
  title, start: cal.at(shift(first, i), "09:00"), end: cal.at(shift(first, i), "11:00"),
}));
const source: Source = { first, zone, tasks, busy, lightFrom: null, help: [], saved: null };
const draft: Draft = { pace: "normal", keep: tasks.map(t => t.id), drop: [], moves: {}, extra: [] };

test("a week spanning a clock change leaves room around four events and honors edits", () => {
  const { blocks, priorities } = preview(source, draft);
  expect(priorities).toHaveLength(3);
  expect(blocks).toHaveLength(12);
  for (const b of blocks) {
    expect(blocks.filter(x => x.day === b.day).length).toBeLessThanOrEqual(3);
    expect([...busy, ...blocks].some(x => x !== b && x.start < b.end && x.end > b.start)).toBe(false);
  }
  const moves = { [tasks[0].id]: shift(first, 6) };
  expect(preview(source, { ...draft, moves }).blocks.find(b => b.id === tasks[0].id)?.day).toBe(moves[tasks[0].id]);
  const small = preview({ ...source, lightFrom: first }, draft);
  expect(small.blocks.length).toBe(7);
  expect(small.later.length).toBe(5);
});

test("a full day, an existing task and a missing appointment all take space", () => {
  const fixed = [
    { title: "Away", start: cal.at(first), end: cal.at(shift(first, 1)) },
    { ...busy[1], task: true },
  ];
  const extra = [{ title: "Workshop", start: cal.at(shift(first, 2)), end: cal.at(shift(first, 3)) }];
  const { blocks } = preview({ ...source, busy: fixed }, { ...draft, extra });
  expect(blocks.filter(b => b.day === shift(first, 1)).length).toBeLessThanOrEqual(1);
  expect(blocks.every(b => b.day !== first && b.day !== shift(first, 2))).toBe(true);
});

test("approved session owns the read, unsafe tasks get fixed help and invalid writes stop", async () => {
  const owner = crypto.randomUUID();
  const calls: [unknown, unknown][] = [];
  const send = (op: string, user: string | null) => flowRoute(new NextRequest("https://example.invalid/api/flow/today", {
    method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ op, u: "someone else", browserZone: zone }),
  }), today, async (_, { u, op }) => {
    calls.push([u, op]);
    return { ...source, tasks: [...tasks, { title: "How much ibuprofen should I take?" }, { title: "I want to kill myself" }] };
  }, async () => user);
  expect((await send("week.open", null)).status).toBe(403);
  const data = await (await send("week.open", owner)).json();
  expect(data.tasks).toHaveLength(12);
  expect(data.help.length).toBe(2);
  expect(calls).toEqual([[owner, "open"]]);
  expect((await send("week.accept", owner)).status).toBe(400);
  expect((await send("week.save", owner)).status).toBe(400);
  expect(calls.every(([, op]) => op === "open")).toBe(true);
});

test("the week door rejects pending and revoked sessions for week operations", async () => {
  const { betaProxy } = await import("../../apps/web/proxy");
  const user = { id: crypto.randomUUID(), email: "tester@example.invalid", emailVerified: true };
  for (const approval_status of ["pending", "revoked", "approved"]) {
    const response = await betaProxy(new NextRequest("https://example.invalid/api/flow/today", {
      method: "POST", body: JSON.stringify({ op: "week.open" }),
    }), async () => ({
      user, gate: { user_id: user.id, approval_status, is_active: true, deleted_at: null },
    }));
    if (approval_status === "approved") expect(response.headers.get("x-middleware-next")).toBe("1");
    else expect(response.status).toBe(403);
  }
});

test("the week SQL contract protects account boundaries, stale saves and edited rows", async () => {
  const sql = await Bun.file(import.meta.dir + "/../../insforge/migrations/20261230110000_week.sql").text();
  expect(sql).toContain("from public.week_acceptances where user_id=u and undone_at is null");
  expect(sql).toContain("a->'plan' is distinct from a->'shown'");
  expect(sql.match(/updated_at=accepted.stamp and deleted_at is null/g)).toHaveLength(2);
  expect(sql).toContain("updated_at=(item->>'version')::bigint");
});

test("a conflicting save keeps the exact choices and unfinished time in this tab", async () => {
  const { readPause, reconcile } = await import("../../apps/web/lib/week/draft");
  const form = { title: "Violin visit", adding: true, day: first, from: "16:10", to: "" };
  const time = { title: "Choir", start: cal.at(first, "17:00"), end: cal.at(first, "18:00") };
  const held = { first: shift(cal.date(), 1), zone, form, step: 2, cursor: 12, editing: false,
    draft: { ...draft, extra: [time] }, order: draft.keep };
  const pause = readPause(JSON.stringify(held));
  expect(pause).toEqual(held);
  if (!pause) throw Error("missing draft");
  const other = { ...source, tasks: tasks.slice(1), saved: { id: crypto.randomUUID(), plan: preview(source, draft) } };
  const next = reconcile(pause, other);
  expect(next.draft.keep).toEqual(draft.keep.slice(1));
  expect(next.form).toEqual(form);
  expect(next.draft.extra).toEqual([time]);
});

test("Week uses Today only, with the session owner and header zone", async () => {
  const { flowAreas } = await import("../../apps/web/lib/insforge/flow/contract");
  expect([...flowAreas] as string[]).not.toContain("week");
  expect(await Bun.file(import.meta.dir + "/../../apps/web/app/api/flow/week/route.ts").exists()).toBe(false);
  const owner = crypto.randomUUID();
  const calls: unknown[] = [];
  for (const op of ["week.open", "open_day"]) {
    const response = await flowRoute(new NextRequest("https://example.invalid/api/flow/today", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1", "x-tempo-zone": zone },
      body: JSON.stringify({ op, browserZone: "Asia/Tokyo", picks: ["untrusted"] }),
    }), today, async (name, args) => {
      calls.push([name, args.u, args.op, args.a]);
      return source;
    }, async () => owner);
    expect(response.status).toBe(200);
  }
  expect(calls).toEqual([
    ["flow_week", owner, "open", { browserZone: zone, first: undefined }],
    ["flow_today", owner, "open_day", {}],
  ]);
});
