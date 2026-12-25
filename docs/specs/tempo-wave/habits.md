# Goal 18 · Habits

Attempt 2 of 3 on `wave4/tempo-habits`. Independent review and the merge decision belong to the lead and reviewer.

## What to check

| Point | Implementation | Evidence |
| --- | --- | --- |
| B1 | Today groups Morning, Afternoon, Evening and Any time. A count uses + 1, minutes use Start and the shared focus timer, single checks use Did it. Undo removes one entry. | `wave-habits.test.tsx` checks action selection. The walk creates Water and Walk and checks the saved totals. |
| B2 | Week starts on the saved first weekday. Progress counts dates with a live check in the last 32 local dates. Partial counts have a separate mark and a spoken amount. | The leap-day test checks Sunday and Monday boundaries. The 32-day test includes an earlier check and a partial day. |
| B3 | A choice is a receipt dated for one day. It changes no other habit. The other rows return on the next local date. Mood 1 or 2 limits every view and the Today strip to one row. | The visibility test includes removed choices and both moods. SQL checks that a second owner has no choice. The walk advances one calendar day by moving across the date line at the same local time. |
| B4 | After accepts words or the title of a current block. The handler checks the block ID and title against the owner's open day. The title is saved as a cue, so renaming the block later leaves the habit unchanged. | Handler tests cover another ID, a changed title and a skipped block. The walk reads back the typed cue. |
| B5 | The five nullable settings have no backfill. Legacy weekly means one day per week and daily means seven. The original live check remains the completion record. The detail screen retains six weeks of editable days. | `insforge/tests/habits-wave4.sql` checks the five null values and the original note, timestamp and date after another check. |
| B6 | The server gets the owner from the session. SQL calculates the date in the saved zone with the browser zone as fallback. Each gesture has a UUID. A row lock serializes additions, and the owner and request ID uniquely identify a receipt. Changing a habit checks its version. Undo and changing a choice check the receipt seen by the client. | SQL checks replay, different requests, stale undo, stale edit, completion, undo, date mismatch and account isolation. Two overlapping transactions on separate connections returned counts 1 and 2. |

The first commit, `75de9b1`, moved the old controls and re-exported the strip. No dependency, shared control, backend outside Habits or existing check threshold changed. The new table has row security and no browser grants. Undo the migration only on a disposable database. It drops the settings and receipts.

## Access and persistence

Commit `6935bd8` adds only the Habits entry to `flowAreas` and to the exact expected list in `tests/unit/tempo-wave3-base.test.tsx:154`. The new regression in `tests/unit/wave-habits.test.tsx` calls the actual beta proxy with controlled identities. Approved POST continues to the handler. Missing and pending sessions get 403. The approved nested path `/api/flow/habits/x` gets 404.

At both widths the browser signed in on the local invite surface, opened `/habits` and used `/api/flow/habits`. Independent Postgres reads confirmed Water, its breakfast cue, two glasses before and after reload, one after undo, two saved minutes, the old Read check-in and the Keep only one choice. After reload one row remained. Moving the account across the date line brought back three. The second account's SQL list contained none of the first account's three IDs and its attempted addition returned `missing`.

The walk captured Today, Week and Progress in light and dark at 390 and 1280. All 12 PNGs came from the local app in this run. Minimum computed text contrast was 6.42 in light and 6.35 in dark at each width. Each tab showed keyboard focus and the document fit the viewport. The walk recorded aborted sign-in and sign-up navigation requests and no Habits diagnostics.

## Test results (cloud agent sandbox)

Bun 1.3.9. The shared scheduler ran the checks serially. The walk used ports 3123, 55523, 47223 and 47224 for web, Postgres, local InsForge and the stub respectively, with `PG_BIN=/usr/lib/postgresql/16/bin`.

| Command | Exit | Evidence |
| --- | --- | --- |
| `bun install --frozen-lockfile` | 0 | 1,324 installs checked, no changes |
| `env -u CLAUDECODE bun test tests/unit/{wave-habits,tempo-wave3-base,tempo-wave-base}.test.tsx apps/web/components/flow/Flow.test.tsx` | 0 | 93 passed, 0 failed |
| `TEMPO_WALK_AREAS=habits bun scripts/tempo-walk.ts` | 0 | Local build, database, servers, browser, onboarding and both Habits steps succeeded |
| `bun run lint` and `bun run typecheck` | 0 each | Five tasks successful in each |
| `bun run scan:forbidden-tech` | 0 | No forbidden dependencies or imports |
| `bun run scan:ram-only-audit` | 0 | 6 against baseline 10 |
| `bun run scan:design-tokens` | 0 | 2/18 arbitrary and 2/2 raw |
| `bun run check:notices` | 0 | 78 documented |
| `bash /tmp/habits-sql.sh` | 0 | Postgres 16 applied all migrations, undid and reapplied Habits, ran the fixture, then returned 1 and 2 from separate connections |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 passed |
| `env -u CLAUDECODE bun test tests/unit/wave-{capture,coach,today,updates}.test.tsx` | 1 | 137 passed, two AgentMap failures |
| `env -u CLAUDECODE bun run test` | 1 | 261 passed across 14 browser suites. Then 5,588 passed, 3 todo, 2 failed across 457 files |
| `env -u CLAUDECODE bun test tests/unit/wave-updates.test.tsx` | 1 | 20 passed, same two failures alone |
| `env -u CLAUDECODE bun test tests/unit/wave-{capture,coach,today,habits}.test.tsx apps/web/lib/insforge/{beta-flow,flow/flow}.test.ts` | 0 | 141 passed |

The grouped shell logger read the timestamp command's status. The table uses individual command summaries and the full runner's explicit exit code. The isolated reruns captured the child status directly.

## Notes for the lead

Blocked by scope. `tests/unit/wave-updates.test.tsx:156,159` expects quiet paragraphs for the hidden and practice states. `AgentMap.tsx:30,113` uses the shared `Empty` component, which now renders a div with the empty slot. The failures reproduced in isolation. The test file, AgentMap, flow/ui.tsx and ui/empty.tsx have no diff from `dbfaf4e`. No test was skipped, removed or weakened. The only existing test edited is the authorized exact list. No code change followed the full suite.

The initial merge `4415fd3` already included 34 upstream files outside Habits. Comparing the out-of-scope paths against the first-parent diff of that merge gives an exact match. The fix round adds two list entries, the proxy regression and this evidence document. No remote or other branch was used.

UNKNOWN — independent review, the all-area walk and merge proof remain with the lead. The targeted walk includes a local app build. No separate deployment or hosted check ran.

## Changes through the tested code commit

`git diff --stat dbfaf4e..6935bd8` excludes this evidence document.

```text
 apps/web/app/api/flow/habits/route.ts              |   7 +
 apps/web/components/flow/Life.tsx                  | 149 +-----
 apps/web/components/flow/areas/habits.css          | 161 ++++++
 apps/web/components/flow/areas/rooms.css           | 153 ++++++
 apps/web/components/habits/HabitAction.tsx         |  64 +++
 apps/web/components/habits/HabitForm.tsx           |  72 +++
 apps/web/components/habits/Habits.tsx              | 219 +++++++++
 apps/web/components/habits/History.tsx             |  47 ++
 apps/web/components/rooms/AgentSetup.tsx           | 231 +++++++++
 apps/web/components/rooms/AgentStrip.tsx           |  41 +-
 apps/web/components/rooms/ApprovalCard.tsx         |  70 ++-
 apps/web/components/rooms/RoomBrief.tsx            |  49 +-
 apps/web/components/rooms/RoomComposer.tsx         |  34 +-
 apps/web/components/rooms/RoomList.tsx             |   4 +-
 apps/web/components/rooms/RoomView.tsx             |  37 +-
 apps/web/lib/ai/fakes/rooms.ts                     |  12 +-
 apps/web/lib/habits/client.ts                      |  17 +
 apps/web/lib/habits/model.ts                       |  42 ++
 apps/web/lib/i18n-groups/rooms.ts                  |   5 +-
 apps/web/lib/insforge/flow/contract.ts             |   2 +-
 apps/web/lib/rooms/apps.ts                         |  22 +
 apps/web/lib/rooms/brief.ts                        |  18 +
 apps/web/lib/rooms/needs-you.ts                    |   4 +
 apps/web/lib/server/ops/flow/habits.ts             |  22 +
 apps/web/lib/server/ops/flow/rooms.ts              |  20 +-
 apps/web/lib/server/ops/room-adapters/builtin.ts   | 129 ++++-
 apps/web/lib/server/ops/room-adapters/executor.ts  |  14 +-
 apps/web/lib/server/ops/room-apps.ts               | 109 +++++
 apps/web/lib/server/ops/room-brief.ts              |  23 +-
 apps/web/lib/server/ops/rooms-db.ts                |   4 +
 apps/web/lib/server/ops/rooms.ts                   |  71 ++-
 docs/contracts/tempo-status.md                     |  30 +-
 docs/specs/tempo-wave/link.md                      |  17 +-
 docs/specs/tempo-wave/rooms.md                     | 538 +++++++++++++++++++++
 .../migrations/20261225110000_rooms-agent-apps.sql | 171 +++++++
 .../migrations/20261226100000_habits-amounts.sql   | 159 ++++++
 insforge/tests/habits-wave4.sql                    |  56 +++
 insforge/tests/rooms-wave3.sql                     |  87 ++++
 insforge/undo/habits_amounts.sql                   |   4 +
 insforge/undo/rooms_agent-apps.sql                 |  11 +
 scripts/link/check.ts                              |  63 +++
 scripts/link/front.ts                              | 137 +++++-
 scripts/link/insforge.ts                           |   2 +
 scripts/link/state.ts                              |   4 +-
 scripts/tempo-link.ts                              |  12 +-
 scripts/tempo-walk.ts                              |   2 +-
 scripts/walk/habits.ts                             | 154 ++++++
 scripts/walk/rooms.ts                              | 295 ++++++++++-
 tests/unit/tempo-link.test.ts                      | 327 +++++++++++++
 tests/unit/tempo-wave3-base.test.tsx               |   2 +-
 tests/unit/wave-habits.test.tsx                    | 105 ++++
 tests/unit/wave-rooms.test.tsx                     | 537 ++++++++++++++++++++
 52 files changed, 4306 insertions(+), 259 deletions(-)
```

STUCK wave4/tempo-habits two out-of-scope AgentMap assertions in tests/unit/wave-updates.test.tsx:156,159
