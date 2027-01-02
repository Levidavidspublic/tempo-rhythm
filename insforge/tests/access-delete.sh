#!/usr/bin/env bash
# Companion to access-delete.sql: what two connections do at one moment. Always a private, socket-only cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55578}" PGUSER=postgres PGDATABASE=postgres
tmp_root=$(cd -- "${TMPDIR:-/tmp}" && pwd -P)
readonly tmp_root
cleanup() {
  local status=$?
  if [[ -n ${PGHOST:-} && $PGHOST == "$tmp_root"/tempo.?????????? && ${PGHOST%/*} == "$tmp_root" ]]; then
    if [[ ! -f $PGHOST/data/postmaster.pid ]] || pg_ctl -D "$PGHOST/data" -m fast -w stop >/dev/null; then
      rm -rf -- "$PGHOST" || :
    fi
  fi
  exit "$status"
}
PGHOST=$(mktemp -d "$tmp_root/tempo.XXXXXXXXXX")
trap cleanup EXIT
readonly PGHOST
export PGHOST
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" -w start >/dev/null

sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
migrate() { sql -1 -c 'set role project_admin' -f "$1" >/dev/null 2>"$PGHOST/out" || { cat "$PGHOST/out"; exit 1; }; }
sql -1 -f scripts/insforge-local/stub.sql >/dev/null
for file in insforge/migrations/*.sql; do migrate "$file"; done

people() {
  sql <<'SQL'
insert into auth.users(email,email_verified) select n||'@example.invalid',true from unnest(array['goes','stays','boss','second']) n;
update public.account_gate set approval_status='approved',is_active=true;
insert into public.profiles(user_id,onboarded_at,created_at,updated_at) select id,1,1,1 from auth.users on conflict (user_id) do update set onboarded_at=1;
SQL
}
# Waits until another connection waits for a lock, so the two really meet.
met() {
  for _ in $(seq 100); do
    [ "$(sql -c "select count(*) from pg_locks where not granted")" != 0 ] && return
    sleep 0.1
  done
  echo "the two connections never met"; exit 1
}
wait_open() {
  local deadline=$((SECONDS + 10))
  until grep -qx open "$PGHOST/first"; do
    if ! kill -0 "$1" 2>/dev/null || (( SECONDS >= deadline )); then
      cat "$PGHOST/first" >&2
      echo "Deletion did not open" >&2
      return 1
    fi
    sleep 0.05
  done
}
# Holds a deletion open, runs a statement beside it, then lets the deletion go through. Prints what the statement said.
beside() {
  mkfifo "$PGHOST/hold"
  sql <"$PGHOST/hold" >"$PGHOST/first" 2>&1 & local first=$!
  exec 7>"$PGHOST/hold"
  echo "set role project_admin; begin; $1; select 'open';" >&7
  wait_open "$first" || exit 1
  sql -c "set role project_admin" -c "$2" >"$PGHOST/second" 2>&1 & local second=$!
  met
  echo "commit;" >&7; exec 7>&-
  wait $first; wait $second || true
  rm "$PGHOST/hold"; cat "$PGHOST/second"
}
goes="delete from auth.users where email='goes@example.invalid'"
tick="select flow_reach('00000000-0000-0000-0000-000000000000','tick','{\"now\":1800000000000}')->>'failed'"

people
[ "$(beside "$goes" "$tick")" = 0 ] || { echo "a tick failed for someone who went"; exit 1; }
[ "$(sql -c "select (select count(*) from auth.users where email like 'goes%'), count(*) from outreach_settings")" = "0|3" ]
echo "ok a tick beside a deletion: nothing failed, no row for who went, a row for each of the three others"

sql -c "update account_gate set role='admin' where user_id in (select id from auth.users where email in ('boss@example.invalid','second@example.invalid'))"
said=$(beside "delete from auth.users where email='boss@example.invalid'" "delete from auth.users where email='second@example.invalid'")
case "$said" in *"The last admin cannot be deleted"*) ;; *) echo "both admins went: $said"; exit 1;; esac
[ "$(sql -c "select count(*) from account_gate where role='admin'")" = 1 ]
echo "ok two admins at one moment: one stays"

# While a deletion holds the row, the server's look does not wait for it. It says that the row is there, and no more.
sql -c "insert into auth.users(email,email_verified) values('looked@example.invalid',true)"
id=$(sql -c "select id from auth.users where email='looked@example.invalid'")
look() { sql -c "set statement_timeout='5s'; set role project_admin" -c "select r::text from flow_access('00000000-0000-0000-0000-000000000000','person_here','{\"id\":\"$id\"}') r"; }
[ "$(look)" = '{"here": true}' ]
mkfifo "$PGHOST/hold"
sql <"$PGHOST/hold" >"$PGHOST/first" 2>&1 & first=$!
exec 7>"$PGHOST/hold"
echo "set role project_admin; begin; delete from auth.users where id='$id'; select 'open';" >&7
wait_open "$first" || exit 1
said=$(look)
echo "commit;" >&7; exec 7>&-; wait $first; rm "$PGHOST/hold"
[ "$said" = '{"here": true}' ] || { echo "a look beside a deletion said: $said"; exit 1; }
[ "$(look)" = '{"here": false}' ]
echo "ok a look beside a deletion does not wait, and afterwards it says that the account is gone"

# The same tick without this migration, to show that the first check can fail.
migrate insforge/undo/access_delete.sql
sql -c "insert into auth.users(email,email_verified) values('goes@example.invalid',true)" -c "update account_gate set approval_status='approved',is_active=true" \
  -c "insert into profiles(user_id,onboarded_at,created_at,updated_at) select id,1,1,1 from auth.users on conflict (user_id) do update set onboarded_at=1"
[ "$(beside "$goes" "$tick")" = 1 ] && echo "ok without the migration that tick reports a failure"
