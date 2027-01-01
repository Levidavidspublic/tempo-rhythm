// bun scripts/walk/part-agentroom.ts
// The agents overview against the real SQL of every part it reads, for two people and one agent account.
// Needs PGHOST, PGPORT of a disposable database with all migrations applied. Everything is rolled back at the end.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";
import { overview } from "../../apps/web/lib/server/ops/parts/agentroom";

assert(process.env.PGHOST?.startsWith("/"), "Only a private socket");
const a = crypto.randomUUID(), b = crypto.randomUUID(), c = crypto.randomUUID();
const text = (value: unknown) => (value == null ? "null" : `'${String(value).replaceAll("'", "''")}'`);
// One session, so that one rollback takes everything back.
const psql = spawn("psql", ["-XqAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { stdio: ["pipe", "pipe", "inherit"] });
let heard = "";
let settle: ((words: string) => void) | undefined;
let broken: ((error: Error) => void) | undefined;
psql.once("exit", () => broken?.(Error("SQL failed")));
psql.stdout.setEncoding("utf8").on("data", (part) => {
  heard += part;
  const end = heard.indexOf("~end~\n");
  if (end < 0) return;
  const words = heard.slice(0, end).trim();
  heard = heard.slice(end + 6);
  settle?.(words);
});
let line: Promise<unknown> = Promise.resolve();
const query = (sql: string) => {
  const next = line.then(() => new Promise<string>((done, refuse) => {
    settle = done;
    broken = refuse;
    psql.stdin.write(`${sql};\n\\echo ~end~\n`);
  }));
  line = next;
  return next;
};
const db: Rpc = async (name, args) => {
  const values = "h" in args ? [args.u, args.h, args.op] : [args.u, args.op];
  return JSON.parse(await query(`select public.${name}(${values.map(text).join()},${text(JSON.stringify(args.a))}::jsonb)`)) as Input;
};
const crew = (u: string | null, op: string, input: Input, h: string | null = null) => db("crew", { u, h, op, a: input });
const link = (u: string | null, op: string, input: Input, h: string | null = null) => db("agent_link", { u, h, op, a: input });
const use = { crew: true, ways: true, tools: JSON.stringify([{ path: "tools.mail.read", field: "q", readOnly: true }]) };

try {
  await query("begin");
  for (const u of [a, b, c]) await query(`insert into auth.users(id,email,email_verified) values('${u}','${u}@example.invalid',true)`);
  await query(`insert into public.account_gate(user_id,approval_status,is_active,created_at,updated_at) select id,'approved',true,1,1 from auth.users where id in ('${a}','${b}','${c}')
    on conflict(user_id) do update set approval_status='approved',is_active=true`);
  await query("set local role project_admin");
  // An outside agent of A: it takes one job and asks, and it ends another.
  const { id } = await link(a, "register", { program: "Codex", digest: `d${a}`, rights: [], expires: "2099-01-01T00:00:00Z" });
  const first = await link(a, "send", { id, words: "Book the train" });
  await link(null, "taken", { job: first.job }, `d${a}`);
  await link(null, "done", { job: first.job, words: "Booked with token=PRIVATEPRIVATE" }, `d${a}`);
  const second = await link(a, "send", { id, words: "Plan the trip" });
  await link(null, "taken", { job: second.job }, `d${a}`);
  await link(null, "asks", { job: second.job, words: "Which day?" }, `d${a}`);
  // Work together: an outside agent that waits for A's yes, and one that works.
  const reader = await crew(a, "register", { name: "Reader", kind: "outside", digest: `r${a}`, delegate: false });
  const offer = (goal: string) => crew(a, "offer", { to: reader.id, goal, deliverable: "Line", minutes: 60, cents: 0, format: "document" });
  await crew(a, "approve", { id: (await offer("Read the news")).id });
  // A room with one agent of Tempo.
  const room = crypto.randomUUID();
  await query(`insert into public.rooms(id,user_id,title) values('${room}','${a}','Garden')`);
  await query(`insert into public.room_agents(user_id,room_id,handle,display_name,kind) values('${a}','${room}','moss','Moss','builtin')`);

  // Looking changes nothing in Work together: not the day's money, no late job, no line in its history.
  const late = await offer("Too late");
  await query(`update public.crew_tasks set due=now()-interval '1 minute' where id='${late.id}'`);
  const whole = () => query(`select jsonb_build_array((select jsonb_agg(p order by uid) from public.crew_people p),
    (select jsonb_agg(t order by id) from public.crew_tasks t),(select jsonb_agg(e order by seq) from public.crew_events e),(select jsonb_agg(l order by id) from public.agent_links l))`);
  await query(`update public.crew_people set day=current_date-1,reserved=7 where uid='${a}'`);
  const untouched = await whole();
  const mine = await overview(db, a, use, Date.now());
  assert.deepEqual(mine.missing, []);
  assert.equal(await whole(), untouched);
  const card = (key: string) => mine.cards.find((x) => x.key.startsWith(key));
  assert.partialDeepStrictEqual(card("link:"), { name: "Codex", link: "connected", state: "asks", doing: "Which day?", waits: 1, result: { text: "Booked with token=[hidden]" } });
  assert.partialDeepStrictEqual(card("crew:"), { name: "Reader", state: "working", doing: "Read the news", link: "unknown", result: null });
  assert(card("crew:")?.since, "the moment of the yes");
  assert.partialDeepStrictEqual(card(`room:${room}:moss`), { name: "Moss", place: "Garden", kind: "own", link: "builtin", state: "resting", result: null, resultKnown: true });
  assert.partialDeepStrictEqual(card("tool:"), { name: "Mail", link: "never", state: "resting" });
  assert(!JSON.stringify(mine).includes(`d${a}`) && !JSON.stringify(mine).includes("PRIVATE"));
  console.log("A sees", mine.cards.map(({ name, state }) => `${name}: ${state}`).join(", "));

  const other = await overview(db, b, use, Date.now());
  assert.deepEqual([other.missing, other.cards.map(({ key }) => key)], [[], ["tool:tools.mail.read"]]);
  console.log("B sees nothing of A");

  // The Stop that exists, and then the page tells the truth about it.
  await crew(a, "stopAll", { op: "stopAll" });
  const after = await overview(db, a, use, Date.now());
  assert.equal(after.cards.find(({ key }) => key.startsWith("crew:"))?.state, "resting");
  assert.equal(after.cards.find(({ key }) => key.startsWith("link:"))?.state, "asks");
  console.log("After Stop, Work together rests and the connected agent still asks");

  await query(`insert into public.agent_accounts(user_id,password_hash,seen_at,created_at,updated_at) values('${c}','scrypt$1$1$1$a$a',7,1,1)`);
  const agent = await overview(db, c, use, Date.now());
  assert.deepEqual([agent.self, agent.cards.length, agent.cards[0].seen], [true, 1, 7]);
  console.log("The agent account sees one card, itself");
  await query("rollback");
  assert.equal(execFileSync("psql", ["-XqAt", "-U", "postgres", "-d", "postgres", "-c", `select count(*) from auth.users where id='${a}'`], { encoding: "utf8" }).trim(), "0");
} finally {
  psql.stdin.end();
}
