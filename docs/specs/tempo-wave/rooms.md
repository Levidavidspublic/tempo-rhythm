# Rooms · Goal 9 · attempt 1 of 3

WALK · Local evidence for Opus and the lead. Review and merge remain with the lead. No remote, hosted app, key or live model used.

## Preconditions and scope

| Check | Command | Exit and evidence |
|---|---|---|
| P1 | `git merge-base --is-ancestor ebc5e48 HEAD` | 0 on wave3/tempo-rooms |
| P2, Q6 | `git diff --name-only ebc5e48..HEAD` and `git diff --check ebc5e48..HEAD` | 0, scoped paths only |
| P5 | `for k in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do if [[ -v $k ]]; then echo "$k SET"; else echo "$k UNSET"; fi; done` | 0, all four UNSET |
| Q2 | `git diff ebc5e48..HEAD -- tests` | 0, only additions to the room test stub |

## Test results (cloud agent sandbox)

Q1 · `bun --version` exited 0 with 1.3.9. Heavy runs used `/home/user/w/heavy`. The route excludes the full suite and build.

| Command | Exit and output |
|---|---|
| `bun install --frozen-lockfile` | 0, 2456 packages |
| `bun run lint` | 0, 5 of 5 tasks, warnings in the workspace |
| `bun run typecheck` | 0, 5 of 5 tasks |
| `env -u CLAUDECODE bun test` with the seven files below | 0, 152 tests, 0 failed, 0 skipped, 1901 assertions |
| `bash /tmp/tempo-rooms-3160/sql.sh` | 0, CREATE FUNCTION, RESET, BEGIN, DO, ROLLBACK |
| `TEMPO_WALK_AREAS=rooms bun scripts/tempo-walk.ts` | 0, 28 recorded steps, 0 failed, 0 skipped |
| `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 for each, 71 notices documented |

Test files under `tests/unit/` were `wave-rooms.test.tsx`, `tempo-rooms-db.test.ts`, `tempo-rooms-ui.test.tsx`, `tempo-needs-you.test.tsx`, `tempo-room-brief.test.tsx`, `tempo-wave3-base.test.tsx` and `tempo-room-engine.test.ts`.

The SQL script used Postgres 16 on a temporary Unix socket at 55560 with TCP disabled. It ran `psql -v ON_ERROR_STOP=1` with `scripts/insforge-local/stub.sql`, all migrations as project_admin, `insforge/undo/rooms_agent-apps.sql`, `insforge/migrations/20261225110000_rooms-agent-apps.sql` again, then reset role and ran `insforge/tests/rooms-wave3.sql`. The walk used `PG_BIN=/usr/lib/postgresql/16/bin`, `TEMPO_WALK_WEB_PORT=3160`, `TEMPO_WALK_PG_PORT=55560`, `TEMPO_WALK_INSFORGE_PORT=47260` and `TEMPO_WALK_CONVEX_PORT=47261`.

## Observations for review

| Point | Evidence | Observed |
|---|---|---|
| B1 | SQL fixture exercises all six operations, stale setup, same connection across rooms, invalid grants, owner and gate checks. Existing room suites cover old operations. | true |
| B2 | Unit “one request contains only that room and that agent” captures model messages in both rooms including an explicit request for the other brief. | true |
| B3 | Unit “a model asking to write with a read grant” and “a stale read grant”. Direct SQL requests with an allow rule and a false read claim. | true |
| B4 | SQL digest mismatch, permission change, legacy decide and repeated claim. Unit “both old decisions” and “only the tab that claimed”. Walk “two replies and an exact change” and “decline then approve from two tabs”. | true |
| B5 | Brief and history stay in user messages. Unit “the reviewed effect wins” and the isolation and model request cases. App results do not drive mention routing. | true |
| B6 | Walk “create and write the shared brief”, “give each agent a role and separate permissions” and “reload and check the other account” at 390 and 1280. | true |

## Notes for the lead

The settings version belongs to a room membership. Reusing a handle gets a fresh version. A tool path has one operator-reviewed effect. A write requires both grants. Read-only access to a write path does not make it a read operation. The card displays the complete one-field JSON input. The reviewed tool contract has no prior-value lookup, so the preview states that the current value is unknown.

Changes use the existing protected approvals table. There is no separate runnable job. A row lock gives one caller the right to send. Approval and app confirmation are separate messages. A crash or lost response after claiming a write may leave the external result unknown. The server does not automatically retry an uncertain write.

The walk starts with a fixed clean environment. A loopback-only test fixture supplies Paper find and append in fake mode when no operator list exists. The live path uses the operator list and the signed-in owner's Executor session. The room provider uses a non-streaming completion with token counts. There is no streaming endpoint in this path.

## UNKNOWN

Real provider and external app outcomes, production deployment, and independent review remain unverified.

The scoped walk uses the existing non-streaming provider. No final usage-only streaming frame was exercised. The default built-in pair was exercised in the browser. The optional Add agent form for an existing room was not separately walked. The shared walk builds its own local web server. No separate full build was run.

## Earlier runs

The first unit command exited 1. Validation threw before the handler returned a promise. Making the handler async preserved the assertion and the route contract. The first walk exited 1. It read the edited text while the form still showed Saving. The walk now waits for the read-only brief before checking the row. The local app fixture also recognizes the built loopback server. A grouped rerun exited 143 during typecheck with no diagnostic. The last grouped run completed all four checks. Local browser images are in `playwright-report/tempo-walk-aRIbeL/`.

### First unit run, exit 1

```text
(pass) P15 Needs-you list > decide_job on a job with a room card decides the card too
(pass) P15 Needs-you list > live jobs: list from connect_needs_you, yes goes through PR #2331 agents with the stored version [1.00ms]
(pass) P15 Needs-you list > route ops: needs_you, decide, decide_job; bad ids and decisions are refused [1.00ms]
(pass) P15 cards on screen > a card asks in plain words and shows Approve and Decline [2.00ms]
(pass) P15 cards on screen > the buttons wait while the card's own request runs
(pass) P15 cards on screen > after a decision the card says what happened, with no buttons [1.00ms]
(pass) P15 cards on screen > card titles for every reason
(pass) P15 cards on screen > the inbox lists room cards and Executor jobs, with where each one is [2.00ms]
(pass) P15 cards on screen > the inbox: empty, loading, error and a jobs problem [2.00ms]
(pass) P15 cards on screen > a room shows its cards under the agents [3.00ms]
(pass) P15 cards on screen > every Needs-you key has English and Hebrew, and the nav has the inbox [3.00ms]
(pass) P15 cards on screen > the migration is additive and its undo only removes the new function [1.00ms]

1 tests failed:
(fail) only operator paths appear and the browser cannot dispatch an internal call or supply permissions [6.00ms]

 150 pass
 1 fail
 1895 expect() calls
Ran 151 tests across 7 files. [1.70s]
```

### First walk, exit 1

```text
PASS 1280 used code
PASS 1280 onboarding
FAIL 1280 rooms: create and write the shared brief — UI assertion failed in toBe at walk/rooms.ts:47 < tempo-walk.ts:732
NOT RUN 1280 rooms: give each agent a role and separate permissions — requires rooms: create and write the shared brief
NOT RUN 1280 rooms: two replies and an exact change — requires rooms: give each agent a role and separate permissions
NOT RUN 1280 rooms: decline then approve from two tabs — requires rooms: two replies and an exact change
NOT RUN 1280 rooms: reload and check the other account — requires rooms: decline then approve from two tabs
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
FAIL 390 rooms: create and write the shared brief — UI assertion failed in toBe at walk/rooms.ts:47 < tempo-walk.ts:670 < tempo-walk.ts:732
NOT RUN 390 rooms: give each agent a role and separate permissions — requires rooms: create and write the shared brief
NOT RUN 390 rooms: two replies and an exact change — requires rooms: give each agent a role and separate permissions
NOT RUN 390 rooms: decline then approve from two tabs — requires rooms: two replies and an exact change
NOT RUN 390 rooms: reload and check the other account — requires rooms: decline then approve from two tabs
playwright-report/tempo-walk-MaoLWM
```

### Interrupted rerun, exit 143

```text
$ turbo run typecheck
• turbo 2.9.6

   • Packages in scope: @tempo/config, @tempo/types, @tempo/ui, @tempo/utils, tempo-rhythm-mobile, tempo-rhythm-web
   • Running typecheck in 6 packages
   • Remote caching disabled, using shared worktree cache

@tempo/types:typecheck: cache hit, replaying logs 2ac4824b7b5de1e1
@tempo/types:typecheck: $ tsc --noEmit
@tempo/utils:typecheck: cache hit, replaying logs 6ac9f7035c61a619
@tempo/utils:typecheck: $ tsc --noEmit
@tempo/ui:typecheck: cache hit, replaying logs 6e6c6c3682a3ad22
@tempo/ui:typecheck: $ tsc --noEmit
tempo-rhythm-web:typecheck: cache miss, executing 6b0a90a4fff7b8e0
tempo-rhythm-mobile:typecheck: cache hit, replaying logs 6c84cbc9d1910f34
tempo-rhythm-mobile:typecheck: $ tsc --noEmit
tempo-rhythm-web:typecheck: $ tsc --noEmit
```

## Changes

`git diff --stat ebc5e48..HEAD`

```text
 apps/web/components/flow/areas/rooms.css           | 153 +++++++++++
 apps/web/components/rooms/AgentSetup.tsx           | 231 ++++++++++++++++
 apps/web/components/rooms/AgentStrip.tsx           |  41 ++-
 apps/web/components/rooms/ApprovalCard.tsx         |  41 ++-
 apps/web/components/rooms/RoomBrief.tsx            |   6 +-
 apps/web/components/rooms/RoomComposer.tsx         |  34 ++-
 apps/web/components/rooms/RoomList.tsx             |   4 +-
 apps/web/components/rooms/RoomView.tsx             |  33 ++-
 apps/web/lib/ai/fakes/rooms.ts                     |  11 +-
 apps/web/lib/i18n-groups/rooms.ts                  |   5 +-
 apps/web/lib/rooms/apps.ts                         |  22 ++
 apps/web/lib/rooms/needs-you.ts                    |   4 +
 apps/web/lib/server/ops/flow/rooms.ts              |  20 +-
 apps/web/lib/server/ops/room-adapters/builtin.ts   |  57 +++-
 apps/web/lib/server/ops/room-adapters/executor.ts  |  14 +-
 apps/web/lib/server/ops/room-apps.ts               | 108 ++++++++
 apps/web/lib/server/ops/room-brief.ts              |  13 +-
 apps/web/lib/server/ops/rooms-db.ts                |   4 +
 apps/web/lib/server/ops/rooms.ts                   |  58 +++-
 docs/specs/tempo-wave/rooms.md                     | 164 ++++++++++++
 .../migrations/20261225110000_rooms-agent-apps.sql | 167 ++++++++++++
 insforge/tests/rooms-wave3.sql                     |  79 ++++++
 insforge/undo/rooms_agent-apps.sql                 |  11 +
 scripts/walk/rooms.ts                              | 197 +++++++++++++-
 tests/unit/wave-rooms.test.tsx                     | 291 +++++++++++++++++++++
 25 files changed, 1695 insertions(+), 73 deletions(-)
```

## Fix round 1

Attempt 2 of 3 · WALK · 2026-12-24 · From reviewed head `3f72979` on `wave3/tempo-rooms`. Tests first in `edb9f01`. The lead owns review and merge.

The editor reads the latest brief on stale and compares each field with the version the person opened. Untouched fields take the saved text. Conflicts show “Saved now” below the person's words. Only another explicit save submits that version. A later change repeats the comparison.

Agents with apps request JSON. A plain answer uses `{"text":"reply"}`. Only the model's outer response can request a call. A fence or surrounding words are allowed. Multiple or unreadable requests give one explanation and no action. The fake provider alone gets test tags. Returned app text has a source line and goes straight to the conversation.

| Point | Evidence | Observed |
|---|---|---|
| B1, S1 | SQL fixture exercises the six operations and distinguishes empty connections by handle. Shared nonempty references still match across handles. | true |
| B2 | “one request contains only that room and that agent” and the second account readback | true |
| B3, M2 | “one model request can be bare, fenced or surrounded by words”, “broken or multiple requests”, read-only denial and the crafted SQL request | true |
| B4, S2, S3 | SQL approves after a role and instructions edit and refuses after rights change. The walk checks field text, exact input, digest and competing approvals. The render test checks line breaks. | true |
| B5, S5, S6 | “a JSON example in a spoken answer stays text”, “the reviewed effect wins”, provider prompt checks and the Paper source line | true |
| B6, M1, S4, S7 | “the next explicit save”, “a missing conductor and a removed sender”, “save a draft after Tempo updates the brief” and “compare both tabs before replacing a purpose” | true |

### Test results (cloud agent sandbox)

Bun 1.3.9. Heavy commands used `/home/user/w/heavy` one at a time. P1, P2, P5, Q2 and Q6 used the commands above. The scope check also used the route's allow file. All four key names were UNSET. No existing unit assertion changed. The walk checks the exact JSON inside the disclosure and the readable field on the card.

| Q1 command | Exit and result |
|---|---|
| `bun install --frozen-lockfile` | 0, no changes |
| `bun run lint` | 0, 5 of 5 tasks, workspace warnings |
| `bun run typecheck` | 0, 5 of 5 tasks |
| `env -u CLAUDECODE bun test` with the same seven files listed above | 0, 159 passed, 0 failed, 0 skipped, 1961 assertions |
| `bash /tmp/tempo-rooms-3160/sql.sh` | 0, throwaway Postgres 16 on 55560, migrations, undo, reapply, fixture DO and ROLLBACK |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0, 10 passed, 0 failed, 0 skipped |
| `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 for each, 71 notices |
| `env -u TZ PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3160 TEMPO_WALK_PG_PORT=55560 TEMPO_WALK_INSFORGE_PORT=47260 TEMPO_WALK_CONVEX_PORT=47261 TEMPO_WALK_AREAS=rooms bun scripts/tempo-walk.ts` | 0, 32 passed, 0 failed, 0 skipped. Images in `playwright-report/tempo-walk-IcFeXg/` |
| `env -u CLAUDECODE bun run test` | 1 on the first run, 298 passed and 20 failed with 1 error after the Habit/Goal preview click timed out and Chromium closed. The runner stopped before the unit group. |
| Same whole command, second run | 1, 5694 passed including all 326 browser tests, 3 todo, 0 skipped, 1 failed. Only the known Jobs case at `tests/unit/wave-jobs.test.tsx:177` failed. |
| Same whole command, third run | 1, 5694 passed, 3 todo, 0 skipped, 1 failed. The same Jobs assertion was the only failure. Q1 full suite remains red under the route's known base exception. |

### Notes for the lead

The corrected retry in Jobs is the known base failure named in the route. `git diff --exit-code ebc5e48 HEAD -- tests/unit/wave-jobs.test.tsx` exited 0. No Jobs file changed. The full command ran again after the timeout and again after the Jobs assertion. No individual test was substituted. The earlier room test process stalled after rejecting a duplicate local declaration and was stopped. After the binding was renamed the full seven-file command succeeded.

P1, P2, Q2 and Q6 all checked locally. `git merge-base --is-ancestor ebc5e48 HEAD` and `git diff --check ebc5e48..HEAD` exited 0. `git diff --name-only ebc5e48..HEAD | grep -Evcf ../allow/wave3-tempo-rooms.txt` returned 0 paths outside scope (grep exit 1 for no matches). `git diff --numstat 3f72979..HEAD -- tests/unit` exited 0 with 170 added and 0 removed.

UNKNOWN for a live provider, an external app, a separate production build and independent review of this head. Only local fake services were used. The route assigns the separate build to the merge proof.

### Failure logs

#### Seven room files, interrupted after a compile error, exit 143

```text
(pass) P12 undo > the migration is additive: no drop, no rename, no type change

tests/unit/tempo-rooms-ui.test.tsx:

# Unhandled error between tests
-------------------------------
82 |   const result = await send(deps, tool.path, { [tool.field]: call.value });
             ^
error: "result" has already been declared
    at /home/user/w/wave3-tempo-rooms/apps/web/lib/server/ops/room-apps.ts:82:9

68 |   const result = await flowSql(deps.db, "flow_rooms", deps.u, "_request", {
             ^
note: "result" was originally declared here
   at /home/user/w/wave3-tempo-rooms/apps/web/lib/server/ops/room-apps.ts:68:9
-------------------------------


tests/unit/tempo-wave3-base.test.tsx:
Terminated
```

#### First full command, exit 1

```text
171 |
172 | async function open(query = "", width = 390) {
173 |   if (!browser || !server) throw new Error("Fixture not started");
174 |   page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
                             ^
error: newPage: Target page, context or browser has been closed
 log: [],

      at open (/home/user/w/wave3-tempo-rooms/tests/unit/tempo-habit-goal-templates.test.tsx:174:24)
      at /home/user/w/wave3-tempo-rooms/tests/unit/tempo-habit-goal-templates.test.tsx:396:11
(fail) Habit/Goal personal template drafts > phone and desktop gallery and editable draft fit en/he light/dark with one main and h1 [13.00ms]

 2 pass
 20 fail
 1 error
 89 expect() calls
Ran 22 tests across 1 file. [28.61s]

tests/unit/tempo-habit-goal-templates.test.tsx failed (exit 1)
error: script "test" exited with code 1
```

#### Second full command, exit 1

```text
(pass) useHabitCheckInsForDate > passes skip to habitCheckIns:listForDate and returns its result unchanged
(pass) useHabitCheckInsForDate > HabitCheckInStrip reads check-ins through useHabitCheckInsForDate [1.00ms]

3 tests todo:
(todo) Agent component under Bun: unresolved coverage > scheduler-driven deletion (deleteAllForThreadIdAsync) under Bun fake timers
(todo) Agent component under Bun: unresolved coverage > streaming deltas, abort and timeout cleanup (streams.*)
(todo) Agent component under Bun: unresolved coverage > vector and text search over saved messages


1 tests failed:
(fail) a corrected retry keeps the explanation and uses the corrected steps [42.00ms]

 5368 pass
 3 todo
 1 fail
 95978 expect() calls
Ran 5372 tests across 454 files. [132.85s]

unit tests (102 files in tests/unit, browser suites excluded) failed (exit 1)
error: script "test" exited with code 1
```

#### Third full command, exit 1

```text
(pass) useHabitCheckInsForDate > passes skip to habitCheckIns:listForDate and returns its result unchanged
(pass) useHabitCheckInsForDate > HabitCheckInStrip reads check-ins through useHabitCheckInsForDate

3 tests todo:
(todo) Agent component under Bun: unresolved coverage > scheduler-driven deletion (deleteAllForThreadIdAsync) under Bun fake timers
(todo) Agent component under Bun: unresolved coverage > streaming deltas, abort and timeout cleanup (streams.*)
(todo) Agent component under Bun: unresolved coverage > vector and text search over saved messages


1 tests failed:
(fail) a corrected retry keeps the explanation and uses the corrected steps [6.00ms]

 5368 pass
 3 todo
 1 fail
 95978 expect() calls
Ran 5372 tests across 454 files. [197.03s]

unit tests (102 files in tests/unit, browser suites excluded) failed (exit 1)
error: script "test" exited with code 1
```

### Changes in this head

`git diff --stat ebc5e48..HEAD`

```text
 apps/web/components/flow/areas/rooms.css           | 153 +++++++
 apps/web/components/rooms/AgentSetup.tsx           | 231 +++++++++++
 apps/web/components/rooms/AgentStrip.tsx           |  41 +-
 apps/web/components/rooms/ApprovalCard.tsx         |  70 +++-
 apps/web/components/rooms/RoomBrief.tsx            |  40 +-
 apps/web/components/rooms/RoomComposer.tsx         |  34 +-
 apps/web/components/rooms/RoomList.tsx             |   4 +-
 apps/web/components/rooms/RoomView.tsx             |  37 +-
 apps/web/lib/ai/fakes/rooms.ts                     |  11 +-
 apps/web/lib/i18n-groups/rooms.ts                  |   5 +-
 apps/web/lib/rooms/apps.ts                         |  22 +
 apps/web/lib/rooms/brief.ts                        |  12 +
 apps/web/lib/rooms/needs-you.ts                    |   4 +
 apps/web/lib/server/ops/flow/rooms.ts              |  20 +-
 apps/web/lib/server/ops/room-adapters/builtin.ts   | 107 ++++-
 apps/web/lib/server/ops/room-adapters/executor.ts  |  14 +-
 apps/web/lib/server/ops/room-apps.ts               | 109 +++++
 apps/web/lib/server/ops/room-brief.ts              |  23 +-
 apps/web/lib/server/ops/rooms-db.ts                |   4 +
 apps/web/lib/server/ops/rooms.ts                   |  71 +++-
 docs/specs/tempo-wave/rooms.md                     | 343 +++++++++++++++
 .../migrations/20261225110000_rooms-agent-apps.sql | 171 ++++++++
 insforge/tests/rooms-wave3.sql                     |  87 ++++
 insforge/undo/rooms_agent-apps.sql                 |  11 +
 scripts/walk/rooms.ts                              | 275 +++++++++++-
 tests/unit/wave-rooms.test.tsx                     | 461 +++++++++++++++++++++
 26 files changed, 2279 insertions(+), 81 deletions(-)
```
