#!/bin/bash
# ci-remote.sh <commit> <base commit>: every check of the merge proof, on the checking machine. Prints the table lines; exit 0 only when all are true.
# Exit 1 = at least one line is false. Exit 2 or 3 = no answer from the machine: do the checks here instead.
# The address is in ~/w/ci-endpoint. The machine holds no sign-ins and no keys. It gets commits from here and gives back a report, nothing else.
set -u; W=/home/user/w; EP=$(cat $W/ci-endpoint) || exit 3
S="ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ConnectTimeout=15 -i $HOME/.ssh/tempo_ci -p ${EP#*:}"; A=user@${EP%:*}
SHA=$(git -C $W/hub.git rev-parse "$1^{commit}") || exit 2; BASE=$(git -C $W/hub.git rev-parse "$2^{commit}") || exit 2
GIT_SSH_COMMAND="$S" git -C $W/hub.git push -q -f "ssh://$A/home/user/ci/hub.git" "$SHA:refs/ci/$SHA" "$BASE:refs/ci/$BASE" || exit 3
# Started on its own there, so a lost connection does not end it.
$S $A "cd ci && { [ ! -e runs/$SHA ] || mv runs/$SHA runs/$SHA.before-\$(date +%s); }; setsid nohup ./run.sh $SHA $BASE > runs-$SHA.out 2>&1 < /dev/null & sleep 3" || exit 3
N=0; LOST=0; DEAD=0
while :; do sleep 15; R=$($S -n $A "pgrep -f '[.]/run.sh $SHA' > /dev/null || echo GONE; cat ci/runs/$SHA/result 2>/dev/null; true"); [ $? = 255 ] && LOST=$((LOST+1)) || LOST=0
  R=$(echo $R); case "$R" in "GONE PASS"|"GONE FAIL") R=${R#GONE };; GONE*) DEAD=$((DEAD+1));; *) DEAD=0;; esac   # the run ended without a result: the machine went off in the middle
  case "$R" in PASS|FAIL) break;; esac
  [ $LOST -ge 6 ] || [ $DEAD -ge 3 ] && { echo "the checking machine went away"; exit 3; }
  N=$((N+1)); [ $N -gt 360 ] && { echo "no result after 90 minutes"; exit 3; }; done
mkdir -p $W/logs/ci-$SHA; rsync -aq -e "$S" $A:ci/runs/$SHA/ $W/logs/ci-$SHA/ || exit 3
cat $W/logs/ci-$SHA/lines; echo "CI $R ${SHA:0:7} $(tail -1 $W/logs/ci-$SHA/times)"; [ "$R" = PASS ]
