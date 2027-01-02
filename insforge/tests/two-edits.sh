#!/usr/bin/env bash
# Test both the old and checked writer on an isolated database.
# Always starts a private, socket-only cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55719}" PGUSER=postgres PGDATABASE=tempo_test
PGHOST=$(mktemp -d)
export PGHOST
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" start >/dev/null
trap 'pg_ctl -D "$PGHOST/data" stop >/dev/null' EXIT
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
migrate() { sql -1 -c 'set role project_admin' -f "$1"; }
fix=insforge/migrations/20261231210800_two-edits.sql
createdb "$PGDATABASE"
sql -1 -f scripts/insforge-local/stub.sql
for file in insforge/migrations/*.sql; do [[ $file < $fix ]] && migrate "$file"; done
migrate "$fix"
sql <<'SQL'
do $$
declare
  u uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  n uuid;
  t uuid;
  a jsonb;
  h jsonb;
begin
  insert into auth.users(id,email) values(u,'a@example.invalid'),(other,'b@example.invalid');
  insert into notes(user_id,title,body,created_at,updated_at) values(u,'first','start',1,1) returning id into n;
  a := jsonb_build_object('noteId',n,'title','second','body','start','tasks','[]'::jsonb);
  assert public.flow_pages(u,'save_tasks',a,'start') ->> 'saved' = 'true';
  a := a || '{"body":"end"}';
  assert public.flow_pages(u,'save_tasks',a,'start',previous_title=>'first') ->> 'error' = 'stale';
  assert public.flow_pages(u,'save_tasks',a,'start',previous_title=>'second') ->> 'saved' = 'true';
  assert public.flow_pages(u,'save_tasks',a,'start',previous_title=>'second') ->> 'saved' = 'true';
  assert public.flow_pages(u,'save_tasks',a || '{"body":"late"}','start',previous_title=>'second') ->> 'error' = 'stale';
  assert (select body='end' from notes where id=n);
  insert into tasks(user_id,title,description,status,priority,created_at,updated_at)
    values(u,'old','note','todo','medium',1,1) returning id into t;
  update tasks set title='new',description=null where id=t;
  h := public.flow_pages(u,'versions','{}',edit_history=>true)->'items'->0;
  assert h#>>'{words,title}'='old';
  assert public.flow_pages(other,'restore_version',h,edit_history=>true)->>'error'='missing';
  assert public.flow_pages(u,'restore_version',h,edit_history=>true)->>'saved'='true';
  assert (select title='old' and description='note' from tasks where id=t);
  update tasks set checklist='[{"id":"one","text":"First step","completed":false}]' where id=t;
  update tasks set checklist='[]' where id=t;
  h := public.flow_pages(u,'versions','{}',edit_history=>true)->'items'->0;
  assert h#>>'{words,checklist,0,text}'='First step';
  assert public.flow_pages(u,'restore_version',h,edit_history=>true)->>'saved'='true';
  assert (select checklist#>>'{0,text}'='First step' from tasks where id=t);
  insert into calendar_events(user_id,title,start_date,end_date,created_at,updated_at)
    values(u,'Meeting','2030-01-01','2030-01-02',1,1);
  insert into habits(user_id,name,cadence,created_at,updated_at) values(u,'Walk','daily',1,1);
  insert into goals(user_id,title,description,created_at,updated_at) values(u,'Read','More books',1,1);
  update calendar_events set title='Meeting moved' where user_id=u;
  update habits set name='Walk outside' where user_id=u;
  update goals set description='More poems' where user_id=u;
  for h in select value from jsonb_array_elements(public.flow_pages(u,'versions','{}',edit_history=>true)->'items')
    where value->>'kind' in ('habits','goals','calendar_events')
  loop
    assert public.flow_pages(u,'restore_version',h,edit_history=>true)->>'saved'='true';
  end loop;
  assert (select title='Meeting' from calendar_events where user_id=u);
  assert (select name='Walk' from habits where user_id=u);
  assert (select description='More books' from goals where user_id=u);
  -- Equal words can still need a first index of an imported inline task.
  insert into notes(user_id,title,body,created_at,updated_at) values(u,'Imported','block',1,1) returning id into n;
  a := jsonb_build_object('noteId',n,'title','Imported','body','block','tasks',
    '[{"source":"block","start":1,"existing":true,"block":{"id":"imported","data":{"title":"First task","status":"todo"}}}]'::jsonb);
  assert public.flow_pages(u,'save_tasks',a,'block',previous_title=>'Imported')->>'saved'='true';
  assert (select count(*)=1 from public.page_tasks where note_id=n);
  assert not has_table_privilege('authenticated','public.edit_versions','select');
end $$;
SQL
migrate insforge/undo/two-edits.sql
migrate "$fix"
[[ $(sql -c 'select count(*) from public.edit_versions') -ge 2 ]]
echo 'Checked save, legacy save, history, isolation, undo and reapply passed'
