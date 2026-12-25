# The checking machine

One machine builds, a second one checks. Written on 24 December 2026 for Tempo Flow, so that another product can copy it.

## Why

On one machine, the builders and the final checks fought over the same eight cores. A merge check took about 40 minutes and stood in line behind the builders' own tests. The checks need no sign-in and no key, so they can live on a second, clean machine that is switched on only when there is something to check.

## How it goes

1. `merge-proof.sh` on the build machine merges the reviewed branches into a trial commit. Nothing has moved yet.
2. `wake.sh` on the server wakes the checking machine for one hour. It stops by itself. A stopped machine costs nothing.
3. `remote.sh` on the build machine sends that one commit over SSH and waits.
4. `run.sh` on the checking machine runs every check and writes one line for each, true or false.
5. The build machine reads the lines. All true: the branch moves to exactly that commit. One false: nothing moves.
6. No answer (exit 2 or 3): the build machine does all the checks itself, as before.

The checking machine decides nothing, merges nothing and can push nowhere.

## What it checks

Install, lint, typecheck, the whole test command, the scans, the build, the test count, the skip count, every migration on a fresh Postgres, undo and apply again, every SQL fixture, the browser walk at both widths, and the walks that areas bring themselves (sign-up and the waiting list).

- A test failure runs the whole command again, alone. Never one file.
- A walk failure runs the whole walk again, alone.
- A check that wrote no line counts as false. An area nobody walks counts as false.

## What we measured

- The same commit, 24 December: 45 minutes on the busy build machine, 8.5 minutes here, every line true, 334 walk steps and none left out. Build and typecheck came from the cache; a new commit adds about two minutes.
- Everything at the same moment gave a load of 36 on eight cores, and steps timed out that were fine. So: the build and the short checks first, then the walks, beside the tests.
- The desktop Chrome spends a whole core for each walk on drawing without a graphics card. The headless shell that Playwright brings ran the same 38 steps in 54 seconds instead of 81 to 88.
- Splitting the walk by area looked fast and lost the basic steps, about half of them. The rule that counts passed steps caught it. The walk stays in one piece.
- A process that outlives its run keeps the lock. Children must not inherit it (`8>&-`).

## The stopgap: the checks on the owner's own desktop

From 25 December until the plan is bigger. Machine hours on the hosting plan are short, and the checks need none: they hold no sign-in and no key.

- `rig.sh` puts a fence around the run: the system's programs read only, a home of its own, an empty `/tmp`, no other disks, no running programs, no keys. A limit of 18 GB and ten of sixteen threads, at low priority, because the desktop has other work.
- Nothing is installed on the desktop. Bun, Node, Postgres and the browser are unpacked into one folder.
- The build machine cannot reach the desktop, and the desktop cannot reach it. `broker.sh` on the server fetches a commit, runs it and brings the report back.
- `ci-remote.sh` works as before for whoever calls it: exit 0, 1, or 3 for no answer.
- Builders and reviewers stay on their own machine. Only checks run here.
- To end it: stop the service `tempo-ci-broker` on the server and put `ci-remote-boat.sh` back in the place of `ci-remote.sh`. The folder on the desktop can then go.

## Files

| File | Lives on |
|---|---|
| `setup.sh` | the checking machine, once |
| `run.sh`, `stop-all.sh` | the checking machine, `~/ci` |
| `remote.sh` | the build machine, `~/w/ci-remote.sh` |
| `wake.sh` | the server that directs, `ci-up.sh` |
| `rig.sh`, `rig-setup.sh`, `rig-browser.sh` | the desktop, one folder |
| `broker.sh` | the server, as a service that restarts itself |

## To copy it for another product

- A new machine of its own, a new SSH key of its own. Never share a machine between products.
- No environment, no sign-in, no key on it. A private repo works too: the commits come from the build machine, so the checking machine never talks to GitHub.
- Change the machine's id in `wake.sh`, and in `run.sh` the commands, the ports, the known failures and the names in the last list. Everything else stays.
- Prove it once: run it on a commit your old checks have already judged, and compare line by line. Then run it on a commit that must fail.
