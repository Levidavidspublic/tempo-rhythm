// Exercise the real period lock on a disposable local socket, without a provider or notification sender.
import { strict as assert } from "node:assert";
import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const bin = process.env.PG_BIN;
if (!bin) throw Error("Set PG_BIN to the local PostgreSQL bin directory.");
const home = mkdtempSync("/tmp/tempo-budget-");
const socket = join(home, "work/captain/local");
const data = join(socket, "data");
const fixtures = join(home, "fixtures");
mkdirSync(socket, { recursive: true });
mkdirSync(fixtures);
for (const file of ["site-budget.sql", "keys-wave3.sql", "controls.sql", "20270102122800_accounts.sql",
  "20270103123600_own-keys.sql", "20261231210000_coach-answers.sql", "who-answers.sql", "answers.sql", "plans.sql"])
  copyFileSync("insforge/tests/" + file, join(fixtures, file));

const env = {
  HOME: home, PG_BIN: bin, PGPORT: "55981", PATH: "/usr/bin:/bin",
  LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH ?? "", LC_ALL: "C",
};
const run = async (command: string, ...args: string[]) => {
  try {
    return (await promisify(execFile)(command, args, { env })).stdout.trim();
  } catch (failure) {
    const lines = (failure as { stdout?: string }).stdout?.split("\n").filter(line => line.startsWith("FAIL "));
    throw Error("Local check failed " + command + " " + (lines ?? []).join(" "));
  }
};
const sql = (statement: string) => run(join(bin, "psql"), "-X", "-w", "-qAt", "-U", "postgres",
  "-h", socket, "-d", "tempo_test", "-v", "ON_ERROR_STOP=1", "-c", "set role project_admin", "-c", statement);
const ctl = (...args: string[]) => run(join(bin, "pg_ctl"), "-D", data, "-w", ...args);
await run(join(bin, "initdb"), "-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8");
await ctl("-o", `-F -k ${socket} -h '' -p ${env.PGPORT}`, "-l", join(home, "postgres.log"), "start");
try {
  const result = await run("bash", "scripts/insforge-local/run.sh", "insforge/migrations", fixtures, socket);
  console.log(result.split("\n").at(-1));
  const person = "00000000-0000-4000-8000-000000000001";
  await sql(`insert into public.account_preferences(user_id,tier,included20) values('${person}',20,3)`);
  const monthly = async (amount: number) => JSON.parse(await sql(
    `select public.ai_budget('reserve',jsonb_build_object('user_id','${person}','meter','monthly',
      'app','tempo','usd',${amount},'maximum',${amount},'cap',5))`));
  async function lastCent() {
    const pair = await Promise.all([monthly(0.01), monthly(0.01)]);
    assert.equal(pair.filter(row => row.ok).length, 1);
    const hold = pair.find(row => row.ok).hold;
    assert.match(hold, /^[0-9a-f-]{36}$/);
    assert.equal((await monthly(0.01)).ok, false);
    await sql(`select public.ai_budget('release',jsonb_build_object('hold','${hold}'))`);
  }
  const first = await monthly(0.03);
  assert.match(first.hold, /^[0-9a-f-]{36}$/);
  await sql(`select public.ai_budget('record',jsonb_build_object('user_id','${person}','hold','${first.hold}',
    'provider','practice','model','practice','cost_usd',0.02))`);
  await lastCent();
  await sql("insert into public.ai_period(starts_at,ends_at,total_cents) values(now()-interval '1 hour',now()+interval '1 hour',100)");
  await lastCent();
  console.log("One of two concurrent monthly holds admitted under both daily and period site limits.");
  const reserve = async (usd: number) => JSON.parse(await sql(
    `select public.ai_budget('reserve',jsonb_build_object('app','tempo','maximum',${usd}))`));
  async function settle(hold: string, usd: number) {
    assert.match(hold, /^[0-9a-f-]{36}$/);
    const row = JSON.parse(await sql(`select public.ai_budget('record',jsonb_build_object(
      'hold','${hold}','exact_usd',${usd},'provider','practice','model','practice'))`));
    assert.equal(row.ok, true);
    return row.alerts.length;
  }
  assert.equal(await settle((await reserve(0.79)).hold, 0.79), 1); // earlier halfway notice
  assert.equal(await settle((await reserve(0.01)).hold, 0.01), 1);
  const summary = async () => JSON.parse(await sql("select public.ai_budget('summary','{}')"));
  assert.deepEqual((await summary()).budget.notices, [50, 80]);
  assert.equal(await settle((await reserve(0.19)).hold, 0.19), 0);
  const race = await Promise.all([reserve(0.01), reserve(0.01)]);
  assert.equal(race.filter(r => r.ok).length, 1);
  await settle(race.find(r => r.ok).hold, 0.01);
  assert.equal((await reserve(0.01)).ok, false);
  const final = await summary();
  assert.equal(final.budget.spent, 1);
  assert.equal(final.budget.left, 0);
  assert.deepEqual(final.budget.notices, [50, 80, 100]);
  assert.equal(final.alerts.length, 0);
  const own = await sql(`select public.ai_budget('reserve_own',jsonb_build_object(
    'user_id','00000000-0000-4000-8000-000000000001','app','tempo','provider','practice','model','practice'))->>'ok'`);
  assert.equal(own, "true");
  console.log("One 80-cent notice. One of two final cents admitted. Stopped at $1. Personal hold accepted.");
} finally {
  await ctl("-m", "fast", "stop");
}
