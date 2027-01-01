#!/usr/bin/env bash
# Two writers on the same proposal, and a round trip with real rows.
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
fix=insforge/migrations/20261231211700_suggestion-edits.sql
createdb "$PGDATABASE"
sql -1 -f scripts/insforge-local/stub.sql
for file in insforge/migrations/*.sql; do [[ $file < $fix ]] && migrate "$file"; done
u=$(sql -c "insert into auth.users(email) values('editor@example.invalid') returning id")
propose() {
  sql -c "select public.flow_proposal('$u','propose',
    '{\"from\":{\"area\":\"capture\"},\"items\":[{\"kind\":\"$1\",\"title\":\"Draft\",\"confidence\":1,\"payload\":$2}]}')
    #>> '{proposals,0,id}'"
}
task='{"title":"Draft"}'
event='{"title":"Trip","startDate":"2027-01-05","endDate":"2027-01-06"}'
block='{"title":"Write","localDate":"2027-01-02","startMinute":540,"durationMinutes":25,"startsAtMs":1798880400000,"endsAtMs":1798881900000}'
accept() { echo "select public.flow_proposal('$u','accept','{\"id\":\"$id\"$1}')->>'savedId'"; }
undo="select public.flow_proposal('$u','undo',jsonb_build_object('id',id))"
for kind in task event block; do
  id=$(propose "$kind" "${!kind}")
  [[ -n $id && $(sql -c "$(accept '')") == "$id" ]]
done

# Compare every saved value and the exact definitions and grants across the round trip.
rows() {
  for table in flow_proposals tasks calendar_events time_blocks; do
    sql -c "select row_to_json(t) from public.$table t order by id"
  done
}
functions() {
  sql -c "select pg_get_functiondef(oid),proacl from pg_proc where pronamespace='public'::regnamespace
    and proname like 'flow_proposal%' order by oid"
}
saved=$(rows)
before=$(functions)
migrate "$fix"
[[ $(rows) == "$saved" ]]
after=$(functions)
[[ $after != "$before" ]]
migrate insforge/undo/suggestion_edits.sql
[[ $(rows) == "$saved" && $(functions) == "$before" ]]
sql -c 'begin; set local role project_admin' -f insforge/undo/*_calendar-restore-agent.sql \
  -f insforge/undo/task_review.sql -f insforge/undo/*_calendar-pairs.sql -c rollback
migrate "$fix"
[[ $(rows) == "$saved" && $(functions) == "$after" ]]
echo 'Migration, undo and reapply preserved all rows and restored definitions and grants'

failures=0
check() {
  local actual
  actual=$(sql -c "$1")
  if [[ $actual != "$2" ]]; then
    echo "$3: expected $2, got $actual"
    failures=$((failures+1))
  fi
}
# Hold the first write until the second connection actually waits on it.
race() {
  local holder pid first second blocked
  coproc WRITER { sql; }
  holder=$WRITER_PID
  echo "begin; $1; select pg_backend_pid();" >&"${WRITER[1]}"
  read -rt 10 first <&"${WRITER[0]}"
  read -rt 10 pid <&"${WRITER[0]}"
  [[ $first == "$id" ]]
  sql -c "$2" >"$PGHOST/reply" &
  second=$!
  for ((i=0;i<200;i++)); do
    blocked=$(sql -c "select exists(select from pg_stat_activity where $pid=any(pg_blocking_pids(pid)))")
    [[ $blocked == t ]] && break
    sleep 0.02
  done
  printf 'commit;\n\\q\n' >&"${WRITER[1]}"
  wait "$holder"
  wait "$second"
  [[ $blocked == t ]] || { echo "$3 did not wait for the writer"; exit 1; }
  if [[ $(cat "$PGHOST/reply") != stale ]]; then
    echo "$3: expected stale, got $(cat "$PGHOST/reply")"
    failures=$((failures+1))
  fi
}
id=$(propose task "$task")
a=$(accept ',"payload":{"title":"First"}')
b="select public.flow_proposal('$u','accept','{\"id\":\"$id\",\"payload\":{\"title\":\"Second\"}}')->>'error'"
race "$a" "$b" 'competing edit'
check "$b" stale 'later edit'
check "$a" "$id" 'retry'
check "$(accept '')" "$id" 'plain accept'
check "select string_agg(title,',') from tasks where user_id='$u' and title<>'Draft'" First 'one saved task'

for kind in task event block; do
  case $kind in
    task) table=tasks ;;
    event) table=calendar_events ;;
    block) table=time_blocks ;;
  esac
  id=$(sql -c "select id from flow_proposals where kind='$kind' and title<>'First'")
  check "$undo #>> '{proposal,status}' from flow_proposals where id='$id'" undone "$kind undo"
  check "select deleted_at is not null from $table where id='$id'" t "$kind hidden"
  id=$(propose "$kind" "${!kind}")
  check "$(accept '')" "$id" "$kind accept"
  request="select public.flow_proposal('$u','undo','{\"id\":\"$id\"}')->>'error'"
  race "update $table set title='Changed',updated_at=updated_at+1 where id='$id' returning id" "$request" "$kind undo during edit"
  check "$request" stale "$kind later undo"
  check "select title from $table where id='$id' and deleted_at is null" Changed "$kind kept"
  check "select status from flow_proposals where id='$id'" accepted "$kind decision"
done
[[ $failures == 0 ]]
echo 'Suggestion edits passed'
