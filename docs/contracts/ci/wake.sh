#!/bin/bash
# Wakes Tempo's checking machine (tempo-ci) for one hour and gives the build machine its address. It stops by itself; a stopped machine costs nothing.
# Run before every merge proof. Exit 0 = ready. Any other exit: the merge proof does the checks on the build machine, as before.
export HOME=/home/amit-agent; cd /tmp; O=$HOME/work/tempo-orch; ID=bx_apf2mzsj; B="mcp__claude_ai_Boat_MCP__boat"
OUT=$(timeout 240 $HOME/.local/bin/claude -p --model sonnet --allowedTools "${B}_info,${B}_update,${B}_resume,ToolSearch" -- "Only this: with the Boat MCP connector, call boat_info for sandbox $ID. If it is stopped or archived, call boat_resume with ttlSeconds 3600 and waitSeconds 12, then boat_info (waitSeconds 12) until ready is true, at most ten times. Otherwise call boat_update with ttlSeconds 3600. Never touch another sandbox. Never create, fork, stop or delete anything. Reply with one line only: ENDPOINT <sshEndpoint> UNTIL <archiveAfter>" </dev/null 2>&1)
EP=$(echo "$OUT" | grep -oE '[0-9]+(\.[0-9]+){3}:[0-9]+' | tail -1)
echo "$(date '+%F %H:%M') ci $OUT" | tail -c 300 >> $O/renew.log
[ -n "$EP" ] || { echo "NOT READY: no address"; exit 1; }
$O/boat "echo $EP > w/ci-endpoint; for i in 1 2 3 4 5 6; do ssh -n -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -i .ssh/tempo_ci -p ${EP#*:} user@${EP%:*} 'test -x ci/run.sh' && exit 0; sleep 10; done; exit 1" && echo "READY $EP" || { echo "NOT READY: $EP does not answer"; exit 1; }
