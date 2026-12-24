# Wave 1 coach: results

status: done, waiting for review
branch: wave1/tempo-coach  head: f80e1503ba3cf273228d1efbb501807a9a1b931e (code; the commit that adds this file follows it)

The builder does not mark this work as passed. A reviewer does. All AI answers here come from the fake model.

## P1 to P5

| | Command | Result |
|---|---|---|
| P1 | `git merge-base --is-ancestor b472e7f HEAD` | exit 0 |
| P2 | `git diff --stat b472e7f..HEAD` | 14 files, all in P2 (list below), plus this report |
| P3 | `ls insforge/migrations` | one file: `20261223140000_coach-memory.sql` |
| P4 | names only | no new setting. Tests use `AI_PROVIDER=fake` |
| P5 | the loop in the route | all four UNSET |

## Q1 to Q7

Heavy commands ran through the lock, with Bun 1.3.9.

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | The first run failed on one regular expression flag. Fixed, then run again on the final code |
| Q1 | `env -u CLAUDECODE bun run test:browser` | 0 | 14 suites, 261 tests, 0 failures |
| Q1 | `env -u CLAUDECODE bun run test:unit` | 0 | 5,170 tests: 5,167 pass, 3 todo from before, 0 failures |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | S0 against now | | Unit 5,146 to 5,170. Browser 261 to 261. No test removed or skipped |
| Q3 | a script with `initdb`, `pg_ctl`, `psql` on port 55540, socket in a temp folder | 0 | 48 migrations, 27 fixtures and my own SQL checks. Undo and apply again, twice. All fixtures once more |
| Q4 | the same script, second connection | 0 | 1 row |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 rows with B's own session |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | every path in P2 |
| Q7 | `TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts` with the coach ports | 0 | all 10 coach steps PASS at 1280 and at 390 |
| Q7 | the full walk, twice | **1** | see below |

- `bun run test` is `test:browser` and then `test:unit`. I ran the two halves as separate jobs. The S0 run was the single command.
- The two new SQL files were already in the tree, uncommitted, during the S0 run. No test file had changed.

**The full walk exits 1.** The second run has 204 PASS and 4 FAIL: `OTP alone` and `diagnostics` at each width, the four older failures in `lead.md`. The first run also failed `390 mention` in the older rooms shell (a click on Send timed out), which made `390 needs-you` fail and two steps not run. The same steps passed at 1280 in that run and at both widths in the second. I changed nothing in between. It looks like timing, but I did not find the cause.

## Goal checks

Screenshots: `playwright-report/tempo-walk-a4gcJl/` (coach only) and `playwright-report/tempo-walk-5p7tXg/` (full, final code). Not committed. Each step has `1280-coach-<step>.jpg` and `390-coach-<step>.jpg`.

**Goal 4, stuck**
- On the Coach screen: pick a task, press "I'm stuck", get one step of two minutes or less. "Done, next step" gives another one, and the focus moves to it. (`stuck`, `stuck-done-gives-the-next`)
- In chat: "I'm stuck on the lighthouse report", then "done". Two different steps, and the second is read back from `messages`. (`stuck-in-chat`)
- The server refuses a step over two minutes, also when only its words say so ("for 10 minutes"). It asks once more, then gives a safe small step of its own. So a failed AI or a used-up budget still gives a step.

**Goal 7, remembered**
- "Remember that ..." makes a card. No row before Accept, one after. A new chat uses it. (`tell-a-fact`, `a-new-chat-uses-it`)
- Corrected on the Memory screen, then again in chat. New chats use the new fact only. The old row keeps `valid_to` and `superseded_by`. (`correct-it-on-the-memory-screen`, `correct-it-in-chat`)
- "Forget who my dentist is" asks first. After "Forget it", no fact is live, the same chat and a new chat do not know it, and the search over past chats finds none of the three names. (`forget-it`)
- A card left waiting comes back when the chat is opened again. (`a-waiting-card-comes-back`)

**Privacy**: with A's session, B's fact is not in `context`; correcting it and asking about B's task give 404 `missing`. (`memory-other-account`)

## Decisions to check

1. **Past chats could bring a forgotten fact back**, because the chat searches them. I replaced `source_context` so it leaves out older messages that tell a corrected or forgotten fact, and hides such a chat title from the AI. The current chat's own old turns are checked too. If that check fails, no old turn goes to the AI.
2. **The match is by words**: at least 60% of the fact's words, and one that the correction dropped. A message that says the same thing in other words can get through.
3. **Forgetting hides, it does not erase** (HARD_RULES section 5). The person still sees their old chats as they were. Uploaded files are not filtered.
4. **What the person types on the Memory screen is saved at once.** It is their own action, not the AI's. What the coach picks up in chat always becomes a proposal.
5. `flow_proposal_memory` takes one more field, `replaces`. Undo brings the old fact back.
6. `flow_coach` has one operation that is not in the contract, `clean`, for decision 1. It only answers about the caller's own facts.
7. `stuck` keeps the contract's exact shape. The steps already done travel at the end of `text`.
8. Chat now shows the existing crisis help and does not send such a message to an AI. Before, only the Coach screen did.

## changed

```
 apps/web/components/chat/UniversalChat.tsx         |  75 ++++-
 apps/web/components/flow/Coach.tsx                 | 274 ++++++++++++++--
 apps/web/components/flow/Memory.tsx                |  16 +-
 apps/web/components/flow/areas/coach.css           |  10 +
 apps/web/lib/ai/coach-memory.ts                    | 130 ++++++++
 apps/web/lib/ai/coach-stuck.ts                     | 173 ++++++++++
 apps/web/lib/ai/fake-provider.ts                   |   6 +-
 apps/web/lib/ai/fakes/coach.ts                     |  37 ++-
 apps/web/lib/server/ops/chat.ts                    | 132 ++++++--
 apps/web/lib/server/ops/flow/coach.ts              |  21 +-
 .../migrations/20261223140000_coach-memory.sql     | 280 ++++++++++++++++
 insforge/undo/coach_memory.sql                     | 109 ++++++
 scripts/walk/coach.ts                              | 192 ++++++++++-
 tests/unit/wave-coach.test.tsx                     | 364 ++++++++++++++++++++-
 14 files changed, 1759 insertions(+), 60 deletions(-)
```

## unknowns

- UNKNOWN: how a real model behaves. Whether it writes the memory block and good steps is untested. "Remember that ..." and "Forget ..." have a fallback that does not need the block.
- UNKNOWN: hosted InsForge. Nothing was run against it.
- UNKNOWN: the cause of the one `390 mention` failure.

## notes for the lead

- Request: my SQL checks have no committed home, because `insforge/tests/` is not in P2. The file is `/home/user/w/scratch/coach/coach.sql`. It could go in as `insforge/tests/coach.sql`. The walk covers part of it.
- Other areas can open the Coach screen on a task with `go("coach", taskId)`. The task is then already picked.
- The merge must keep one version of `source_context` and of `flow_proposal_memory`: mine, unless another branch replaced them too.
- The full test run leaves an untracked `work/` folder. I moved mine to the scratch folder.
