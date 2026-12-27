#!/bin/bash
# Once, in the folder of rig.sh. Installs nothing on the system: Bun and Postgres are unpacked into home/, the browser follows from the repo itself.
set -eu; R=$(cd "$(dirname "$0")" && pwd); H=$R/home; mkdir -p "$H/ci/bin-shell" "$H/ci/runs" "$H/ci/trees" "$H/pg" "$R/debs"
cp "$R/run.sh" "$R/stop-all.sh" "$H/ci/"; chmod +x "$H/ci/"*.sh "$R"/*.sh
[ -d "$H/ci/hub.git" ] || git init -q --bare "$H/ci/hub.git"
if [ ! -x "$H/pg/usr/lib/postgresql/16/bin/initdb" ]; then
  (cd "$R/debs" && /usr/bin/apt-get download postgresql-16 postgresql-client-16 libpq5 > /dev/null && for d in *.deb; do dpkg-deb -x "$d" "$H/pg"; done); fi
[ -x "$H/ci/bun139/bin/bun" ] || "$R/rig.sh" bash -c 'curl -fsSL https://bun.sh/install | BUN_INSTALL=$HOME/ci/bun139 bash -s bun-v1.3.9 > /dev/null'
# The same Node as the build machine: next, playwright and some tests run on it.
[ -x "$H/node/bin/node" ] || { mkdir -p "$H/node"; "$R/rig.sh" bash -c 'curl -fsSL https://nodejs.org/dist/v24.22.1/node-v24.22.1-linux-x64.tar.xz | tar -xJ --strip-components=1 -C $HOME/node'; }
"$R/rig.sh" bash -c '
  node --version;  ci/bun139/bin/bun --version; $CI_PG_BIN/postgres --version
  D=$(mktemp -d); $CI_PG_BIN/initdb -D $D/data -U postgres -A trust --locale=C -E UTF8 > $D/log 2>&1 || { tail -5 $D/log; exit 1; }
  $CI_PG_BIN/pg_ctl -D $D/data -o "-k $D -p 55999 -c listen_addresses=" -l $D/pg.log -w start > /dev/null || { tail -5 $D/pg.log; exit 1; }
  $CI_PG_BIN/psql -X -h $D -p 55999 -U postgres -Atc "select 42, version()" | cut -c1-40; $CI_PG_BIN/pg_ctl -D $D/data -m fast stop > /dev/null
  echo "home sees: $(ls /home | tr "\n" " ")"; echo "names of keys in the environment: $(env | cut -d= -f1 | grep -ciE "token|key|secret")"'
echo "SETUP DONE"
