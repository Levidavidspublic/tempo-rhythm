import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { readable } from "../../packages/utils/src/tempo-schemas";
import { searchItems } from "../../apps/web/components/flow/shell/search";

const root = resolve(import.meta.dir, "../..");
const bin = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
const home = mkdtempSync(join(tmpdir(), "private-pg-"));
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
const words = "paperfern";
const entry = { id, rev: 1, title: words, day: "2026-02-01", kind: "log",
  body: "Line one\nLine two", tags: "garden", score: 0 };
function run(name: string, ...args: string[]) {
  const result = Bun.spawnSync([join(bin, name), ...args], {cwd:root, env:{PATH:process.env.PATH}});
  if (!result.success) throw Error(result.stderr.toString());
  return result.stdout.toString().trim();
}
function sql(query: string) {
  return run("psql","-XqAt","-h",home,"-U","postgres","-v","ON_ERROR_STOP=1","-c",query);
}
function call(op: string, args: object, user = owner) {
  return JSON.parse(sql(`select flow_private('${user}','${op}', '${JSON.stringify(args).replaceAll("'","''")}')`));
}
let running = false;
describe.serial("Private pages on a disposable Unix socket", () => {
  beforeAll(() => {
    run("initdb","-D",home+"/db","-U","postgres","-A","trust","--locale=C","-E","UTF8");
    run("pg_ctl","-D",home+"/db","-l",home+"/log","-o",`-k ${home} -c listen_addresses=''`,"-w","start");
    running = true;
    const migrations = readdirSync(join(root,"insforge/migrations")).filter(n=>n.endsWith(".sql")).sort();
    run("psql","-Xq","-h",home,"-U","postgres","-v","ON_ERROR_STOP=1",
      "-f","scripts/insforge-local/stub.sql","-c","set role project_admin",
      ...migrations.flatMap(n=>["-c","begin","-f","insforge/migrations/"+n,"-c","commit"]));
    sql(`insert into auth.users(id,email,email_verified) values
          ('${owner}','fern@example.invalid',true),('${other}','lake@example.invalid',true);
      update account_gate set approval_status='approved' where user_id='${owner}';
      insert into tasks(id,user_id,title,status,priority,created_at,updated_at)
        values ('${id}','${owner}','Study','todo','medium',1,1);
      insert into mcp_tokens(user_id,name,token_hash,prefix,created_at,updated_at)
        values ('${owner}','Example',repeat('0',64),'tmcp_abc',1,1);
      insert into notes(id,user_id,title,body,created_at,updated_at) values
        ('${id}','${owner}','${words}','Window',1,1),(gen_random_uuid(),'${owner}','Class','Class notes',1,1)`);
    const move = {id,title:words,body:"Window",day:entry.day};
    expect(call("move", move, other).error).toBe("missing");
    expect(call("move", move).entry.body).toBe("Window");
    expect(call("save",{...entry,id:other,rev:0}).entry.score).toBe(0);
  }, 60000);
  afterAll(() => {
    if (running) run("pg_ctl","-D",home+"/db","-m","fast","-w","stop");
  });
  test("no direct client table or RPC access", () => {
    for (const role of ["anon","authenticated"]) {
      expect(sql(`select has_schema_privilege('${role}','private_pages','usage')
        or has_function_privilege('${role}','flow_private(uuid,text,jsonb)','execute')`)).toBe("f");
    }
    expect(Object.keys(readable)).not.toContain("entries");
  });
  test("other owner cannot read, share, change or erase even with the id and revision", () => {
    expect(call("open",{},other)).toEqual({entries:[]});
    for (const op of ["save","coach","erase"])
      expect(call(op,{...entry,yes:true},other)).toEqual({error:"conflict"});
    expect(call("open",{}).entries).toHaveLength(2);
    expect(call("coach",{id:other,rev:1}).entry.body).toBe(entry.body);
  });
  test("Find only receives the class note", () => {
    const notes = JSON.parse(sql("select json_agg(n) from notes n"));
    expect(searchItems({notes,tasks:[]}).map(i=>i.title)).toEqual(["Class"]);
  });
  for (const [place, relation] of Object.entries({
    "recent pages":"notes", "page previews":"notes", "Today":"tasks", "shared screens":"notes",
    rooms:"room_messages", agents:"connect_jobs", memory:"memories", connections:"connection_calls",
    notifications:"notifications", "other exports":"memories", "coach history":"conversations",
  })) test(place+" leaves out private words", () => {
    expect(sql(`select to_jsonb(r) from public.${relation} r`)).not.toContain(words);
  });
  test("agent jobs and rooms list via their server functions", () => {
    expect(JSON.parse(sql(`select connect_job('${owner}','list','{"task":"${id}"}')`)).jobs).toEqual([]);
    expect(JSON.parse(sql(`select room('${owner}','list','{}')`)).rooms).toEqual([]);
  });
  test("general exports and lists cannot read either entry through a public relation", () => {
    const queries = Object.keys(readable).map(table =>
      `select to_jsonb(r)::text from public."${table}" r`);
    const exported = sql(queries.join(" union all "));
    expect(exported).toContain("Class notes");
    expect(exported).not.toContain(words);
    expect(exported).not.toContain("Line two");
  });
  test("Today opens the day without private text or titles", () => {
    const day = JSON.parse(sql(`select flow_today('${owner}','open_day','{"date":"2026-02-01"}')`));
    expect(day.plan.date).toBe(entry.day);
    expect(JSON.stringify(day)).not.toContain(words);
  });
  test("neutral reminder has no link to an entry, and respects quiet hours", () => {
    const due = Date.now()+60000;
    expect(call("remind",{due,body:words})).toEqual({scheduled:true});
    sql(`insert into outreach_settings(user_id,timezone,created_at,updated_at)
      values ('${owner}','UTC',1,1) on conflict(user_id) do update set timezone='UTC'`);
    const midnight = new Date(due);
    midnight.setUTCHours(24,0,0,0);
    expect(sql(`select reach_person('${owner}',${+midnight})`)).toBe("[]");
    sql(`select reach_person('${owner}',${+midnight+14*3600000})`);
    expect(sql(`select body from coach_outreach where user_id='${owner}' and target_id is null
      and kind='job' and state='sent'`)).toBe("You asked for a reminder");
    expect(sql(`select body from coach_outreach where user_id='${other}'`)).toBe("");
  });
  test("agent tool notes_list returns only public workspace notes", () => {
    const result = JSON.parse(sql("select connect_mcp(repeat('0',64),'notes_list','{}')"));
    expect(result.notes.map((n:{title:string})=>n.title)).toEqual(["Class"]);
  });
  test("Coach context cannot retrieve either entry", () => {
    const result = JSON.parse(sql(`select flow_coach('${owner}','context','{"text":"${words}"}')`));
    expect(result.notes).toEqual([]);
    expect(result.memories).toEqual([]);
  });
  test("draft status distinguishes moved, removed and unavailable pages by owner", () => {
    expect(call("draft", { id })).toMatchObject({ moved: id, removed: false });
    expect(call("draft", { id }, other)).toMatchObject({ moved: null, removed: false });
    const key = crypto.randomUUID();
    sql(`insert into notes(id,user_id,title,body,created_at,updated_at,deleted_at)
      values('${key}','${owner}','Rain','Cloud',1,1,2)`);
    expect(call("draft", { id: key }).removed).toBe(true);
    expect(call("draft", { id: key }, other).removed).toBe(false);
  });
  test("a dated draft follows its original day across private edits", () => {
    const key = crypto.randomUUID();
    sql(`insert into notes(id,user_id,title,body,page_type,date,created_at,updated_at)
      values('${key}','${owner}','Lake','Wind','daily','2026-02-01',1,1)`);
    const moved = call("move", { id: key, day: entry.day, title: "Lake", body: "Wind" }).entry;
    expect(call("save", { ...moved, day: "2026-02-02" }).entry.rev).toBe(2);
    const target = { period: "daily:2026-02-01" };
    expect(call("draft", target).moved).toBe(key);
    expect(call("draft", target, other).moved).toBeNull();
    expect(call("draft", { period: "weekly:2026-02-01" }).moved).toBeNull();
    expect(call("erase", { id: key, rev: 2, yes: true }).erased).toBe(true);
    expect(call("draft", target).ordinary).toBe(false);
  });
  test("stale edits and unconfirmed erase leave the saved words intact", () => {
    expect(call("save",{...entry,id:other,rev:2}).error).toBe("conflict");
    expect(call("erase",entry).error).toBe("validation");
    expect(call("erase",{...entry,yes:true})).toEqual({erased:true});
    expect(call("open",{}).entries).toEqual([{...entry,id:other}]);
    expect(call("coach",entry).error).toBe("conflict");
  });
  test("rollback removes access without dropping content", () => {
    expect(sql("begin; drop function flow_private(uuid,text,jsonb); select count(*) from private_pages.entries; rollback")).toBe("1");
  });
});

test("device drafts match page ids and earlier dated drafts", async () => {
  const { draftTarget } = await import("../../apps/web/components/flow/Pages");
  expect(draftTarget("page:" + id, {})).toEqual({ id });
  for (const period of ["daily", "weekly"]) {
    const scope = period + ":2026-02-01";
    expect(draftTarget(scope, {})).toEqual({ period: scope });
    expect(draftTarget(scope, { pageId: id })).toEqual({ id });
    expect(draftTarget(scope + ":" + id, {})).toEqual({ id });
    expect(draftTarget(scope, { fresh: true })).toBeUndefined();
  }
  expect(draftTarget("form:task:" + id, {})).toBeUndefined();
});
