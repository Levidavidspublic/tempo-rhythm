#!/usr/bin/env bash
# Standalone companion to person-gone.sql. Always start a private, socket-only
# cluster. The normal InsForge fixture runner already covers project_admin.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55593}" PGUSER=postgres
PGHOST=$(mktemp -d)
export PGHOST
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" start
trap 'pg_ctl -D "$PGHOST/data" stop' EXIT

sql() { psql -X -qw -v ON_ERROR_STOP=1 "$@"; }
migrate() { sql -1 -c "set role $owner" -f "$1"; }
fix=insforge/migrations/20261227160000_person-gone.sql
for owner in project_admin postgres; do
  echo "Migration owner: $owner"
  export PGDATABASE="test_$owner"
  createdb "$PGDATABASE"
  sql -1 -f scripts/insforge-local/stub.sql
  for file in insforge/migrations/*.sql; do migrate "$file"; done
  sql -f insforge/tests/person-gone.sql
  migrate "$fix"
  sql <<'SQL'
insert into auth.users(email) values ('existing@example.invalid');
insert into public.coach_settings(user_id,created_at,updated_at) select id,1,1 from auth.users;
SQL
  migrate insforge/undo/person_gone.sql
  sql <<'SQL'
do $$
begin
  if exists (select from pg_constraint where conname='tempo_person_owner_fk')
     or (select count(*) from pg_constraint where confdeltype='a' and conname in
       ('sources_conversation_id_fkey','source_links_conversation_id_fkey',
        'source_links_source_id_fkey','source_chunks_source_id_fkey')) <> 4 then
    raise exception 'Undo did not restore original foreign keys';
  end if;
  if has_table_privilege('project_admin','public.coach_settings','delete')
     or exists (select from pg_trigger where tgname in
       ('tempo_require_person_gone','tempo_proposal_delete_begin','tempo_proposal_delete_end')) then
    raise exception 'Undo did not restore original protections';
  end if;
end $$;
SQL
  # Legacy orphans survive both applications, but new orphans must fail.
  sql -c "insert into public.rooms(user_id,title) values(gen_random_uuid(),'Legacy')"
  migrate "$fix"
  migrate "$fix"
  sql <<'SQL'
do $$
begin
  if (select count(*) from public.rooms where title='Legacy') <> 1 then raise exception 'Lost legacy room'; end if;
  begin
    insert into public.rooms(user_id,title) values(gen_random_uuid(),'New');
    raise exception 'Allowed new orphan';
  exception when foreign_key_violation then null;
  end;
  if (select count(*) from public.coach_settings) <> 1 then raise exception 'Lost existing settings'; end if;
end $$;
set role project_admin;
delete from auth.users where email='existing@example.invalid';
reset role;
do $$
begin
  if exists (select from public.coach_settings) then raise exception 'Left existing settings'; end if;
end $$;
SQL
  sql -f insforge/tests/person-gone.sql
done
