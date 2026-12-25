# Goal 17 · Calendar

Builder evidence, attempt 1 of 3. Independent review and merge belong to the lead and Opus. Local fixtures only.

## What to check

| Bar | Implementation and evidence |
| --- | --- |
| B1 | Day is the initial view. 3 days, Month and List are available at both widths. Week is available on desktop. Today takes one press. Only the chosen view is stored, keyed by the session user on this device. The walk checks the selected view after reload. |
| B2 | [FullCalendar shadcn](https://fullcalendar.io/docs/shadcn) and [licensing](https://fullcalendar.io/license) checked. The Monarch registry entry names React, Lucide, Temporal, Button and Tabs. The app supplies its own Radix controls and tokens. The lazy Month component uses FullCalendar Standard 7.2.0 DayGrid and its skeleton styles. Day, 3 days and Week share an elapsed-minute timeline. List uses the same range. No scheduler plugin, registry demo or additional UI base. Dependency and licence details are in THIRD-PARTY-NOTICES.md. |
| B3 | The title drags. The lower handle resizes or opens the keyboard editor. Free intervals accept clicks and Enter. Today range reads the visible period. Move sends the version read, item ID, kind and two instants. New standalone blocks use the existing writeTimeBlock create action because move requires an existing ID. A rejected move leaves the prior geometry in place. Stale refreshes the range and says “This changed in another tab”. The walk reads each saved block through SQL, verifies a conflicting edit in two tabs and checks another account cannot read or move the block. |
| B4 | The side list and phone sheet filter open tasks against scheduled task IDs. A drop or button offers a time before saving. Busy intervals include buffers. The client checks the gap and task link again before block_from_task. The walk verifies no row before confirmation and the chosen instant after it. The SQL operation does not accept a version or reserve the interval atomically. Concurrent new placements could still race. |
| B5 | The rule marks elapsed quarter hours, 24 pixels each. The current line paints behind blocks. Free time has dashed edges. Overlaps use separate lanes. The walk checks 60 and 75 minutes at 96 and 120 pixels. Very short or crowded titles may need focus or List to read in full. |
| B6 | The configured calendar supplies local day boundaries. Instants determine the heights and both halves of a midnight crossing. Unit cases cover New York’s 23 and 25 hour days, a missing wall time, a repeated half hour on Lord Howe Island, Tokyo and the exclusive end of an all-day event. The existing browser test covers Santiago’s skipped midnight. |
| B7 | The walk follows one block through every available view, edits by keyboard, reloads and compares a second query. The existing event form, all-day dates, Plan and Today Agenda remain available. No existing test selector changed in the calendar commits. |

The local walk captured 18 pictures, light and dark for five desktop and four phone views. Week is intentionally absent at 390. No real device, voice reader, production service or hosted data was used. No calendar schema or migration changes. The existing event detail form still uses the shared event CRUD operations. The versioned operation covers timed moves and resizes. A generic network rejection, a touch drag on a real phone and measured text contrast were not independently exercised.

## Test results (cloud agent sandbox)

Bun 1.3.9. Checks ran through the shared heavy queue one at a time. The calendar fixture used web 3113, Postgres 55513, InsForge 47213 and stub 47214 with PostgreSQL 16. The standalone build is reserved for merge proof. The walk runs its own build. The separate default Playwright configuration binds port 3000, outside this route.

| Command | Exit | Evidence |
| --- | --- | --- |
| `bun install --frozen-lockfile` | 0 | 1,330 installs, no changes |
| `bun run lint` | 0 | 5 tasks |
| `bun run typecheck` | 0 | 5 tasks |
| `env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx tests/unit/wave-today.test.tsx` | 0 | 36 tests, zero failures |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/Flow.test.tsx` | 0 | 7 tests, zero failures on isolated retry |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 scenarios including Santiago |
| `bun run scan:forbidden-tech` | 0 | No forbidden dependencies or imports |
| `bun run scan:ram-only-audit` | 0 | 6 against baseline 10 |
| `bun run scan:design-tokens` | 0 | 2/18 arbitrary and 2/2 raw |
| `bun run check:notices` | 0 | 84 entries |
| `TEMPO_WALK_AREAS=calendar bun scripts/tempo-walk.ts` | 0 | 20 checks on the earlier tree |
| `TEMPO_WALK_AREAS=calendar,today bun scripts/tempo-walk.ts` | 0 | 70 checks on the merged tree, both widths |
| `env -u CLAUDECODE bun test tests/unit/tempo-link.test.ts` | 0 | 45 tests on the isolated retry |
| `env -u CLAUDECODE bun run test` | 0 | 14 browser suites with 261 successes. Unit group 5,589 successes, zero failures and 3 existing todos across 457 files. |


## Notes for the lead

The two existing tests importing the changed Calendar directly are wave-today and Flow.test. No calendar commit changed their selectors. The wave and craft merges brought in other files, including tests and the upstream Rooms migration. The calendar commits contain no migration. No tests were removed, skipped or relaxed by the calendar changes.

Earlier checks exposed an inaccessible day-number slot, inconsistent date punctuation and a missing matchMedia guard. The calendar commits correct those. The initial combined walk was interrupted during phone sign-in after the desktop calendar scenario. The Today-only retry timed out at scripts/walk/today.ts line 821. Both widths completed in the final combined walk. The first full run reported 5,549 successful tests, 7 failures and 3 todos in the unit group. Two were calendar render errors, three were link timeouts and two expected the old Empty markup. The shared craft branch supplied the Updates test correction. The isolated browser wrapper ran in 39 seconds after exceeding 120 seconds on the busy machine.

The comparison starts at 3cc6662. The tested implementation is 97a36d3, including wave 910b0b0 and craft 5db7bfb. For scope, compare against 5db7bfb and exclude docs/contracts/tempo-status.md, brought in unchanged from 910b0b0. The complete comparison includes all required upstream merges.

## Scope and evidence

Q2. No existing test was removed, skipped or loosened by the calendar commits. Q6. The literal base comparison includes upstream files. The calendar-only comparison below isolates the work for review. The evidence document is the only change after the tested code.

Calendar scope relative to the merged craft branch, excluding the wave status document

```text
 THIRD-PARTY-NOTICES.md                      |  47 +++
 apps/web/components/calendar/Month.tsx      | 102 +++++++
 apps/web/components/calendar/Planner.tsx    | 432 ++++++++++++++++++++++++++++
 apps/web/components/calendar/Timeline.tsx   | 168 +++++++++++
 apps/web/components/calendar/useDrag.ts     |  84 ++++++
 apps/web/components/calendar/useSchedule.ts | 102 +++++++
 apps/web/components/flow/Calendar.tsx       | 118 ++------
 apps/web/components/flow/areas/calendar.css | 368 ++++++++++++++++++++++++
 apps/web/lib/calendar/schedule.ts           | 101 +++++++
 apps/web/package.json                       |   1 +
 bun.lock                                    |  13 +
 docs/specs/tempo-wave/calendar.md           | 142 +++++++++
 scripts/tempo-walk.ts                       |   2 +-
 scripts/walk/calendar.ts                    | 194 +++++++++++++
 tests/unit/wave-calendar.test.tsx           | 124 ++++++++
 15 files changed, 1908 insertions(+), 90 deletions(-)
```

Full `git diff --stat 3cc6662..HEAD` including the evidence document

```text
 THIRD-PARTY-NOTICES.md                             |  47 ++
 apps/web/components/calendar/Month.tsx             | 102 ++++
 apps/web/components/calendar/Planner.tsx           | 432 +++++++++++++++++
 apps/web/components/calendar/Timeline.tsx          | 168 +++++++
 apps/web/components/calendar/useDrag.ts            |  84 ++++
 apps/web/components/calendar/useSchedule.ts        | 102 ++++
 apps/web/components/flow/Calendar.tsx              | 118 ++---
 apps/web/components/flow/areas/calendar.css        | 368 ++++++++++++++
 apps/web/components/flow/areas/rooms.css           | 153 ++++++
 apps/web/components/flow/reload.browser.ts         |   5 +
 apps/web/components/flow/ui.tsx                    |  90 +++-
 apps/web/components/rooms/AgentSetup.tsx           | 231 +++++++++
 apps/web/components/rooms/AgentStrip.tsx           |  41 +-
 apps/web/components/rooms/ApprovalCard.tsx         |  70 ++-
 apps/web/components/rooms/RoomBrief.tsx            |  49 +-
 apps/web/components/rooms/RoomComposer.tsx         |  34 +-
 apps/web/components/rooms/RoomList.tsx             |   4 +-
 apps/web/components/rooms/RoomView.tsx             |  37 +-
 apps/web/components/ui/checkbox.tsx                |   2 +-
 apps/web/components/ui/progress.tsx                |  13 +-
 apps/web/components/ui/radio-group.tsx             |   2 +-
 apps/web/components/ui/slider.tsx                  |  17 +-
 apps/web/components/ui/switch.tsx                  |   2 +-
 apps/web/lib/ai/fakes/rooms.ts                     |  12 +-
 apps/web/lib/calendar/schedule.ts                  | 101 ++++
 apps/web/lib/i18n-groups/rooms.ts                  |   5 +-
 apps/web/lib/rooms/apps.ts                         |  22 +
 apps/web/lib/rooms/brief.ts                        |  18 +
 apps/web/lib/rooms/needs-you.ts                    |   4 +
 apps/web/lib/server/ops/flow/rooms.ts              |  20 +-
 apps/web/lib/server/ops/room-adapters/builtin.ts   | 129 ++++-
 apps/web/lib/server/ops/room-adapters/executor.ts  |  14 +-
 apps/web/lib/server/ops/room-apps.ts               | 109 +++++
 apps/web/lib/server/ops/room-brief.ts              |  23 +-
 apps/web/lib/server/ops/rooms-db.ts                |   4 +
 apps/web/lib/server/ops/rooms.ts                   |  71 ++-
 apps/web/package.json                              |   1 +
 bun.lock                                           |  13 +
 docs/contracts/tempo-status.md                     |  31 +-
 docs/specs/tempo-wave/calendar.md                  | 142 ++++++
 docs/specs/tempo-wave/craft.md                     |   8 +-
 docs/specs/tempo-wave/link.md                      |  17 +-
 docs/specs/tempo-wave/rooms.md                     | 538 +++++++++++++++++++++
 .../migrations/20261225110000_rooms-agent-apps.sql | 171 +++++++
 insforge/tests/rooms-wave3.sql                     |  87 ++++
 insforge/undo/rooms_agent-apps.sql                 |  11 +
 scripts/link/check.ts                              |  63 +++
 scripts/link/front.ts                              | 137 +++++-
 scripts/link/insforge.ts                           |   2 +
 scripts/link/state.ts                              |   4 +-
 scripts/tempo-link.ts                              |  12 +-
 scripts/tempo-walk.ts                              |   2 +-
 scripts/walk/calendar.ts                           | 194 ++++++++
 scripts/walk/parts.ts                              |  33 ++
 scripts/walk/rooms.ts                              | 295 ++++++++++-
 tests/unit/tempo-link.test.ts                      | 327 +++++++++++++
 tests/unit/wave-calendar.test.tsx                  | 124 +++++
 tests/unit/wave-parts.test.tsx                     | 397 ++++++++++++++-
 tests/unit/wave-rooms.test.tsx                     | 537 ++++++++++++++++++++
 tests/unit/wave-updates.test.tsx                   |  63 ++-
 60 files changed, 5675 insertions(+), 237 deletions(-)
```

The identifier below names the tested code before the evidence-only commit. Review is pending.

DONE wave4/tempo-calendar 97a36d39de2786e0449b7001e8d66fa48a660ced
