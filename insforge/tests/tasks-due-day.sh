#!/usr/bin/env bash
# Standalone companion to tasks-due-day.sql: the migration and its undo on a database that already has rows.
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
fix=insforge/migrations/20261228100000_tasks-due-day.sql
createdb "$PGDATABASE"
sql -1 -f scripts/insforge-local/stub.sql
for file in insforge/migrations/*.sql; do [[ $file < $fix ]] && migrate "$file"; done
functions() { sql -c "select md5(string_agg(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,''),'' order by p.oid::regprocedure::text))
  from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f'"; }
# Everything that was there before, without the new column.
rows() { sql -c "select id,user_id,title,status,due_at,do_on,updated_at from public.tasks order by title"; }

# Two old rows: a day that was saved in Berlin and an hour. Neither gets a day.
sql <<'SQL'
insert into auth.users(email) values('old@example.invalid');
insert into public.tasks(user_id,title,status,priority,due_at,created_at,updated_at)
  select id,'Old day','todo','medium',1798498800000,1,1 from auth.users
  union all select id,'Old hour','todo','medium',1798552800000,1,1 from auth.users;
SQL
before=$(functions); old=$(rows)
migrate "$fix"
[[ $(rows) == "$old" ]] || { echo 'The migration changed a row'; exit 1; }
[[ $(sql -c 'select count(*) from public.tasks where due_on is not null') == 0 ]] || { echo 'The migration guessed a day'; exit 1; }
[[ $(functions) != "$before" ]]
sql -f insforge/tests/tasks-due-day.sql
sql -c "update public.tasks set due_on='2026-12-29' where title='Old day'"
migrate insforge/undo/tasks_due-day.sql
[[ $(rows) == "$old" ]] || { echo 'The undo changed a row'; exit 1; }
[[ $(functions) == "$before" ]] || { echo 'The undo did not restore every function'; exit 1; }
[[ $(sql -c 'select count(*) from public.tasks where due_on_undo is not null') == 1 ]] || { echo 'The undo lost a day'; exit 1; }
[[ $(sql -c "select count(*) from pg_trigger where tgname like 'tasks_due_day%'") == 0 ]]
sql -c "update public.tasks set due_at=due_at+1 where title='Old day'"
migrate "$fix"
sql -f insforge/tests/tasks-due-day.sql
for file in insforge/tests/today-by-day.sql; do sql -f "$file"; done
echo 'OK tasks-due-day: migration, undo and migration again'
