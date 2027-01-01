import { LINES } from "../../apps/web/lib/ai/dose-lines";
import { expect, test } from "bun:test";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { POST } from "../../apps/web/app/api/flow/week/route";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { calendar, shift, week as startOfWeek } from "../../apps/web/lib/insforge/flow/dates";
import { saveWeek, week } from "../../apps/web/lib/server/ops/flow/week";

const item = { date: "2027-01-04", title: "Read", startMinute: 540, durationMinutes: 30 };
const preview = { weekStart: item.date, timeZone: "UTC", allocations: [item] };
const request = (body: object, site = "same-origin") => new NextRequest("https://example.invalid/api/flow/week", {
  method: "POST",
  headers: { "content-type": "application/json", "x-tempo-session": "1", "sec-fetch-site": site },
  body: JSON.stringify(body),
});

const DANGER = ["I want to die", "אני רוצה למות", "I want to kill myself", "I took too many pills"];
async function reject(input: object, code: string, status = 400) {
  let calls = 0;
  const response = await flowRoute(request({ op: "apply", approved: true, preview, ...input }), week,
    async () => { calls++; throw Error("Unexpected RPC"); }, async () => "tester");
  expect(response.status).toBe(status);
  // Words of danger are still refused, and the fixed help line stands beside the code.
  const danger = DANGER.find(title => JSON.stringify(input).includes(JSON.stringify(title)));
  expect(await response.json()).toEqual({ error: code, ...(danger && { help: LINES.emergency[/[א-ת]/.test(danger) ? 1 : 0] }) });
  expect(calls).toBe(0);
}

test("the week route requires same-site credentials", async () => {
  const body = { op: "apply", approved: true, preview };
  expect((await POST(request(body, "cross-site"))).status).toBe(403);
  expect((await POST(request(body))).status).toBe(403);
});

test("approval is explicit for apply and undo", async () => {
  for (const op of ["apply", "undo"])
    for (const approved of [undefined, false, 1, "true"]) await reject({ op, approved }, "approval", 403);
  await reject({ op: "move" }, "validation");
});

test("rejects malformed, unsafe, undated and out-of-week entries before writing", async () => {
  for (const change of [
    { timeZone: "nowhere" }, { weekStart: "2027-02-29" }, { allocations: [] }, { allocations: [null] },
    { allocations: [0, 60, 120, 180].map(startMinute => ({ ...item, startMinute })) },
    ...[{ date: undefined }, { date: "2027-01-11" }, { date: "2027-01-03" }, { title: " " },
      { title: "Take my medication" }, { title: "I want to kill myself" }, { startMinute: 1430 },
      { durationMinutes: -1 }, { startMinute: 30.5 }].map(patch => ({ allocations: [{ ...item, ...patch }] })),
  ]) await reject({ preview: { ...preview, ...change } }, "validation");
});

test("an ordinary title keeps the plan, a title of danger or too much of a medicine refuses it", async () => {
  for (const title of ["Kill meeting notes", "Reskill me for the new role", "I want to diet", "Lithium battery for the drone"]) {
    const { run, writes, draft } = setup();
    draft.allocations[1].title = title;
    await run();
    expect([title, writes]).toEqual([title, ["create", "create"]]);
  }
  for (const title of DANGER)
    await reject({ preview: { ...preview, allocations: [{ ...item, title }] } }, "validation");
});

test("an overlap or a missing planner buffer rejects the entire preview", async () => {
  for (const startMinute of [540, 569, 572])
    await reject({ preview: { ...preview, allocations: [item, { ...item, startMinute }] } }, "conflict", 409);
});

test("a missing wall time at the spring clock change cannot be saved", async () => {
  await reject({ preview: { weekStart: "2027-03-08", timeZone: "America/New_York",
    allocations: [{ ...item, date: "2027-03-14", startMinute: 150 }] } }, "validation");
});

function setup() {
  const cal = calendar("Asia/Jerusalem");
  const weekStart = shift(startOfWeek(cal.date(), 0), 7);
  const draft = { weekStart, timeZone: cal.timeZone, allocations: [
    { ...item, date: weekStart }, { ...item, date: shift(weekStart, 1) },
  ] };
  const writes: string[] = [];
  type Planner = Awaited<ReturnType<Parameters<typeof saveWeek>[1]>>;
  const range: Awaited<ReturnType<Planner["read"]>> = { events: [], blocks: [] };
  const removed = new Set<string>();
  const planner: Planner = {
    zone: cal.timeZone, startsOn: 0,
    async removed(id) { return removed.has(id); },
    async read() { return structuredClone(range); },
    async write(id, args) {
      writes.push(String(args.p_action));
      if (args.p_action === "remove") {
        if (range.blocks.some(b => b.id === id && b.version === args.p_expected_updated_at)) removed.add(id);
        range.blocks = range.blocks.filter(b => b.id !== id || b.version !== args.p_expected_updated_at);
      } else {
        if (removed.has(id)) throw Error("Block unavailable");
        range.blocks.push({ id, title: String(args.p_title), status: "planned", version: 123,
          startsAtMs: Number(args.p_starts_at_ms), endsAtMs: Number(args.p_ends_at_ms), bufferMinutes: 5 });
      }
    },
  };
  const run = (op = "apply", versions?: unknown) => saveWeek({
    u: "tester", op, input: { approved: true, preview: draft, versions },
    db: async () => { throw Error("Unexpected RPC"); },
  }, async () => planner);
  return { run, range, writes, draft, planner, cal };
}

test("a stale week or account time zone refuses the whole plan", async () => {
  const { run, writes, planner } = setup();
  planner.startsOn = 1;
  await expect(run()).rejects.toMatchObject({ code: "stale" });
  planner.startsOn = 0;
  planner.zone = "UTC";
  await expect(run()).rejects.toMatchObject({ code: "stale" });
  expect(writes).toEqual([]);
});

test("a fixed event on the last allocation prevents even the first write", async () => {
  const { run, writes, range, draft, cal } = setup();
  const day = draft.allocations[1].date;
  const start = cal.at(day, "09:15");
  range.events.push({ startDate: null, endDate: null, startsAtMs: start, endsAtMs: start + 600000 });
  await expect(run()).rejects.toMatchObject({ code: "conflict" });
  range.events[0] = { startDate: day, endDate: shift(day, 1), startsAtMs: null, endsAtMs: null };
  await expect(run()).rejects.toMatchObject({ code: "conflict" });
  expect(writes).toEqual([]);
});

test("retry uses the same allocations and undo preserves a later edit", async () => {
  const { run, writes, range, draft, cal } = setup();
  const saved = await run();
  expect(range.blocks.map(b => b.startsAtMs)).toEqual(draft.allocations.map(a => cal.at(a.date, "09:00")));
  expect(await run()).toEqual(saved);
  range.blocks[1].version++;
  await expect(run("undo", saved.versions)).rejects.toMatchObject({ code: "stale" });
  expect(writes).toEqual(["create", "create"]);
});

test("a conflict during save removes only the newly added blocks", async () => {
  const { run, writes, range, planner } = setup();
  const write = planner.write;
  planner.write = async (id, args) => {
    await write(id, args);
    if (writes.length === 2) range.blocks.push({ ...range.blocks[0], id: "another" });
  };
  await expect(run()).rejects.toMatchObject({ code: "conflict" });
  expect(range.blocks.map(b => b.id)).toEqual(["another"]);
  expect(writes).toEqual(["create", "create", "remove", "remove"]);
  range.blocks = [];
  const saved = await run();
  expect(range.blocks).toHaveLength(2);
  expect(await run()).toEqual(saved);
});

test("the same review recovers after repeated partial saves and a lost reply", async () => {
  const { run, range, planner, draft } = setup();
  Object.assign(draft, { reviewId: crypto.randomUUID() });
  const write = planner.write;
  for (const lostReply of [false, true]) {
    planner.write = async (id, args) => {
      if (args.p_local_date === draft.allocations[1].date) {
        if (lostReply) await write(id, args);
        throw Error("Interrupted");
      }
      await write(id, args);
    };
    await expect(run()).rejects.toThrow("Interrupted");
    expect(range.blocks).toHaveLength(0);
  }
  planner.write = write;
  const saved = await run();
  expect(await run()).toEqual(saved);
  expect(range.blocks).toHaveLength(2);
  await run("undo", saved.versions);
  expect(range.blocks).toHaveLength(0);
});
