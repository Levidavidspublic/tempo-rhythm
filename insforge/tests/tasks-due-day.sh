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
  from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname<>'tasks_due_day_set_aside'"; }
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
check() { [[ $(sql -c "select $1") == "$2" ]] || { echo "Wrong after $3: $1 is not $2"; exit 1; }; }
day="(select due_on from public.tasks where title="
aside="(select due_on_undo from public.tasks where title="
undo() {
  migrate insforge/undo/tasks_due-day.sql
  [[ $(functions) == "$before" ]] || { echo "Undo $1 did not restore every function"; exit 1; }
}
migrate "$fix"
[[ $(rows) == "$old" ]] || { echo 'The migration changed a row'; exit 1; }
check "(select count(*) from public.tasks where due_on is not null)" 0 'the migration'
sql -f insforge/tests/tasks-due-day.sql
sql <<'SQL'
insert into public.user_preferences(user_id,time_zone,created_at,updated_at) select id,'Europe/Berlin',1,1 from auth.users;
update public.tasks set due_on='2026-12-29' where title='Old day';
insert into public.tasks(user_id,title,status,priority,due_on,created_at,updated_at)
  select id,t,'todo','medium','2026-12-30',1,1 from auth.users,unnest(array['Moved','Same moment','There and back','Cleared','Renamed']) t;
SQL
new=$(rows)
undo one
[[ $(rows) == "$new" ]] || { echo 'The undo changed a row'; exit 1; }
# The older code runs in between and knows only the moment.
sql <<'SQL'
update public.tasks set due_at=due_at+3600000 where title in ('Moved','There and back');
update public.tasks set due_at=due_at-3600000 where title='There and back';
update public.tasks set due_at=due_at where title='Same moment';
update public.tasks set due_at=null where title='Cleared';
update public.tasks set title='Renamed too' where title='Renamed';
SQL
new=$(rows)
for round in two three four; do
  migrate "$fix"
  [[ $(rows) == "$new" ]] || { echo "Migration $round changed a row"; exit 1; }
  sql -f insforge/tests/tasks-due-day.sql
  check "$day'Old day')" 2026-12-29 "migration $round"
  check "$day'Renamed too')" 2026-12-30 "migration $round"
  check "(select count(*) from public.tasks where due_on is not null)" 2 "migration $round"
  undo $round
  check "$aside'Old day')" 2026-12-29 "undo $round"
done
migrate "$fix"
sql -f insforge/tests/tasks-due-day.sql
sql -f insforge/tests/today-by-day.sql
echo 'OK tasks-due-day: five migrations and four undos'
