#!/bin/sh
# Background jobs: tick the web app, approve the first owner, and close sign-up.
# Never prints a secret.
set -eu

psql_q() {
  PGPASSWORD="$POSTGRES_PASSWORD" psql -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tAqc "$1"
}

admin_token() {
  curl -s -X POST "http://insforge:7130/api/auth/admin/sessions" \
    -H "content-type: application/json" \
    -d "{\"username\":\"${ROOT_ADMIN_USERNAME}\",\"password\":\"${ROOT_ADMIN_PASSWORD}\"}" \
    | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p'
}

close_signup() {
  token=$(admin_token)
  [ -n "$token" ] || return 0
  curl -s -X PUT "http://insforge:7130/api/auth/config" \
    -H "authorization: Bearer ${token}" \
    -H "content-type: application/json" \
    -d '{"disableSignup":true}' >/dev/null || true
}

approve_first() {
  approved=$(psql_q "select count(*) from public.account_gate where approval_status='approved' and deleted_at is null")
  pending=$(psql_q "select count(*) from public.account_gate where approval_status='pending' and deleted_at is null")
  if [ "$approved" = "0" ] && [ "$pending" != "0" ]; then
    psql_q "update public.account_gate set approval_status='approved', role='admin', approval_updated_by='self-host', approval_updated_at=(extract(epoch from now())*1000)::bigint, updated_at=(extract(epoch from now())*1000)::bigint where user_id = (select user_id from public.account_gate where approval_status='pending' and deleted_at is null order by created_at asc limit 1)" >/dev/null
    echo "self-host: first person is the owner"
    close_signup
  elif [ "$approved" != "0" ]; then
    close_signup
  fi
}

echo "self-host jobs: waiting for the web app"
i=0
while [ "$i" -lt 90 ]; do
  if curl -sf "http://web:3000/api/health" >/dev/null; then
    break
  fi
  i=$((i + 1))
  sleep 2
done

last_tick=0
while true; do
  approve_first || true
  now=$(date +%s)
  if [ $((now - last_tick)) -ge 60 ]; then
    curl -s -X POST "http://web:3000/api/flow/tick" \
      -H "x-tempo-cron-secret: ${TEMPO_CRON_SECRET}" \
      -H "content-type: application/json" \
      -d '{}' >/dev/null || true
    last_tick=$now
  fi
  sleep 3
done
