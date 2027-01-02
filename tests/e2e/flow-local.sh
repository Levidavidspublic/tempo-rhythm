#!/usr/bin/env bash
# After bash scripts/insforge-local/run.sh, with its disposable PostgreSQL
# still running on the default socket. Build a loopback-only invite-beta app.
set -euo pipefail
cd "$(dirname "$0")/../.."
test -S "$HOME/work/captain/pg-loop1-a/.s.PGSQL.55432"
temp=$(mktemp -d)
cleanup() {
  if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || true; fi
  rm -f "$temp/local.key" "$temp/local.crt"
  rmdir "$temp"
}
trap cleanup EXIT
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$temp/local.key" -out "$temp/local.crt" \
  -days 1 -subj /CN=localhost -addext 'subjectAltName=IP:127.0.0.1,DNS:localhost' 2>/dev/null
export NODE_EXTRA_CA_CERTS="$temp/local.crt"
export TEMPO_SURFACE=invite-beta BETA_ALLOWLIST_EMAILS=local@example.invalid
export NEXT_PUBLIC_DATA_BACKEND=insforge NEXT_PUBLIC_INSFORGE_URL=https://127.0.0.1:47119
export NEXT_PUBLIC_INSFORGE_ANON_KEY=local-test NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud
# Made for this run and gone with it. The server counts sign-in tries, and the fixture knows this key only.
INSFORGE_API_KEY=$(openssl rand -hex 32)
export INSFORGE_API_KEY
bun run --cwd apps/web build
apps/web/node_modules/.bin/next start apps/web --hostname 127.0.0.1 -p 3219 &
pid=$!
for _ in {1..60}; do
  kill -0 "$pid"
  if curl -fsS http://127.0.0.1:3219/api/health >/dev/null 2>&1; then
    bun tests/e2e/flow-local.ts
    exit
  fi
  sleep 1
done
echo "Local Next server failed to start" >&2
exit 1
