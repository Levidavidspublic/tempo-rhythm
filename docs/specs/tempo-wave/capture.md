# wave1/tempo-capture: results

status: done, waiting for review by the other model
branch: wave1/tempo-capture  head: d7ccde2406f11d12b8cf76c2eb47098d2df34324 (code; the commit that adds this file follows it)

The builder does not mark this work as passed. A reviewer does. All AI answers here come from the fake model, so nothing here proves answer quality.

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
- **No words get lost.** Every line either has a card or comes back under "Left as it is". Something the AI is not sure about (confidence under 0.5) comes back too.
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
- `ProposalCard` offers Title, Description and Minutes when you edit a steps card. Changing one of those is refused ("Check the fields"). Hide Edit when `payload.taskId` is set.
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
