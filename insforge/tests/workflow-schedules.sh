#!/usr/bin/env bash
# Private PostgreSQL 16 socket only. Pass "walk" to exercise the screen as well.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
unset PGHOSTADDR PGSERVICE
export PGUSER=postgres PGDATABASE=postgres PGPORT=55547
PGHOST=$(mktemp -d)
export PGHOST
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" -w start >/dev/null
trap 'pg_ctl -D "$PGHOST/data" -m fast -w stop >/dev/null && rm -rf -- "$PGHOST"' EXIT
sql() { psql -X -qwAt -v ON_ERROR_STOP=1 "$@"; }
sql -c 'show server_version' | grep '^16\.'
if [[ ${1:-} == walk ]]; then
  WORKFLOWS_PICTURES=playwright-report/workflow-schedules bun scripts/walk/part-workflows.ts
  exit
fi
apply() { sql -1 -c 'set role project_admin' -f "$1" >/dev/null; }
sql -1 -f scripts/insforge-local/stub.sql >/dev/null
for f in insforge/migrations/*.sql; do apply "$f"; done
owner=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000002
sql -c "insert into auth.users(id,email,email_verified) values ('$owner','owner@example.invalid',true),('$other','other@example.invalid',true)"
sql -v owner_id="$owner" -v other_id="$other" -f insforge/tests/workflows.sql
echo "Manual workflows passed"
sql <<SQL
update public.account_gate set approval_status='approved',is_active=true;
set role project_admin;
insert into public.account_preferences(user_id,tier) values('$owner',50) on conflict(user_id) do update set tier=50;
do \$\$
declare
  u uuid:='$owner'; k uuid:=gen_random_uuid(); g uuid; v jsonb; spec jsonb; a jsonb;
begin
  assert not has_function_privilege('authenticated','public.workflow_clock(uuid,text,jsonb)','execute');
  spec:='{"zone":"America/New_York","time":"02:30","days":[7]}';
  assert public.workflow_next(spec,'2027-03-14 00:00Z')='2027-03-14 07:30Z'::timestamptz;
  spec:=spec||'{"time":"01:30"}';
  assert public.workflow_next(spec,'2027-11-07 00:00Z')='2027-11-07 06:30Z'::timestamptz;
  assert public.workflow_next(spec,'2027-11-07 06:30Z')='2027-11-14 06:30Z'::timestamptz;
  assert public.workflow_next('{"zone":"Asia/Jerusalem","time":"08:00","date":"2027-01-03"}','2027-01-01')='2027-01-03 06:00Z'::timestamptz;
  g:=(public.crew(u,null,'register','{"name":"Garden","kind":"outside","digest":"garden","delegate":false}')->>'id')::uuid;
  perform public.crew(u,null,'cap','{"cap":29}');
  v:=public.workflow_clock(u,'save',jsonb_build_object('id',k,'version',0,'tap',gen_random_uuid(),'name','Garden',
    'steps',jsonb_build_array(jsonb_build_object('words','Send the plan','agent',g,'ask',true,'cents',30))));
  assert v->'schedules'->k::text->>'due' is null;
  spec:='{"zone":"UTC","time":"09:00","days":[1,2,3,4,5,6,7]}';
  a:=jsonb_build_object('id',k,'version',1,'revision',0,'schedule',spec);
  assert public.workflow_clock('$other','schedule',a)->>'error'='missing';
  v:=public.workflow_clock(u,'schedule',a);
  assert v->'schedules'->k::text->>'due' is not null, v::text;
  update public.workflows set schedule_due=now()-interval '1 day',
    schedule=spec||jsonb_build_object('time',to_char((now() at time zone 'UTC')-interval '2 minutes','HH24:MI'));
  perform public.workflow_clock(u,'tick','{}');
  assert (select schedule_note='missed' and schedule_due>now() from public.workflows);
  update public.workflows set schedule_due=date_trunc('minute',now()),schedule=spec||jsonb_build_object('time',to_char(now() at time zone 'UTC','HH24:MI'));
  assert public.workflow_clock(null,'due','{}')->'people'=jsonb_build_array(u);
  perform public.workflow_clock(u,'tick','{}');
  assert (select schedule_note='limit' from public.workflows);
  perform public.crew(u,null,'cap','{"cap":100}');
  update public.workflows set schedule_due=date_trunc('minute',now()),schedule_last=now()-interval '59 minutes';
  perform public.workflow_clock(u,'tick','{}');
  assert not exists(select from public.workflow_runs);
  update public.workflows set schedule_due=date_trunc('minute',now()),schedule_last=null;
  update public.account_preferences set tier=20 where user_id=u;
  perform public.workflow_clock(u,'tick','{}');
  assert not exists(select from public.workflow_runs);
  update public.account_preferences set tier=50 where user_id=u;
  update public.workflows set schedule_due=date_trunc('minute',now());
end \$\$;
reset role;
update public.account_gate set is_active=false;
select public.workflow_clock('$owner','tick','{}');
update public.account_gate set is_active=true,deleted_at=1;
select public.workflow_clock('$owner','tick','{}');
update public.account_gate set deleted_at=null;
do \$\$ begin assert not exists(select from public.workflow_runs); end \$\$;
SQL
echo "Clock changes, owner, missed, cap, hour, plan and account passed"
# First transaction holds the lock long enough for the other connection to queue.
tick="set role project_admin; select public.workflow_clock('$owner','tick','{}')"
sql -c "begin; $tick; select pg_sleep(0.6); commit" &
first=$!
sql -c "$tick" &
second=$!
wait "$first"
wait "$second"
sql <<SQL
set role project_admin;
do \$\$
begin
  assert (select count(*)=1 from public.workflow_runs);
  assert (select count(*)=1 and bool_and(state='review') from public.crew_tasks);
  assert (select schedule_due>now() and schedule_note is null from public.workflows);
  perform public.crew('$owner',null,'stopAll','{}');
  assert (select state='stopped' from public.workflow_runs);
  assert (select schedule_due is null and schedule_revision=2 from public.workflows);
  perform public.workflow_clock('$owner','tick','{}');
  assert (select count(*)=1 from public.workflow_runs);
end \$\$;
SQL
echo "Two connections, one start, waiting for approval, Stop all passed"
apply insforge/undo/workflow_schedules.sql
apply insforge/migrations/*_workflow-schedules.sql
sql -c "select name from public.workflows where schedule_due is null and steps->0->>'words'='Send the plan' and schedule is not null" | grep '^Garden$'
echo "Undo and reapply kept saved steps and choices"
