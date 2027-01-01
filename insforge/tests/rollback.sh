#!/usr/bin/env bash
# Full December round trip on a private socket. Also exercise the older
# approval validator and the source-only rollback in isolation.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C PGUSER=postgres PGDATABASE=postgres
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55539}"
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
sql() { psql -X -qwAt -v ON_ERROR_STOP=1 "$@" >/dev/null; }
apply() { sql -1 -c "set role $role" -f "$1"; }
all=()
part=()
for f in insforge/migrations/*.sql; do
  name=${f##*/}
  # The fixture directory covers the current schema, including the release joins.
  all+=("$f")
  if [[ ${name:0:14} > 20261218169999 ]]; then part+=("$f"); fi
done
install_schema() {
  sql -1 -f scripts/insforge-local/stub.sql
  for f in "${all[@]}"; do apply "$f"; done
  echo "Applied ${#all[@]} migrations as $role"
}
undo() {
  local name=${1##*/} slug
  slug=${name:15}
  case $slug in
    calendars.sql|search.sql|modes.sql|medtimes.sql|accounts.sql) slug=$name ;;
    crew-history.sql|crew-recipients.sql|crew-allowlist.sql|dashboard-requests.sql|part-rooms.sql|part-looks.sql) ;;
    transfer.sql|private-pages.sql|quiet.sql|who-answers.sql|site-budget.sql|own-keys.sql|domains.sql|domain-owner.sql|visible-fresh.sql) slug=$name ;;
    tempo-*) slug=${slug//-/_} ;;
    self-import.sql) slug=self_1-import.sql ;;
    self-chain.sql) slug=self_2-chain.sql ;;
    self-check.sql) slug=self_3-check.sql ;;
    today-by-day.sql|coach-answers.sql|task-reminders.sql) slug=$name ;;
    finished-time.sql|calendar-pairs.sql|work-hours.sql|repeat-events.sql|calendar-restore-agent.sql|reminder-move.sql) slug=$name ;;
    agent-links.sql|connected-accounts.sql|account-reconnect.sql|connect-retry.sql|account-retry.sql|personal-display.sql) slug=${name//-/_} ;;
    access-remove-address.sql) slug=access_remove_address.sql ;;
    dashboards.sql|two-edits.sql) ;;
    *) slug=${slug/-/_} ;;
  esac
  apply "insforge/undo/$slug"
  if [[ $slug == jobs_limits.sql ]]; then sql -f apps/web/lib/harness/jobs-undo.sql; fi
}
fixtures() {
  local f
  sql -v owner_id="$owner" -v other_id="$other" -f apps/web/lib/reach/flow-reach.sql
  for f in apps/web/lib/access/flow-access.sql apps/web/lib/harness/jobs.sql; do
    sql -c begin -f "$f" -c rollback
    echo "Passed $f"
  done
  echo "Passed apps/web/lib/reach/flow-reach.sql"
  for f in insforge/tests/*.sql; do
    sql -v owner_id="$owner" -v other_id="$other" -f "$f"
    echo "Passed $f"
  done
}
role=project_admin
owner=00000000-0000-4000-8000-000000000001
other=00000000-0000-4000-8000-000000000002
install_schema
sql -c "insert into auth.users(id,email) values ('$owner','tempo-owner@example.invalid'),('$other','tempo-other@example.invalid')"
fixtures
sql -f insforge/tests/rollback/seed.sql
sql -f insforge/tests/rollback/plan.sql
# Both compatibility rehearsals undo tasks_due-day, which needs the pre-review validator.
# Stop all stands around the same function, so it goes first and comes back last.
# Workflows stand around crew, and a sent task is in the same validator.
apply insforge/undo/workflow_events.sql
apply insforge/undo/workflow_schedules.sql
apply insforge/undo/workflows.sql
apply insforge/undo/sendtask.sql
apply insforge/undo/room_handover.sql
apply insforge/undo/stop_all-agents.sql
apply insforge/undo/stop_all.sql
apply insforge/undo/task_review.sql
sql -f insforge/tests/rollback/compat.sql
# Roll back this partial rehearsal so the full cycle still has a pending approval.
sql -c 'begin; set local role project_admin' -f insforge/undo/tasks_due-day.sql \
  -f insforge/tests/rollback/accept.sql -f insforge/migrations/*_tasks-due-day.sql \
  -f insforge/migrations/*_restore-days.sql \
  -c "do \$\$ begin assert exists(select from public.tasks where title='Return' and due_on='2027-01-04'); end \$\$;" -c rollback
apply insforge/migrations/*_task-review.sql
apply insforge/migrations/*_stop-all.sql
apply insforge/migrations/*_stop-all-agents.sql
apply insforge/migrations/*_room-handover.sql
apply insforge/migrations/*_sendtask.sql
apply insforge/migrations/*_workflows.sql
apply insforge/migrations/*_workflow-schedules.sql
apply insforge/migrations/*_workflow-events.sql
for ((i=${#part[@]}-1;i>=0;i--)); do undo "${part[i]}"; done
echo "Undid ${#part[@]} migrations newest first"
for f in "${part[@]}"; do apply "$f"; done
sql -f insforge/tests/rollback/check.sql
sql -f insforge/tests/rollback/plan.sql
echo "Reapplied ${#part[@]} migrations and verified saved data"
# The approval-list fixture expects exactly the original two identities.
sql -c "set role project_admin; delete from auth.users where email in ('keeper@example.invalid','erased@example.invalid')"
fixtures

# The older ACLs can deny deletion entirely on project_admin-owned tables.
# With postgres ownership the delete succeeds and must leave no orphan.
createdb source_rollback
export PGDATABASE=source_rollback
role=postgres
install_schema
sql -f insforge/tests/rollback/seed.sql
for f in person_gone tempo_vectors tempo_source_links tempo_sources; do apply "insforge/undo/$f.sql"; done
sql -f insforge/tests/rollback/erase.sql
for f in tempo-sources tempo-source-links tempo-vectors person-gone source-owners; do apply insforge/migrations/*_"$f".sql; done
sql -f insforge/tests/rollback/check.sql
echo "Verified upload erasure and recovery"
