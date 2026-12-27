#!/usr/bin/env bash
set -euo pipefail
. /owner.sh

close_signup() {
  local token
  token=$(curl -fs --max-time 10 -X POST "http://insforge:7130/api/auth/admin/sessions" \
    -H "content-type: application/json" \
    -d "{\"username\":\"${ROOT_ADMIN_USERNAME}\",\"password\":\"${ROOT_ADMIN_PASSWORD}\"}" \
    | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p') || return 1
  [ -n "$token" ] || return 1
  curl -fs --max-time 10 -X PUT "http://insforge:7130/api/auth/config" \
    -H "authorization: Bearer ${token}" \
    -H "content-type: application/json" \
    -d '{"disableSignup":true}' >/dev/null || return 1
  curl -fs --max-time 10 "http://insforge:7130/api/auth/public-config" |
    grep -Eq '"disableSignup"[[:space:]]*:[[:space:]]*true'
}

owner=${TEMPO_OWNER_EMAIL:-}
if ! valid_owner "$owner"; then
  echo "Approval is closed. Set TEMPO_OWNER_EMAIL to one valid address and restart jobs." >&2
  owner=''
fi
closed=false
last_tick=0
while true; do
  if ! $closed; then
    if ! state=$(PGPASSWORD="$POSTGRES_PASSWORD" psql -X -h postgres -U "$POSTGRES_USER" \
        -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -v owner="$owner" -qAt -f /owner.sql 2>/dev/null); then
      echo "Could not check the owner. Check database setup. Retrying." >&2
    elif [[ $state == close || -z $owner ]]; then
      if close_signup; then
        closed=true
        echo "Sign-up is closed."
      else
        echo "Could not close sign-up. Check InsForge settings. Retrying." >&2
      fi
    fi
  fi
  now=$(date +%s)
  if [ $((now - last_tick)) -ge 60 ]; then
    curl -fs --max-time 15 -X POST "http://caddy:3000/api/flow/tick" \
      -H "x-tempo-cron-secret: ${TEMPO_CRON_SECRET}" \
      -H "content-type: application/json" \
      -d '{}' >/dev/null || echo "Task timer unavailable. Check web startup." >&2
    last_tick=$now
  fi
  sleep 3
done
