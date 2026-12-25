#!/bin/bash
# ci-run.sh <commit> <base commit>
# Runs every check of the merge proof on one commit, on a machine that holds no sign-ins and no keys.
# It decides nothing and moves no branch. Result: ~/ci/runs/<commit>/lines (one table line for each check) and .../result (PASS or FAIL).
# The rules are those of merge-proof.sh: after any test failure the WHOLE test command runs again, alone. The same for the walk.
set -u
C=$(cd "$(dirname "$0")" && pwd); cd "$C" || exit 2
SHA=$(git -C hub.git rev-parse "$1^{commit}") || exit 2; BASE=$(git -C hub.git rev-parse "$2^{commit}") || exit 2
export PG_BIN=${CI_PG_BIN:-/usr/lib/postgresql/16/bin}; export PATH=$C/bun139/bin:$C/bin-shell:$PG_BIN:$PATH
# bin-shell/chromium = the headless shell that belongs to the repo's own Playwright. The desktop Chrome spends a whole core for each walk on drawing without a graphics card.
unset CLAUDECODE OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN GH_TOKEN
exec 8>>"$C/run.lock"; flock 8          # one commit at a time; the next one waits its turn
"$C/stop-all.sh" others 8>&-
O=$C/runs/$SHA; [ -e "$O" ] && mv "$O" "$O.$(date +%H%M%S)"; mkdir -p "$O"; T0=$(date +%s)
echo RUNNING > "$O/result"; date -u '+%F %H:%M:%S' > "$O/started"
line() { echo "| $1 | $2 | $3 |" >> "$O/lines.$BASHPID.part"; }
took() { echo "$1 $(( $(date +%s) - $2 ))s" >> "$O/times"; }

tree() { # one tree for each lane, so that a build and a walk never write into the same folder
  local d=$C/trees/$1
  [ -d "$d/.git" ] || [ -f "$d/.git" ] || git -C "$C/hub.git" worktree add -q --detach "$d" "$SHA" || return 1
  cd "$d" && git checkout -q --detach -f "$SHA" && [ "$(git rev-parse HEAD)" = "$SHA" ] || return 1
  # Another bun.lock gets its own node_modules: bun install does not renew the links inside packages that did not change themselves,
  # so a tree kept zod 4.3.6 beside 4.6.6 and the build failed for a commit that is right (25 Dec). Nothing is deleted: the old ones wait for their lock.
  local k o; k=$(sha256sum bun.lock | cut -c1-12); o=$(cat "$C/keys/$1" 2>/dev/null || echo "first-$(date +%s%N)"); mkdir -p "$C/keys" "$C/mods"
  if [ "$k" != "$o" ]; then
    local m
    for m in node_modules apps/*/node_modules packages/*/node_modules; do [ -d "$m" ] && [ ! -L "$m" ] && { mkdir -p "$C/mods/$1/$o/$(dirname "$m")" && mv "$m" "$C/mods/$1/$o/$m" || return 1; }; done
    [ -d "$C/mods/$1/$k" ] && (cd "$C/mods/$1/$k" && find . -maxdepth 3 -name node_modules -prune) | while read -r m; do mv "$C/mods/$1/$k/$m" "$m" || exit 1; done
  fi
  rm -f "$C/keys/$1" # no key while an install runs: one that is stopped half way is never taken for a good one, the next run starts a new set
  flock "$C/install.lock" bun install --frozen-lockfile > "$O/install-$1.log" 2>&1 && echo "$k" > "$C/keys/$1"
}
step() { local n=$1 s; shift; s=$(date +%s); "$@" > "$O/$n.log" 2>&1; local rc=$?; took "$n" "$s"
  [ $rc = 0 ] && line "$n exits 0" true "" || line "$n exits 0" false "see $n.log: $(tail -2 "$O/$n.log" | tr '\n|' ' /' | head -c 300)"; }

lane_quick() {
  tree quick && line "install exits 0" true "" || { line "install exits 0" false "$(tail -2 "$O/install-quick.log" | tr '\n|' ' /')"; return; }
  step lint bun run lint
  step typecheck bun run typecheck
  step scans bash -c 'bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices'
  cnt() { git grep -hcE "$2" "$1" -- '*.test.ts' '*.test.tsx' '*.spec.ts' '*.spec.tsx' '*.browser.ts' '*.test.mjs' 2>/dev/null | awk '{s+=$1} END {print s+0}'; }
  local a b; a=$(cnt "$BASE" '^\s*(test|it)(\.serial)?\('); b=$(cnt "$SHA" '^\s*(test|it)(\.serial)?\(')
  [ "$b" -ge "$a" ] && line "test count not lower" true "$a -> $b" || line "test count not lower" false "$a -> $b"
  a=$(cnt "$BASE" '\.(skip|todo|only)\('); b=$(cnt "$SHA" '\.(skip|todo|only)\(')
  [ "$b" -le "$a" ] && line "skips not higher" true "$a -> $b" || line "skips not higher" false "$a -> $b"
}

lane_sql() {
  tree sql || { line "sql tree installs" false ""; return; }
  local s D P=55710 OWN=00000000-0000-4000-8000-000000000001 OTH=00000000-0000-4000-8000-000000000002; s=$(date +%s); D=$(mktemp -d)
  initdb -D "$D/data" -U postgres -A trust --locale=C -E UTF8 > "$O/pg.log" 2>&1 && pg_ctl -D "$D/data" -o "-p $P -k $D -c listen_addresses=''" -l "$D/log" -w start >> "$O/pg.log" 2>&1
  Q() { psql -X -q -v ON_ERROR_STOP=1 -h "$D" -p $P -U postgres -d postgres "$@"; }
  QA() { Q -1 -c 'SET ROLE project_admin' "$@"; }
  { Q -1 -f scripts/insforge-local/stub.sql && for f in insforge/migrations/*.sql; do QA -f "$f" || { echo "FAILED $f"; false; break; }; done; } > "$O/migrate.log" 2>&1
  local rc=$?; { [ $rc = 0 ] && ! grep -q FAILED "$O/migrate.log"; } && line "every migration applies" true "$(ls insforge/migrations | wc -l) files" || line "every migration applies" false "$(grep -m1 FAILED "$O/migrate.log")"
  local UNDO CHM; UNDO=$(git diff --name-only --diff-filter=AM "$BASE" "$SHA" -- insforge/undo | sort -r); CHM=$(git diff --name-only --diff-filter=AM "$BASE" "$SHA" -- insforge/migrations | sort)
  if [ -n "$UNDO$CHM" ]; then
    ( for f in $UNDO $CHM; do QA -f "$f" || { echo "FAILED $f"; exit 1; }; done ) > "$O/undo.log" 2>&1 && line "its undo runs, then it applies again" true "$(echo $UNDO | wc -w) undo, $(echo $CHM | wc -w) migrations" || line "its undo runs, then it applies again" false "$(grep -m1 FAILED "$O/undo.log")"
  else line "its undo runs, then it applies again" true "no migration here"; fi
  Q -c "INSERT INTO auth.users (id, email) VALUES ('$OWN', 'tempo-owner@example.invalid'), ('$OTH', 'tempo-other@example.invalid')" > "$O/seed.log" 2>&1 || line "fixture users seeded" false "see seed.log"
  local FX="" f; for f in insforge/tests/*.sql; do Q -v owner_id=$OWN -v other_id=$OTH -f "$f" > "$O/fx-$(basename "$f").log" 2>&1 || FX="$FX $(basename "$f")"; done
  [ -z "$FX" ] && line "every SQL fixture passes (account B reads 0 rows of A)" true "$(ls insforge/tests/*.sql | wc -l) fixtures" || line "every SQL fixture passes (account B reads 0 rows of A)" false "$FX"
  pg_ctl -D "$D/data" -m fast stop > /dev/null 2>&1; took sql "$s"
}

lane_build() { tree build && slot && step build env NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build || line "build tree installs" false ""; }

fails() { grep -E '^\(fail\)' "$1" | sed -E 's/ \[[0-9.]+ms\]$//' | sort -u | head -30 | tr '\n|' ';/' | head -c 1200; }
slot() { # one of a fixed number of places for heavy work. More at once is slower, and steps time out that are fine (measured: 11 walks on 8 cores).
  local i; while :; do for i in $(seq 1 "${CI_SLOTS:-7}"); do exec 7>"$C/slot.$i"; flock -n 7 && return; done; sleep 0.3; done; }
pool() { # runs each line of standard input as a command in a slot; its log is $O/<first word>.log, its seconds go to times
  local l; while read -r l; do ( slot; s=$(date +%s); eval "${l#* }" > "$O/${l%% *}.log" 2>&1 < /dev/null 7>&-; echo $? > "$O/${l%% *}.rc"; took "${l%% *}" "$s" ) 8>&- & sleep 0.05; done; wait; }
ran() { cat "$@" 2>/dev/null | grep -oE '^Ran [0-9]+ tests' | awk '{s+=$2} END {print s+0}'; }
test_cmds() { # one line for each process: its name, then the command. With CI=1 bun refuses every kind of test.only, which would silence the rest of its file. Every name of a file is quoted: route[id].test.ts is a file, not a pattern.
  local X i=0 g f d; X() { printf -- '--reporter=junit --reporter-outfile=%q' "$O/$1.xml"; }
  sed -n 's/^D //p' "$O/test.list" | while read -r d; do i=$((i+1)); printf 't-dir%s env CI=1 bun test %q %s\n' $i "$d" "$(X t-dir$i)"; done
  for g in 0 1 2; do printf 't-unit%s env CI=1 bun test' $g; sed -n 's/^U //p' "$O/test.list" | awk -v g=$g 'NR%3==g' | while IFS= read -r f; do printf ' %q' "$f"; done; echo " $(X t-unit$g)"; done
  i=0; sed -n 's/^B //p' "$O/test.list" | awk '{k=($0 ~ /kb-(59|61|64|74)|habit-goal/) ? 0 : 1; print k, $0}' | sort -s -n -k1,1 | cut -d' ' -f2- | while IFS= read -r f; do
    i=$((i+1)); d=t-b$i-$(basename "$f" | sed 's/\..*//; s/[^A-Za-z0-9_-]/_/g'); printf '%s env CI=1 bun test %q --max-concurrency=1 %s\n' "$d" "$f" "$(X "$d")"; done; }
reports() { # reports none <list> <xml...>: test files of the list of which no test ran (a skipped test did not run). reports lost <folder> <folder>: tests of the first run that the second one does not have.
  bun -e 'const [what, one, ...rest] = process.argv.slice(1); const plain = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (_, d, h, n) => (n ? { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "\u0027" }[n] : String.fromCodePoint(d ? Number(d) : parseInt(h, 16))));
    const at = (tag, n) => plain(new RegExp(`(?:^| )${n}="([^"]*)"`).exec(tag)?.[1] ?? "");
    const read = async (x) => { const t = await Bun.file(x).text(); const cases = [...t.matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)].map((m) => ({ file: at(m[1], "file").replace(/^\.\//, ""), name: at(m[1], "classname") + " > " + at(m[1], "name"), ran: !/<skipped/.test(m[2] ?? "") })); if (!/<\/testsuites>\s*$/.test(t) || cases.length !== Number(at(/<testsuites ([^>]*)>/.exec(t)?.[1] ?? "", "tests") || -1)) throw Error("cut off: " + x); return cases; };
    const all = async (xs) => (await Promise.all(xs.map(read))).flat().filter((c) => c.ran);
    if (what === "none") { const ran = new Set((await all(rest)).map((c) => c.file)); const want = (await Bun.file(one).text()).split("\n").filter((l) => /^[BFU] /.test(l)).map((l) => l.slice(2).replace(/^\.\//, "")); console.log(want.filter((f) => !ran.has(f)).join("\n")); }
    else { const count = async (d) => { const m = new Map(); for (const c of await all([...new Bun.Glob("t-*.xml").scanSync({ cwd: d, absolute: true })])) { const k = c.file + ": " + c.name; m.set(k, (m.get(k) ?? 0) + 1); } return m; }; const second = await count(rest[0]); console.log([...(await count(one))].filter(([k, n]) => (second.get(k) ?? 0) < n).map(([k]) => k).join("\n")); }' "$@"; }
untested() { reports none "$O/test.list" "$O"/t-*.xml; }
test_run() { # every process of the list, then: did each end with 0, and did each file run at least one test? Answer in test.rc
  rm -f "$O"/t-*.rc "$O"/t-*.xml "$O"/t-*.log; pool < "$O/test.cmds"
  cat "$O"/t-*.log > "$O/$1.log"; local n bad u; n=$(wc -l < "$O/test.cmds"); bad=$(grep -Lx 0 "$O"/t-*.rc 2>/dev/null | wc -l)
  if [ "$bad" != 0 ] || [ "$(ls "$O"/t-*.rc 2>/dev/null | wc -l)" != "$n" ] || [ "$(ls "$O"/t-*.xml 2>/dev/null | wc -l)" != "$n" ]; then echo 1 > "$O/test.rc"; return; fi
  u=$(untested 2> "$O/test-reports.err") || u="unreadable or cut off reports: $(grep -m1 -o 'cut off.*' "$O/test-reports.err")"; echo "$u" | grep -v '^$' > "$O/test.none"
  if [ -s "$O/test.none" ]; then echo "(fail) no test ran in $(head -5 "$O/test.none" | tr '\n' ' ')" >> "$O/$1.log"; echo 1 > "$O/test.rc"; else echo 0 > "$O/test.rc"; fi; }
suites_passed() { awk '/^\$ bun test /{k=$0;ok[k]=0} /^ *[0-9]+ pass$/{ok[k]=($1>0)} END{for(i in ok)s+=ok[i];print s+0}' "$1"; } # each suite counts once, by its last pass line: some print the line of a test inside them as well
whole_test() { # the whole command as it is; each browser suite and the unit run must have passed something
  # Accepted for this old way only: a unit file without a test, and a repeat that ran other tests of the same number.
  CI=1 bun run test > "$O/$1.log" 2>&1; local rc=$? n; n=$(grep -c '^B ' "$O/test.list" 2>/dev/null)
  if [ $rc = 0 ] && [ "${n:-0}" -gt 0 ] && [ "$(suites_passed "$O/$1.log")" != $((n+1)) ]; then rc=1; echo "(fail) a suite of the whole command passed no test" >> "$O/$1.log"; fi; echo $rc > "$O/test.rc"; }
lane_test() { # the same files as "bun run test", in separate processes beside each other. The list comes from the commit itself.
  tree test || { line "test tree installs" false ""; return; }
  local s L=no; s=$(date +%s)
  bun scripts/test-suites.ts list > "$O/test.list" 2> "$O/test-list.err" && [ "$(cut -c1-2 "$O/test.list" | sort -u | tr -d ' \n')" = BDFU ] && L=yes
  if [ $L = yes ] && [ -z "${CI_WHOLE:-}" ]; then test_cmds > "$O/test.cmds"; test_run test
  else whole_test test; fi   # an older commit, or a list that stops: the whole command decides
  took test "$s"
}

KNOWN='(390|1280) (OTP alone|diagnostics)'   # the same two known steps as merge-proof.sh, whole names, no more
# Below 32768: the system gives the ports above it to any program that asks for "some port" (tests do), so 47500 was taken now and then.
wenv() { echo "TEMPO_WALK_WEB_PORT=$((3300+$1*20)) TEMPO_WALK_PG_PORT=$((25700+$1*20)) TEMPO_WALK_INSFORGE_PORT=$((27400+$1*20)) TEMPO_WALK_CONVEX_PORT=$((27401+$1*20))"; }
areas() { # the areas the main walk knows, read from the commit itself (run inside a tree)
  bun -e 'const d = process.cwd() + "/apps/web/lib/"; const { flowAreas } = await import(d + "insforge/flow/contract.ts"); const { wave3Areas = [] } = await import(d + "surface.ts"); const own = [...(await Bun.file("scripts/tempo-walk.ts").text()).matchAll(/"([a-z-]+)" as FlowArea/g)].map((m) => m[1]); console.log([...new Set([...flowAreas, ...wave3Areas, ...own])].join("\n"))' ; }
own() { grep -l 'import.meta.main' scripts/walk/*.ts | xargs -rn1 basename | sed 's/\.ts$//'; }   # areas with a walk of their own (sign-up and waiting list)
lane_own() {
  tree own || { line "own walks tree installs" false ""; return; }
  slot
  local s a i=5 rc; for a in $(own); do s=$(date +%s); env $(wenv $i) bun scripts/walk/$a.ts > "$O/own-$a.log" 2>&1; rc=$?
    grep -qE '^FAIL' "$O/own-$a.log" && rc=1
    [ $rc = 0 ] || { env $(wenv $i) bun scripts/walk/$a.ts > "$O/own-$a-again.log" 2>&1; rc=$?; grep -qE '^FAIL' "$O/own-$a-again.log" && rc=1; }
    took "own-$a" "$s"; [ $rc = 0 ] && line "own walk of $a passes" true "$(grep -cE '^PASS' "$O/own-$a.log") PASS" || line "own walk of $a passes" false "twice: $(grep -hE '^FAIL|rror:' "$O/own-$a-again.log" | head -4 | tr '\n|' ';/' | cut -c1-500)"; done; }
parts() { # name|environment for each part of the walk. Together they are the whole walk; the step list proves it below.
  # Every part does both widths, 1280 first: at 390 the other person looks for what the first one saved and must not find it.
  local b i; echo "basic|TEMPO_WALK_BASIC=1"
  for i in 1 2 3 4; do echo "pages$i|TEMPO_WALK_AREAS=pages TEMPO_WALK_SLICE=$i/4"; done
  for b in "$@"; do echo "${b//,/_}|TEMPO_WALK_AREAS=$b"; done; }
bins() { # the other areas in five groups of about the same size
  local a; for a in $(areas | grep -vx pages); do grep -q 'steps: AreaStep\[\] = \[\];' "scripts/walk/$a.ts" || echo "$(stat -c %s "scripts/walk/$a.ts") $a"; done | sort -rn | awk '{m=1; for(i=2;i<=5;i++) if (n[i]+0<n[m]+0) m=i; n[m]+=$1; l[m]=l[m] (l[m]?",":"") $2} END {for(i=1;i<=5;i++) if (l[i]) print l[i]}'; }
one_walk() ( # one_walk <name> <environment> <walk|again>   one part, on the shared build, with a network and ports of its own; it can only write its pictures and its report
  slot; T=$C/trees/walk1; s=$(date +%s); R=$O/$3-$1; rm -f "$R.rep" "$R.rc"; : > "$R.rep"
  if [ "$1" = whole ]; then cd "$T" && env $(wenv 1) TEMPO_WALK_REPORT="$R.rep" bun scripts/tempo-walk.ts > "$R.log" 2>&1 7>&-
  else bwrap --unshare-net --dev-bind / / --ro-bind "$T" "$T" --bind "$T/playwright-report" "$T/playwright-report" --tmpfs "$T/apps/web/.next/cache" --chdir "$T" \
    env $(wenv 1) TEMPO_WALK_BUILT=1 TEMPO_WALK_REPORT="$R.rep" $2 bun scripts/tempo-walk.ts > "$R.log" 2>&1 7>&-; fi
  echo $? > "$R.rc"; took "$3-$1" "$s" )
names() { env ${1:-CI_NONE=1} TEMPO_WALK_LIST=1 bun scripts/tempo-walk.ts > "$2.raw" 2>&1 && grep -E '^(1280|390) ' "$2.raw" | LC_ALL=C sort > "$2" && [ -s "$2" ]; }   # the steps of the whole walk or of one part; two steps of one name are two lines
listed() { # the list of the whole walk, one for each part, and what no part has. One name in two different parts stops the check on purpose: give the step another name.
  local p e; names "" "$O/walk.list" || { echo "the list of all steps is unreadable"; return; }
  while IFS='|' read -r p e; do names "$e" "$O/list-$p" || echo "the list of $p is unreadable"; done < "$O/walk.parts"
  for p in "$O"/list-*; do case $p in *.raw) ;; *) uniq -c "$p";; esac; done | awk '{n=$1; sub(/^ *[0-9]+ /, "")} NR==FNR {if (n>m[$0]) m[$0]=n; next} n>m[$0]+0 {print "in no part: " $0}' - <(uniq -c "$O/walk.list"); }
judge() { # judge <name> <walk|again>   what is wrong with this part; empty = nothing. Only the report counts, not what a step prints.
  # It must hold exactly the steps of the list of this part, each as often as there. The two known steps may fail, but they must have run.
  # Not caught, and accepted: a step that writes into the report itself. That needs somebody who wants to cheat; the review of the code sees it.
  local R=$O/$2-$1 rc want; rc=$(cat "$R.rc" 2>/dev/null); want=0; grep -q '^FAIL ' "$R.rep" && want=1
  [ "$(tail -n 1 "$R.rep" 2>/dev/null)" = "END $want" ] && [ "$rc" = $want ] || echo "$1 was stopped (exit ${rc:-unknown})"
  grep -E '^(FAIL|NOT RUN) ' "$R.rep" | grep -vxE "FAIL $KNOWN"
  [ -s "$O/list-$1" ] || echo "$1 has no list"
  local had; had=$(grep -E "^(PASS (1280|390) |FAIL $KNOWN\$)" "$R.rep" | sed -E 's/^(PASS|FAIL) //' | LC_ALL=C sort)
  LC_ALL=C comm -13 <(echo "$had") "$O/list-$1" | sed 's/^/without a PASS: /'
  LC_ALL=C comm -23 <(echo "$had") "$O/list-$1" | while IFS= read -r e; do   # signing in tries a few steps more than a part has to: fine when the whole walk knows them
    [ -z "$e" ] || { grep -qxF -- "$e" "$O/list-$1" && echo "more often than in the list: $e"; } || grep -qxF -- "$e" "$O/walk.list" || echo "in no list: $e"; done; }
lane_walk() {
  tree walk1 || { line "walk tree installs" false ""; return; }
  local s p e; s=$(date +%s)
  if ! grep -q TEMPO_WALK_REPORT scripts/tempo-walk.ts; then env $(wenv 1) bun scripts/tempo-walk.ts > "$O/walk.log" 2>&1; took walk "$s"; return; fi   # an older commit
  if [ -n "${CI_WHOLE:-}" ] || ! bwrap --unshare-net --dev-bind / / true; then echo "whole|" > "$O/walk.parts"; listed > "$O/walk.gaps"; one_walk whole "" walk; took walk "$s"; return; fi
  parts $(bins) > "$O/walk.parts"; listed > "$O/walk.gaps"
  rm -rf apps/web/.next; mkdir -p playwright-report; env $(wenv 1) TEMPO_WALK_BUILD_ONLY=1 bun scripts/tempo-walk.ts > "$O/walk-build.log" 2>&1; took walk-build "$s"; mkdir -p apps/web/.next/cache
  while IFS='|' read -r p e; do one_walk "$p" "$e" walk < /dev/null & sleep "${CI_STAGGER:-3}"; done < "$O/walk.parts"; wait   # the pause: not all servers cold at the same second
  took walk "$s"
}

# Everything starts at once and waits for a slot. What failed runs again afterwards, alone.
# Everything at the same moment was tried on 24 December: load 36 on 8 cores, and steps timed out that are fine.
# 8>&-: a leftover child must never keep the lock
lane_test 8>&- & LT=$!
lane_quick 8>&- & LQ=$!; lane_sql 8>&- & LS=$!; lane_build 8>&- & LB=$!; [ -n "${CI_WALK_WAITS:-}" ] && wait $LQ $LS $LB
lane_walk 8>&- & lane_own 8>&- & wait

if [ "$(cat "$O/test.rc" 2>/dev/null)" = 0 ]; then line "test exits 0" true "first whole run, $(ran "$O/test.log") tests"
elif [ -f "$O/test.rc" ]; then
  # Again the whole command and nothing beside it: the same files, one process after another. Every test that ran the first time must run again, by its name.
  cd "$C/trees/test"; s=$(date +%s); N1=$(ran "$O/test.log")
  if [ -s "$O/test.cmds" ]; then mkdir -p "$O/test-first"; mv "$O"/t-*.rc "$O"/t-*.xml "$O"/t-*.log "$O/test-first/" 2>/dev/null; CI_SLOTS=1 test_run test-again; rc=$(cat "$O/test.rc"); if [ $rc = 0 ]; then LOST="a report of the first run is missing or cut off, so nobody knows what it ran: check this commit again"; [ "$(ls "$O"/test-first/t-*.xml 2>/dev/null | wc -l)" != "$(wc -l < "$O/test.cmds")" ] || { L2=$(reports lost "$O/test-first" "$O" 2> /dev/null) && LOST=$L2; }; [ -z "$LOST" ] || { rc=1; echo "(fail) not run the second time: $(echo "$LOST" | head -3 | tr '\n' ';')" >> "$O/test-again.log"; }; fi; else whole_test test-again; rc=$(cat "$O/test.rc"); fi; took test-again "$s"; N2=$(ran "$O/test-again.log")
  [ $rc != 0 ] || [ "$N2" -ge "$N1" ] || { rc=1; echo "(fail) $N2 tests ran, $N1 the first time" >> "$O/test-again.log"; }
  [ $rc = 0 ] && line "test exits 0" true "second whole run, alone, $N2 tests; the first run failed: $(fails "$O/test.log")" || line "test exits 0" false "both whole runs failed. first: $(fails "$O/test.log") second: $(fails "$O/test-again.log")"
fi
# The walk: no failure but the known two, not stopped early, and every area of this commit passed something at both widths.
W="walk passes at 390 and 1280 (known: OTP alone, diagnostics)"
covered() { # is every area of this commit walked by somebody?
  local a A; cd "$C/trees/quick" || { echo "no tree to read the areas from"; return; }; A=$(areas); [ "$(echo "$A" | wc -w)" -ge 10 ] || echo "area list unreadable"
  for a in $(ls scripts/walk | grep '\.ts$' | sed 's/\.ts$//'); do echo "$A" | grep -qx "$a" || own | grep -qx "$a" || echo "$a is walked by nobody"; done
  for a in $A; do grep -q 'steps: AreaStep\[\] = \[\];' "scripts/walk/$a.ts" && continue   # an area that has no steps yet
    for w in 390 1280; do grep -qhE "^PASS $w $a: " "$@" || echo "no step of $a at $w"; done; done; }
enough() { local n; n=$(grep -hE '^PASS' "$@" | sort -u | wc -l); [ "$n" -ge 200 ] || echo "stopped early: $n PASS"; }
bad() { grep -hE '^FAIL' "$@" | grep -vE "^FAIL $KNOWN( — |$)" | cut -c1-140; enough "$@"; covered "$@"; }   # for an older commit: from its log
sum() { echo "$(grep -hE '^PASS' "$@" | sort -u | wc -l) PASS, NOT RUN $(grep -hE '^NOT RUN' "$@" | sort -u | wc -l)"; }
flat() { tr '\n|' ';/' | head -c "$1"; }
if [ -s "$O/walk.parts" ]; then # Each part is measured against its own list. Only a part that is not in order runs again, whole and alone.
  G=$(cat "$O/walk.gaps" 2>/dev/null || echo "the lists were not compared"); F1=""; F2=""; AG=(); REP=(); s=$(date +%s)
  while IFS='|' read -r p e; do J=$(judge "$p" walk); K=walk
    if [ -n "$J" ]; then F1="$F1$J"$'\n'; AG+=("$p"); [ -n "$G" ] || { one_walk "$p" "$e" again < /dev/null; K=again; J=$(judge "$p" again); }; [ -z "$J" ] || F2="$F2$J"$'\n'; fi
    REP+=("$O/$K-$p.rep"); done < "$O/walk.parts"
  [ ${#AG[@]} = 0 ] || took walk-again "$s"; E=$(enough "${REP[@]}"; covered "${REP[@]}"); F2=$(printf '%s\n' "$G" "$F2" "$E" | grep -v '^$')
  if [ -n "$F2" ]; then line "$W" false "again, whole and alone: ${AG[*]:-none}. $(echo "$F2" | flat 700)"
  elif [ ${#AG[@]} = 0 ]; then line "$W" true "$(sum "${REP[@]}"), first whole run"
  else line "$W" true "again, whole and alone: ${AG[*]}. $(sum "${REP[@]}"); first: $(echo "$F1" | flat 500)"; fi
else
  F1=$(bad "$O/walk.log" 2>/dev/null)
  if [ -z "$F1" ]; then line "$W" true "$(sum "$O/walk.log"), first whole run"
  elif cd "$C/trees/walk1"; then
    s=$(date +%s); env $(wenv 1) bun scripts/tempo-walk.ts > "$O/walk-again.log" 2>&1; took walk-again "$s"; F2=$(bad "$O/walk-again.log")
    [ -z "$F2" ] && line "$W" true "whole walk again, alone: $(sum "$O/walk-again.log"); first: $(echo "$F1" | flat 500)" || line "$W" false "whole walk again, alone: $(echo "$F2" | flat 700)"
  fi
fi

cat "$O"/lines.*.part > "$O/lines"
# Every one of these checks must have written its line. A lane that died silently is a FAIL, not a gap.
MISSING=""; for n in "install exits" "lint exits" "typecheck exits" "scans exits" "test count" "skips not" "every migration" "its undo" "every SQL fixture" "build exits" "test exits" "walk passes" $(cd "$C/trees/own" 2>/dev/null && own | sed "s/^/own-walk-of-/"); do grep -q "^| ${n//own-walk-of-/own walk of }.* | \(true\|false\) |" "$O/lines" || MISSING="$MISSING $n;"; done
[ -z "$MISSING" ] || echo "| every check reported | false |$MISSING |" >> "$O/lines"
echo "total $(( $(date +%s) - T0 ))s" >> "$O/times"
grep -q '| false |' "$O/lines" && R=FAIL || R=PASS; echo "$R" > "$O/result"
cat "$O/lines"; echo; cat "$O/times"; echo "CI $R ${SHA:0:7}"; [ $R = PASS ]
