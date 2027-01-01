#!/usr/bin/env bash
# Private PostgreSQL 16 socket only.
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
apply() { sql -1 -c 'set role project_admin' -f "$1" >/dev/null; }
sql -1 -f scripts/insforge-local/stub.sql >/dev/null
for f in insforge/migrations/*.sql; do apply "$f"; done
owner=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000002
sql -c "insert into auth.users(id,email,email_verified) values ('$owner','owner@example.invalid',true),('$other','other@example.invalid',true)"
sql <<SQL
update public.account_gate set approval_status='approved',is_active=true;
set role project_admin;
insert into public.account_preferences(user_id,tier) values('$owner',50) on conflict(user_id) do update set tier=50;
do \$\$
declare
  u uuid:='$owner'; k uuid:=gen_random_uuid(); g uuid; v jsonb; a jsonb;
begin
  assert not has_function_privilege('authenticated','public.workflow_when(uuid,text,jsonb)','execute');
  assert not has_table_privilege('authenticated','public.workflow_events','insert');
  g:=(public.crew(u,null,'register','{"name":"Garden","kind":"outside","digest":"garden","delegate":false}')->>'id')::uuid;
  perform public.crew(u,null,'cap','{"cap":100}');
  v:=public.workflow_when(u,'save',jsonb_build_object('id',k,'version',0,'tap',gen_random_uuid(),'name','Garden',
    'steps',jsonb_build_array(jsonb_build_object('words','Send the plan','agent',g,'ask',true,'cents',30))));
  assert v->'events'->k::text->>'on'='false',v::text;
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.tasks(user_id,title,status,priority,do_on,due_on,created_at,updated_at)
    values(u,'Call the bank','todo','medium',current_date,current_date,1,1);
  update public.tasks set do_on=do_on+1;
  a:=jsonb_build_object('id',k,'version',1,'revision',0,'event','task');
  assert public.workflow_when('$other','event',a)->>'error'='missing';
  v:=public.workflow_when(u,'event',a);
  assert v->'events'->k::text->>'on'='true',v::text;
  update public.tasks set do_on=do_on+1;
  update public.tasks set do_on=do_on+1;
  assert public.workflow_when(null,'due','{}')->'people'='[]'::jsonb;
  -- Putting off the due day counts like putting off the planned day.
  update public.tasks set due_on=due_on+1;
end \$\$;
SQL
tick="set role project_admin; select public.workflow_when('$owner','tick','{}')"
sql -c "begin; $tick; select pg_sleep(0.6); commit" &
first=$!
sql -c "$tick" &
second=$!
wait "$first"
wait "$second"
sql -c "$tick"
sql <<SQL
set role project_admin;
do \$\$
declare
  u uuid:='$owner'; k uuid:=(select id from public.workflows); a jsonb; v jsonb;
begin
  assert (select count(*)=1 from public.workflow_runs);
  assert (select count(*)=1 and bool_and(state='review') from public.crew_tasks);
  v:=public.workflow_when(u,'list','{}');
  assert v->'events'->k::text->>'title'='Call the bank',v::text;
  perform public.crew(u,null,'stopAll','{}');
  a:=jsonb_build_object('id',k,'version',1,'revision',1,'event','page');
  assert public.workflow_when(u,'event',a)->>'error'='stale';
  assert (select event_revision<>schedule_revision from public.workflows);
  perform public.workflow_when(u,'event',a||'{"revision":2}');
  insert into public.notes(user_id,title,body,created_at,updated_at) values(u,'Outside','',1,1);
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.notes(user_id,title,body,ai_generated,created_at,updated_at) values(u,'Draft','',true,1,1);
  assert not exists(select from public.workflow_events);
  insert into public.notes(user_id,title,body,created_at,updated_at) values(u,'New','',1,1);
  assert public.workflow_when(null,'due','{}')->'people'=jsonb_build_array(u);
  perform public.workflow_when(u,'tick','{}');
  assert (select count(*)=1 from public.workflow_runs);
  update public.workflows set schedule_last=now()-interval '61 minutes';
  perform public.crew(u,null,'cap','{"cap":29}');
  insert into public.notes(user_id,title,body,created_at,updated_at) values(u,'New','',1,1);
  perform public.workflow_when(u,'tick','{}');
  assert (select schedule_note='limit' from public.workflows);
  perform public.crew(u,null,'cap','{"cap":100}');
  insert into public.goals(user_id,title,created_at,updated_at) values(u,'Read',1,1);
  perform public.workflow_when(u,'event',a||'{"revision":3,"event":"goal"}');
  assert (select due>=now()+interval '168 hours' from public.workflow_events);
  update public.workflow_events set due=now();
  update public.goals set progress_percent=20;
  assert (select due>=now()+interval '168 hours' from public.workflow_events);
  update public.workflow_events set due=now();
  update public.account_preferences set tier=20 where user_id=u;
  perform public.workflow_when(u,'tick','{}');
  assert (select count(*)=1 from public.workflow_runs);
  update public.account_preferences set tier=50 where user_id=u;
  update public.goals set progress_percent=30;
  update public.workflow_events set due=now();
end \$\$;
reset role;
update public.account_gate set is_active=false;
select public.workflow_when('$owner','tick','{}');
update public.account_gate set is_active=true,deleted_at=1;
select public.workflow_when('$owner','tick','{}');
do \$\$ begin assert (select count(*)=1 from public.workflow_runs); end \$\$;
update public.account_gate set deleted_at=null;
set role project_admin;
select public.workflow_when('$owner','tick','{}');
do \$\$ begin
  assert (select count(*)=2 from public.workflow_runs);
  assert (select event_last->>'kind'='goal' from public.workflows);
  assert not exists(select from public.workflow_events);
end \$\$;
SQL
echo "Events, concurrent ticks, approval, Stop all, hour, limit, plan and account passed"
apply insforge/undo/workflow_events.sql
apply insforge/migrations/*_workflow-events.sql
sql -c "select name from public.workflows where event_revision is null and steps->0->>'words'='Send the plan' and event_kind='goal'" | grep '^Garden$'
echo "Undo and reapply kept steps and choices off"
