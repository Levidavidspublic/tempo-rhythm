import { expect, test } from "bun:test";
import { checked, move, revise, type Dashboard } from "../../apps/web/lib/dashboards/definition";

const first = { kind: "number", source: "open", settings: { limit: 5 } } as const;
const board: Dashboard = {
  name: "Morning",
  purpose: "Choose a place to start.",
  layout: "stack",
  blocks: [first, { kind: "note", source: "notes", settings: { limit: 1 } }],
};
test("strict data only", () => {
  expect(checked(board)).toEqual(board);
  for (const bad of [
    { kind: "html" },
    { source: "url" },
    { source: "notes" },
    { settings: { limit: 50 } },
    { settings: { limit: 2, html: "script" } },
    { script: "alert(1)" },
  ])
    expect(checked({ ...board, blocks: [{ ...first, ...bad }] })).toBeNull();
  for (const name of ["<script>run()</script>", "javascript:alert(1)", " ", "x".repeat(9000)])
    expect(checked({ ...board, name })).toBeNull();
  expect(checked({ ...board, blocks: Array(13).fill(first) })).toBeNull();
  expect(checked({ ...board, owner: "other" })).toBeNull();
});
test("moving and undo preserve the original order and name", () => {
  const start = { current: board, past: [] };
  const moved = revise(start, { ...board, blocks: move(board.blocks, 0, 1) });
  expect(moved.current.blocks[1]).toEqual(first);
  expect(revise(revise(revise(moved, { ...board, name: "Changed" })))).toEqual(start);
});

import { templates } from "../../apps/web/lib/dashboards/words";
import { collect, type Inputs } from "../../apps/web/lib/dashboards/data";
import { calendar } from "../../apps/web/lib/insforge/flow/dates";
const day = "2026-12-28";
const cal = calendar("UTC");
const empty: Inputs = {
  tasks: [],
  habits: [],
  habit_check_ins: [],
  notes: [],
  goals: [],
  focus_blocks: [],
  calendar_events: [],
  flow_items: [],
  agents: [],
  approvals: [],
  artifacts: [],
};
const base = { _id: "a", createdAt: 1, updatedAt: 2 };
const full: Inputs = {
  tasks: [
    {
      ...base,
      title: "Ship",
      status: "todo",
      priority: "low",
      projectName: "Launch",
      energy: "low",
      doOn: day,
      dueOn: "2026-12-27",
    },
  ],
  habits: [{ ...base, name: "Swim", cadence: "daily" }],
  habit_check_ins: [{ ...base, habitId: "a", localDate: day, checkedAt: 1, source: "today" }],
  notes: [
    { ...base, title: "Launch", pageType: "project", body: "Plan" },
    { ...base, title: "Notes", body: "Read" },
  ],
  goals: [{ ...base, title: "Learn" }],
  focus_blocks: [
    { ...base, label: null, taskId: null, startedAtMs: Date.parse(day), durationMs: 600000 },
  ],
  calendar_events: [{ ...base, title: "Meet", startDate: day, endDate: "2026-12-29" }],
  flow_items: [{ ...base, title: "Why?", body: "Because", kind: "card", enabled: true }],
  agents: [
    {
      who: { name: "Lee", kind: "job", id: "a", handle: null },
      state: "working",
      doing: "Writing",
      startedAt: null,
      since: null,
      last: null,
    },
  ],
  approvals: [{ text: "Send?", from: "Lee" }],
  artifacts: [{ kind: "openui", program: 'root = Text("Ready")', fallback: "Ready" }],
};
for (const d of templates)
  test(d.name + " with full, half and empty sources", () => {
    expect(checked(d)).toEqual(d);
    const partial = {
      ...empty,
      tasks: full.tasks.map((t) => ({ ...t, energy: null })),
      focus_blocks: full.focus_blocks,
      notes: full.notes,
      habits: full.habits,
      agents: full.agents,
      flow_items: full.flow_items,
    };
    const populated = (rows: Inputs) => {
      const data = collect(rows, day, cal);
      return d.blocks.filter((b) => data[b.source].length).length;
    };
    expect(populated(full)).toBe(d.blocks.length);
    expect(populated(empty)).toBe(0);
    expect(populated(partial)).toBeGreaterThan(0);
    expect(populated(partial)).toBeLessThan(d.blocks.length);
  });
test("no invented chart points or unrelated launch tasks", () => {
  const data = collect(
    { ...full, tasks: full.tasks.map((t) => ({ ...t, projectName: "Garden" })) },
    day,
    cal
  );
  expect(data.minutes).toEqual([{ text: day, value: 10 }]);
  expect(data.launch).toEqual([]);
  expect(templates[6].blocks[0].kind).toBe("needs");
  expect(checked({...board,blocks:[{...first,source:"late"}]})).toBeNull();
});

import { dashboards } from "../../apps/web/lib/server/ops/flow/dashboards";
test("coach creates a checked proposal only and accepts no owner from the browser", async () => {
  const calls: string[] = [];
  const db = async (_: string, args: Record<string, unknown>) => {
    expect(args.u).toBe("session");
    calls.push(String(args.op));
    expect(checked((args.a as { definition: unknown }).definition)).toBeTruthy();
    return {};
  };
  await dashboards({ db, u: "session", op: "coach", input: { template: 0 } });
  for (const input of [
    { definition: board, u: "B" },
    { definition: { ...board, purpose: "<img>" } },
  ]) {
    await expect(dashboards({ db, u: "session", op: "save", input })).rejects.toMatchObject({
      code: "validation",
    });
  }
  expect(calls).toEqual(["suggest"]);
});

import { agentCard, message } from "../../apps/web/lib/server/ops/dashboard-a2a";
test("A2A 1.0 discovery and synchronous read, proposal and change", async () => {
  const card = agentCard("https://example.invalid");
  expect(card.skills.map((s) => s.id)).toEqual(["read", "propose", "change"]);
  expect(card.supportedInterfaces[0].protocolVersion).toBe("1.0");
  const calls: string[] = [];
  const send = (data: unknown, version = "1.0") =>
    message(
      new Request("https://example.invalid/api/a2a/message:send", {
        method: "POST",
        headers: { "A2A-Version": version, "Content-Type": "application/a2a+json" },
        body: JSON.stringify({
          message: { messageId: "one", role: "ROLE_USER", parts: [{ data }] },
        }),
      }),
      async (name, args) => {
        expect(name).toBe("dashboard_message");
        calls.push(String(args.op));
        return args.op === "read" ? { definition: board, version: 1 } : { id: "pending" };
      },
      async () => "fixture"
    );
  const read = await send({ skill: "read" });
  expect((await read.json()).message.parts[0].data.definition).toEqual(board);
  expect(
    (await (await send({ skill: "propose", definition: board })).json()).message.parts[0].data
      .status
  ).toBe("pending");
  expect((await send({ skill: "change", definition: board, version: 1 })).status).toBe(200);
  expect((await send({ skill: "save", definition: board })).status).toBe(400);
  expect((await send({ skill: "read", user: "B" })).status).toBe(400);
  expect((await send({ skill: "read" }, "0.3")).status).toBe(400);
  expect(
    (await send({ skill: "propose", definition: { ...board, name: "<script>" } })).status
  ).toBe(400);
  expect((await send("x".repeat(17000))).status).toBe(413);
  expect((await message(new Request("https://example.invalid"))).status).toBe(401);
  expect(calls).toEqual(["read", "propose", "change"]);
});

import { GET as discover } from "../../apps/web/app/.well-known/agent-card.json/route";
import { POST as send } from "../../apps/web/app/api/a2a/[operation]/route";
test("the public card describes the exact message endpoint and does not grant access", async () => {
  const discovery = await discover(
    new Request("https://example.invalid/.well-known/agent-card.json")
  );
  const card = await discovery.json();
  expect(card.skills).toHaveLength(3);
  const url = card.supportedInterfaces[0].url;
  expect(url).toBe("https://example.invalid/api/a2a");
  expect((await send(new Request(url + "/save", { method: "POST" }))).status).toBe(404);
  expect((await send(new Request(url + "/message:send", { method: "POST" }))).status).toBe(401);
});

import { callFlow } from "../../apps/web/lib/insforge/flow/operations";

test("retrying a dashboard copy after a lost response keeps its request ID", async () => {
  const ids: string[] = [];
  const send = (async (_url, init) => {
    const { op, ...input } = JSON.parse(String(init?.body));
    const db = async (_: string, args: Record<string, unknown>) => {
      ids.push((args.a as { requestId: string }).requestId);
      return {};
    };
    await dashboards({ db, u: "session", op, input });
    if (ids.length === 1) throw Error("reply lost");
    return Response.json({});
  }) as typeof fetch;
  const save = (definition: Dashboard) => callFlow("dashboards", "save", { definition }, send);
  await expect(save(board)).rejects.toMatchObject({ code: "unavailable" });
  await save(board);
  await save({ ...board });
  expect(ids[0]).toBeString();
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
});

test("day and week use Today's plan with a deadline today taking precedence", () => {
  const planned = { ...full.tasks[0], dueOn: null, doOn: day };
  const deadline = { ...planned, _id: "b", title: "Send", dueOn: day, doOn: "2027-01-11" };
  const data = collect({ ...empty, tasks: [planned, deadline] }, day, cal);
  for (const list of [data.today, data.week])
    expect(list.map((item) => item.text)).toEqual(["Ship", "Send"]);
});
