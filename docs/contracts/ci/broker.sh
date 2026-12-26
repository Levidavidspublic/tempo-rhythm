#!/bin/bash
# broker.sh   runs on the server that directs. It carries commits from the build machine to the rig and reports back.
# Neither of the two can reach the other: the build machine only leaves a request in a folder, the rig only gets a commit.
# Needs, in the same folder: boat (ssh to the build machine), rig (ssh to the rig: "rig <command>"). One commit at a time, oldest first.
set -u; O=$(cd "$(dirname "$0")" && pwd); HUB=$O/ci-hub.git; RD=${RIG_DIR:-tempo-ci-rig}; EP() { cat "$O/endpoint"; }
[ -d "$HUB" ] || git init -q --bare "$HUB"
log() { echo "$(date -u '+%F %T') $*" >> "$O/broker.log"; }
SB="ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 -i $HOME/.ssh/tempo_boat"
answer() { "$O/boat" "mkdir -p w/ci-req/done; echo '$2' > w/ci-req/$1.answer; mv w/ci-req/*-$1.req w/ci-req/done/ 2>/dev/null; true"; log "$1 $2"; }
while :; do
  # The heartbeat says: the server is there AND the rig answers.
  if "$O/rig" "test -x $RD/rig.sh"; then REQ=$("$O/boat" "mkdir -p w/ci-req; date +%s > w/ci-req/alive; ls w/ci-req/*.req 2>/dev/null | sort | head -1"); else sleep 30; continue; fi
  [ -n "$REQ" ] || { sleep 10; continue; }
  read -r SHA BASE < <("$O/boat" "cat $REQ"); [[ "$SHA$BASE" =~ ^[0-9a-f]{80}$ ]] || { "$O/boat" "mkdir -p w/ci-req/done; mv $REQ w/ci-req/done/"; log "bad request $REQ"; continue; }
  E=$(EP); log "$SHA start"
  GIT_SSH_COMMAND="$SB -p ${E#*:}" git -C "$HUB" fetch -q --no-tags "ssh://user@${E%:*}/home/user/w/hub.git" "+refs/ci/$SHA:refs/ci/$SHA" "+refs/ci/$BASE:refs/ci/$BASE" \
    && git -C "$HUB" push -q -f "ssh://$(cat "$O/rig-host")/~/$RD/home/ci/hub.git" "refs/ci/$SHA:refs/ci/$SHA" "refs/ci/$BASE:refs/ci/$BASE" || { answer "$SHA" LOST; continue; }
  # A run whose tests timed out can leave programs behind; only our own unit is stopped, and only one run exists at a time.
  "$O/rig" "systemctl --user stop tempo-ci-run.scope 2>/dev/null; systemctl --user reset-failed tempo-ci-run.scope 2>/dev/null; true"
  "$O/rig" "cd $RD && rm -f home/ci/run.exit; RIG_UNIT=tempo-ci-run setsid nohup ./rig.sh bash -c 'ci/run.sh $SHA $BASE > ci/last.out 2>&1; echo \$? > ci/run.exit' > rig.out 2>&1 < /dev/null & sleep 2"
  N=0; MISS=0; DOWN=0; A=LOST
  while [ $N -lt 360 ]; do sleep 10; N=$((N+1)); "$O/boat" "date +%s > w/ci-req/alive"
    X=$("$O/rig" "cat $RD/home/ci/run.exit 2>/dev/null; systemctl --user is-active -q tempo-ci-run.scope && echo UP; true") || { MISS=$((MISS+1)); [ $MISS -ge 12 ] && break; continue; }
    MISS=0; case "$X" in 0*) A=PASS; break;; 1*) A=FAIL; break;; [2-9]*) A=LOST; break;; UP*) DOWN=0;; *) DOWN=$((DOWN+1)); [ $DOWN -ge 6 ] && break;; esac; done
  [ $A = LOST ] || "$O/rig" "tar -C $RD/home/ci/runs/$SHA -cf - ." | $SB -p "${E#*:}" "user@${E%:*}" "mkdir -p w/logs/ci-$SHA && tar -C w/logs/ci-$SHA -xf - && [ \"\$(cat w/logs/ci-$SHA/result)\" = $A ]" || A=LOST
  answer "$SHA" "$A"
done
