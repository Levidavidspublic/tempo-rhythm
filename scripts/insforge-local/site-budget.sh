#!/usr/bin/env bash
# Disposable socket-only cluster. Run from the repo root.
set -euo pipefail
export HOME=$(mktemp -d) PG_BIN=$(dirname "$(command -v initdb)") PGPORT=55981
p=$HOME/work/captain/budget
mkdir -p "$p"
initdb -U postgres -A trust -D "$p/data" >/dev/null
pg_ctl -D "$p/data" -o "-F -k $p -h '' -p $PGPORT" -l "$p/log" -w start
trap 'pg_ctl -D "$p/data" -m fast -w stop' EXIT
status=0
bash scripts/insforge-local/run.sh insforge/migrations insforge/tests "$p" || status=1
sql() { psql -X -qAt -U postgres -h "$p" -d tempo_test -v ON_ERROR_STOP=1 -c 'set role project_admin' "$@"; }
sql -c "insert into public.ai_period(starts_at,ends_at,total_cents) values(now()-interval '1 day',now()+interval '1 day',100)"
sql -c "select public.ai_budget('reserve','{\"maximum\":0.97}')->>'ok'" | grep -x true
pids=()
for i in {1..20}; do
  region=Pacific/Auckland
  if (( i % 2 )); then region=America/Denver; fi
  sql -c "set timezone='$region'; select public.ai_budget('reserve','{\"maximum\":0.01,\"app\":\"$region\"}')->>'ok'" >"$p/$i.out" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
cat "$p"/*.out | sort | uniq -c
test "$(grep -hx true "$p"/*.out | wc -l)" = 3
sql -c "select public.ai_budget('summary','{}') @> '{\"budget\":{\"left\":0,\"reserved\":1,\"notices\":[100]}}'" | grep -x t
# The same personal allowance covers every endpoint and app, even with the site full.
person=$(sql -c "insert into auth.users(email,email_verified) values('race@example.invalid',true) returning id")
sql -c "insert into public.ai_own_limits(user_id,day_cents,month_cents) values('$person',4,3)"
pids=()
for i in {1..20}; do
  sql -c "select public.ai_budget('reserve_own',jsonb_build_object('user_id','$person','app','app$i','model','stub','provider','own','maximum',0.01))->>'ok'" >"$p/$i.own" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
cat "$p"/*.own | sort | uniq -c
test "$(grep -hx true "$p"/*.own | wc -l)" = 3
test "$(grep -hx false "$p"/*.own | wc -l)" = 17
sql -c "select public.ai_budget('summary','{}') @> '{\"budget\":{\"spent\":0,\"reserved\":1}}'" | grep -x t
sql -1 -f insforge/undo/20270102120400_site-budget.sql
sql -c "select public.ai_budget('spent_today','{}') ? 'usd' and to_regclass('public.ai_period') is null and to_regclass('public.ai_own_limits') is null" | grep -x t
sql -1 -f insforge/migrations/20270102120400_site-budget.sql
echo "Race, undo and reapply passed."
exit "$status"
