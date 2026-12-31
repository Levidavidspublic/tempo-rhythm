#!/usr/bin/env bash
# The same question from two database connections at the same moment. Always starts a private, socket-only cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C PGUSER=postgres PGDATABASE=postgres
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55743}"
PGHOST=$(mktemp -d)
export PGHOST
trap 'pg_ctl -D "$PGHOST/data" -m fast stop >/dev/null; rm -rf -- "$PGHOST"' EXIT
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" -w start >/dev/null
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
sql -1 -f scripts/insforge-local/stub.sql >/dev/null
for file in insforge/migrations/*.sql; do sql -1 -c 'set role project_admin' -f "$file" >/dev/null; done
u=$(sql -c "insert into auth.users(id,email) values(gen_random_uuid(),'a@example.invalid') returning id")
turn=$(sql -c 'select gen_random_uuid()')
begin() {
  sql -c "select public.chat_thread('$u','begin',jsonb_build_object('turn','$turn','user','Plan a picnic','title','Picnic','claim',gen_random_uuid()))->>'claimed'"
}
for _ in {1..20}; do
  for i in 1 2; do begin >"$PGHOST/$i" & done
  wait
  [[ $(sort "$PGHOST/1" "$PGHOST/2" | tr '\n' ' ') == 'false true ' ]] || { echo "Both or none of two connections hold the turn"; exit 1; }
  # Whichever connection carries it, the holder's number gives the turn back.
  [[ $(sql -c "select public.chat_thread('$u','release',jsonb_build_object('turn','$turn','claim',claim))->>'released' from public.chat_requests where request_key='$turn'") == true ]]
done
[[ $(sql -c "select count(*) from public.messages where coach_turn='$turn'") == 1 ]]
echo "Passed two connections, 20 rounds"
