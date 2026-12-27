// bun tests/e2e/week-local.ts — isolated socket, no application credentials or remote URL.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { today } from "../../apps/web/lib/server/ops/flow/today";
import { preview, type Draft, type Source } from "../../apps/web/lib/week/plan";
import { calendar, shift } from "../../apps/web/lib/insforge/flow/dates";

const root = mkdtempSync(join(tmpdir(), "week-pg-"));
const port = Number(process.env.TEMPO_WALK_PG_PORT ?? 55503);
function pg(name: string, ...args: string[]) {
  const cmd = join(process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin", name);
  assert(Bun.spawnSync([cmd, "-D", root + "/data", ...args], { stderr: "inherit" }).success);
}
pg("initdb", "-U", "postgres", "-A", "trust", "--locale=C", "-E", "UTF8");
pg("pg_ctl", "-l", root + "/pg.log", "-o", `-k '${root}' -h '' -p ${port}`, "-w", "start");
const db = new SQL({ adapter: "postgres", path: root + "/.s.PGSQL." + port, username: "postgres", database: "postgres", max: 1 });
const a = crypto.randomUUID(), b = crypto.randomUUID();
let insertBetweenReads = false;
async function request(user: string, body: Record<string, unknown>) {
  return flowRoute(new NextRequest("https://example.invalid/api/flow/today", {
    method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1", "x-tempo-zone": "UTC" },
    body: JSON.stringify({ ...body, browserZone: "Asia/Tokyo", u: a }),
  }), today, async (name, args) => {
    assert.equal(name, "flow_week");
    if (args.op === "accept" && insertBetweenReads) {
      insertBetweenReads = false;
      await db`insert into tasks(user_id,title,status,priority,created_at,updated_at)
        values(${a},'Concurrent note','todo','medium',1,1)`;
    }
    const [row] = await db`select public.flow_week(${args.u}::uuid,${args.op},${JSON.stringify(args.a)}::text::jsonb) result`;
    return row.result;
  }, async () => user);
}
const open = async (id = a): Promise<Source> => (await request(id, { op: "week.open" })).json();
try {
  await db.unsafe(await Bun.file("scripts/insforge-local/stub.sql").text()).simple();
  await db`set role project_admin`;
  for (const file of readdirSync("insforge/migrations").filter(f => f.endsWith(".sql")).sort())
    await db.unsafe(await Bun.file("insforge/migrations/" + file).text()).simple();
  await db`reset role`;
  await db`insert into auth.users(id,email,email_verified) values(${a},'a@example.invalid',true),(${b},'b@example.invalid',true)`;
  await db`set role project_admin`;
  const cal = calendar("UTC");
  const first = (await open()).first;
  for (const title of ["Paint the gate", "Pick up prints", "Plan a picnic", "Water the plants", "Order paper", "Read a chapter", "Return books", "Collect fabric", "Send invitations", "Mend the bag", "Sort photos", "Book the hall"])
    await db`insert into tasks(user_id,title,status,priority,created_at,updated_at) values(${a},${title},'todo','medium',1,1)`;
  for (const [i, title] of ["Drawing class", "Train ride", "Lunch", "Choir"].entries()) {
    const day = shift(first, i);
    await db`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
      values(${a},${title},${cal.at(day,"09:00")},${cal.at(day,"11:00")},1,1)`;
  }
  const source = await open();
  assert.equal(source.zone, "UTC");
  assert.equal(source.tasks.length, 12);
  assert.equal(source.busy.length, 4);
  const draft: Draft = { pace: "normal", keep: source.tasks.map(t => t.id), drop: [], moves: {}, extra: [] };
  const shown = preview(source, draft, Date.now());
  assert.equal(shown.blocks.length, 12);
  const accept = { op: "week.accept", draft, shown };
  assert.equal((await request(b, accept)).status, 409);
  assert.equal((await request(a, { ...accept, shown: {} })).status, 409);
  assert.deepEqual(await open(), source);
  insertBetweenReads = true;
  assert.equal((await request(a, accept)).status, 409);
  assert.equal(insertBetweenReads, false);
  await db`update tasks set deleted_at=2 where user_id=${a} and title='Concurrent note'`;
  assert.deepEqual(await open(), source);
  console.log("Changed snapshot between server read and locked SQL write refused");
  assert.equal((await request(a, accept)).status, 200);
  const saved = await open();
  assert.equal(saved.busy.length, 16);
  assert.deepEqual(saved.saved?.plan, shown);
  assert.equal((await request(a, accept)).status, 409);
  await db`update week_acceptances set first_day=first_day-7 where user_id=${a}`;
  assert.equal((await open()).saved, null);
  await db`update week_acceptances set first_day=first_day+7 where user_id=${a}`;
  const undo = { op: "week.undo", id: saved.saved?.id };
  assert.equal((await request(b, undo)).status, 409);
  assert.equal((await open(b)).busy.length, 0);
  assert.equal((await open(b)).saved, null);
  assert.equal((await request(a, undo)).status, 200);
  assert.deepEqual(await open(), source);
  console.log("12 tasks, four events, stale preview, reload, second account and undo verified");
  const edited = {
    ...draft, keep: draft.keep.slice(2), drop: [draft.keep[0]],
    extra: [{ title: "Lunch outside", start: cal.at(first, "13:00"), end: cal.at(first, "14:00") }],
  };
  const change = { op: "week.accept", draft: edited, shown: preview(source, edited) };
  assert.equal((await request(a, change)).status, 200);
  const updated = await open();
  assert.equal(updated.tasks.length, 1);
  assert.equal(updated.tasks[0].id, draft.keep[1]);
  assert.equal(updated.busy.length, 15);
  for (const table of ["calendar_events", "time_blocks", "tasks"]) {
    const where = table === "calendar_events" ? "title='Lunch outside'" :
      table === "tasks" ? "status='cancelled'" : "deleted_at is null";
    const [changed] = await db.unsafe(`update ${table} set updated_at=updated_at+1 where user_id=$1 and ${where} returning id`, [a]);
    assert(changed);
    assert.equal((await request(a, { op: "week.undo", id: updated.saved?.id })).status, 409);
    assert.deepEqual(await open(), updated);
    await db.unsafe(`update ${table} set updated_at=updated_at-1 where user_id=$1 and ${where}`, [a]);
  }
  console.log("Undo refuses later edits to blocks, events and tasks without partial restoration");
  assert.equal((await request(a, { op: "week.undo", id: updated.saved?.id })).status, 200);
  assert.deepEqual(await open(), source);
  const pinned = shift(first, -1);
  const resumed = await (await request(a, { op: "week.open", first: pinned })).json() as Source;
  assert.equal(resumed.first, pinned);
  const resumedPlan = preview(resumed, draft, Date.now());
  assert.equal((await request(a, { op: "week.accept", first: pinned, draft, shown: resumedPlan })).status, 200);
  const nextDay = await open();
  assert.deepEqual(nextDay.saved?.plan, resumedPlan);
  assert.equal((await request(a, { op: "week.undo", id: nextDay.saved?.id })).status, 200);
  assert.deepEqual(await open(), source);
  const [rights] = await db`select has_function_privilege('authenticated','public.flow_week(uuid,text,jsonb)','execute') permitted,
    has_table_privilege('authenticated','public.week_acceptances','select') visible`;
  assert.equal(rights.permitted, false);
  assert.equal(rights.visible, false);
  console.log("Later, let go, added event, undo and restricted access verified");
  if (process.env.WEEK_PHOTOS || process.env.WEEK_FUNCTIONAL === "1") {
    const { walkWeek } = await import("./week-browser");
    await walkWeek(body => request(a, body), process.env.WEEK_PHOTOS, async action => {
      if (action === "accept") assert.equal((await request(a, accept)).status, 200);
      if (action === "undo") assert.equal((await request(a, { op: "week.undo", id: (await open()).saved?.id })).status, 200);
      if (action === "busy") await db`insert into calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
        values(${a},'New appointment',${cal.at(first,"18:30")},${cal.at(first,"19:30")},1,1)`;
      if (action === "free") await db`update calendar_events set deleted_at=2 where user_id=${a} and title='New appointment'`;
    });
    assert.deepEqual(await open(), source);
  }
  await db.unsafe(await Bun.file("insforge/undo/20261230110000_week.sql").text()).simple();
  assert.equal((await db`select to_regprocedure('public.flow_week(uuid,text,jsonb)') gone`)[0].gone, null);
  console.log("Migration undo verified");
} finally {
  await db.close();
  pg("pg_ctl", "-m", "fast", "-w", "stop");
}
