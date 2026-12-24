status: done (builder work only, awaiting independent review)
branch: wave1/tempo-today  head: 46be9815aec18ecdb0417d5790c9948a68fe5570 (code head, followed by the report commit)

## Test results (cloud agent sandbox)

WALK · Local checks only, with Bun 1.3.9 and AI_PROVIDER=fake. The reviewer and lead decide the goals. No push or merge.

| Gate | Command | Exit | Evidence |
|---|---|---:|---|
| P1 | `git merge-base --is-ancestor b472e7f HEAD` | 0 | Checked out at b472e7f on wave1/tempo-today |
| P2 | `git status -sb` and `git diff --name-only b472e7f..HEAD` checked against the route | 0 | Only the assigned paths, including this report |
| P3 | `ls insforge/migrations` | 0 | 20261223110000_today-day.sql in the assigned block |
| P4 | `AI_PROVIDER=fake bash -c 'test "$AI_PROVIDER" = fake'` | 0 | No new settings. The walk sets this itself |
| P5 | `for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"; done` | 0 | All four UNSET |
| S0 | `bun run test:unit` | 0 | Before editing, 5,146 total, 5,143 passed, 3 todo, 0 failed |
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile` | 0 | No changes |
| Q1 | `bun run lint` | 0 | Completed |
| Q1 | `bun run typecheck` | 0 | 5 successful tasks |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | 14 browser suites, 261 tests, 0 failures. Unit counts below |
| Q1 | `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 | Four checks OK |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | 1 successful task |
| Q2 | Unit portion of `env -u CLAUDECODE bun run test` | 0 | 5,149 total across 447 files, 5,146 passed, 3 existing todos, 0 failed. Three tests added. No removal or new skip |
| Q3 | `bash /tmp/w1today/pg all` | 0 | Fresh PostgreSQL 16, initdb and pg_ctl with a temporary socket, port 55510, no TCP. Loaded scripts/insforge-local/stub.sql, then all 48 migrations as project_admin. Ran all 17 available undo files newest first and their migrations again. The older 31 have no undo files |
| Q4 | Same script, separate `psql -Xq -v ON_ERROR_STOP=1` after the write | 0 | One A block at start_minute 600 following propose, accept and move |
| Q5 | Same connection, `jsonb_array_length(flow_today(B,'open_day',day)->'blocks')` | 0 | 0. B also got missing for moving A’s block and scheduling A’s task |
| Q6 | `git diff --stat b472e7f..HEAD` and `git diff --check b472e7f..HEAD` | 0 | See changed below |
| Q7 | Today walk below | 1, 0, 0 | Final run printed 32 PASS including 14 Today steps. Earlier successful run in playwright-report/tempo-walk-GZaAeE |
| Extra repository check | `CI=1 bunx playwright test --reporter=line` | 1, 143, 0 | First run 52 passed, 90 skipped, two page crashes. Second interrupted. Final run 54 passed, 90 skipped, 0 failed |

All heavy commands ran under `flock /home/user/w/heavy.lock`, including grouped shell scripts. The Bun test and walk commands used `env -u CLAUDECODE`. The final narrow layout change and screenshot wait followed the full suite. Lint, all scans, the walk with its build, and standalone Playwright ran again.

```sh
flock /home/user/w/heavy.lock env -u CLAUDECODE AI_PROVIDER=fake TEMPO_WALK_AREAS=today TEMPO_WALK_WEB_PORT=3110 TEMPO_WALK_PG_PORT=55510 TEMPO_WALK_INSFORGE_PORT=47210 TEMPO_WALK_CONVEX_PORT=47211 PG_BIN=/usr/lib/postgresql/16/bin bun scripts/tempo-walk.ts
```

## Goal checks

The real browser signed in with local test accounts on a throwaway database. The walk ran at 1280 and 390. The lines below are the runner’s output. Independent review belongs to the lead and reviewer.

- Goal 2. The walk seeded a 09:00 meeting and four tasks. Three cards had times after the meeting. No block existed for the first task before Accept. A mouse drag moved that block by 30 minutes. Reload showed the new time and a second SQL read found the same change. Two tabs started with the same version. The later write displayed “The time changed in another tab” and left the winner’s version intact.
- Goal 5. Mood 1 showed three two-minute starts and hid the fourth task, including after reload. Mood 4 restored the plan. A three-day-old task appeared only inside the closed Later section. Start fresh cleared its date and Undo restored the original value.
- Privacy. Each account was given its own private block as a fixture for the other account’s denial check. The 390 screenshot can show Private1280 because the 1280 test inserted that fixture for the 390 account. The other account’s task and block were absent on the screen and from the API, even with an owner override. Cross-owner moves and task links returned missing. The walk also checked a stale event move, a task-linked block and the 42-day limit.

```text
PASS build
PASS database
PASS servers
PASS browser
PASS 1280 replay form
PASS 1280 sign-in
PASS 1280 verify
PASS 1280 wrong code
PASS 1280 login
PASS 1280 used code
PASS 1280 onboarding
PASS 1280 today: three times
PASS 1280 today: drag and reload
PASS 1280 today: two tabs
PASS 1280 today: three small things
PASS 1280 today: rest and Later
PASS 1280 today: fresh and undo
PASS 1280 today: owner and version checks
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 today: three times
PASS 390 today: drag and reload
PASS 390 today: two tabs
PASS 390 today: three small things
PASS 390 today: rest and Later
PASS 390 today: fresh and undo
PASS 390 today: owner and version checks
playwright-report/tempo-walk-8Wvc3Y
```

### Screenshots

```text
playwright-report/tempo-walk-8Wvc3Y/1280-today-drag-and-reload.jpg
playwright-report/tempo-walk-8Wvc3Y/1280-today-fresh-and-undo.jpg
playwright-report/tempo-walk-8Wvc3Y/1280-today-owner-and-version-checks.jpg
playwright-report/tempo-walk-8Wvc3Y/1280-today-rest-and-Later.jpg
playwright-report/tempo-walk-8Wvc3Y/1280-today-three-small-things.jpg
playwright-report/tempo-walk-8Wvc3Y/1280-today-three-times.jpg
playwright-report/tempo-walk-8Wvc3Y/1280-today-two-tabs.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-drag-and-reload.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-fresh-and-undo.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-owner-and-version-checks.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-rest-and-Later.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-three-small-things.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-three-times.jpg
playwright-report/tempo-walk-8Wvc3Y/390-today-two-tabs.jpg
```

## Changed

`git diff --stat b472e7f..HEAD` at the code head. This report follows in docs/specs/tempo-wave/today.md.

```text
 apps/web/components/flow/Calendar.tsx            | 246 ++++++++++++++++------
 apps/web/components/flow/Plan.tsx                | 200 +++++++++++++++---
 apps/web/components/flow/Today.tsx               |  58 ++++--
 apps/web/components/flow/areas/today.css         |  61 ++++++
 apps/web/lib/server/ops/flow/today.ts            |  12 +-
 insforge/migrations/20261223110000_today-day.sql | 250 +++++++++++++++++++++++
 insforge/undo/today_day.sql                      |  13 ++
 scripts/walk/today.ts                            | 244 +++++++++++++++++++++-
 tests/unit/wave-today.test.tsx                   |  34 +++
 9 files changed, 1007 insertions(+), 111 deletions(-)
```

## Notes for the lead

- No requests for other files. No separate Today area spec existed at BASE. I followed the route and wave contract. The older PRD and TRD describe Today as a daily note. This change keeps the Workspace planner and the existing daily-note link.
- Suggestions use a deterministic local scheduler under AI_PROVIDER=fake. It uses plan priorities, dates, estimates, timed appointments, existing blocks and gaps. It makes no model call. The search covers the selected day from 09:00 to 22:00, including times already past. A full day may yield fewer cards. The normal load guide is 240 minutes. Small starts last two minutes each. These are implementation choices.
- Proposals use the lead’s flow_proposal with source coach and id today:YYYY-MM-DD. No proposed block is written before acceptance. Today and Plan recover pending cards and recent Undo buttons from that source. A saved time zone wins over the browser fallback.
- The contract requires undo for start_fresh but specifies no undo request. The forward call is unchanged. For restoration the same operation accepts the optional undo timestamp returned in open_day.plan.undoUntil. A private RLS table today_fresh retains just the last batch of task IDs, original dates and versions per owner. No direct client grants. It expires logically after five minutes and is cleared on undo or replaced on the next batch. A changed task prevents a partial restore.
- The first walk compared UTC fixture times against a local day. The fixture now uses the Workspace calendar. After the second walk I adjusted the phone agenda to keep the time above the title and waited for the save message to clear before the proposal screenshot.
- The additional repository Playwright command boots its own local development server on port 3000. The two initial errors both reported page crashes on the older Today shell. Its second invocation ended by signal 15. The final run exited 0 with the same local configuration, including its placeholder deployment warning. No tests or configuration were changed to work around them. Generated browser gallery artifacts and the Next dev agent file are preserved in the scratch _to_delete directory.

## Failure evidence

The last 20 lines of the first Today walk (exit 1).

```text
NOT RUN 1280 today: two tabs — requires today: drag and reload
NOT RUN 1280 today: three small things — requires today: three times
NOT RUN 1280 today: rest and Later — requires today: three small things
NOT RUN 1280 today: fresh and undo — requires today: rest and Later
NOT RUN 1280 today: owner and version checks — requires today: three times
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
FAIL 390 today: three times — UI assertion failed at walk/today.ts:69
NOT RUN 390 today: drag and reload — requires today: three times
NOT RUN 390 today: two tabs — requires today: drag and reload
NOT RUN 390 today: three small things — requires today: three times
NOT RUN 390 today: rest and Later — requires today: three small things
NOT RUN 390 today: fresh and undo — requires today: rest and Later
NOT RUN 390 today: owner and version checks — requires today: three times
playwright-report/tempo-walk-VnUimi
```

The last 20 lines of the first standalone Playwright run (exit 1).

```text
[136/144] [chromium] › tests/e2e/wiring/settings-nags-memory.spec.ts:15:7 › settings nags + memory wiring › /settings/memory renders the memory screen
[137/144] [chromium] › tests/e2e/wiring/settings-account.spec.ts:16:9 › settings + account wiring › /billing mounts its component
[138/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates mounts its component
[139/144] [chromium] › tests/e2e/wiring/today.spec.ts:10:7 › today wiring › /today mounts habit check-in and day plan markers
[140/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder mounts its component
[141/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder?from=<id> mounts its component
[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:175343) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:175367) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  2 failed
    [chromium] › tests/e2e/screens/sign-out.spec.ts:13:7 › sign out › sign-out button is visible ───
    [chromium] › tests/e2e/task-views-core.spec.ts:14:7 › core task views › today, inbox, project, priority, and energy views share one persisted task record
  90 skipped
  52 passed (2.0m)
```

The last 20 lines before the second standalone Playwright process stopped (exit 143).

```text
[108/144] [chromium] › tests/e2e/screens/coach.spec.ts:15:7 › coach screen › send a message and see a reply; thread survives reload
[109/144] [chromium] › tests/e2e/screens/command.spec.ts:30:7 › command screen › filters by title and opens the first match with Enter
[110/144] [chromium] › tests/e2e/screens/command.spec.ts:42:7 › command screen › moves the selection with arrow keys and opens it
[111/144] [chromium] › tests/e2e/screens/command.spec.ts:56:7 › command screen › opens a matching screen when clicked
[112/144] [chromium] › tests/e2e/screens/integrations.spec.ts:25:7 › integrations screen › shows planned integrations without fake connect controls
[113/144] [chromium] › tests/e2e/screens/integrations.spec.ts:42:7 › integrations screen › opens Ask the founder from the request link
[114/144] [chromium] › tests/e2e/screens/notes-save.spec.ts:15:7 › notes save race › title typed then body typed within 500ms both persist
[115/144] [chromium] › tests/e2e/screens/notes.spec.ts:15:7 › notes screen › create, open, edit, pin and delete a note; survives reload
[116/144] [chromium] › tests/e2e/screens/sign-out.spec.ts:13:7 › sign out › sign-out button is visible
[117/144] [chromium] › tests/e2e/screens/sign-out.spec.ts:26:9 › sign out › signed in › sign out lands on sign-in
[118/144] [chromium] › tests/e2e/screens/tasks-edit.spec.ts:28:7 › task editing › edit priority, energy and steps
[119/144] [chromium] › tests/e2e/screens/tasks-edit.spec.ts:61:7 › task editing › due date
[120/144] [chromium] › tests/e2e/screens/tasks-edit.spec.ts:84:7 › task editing › delete
[121/144] [chromium] › tests/e2e/task-views-core.spec.ts:14:7 › core task views › today, inbox, project, priority, and energy views share one persisted task record
[122/144] [chromium] › tests/e2e/pricing-startup.spec.ts:4:7 › an FAQ opened before hydration stays open and interactive at 1280px
[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example

[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[123/144] [chromium] › tests/e2e/waitlist-startup.spec.ts:3:5 › early Enter stays local, then a failed join can be retried
```

Final standalone Playwright run (exit 0).

```text
[136/144] [chromium] › tests/e2e/wiring/settings-nags-memory.spec.ts:15:7 › settings nags + memory wiring › /settings/memory renders the memory screen
[137/144] [chromium] › tests/e2e/wiring/settings-account.spec.ts:16:9 › settings + account wiring › /billing mounts its component
[138/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates mounts its component
[139/144] [chromium] › tests/e2e/wiring/today.spec.ts:10:7 › today wiring › /today mounts habit check-in and day plan markers
[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example
[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[140/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder mounts its component
[141/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder?from=<id> mounts its component
[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:242859) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:242917) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  90 skipped
  54 passed (2.3m)
```

## Done

WALK · Today implementation, local checks, SQL readbacks, screenshots and report. No hosted calls for model answers, no changes to access checks, no new dependencies.

## Needs me

Independent review and merge stay with the lead. No additional permissions requested.

## UNKNOWN

Real model behavior, preview, production and the merged six-area walk were outside this local assignment.
