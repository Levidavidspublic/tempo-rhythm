#!/usr/bin/env bash
# Hold an email decision open across signup or admission on a private socket.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55578}" PGUSER=postgres PGDATABASE=postgres
PGHOST=$(mktemp -d)
export PGHOST
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" -w start >/dev/null
trap 'pg_ctl -D "$PGHOST/data" -m fast stop >/dev/null' EXIT

sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
migrate() { sql -1 -c 'set role project_admin' -f "$1" >/dev/null 2>"$PGHOST/out" || { cat "$PGHOST/out"; exit 1; }; }
sql -1 -f scripts/insforge-local/stub.sql >/dev/null
for file in insforge/migrations/*.sql; do migrate "$file"; done

boss=$(sql -c "insert into auth.users(email,email_verified) values('chief@example.invalid',true) returning id")
sql -c "update account_gate set role='admin',approval_status='approved',is_active=true where user_id='$boss'"
# The second session must actually queue for the address, even when there
# is no visible gate yet. A conflicting row lock would not prove this.
race() {
  local name=$1 first=$2 second=$3
  local address="$name@Example.invalid" id
  id=$(sql -c 'select gen_random_uuid()')
  sql -c "select flow_access('$boss','preapprove_email',jsonb_build_object('email',lower('$address')))" >/dev/null
  local signup="insert into auth.users(id,email,email_verified) values('$id','$address',true); insert into age_statements(user_id,confirmed_at) values('$id',now())"
  local decline="select flow_access('$boss','decline',jsonb_build_object('email',upper('$address')))"
  local remove="select flow_access('$boss','remove_address',jsonb_build_object('email',upper('$address'),'confirmed',true))"
  if [[ $second == remove ]]; then sql -c "$decline" >/dev/null; fi
  local admit="select flow_access('00000000-0000-0000-0000-000000000000','admit',jsonb_build_object('id','$id'))"
  if [[ $first != signup && $second != signup ]]; then
    sql -c "$signup"
    if [[ ${4:-email} == id ]]; then
      decline="select flow_access('$boss','decline',jsonb_build_object('id','$id'))"
    fi
  fi
  coproc holder { sql; }
  local pid=$holder_PID
  echo "set role project_admin; begin; ${!first}; select 'held';" >&"${holder[1]}"
  local line reply=
  while read -rt 10 line <&"${holder[0]}"; do
    [[ $line == held ]] && break
    reply=$line
  done
  if [[ $first == admit ]]; then [[ $reply == '{"admitted": true}' ]]; fi
  [[ $line == held ]]
  sql -c "set statement_timeout='15s'; set role project_admin" -c "${!second}" >"$PGHOST/reply" &
  local waiter=$!
  for _ in {1..100}; do
    if [[ $(sql -c "select exists(select from pg_locks where locktype='advisory' and not granted)") == t ]]; then
      break
    fi
    if ! kill -0 "$waiter" 2>/dev/null; then echo "$second bypassed $first"; exit 1; fi
    sleep .05
  done
  [[ $(sql -c "select exists(select from pg_locks where locktype='advisory' and not granted)") == t ]]
  echo 'commit; \q' >&"${holder[1]}"
  wait "$pid"
  wait "$waiter"
  if [[ $second == remove ]]; then grep -qx '{"error": "conflict"}' "$PGHOST/reply"; fi
  if [[ $second == admit ]]; then grep -qx '{"admitted": false}' "$PGHOST/reply"; fi
  [[ $(sql -c "select state from access_emails where email=lower('$address')") == declined ]]
  [[ $(sql -c "$admit" | tail -1) == '{"admitted": false}' ]]
  [[ $(sql -c "select approval_status from account_gate where user_id='$id'") == revoked ]]
  echo "ok $first then $second (${4:-email})"
}
race one decline signup
race two signup decline
race three decline admit
race four admit decline
race five decline admit id
race six admit decline id
race seven signup remove
