#!/usr/bin/env bash
# Two devices see the same offer. Hold the first transaction open while the
# other one tries the same yes, then check the receipt and the money.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C PGUSER=postgres PGDATABASE=postgres
unset PGHOSTADDR PGSERVICE
export PATH="${PG_BIN:-/usr/lib/postgresql/16/bin}:$PATH"
export PGPORT="${TEMPO_WALK_PG_PORT:-55731}"
PGHOST=$(mktemp -d)
export PGHOST
initdb -U postgres -A trust -E UTF8 -D "$PGHOST/data" >/dev/null
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT -c fsync=off" -l "$PGHOST/server.log" -w start >/dev/null
trap 'pg_ctl -D "$PGHOST/data" -m immediate stop >/dev/null' EXIT
sql() { psql -X -qwAt -v ON_ERROR_STOP=1 "$@"; }
{ cat scripts/insforge-local/stub.sql; echo 'set role project_admin;'; cat insforge/migrations/*.sql; } | sql -1 >/dev/null
sql -f insforge/tests/agent-yes.sql
echo 'Passed approval decisions, ownership, edits, expiry and Stop'
person=00000000-0000-4000-8000-000000000001
card=$(sql <<SQL
insert into auth.users(id,email,email_verified) values('$person','person@example.invalid',true);
update public.account_gate set approval_status='approved',is_active=true where user_id='$person';
insert into public.account_preferences(user_id,tier) values('$person',50);
insert into public.crew_people(uid,cap) values('$person',100);
with worker as (
  insert into public.crew_agents(uid,name,kind,digest,delegate) values('$person','Rose','outside','fixture-rose',false) returning id
)
insert into public.crew_tasks(uid,worker,path,brief,due)
select '$person',id,array[id],'{"goal":"Send the list","cents":12}',now()+interval '30 minutes' from worker;
select (public.part_agent_yes('$person','list','{"crew":true}')#>'{items,0}')||'{"crew":true}';
SQL
)
yes="select public.part_agent_yes('$person','yes','$card');"
sql -c "begin; $yes select pg_sleep(0.5); commit;" >"$PGHOST/one" & first=$!
sql -c "$yes" >"$PGHOST/two" & second=$!
wait "$first"
wait "$second"
answers=$(cat "$PGHOST/one" "$PGHOST/two")
[[ $answers == *'"ok": true'* && $answers == *'"error": "stale"'* ]]
[[ $(sql -c "select reserved from public.crew_people where uid='$person'") == 12 ]]
[[ $(sql -c "select count(*) from public.crew_events where uid='$person' and action='approve'") == 1 ]]
echo 'Passed two connections with one approval and one reservation'
sql -1 -c 'set role project_admin' -f insforge/undo/agent_yes.sql
echo 'Passed undo'
