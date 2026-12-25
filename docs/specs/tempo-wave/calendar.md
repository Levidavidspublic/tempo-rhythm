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

## Fix round 1

WALK · Attempt 2 of 3. Started from 7223055, merged c223d81 without conflicts as 2730caf. Calendar edits changed no schema or shared component. No remote or deployment. The lead and independent reviewer own the verdict.

| Review | What changed and how the walk checks it |
| --- | --- |
| M1, B3/B7 | Both editor entrances use the displayed range and its version. Event updates match the session user, live row ID and updated_at in one database update. A title edit preserves the original instant, including a repeated clock minute. The walk moves Dentist, renames it and tries another edit after a competing update. |
| M2, B4/B6 | The task and New forms check the clock of the date SQL will actually receive. If no matching date exists the form explains the plan zone and stays open. Move checks the source and destination plans. A different returned instant is reported. The walk checks a New York afternoon against a Tokyo plan and reads the saved morning time. |
| M3, B3/B6 | The drag measures dates from the pressed column. Both halves of Night train move 15 minutes each. The preview includes the day. |
| M4, B3 | Touch scroll on a title cannot start a move. Handles support deliberate drags. Month and List have no vertical time scale. Undo uses the acknowledged version for eight seconds. Chromium touch input checks each available view. A separate step holds the first write through a second drag and verifies both moves and Undo with SQL. |
| M5, B3 | A failed range read has its own retry state. The walk opens New after the failure and checks that the text survives a successful retry. |
| M6, B3 | An open form keeps its ID. A lost acknowledgement triggers another read and a message that the save is unconfirmed. The walk checks the database before and after the second Save. |
| B1/B2/B5 | The heading opens the shared calendar in a popover. The existing five views and mobile set remain. Free labels are confined to Day gaps of at least an hour. Two lanes and a count link lead to List. The walk checks ten overlaps, equal Month cells and a single empty List prompt. No new dependency or hour formatter. |

The initial walk at f193dd7 ran the unmodified calendar. Both widths passed the original view scenario and failed all six new cases. The failures were the edited event at line 232, the task at 258, overnight block at 276, thumb scroll at 298, missing retry at 316 after checking the saved row, and duplicate creation at 340. The later walk simulates unusable responses with a null body so intentional transport failures do not pollute the whole walk's diagnostics. The real write goes through before the reply is lost.

### Test results (cloud agent sandbox)

Bun 1.3.9. Local throwaway Postgres 16. The checks ran serially through the shared heavy queue. The original failing walk is recorded above. The next run exited 1 with 35 successful checks. Opening the desktop editor before the move reply arrived correctly refused a stale save but still showed the old time. Opening either editor now waits for the move queue and uses its acknowledged version. The first pictures also showed that the phone toolbar could overflow inside its container. The final walk checks its height and each button's bounds. The first lint run exited 1 on the two refresh dependencies. The loaded snapshot now records both and exposes refresh progress through aria-busy independently of controls.

| Command | Exit | Evidence |
| --- | --- | --- |
| `bun install --frozen-lockfile` | 0 | 1,330 installs, no changes |
| `bun run lint` | 0 | 5 tasks |
| `bun run typecheck` | 0 | 5 tasks, web uncached |
| `env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx tests/unit/wave-today.test.tsx ./apps/web/components/flow/Flow.test.tsx` | 0 | 44 passed, 0 failed |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 scenarios, 0 failed |
| `bun run scan:forbidden-tech` | 0 | No forbidden dependencies or imports |
| `bun run scan:ram-only-audit` | 0 | 6 against baseline 10 |
| `bun run scan:design-tokens` | 0 | 2/18 arbitrary and 2/2 raw |
| `bun run check:notices` | 0 | 84 entries |
| `TEMPO_WALK_AREAS=calendar bun scripts/tempo-walk.ts` | 0 | Build, database, servers, browser and both widths. 36 checks, zero failures on 79e9901. An earlier process stopped with signal 15 during its build. |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/reload.browser.ts` | 1 | Additional check. Timed out at 120 seconds twice, including the isolated retry. UNKNOWN whether the full scenario completes. |

whole test and walk: checking machine, asked

### Notes for the lead

The calendar walk used ports 3113, 55513, 47213 and 47214, with PG_BIN set to the PostgreSQL 16 binaries. TEMPO_CALENDAR_PICTURES selects the output folder. The 18 fix1- pictures cover five desktop and four phone views in both themes. Week stays desktop-only. Pictures wait for the real app fonts. There are two rows of phone controls, with column labels on 3 days. The shared calendar opens from the heading. The native date jump is retained for direct keyboard entry on focus. The written Add event link is gone. An icon beside New retains event creation and its accessible name. These choices keep the existing browser selectors functional without editing out-of-scope tests.

The isolated app tests and scans preceded the last change that exposes refresh progress to assistive technology. Lint, typecheck and the final calendar walk include that change. No existing test was removed, skipped or relaxed. The calendar commits touch only the allowlist. The shared merge accounts for the other paths since 7223055.

UNKNOWN · Completion of the separate draft-recovery browser test, physical phone, screen reader, concurrent new task placement between preflight and SQL, and the checking machine results. Touch input used Chromium. No hosted services or real accounts.

The separate draft-recovery browser test printed the following on its first run and its isolated retry. Neither run printed a failed assertion.

```text
bun test v1.3.9 (cf6cdbbb)

apps/web/components/flow/reload.browser.ts:
killed 1 dangling process
(fail) Flow only restores unsaved work in the same account and tab [120005.77ms]
  ^ this test timed out after 120000ms.

 0 pass
 1 fail
 178 expect() calls
Ran 1 test across 1 file. [120.68s]
bun test v1.3.9 (cf6cdbbb)

apps/web/components/flow/reload.browser.ts:
killed 1 dangling process
(fail) Flow only restores unsaved work in the same account and tab [120918.81ms]
  ^ this test timed out after 120000ms.

 0 pass
 1 fail
 148 expect() calls
Ran 1 test across 1 file. [121.82s]
```

Calendar changes since the shared merge, before the evidence-only commit, from `git diff --stat 2730caf..79e9901`

```text
 apps/web/components/calendar/Planner.tsx    | 324 ++++++++++++++++++++-------
 apps/web/components/calendar/Timeline.tsx   |  80 ++++---
 apps/web/components/calendar/useDrag.ts     |  42 ++--
 apps/web/components/calendar/useSchedule.ts | 102 +++++----
 apps/web/components/flow/Calendar.tsx       |  63 +++---
 apps/web/components/flow/areas/calendar.css | 133 ++++++++---
 apps/web/lib/calendar/editEvent.ts          |  38 ++++
 apps/web/lib/calendar/schedule.ts           |  21 +-
 scripts/walk/calendar.ts                    | 332 +++++++++++++++++++++++++++-
 tests/unit/wave-calendar.test.tsx           |  13 ++
 10 files changed, 927 insertions(+), 221 deletions(-)

```

Tested implementation before the evidence commit. Independent review is pending.

DONE wave4/tempo-calendar 79e9901e04dc9941e49e4e7dbf620d7b064eac71

## Fix round 2

WALK · 2026-12-25 · Attempt 3 of 3. Base `69429f4`. Tested code `e8b2e75f6ca063c4553e23d146279369b313f386`. Local branch only.

### What changed and what the browser measured

M1 · Only the shared picker in Calendar has `.tf .cal-picker nav { flex-direction: row }`. The walk waits for fonts and animation, measures both arrows, title and date table, and requires positive dimensions, horizontal separation and vertical clearance. On 69429f4 with the new assertion the walk exited 1 at both widths. The bottom arrow reached 48 px into the grid. After the fix the measurements below held in both themes.

| Width | Previous arrow right | Title left–right | Next arrow left | Header bottom | Grid top |
| --- | --- | --- | --- | --- | --- |
| 1280 before | 446 | 369–479 | 402 | 263 | 215 |
| 1280 after | 328 | 369–479 | 520 | 203 | 215 |
| 390 before | 185 | 105.5–220.5 | 141 | 231 | 183 |
| 390 after | 67 | 105.5–220.5 | 259 | 171 | 183 |

B1, B2, B7 · The five desktop views and four phone views still show the same saved block after reload. The title picker replaces the focus-only date field. + New opens Block or Event. The Event choice keeps the accessible name “Add event” because three external tests use that name. FullCalendar and dependencies are unchanged. The walk opens the picker at lines 135, 155 and 327, Event at 156–158 and Block at 413, 506 and 526. No registration change in scripts/tempo-walk.ts.

B3, B4 · Undo clears on creation and planning. Moves taking over 500 ms say “Saving…”. Touch in 3 days uses one handle to move, with length available on tap. A refused event edit keeps the words. A changed retry after a lost reply checks the saved block ID before explaining that the original already exists. The walk reads back the two drags, Undo, task placement, stale edit and lost reply, including the changed retry and the original repeated Save.

B5, B6 · Crowded hours reserve room for each start time’s count. The walk checks 10 overlapping items, separate marks at noon and 15:00 clear of both visible lanes, and the remembered view after opening List. Phone Month checks event contrast against paper at 3:1 or better in both themes. Zone, overnight and clock change coverage remains in the walk and unit tests.

### Test results (cloud agent sandbox)

Bun 1.3.9. Sequential through /home/user/w/heavy. No tests removed, skipped or loosened.

| Command | Exit | Result |
| --- | --- | --- |
| bun install --frozen-lockfile | 0 | installed |
| bun run lint | 0 | 5 tasks succeeded |
| bun run typecheck | 0 | web checked uncached |
| bun run scan:forbidden-tech | 0 | OK |
| bun run scan:ram-only-audit | 0 | OK |
| bun run scan:design-tokens | 0 | OK |
| bun run check:notices | 0 | OK |
| env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx tests/unit/wave-today.test.tsx | 0 | 37 passed |
| env -u CLAUDECODE bun test ./apps/web/components/flow/Flow.test.tsx | 1 | 6 passed, browser wrapper failed |
| env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts | 1 | 8 passed, 2 failed as below |
| TEMPO_WALK_AREAS=calendar bun scripts/tempo-walk.ts | 0 | 36/36, 1280 and 390, route ports, production build and throwaway Postgres |

whole test and walk: checking machine, asked

### Known faults and notes for the lead

S8 · Three quick drags on a slow connection can drop the third on a phone. Left as requested.

- blocked: scope overflow apps/web/components/flow/review.browser.ts — outside the allow file. Line 73 waits for Add event before opening New. Line 218 fills the removed Calendar date field. Both timed out at 5000 ms in Flow and again in the separate review run. Open New and wait for the Add event button by role at 73. At 218 open the month title, navigate to September 2026 and choose September 1. Keep Plan’s date input at 230 and all month counts.
- blocked: scope overflow apps/web/components/flow/reload.browser.ts — outside the allow file. The calendar branch needs to click New before button(action) at 184, 202, 220 and 227.
- blocked: scope overflow apps/web/components/flow/practice.browser.ts — outside the allow file. Open New before the Add event click at 125. The choice is mounted only when New opens.

Done · Four open-picker pictures and 18 view pictures saved outside the tree under /home/user/w/reports/calendar/fix2-*.png. No remote.
Needs me · Lead to include the three browser files for selector-only updates.
UNKNOWN · Whole checks on the checking machine, external reload and practice suites, physical phone.

Code diff from 69429f4 to e8b2e75

```text
 apps/web/components/calendar/Planner.tsx    | 114 ++++++++++++-------
 apps/web/components/calendar/Timeline.tsx   |  27 +++--
 apps/web/components/calendar/useDrag.ts     |   3 +-
 apps/web/components/calendar/useSchedule.ts |  11 +-
 apps/web/components/flow/areas/calendar.css |  23 ++--
 scripts/walk/calendar.ts                    | 163 +++++++++++++++++++++++++---
 6 files changed, 259 insertions(+), 82 deletions(-)
```

### Browser selectors after the scope update

The lead added all three browser files to the allow list. Commit `761031af92cb0db07519296c37eee618cb204f88` supersedes the earlier selector blockers. Only the form-opening steps and calendar date selection changed. All subsequent assertions, the Plan date input and every timeout are unchanged.

Each changed line below is relative to apps/web/components/flow at 761031a.

| File | Line | Change |
| --- | --- | --- |
| review.browser.ts | 73 | Open New in place of the old text lookup at 73 |
| review.browser.ts | 74 | Wait for the exact Add event button by role |
| review.browser.ts | 219 | Open the calendar heading instead of filling the date input at old line 218 |
| review.browser.ts | 220 | Locate the shared picker |
| review.browser.ts | 221 | Read the selected cell’s ISO date |
| review.browser.ts | 222 | Extract year and month |
| review.browser.ts | 223 | Calculate the signed offset to September 2026 |
| review.browser.ts | 224 | Select previous or next month by role |
| review.browser.ts | 225 | Click once for each month of the offset |
| review.browser.ts | 226 | Choose September 1, 2026 |
| reload.browser.ts | 184 | Open New before the first calendar action |
| reload.browser.ts | 203 | Open New after reloading the draft |
| reload.browser.ts | 222 | Open New after saving and reloading |
| reload.browser.ts | 230 | Open New after closing, before discarding the draft |
| practice.browser.ts | 125 | Open New before Add event |

Sequential through /home/user/w/heavy with Bun 1.3.9 and Node 24.22.1. Browser paths below are relative to apps/web/components/flow. The two timeouts were retried once each.

| Command | Exit | Result |
| --- | --- | --- |
| bun run lint | 0 | 5 tasks succeeded |
| bun run typecheck | 0 | 5 tasks succeeded, web uncached |
| env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts | 0 | 10 passed, including focus navigation and Santiago |
| env -u CLAUDECODE bun test ./apps/web/components/flow/Flow.test.tsx | 0 | 7 passed, including the browser wrapper |
| env -u CLAUDECODE bun test ./apps/web/components/flow/reload.browser.ts | 1 twice | 120000 ms test timeout after 96 then 191 expect calls. No failed assertion printed. The same limit was hit on afff5ab’s base during review. |
| node apps/web/components/flow/practice.browser.ts | 1 twice | Playwright config’s local dev server on localhost:3000 returned HTTP 200 for sign-in. Line 30 timed out after 10000 ms waiting for .tf-entry button before the calendar step. No component renders that class at afff5ab. |

Done · WALK. Selector changes committed. The earlier review and Flow failures are resolved. No whole test or whole walk run here.
Needs me · Lead to check the practice entry point and run reload on the checking machine. S8 remains as requested.
UNKNOWN · Reload completion and practice coverage of the calendar. No change to sign-in or time limits.

DONE wave4/tempo-calendar 761031af92cb0db07519296c37eee618cb204f88

## Forms

WALK · 2026-12-25 · Branch `wave4/tempo-calendar-forms` from `2053812888aed6e894d7b9c130dc7af9f4437110`. The previous branch stands still. No remote.

### Findings and evidence

M1 · With only the new walk cases on 2053812 all six cases failed at 390 and 1280. A move, Undo or stale response closed the new block form. An event or a failed move showed the wrong feedback. Another block’s length editor waited on the first move. Each case holds the request for at least four seconds. The checks cover values, active input, title caret, no unrelated alert, the source row and a separate query for the one saved result or changed length. An editor now waits only for moves of its own item. Earlier errors are labelled separately after the sheet closes.

M2 · Read result, lines, test.log, walk.log and walk-again.log from the checking machine for 2053812. The test log recorded 5661 pass, 3 todo, 0 fail. Both walks failed Calendar wording and logout at both widths. The local baseline also failed the wording at both widths. Today’s Calendar check now compares the displayed range with both stored instants and checks the heading in words. Plan retains its original assertion. Both still check ISO dates and horizontal overflow. Reach passed on the machine’s second try. OTP and general diagnostics remain with the lead.

M3 · The original event case stopped after a refused edit with “Stale” still in the open form. usePlannerText stored that unsaved event under form:event. A new page restored it from the same tab, so Sign out correctly asked about unsaved changes. M5 also left “Keep this” open. Its block was previously only in memory. Persisting block edits in this round made that second unfinished form survive navigation too. The red sign-out probe reproduced the exact question at both widths and identified both kinds of entries. The successful event retry had cleared its own entry before M5. No blanket draft deletion was added.

The event case now reopens, compares, keeps the draft, loses a successful reply and retries. The stored title and version are unchanged by the retry. M5 explicitly closes after all original checks. A dirty event asks whether to discard. Accepting clears it. Declining keeps a recoverable draft, or keeps the editor open for an event removed elsewhere. Block Close and Escape discard that block’s edits. Returning fields to their original values clears the block entry. The final probe checks for zero non-coach page drafts and clicks Sign out in a same-origin popup with a copy of the tab state. It records any question and intercepts the sign-out request before revocation so later walk steps retain their session. This tests the decision to sign out, not server logout.

### Which form each path can close

- useSchedule.ts 28–37, 77–115 and 130–138. A new opening, dismissal or unmount invalidates older callbacks. Only the submitting editor can run finish at 98. Refresh, acknowledgement, stale, missing, validation and lost answers close none. Delayed opens recheck the editor before showing.
- Planner.tsx 68–72, 115–136. begin opens one block, task placement or length form. close removes its own tab entry and empties that draft. openEvent sets one event or clears it only when called with undefined at 586.
- Planner.tsx 208. The length or move form closes on its own successful submit. Drag, resize by hand and Undo have no form to close. The task picker at 216 and 567 closes only the Not planned yet sheet.
- Planner.tsx 310 and 598. Successful creation closes the submitting New Block or task placement form. Its own Close or Escape uses the same scoped cleanup. A time mismatch does not dismiss a form.
- Planner.tsx 575–586 and Calendar.tsx 258–282, 382. A successful event save or explicit removal finishes only its mounted event editor. Its review sheet and regular sheet share dismiss for Close and Escape. Discard draft and Use saved text reset that event’s fields only. An exact stored match reconciles a retried event edit.
- Planner.tsx 680–681. Edit event deliberately switches from that event’s length sheet to its full editor. Any unsaved length fields remain recoverable in the length sheet.
- Calendar.tsx 56–57, 88, 91 and 225. Plan’s inline mover toggles just that row or finishes its own move. The separate Plan block editor clears only Plan’s selected block. Neither writes the Calendar form state.

Before and after, a modal blocks date and view clicks behind it. Editing its date keeps the other inputs. Leaving the screen unmounts the sheet. Events already restored by account and tab. Block fields previously disappeared. They now use the same tab store and reopen by starting day, task or item, including after Open in Plan. The walk checks Plan navigation and return. The existing workspace unload guard and draft lifetime apply.

S1 · Focus returns to New on Escape and successful creation. S2–S3 · The refused editor explains how to reopen both versions and choose Keep my draft. Removed events get a separate warning. S5 · Counts closer than 24 pixels are spaced vertically in the reserved gutter, with the original time in the tooltip. The walk measures marks five minutes apart.

Known faults · S4 narrow titles and S6 three rapid drags on a slow connection were left as requested.

### Checks

Bun 1.3.9 through /home/user/w/heavy, sequential. No test removed, skipped or loosened. The two red baseline walks exited 1 as described above.

| Command | Exit | Evidence |
| --- | --- | --- |
| bun run lint | 0 | five tasks succeeded, warnings remain |
| bun run typecheck | 0 | web uncached |
| bun run scan:forbidden-tech | 0 | OK |
| bun run scan:ram-only-audit | 0 | OK |
| bun run scan:design-tokens | 0 | OK |
| bun run check:notices | 0 | OK |
| env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx | 0 | 8 passed |
| env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts | 0 | 10 passed |
| TEMPO_WALK_AREAS=calendar,today bun scripts/tempo-walk.ts | 0 | final retry 104/104 across 1280 and 390. Local web 3113, Postgres 55513, InsForge 47213 and stub 47214 |

First combined run exited 1 with 103/104. The phone picker returned zero rectangles during the measurement but was visible in the screenshot. The walk now waits for a rendered picker and measures in the same frame. All dimension and overlap checks remain. Repeated the checks above. The second combined run exited 1 on Today’s desktop drag at today.ts:175 with three dependent cases blocked. All Calendar cases passed. The unchanged retry passed all 104 checks.

whole test and walk: checking machine, asked

Code and test commit `6e3facc46589780c62610efb5389db139228fea9`. Diff from 2053812 to this commit

```text
 apps/web/components/calendar/Planner.tsx    | 109 +++++++++---
 apps/web/components/calendar/Timeline.tsx   |   8 +-
 apps/web/components/calendar/useSchedule.ts |  60 +++++--
 apps/web/components/flow/Calendar.tsx       |  63 ++++++-
 apps/web/components/flow/areas/calendar.css |   1 +
 scripts/walk/calendar.ts                    | 258 +++++++++++++++++++++++++++-
 scripts/walk/today.ts                       |  15 +-
 7 files changed, 464 insertions(+), 50 deletions(-)
```

Done · WALK. All changed paths matched the forms allow file. No registration change or pictures committed.
Needs me · None for this scope. Independent review remains with the lead.
UNKNOWN · Full suite and full walk on this new head. The targeted probe deliberately did not revoke a session. No physical phone.

DONE wave4/tempo-calendar-forms 6e3facc46589780c62610efb5389db139228fea9

## Forms, round 2

WALK · Goal 17, Calendar forms. Started on 56e2146 and merged proto/tempo-wave-20261223 (3b9fd4f) first, producing 0bc3560. The merge left Calendar, Workspace, Pages and the Calendar walk identical to 56e2146. The diff below uses that merge as the base to exclude the other wave changes.

### What failed first

The production Calendar walk with the new probes ran against the pre-fix app on 0bc3560. At 1280 and 390, SQL showed a saved New event, New block, Edit event and block length after Back, and a saved New event after Escape and cancelling the discard question. All five then prompted on Sign out. In each case the write reached the server before the response was held for four seconds. The two length follow-ups failed their saved-start assertions after a second Save. The baseline also changed the New event request ID across reload and omitted 15:05 from the shifted count. Save was clipped on a refused edit at 390. That failed visibility check left the edit on the shared tab and later draft assertions there also failed. The seven required cases each ran on their own tab. The baseline had separate screenshot and navigation timeouts at 1280 and a slow intercepted response on the lost-answer case.

### Changes and evidence

- D1, B3/B4. The Move and length sheet and task placement use the current row on every opening. Their live controls survive background completions. Neither writes a tab draft. The walk switches a 10:00 event to Edit, saves 13:00 to 14:00, reopens length and saves again. It also leaves via Open in Plan, moves the block to 14:00 in SQL and reopens. Both tests compare the form with the fresh start and 60 minutes and reread the saved start. Old time-only entries are discarded on Calendar load.
- D2. Confirmed writes compare the submitted ID and words with the tab entry before checking editor ownership. Only a match is cleared. The existing editor guard still owns closing, focus and feedback. A separate delayed edit reads back the earlier words and checks that newer words remain in the editor and tab. The Sign out probe opens a copy of the tab, verifies the draft keys, sees the actual Sign out request without a dialog and intercepts it before session revocation.
- D3/D4. New event stores the first create ID alongside its words. A failed create, reload and retry must send the same ID twice and yield exactly one SQL row. The edit keeps its original title and schedule for conflict review. A full read clears matching words and reports Saved. A late matching title-only edit accepts a concurrent move without rewriting the time. A different requested time still requires a matching saved time.
- D5. The account's completed Calendar list, independent of the dates in view, clears drafts for missing events and announces removal once. The walk checks this across two reloads. A refused edit of a removed event still offers the open words for copying. There is no automatic conversion into a new event after leaving. Doing that safely would need a separate choice when a New event draft already occupies the day.
- Lost acknowledgements of a length or placement are recognized by row ID or task link and exact interval. The walk retries each, checks Saved and counts the rows. B5 shifted counts show their own start on the button and still have separate hit areas. The phone event dates and times use two columns at 390. The refused edit check requires the entire Save button in the viewport. B1, B2, B6 and B7 retain their earlier coverage. No dependency, schema, registration or other screen changed.

### Test results (cloud agent sandbox)

Bun 1.3.9. One command at a time through /home/user/w/heavy. Code and walk commit `cda8267b5fbba26121381e2b885553cb4e0266cb`.

| Command | Exit | Evidence |
| --- | --- | --- |
| `bun run lint` | 0 | All five tasks. The first run flagged an unnecessary fields dependency. The layout effect now depends on the draft entry itself. |
| `bun run typecheck` | 0 | All five tasks. The time comparison now accepts the editor's row shape without requiring createdAt. |
| `bun run scan:forbidden-tech` | 0 | No forbidden dependencies or imports |
| `bun run scan:ram-only-audit` | 0 | 6 hard deletes against a baseline of 10 |
| `bun run scan:design-tokens` | 0 | 2/18 arbitrary and 2/2 raw |
| `bun run check:notices` | 0 | 84 documented |
| `env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx` | 0 | 8 passed, 50 assertions |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 passed, 21 assertions |

Combined walk command `TEMPO_WALK_AREAS=calendar,today bun scripts/tempo-walk.ts` used 3113, 55513, 47213 and 47214 with PostgreSQL 16. The first run exited 1 with 123 passes. The Sign out probe copied session storage during the backend's post-write account checks in three cases. The probe now runs the same empty-draft assertion on the original tab before opening its copy. No timeout or assertion changed. The second run exited 1 with all 58 Calendar steps green across 1280 and 390. Today at 1280 failed at scripts/walk/today.ts:638 rejecting a pending proposal before opening Plan. Four dependent steps could not run. That check passed at both widths on the first run. No Today change in this round.

**Combined walk FAIL after three runs.** The third run on unchanged code exited 1 with 115 of 126 passes. All 50 Today steps passed, including the proposal rejection and its dependents. All 14 new leave/switch cases passed again. At 390 the earlier pending-move event step timed out on waitForResponse at calendar.ts:719, then the length step timed out in goto. Neither produced a screenshot. Nine further checks of shared tab draft state failed after the interrupted edit. The last was the draft-key assertion at calendar.ts:1197. This pattern is consistent with the interrupted event test leaving its editor dirty. The cause of the two timeouts is unknown. Every individual step passed on the same final code across runs two and three, with no single green combined run.

The timeout-only retry used `TEMPO_WALK_AREAS=calendar`, the smallest filter the harness provides. Exit 1. Both timed-out 390 steps and the subsequent Today Sign out check passed. A different 1280 step, pending move preserves stale form, timed out waiting for the sheet to close at calendar.ts:762. It passed in both combined runs on this code. At 390 the isolated run then stopped advancing for six minutes after leave during event save. Both Leave block rows existed and the local database was idle. I stopped the stuck Chromium renderer and then that walk's browser. The harness recorded the unavailable screenshot and subsequent closed-browser failures. This interrupted run is not green. No timeout increased and no test removed, skipped or loosened.

Train20 proof read again before reporting. The lead stopped the run for 56e2146 at 12:24 after the two review findings. Install, lint and typecheck had passed. No ci-c15da9ca5117e25a3d1e4a911acf9dce33a38f93 log directory was available. No further Calendar failure was listed there. Whole test and walk reserved for the checking machine.

Code and walk diff from 0bc3560

```text
 apps/web/components/calendar/Planner.tsx    | 109 ++++++---
 apps/web/components/calendar/Timeline.tsx   |  64 ++---
 apps/web/components/calendar/useSchedule.ts |  12 +
 apps/web/components/flow/Calendar.tsx       |  60 +++--
 apps/web/components/flow/areas/calendar.css |  20 +-
 scripts/walk/calendar.ts                    | 352 ++++++++++++++++++++++++++--
 6 files changed, 508 insertions(+), 109 deletions(-)
```

Done · WALK. Local code and browser coverage committed on the forms branch only. No pictures in the diff.
Needs me · Combined walk remains red at the route's three-run limit. Independent verification on the checking machine is outstanding.
UNKNOWN · One uninterrupted green combined run, whole suite and whole walk, physical device behavior and the cause of the browser stalls.

STUCK wave4/tempo-calendar-forms combined walk did not finish green in three runs on the forms round

## Round 3

WALK · Goal 17, Calendar forms. The branch started at d9a76d3. I merged proto/tempo-wave-20261223 (5233f52c) by name first. The two conflicts were in the allowed apps/web/package.json and bun.lock. Merge 7a05361 kept the wave's @convex-dev/auth 0.0.99 and Calendar's @fullcalendar/react 7.2.0. The dependency diff against the wave contains only the Calendar additions. The requested fresh install finished with 2588 packages and moved two build info files. No new dependency or migration.

### What changed

- M1 and S2. A create ID stays with its form. Repeated synchronous submits from the same editor share a single pending operation. A refused create checks that ID in the signed-in user's list. A matching title and interval count as success. Different content shows the saved title and leaves Save available for a versioned edit. The original lost-answer block assertion still checks that the first conflicting retry leaves the saved title alone. A later edit uses the version of the row. A real stale event edit retains its existing recovery path.
- S1. Compare the sent fields with the live form, including dates, times and length, before closing. A newer title or time leaves the sheet open. The next Save uses the version read back from the confirmed row. Time-only fields stay local to the open form. Matching submissions still clear their tab drafts after Back.
- W1. The ordinary navigation check waits for the Plan Intention input before Back. A second trip goes Back as soon as the URL changes, then requires the same words in the open or reopened form. Open in Plan also waits for Intention. The held saves wait for the Today content fieldset on return.
- W2. The delayed move intercept starts after the range is ready and handles one request. Unrelated requests fall through to the walk's existing route handler. Intercepted fetches request identity encoding. Page and popup closes have a 15 second bound that fails the step on expiry. The test timeouts and all existing checks remain.
- W3. The second-Save cases hold the acknowledgement for four seconds. They compare SQL before and after the second Save for a new event, a new block, an event edit, a changed start and a changed length. They require a single row with the original ID, the new content, a Saved message and an empty draft store. Two tabs submit the copied event twice each and both must report Saved with no earlier error. The original Escape-after-newer-words step still runs separately.

B1–B7 retain the evidence in the earlier Calendar report. These changes affect editing and placement in B3 and B4. No other branch, remote or shared walk registration changed.

### Test results (cloud agent sandbox)

Bun 1.3.9. Sequential through /home/user/w/heavy. The walk uses web 3113, PostgreSQL 16 on 55513, InsForge 47213 and stub 47214. No whole test or whole walk here.

| Command | Exit | Evidence |
| --- | --- | --- |
| bash /home/user/w/fresh-install.sh /home/user/w/wave4-tempo-calendar | 0 | Frozen install |
| bun run lint | 0 | Five tasks |
| bun run typecheck | 0 | Five tasks |
| bun run scan:forbidden-tech | 0 | No forbidden dependencies or imports |
| bun run scan:ram-only-audit | 0 | 6 against baseline 10 |
| bun run scan:design-tokens | 0 | 2/18 arbitrary and 2/2 raw |
| bun run check:notices | 0 | 84 documented |
| env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx | 0 | 8 passed, 50 assertions |
| env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts | 0 | 10 passed, 21 assertions |
| TEMPO_WALK_AREAS=calendar bun scripts/tempo-walk.ts | 0 | Run 1 of at most 2. 88/88 PASS in results.json, including 35 Calendar checks at 1280 and the same 35 at 390. No second run. |

The expected duplicate inserts produced local Postgres errors during the retry cases. Both widths verified one row and the user-facing result. No unhandled route error or page close timeout occurred. The browser probes were written before the product change. The independent review of d9a76d3 supplied the failing examples. I did not spend a walk on a baseline replay.

Code and walk commit `da2e98c4b5718182bc5b828293d11d77199291da`. Diff against the wave merge, excluding unrelated changes from the wave

```text
 apps/web/components/calendar/Planner.tsx    | 130 ++++++++++++----
 apps/web/components/calendar/useSchedule.ts |  47 +++++-
 apps/web/components/flow/Calendar.tsx       | 103 ++++++++-----
 scripts/walk/calendar.ts                    | 228 +++++++++++++++++++++++++---
 4 files changed, 412 insertions(+), 96 deletions(-)
```

Done · WALK. All builder paths match the forms allow file. No pictures committed. Earlier timeouts are recorded in the previous round. The Calendar-only run completed without retry this round.
Needs me · None for this scope. Independent review and the full checks remain with the lead.
UNKNOWN · Whole test and whole walk on the checking machine, real phone and real network. Browser responses were held locally. The copied-draft concurrency case exercises events. Blocks have separate lost-reply and second-Save coverage.

DONE wave4/tempo-calendar-forms da2e98c4b5718182bc5b828293d11d77199291da

# Calendar drafts · Round 1

WALK · The drafts branch was already checked out at 8e66cea88f661b5f24a5731384eaade35baf861a. No origin remote was configured. The worktree shares its Git directory with /home/user/w/hub.git. I fetched proto/tempo-wave-20261223 by name there, merged 11453605 as 17ccccdc and ran the requested fresh install. No Calendar or walk source changed in that merge. No edits to the parked forms branch.

## Failing evidence before the fix

The old Calendar code was byte-identical to 8e66cea after the required merge. Commit f29bea54 added the probes first. The first baseline Calendar walk exited 1. All 70 existing Calendar checks passed. The two event fixtures for K2 and failed verification were inserted after the screen loaded, so their initial clicks timed out before the actual checks. Commit 089a3212 reloads those fixtures and adds the copied-draft case. I ran the affected walk slice against the same production build at both widths with TEMPO_WALK_BUILT=1 and TEMPO_WALK_SLICE=3/3. It exited 1 with all 10 new scenarios failing at both widths. The subsequent one-line test addition requires the restored title before looking for the removal notice. No check was removed or relaxed.

K1 reached the SQL check of the newer saved time and then failed to find a comparison. K2 read the changed title and 13:00 from SQL after losing the answer, then the comparison with 10:00 failed. K3 read the original row, removed it in SQL and failed to find the recovery notice or a working Save. Selected output from the corrected baseline follows.

```text
FAIL 1280 calendar: K1 block conflict restore — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1443 < walk/calendar.ts:1486 < walk/calendar.ts:1407
FAIL 1280 calendar: K2 lost edit never confirms a different time — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1443 < walk/calendar.ts:1546 < walk/calendar.ts:1407
FAIL 1280 calendar: K3 replace removed event — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1594 < walk/calendar.ts:1407 < walk/calendar.ts:1569
FAIL 1280 calendar: K3 replace removed block — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1594 < walk/calendar.ts:1407 < walk/calendar.ts:1569
FAIL 390 calendar: K1 block conflict restore — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1443 < walk/calendar.ts:1486 < walk/calendar.ts:1407
FAIL 390 calendar: K2 lost edit never confirms a different time — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1443 < walk/calendar.ts:1546 < walk/calendar.ts:1407
FAIL 390 calendar: K3 replace removed event — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1594 < walk/calendar.ts:1407
FAIL 390 calendar: K3 replace removed block — timed out in toContainText on getByRole('dialog') at walk/calendar.ts:1594 < walk/calendar.ts:1407 < walk/calendar.ts:1569
```

## Changes

- K1. The existing tab draft holds the base title and a schedule snapshot with the saved local day, start instant, duration and version. Opening a block with a draft reads the signed-in account again. A changed row brings up the same inline choice as a stale edit. Keep my draft adopts the displayed version and requires a separate Save. Use saved text removes the draft without writing. SQL checks cover an external move, same-tab drag and an open editor refused after a rename and move.
- K2. Both forms use verifyDraft. It reads the row under the current user after a successful write or a stale, missing, duplicate or validation refusal. A title alone cannot confirm the save. The event check includes the two instants and both all-day dates. Blocks also compare day, start minute, duration and kind. Lost acknowledgements remain unconfirmed until a retry. The walk checks that the SQL row and version stay unchanged before a choice and that the subsequent Save uses the chosen times.
- K3. A missing confirmed row gets a new ID and a visible explanation. The next Save inserts one new row. The walk checks that the old ID remains deleted and the new ID has the newer words and time for both open and reopened event and block forms. A failed verification read preserves the original ID and words. Removed direct event edits have no event button to reopen them. Their words are offered through New on the same day while Calendar stays mounted, without leaving an inaccessible entry at Sign out.
- S1. After a copied event draft collides with different content, Save as a new one submits a fresh ID. The test verifies both rows and compares the first with its original SQL result. The ordinary Save remains an explicit edit of the version shown.

No migrations, dependencies, other Calendar screens or test settings changed in the builder diff. All new data uses existing stores. The browser checks use the local app and SQL fixtures, with a delayed or lost response where required.

## Test results (cloud agent sandbox)

Bun 1.3.9. Sequential through /home/user/w/heavy. Web 3113, Postgres 55513, InsForge 47213 and stub 47214 with PostgreSQL 16.

| Command | Exit | Evidence |
| --- | --- | --- |
| bash /home/user/w/fresh-install.sh "$PWD" | 0 | 2588 packages, two build info files moved |
| bun run lint | 0 | Five tasks |
| bun run typecheck | 0 | Five tasks |
| env -u CLAUDECODE bun test tests/unit/wave-calendar.test.tsx | 0 | 8 passed, 50 assertions |
| TEMPO_WALK_AREAS=calendar bun scripts/tempo-walk.ts | 0 | 108 passes, 0 failures. 45 Calendar checks and 9 setup checks per width at 1280 and 390. |

## Calendar runs after the change

- The first walk exited 1 with 83 passes and 25 failures. One desktop test timed out navigating to Today. Four reopened removal probes raced the notice. The phone comparison clipped the Save button and left a draft that affected later checks. I put the choices side by side, shortened the text and made the reopened cases require both the restored title and the removal notice before Save. The viewport and draft checks are unchanged.
- The second walk exited 1 with 106 passes and two failures. All ten new scenarios passed at each width. Both failures were the immediate reopen in “leave during switch save” at calendar.ts:1073. SQL showed the correct 13:00 to 14:00 event at desktop width. The view could still supply the old version while the range reloaded. Commit 7a25cb57 feeds verified edits through the same immediate update as moves before dismissing the form.
- The third walk passed on 7a25cb57295041c5842a9f27711101f513b86f37. Both immediate reopen checks passed. Lint completed with warnings and no errors. No test time limit changed.

### Builder changes since the wave merge, before this report
~~~
 apps/web/components/calendar/Planner.tsx    | 477 ++++++++++++++++++----------
 apps/web/components/calendar/useSchedule.ts |  37 ++-
 apps/web/components/flow/Calendar.tsx       | 229 +++++++------
 scripts/walk/calendar.ts                    | 302 ++++++++++++++++++
 4 files changed, 787 insertions(+), 258 deletions(-)
~~~

Done · WALK. All paths match the drafts allow file. No pictures in the commit.
Needs me · None.
UNKNOWN · Whole test and walk left to the checking machine. Local Chromium and SQL with simulated replies do not verify a physical phone or hosted service.

DONE wave4/tempo-calendar-drafts 7a25cb57295041c5842a9f27711101f513b86f37
