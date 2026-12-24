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

## Files

| File | Lives on |
|---|---|
| `setup.sh` | the checking machine, once |
| `run.sh`, `stop-all.sh` | the checking machine, `~/ci` |
| `remote.sh` | the build machine, `~/w/ci-remote.sh` |
| `wake.sh` | the server that directs, `ci-up.sh` |

## To copy it for another product

- A new machine of its own, a new SSH key of its own. Never share a machine between products.
- No environment, no sign-in, no key on it. A private repo works too: the commits come from the build machine, so the checking machine never talks to GitHub.
- Change the machine's id in `wake.sh`, and in `run.sh` the commands, the ports, the known failures and the names in the last list. Everything else stays.
- Prove it once: run it on a commit your old checks have already judged, and compare line by line. Then run it on a commit that must fail.
