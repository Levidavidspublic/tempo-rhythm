#!/usr/bin/env bash
# Run with PostgreSQL tools on PATH as an ordinary user. No network or existing database.
set -euo pipefail
cd "$(dirname "$0")"
. ./owner.sh
for address in '' ' ' 'two words@example.test' 'missing.domain' 'a@' 'a..b@example.test' 'a@-example.test'; do
  if valid_owner "$address"; then exit 1; fi
done
valid_owner Owner+tag@example.test
unset TEMPO_OWNER_EMAIL
if choose_owner '' </dev/null 2>/dev/null; then exit 1; fi
if TEMPO_OWNER_EMAIL=other@example.test choose_owner owner@example.test 2>/dev/null; then exit 1; fi
choose_owner owner@example.test
test "$TEMPO_OWNER_EMAIL" = owner@example.test
export PGHOST=$(mktemp -d) PGUSER=postgres PGDATABASE=postgres
export PGDATA="$PGHOST/data"
initdb -U postgres --locale=C --encoding=UTF8 >/dev/null
start_db() { pg_ctl -l /dev/null -o "-k $PGHOST -h '' -c shared_buffers=16MB" -w start >/dev/null; }
stop_db() { pg_ctl -m fast -w stop >/dev/null; }
start_db
trap stop_db EXIT
sql() { psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create schema auth;
create table auth.users(id int primary key, email text, email_verified boolean);
create table account_gate(user_id int primary key, role text default 'user',
 approval_status text default 'pending', is_active boolean default true,
 deleted_at bigint, approval_updated_by text, approval_updated_at bigint, updated_at bigint);
insert into auth.users values (1,'early@example.test',true),(2,'Owner@example.test',false);
insert into account_gate(user_id) values(1),(2);
SQL
state() { sql -v owner="$1" -f owner.sql; }
test "$(state '')" = waiting
test "$(state owner@example.test)" = waiting
sql -c 'update auth.users set email_verified=true where id=2'
test "$(state '')" = waiting
test "$(state absent@example.test)" = waiting
sql -c "update account_gate set approval_status='revoked' where user_id=2"
test "$(state owner@example.test)" = waiting
sql -c "update account_gate set approval_status='pending', is_active=false where user_id=2"
test "$(state owner@example.test)" = waiting
sql -c "update account_gate set is_active=true, deleted_at=1 where user_id=2"
test "$(state owner@example.test)" = waiting
sql -c "update account_gate set deleted_at=null where user_id=2"
test "$(state owner@example.test)" = close
test "$(state early@example.test)" = close
test "$(sql -c "select user_id from account_gate where role='admin' and approval_status='approved'")" = 2
test "$(sql -c "select approval_status from account_gate where user_id=1")" = pending
sql <<'SQL'
create table tasks as select n, '雪 — task ' || n as words from generate_series(1,40) n;
create table pages as select n, 'café ' || n || chr(10) || 'end' as words from generate_series(1,15) n;
SQL
snapshot() { sql -c 'select * from tasks order by n; select * from pages order by n; select * from auth.users order by id; select * from account_gate order by user_id'; }
expected=$(snapshot)
stop_db
start_db
test "$(snapshot)" = "$expected"
db_tool() { "$@"; }
. ./archive.sh
mkdir "$PGHOST/uploads" "$PGHOST/fresh"
printf 'sample 雪\n' > "$PGHOST/uploads/file"
save_data "$PGHOST/uploads" "$PGHOST"
createdb fresh
export PGDATABASE=fresh
load_data "$PGHOST/fresh" "$PGHOST"
cmp "$PGHOST/uploads/file" "$PGHOST/fresh/file"
test "$(snapshot)" = "$expected"
test "$(state early@example.test)" = close
echo 'Owner, restart and fresh restore match.'
