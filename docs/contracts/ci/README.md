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

## Faster: parts beside each other (25 December)

Branch `fix/tempo-fast-checks`. Measured on the desktop, same code (`fce7b6e`):

| | Before | After |
|---|---|---|
| Whole check | 1,077 s | **289 s** alone, 369 s with another check beside it and one part repeated |
| Tests | 280 s, one suite after another | 88 s |
| Walk | 822 s, one step after another | 279 s with its build, ten parts beside each other |
| Steps | 580 PASS | 580 PASS |
| Different test names | 6,020 | the same 6,020 |

How it was found: the walk takes a picture after every step, so the times of those files are a ready-made profile. The page editor was 40% of the walk, and the machine used three of its sixteen threads.

What did not work, so that nobody tries it again:
1. **Each part with its own build:** eleven builds at once, load 58, memory full. Now one build, read only, and a private network for each part, so that all can use the same ports.
2. **Eleven parts at once:** steps timed out that are fine. Now seven places (`CI_SLOTS`) for all tests and walks together, the longest first, started three seconds apart.
3. **One part for each screen width:** the privacy steps at 390 look for what the other person saved at 1280. Split by width they have nothing to look for. The step list caught it. Now each part walks both widths.

Lint, types and build came from Turbo's cache in both columns, because the code was the same. For new code they take 20 to 30 seconds, beside the walk.

Rules that keep it honest. Two reviews by the other model found 21 ways in which a gap would not have been seen. All but one are closed (the one is named below), and four browser files that nobody runs are now named with their reason instead of being forgotten:
- Each part is measured against its own list (`TEMPO_WALK_LIST=1`), and the lists together against the list of the whole walk. Each name counts as often as it is there.
- Only the report of the walk counts (`TEMPO_WALK_REPORT`), not what a step prints. Its last line, `END` and the exit code, is written after everything is closed. Without it the part was stopped.
- The two known failures may fail, but they must have run.
- Which test files there are says `bun scripts/test-suites.ts list`, from the commit itself. Every file must have run at least one test. `test.only` is never allowed, and a browser file that no command runs must be named with a reason.
- What fails runs again, alone. In the repeat every test of the first time must run again, by its name. If it fails twice, the check fails.
- Accepted: a step that writes into the report on purpose. That is cheating, and the review of the code has to see it.
- What the parts no longer see: an effect of one area on another in the same session. So the old way, one after another, runs once a day on the newest wave commit, with `CI_WHOLE=1`.
