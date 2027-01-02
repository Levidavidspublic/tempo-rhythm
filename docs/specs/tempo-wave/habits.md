# Goal 18 · Habits

## What to check

| Point | Implementation | Evidence |
| --- | --- | --- |
| B1 | Today groups Morning, Afternoon, Evening and Any time. A count uses + 1, minutes use Start and the shared focus timer, single checks use Did it. Undo restores the preceding amount and tick. | `wave-habits.test.tsx` checks action selection. The walk creates Water and Walk and checks the saved totals. |
| B2 | Week starts on the saved first weekday. Progress counts dates with a live check in the last 28 local dates in four rows of seven. Partial counts have a separate mark and a spoken amount. | The leap-day test checks Sunday and Monday boundaries. The 28-day test includes an earlier check and a partial day. |
| B3 | A choice is a receipt dated for one day. It changes no other habit. The other rows return on the next local date. Mood 1 or 2 limits every view and the Today strip to one row. | The visibility test includes removed choices and both moods. SQL checks that a second owner has no choice. The walk advances one calendar day by moving across the date line at the same local time. |
| B4 | After accepts words or the title of a current block. The handler checks the block ID and title against the owner's open day. The title is saved as a cue, so renaming the block later leaves the habit unchanged. | Handler tests cover another ID, a changed title and a skipped block. The walk reads back the typed cue. |
| B5 | The five nullable settings have no backfill. Legacy weekly means one day per week and daily means seven. The original live check remains the completion record. The detail screen retains six weeks of editable days. | `insforge/tests/habits-wave4.sql` checks the five null values and the original note, timestamp and date after another check. |
| B6 | The server gets the owner from the session. SQL calculates the date in the saved zone with the browser zone as fallback. Each gesture has a UUID. A row lock serializes additions, and the owner and request ID uniquely identify a receipt. Changing a habit checks its version. Undo and changing a choice check the receipt seen by the client. | SQL checks replay, different requests, stale undo, stale edit, completion, undo, date mismatch and account isolation. Two overlapping transactions on separate connections returned counts 1 and 2. |

The first commit, `75de9b1`, moved the old controls and re-exported the strip. No dependency, shared control, backend outside Habits or existing check threshold changed. The new table has row security and no browser grants. Undo the migration only on a disposable database. It drops the settings and receipts.

## Access and persistence

Commit `6935bd8` adds only the Habits entry to `flowAreas` and to the exact expected list in `tests/unit/tempo-wave3-base.test.tsx:154`. The new regression in `tests/unit/wave-habits.test.tsx` calls the actual beta proxy with controlled identities. Approved POST continues to the handler. Missing and pending sessions get 403. The approved nested path `/api/flow/habits/x` gets 404.

At both widths the browser signed in on the local invite surface, opened `/habits` and used `/api/flow/habits`. Independent Postgres reads confirmed Water, its breakfast cue, two glasses before and after reload, one after undo, two saved minutes, the old Read check-in and the Keep only one choice. After reload one row remained. Moving the account across the date line brought back three. The second account's SQL list contained none of the first account's three IDs and its attempted addition returned `missing`.

## Editing and Undo

Lowering a goal leaves all dates as they were. If the saved amount now meets the goal, Did it checks the day without adding more. Saving the existing amount in the past-day editor does the same. Any other save of an unchanged amount is sent too: the server answers that nothing changed, or that another tab changed the day. Week and Progress count only checked days. Undo restores both the previous total and whether the day was checked, even if the goal has changed again.

The past-day editor shows the latest saved amount after a conflict. An Undo across midnight leaves the previous day untouched. Removed habits can be restored from details or the list for five minutes. To credit a timer to a habit, use Save minutes on that habit. Saving on Focus & time records only a focus block.

## A larger goal, a small day and a new day

A goal made larger on a day that is already done reads `Done · 1 glass · The goal is now 3`. The row offers Undo and the next step for that habit (+ 1, or Start for minutes).

A day that was ticked stays ticked while its count goes up (`20261227120000_habits-keep-tick.sql`). Going on from 1 to 2 of 3, today or on a past day, keeps the tick. Only a lower amount that is also under the goal takes it, and the past-day editor says so before saving. Undo gives back count and tick. An amount of 0 never keeps a tick. A tick from before amounts were saved counts as 1, on screen and in the next save: + 1 gives 2, ten minutes give 11, and Undo gives 1 again. `insforge/tests/habits-keep-tick.sql` checks each of these.

Only Did it and its Undo, which switch one tick, are announced as pressed or not. + 1, Start, a Did it that confirms an amount and an Undo that takes one of several away are not.

On a small day the one habit in view is the one last made, changed, restored, opened by name or tapped in this tab today. A save counts under the day the server has afterwards, a refused tap does not count, and a late answer never replaces a later touch, whichever screen it was made on. Each tap notes the id of the choice on screen at that moment. If the server's list then has a choice with another id, the tap came before that choice was seen here, and the choice wins. No clocks are compared. Without one it is the day's choice, then the first habit. A later choice wins. The tab keeps only the person's id, the habit's id, the day and the choice it was made under (`lib/habits/recent.ts`).

`.habits` is not a size container. In Chromium 151 a size container inside a fieldset, at any depth, loses its content when one update both adds an element to the fieldset and changes the container's content. That happens when the first tap after midnight is Undo: the message appears above and the row changes. The list then had a height of 0 until the 15-second clock drew the page again. A message alone or a changed row alone did no harm, nor did the same in a `div`, nor Chromium 156. The two columns now come from wrapping.

## Verification

Run the Habits SQL fixture before and after reversing and reapplying migration 20261226100000 on disposable Postgres. The fixture covers old and new habits, goal changes from three to one and four to two, retries, double taps and Undo. The Habits walk checks the saved rows and views at 390 and 1280. See the branch report for results by commit.
