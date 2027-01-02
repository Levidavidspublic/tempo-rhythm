#!/usr/bin/env bash
# From the repository root: ../heavy bash tests/integration/connected-accounts-local.sh
# Only a private Unix socket. No provider, model, or deployed database.
set -euo pipefail
export LC_ALL=C
unset PGHOSTADDR PGSERVICE PGOPTIONS PGUSER PGPASSWORD
dir=$(mktemp -d /tmp/tempo-accounts.XXXXXXXX)
initdb -A trust -E UTF8 -D "$dir/data" >/dev/null
pg_ctl -D "$dir/data" -o "-h '' -k $dir" -l "$dir/log" start
trap 'pg_ctl -D "$dir/data" stop' EXIT
# Run every isolation assertion, keeping the schema in this disposable cluster
# for the browser checks. The regular SQL suite still rolls back.
sed -e 's@\\ir ../../@\\i @' -e 's/^rollback;$/commit;/' tests/integration/connected-accounts.sql |
  psql -X -q -h "$dir" -d postgres -v ON_ERROR_STOP=1
TEMPO_ACCOUNTS_TEST_SOCKET="$dir" bun test tests/unit/connected-accounts-browser.test.ts
