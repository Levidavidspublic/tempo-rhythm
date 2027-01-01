import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const pg = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
test.skipIf(!existsSync(join(pg, "initdb")))("week writes, answer identities and undo on a private database", () => {
  const home = mkdtempSync(join(tmpdir(), "week-apply-"));
  function run(tool: string, args: string[], input?: string) {
    const result = Bun.spawnSync([join(pg, tool), ...args], {
      stdout: "ignore", stderr: "pipe", stdin: input ? Buffer.from(input) : "ignore",
    });
    if (!result.success) throw Error(result.stderr.toString());
  }
  const sql = (text: string) => run("psql", ["-Xq", "-h", home, "-p", "55417", "-U", "postgres", "-v", "ON_ERROR_STOP=1"], text);
  const a = "20000000-0000-4000-8000-00000000000a";
  const b = "20000000-0000-4000-8000-00000000000b";
  const cluster = join(home, "data");
  let up = false;
  try {
    run("initdb", ["-D", cluster, "-A", "trust", "-U", "postgres", "-E", "UTF8", "--locale=C"]);
    run("pg_ctl", ["-D", cluster, "-l", join(home, "log"), "-o", `-k '${home}' -h '' -p 55417`, "-w", "start"]);
    up = true;
    const steps = readdirSync("insforge/migrations").filter(name => name.endsWith(".sql")).sort();
    sql(`\\i scripts/insforge-local/stub.sql
set role project_admin;
${steps.map(name => "BEGIN;\n\\i insforge/migrations/" + name + "\nCOMMIT;").join("\n")}
reset role;
insert into auth.users(id,email,email_verified) values ('${a}','a@example.invalid',true), ('${b}','b@example.invalid',true);
update public.account_gate set approval_status='approved',is_active=true where user_id='${a}';
insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values('${a}',1,1,1)
  on conflict(user_id) do update set onboarded_at=1;
select set_config('request.jwt.claim.sub','${a}',false);
set role authenticated;
do $$
declare
  u uuid := '${a}';
  r jsonb := '{"from":"2027-01-03","to":"2027-01-10","browserZone":"UTC"}';
  before_range jsonb;
  rows jsonb := jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'date','2027-01-04','title','Read',
    'startMinute',540,'durationMinutes',30,'startsAtMs',${Date.UTC(2027,0,4,9)},'endsAtMs',${Date.UTC(2027,0,4,9,30)}));
begin
  before_range := '{"blocks":[],"events":[]}';
  assert public.flow_apply_week(u,rows,r,before_range);
  begin
    perform public.flow_apply_week(u,rows,r,before_range);
    raise exception 'stale apply accepted';
  exception when serialization_failure then null; end;
  assert (select count(*)=1 from public.time_blocks where user_id=u and deleted_at is null);
end $$;
reset role;
set role project_admin;
do $$
declare
  u uuid := '${a}';
  args jsonb := '{"user":"hello","assistant":"answer","intensity":"fast","model":"fake"}';
  first_row jsonb := public.chat_thread(u,'save',args);
  second_row jsonb := public.chat_thread(u,'save',args || jsonb_build_object('id',first_row->'id'));
  card uuid := gen_random_uuid();
begin
  assert first_row->>'message_id' <> second_row->>'message_id';
  assert (public.chat_extras(u,'set',first_row || '{"sources":[{}]}'::jsonb)->>'ok')::boolean;
  assert (select sources is null from public.messages where id=(second_row->>'message_id')::uuid);
  insert into public.flow_proposals(id,user_id,kind,title,payload,confidence,from_area,created_at,updated_at)
    values(card,u,'block','Read','{}',1,'coach',1,1);
  assert public.pending_coach_card(u,'get',jsonb_build_object('id',card))#>>'{proposal,id}'=card::text;
  assert public.pending_coach_card('${b}','get',jsonb_build_object('id',card))->>'proposal' is null;
end $$;
reset role;
\\set owner_id ${a}
\\set other_id ${b}
\\i apps/web/lib/reach/flow-reach.sql
set role project_admin;
\\i insforge/undo/week_apply.sql
do $$ begin
  assert (select count(*)=1 from public.time_blocks where user_id='${a}' and deleted_at is null);
  assert (select count(*)=2 from public.messages where sources is null and user_id='${a}' and role='user');
end $$;`);
    expect(up).toBe(true);
  } finally {
    if (up) run("pg_ctl", ["-D", cluster, "-m", "immediate", "-w", "stop"]);
    rmSync(home, { recursive: true });
  }
}, 60000);
