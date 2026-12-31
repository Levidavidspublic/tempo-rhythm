#!/usr/bin/env bash
# Stop all beside the updates of the minute, on two connections. Neither may lose the other.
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
pg_ctl -D "$PGHOST/data" -o "-h '' -k $PGHOST -p $PGPORT -c fsync=off" -l "$PGHOST/server.log" -w start >/dev/null
trap 'pg_ctl -D "$PGHOST/data" -m immediate stop >/dev/null' EXIT
sql() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
createdb "$PGDATABASE"
{ cat scripts/insforge-local/stub.sql; echo 'set role project_admin;'; cat insforge/migrations/*.sql; } | sql -1 >/dev/null
a=00000000-0000-4000-8000-00000000000a
sql <<SQL
insert into auth.users(id,email,email_verified) values('$a','a@example.invalid',true);
update public.account_gate set approval_status='approved',is_active=true where user_id='$a';
-- Test only: the updates take a moment for each line. So both are at work at the same time, every time.
create function public.slowly() returns trigger language plpgsql as \$\$ begin perform pg_sleep(0.3); return new; end \$\$;
create trigger a_slowly before insert on public.agent_updates for each row execute function public.slowly();
SQL
# Three teams that wait for a yes. The newest has the lowest id: by id and by age are opposite ways.
teams() { sql <<SQL
delete from public.harness_runs; delete from public.agent_updates;
insert into public.harness_runs(id,user_id,goal,plan,status,lease_until,team_key,created_at,updated_at)
  select ('00000000-0000-4000-8000-00000000010'||(4-i))::uuid,'$a','Team '||i,'[{"action":"join","text":"Put both parts together"}]',
    'running','infinity',gen_random_uuid(),i,9000000000000 from generate_series(1,3) i;
insert into public.harness_runs(user_id,goal,plan,status,parent,agent,created_at,updated_at)
  select '$a','Part '||n,'[{"action":"order","text":"Put the steps in order"}]','paused',p.id,
    jsonb_build_object('n',n,'name','Agent '||n,'role','Role '||n,'handle','agent'||n),p.created_at,9000000000000
  from public.harness_runs p, generate_series(1,2) n where team_key is not null;
insert into public.harness_steps(user_id,run_id,position,action_id,instruction,asks)
  select user_id,id,1,plan->0->>'action',plan->0->>'text',parent is not null from public.harness_runs;
SQL
}
tick() { sql -c "select 'tick '||public.flow_updates('00000000-0000-0000-0000-000000000000','_tick','{\"now\":9000000000000}')::text"; }
stop() { sql -c "select 'stop '||public.flow_jobs('$a','stopAll','{}')::text"; }
out=$PGHOST/out
for order in 'tick stop' 'stop tick'; do
  read -r one two <<<"$order"
  teams
  $one >"$out.one" 2>&1 & first=$!
  # By now the updates hold the oldest team and have the newer ones before them.
  sleep 1
  $two >"$out.two" 2>&1 & second=$!
  lost=0
  wait "$first" || lost=1
  wait "$second" || lost=1
  said=$(cat "$out.one" "$out.two")
  open=$(sql -c "select count(*) from public.harness_runs where status<>'stopped'")
  if [[ $lost = 1 || $open != 0 || $said != *'"jobs": 3'* || $said != *'"failed": 0'* ]]; then
    echo "FAILED, $order: $open still open. $said"
    exit 1
  fi
  echo "Passed $order: $(tr '\n' ' ' <<<"$said")"
done
