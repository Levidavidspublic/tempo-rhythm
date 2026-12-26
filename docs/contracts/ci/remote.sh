#!/bin/bash
# ci-remote.sh <commit> <base commit>: every check of the merge proof, on the rig. Prints the table lines; exit 0 only when all are true.
# Exit 1 = at least one line is false. Exit 2 or 3 = no answer: do the checks here instead.
# This machine cannot reach the rig. It leaves a request in ~/w/ci-req; broker.sh on the server fetches it, runs it and brings back the report.
# CI_ON=boat takes the second boat machine instead (ci-remote-boat.sh), when that one is awake.
set -u; W=/home/user/w; Q=$W/ci-req; mkdir -p $Q; [ "${CI_ON:-}" = boat ] && exec $W/ci-remote-boat.sh "$@"
SHA=$(git -C $W/hub.git rev-parse "$1^{commit}") || exit 2; BASE=$(git -C $W/hub.git rev-parse "$2^{commit}") || exit 2
alive() { local v i; for i in 1 2 3 4 5; do v=$(tr -dc 0-9 < $Q/alive 2>/dev/null); [ -n "$v" ] && break; sleep 1; done; [ $(( $(date +%s) - ${v:-0} )) -lt 180 ]; }   # empty = read while it is being written: look again
alive || { echo "the rig or the server does not answer"; exit 3; }
git -C $W/hub.git update-ref refs/ci/$SHA $SHA && git -C $W/hub.git update-ref refs/ci/$BASE $BASE || exit 2
[ ! -e $W/logs/ci-$SHA ] || mv $W/logs/ci-$SHA $W/logs/ci-$SHA.before-$(date +%s); rm -f $Q/$SHA.answer
R=$Q/${CI_FIRST:+0}$(date +%s%N)-$SHA.req; echo "$SHA $BASE" > $R.tmp && mv $R.tmp $R      # CI_FIRST=1 (trains): next in line
trap 'rm -f $R' EXIT
N=0; while [ ! -s $Q/$SHA.answer ]; do sleep 10; N=$((N+1)); alive || { sleep 60; alive || { echo "the rig or the server went away"; exit 3; }; }; [ $N -gt 720 ] && { echo "no result after two hours"; exit 3; }; done
A=$(cat $Q/$SHA.answer); [ "$A" = PASS ] || [ "$A" = FAIL ] || { echo "the run was lost on the way"; exit 3; }
cat $W/logs/ci-$SHA/lines; echo "CI $A ${SHA:0:7} $(tail -1 $W/logs/ci-$SHA/times)"; [ "$A" = PASS ]
