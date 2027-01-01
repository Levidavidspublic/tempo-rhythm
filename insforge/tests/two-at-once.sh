#!/usr/bin/env bash
# The same question, and the last cents of one key, from two database connections at the same moment. Always starts a private, socket-only cluster.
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
echo "Passed one question on two connections, 20 rounds"
key=$(sql -c "insert into public.account_preferences(user_id,tier) values('$u',50);
  insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint)
    values(gen_random_uuid(),'$u','google','Sample','https://example.invalid',jsonb_build_array('practice'),'invented-ciphertext','end1') returning id")
sql -c "insert into public.account_profiles(user_id,id,name,word,colour,daily,monthly,paused,empty,version)
  values('$u','$key','Work','Tree','Pine',10,100,false,'ask',1)"
hold() {
  sql -c "select public.ai_budget('reserve_own',jsonb_build_object('user_id','$u','provider','google','model','practice',
    'key',jsonb_build_object('id','$key','version',1,'usd',0.06)))->>'ok'"
}
for _ in {1..20}; do
  for i in 1 2; do hold >"$PGHOST/$i" & done
  wait
  [[ $(sort "$PGHOST/1" "$PGHOST/2" | tr '\n' ' ') == 'false true ' ]] || { echo "Two calls took the last cents, or none did"; exit 1; }
  sql -c "update public.ai_usage set own_state='released' where key_id='$key'"
done
echo "Passed one limit on two connections, 20 rounds"

# Keep one source in scope while a second connection writes for another user.
v=$(sql -c "insert into auth.users(id,email) values(gen_random_uuid(),'b@example.invalid') returning id")
coproc first { sql -v person="$u"; }
pid=$first_PID
cat >&"${first[1]}" <<'SQL'
begin;
set local role project_admin;
select public.swap_transaction_note('answer_source','{"label":"first"}') is null;
SQL
read -r -t 10 ready <&"${first[0]}"
[[ $ready == t ]]
sql -v person="$v" <<'SQL'
begin;
set local role project_admin;
set local lock_timeout='3s';
select public.answer_write(:'person','chat_thread','save',
  '{"user":"Hello","assistant":"Second","model":"test","intensity":"fast"}','{"label":"second"}');
do $$ begin
  assert (select answer_source->>'label'='second' from public.messages where content='Second');
  assert not exists(select from public.transaction_notes);
end $$;
commit;
SQL
cat >&"${first[1]}" <<'SQL'
select public.chat_thread(:'person','save','{"user":"Hi","assistant":"First","model":"test","intensity":"fast"}');
do $$ begin
  assert (select answer_source->>'label'='first' from public.messages where content='First');
  perform public.swap_transaction_note('answer_source',null);
  assert not exists(select from public.transaction_notes);
end $$;
commit;
\q
SQL
wait "$pid"
echo "Passed overlapping answer sources on two connections"
