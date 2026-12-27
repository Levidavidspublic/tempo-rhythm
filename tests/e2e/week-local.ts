// bun tests/e2e/week-local.ts — isolated socket, no application credentials or remote URL.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { NextRequest } from "../../apps/web/node_modules/next/server";
import { flowRoute } from "../../apps/web/lib/server/ops/flow/proposals";
import { week } from "../../apps/web/lib/server/ops/flow/week";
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
async function request(user: string, body: Record<string, unknown>) {
  return flowRoute(new NextRequest("https://example.invalid/api/flow/today", {
    method: "POST", headers: { "content-type": "application/json", "x-tempo-session": "1" },
    body: JSON.stringify({ ...body, browserZone: "UTC", u: a }),
  }), week, async (name, args) => {
    assert.equal(name, "flow_week");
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
  assert.equal(source.tasks.length, 12);
  assert.equal(source.busy.length, 4);
  const draft: Draft = { pace: "normal", keep: source.tasks.map(t => t.id), drop: [], moves: {}, extra: [] };
  const shown = preview(source, draft);
  assert.equal(shown.blocks.length, 12);
  const accept = { op: "week.accept", draft, shown };
  assert.equal((await request(b, accept)).status, 409);
  assert.equal((await request(a, { ...accept, shown: {} })).status, 409);
  assert.deepEqual(await open(), source);
  assert.equal((await request(a, accept)).status, 200);
  const saved = await open();
  assert.equal(saved.busy.length, 16);
  assert.deepEqual(saved.saved?.plan, shown);
  assert.equal((await request(a, accept)).status, 409);
  const undo = { op: "week.undo", id: saved.saved?.id };
  assert.equal((await request(b, undo)).status, 409);
  assert.equal((await open(b)).busy.length, 0);
  assert.equal((await open(b)).saved, null);
  assert.equal((await request(a, undo)).status, 200);
  assert.deepEqual(await open(), source);
  console.log("12 tasks, four events, stale preview, reload, second account and undo verified");
  await db.unsafe(await Bun.file("insforge/undo/20261230110000_week.sql").text()).simple();
  assert.equal((await db`select to_regprocedure('public.flow_week(uuid,text,jsonb)') gone`)[0].gone, null);
  console.log("Migration undo verified");
} finally {
  await db.close();
  pg("pg_ctl", "-m", "fast", "-w", "stop");
}
