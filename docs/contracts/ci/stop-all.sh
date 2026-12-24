#!/bin/bash
# stop-all.sh          stops everything a check run started on this machine (nothing else runs here)
# stop-all.sh others   the same, but leaves check runs themselves alone (run.sh calls it before it starts, to clear leftovers)
[ "${1:-}" = others ] || { for g in $(ps -eo pgid,args | awk '/\.\/run\.sh / && !/awk/ {print $1}' | sort -u); do kill -- -$g; done; sleep 3; }
ps -eo pid,args | awk '(/scripts\/tempo-walk\.ts/ || /scripts\/walk\// || /playwright_chromiumdev_profile/ || /[/]tmp\/tempo-[a-z]*-[A-Za-z0-9]*\/data/ || /next-server/ || /bun run test/ || /bun test /) && !/awk/ {print $1}' | xargs -r kill 2>/dev/null; sleep 2; true
