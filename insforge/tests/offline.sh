#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="/usr/lib/postgresql/16/bin:$PATH" LC_ALL=C PGUSER=postgres PGDATABASE=offline_test
unset PGSERVICE PGHOSTADDR
export PGHOST
PGHOST=$(mktemp -d)
initdb -A trust -U postgres -E UTF8 -D "$PGHOST/db" >/dev/null
pg_ctl -D "$PGHOST/db" -l "$PGHOST/log" -o "-h '' -k $PGHOST" start >/dev/null
trap 'pg_ctl -D "$PGHOST/db" stop >/dev/null' EXIT
createdb "$PGDATABASE"
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
apply() { sql -1 -c 'set role project_admin' -f "$1"; }
sql -1 -f scripts/insforge-local/stub.sql
for f in insforge/migrations/*.sql; do apply "$f"; done
apply insforge/undo/offline.sql
apply insforge/migrations/20270101030100_offline.sql
sql <<'SQL'
do $$
declare
  u uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  i uuid := gen_random_uuid();
  a jsonb := jsonb_build_object('owner',u,'token',gen_random_uuid(),'kind','task','id',i,'words','Tea','status','todo');
  kind text;
  edit jsonb;
  restore jsonb;
  duplicate jsonb;
begin
  insert into auth.users(id,email) values(u,'tea@example.invalid'),(v,'cup@example.invalid');
  assert not has_function_privilege('authenticated','public.flow_offline(uuid,text,jsonb)','execute');
  assert not has_table_privilege('anon','offline_receipts','select');
  assert flow_offline(v,'save',a) ? 'error';
  assert flow_offline(u,'save',a) ? 'saved';
  assert flow_offline(u,'save',a) ? 'saved';
  assert flow_offline(v,'read','{}')->'rows'='[]'::jsonb;
  update tasks set title='Cup' where id=i;
  a := a || jsonb_build_object('token',gen_random_uuid(),'before',a,'words','Plate');
  assert flow_offline(u,'save',a)#>>'{conflict,words}'='Cup';
  a := jsonb_set(a,'{before,words}','"Cup"');
  assert flow_offline(u,'save',a) ? 'saved';
  assert (select title='Plate' from tasks where id=i);
  -- A fabricated matching before must never create or replace a title.
  a := a || jsonb_build_object('token',gen_random_uuid(),'words','Write essay on suicide prevention',
    'before',jsonb_build_object('words','Write essay on suicide prevention','status','todo'),'status','done');
  assert flow_offline(u,'save',a)#>>'{conflict,words}'='Plate';
  assert (select title='Plate' and status='todo' from tasks where id=i);
  update tasks set title=a->>'words' where id=i;
  assert flow_offline(u,'save',a) ? 'saved';
  assert (select status='done' and title=a->>'words' from tasks where id=i);
  edit := a || jsonb_build_object('token',gen_random_uuid(),'before',a,'words','Read the chapter');
  assert flow_offline(u,'save',edit) ? 'saved';
  restore := a || jsonb_build_object('token',gen_random_uuid(),'before',edit,'undoOf',edit->>'token');
  assert flow_offline(u,'restore',restore || '{"words":"invented"}') ? 'error';
  assert flow_offline(u,'restore',restore || jsonb_build_object('undoOf',gen_random_uuid())) ? 'error';
  assert flow_offline(u,'restore',restore) ? 'saved';
  assert flow_offline(u,'restore',restore) ? 'saved';
  assert (select title=a->>'words' from tasks where id=i);
  duplicate := (a - 'before') || jsonb_build_object('token',gen_random_uuid(),'id',gen_random_uuid(),'copyFrom',i);
  assert flow_offline(u,'copy',duplicate || '{"words":"invented"}') ? 'error';
  assert flow_offline(v,'copy',duplicate || jsonb_build_object('owner',v)) ? 'error';
  assert flow_offline(u,'copy',duplicate) ? 'saved';
  assert flow_offline(u,'copy',duplicate) ? 'saved';
  assert (select count(*)=2 from tasks where user_id=u and title=a->>'words');
  delete from tasks where id=(duplicate->>'id')::uuid;
  foreach kind in array array['journal','brain-dump','focus'] loop
    a := jsonb_build_object('owner',u,'token',gen_random_uuid(),'id',gen_random_uuid(),'kind',kind,'words','1000','day','2026-12-29','changed',1000);
    assert flow_offline(u,'save',a) ? 'saved';
    assert flow_offline(u,'save',a) ? 'saved';
  end loop;
  assert jsonb_array_length(flow_offline(u,'read','{}')->'rows')=4;
  delete from auth.users where id=u;
  assert not exists(select from offline_receipts);
end $$;
select 'offline up, down, up and fixture passed';
SQL
