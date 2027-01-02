# Self area, goal 16 half A: results

status: ready for review after fix round 2, which is at the end. What follows first is attempt 1, as it was. The builder does not mark this work as passed. A reviewer does.
branch: wave3/tempo-self  base: bdfde2e  code: 4c1c20d (the commit with this file follows it)

A person brings in their memories, words, rules and skills on one screen, and "Plan my day with me" makes day cards that follow them. **It ran only with the pretend model. How well a real model follows the facts is UNKNOWN**, and that is half A's own gate.

## Needs a decision from the lead

1. **The self area answers on `/api/chat?area=self`.** `/api/flow/self` needs `lib/surface.ts`, `contract.ts` and a new route file, and those are not in my scope. One line in `chatRoute` hands the request to `flowRoute`, with the same session, same-site and owner checks as every area. To give it its own address later: open those three files and change one line in `lib/self/client.ts`.
2. **An import that was taken back counts as never there.** Its lines are not "forgotten facts". Otherwise a wrong import with the line "work" would hold back everything the person has that says "work". The cost: a past chat that repeated such a line can still be found by the chat's search.
3. **"I'm stuck" on the Coach screen does not get the person's words.** Every chat answer and every plan does. That screen runs through `ops/flow/coach.ts`, which is not in my scope, so S2 is not complete until it is added there.

## S1 to S6

| | State | Evidence |
|---|---|---|
| S1 Bring yourself in | works | Walk "bring yourself in": 200 memories (.md), 36 words and rules (pasted), 20 skills (.zip) in one list, one line unticked, 255 saved. "one press takes back a wrong import": memories, words and skills are the same rows as before |
| S2 My words | works in chat and plan, see decision 3 | Walk "the words can be full": the screen says so, Save is off, and the database refuses too. Unit: every chat answer and stuck step in chat gets them |
| S3 The plan reads them | works with the pretend model | Walk "the plan follows the import" and "accept and reload". No row in `time_blocks` before Accept. Each used memory and skill opens |
| S4 Advice, never permission | works | Unit: a model that obeys the skill (20 items, "accepted", a tool call) still gives at most 3 waiting cards and one kind of call. Walk "a skill that asks for everything" |
| S5 Model off | works | Walk "the model is off": a plain message, the text stays, "Suggest my day" gives 3 cards |
| S6 Whole chain | works | Walk "a fact corrected twice": the third version is given, and the line that quotes the second one says what replaced it |

Also: account B reads and undoes nothing of A's, checked by row id. The four new tables have row security and no grants. Retired wordings are held back by the coach's own guard, and when that cannot be read, no plan is made.

**Import time: 7.2 s at 1280 and 6.5 s at 390** in the last self walk, from opening the screen to "Saved". The slowest of all runs, on an overloaded machine, was 44.6 s. The limit is five minutes.

## The two cards, side by side

The same three tasks, calendar (11:00 to 12:00 busy) and morning text, at about 08:14 in the app's zone.

| Task | Before the import | After the import |
|---|---|---|
| Write the grant application | 08:25, 60 min. "A clear thing to finish today." | 10:00, 25 min. "“the walrus” first, one small piece of it." |
| Phone call with the clay supplier | 09:30, 20 min | 14:00, 20 min |
| Sort the sample tiles | 09:55, 45 min | 14:25, 25 min |
| Facts broken | 3: no writing before 10:00, at most 25 minutes, no calls before 14:00 | 0 |

The walk checks the facts itself, apart from the pretend model. That model knows a few forms of a fact and can only use what the server put in the prompt. So this proves that the facts, words and skills arrive and that the answer becomes the card. It does not prove a real model's judgement.

Pictures, not committed: `playwright-report/tempo-walk-PnzHjr/`, `1280-self-a-plan-before-the-import.jpg` and `1280-self-the-plan-follows-the-import.jpg`, and the same at 390.

## Checks

Heavy commands ran through `/home/user/w/heavy`, one at a time, Bun 1.3.9.

| | Command | Exit | Result |
|---|---|---:|---|
| P1 | `git log -1` at the start | 0 | bdfde2e, clean |
| P2 | `git diff --stat bdfde2e..HEAD` | 0 | only allowed files, below |
| P3 | migrations 20261225170500 and 170600 | 0 | in the block, both were free |
| P5 | model and GitHub keys by name | 0 | all UNSET |
| Q1 | `bun install --frozen-lockfile` | 0 | no changes |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | 5 tasks |
| Q1 | `bun test tests/unit/wave-self.test.tsx` | 0 | 39 pass |
| Q1 | wave-today, chat-history, universal-chat, chat-artifacts, source-search, wave-base, wave3-base | 0 | 170 pass, 0 fail |
| Q1 | `bun test tests/unit/wave-coach.test.tsx` | **1** | 46 pass, 1 fail: "the Coach screen sends the saved dial", the known red at BASE |
| Q1 | `bun test apps/web/components/flow/Flow.test.tsx` | **1** | 2 browser scenarios fail, see below |
| Q1 | migrations, undo, reapply, twice, on Postgres 55550 | 0 | the same functions after each reapply |
| Q1 | walk, `self`, both widths | 0 | 38 PASS, 0 FAIL, 0 NOT RUN |
| extra | walk, `coach` alone, because S6 changes two of its functions | 0 | 52 PASS, 0 FAIL, 0 NOT RUN |
| extra | walk, `today,self`, to try the clock reset below | **1** | 79 PASS, 4 FAIL, 1 NOT RUN. All 4 are timeouts, see below |
| extra | the three scans and `check:notices` | 0 | |
| Q2 | tests | 0 | 39 added, none removed or skipped |

The Flow failures are "a deleted top task frees a Plan slot and is omitted on save" and "Santiago's skipped midnight keeps the month and block counts usable". They are in Plan and Calendar, which this branch does not change, and `proof-train1.md` names the same two. I did not run them at BASE myself.

**Found on the way, and fixed:** my first version broke two merged browser tests of the practice import screen. That screen is back as it was. The first two self walks failed on mistakes in the walk itself: no saved time zone, a `uuid[]` read as text, and a name that both testers had.
A plan could also start within the next five minutes. Such a card could be over before it was read, and a slow answer made the whole plan fail. A plan now starts at least ten minutes from now.

## The today walk leaves the clock of the page ahead. This will hit your merge proof

- `scripts/walk/today.ts:722-754`, the step "open drafts past start", moves the page's clock forward 26 minutes in all and does not set it back. Every later area uses the same page.
- So `coach: a saved card keeps its undo` fails after it, at both widths: for the page, the five minutes for Undo are over. I saw it in two runs of today with coach. Coach alone passes, 52 of 52.
- `proof-train1b` passed because its today walk did not have this step yet.
- The fix is one line at the end of that step: `await page.clock.setSystemTime(Date.now())`. It is not my file, so I did not change it. My own steps set the clock back themselves.

**Timeouts in the mixed walks.** The machine was at a load of 18 to 35 on 8 cores. Each step that timed out passed in another run.

| Run | Exit | Timed out |
|---|---:|---|
| `coach,today,self`, before the ten-minute fix | 1 | 6 today steps, 1 coach step besides the Undo step above, and 2 self steps, one of them because of the clock |
| `coach,today` | 1 | 1 coach step, besides the Undo step above |
| `today,self` | 1 | 2 today steps (`today.ts:708`, a card after a reload). 2 self steps, one at each width, in plain requests: a name that is refused at once, and saving one fact |

No single mixed run is green. The self walk alone is, on the same code, and I did not run the mixed one again. Two of the today steps that timed out are on Plan, where nothing of this branch is drawn. Today itself now makes one more small request when it loads.

Not run: the full unit suite, the build on its own and the full walk. The lead's merge proof runs them.

## Unknowns

- UNKNOWN: a real model's plan, its cost, and whether it names the facts it used honestly. The "used" line shows what the model names, limited to what it was given.
- UNKNOWN: drag and drop of files. The file button is tested, a real drop is not.
- UNKNOWN: a screen reader on the new screens.

## Notes

- The first commit holds only the shared places, as the route asks. It does not build without the commits after it.
- `flow_self` writes two things in tables it does not own: `source`, `imported_at` and `valid_from` on memories it just made, and the earlier text of a skill on undo. Saving and hiding go through `flow_coach`, `flow_proposal_memory` and `connect_library`.
- The "last message with only the usage numbers" belongs to streamed answers. This provider does not stream. The unit tests use the full shape of its one answer, usage included.
- Known limit of S6: the text of the chat message a fact came from is not part of the chain, because a merged coach test fixes that. A latest version that repeats that whole message is held back, and the Memory screen says so.
- The page title still says "Import memory". It is in the frozen `routes.ts`.
- A plan has at most three cards, as "Three main things" says. While cards wait, asking again changes nothing and says why.
- The text for someone in danger is copied from the Coach screen, because that part is not exported.

## Changed files

```
 apps/web/components/flow/Memory.tsx                | 253 +++++-----
 apps/web/components/flow/Skills.tsx                |  27 ++
 apps/web/components/flow/Today.tsx                 |   2 +
 apps/web/components/flow/areas/self.css            |  85 ++++
 apps/web/components/flow/registry.tsx              |   1 +
 apps/web/lib/ai/coach-memory.ts                    |   4 +-
 apps/web/lib/ai/fakes/self.ts                      |  74 +++
 apps/web/lib/ai/retired-guard.ts                   |   6 +-
 apps/web/lib/self/BringIn.tsx                      | 302 ++++++++++++
 apps/web/lib/self/PlanWithMe.tsx                   | 156 ++++++
 apps/web/lib/self/client.ts                        |  13 +
 apps/web/lib/self/invented-person.fixture.ts       | 142 ++++++
 apps/web/lib/self/plan.ts                          | 277 +++++++++++
 apps/web/lib/self/review.ts                        | 114 +++++
 apps/web/lib/self/split.ts                         | 228 +++++++++
 apps/web/lib/self/zip.ts                           | 106 +++++
 apps/web/lib/server/ops/chat.ts                    |  10 +-
 apps/web/lib/server/ops/flow/self.ts               | 137 ++++++
 insforge/migrations/20261225170500_self-import.sql | 336 +++++++++++++
 insforge/migrations/20261225170600_self-chain.sql  |  43 ++
 insforge/undo/self_2-chain.sql                       |  27 ++
 insforge/undo/self_1-import.sql                      |  19 +
 scripts/tempo-walk.ts                              |   2 +-
 scripts/walk/self.ts                               | 333 +++++++++++++
 tests/unit/wave-self.test.tsx                      | 530 +++++++++++++++++++++
 25 files changed, 3106 insertions(+), 121 deletions(-)
(and this file)
```

# Fix round 1 (attempt 2 of 3)

After the review FAIL 4 at 8983025. Merged first, without conflicts: `wave2/tempo-today-trim` e476d1c, then `proto/tempo-wave-20261223` 65e8a62. The builder does not mark this as passed.

| | What was wrong | What holds now | Proof |
|---|---|---|---|
| M1 | Undo of an import brought corrected wordings back | A coach card that is undone later does not bring such a wording back either. Undo hides only facts that this import brought, that no other standing import has, and that the person did not type again or correct another fact into. It never touches an older wording | 13 SQL cases in `undo-cases.fixture.ts`, among them both of the reviewer's cases, three corrections across two imports in both orders, and a forgotten fact. Walk "undo keeps what the person did since", through the screens |
| M2 | Undo could end over 4,000 characters, and the last rule vanished | The whole undo is refused: "Undoing this would bring back 992 characters too many. Remove a word or a rule first." When the total is over the limit anyway, the screen names what the coach does not get | SQL case, unit, walk "an undo with no room changes nothing" |
| M3 | The Coach screen did not send the words | It sends them as the chat does, through the same function and guard, on every ask | Unit reads what goes to the provider. Walk "the Coach screen knows the words" |
| M4 | A forgotten wording could appear when markers were taken out | The guard itself compares each text as saved and as sent. So the plan, the chat and the Coach screen all use the one check | Unit: facts, words, skills, tasks, calendar and the morning text, in the plan and in the chat |
| S1 | One fact of two imports belonged to the first only | It belongs to both, and so do words and skills. The list says "You already have this" and starts with a tick | SQL case in both orders, unit, walk |
| S2 | Trailing space | Gone. `git diff --check` is clean | |
| S3 | A paste of 5,000 lines was not verified | A real paste (clipboard and Ctrl+V) shows the first 2,000 new lines and says so | Walk "paste 5,000 lines" |

D0: the screen says, beside each undo: "An old chat that repeats one of these lines may still turn up in search."

## What to know

- **`flow_coach` is now a small function around the old one**, which is called `coach_ops`. It marks an imported fact as the person's own when they type it again. A later migration that replaces `flow_coach` whole would lose that mark: replace `coach_ops` instead. The undo file puts the old name back.
- **The morning text of a plan is checked too.** Lines that repeat an old fact are left out, and the note under the plan says so. The newest version of a corrected fact may stand in it. What someone types in a chat, or as the first text for "I'm stuck", still goes as it is: "Forget that ..." needs it, and a merged test fixes it.
- **A word or rule that the guard holds back is named on the screen too**, not only one that has no room.
- **One test expectation changed, because S1 asks for it:** a line that is here already now starts with a tick and says "You already have this". It was "already here", without a tick. The practice screen, which has no undo, is as before.
- Found on the way: in a numbered list, "1000. ..." was split into two facts. Fixed.
- After 2,000 lines, the same paste again brings the next ones.

## Checks of round 1

Code: 5a673ae. All through `/home/user/w/heavy`, Bun 1.3.9.

| Command | Exit | Result |
|---|---:|---|
| `bun run lint`, `bun run typecheck` | 0, 0 | |
| `bun test tests/unit/wave-self.test.tsx tests/unit/wave-coach.test.tsx` | 0 | 91 pass |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 pass |
| migrations, undo, reapply on 55550 | 0 | after the undo every function is as before; 13 undo cases pass |
| walk `self,coach`, first, at c4b2959 | **1** | 5,000 lines took 7.9 s at 1280, fixed in 5a673ae. `coach: memory other account` timed out at 390 |
| walk `self,coach`, second, at 5a673ae | **1** | 78 PASS, 2 FAIL, both coach at 390: "a correction excuses only its own old words" timed out, and "a saved card keeps its undo" then found the facts it left behind. Every self step passes at both widths |
| walk `coach` alone, once, at 5a673ae | 0 | 52 PASS, 0 FAIL |
| the four scans | 0 | |
| `env -u CLAUDECODE bun run test`, first | **1** | 24 fail, all in `kb-74.test.tsx`: it read an empty port file. The command stopped there |
| the same, second | **1** | 1 fail: a speed check in `packages/utils/src/page-summary.test.ts`, 3.45 s where 3 s is allowed |
| the same, third, the whole command | 0 | 5856 pass, 0 fail |

No single walk with both areas is green: self passed in the second, coach alone after it. The two test files that failed are not changed by this branch.

| Second walk | 1280 | 390 |
|---|---:|---|
| Paste 5,000 lines, then the list | 0.6 + 1.0 s | 0.7 + 1.5 s |
| One tick in the list of 2,000 | 0.9 s | 0.5 s |
| Import of the invented person | 7.9 s | 6.5 s |

Saved rows were read back in the walk for M1, M2 and M3. M3 there uses the pretend model, which can only name the right thing when the word's meaning is in the prompt.

- The coach's own file for the step (`coach-stuck.ts`) did not need a change. `ops/flow/coach.ts` changes in four places near the end, close to the lines of fix/tempo-coach-clock. Expect a small conflict there: keep its `now: clock` and this branch's `askWithWords` around the ask.
- **For the lead: `kb-74.test.tsx` can fail by itself.** Its server writes a port file, and the test reads it as soon as it exists, also when it is still empty. It is not my file.
- My test database held the short queue's lock for about five minutes at about 21:53. Short checks of other trees waited, nothing failed. The script is fixed.
- The test command leaves its pictures in `work/`. They are not committed.
- UNKNOWN as before: a real model, a real drop of files, a screen reader.

# Fix round 2 (the last)

After the second review, FAIL 1 at 02b35dc. Merged first, without conflicts: `proto/tempo-wave-20261223` 910b0b0. The builder does not mark this as passed.

| | What was wrong | What holds now | Proof |
|---|---|---|---|
| F1 | With more than 2,000 lines, the lines that were here already were thrown away, so the second import never claimed the shared fact | They stay, ticked, and are saved with the import. Only new lines count toward the 2,000. More than 200 known lines become one sentence with a "Show them" button | SQL case through the screen's own functions: the reviewer's lists, the shared line first and last, both undo orders, a line without a tick. Unit: 1,999, 2,000 and 2,001 new lines. Walk "one fact of a small and a very long list": 2,001 live facts with "Morning at dock" |
| F2 | "Only the first 2,000 new lines are shown" also came for repeated lines | It comes only when new lines wait. Back and Discard take it away | Unit and walk |

**The server has no limit on the lines of one import.** It takes 200 in one request and refuses more. The screen sends as many requests as the list needs, under one import id.

## The same mistake elsewhere

Fixed, each with a unit test that was red:
- **Skills beside a ZIP:** a pasted skill, or one chosen as its own file, was dropped without a word when a ZIP of skill folders was there too. Only notes inside that ZIP are left out now.
- **Skills behind a long list** could be cut with it. They are never cut now.
- **Lines between two `---` rules** at the start of a text were taken for the top part of a file and dropped. That now needs a "name:" line.
- **Lines that are too long** took places among the 2,000. They can't be saved, so they no longer count.
- **A live fact could lose its tick** when the same wording was once forgotten. Then it was not claimed either.

Looked at and left: the ZIP and file limits and the 4,000 characters all refuse in words. Words and rules go through the same list as memories.

## What to know

- **One new index on `public.memories`**: `self_memory_text`, in 20261225170500, dropped by its undo. Each saved line used to look through all of the person's memories. Measured with 600 lines: known ones 3.0 s before and 0.2 s now, new ones 2.0 s before and 0.5 s now.
- Someone who pastes the same 5,000 lines again for the rest claims the first 2,000 a second time. To take everything back they undo both imports. That follows from "belongs to both".
- "Earlier imports" shows the newest 20. Older ones come into view when newer ones are undone. Not changed.
- If the person leaves the screen while a cut list is open and comes back, the list is still there, but the sentence about the rest is not. Not changed: it needs `App.tsx`, which is not in my files.
- The first commit of this round moves the old cut into a function, unchanged, with the red tests. The fix is the second commit.
- **Opening the import screen takes about 8 s for someone with about 2,200 memories.** The shared list reader (`packages/utils/src/tempo-backend.ts`) fetches 100 rows at a time, one request after the other. It is not in my files and is not changed.

## Checks of round 2

Code: b29fea5. All through `/home/user/w/heavy`, Bun 1.3.9. The rows marked 335c203 ran before two last commits that change only `scripts/walk/self.ts`.

| Command | At | Exit | Result |
|---|---|---:|---|
| the new tests, before the fix | 5f6b9b5 | red | 5 unit tests fail. The SQL case fails on the lost "Morning at dock" |
| `bun test tests/unit/wave-self.test.tsx tests/unit/wave-coach.test.tsx` | 335c203 | 0 | 95 pass |
| migrations, undo, reapply on 55550 | 335c203 | 0 | after the undo every function is as before; 14 undo cases pass |
| `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts`, first | 335c203 | **1** | all 10 scenarios pass, but closing the browser took longer than 5 s |
| the same, alone, once | 335c203 | 0 | 10 pass, 0 fail |
| the three scans and `check:notices` | 335c203 | 0 | |
| `bun run typecheck`, `bun run lint` | b29fea5 | 0, 0 | |
| walk `self`, first | 335c203 | **1** | only the new step fails, at both widths: Playwright's `fill` takes over 15 s with 2,001 lines. It uses a real paste now |
| walk `self`, second | ee28669 | **1** | only the new step again: the facts were right, but its 5 s limit also counted opening the screen. It counts from the paste now, as the 5,000-line step does |
| walk `self`, third | b29fea5 | 0 | 48 PASS, 0 FAIL, 0 NOT RUN |
| whole test and walk | | | whole test and walk: checking machine, asked. Not run here |

| Third walk | 1280 | 390 |
|---|---:|---:|
| 2,000 new and 2,001 known lines: open the screen | 8.2 s | 7.5 s |
| from the paste to the list | 1.2 s | 0.7 s |
| one tick | 1.2 s | 0.3 s |
| "Show them" and untick a known line | 1.3 s | 1.2 s |

No test was removed, skipped or loosened. Only allowed files changed.

UNKNOWN as before: a real model, a real drop of files, a screen reader.

# fix/tempo-self-live, fix round 2: the database says it

After the review FAIL 5 at 3008ed3. The builder does not mark this as passed.

- **One place says what is "the same".** `self_fact`, `self_name` and `self_word_key` in 20261225170700_self-check.sql. The save uses them (`coach_ops` remember, `flow_self` import), and so does the new operation `check`, which "Show me the list" asks before the person sees anything. The browser compares nothing itself: it groups lines by the key that the database gave.
- **`check` only reads.** It takes the same lists as one call of `import`, with the same limits (200 of each, the same lengths), and the owner comes from the session. The browser asks the server once (a text over 5,000 lines or 450 kB takes a few questions), and the server asks SQL in parts of 200, four at a time.
- **The migration changes two existing functions in place** (four spots in all) and stops when a spot is not as expected. The undo puts every function back exactly. A later migration that replaces `coach_ops` or `flow_self` whole must keep these calls.
- **What the database knows takes no place among the 2,000 lines**, live or out. So the same file again goes on where the last time stopped.
- **Two skills with one name, or one word with two meanings:** the second is off, says why, and a tick on it takes the tick from the first. The last one used to win without a word.
- **More than 200 words in one import** go to the server with the shorter ones first, so a list that fits in the end is never full in between.
- **`normalize` in Memory.tsx is the old helper again.** The help screens, the search and the practice list use it. The import has nothing in common with it.
- Out by the database's own rule: on a database that folds only A to Z, "ÉCOLE" is another line than a forgotten "école", so it is new there and has a tick. The coach's guard still folds every letter.

The cases run on two databases, C and C.utf8, from `tests/unit/wave-self.test.tsx`. They need the Postgres 16 programs (or PG_BIN) and a user who is not root, and say so when those are missing.

# fix/tempo-self-save: Save says which list it saves

After the review FAIL 4 at 1745718. The builder does not mark this as passed.

- **A list is a picture of one moment.** `check` gives each line a mark, `seen`: the row that is there now, in this version, or `new` or `gone`. `import` needs that mark for every line and refuses a call without it. Inside the save the same function makes the marks again, with the rows locked. A line whose mark is another one now is not saved; the others are.
- **What changed comes back** without a tick, with what is there now. A tick on it is a new choice, and is saved with the new mark.
- **After an answer that did not come** the page first calls `settle`. From then on nothing can be saved under that id (`self_imports.settled_at`). Then `check` with the ids of this list says what arrived. Those lines are locked as "Saved". When nobody can say yet, nothing can be ticked and the only button is "Check what was saved".
- **While the list is made** the words, files and source are fixed. Cancel stops it, and half a minute without an answer does too. The words stay.
- **A meaning is compared exactly**, as the save always did: "blue" and "BLUE" are two meanings. So two rules that differ only in case are "the same rule twice", and the person chooses.
- `self_save` in 20261225170700 replaces the import part of `flow_self`. The undo puts the old part back exactly. A skill that is new goes straight into `connect_skills`, because `connect_library` writes over a skill that another screen saved in the same moment.
- When more than 2,000 lines are new, the text stays in its box after the save, for the next list.

## Round 2: one press is one import

After the review FAIL 3 at e57594c.

- **Each press of Save is an import with an id of its own**, also after a lost answer. The calls of one press share the id, and the same call again changes nothing. So `before` is what was live at that press, and Undo puts exactly that back. After several presses the button says "Undo all 2 imports of this list": the newest first. "Earlier imports" has each one with its own Undo.
- **The words in the boxes outlive a reload of the tab** (`lib/self/draft.ts`). They are in the Workspace's own drafts: sessionStorage, tied to the account, gone after a save, when emptied, after signing out, and two hours after the person last changed them (round 3). Files are not kept: a reload asks first while some are chosen. It also asks when the browser did not keep the words.
- **The sentence at the end comes from the new operation `live`**: the rows of all imports of this list that are there now, each once. What was changed or replaced since is named apart.
- **A line with the name of a saved one says that it replaces it**, and with a tick the saved line says so too.
- **An import of which every line was refused, or was the person's own already, leaves no row.**

## Round 3: a press that has ended is closed

After the review FAIL 4 at 971a24c.

- **The last request of a press says `last: true`**, and `self_save` closes the import in the same transaction (`settled_at`). Every later copy of any of its requests is refused as `stale` and writes nothing. While the press still runs, a line that this import had brought is not brought again after it was changed or removed. When no line was saved, the row only keeps the id shut and is no import of the person.
- **"There is more than this list holds" belongs to the list**, not to the screen. It is shown for as long as the list is, and the text stays after the save. Chosen files stay in memory for the signed-in session, so leaving the screen does not lose the rest of a long one. Discard still empties the boxes: that is what it says.
- **When "Undo all" stops half way** the old number goes away, and the page asks `live` what is there. When it can't ask, it says so and offers "Check again". A retry takes back only what is left.
- **The kept words carry the time of their own last change** (`changedAt`), so an edit of another draft does not make them last longer.
- Earlier imports of the same minute show their seconds. The press after the hundredth begins a new list and says so.

## fix/tempo-self-last

- Kept words without a time of their own are over: only early commits of this branch wrote them so. Only an edit of the text gives a new time. Choosing another source changes a draft that is still there, and never makes one.
- The buttons stay off until the count after an Undo is there, so an older count never stands over a newer Undo.
- Applying 20261225170700 closes every import that is there, also when it runs again after its undo.
- The undo files are now `self_1-import.sql`, `self_2-chain.sql` and `self_3-check.sql`: the checking machine runs undo files from the last name to the first. Their old names had `self_import.sql` first, and then nothing else could run.
- `insforge/tests/person-gone.sql` has rows for the four self tables, and for the ones that `self_1-import.sql` sets aside.

## fix/tempo-self-join and fix/tempo-self-end

- "Plan my day with me" stands above "Suggest my day" on the new Today.
- One holder above the Workspace (`lib/self/morning.ts`) keeps a person's drafts and these words, in memory only, for as long as the page lives. They stay through every screen, a failed read and an access check that comes back for the same person. Signing out or another person empties it at once. The words are never stored: a reload asks first, on every screen, and then the form is empty and closed. The same question covers a chosen import file and import text that the browser could not keep.
- After the answer, whatever it says, the open Today reads its cards again (`refreshDay` in `Plan.tsx`). "Here is a plan for today" is said, and the words that were sent are cleared, only when every card of the answer is there. Otherwise the words stay, and the sentence says what is true: cards wait, there is no free time, or no plan came.
- A card counts only with a real id and when it can be accepted. The sentence about cards is not stored: it is worked out from the cards on the screen, and goes with the last of them.
- "Plan my day with me" has the front door of the chat (`conversationRoute`) and the help gate of the other screens. What Tempo answers itself reads no own words and asks no model. A mark in the model's answer is caught, also in the second one.
- A word, a rule, a skill, a memory or a task about a medicine is not sent, and the import screen names the words and rules that are left out. No card of a plan names one.
- A waiting card without a real id or a time is not drawn.
- After a sign-out the words, the files and the kept import text are gone in every tab of that person, and no tab asks before a reload.
- "This plan used" is not shown for now. The server still keeps what a plan used (`plan` in `flow_self`).

## fix/tempo-plan-room

- **Why a plan did not come:** the plan asked for 2,000 tokens, and the model's own thinking counts in them. A cut JSON is thrown away in `chatWithBudget`, after it was paid for and after the help and medicine marks in it were read. `makePlan` only caught an error of its second call, so an error of the first one ended it, and no second call was made.
- **The room is 5,000 tokens** for each of the two calls. The longest whole answer seen took 1,909 and the cut ones stopped at 2,000, so twice the longest is 4,000. `estimateUsd` counts this room, so the money for all of it is set aside before each call, inside the one limit of the day.
- **A first answer that is cut, empty or too slow leads to one second call** with less thinking (`fast`) and a smaller order: one or two items, short reasons. A first answer that could be read, but has items that do not fit, still gets its list of what was wrong. That second call uses `fast` too, because less time is left.
- **One minute for all of it.** The first call is stopped after 37 seconds, the second one 58 seconds after the request came in. Every read and the save count too: at 59.5 seconds nothing is waited for any more. A save that is not back by then may still make its cards. The screen reads the cards again, and a new press makes no second set while those wait (`save_plan` answers `waiting`).
- **A try that has ended sends nothing more.** Every send looks for the stop first, and money set aside for a call that never went out is free again.
- **A help or medicine mark counts from the moment the model gave it.** A slow or failed write of the usage, or the end of the time, can't put a second try or a card in its place.
- A half answer is never used, also not the whole items in it.
- With the pretend model only. How often a real model needs the second call, and whether it thinks less with `fast`, is UNKNOWN.
