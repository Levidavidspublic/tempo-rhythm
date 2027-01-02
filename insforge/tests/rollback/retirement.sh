#!/usr/bin/env bash
# Run only against the private rollback fixture, after applying the schema.
set -euo pipefail
[[ $PGHOST == /* && -S $PGHOST/.s.PGSQL.$PGPORT ]]
cd "$(dirname "$0")/../../.."
if result=$(psql -X -qwAt -v ON_ERROR_STOP=1 -c 'begin; set local role project_admin' \
    -f insforge/undo/20261231210400_connect_retry.sql \
    -f insforge/undo/connect_executor.sql \
    -f insforge/undo/20261231210500_account_retry.sql \
    -f insforge/undo/20261231210300_account_reconnect.sql \
    -c "insert into public.executor_retired(user_id,sealed) values(gen_random_uuid(),'fixture')" \
    -f insforge/undo/20261231210200_connected_accounts.sql -c rollback 2>&1); then
  echo "Rollback disabled cleanup with unfinished work" >&2
  exit 1
fi
grep -q 'Drain executor_retired before rollback' <<<"$result" || { echo "$result" >&2; exit 1; }
