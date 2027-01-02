# wave1/tempo-capture: results

## Brain dump prices and earlier days

Compare prices without changing the box, card, quote or saved title. In `2€ 30` the price is 2€. In `2 €30` it is €30. These two thoughts stay distinct. With spaces on both sides, `2 € 30` matches either reading. Compare each sign independently, including ₪ in Hebrew and prices next to dates and times.

After a number or its currency sign, `-`, `–` and `−` mark a range. `30 €-40 €` and `30€-40€` match. A minus can start a number at the start of the text, after a space or after an opening bracket.

On entry, show cards from today in the person's calendar. Use the creation time, even if a task is planned for another day. Earlier unanswered cards wait in **From before (n)**, closed at first. After sorting, **Your cards** shows the whole result in sort order, including earlier cards returned by the sort. A reused earlier card has a match note and starts unticked. Other unanswered cards wait in the fold. Earlier decisions keep their Undo when available.

The server returns up to 200 waiting cards. When it returns 200, the fold and its announcement say “or more” after the number shown. Older cards can appear after answering some and reloading. A card missing from a full list might still be waiting, so keep its draft.

Midnight leaves the current list, ticks and focus in place. This includes a sort still running when the day changes. The next sort sets a new order. The next visit groups cards by day again. Editing, saving and cancelling keep the result order. A card being edited while a sort finishes stays in its list until the form closes.

Accept counts only ticked cards in the main list outside open edits. Cards in From before are answered individually, even when expanded. The box and changed card fields use the same account's existing two-hour tab draft. Cancel discards that edit. A confirmed save clears only its own edit, even after leaving the screen. A failed save keeps the edit. Adding a plan clears the box and plan rows while keeping card edits.

When checking for decisions made elsewhere, wait for both waiting and undoable cards to load successfully. A failed or partial load keeps drafts for retry. If the page is busy saving, edits reopen when controls become available. Typed fields stay in the form alongside any new details from another device until the person saves or cancels.

## fix/tempo-capture-again (24 December)

A second dump names what the person already has. The server matches saved open tasks and waiting cards. Small words, case, punctuation and word order do not matter. A match is never dropped and never merged. The card says "You already have this" with the saved title, and starts unticked. Numbers and “from” count. Events and planned tasks compare days in the person’s time zone. Sorting again and reloading both check the waiting cards against saved tasks and earlier cards. A second occurrence in one text says “You wrote this twice” and starts unticked. The Accept button counts ticked cards outside open edit forms. It leaves edits in place. Only IDs returned by the latest sort belong under Your cards. Other unanswered cards, including late arrivals, go under a closed heading "From before (n)" as soon as a new text is sent. Account B's tasks never match account A.

The builder does not mark this work as passed.

status: done, fix round 2, waiting for review by the other model
branch: wave1/tempo-capture  head: 58af153bb1959f49beee7edb9e0e3918e8c0d467 (code; the commit that adds this file follows it)

The builder does not mark this work as passed. A reviewer does. All AI answers here come from the fake model, so nothing here proves answer quality.

## Fix round 2 (attempt 3 of 3)

Re-review: `rereview-wave1-tempo-capture.md`, verdict FAIL 3 at `9863ea0`. Code head of this round: `58af153bb1959f49beee7edb9e0e3918e8c0d467`. All AI answers come from the fake model or are written in the test.

| Item | Commit | What changed | Test |
|---|---|---|---|
| M1 Undo for an older card | `18ec31b` | New read `undoable` in `flow_capture`: this owner's accepted capture cards whose time is not over, with no row limit. Brain dump and the task panel take Undo from it. Its own migration and undo file | Walk: "Undo stays after 200 newer cards" (accept an older card, add 200 newer rejected ones, reload, Undo is there with the same end time, press it). Walk, database rules: the filter, a card whose time is over, bad input. Walk, other account: only their owner gets their cards |
| M2 Two notes titled "Link" | `3c98a07` | A quote first looks for the same capitals and whole words. Two cards are the same only when the whole payload is the same, capitals included, in one sort and against waiting cards | unit: "two notes with one title and addresses that differ only in a capital stay two cards" (both answer orders, an exact retry, one card already waiting), "a quote belongs to the words that match it exactly" |
| M3 Unsure words inside a task's quote | `3c98a07` | Unsure words come back unless a card saves them: the words of a task's or event's title, or a note's whole text. The length of the task's quote no longer matters | unit: "unsure words that a card does not save come back, whichever quote is the longer one", with the re-review's sentence |
| Also | `3c98a07` | Two tasks with the same payload from different lines ("call mum about rent", "call mum about the trip", both titled "Call mum") are one card. The second line now comes back under "Left as it is". Before, it was lost | unit: "the same card from two places in the text is one card, and the other words come back" |

The four new parser tests failed on the old parser before the fix (tail below). The walk now types every text with `keyboard.type` and a delay of 15 ms. No fix was needed in `ProposalCard.tsx` or the lead's migration, and both are unchanged.

### Q1 to Q7 again

Bun 1.3.9. Heavy commands went through `/home/user/w/heavy`, one at a time. The Postgres script and the one-file unit test ran outside it, except for the first run of the test.

| | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | `bun run test`, `bun run build` | not run | The lead runs both on the merged tree. The walk builds `apps/web` itself |
| Q2 | `env -u CLAUDECODE AI_PROVIDER=fake bun test tests/unit/wave-capture.test.tsx` | 0 | 41 pass, 0 fail. It was 36. No line of this file was removed in this round. The count of the whole suite was not measured again |
| Q3 | the Postgres script on port 55520: every migration, both undo files, apply again, twice | 0 | 49 migrations, 27 SQL fixtures. Each undo puts the version before it back exactly |
| Q4 | the same script, second connection | 0 | 0 rows before Accept, 1 after |
| Q5 | the same script | 0 | B lists 0 proposals and gets 0 cards from `undoable` (A gets 1). A's task gives `missing`. Through row security A sees 1 row and B sees 0 |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | Only allowed files. `git merge-base --is-ancestor b472e7f HEAD` exit 0. The four paid keys are UNSET |
| Q7 | `TEMPO_WALK_AREAS=capture` with my four ports, `bun scripts/tempo-walk.ts` | 0 | First run: 38 PASS, 0 FAIL or NOT RUN |

Screenshots: `playwright-report/tempo-walk-aFrk7p/`, not committed, each name with `390-` and `1280-`. The new one is `capture-Undo-stays-after-200-newer-cards.jpg`. It shows the end of the step, after Undo was pressed. The M2 and M3 examples are proved by unit tests only: the walk types one fixed text, which does not hold them.

### Failure tails

New tests against the old parser (`bun test tests/unit/wave-capture.test.tsx`, exit 1, expected):

```
(fail) split > two notes with one title and addresses that differ only in a capital stay two cards [10.00ms]
(fail) reading the AI's answer > unsure words that a card does not save come back, whichever quote is the longer one
(fail) reading the AI's answer > the same card from two places in the text is one card, and the other words come back [5.00ms]
(fail) reading the AI's answer > a quote belongs to the words that match it exactly
 37 pass
 4 fail
Ran 41 tests across 1 file. [887.00ms]
```

The walk and the static checks had no failures in this round.

### Notes for the lead, fix round 2

- **New operation, not in the contract:** `undoable` on `/api/flow/capture`, input `{ id?: string | null }`, gives `{ proposals }`. Left out, `id` means all capture cards. `null` means Brain dump only, a task id means that task. If the contract lists every operation, add it to `tempo-wave.md` section 6.
- **Other areas have the same gap.** Any screen that finds Undo through `proposals.list` loses it after 200 newer cards.
- **Undo order:** run `capture_undo.sql` before `capture_tasks.sql`.
- The re-review's gap note from round 1 ("Undo has one gap that needs your SQL") is closed by this round.

### Known limits, fix round 2

- `proposals.list` gives the 200 newest waiting cards. With more than 200 waiting at once, the oldest are not shown, and sorting their text again can make a second copy.
- A new sort whose card is exactly the same as a waiting one shows the waiting card, also when the words around it were different ("call mum about rent" yesterday, "call mum about the trip" today, both titled "Call mum"). The text stays in the box until the person clears it.
- Undo's time is checked against the clock of the person's device, in the shared card. A device clock that is minutes ahead hides Undo early.
- Words that the AI skips without saying so, inside the same part as a task, still do not come back (see round 1).
- When the AI marks the same words as sure and unsure, the unsure copy can come back next to its card. Too many words is safer here than lost ones.

### Changed, whole branch, after fix round 2

`git diff --stat b472e7f..HEAD`, without this file:

```
 apps/web/components/flow/Capture.tsx               | 261 ++++++++--
 apps/web/components/flow/Tasks.tsx                 | 160 ++++++-
 apps/web/components/flow/areas/capture.css         |  38 ++
 apps/web/lib/ai/fakes/capture.ts                   |  32 +-
 apps/web/lib/server/ops/flow/capture.ts            | 431 ++++++++++++++++-
 .../migrations/20261223120000_capture-tasks.sql    | 111 +++++
 .../migrations/20261223120100_capture-undo.sql     |  36 ++
 insforge/undo/capture_tasks.sql                    |  62 +++
 insforge/undo/capture_undo.sql                     |  24 +
 scripts/walk/capture.ts                            | 437 ++++++++++++++++-
 tests/unit/wave-capture.test.tsx                   | 532 ++++++++++++++++++++-
 11 files changed, 2059 insertions(+), 65 deletions(-)
```

## Fix round 1 (attempt 2 of 3)

Review: `review-wave1-tempo-capture.md`, verdict FAIL at `0b9db4b`. Code head of this round: `ba940c1f34c6b7db62f42a8a7eab65abef78372c`. All AI answers come from the fake model.

| Item | Commit | What changed | Test |
|---|---|---|---|
| M1 Undo after leaving | `3be2c91` (Brain dump), `5b402f9` (task panel) | Both screens load the cards that wait and the accepted cards whose five minutes are not over. Steps that wait come back too. A finished task keeps its Undo | unit: "leaving and coming back shows what waits and what can still be undone". Walk: "Undo is still there after leaving and coming back" (menu and reload), "edit the steps, save, leave, come back and undo" (close and open the panel, reload, finished task) |
| M2 Edit the steps | `5b402f9` | `StepsCard` in `Tasks.tsx`: change, remove or add steps, then "Save and accept" sends the edited payload to accept. After the decision it is the shared `ProposalCard` with Undo. The SQL already took edited steps and needed no change | unit: "a steps card can be edited: the same task, with the person's steps". Walk: Edit, Save and accept, Undo on screen, with the checklist read back each time. Walk, database rules: edited steps are saved and undone, a renamed task gives `stale`, no steps gives `validation` |
| M3 Same title, other thing | `025cfbb` | Two cards are the same only when kind and the whole payload are the same. The order of fields does not matter, because the database changes it | unit: "the same title with another date, project or text is a new card, and the old one stays" (also an exact retry for each), "a database that gives the fields back in another order still counts as the same card". Walk: the reload step sorts the same text again and still has 7 cards |
| S1 "Nothing is saved yet" | `5380d09` | The line follows each decision: "Saved: 1.", or "Nothing is saved." when all were rejected or undone | unit: "the line about saving follows what the person decided". Walk: the Accept step |
| S2 Unsure parts of a sentence | `d3bc753` | Back under "Left as it is" come: parts the AI quoted but was not sure about, sure things after the 20th card, and parts between commas that the AI did not mention. The prompt now asks it to quote every thing | unit: "an unsure part of a sentence that also holds a task comes back", "a sure thing after the 20th card comes back, also from inside a sentence" |
| S3 Today reads `do_on` | none | The today area's work. See notes for the lead | |
| S4 Failure tails | this report | Below | |

The new walk steps are in `dbe1488`. Before the fix, the M3 test and both S2 tests failed against the old server code (tail below). The M1, M2 and S1 unit tests use functions that did not exist before, so they were not seen to fail on the old code.

### Q1 to Q7 again

All at `ba940c1`, Bun 1.3.9, through `/home/user/w/heavy` (the short Postgres script ran outside it), with `CLAUDECODE` unset.

| | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | 5 of 5 tasks, from the build tool's cache of the same files |
| Q1 | `bun run typecheck` | 0 | 5 of 5 tasks, also from the cache |
| Q1 | `bun run test:browser` | 0 | 14 suites, 261 pass, 0 fail |
| Q1 | `bun run test:unit` | 1, then 0 | second run, alone: 5,181 tests, 5,178 pass, 3 todo, 0 fail |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | the count from `test:unit` | 0 | S0 5,146, round 1 5,174, now 5,181. No test removed or skipped |
| Q3 | the Postgres script on port 55520: every migration, undo, apply, twice | 0 | 48 migrations, 27 SQL fixtures. No SQL changed in this round |
| Q4 | the same script, second connection | 0 | 0 rows before Accept, 1 after |
| Q5 | the same script | 0 | B lists 0 proposals, A's task gives `missing`, through row security A sees 1 row and B sees 0 |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | Only allowed files. `git merge-base --is-ancestor b472e7f HEAD` exit 0. The four paid keys are UNSET |
| Q7 | `TEMPO_WALK_AREAS=capture` with my four ports, `bun scripts/tempo-walk.ts` | 1, then 0 | second run: 36 PASS, 0 FAIL or NOT RUN |

`bun run test` is `test:browser` and then `test:unit`. I ran the two halves as separate commands, so the whole command itself was not run in this round.

**Unit suite, first run: exit 1.** One test outside this area hit its 5 second limit (tail below). I had run the suite beside the build to save time. Alone, that file passes in under a second, and the full suite passes too. No code changed between the runs.

Screenshots: `playwright-report/tempo-walk-yWqHsC/`, each name with `390-` and `1280-`: `capture-Undo-is-still-there-after-leaving-and-coming-back.jpg`, `capture-edit-the-steps-save-leave-come-back-and-undo.jpg`, and the earlier ones.

**Q7, first run: exit 1.** One step failed at 390: an API call got no answer in 15 seconds. This is the same stall as in round 1, and the machine's load was lower this time, so load alone does not explain it. The walks of reach, today and the merged tree have the same failure in the same helper (`post` in `scripts/tempo-walk.ts`), which sends its calls through Playwright's shared connections. My step now makes those calls on their own connections, with the same cookies and no retry (`ba940c1`). The next run passed. One pass does not prove the cause.

A first try at the suites was cut off when the machine stopped. Its results are lost and not counted.

### Failure tails

Unit suite, first run, beside the build (exit 1):

```
(fail) only a successful beta OTP can change the newly verified owner's pending gate [5000.74ms]
Ran 5181 tests across 447 files. [137.35s]

unit tests (95 files in tests/unit, browser suites excluded) failed (exit 1)
error: script "test:unit" exited with code 1
```

Unit, new tests against the old server code (`bun test tests/unit/wave-capture.test.tsx`, exit 1, 33 pass, 3 fail):

```
error: expect(received).toEqual(expected)

- [
-   "call dad",
- ]
+ []

- Expected  - 3
+ Received  + 1

      at <anonymous> (tests/unit/wave-capture.test.tsx:280:19)
(fail) split > the same title with another date, project or text is a new card, and the old one stays [2.00ms]
(fail) reading the AI's answer > an unsure part of a sentence that also holds a task comes back
(fail) reading the AI's answer > a sure thing after the 20th card comes back, also from inside a sentence [1.00ms]
 33 pass
 3 fail
```

Walk, first run of this round (exit 1):

```
PASS 390 capture: edit, reject, undo, an event and a note
PASS 390 capture: break a task into steps
PASS 390 capture: edit the steps, save, leave, come back and undo
FAIL 390 capture: another account sees none of it — timed out in post at tempo-walk.ts:644 < walk/capture.ts:259 < tempo-walk.ts:658
PASS 390 capture: the database rules for a day and for steps
playwright-report/tempo-walk-ocTX3y
```

Lint, round 1, first run (exit 1). The same rule failed at `Capture.tsx:64`, `Capture.tsx:167` and `Tasks.tsx:356`:

```
components/flow/Tasks.tsx:356:12 lint/a11y/useSemanticElements

  × The elements with this role can be changed to the following elements:
    <output>

    354 │         </Button>
    355 │       </div>
  > 356 │       <div role="status">
        │            ^^^^^^^^^^^^^
    357 │         {broken && (
    358 │           <p dir="auto">

  i For examples and more information, see WAI-ARIA Roles

Checked 5 files in 75ms. No fixes applied.
Found 3 errors.
lint
  × Some errors were emitted while running checks.
```

Walk, round 1, first run (exit 1):

```
PASS 1280 capture: break a task into steps
FAIL 1280 capture: another account sees none of it — timed out in post at tempo-walk.ts:644 < walk/capture.ts:174 < tempo-walk.ts:658
PASS 1280 capture: the database rules for a day and for steps
FAIL 390 capture: messy text gives cards and saves nothing — timed out in waitFor on getByText('Waiting for your yes: 7.') to be visible at walk/capture.ts:45 < tempo-walk.ts:658 < tempo-walk.ts:720
NOT RUN 390 capture: a reload keeps the cards and the words — requires capture: messy text gives cards and saves nothing
NOT RUN 390 capture: one Accept puts a task on Today — requires capture: messy text gives cards and saves nothing
NOT RUN 390 capture: edit, reject, undo, an event and a note — requires capture: one Accept puts a task on Today
NOT RUN 390 capture: break a task into steps — requires capture: edit, reject, undo, an event and a note
NOT RUN 390 capture: another account sees none of it — requires capture: one Accept puts a task on Today
PASS 390 capture: the database rules for a day and for steps
```

### Notes for the lead, fix round 1

- **S3, for the today area:** Today must read `do_on`. Two cases to check after the merge: a task to do today that is due later must show, and a task to do tomorrow with no deadline must not.
- **Undo has one gap that needs your SQL** (closed in fix round 2). `proposals.list` gives the 200 newest proposals and has no filter for "can still be undone". If someone accepts an old card that has more than 200 newer brain dump cards, its Undo is gone after leaving. A filter on `undo_until` in `flow_proposal` `list` closes it.
- **The shared walk helper `post`** stalls now and then in several areas. A connection of its own for each call may help there too.
- `StepsCard` stands in for `ProposalCard` only while steps wait. If `ProposalCard` learns to edit steps, it can go.

### Known limits, fix round 1

- An unsure part comes back when the AI quotes it, or when a comma or semicolon separates it. Words the AI skips inside the same part as a task ("buy tape and fix the lamp", where it only mentions the tape) do not come back.
- A part with a project's name and three other words or fewer counts as a heading and does not come back.

### Changed, whole branch

`git diff --stat b472e7f..HEAD`, without this file:

```
 apps/web/components/flow/Capture.tsx               | 262 ++++++++++--
 apps/web/components/flow/Tasks.tsx                 | 160 +++++++-
 apps/web/components/flow/areas/capture.css         |  38 ++
 apps/web/lib/ai/fakes/capture.ts                   |  32 +-
 apps/web/lib/server/ops/flow/capture.ts            | 388 +++++++++++++++++-
 .../migrations/20261223120000_capture-tasks.sql    | 111 +++++
 insforge/undo/capture_tasks.sql                    |  62 +++
 scripts/walk/capture.ts                            | 372 ++++++++++++++++-
 tests/unit/wave-capture.test.tsx                   | 448 ++++++++++++++++++++-
 9 files changed, 1808 insertions(+), 65 deletions(-)
```

# Round 1, as it was before the review

The numbers and the file list below are from round 1. Where they differ, "Fix round 1" is right.

## P1 to P5

| | Command | Result |
|---|---|---|
| P1 | `git merge-base --is-ancestor b472e7f HEAD` | exit 0 |
| P2 | `git diff --stat b472e7f..HEAD` | 9 code files and this report, all on the list |
| P3 | `ls insforge/migrations` | one new file: `20261223120000_capture-tasks.sql` |
| P4 | names only | no new setting. Tests and the walk use `AI_PROVIDER=fake` |
| P5 | the loop in the route | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `GITHUB_TOKEN`: all UNSET |

## Q1 to Q7

Bun 1.3.9. Heavy commands went through the lock.

| | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | The first run failed with 3 errors in my files (`role="status"` instead of `<output>`). Fixed in 8566727 |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | 14 browser suites and the unit suite, 0 failures. It ran at 8566727. After it only `capture.css` and `scripts/walk/capture.ts` changed; I then ran `wave-capture.test.tsx` again: 29 pass |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | the unit half of `bun run test` | 0 | before: 5,146 tests (5,143 pass, 3 todo). Now: 5,174 (5,171 pass, the same 3 todo). None removed or skipped. The one test in `wave-capture.test.tsx` was rewritten with the same check |
| Q3 | a script with `initdb`, `pg_ctl` and `psql`, port 55520, socket in a temp folder | 0 | 48 migrations, 27 SQL fixtures, then undo and apply twice, then all fixtures again. Undo puts both functions back exactly |
| Q4 | the same script, second connection | 0 | 0 rows before Accept, 1 row after |
| Q5 | the same script | 0 | B lists 0 proposals, and asking for A's task gives `missing`. Through row security A sees 1 row and B sees 0. A browser role gets `permission denied for function flow_capture` |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | below |
| Q7 | `TEMPO_WALK_AREAS=capture` with ports 3120, 55520, 47220, 47221, then `env -u CLAUDECODE bun scripts/tempo-walk.ts` | 0 | second try: 32 PASS, 0 FAIL |

**Q7, first try: exit 1.** At 1280 one API call got no answer in 15 seconds, in the step about the other account. The step stopped before it cleaned up, so the 390 tester had one card too many, and the steps after that did not run. The diagnostics show no server or database error. The machine's load was about 58 on 4 cores, with a disk snapshot by the machine's host using two of them. I think that was the cause, but I did not prove it. The fix (d7ccde2) makes the step always clean up. The second try ran after the load had dropped.

**Not run:** the full walk with every other screen. Only sign-in and the capture steps ran.

## Goal checks (works with a fake model)

Screenshots are in `playwright-report/tempo-walk-vGY4TF/`, not committed. Each name exists with `1280-` and `390-`.

| What the walk did on screen | Read back | Screenshot |
|---|---|---|
| Typed a messy text with three projects and pressed "Sort it for me": 5 tasks, 1 event, 1 note | the same number of rows in `tasks`, `calendar_events` and `notes` as before | `capture-messy-text-gives-cards-and-saves-nothing.jpg` |
| Reloaded and sorted the same text again: the same 7 cards | 7 waiting proposals | `capture-a-reload-keeps-the-cards-and-the-words.jpg` |
| Pressed Accept once, then "Go to Today": the task is there | 1 task, `do_on` is today | `capture-one-Accept-puts-a-task-on-Today.jpg` |
| Edited, rejected, undid, and accepted the event and the note | each row, and no row for rejected or undone cards | `capture-edit-reject-undo-an-event-and-a-note.jpg` |
| Broke a task into steps, accepted them, undid them | checklist 0, 3, 0 | `capture-break-a-task-into-steps.jpg` |
| Looked for the other account's card and task on three screens and through the API, also with that account's id in the input | nothing shown, 404 each time, the other task unchanged | `capture-another-account-sees-none-of-it.jpg` |

## What a tester can do now (works with a fake model)

- **Brain dump, "Sort it for me".** A messy text becomes cards for tasks, events and notes. Each card quotes the words it came from. Nothing is saved until Accept.
- **Check the cards against your text.** Some uncertain parts appear under "Left as it is". If the AI skips words within the same part as a task, those words do not come back.
- **Cards wait in the database.** They are still there after a reload. Sorting the same text again shows the waiting cards, not copies.
- **Task panel, "Break it down".** Five sizes of steps, and one step to start with. Accept adds the steps to the task's checklist. Undo takes the same steps out.
- **Words about self-harm** show the help text that the Coach screen uses. The screen does not send that text to the AI.
- "Review tasks" (one line, one task) is still there. It also works without AI.

## Decisions to check

1. **Optional `timeZone` input on `split`.** The contract says `{ text }`, and that still works. A new account has no saved zone, so the server cannot know what "today" or "15:30" means. The saved zone always wins, then the browser's, then UTC.
2. **Steps are saved through a task proposal with `taskId`.** `break_down` returns exactly the contract's shape. The waiting card is read with `proposals.list`, `from: { area: "capture", id: <taskId> }`. The payload is `{ taskId, title, checklist }`.
3. **A task without a day in the text gets no day.** Its card says "No day yet". The AI may choose today for small, pressing things.
4. **An unreadable AI answer** gives one task card for each line, at confidence 0.5. A failed or over-budget call gives an error, and the text stays in the box.
5. The self-harm check is on the screen only, as in Coach. The API does not check.

## notes for the lead

**Requests for other files**
- `do_on` cannot be read or changed by the browser yet. It needs `doOn` in `packages/utils/src/tempo-schemas.ts`, in `Fields.tasks` in `contract.ts`, and in `flow_save_linked`. I did not replace `flow_save_linked`: it also writes `day_plans`, which Today owns. Until then the task panel cannot change the day.
- `ProposalCard` does not show `doOn`. My screen writes the day above the card. Other areas that use `doOn` need the same, or one line in the card.
- `ProposalCard` offers Title, Description and Minutes when you edit a steps card. Changing one of those is refused ("Check the fields"). Solved in fix round 1 with `StepsCard`.
- `run()` in `App.tsx` shows "Saved" after Reject and Undo too.
- The SQL checks for `doOn` and `taskId` are in the walk. `insforge/tests/capture.sql` was not in my file list.

**For the merge**
- **Today must read `do_on`.** The Today screen in this branch shows a task when `due_at` is empty or today. A task with `do_on` today and a later `due_at` does not show there yet. Such a task needs Today's own query on `do_on`.
- Coach and Jobs can use `doOn` in a task payload as soon as this migration is in.
- If another branch also replaces `flow_proposal_task`, the later number wins. Keep the fields from both.
- `Capture.tsx` takes `crisis` from `Personal.tsx`, which gets it from `Coach.tsx`. The Coach branch must keep that export.
- Undo renames `do_on`, it does not drop it. After an undo, waiting cards with `doOn` or `taskId` are refused.
- The full test run leaves a `work/` folder in the tree. I moved mine to the scratch folder.

## changed

`git diff --stat b472e7f..HEAD`, without this file:

```
 apps/web/components/flow/Capture.tsx               | 235 +++++++++++---
 apps/web/components/flow/Tasks.tsx                 |  63 +++-
 apps/web/components/flow/areas/capture.css         |  34 ++
 apps/web/lib/ai/fakes/capture.ts                   |  32 +-
 apps/web/lib/server/ops/flow/capture.ts            | 344 +++++++++++++++++++-
 .../migrations/20261223120000_capture-tasks.sql    | 111 +++++++
 insforge/undo/capture_tasks.sql                    |  62 ++++
 scripts/walk/capture.ts                            | 254 ++++++++++++++-
 tests/unit/wave-capture.test.tsx                   | 354 ++++++++++++++++++++-
 9 files changed, 1426 insertions(+), 63 deletions(-)
```

## unknowns

- UNKNOWN: how well a real model sorts. The prompt has only met the fake model.
- UNKNOWN: hosted InsForge. Nothing was run against it.
- UNKNOWN: the exact cause of the 15 second stall in the first walk.
