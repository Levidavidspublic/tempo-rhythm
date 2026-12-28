set -euo pipefail
umask 077
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$HERE"
[ -f .env ] || { echo "Use the original installation settings in self-host/.env."; exit 1; }
. ./archive.sh
compose() {
  if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
    docker compose -p "$COMPOSE_PROJECT_NAME" --env-file .env -f compose.yml "$@"
  else
    docker compose --env-file .env -f compose.yml "$@"
  fi
}
PGDATABASE=$(sed -n 's/^POSTGRES_DB=//p' .env)
: "${PGDATABASE:?Restore the original database settings first.}"
db_tool() {
  compose exec -T postgres sh -ec '
    export PGUSER=$POSTGRES_USER PGDATABASE=$POSTGRES_DB
    export PATH=/usr/lib/postgresql/15/bin:$PATH
    exec "$@"
  ' sh "$@"
}
