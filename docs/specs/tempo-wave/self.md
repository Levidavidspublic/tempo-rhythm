# Self area, goal 16 half A: results

status: ready for review, attempt 1 of 3. The builder does not mark this work as passed. A reviewer does.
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
 insforge/undo/self_chain.sql                       |  27 ++
 insforge/undo/self_import.sql                      |  19 +
 scripts/tempo-walk.ts                              |   2 +-
 scripts/walk/self.ts                               | 333 +++++++++++++
 tests/unit/wave-self.test.tsx                      | 530 +++++++++++++++++++++
 25 files changed, 3106 insertions(+), 121 deletions(-)
(and this file)
```
