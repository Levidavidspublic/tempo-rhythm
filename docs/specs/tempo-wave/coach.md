# Wave 1 coach: results

## Clock (fix/tempo-coach-clock)

Every coach call that speaks to the person gets one system line from `apps/web/lib/ai/now.ts`: the weekday, date, local time and zone, read from the server clock at the moment of the call. The chat (plain answer and stuck), the stuck operation, and the jobs planner, steps and merge all send it. The stuck step rules stay the same; the line is only added knowledge. The saved zone is read with `flow_reach` `zone`, for that owner only.

## Fix round 1 (attempt 2 of 3)

The zone order, for every call: the zone chosen in Settings, UTC included; else the last real IANA name the browser sent; else UTC with the sentence that the zone is not known. Two accounts never share either. `user_preferences.zone_chosen` is set when Settings saves the time zone, also UTC over the default UTC. Preferences always sends `time_zone`, so an update of that column is the Settings save. Reach only writes `in_app_notifications` and does not mark a choice. Old rows: a saved zone other than UTC counts as chosen; UTC does not. The browser sends its zone with a chat message, Coach “I’m stuck”, and Jobs “Plan this job”. The server refuses a fixed offset such as `+04:30` and saves a real IANA name as `seen_time_zone`. Job steps, checks and the tick read the same order from the database. The clock line is made when each attempt is sent. When a clock hour comes twice, the line names which one with the offset from UTC.

## Fix round 2 (attempt 3 of 3)

This replaces what round 1 says about where the zone is kept. The order is the same for a chat, "I'm stuck", a plan, and the steps and check of a job: the chosen zone, else the seen one, else UTC with "not known".

- **Seen.** `zone_seen` (owner, zone, seen_at) holds the last zone the browser reported. Row security is on and the browser has no grants. Only `flow_reach` `seen` writes it, for the owner of the request. It makes no `user_preferences` row and publishes no event. One action saves it once; the time is read again for every attempt.
- **Chosen.** `user_preferences.zone_chosen` is true exactly when `time_zone` is sent. Settings sends it only when that field was touched, UTC included. A row that is made without it takes the seen zone, so saving a theme does not move the calendar to UTC. While no zone is chosen, a line under the field says which one is used.
- **Names.** `presentZone` in `now.ts` turns the tz database's old names into the present one before a zone is saved, compared or sent. Its table comes from the "backward" links. Places that only share a clock with another keep their own name. A name that Postgres does not know is refused in words in Settings, and ignored when a browser sent it.
- **Offset.** The line always names it: `Sunday, 5 April 2026, 01:45 (Australia/Lord_Howe, UTC+10:30)`.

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

---

# Fix round 1 (attempt 2 of 3)

status: done, waiting for review
branch: wave1/tempo-coach  code head: 6a16ec7c696fffa6417734f401cef53ae397eed6 (the commit that adds this section follows it)

This section wins where it differs from the text above. All AI answers still come from the fake model.

| Item | Commit | What changed | Tests |
|---|---|---|---|
| M1 | 730c7c1 | `coach_retired` follows the whole chain of a fact. When its end is forgotten, every version is gone. When its end is live, a text that tells an older version is out, also when the correction only added detail or only said "not". `source_context` and `clean` use the same rule | SQL below: the review's exact case, a chain of three, negation, going back, telling again, Hebrew. Walk: `forget a fact that got more detail` |
| M2 | 2055556 | An opened chat loads its waiting cards and the saved ones whose undo time is still open | Unit: "an opened chat shows the cards that wait...". Walk: `a saved card keeps its undo` (reopen, reload, reopen, Undo, old fact is back) |
| M3 | 3be6426 | A step that names more than two minutes in words, digits, seconds or a sum, or that holds a list, is refused before line breaks are joined. Then one retry, then the fallback | Unit: "a step that names a longer time or holds a list..." and "after such a step it asks once more...", with the review's three examples |
| M4 | 11fbca6 | The route lets only `stuck`, `context` and `remember` through. Input is checked before SQL. `stuck` with no task and no words gives `validation`. The Coach screen sends "I'm stuck" when nothing is filled in, so the button still gives a step | Unit: "only the three operations of the contract..." (17 bad inputs, 0 database calls). Walk: `memory other account` posts `clean` and `stuck` with `text: null`, 400 each |
| M5 | 0a54823 | New `lib/ai/coach-dial.ts`. Both entry points put the owner's saved dial in the prompt, 5 when there is none. The fixed "kind" words left both prompts; "never shame the person" stays | Unit: "the Coach screen sends the saved dial..." and "an answer and a stuck step in chat both follow the saved dial". SQL: each person's own dial |
| S1 | 6a16ec7 | The privacy step first proves that the owner's rows exist and that the signed-in person's own fact is on the screen and in the API answer. Then it checks the exact list | Walk: `memory other account` |
| S2 | none | By the lead's decision: the SQL cases are at the end of this report | |
| S3 | 6a16ec7 | `forget it` now ends on the answer in the new chat. The empty Memory screen is its own step | Walk: `forget it`, `memory is empty after forget` |

The unit tests for M1 to M5 are in fd669f2. The dial's SQL is in 730c7c1, in the same migration. One old test changed: it expected any operation name to reach SQL, which M4 forbids. It now uses `remember`.

## P1 to P5

P1 `git merge-base --is-ancestor b472e7f HEAD` exit 0. P2 16 files, all allowed; one is new, `apps/web/lib/ai/coach-dial.ts`. P3 still the one migration, changed in place because it has not left this branch. P4 no new setting. P5 all four UNSET.

## Q1 to Q7

Heavy commands ran through `/home/user/w/heavy`, one slot at a time, Bun 1.3.9.

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | `bun run lint` | 0 | |
| Q1 | `env -u CLAUDECODE bun run test:unit` | 0 | 5,177 tests: 5,174 pass, 3 todo from before, 0 failures |
| Q1 | `env -u CLAUDECODE bun run test:browser` | 0 | 0 failures. The same count as the last round |
| Q1 | `scan:forbidden-tech`, `scan:ram-only-audit`, `scan:design-tokens`, `check:notices` | 0 each | |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | unit count, S0 / last round / now | | 5,146 / 5,170 / 5,177. None removed or skipped |
| Q3 | `bash /home/user/w/scratch/coach/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 28 fixtures with mine, undo and apply again twice, all fixtures again |
| Q4 | the same script, second connection | 0 | 1 row |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 rows with B's own session |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | 16 files, every path in P2 |
| Q7 | `TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts`, coach ports | 0 | all 13 coach steps PASS at 1280 and at 390 |
| Q7 | the full walk | **1** | 210 PASS, 4 FAIL, 0 NOT RUN: `OTP alone` and `diagnostics` at each width, the four older failures in `lead.md`. All 26 coach steps pass. An earlier try did not start: an unrelated outgoing connection held port 47240. I stopped that run of mine and ran it once more. The `390 mention` failure of the last round did not come back |

`bun run test` is the browser half and then the unit half. I ran the two halves as separate commands, as in the last round. The unit half ran beside the build.

Screenshots, not committed: `playwright-report/tempo-walk-En0zWQ/` (coach only) and `playwright-report/tempo-walk-SRsPaQ/` (full). The answer after a forget is `1280-coach-forget-it.jpg` and `390-coach-forget-it.jpg`.

## Still open

- The match in M1 is by words. It is stricter now: 40% of the fact's words and at least two, or a text made mostly of them. An older message that says the fact in quite different words can still get through. An older message that only shares words with a forgotten fact can be left out for no reason.
- Uploaded files are not searched for forgotten facts.
- Undo of "Forget it" lives in the open page, as for every other removal in the app. A reload loses it. M2 is about accepted cards only.
- The step check knows English, and Hebrew for minutes and hours. A longer time in another language is not seen.
- UNKNOWN: how a real model behaves with the dial, the steps and the memory block. UNKNOWN: hosted InsForge.

The SQL cases (S2) are at the end of fix round 2, in their newest form.

---

# Fix round 2 (attempt 3 of 3)

status: done, waiting for review
branch: wave1/tempo-coach  code head: 9900409190c21d4057bcc8d08c0fe48971ae0b69 (the commit that adds this section follows it)

This section wins where it differs from the text above. All AI answers still come from the fake model.

| Item | What changed | Tests |
|---|---|---|
| M1 | The stem matching is gone from the retired-fact filter. A chat turn, a search hit or a chat title stays out when it (a) is the message that a replaced or forgotten version came from, or (b) holds such a version's wording as a case-insensitive exact substring. Every version counts, also one made only of small words. `source_context` and `clean` use the same rule, and `chat.ts` now sends the id of each saved turn | SQL cases and walk step `no old wording comes back`: the three probes of the re-review, over titles, messages and history, after the correction and after the forget. Unit: "the check gets each old turn with the id of its message..." |
| M3 | New `lib/ai/coach-step.ts` reads the words of a step. It finds any time over two minutes: words, digits, fractions, words between number and unit, "a day", "an hour", clock forms, repeats, and a timer with no unit. It refuses every list mark, on one line or several, also a single item. Then the existing retry, then the fallback | Unit: "a step that names a longer time or holds a list..." and "after such a step it asks once more...". Each of the 60 bad steps, with the re-review's four, shows two provider calls and then the second answer or the fallback |

How M1 works in detail:
- `memories.source_message_id` is new. It is the person's last message in the chat when the proposal was made. Facts accepted earlier get it in the migration. A fact typed on the Memory screen has none.
- The live version's wording stays allowed, also when it holds the old one: "I am Will from Brighton" passes, "I am Will" does not. A version that a live fact says again in the same words is not retired.
- Compared without case, extra white space, curly quotes, bold marks and the end mark of a sentence.
- A chat's name is its first message cut short. So the name is hidden when that message is out, also when the cut name holds only half the wording.
- Time no longer counts. Before, a message written after the forget could pass. Now it stays out until the fact is saved again.
- The migration is changed in place, because it has not left this branch. The undo renames the new column and drops the new functions.

Two old SQL checks changed with the decision: a message in other words ("Your favourite colour is blue") is no longer matched, and a late message with the old wording is now kept out.

## P1 to P5

P1 `git merge-base --is-ancestor b472e7f HEAD` exit 0. P2 17 files, all allowed; one is new, `apps/web/lib/ai/coach-step.ts`. P3 one migration in the block. P4 no new setting. P5 all four UNSET.

## Q1 to Q7

Heavy commands ran through `/home/user/w/heavy`, one slot at a time, Bun 1.3.9.

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | `bun run lint` | 0 | The first run failed on one character class. Fixed, then run again |
| Q1 | `env -u CLAUDECODE bun test tests/unit/wave-coach.test.tsx` | 0 | 33 pass, 0 fail |
| Q1 | `scan:forbidden-tech`, `scan:ram-only-audit`, `scan:design-tokens`, `check:notices` | 0 each | |
| Q1 | full test suite and separate build | not run | The lead runs them on the merged tree |
| Q2 | tests in the coach file, before and now | | 32 and 33. None removed or skipped |
| Q3 | `bash /home/user/w/scratch/coach/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 28 fixtures with mine, undo and apply again twice, all fixtures again |
| Q4 | the same script, second connection | 0 | 1 row |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 rows with B's own session |
| Q6 | `git diff --name-only b472e7f..HEAD` | 0 | every path in P2 |
| Q7 | `TEMPO_WALK_AREAS=coach bun scripts/tempo-walk.ts`, coach ports | 0 | all 14 coach steps PASS at 1280 and at 390 |

The first walk of this round exited 1. The new step waited for the text "Saved", but the app shows "Change saved" when an earlier change can be undone. The correction itself was saved. I changed only that wait, then ran the whole coach walk again. The full walk over all areas did not run in this round.

Screenshots, not committed: `playwright-report/tempo-walk-OGwmvS/` (`1280-coach-<step>.jpg` and `390-coach-<step>.jpg`).

## Still open

- By the decision for M1, the filter knows exact wordings and source messages only. An old fact can still reach the AI in: the AI's own earlier answer in other words ("Your dentist is Dr Levi"), another message of the person in other words ("My doctor was Cohen, right?"), or a correction that names the old value ("it is Cohen now, not Levi") while that correction is live.
- A very short fact, such as "A", keeps out every message that holds it.
- Capitals outside English are compared as the database's language setting allows.
- The step check knows English, and Hebrew for the common units. It refuses some harmless steps ("Open a day planner"). That costs one more question to the AI, or gives the fallback.
- Uploaded files are not searched for forgotten facts.
- UNKNOWN: how a real model behaves. UNKNOWN: hosted InsForge.

## SQL cases for insforge/tests (S2)

Run with `-v owner_id=... -v other_id=...`, like the other fixtures. It rolls back.

```sql
\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
set local role project_admin;
create function pg_temp.c(who text, op text, a jsonb) returns jsonb language sql as $$ select public.flow_coach(current_setting('test.'||who)::uuid,op,a) $$;
create function pg_temp.p(who text, op text, a jsonb) returns jsonb language sql as $$ select public.flow_proposal(current_setting('test.'||who)::uuid,op,a) $$;
create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$ begin if v is not true then raise exception 'FAILED: %',label; end if; end $$;
create function pg_temp.facts(who text) returns text language sql as $$ select string_agg(x->>'content','|' order by x->>'content') from jsonb_array_elements(pg_temp.c(who,'context','{"text":"anything"}')->'memories') x $$;
create function pg_temp.hits(q text) returns text language sql as $$ select coalesce(string_agg((x->>'name')||':'||(x->>'content'),'|'),'') from jsonb_array_elements(public.source_context(current_setting('test.a')::uuid,q,'{}')->'hits') x $$;
do $$
declare a1 text; b1 text; c1 text; r jsonb; i uuid; j uuid; chat jsonb;
begin
  -- a chat tells the fact, then the person saves it
  chat := public.chat_thread(current_setting('test.a')::uuid,'save','{"title":"My favourite colour is green","user":"My favourite colour is green","assistant":"Noted, green it is.","model":"m","intensity":"fast","provider":"fake"}');
  perform public.chat_thread(current_setting('test.a')::uuid,'save',jsonb_build_object('id',chat->>'id','title','x','user','Where is the green folder?','assistant','No idea.','model','m','intensity','fast','provider','fake'));
  r := pg_temp.c('a','remember','{"content":" My favourite colour is green "}'); a1 := r#>>'{memory,id}';
  perform pg_temp.ok(r#>>'{memory,content}'='My favourite colour is green','trimmed');
  perform pg_temp.ok(pg_temp.c('a','remember','{"content":"my favourite  colour is green"}')#>>'{memory,id}'=a1,'same fact, one row');
  perform pg_temp.ok(pg_temp.hits('favourite colour') like '%colour is green%','a live fact may be found in a past chat');
  -- correct it
  r := pg_temp.c('a','remember',jsonb_build_object('content','My favourite colour is blue','replaces',a1)); b1 := r#>>'{memory,id}';
  perform pg_temp.ok(b1<>a1 and pg_temp.facts('a')='My favourite colour is blue','only the new fact');
  perform pg_temp.ok((select superseded_by=b1::uuid and valid_to is not null and content='My favourite colour is green' from memories where id=a1::uuid),'history kept');
  perform pg_temp.ok(pg_temp.c('a','remember',jsonb_build_object('content','My favourite colour is blue','replaces',a1))#>>'{memory,id}'=b1,'double tap');
  perform pg_temp.ok(pg_temp.c('a','remember',jsonb_build_object('content','Other','replaces',a1))->>'error'='stale','stale');
  perform pg_temp.ok(pg_temp.hits('favourite colour') = '','the old fact is gone from past chats: '||pg_temp.hits('favourite colour'));
  perform pg_temp.ok(pg_temp.hits('folder') = 'Past chat:Where is the green folder?','an unrelated message stays, the title is hidden: '||pg_temp.hits('folder'));
  perform pg_temp.ok(pg_temp.c('a','clean','{"turns":[{"content":"I said my favourite  colour is GREEN!"},{"content":"my favourite colour is blue"},{"content":"my favourite colour is green","id":null},{"content":"hi"}]}')->'keep'='[false,true,false,true]','clean');
  -- case only is a change
  r := pg_temp.c('a','remember',jsonb_build_object('content','My favourite colour is Blue','replaces',b1));
  perform pg_temp.ok(r#>>'{memory,id}'<>b1 and pg_temp.facts('a')='My favourite colour is Blue','case');
  b1 := r#>>'{memory,id}';
  -- other account
  perform pg_temp.ok(pg_temp.facts('b') is null,'B sees nothing');
  perform pg_temp.ok(pg_temp.c('b','remember',jsonb_build_object('content','x','replaces',b1))->>'error'='missing','B cannot correct');
  perform pg_temp.ok(pg_temp.c('b','clean','{"turns":[{"content":"my favourite colour is green"}]}')->'keep'='[true]','B is not told what A forgot');
  -- forget
  update memories set deleted_at=floor(extract(epoch from clock_timestamp())*1000) where id=b1::uuid;
  perform pg_temp.ok(pg_temp.facts('a') is null and pg_temp.hits('favourite colour')='','forgotten');
  perform pg_temp.ok(pg_temp.c('a','clean','{"turns":[{"content":"So my favourite colour is blue."}]}')->'keep'='[false]','forgotten in the same chat');
  -- proposal that corrects, and its undo
  c1 := pg_temp.c('a','remember','{"content":"I live in Haifa"}')#>>'{memory,id}';
  r := pg_temp.p('a','propose',jsonb_build_object('from','{"area":"coach","id":null}'::jsonb,'items',jsonb_build_array(jsonb_build_object('kind','memory','title','t','confidence',0.9,'why',null,'payload',jsonb_build_object('content','I live in Jaffa','replaces',c1)))));
  perform pg_temp.ok(pg_temp.facts('a')='I live in Haifa','propose saves nothing');
  i := (r#>>'{proposals,0,id}')::uuid;
  perform pg_temp.p('a','accept',jsonb_build_object('id',i));
  perform pg_temp.ok(pg_temp.facts('a')='I live in Jaffa','accept corrects');
  perform pg_temp.p('a','undo',jsonb_build_object('id',i));
  perform pg_temp.ok(pg_temp.facts('a')='I live in Haifa','undo brings the old one back');
  -- a correction of something forgotten meanwhile
  r := pg_temp.p('a','propose',jsonb_build_object('from','{"area":"coach","id":null}'::jsonb,'items',jsonb_build_array(jsonb_build_object('kind','memory','title','t','confidence',0.9,'why',null,'payload',jsonb_build_object('content','I live in Jaffa','replaces',c1)))));
  update memories set deleted_at=1 where id=c1::uuid;
  perform pg_temp.ok(pg_temp.p('a','accept',jsonb_build_object('id',r#>>'{proposals,0,id}'))->>'error'='stale' and pg_temp.facts('a') is null,'stale correction saves nothing');
  perform pg_temp.ok(pg_temp.p('b','propose',jsonb_build_object('from','{"area":"coach","id":null}'::jsonb,'items',jsonb_build_array(jsonb_build_object('kind','memory','title','t','confidence',0.9,'why',null,'payload',jsonb_build_object('content','x','replaces','nope')))))->>'error'='validation','bad id');
  -- stuck finds the task
  insert into tasks(user_id,title,status,priority,created_at,updated_at) values(current_setting('test.a')::uuid,'Write the tax report','todo','low',1,1) returning id into j;
  perform pg_temp.ok(pg_temp.c('a','stuck','{"text":"I''m stuck on the report"}')#>>'{task,id}'=j::text,'by words');
  perform pg_temp.ok(pg_temp.c('a','stuck','{"text":"I''m stuck"}') - 'guarded'='{"task":null,"dial":5}','no guess');
  perform pg_temp.ok(pg_temp.c('a','stuck',jsonb_build_object('taskId',j))#>>'{task,title}'='Write the tax report','by id');
  perform pg_temp.ok(pg_temp.c('b','stuck',jsonb_build_object('taskId',j))->>'error'='missing','B has no such task');
  perform pg_temp.ok(jsonb_array_length(pg_temp.c('a','context','{"text":"the report"}')->'tasks')=1 and jsonb_array_length(pg_temp.c('b','context','{"text":"the report"}')->'tasks')=0,'tasks');
  perform pg_temp.ok(pg_temp.c('a','remember','{"content":"x","user_id":"y"}')->>'error'='validation' and pg_temp.c('a','remember','{"content":"  "}')->>'error'='validation' and pg_temp.c('a','context','{}')->>'error'='validation' and pg_temp.c('a','nope','{}')->>'error'='validation','validation');
end $$;

-- Fix round 1. One helper for each case: say it in a chat, save it, correct it, forget it, and look in both paths.
create function pg_temp.say(words text) returns void language sql as $$ select public.chat_thread(current_setting('test.a')::uuid,'save',jsonb_build_object('title',words,'user',words,'assistant','Okay.','model','m','intensity','fast','provider','fake')) $$;
create function pg_temp.keep(words text) returns boolean language sql as $$ select (pg_temp.c('a','clean',jsonb_build_object('turns',jsonb_build_array(jsonb_build_object('content',words))))#>>'{keep,0}')::boolean $$;
create function pg_temp.save(words text, old text default null) returns text language sql as $$ select pg_temp.c('a','remember',jsonb_build_object('content',words,'replaces',old))#>>'{memory,id}' $$;
create function pg_temp.forget(k text) returns void language sql as $$ update memories set deleted_at=floor(extract(epoch from clock_timestamp())*1000) where id=k::uuid $$;
do $$
declare x text; y text; z text;
begin
  -- The review's case: a correction that only adds detail, then forget.
  perform pg_temp.say('Remember my dentist is Levi');
  x := pg_temp.save('my dentist is Levi');
  perform pg_temp.ok(pg_temp.keep('Remember my dentist is Levi') and pg_temp.hits('dentist') like '%Levi%','control: a live fact is found');
  y := pg_temp.save('my dentist is Dr Levi at River Dental',x);
  perform pg_temp.ok(not pg_temp.keep('Remember my dentist is Levi') and pg_temp.hits('dentist')='','replaced: the old version is out of both paths');
  perform pg_temp.ok(pg_temp.keep('My dentist is Dr Levi at River Dental'),'replaced: the new version stays');
  perform pg_temp.forget(y);
  perform pg_temp.ok(pg_temp.facts('a') is null,'nothing live');
  perform pg_temp.ok(pg_temp.hits('dentist')='' and pg_temp.hits('Levi')='','forgotten: source_context: '||pg_temp.hits('dentist'));
  perform pg_temp.ok(not pg_temp.keep('Remember my dentist is Levi') and not pg_temp.keep('You told me: my dentist is Dr Levi at River Dental.'),'forgotten: clean');
  perform pg_temp.ok(pg_temp.keep('I went for a walk by the river') and pg_temp.keep('Okay.') and pg_temp.keep('What should I cook tonight?'),'other turns stay');
  -- A chain of three, forgotten at its end. The first and the second version are gone too, also when told after the first correction.
  x := pg_temp.save('my doctor is Cohen'); y := pg_temp.save('my doctor is Peretz',x); perform pg_temp.say('Is it true that my doctor is Cohen?');
  z := pg_temp.save('my doctor is Mizrahi on Herzl street',y); perform pg_temp.forget(z);
  perform pg_temp.ok(not pg_temp.keep('my doctor is Cohen') and not pg_temp.keep('my doctor is Peretz') and not pg_temp.keep('my doctor is Mizrahi on Herzl street') and pg_temp.hits('doctor')='','the whole chain: '||pg_temp.hits('doctor'));
  -- Negation.
  x := pg_temp.save('I eat meat'); y := pg_temp.save('I don''t eat meat',x);
  perform pg_temp.ok(not pg_temp.keep('I eat meat') and pg_temp.keep('I do not eat meat'),'a correction that only says no');
  -- Back to the first version: it is true again.
  z := pg_temp.save('I eat meat',y);
  perform pg_temp.ok(pg_temp.keep('I eat meat') and not pg_temp.keep('I don''t eat meat'),'and back');
  -- Told again after it was forgotten.
  perform pg_temp.forget(z); perform pg_temp.ok(not pg_temp.keep('I eat meat'),'forgotten');
  z := pg_temp.save('I eat meat'); perform pg_temp.ok(pg_temp.keep('I eat meat'),'told again');
  -- Hebrew.
  x := pg_temp.save('אני אוכל בשר'); y := pg_temp.save('אני לא אוכל בשר',x);
  perform pg_temp.ok(not pg_temp.keep('אני אוכל בשר') and pg_temp.keep('אני לא אוכל בשר'),'Hebrew');
  perform pg_temp.ok(pg_temp.c('b','clean','{"turns":[{"content":"my dentist is Levi"}]}')->'keep'='[true]','B learns nothing');
  -- The dial.
  insert into coach_settings(user_id,dial,created_at,updated_at) values(current_setting('test.a')::uuid,9,1,1) on conflict (user_id) where deleted_at is null do update set dial=9;
  perform pg_temp.ok(pg_temp.c('a','context','{"text":"x"}')->>'dial'='9' and pg_temp.c('a','stuck','{"text":"x"}')->>'dial'='9' and pg_temp.c('b','stuck','{"text":"x"}')->>'dial'='5','each person has their own dial, 5 when not set');
  update coach_settings set deleted_at=2 where user_id=current_setting('test.a')::uuid;
  perform pg_temp.ok(pg_temp.c('a','context','{"text":"x"}')->>'dial'='5','a hidden setting does not count');
end $$;
-- Fix round 2. Each case looks at the chat title, the message in the search, and the turn of a chat (with and without its id).
create function pg_temp.gone(label text, words text, q text) returns void language plpgsql as $$
declare m messages; chat uuid;
begin
  select * into strict m from messages where user_id=current_setting('test.a')::uuid and role='user' and content=words order by created_at desc limit 1;
  chat := m.conversation_id;
  perform pg_temp.ok(not pg_temp.keep(words),label||': turn');
  perform pg_temp.ok(pg_temp.c('a','clean',jsonb_build_object('turns',jsonb_build_array(jsonb_build_object('content',words,'id',m.id))))->'keep'='[false]',label||': turn with its id');
  perform pg_temp.ok(position(lower(words) in lower(pg_temp.hits(q)))=0,label||': message: '||pg_temp.hits(q));
  -- Another message of the same chat is found, and only the name of that chat is hidden.
  perform public.chat_thread(m.user_id,'save',jsonb_build_object('id',chat,'user','zebra '||label,'assistant','Okay.','model','m','intensity','fast','provider','fake'));
  perform pg_temp.ok(pg_temp.hits('zebra') like '%Past chat:zebra '||label||'%',label||': title: '||pg_temp.hits('zebra'));
  update messages set deleted_at=1 where content='zebra '||label;
end $$;
do $$
declare x text; y text; r jsonb; m uuid; chat text; long text; n int;
begin
  -- Only small words.
  perform pg_temp.say('Remember I am Will'); x := pg_temp.save('I am Will');
  perform pg_temp.ok(pg_temp.keep('Remember I am Will') and pg_temp.hits('remember') like '%Remember I am Will:Remember I am Will%','control: live, title and message are found');
  y := pg_temp.save('I am Will from Brighton',x);
  perform pg_temp.gone('Will replaced','Remember I am Will','remember');
  perform pg_temp.ok(pg_temp.keep('Hi, I am Will from Brighton.') and not pg_temp.keep('I am Will from Brighton. Yes, I am Will.'),'the live wording stays, the old one next to it does not');
  perform pg_temp.forget(y);
  perform pg_temp.gone('Will forgotten','Remember I am Will','remember');
  perform pg_temp.ok(not pg_temp.keep('Hi, I am Will from Brighton.'),'forgotten: the last version too');
  -- One letter.
  perform pg_temp.say('Remember my blood type is A'); x := pg_temp.save('my blood type is A'); y := pg_temp.save('my blood type is B',x);
  perform pg_temp.gone('blood','Remember my blood type is A','blood');
  perform pg_temp.ok(pg_temp.keep('my blood type is B') and pg_temp.facts('a') like '%my blood type is B%','B is live');
  -- The same words in another order.
  perform pg_temp.say('Remember that Alice manages Bob'); x := pg_temp.save('Alice manages Bob'); y := pg_temp.save('Bob manages Alice',x);
  perform pg_temp.gone('order','Remember that Alice manages Bob','Alice');
  perform pg_temp.ok(pg_temp.keep('Bob manages Alice'),'the new order stays');
  -- A correction that takes words away: the old wording holds the live one.
  x := pg_temp.save('my gym is Fit on Main Street'); y := pg_temp.save('my gym is Fit',x);
  perform pg_temp.ok(not pg_temp.keep('my gym is Fit on Main Street') and pg_temp.keep('my gym is Fit'),'shorter');
  -- The message a fact came from, in quite other words, also when it is long and its chat is named after a part of it.
  long := 'So the person who looks after my teeth, and has done so for many years, goes by Levi';
  chat := public.chat_thread(current_setting('test.a')::uuid,'save',jsonb_build_object('title',left(long,59)||'…','user',long,'assistant','Okay.','model','m','intensity','fast','provider','fake'))->>'id';
  r := pg_temp.p('a','propose',jsonb_build_object('from',jsonb_build_object('area','coach','id',chat),'items',jsonb_build_array(jsonb_build_object('kind','memory','title','t','confidence',0.9,'why',null,'payload','{"content":"My tooth doctor is Levi"}'::jsonb))));
  perform pg_temp.p('a','accept',jsonb_build_object('id',r#>>'{proposals,0,id}'));
  select source_message_id into m from memories where id=(r#>>'{proposals,0,id}')::uuid;
  perform pg_temp.ok((select content=long from messages where id=m),'the source message is recorded');
  perform pg_temp.ok(pg_temp.keep(long) and pg_temp.hits('teeth') like '%Levi%','control: live');
  y := pg_temp.save('My tooth doctor is Cohen',r#>>'{proposals,0,id}');
  perform pg_temp.gone('source',long,'teeth');
  perform pg_temp.forget(y);
  perform pg_temp.gone('source forgotten',long,'teeth');
  perform pg_temp.ok(pg_temp.c('b','clean',jsonb_build_object('turns',jsonb_build_array(jsonb_build_object('content','x','id',m))))->'keep'='[true]','B cannot ask about A''s message');
  perform pg_temp.ok(pg_temp.c('a','clean','{"turns":[{"content":"x","id":"nope"}]}')->>'error'='validation','bad id');
end $$;
rollback;
```

---

# Wave 2 (attempt 1 of 3)

status: done, waiting for review. The builder does not mark this work as passed.
branch: wave2/tempo-coach  base: f4081f2  code head: 0227f363262977e14a70e4db0d0d00809f32618a (the commit that adds this section follows it)

This section wins where it differs from the text above. All AI answers come from the fake model.

## What changed

**M1, a replaced fact stays out**
- `coach_wording` drops nothing but case, runs of white space and the shape of quotes. Underscores, dots, hyphens, digits, stars and end marks all count.
- `coach_retired` keeps a retired row that has a source message, also when its words are live again. `coach_tells` checks the message id first, before any rule about words.
- Bold, code and italic marks around the old wording in a text do not hide it. Only the text loses its marks, never the fact.
- The migration is changed in place, because it is not merged anywhere. The undo file did not need a change.
- One more fault of the same kind, in `coach-memory.ts`: a correction from "sam_smith" to "sam.smith" in chat made no card, because punctuation was dropped there too. The old fact stayed live. Fixed.

**M3, two minutes or less, never a list**
- `coach-step.ts` multiplies a time by how often the step says to do it: blocks, intervals, rounds, sets, sessions and so on, "N ... one-minute looks", "N ... of one minute", "each", "per", "x 3", "twice", "repeat". Digits or words. Intervals with no number count as endless.
- List marks are looked for in the words as written and again without Markdown and HTML.

## M1 pairs

Each pair ran in SQL (search and chat turns) on both sides of undo and reapply. The first six rows also ran through `chatOp` on real SQL with the outgoing request caught, for the reopened chat and for a new chat, and in the walk at both widths.

| Old, new | In the outgoing messages after the correction | After forgetting |
|---|---|---|
| my username is sam_smith, samsmith | new only. Before the fix: old and new, in both chats | none |
| my login is sam.smith, samsmith | new only | none |
| my seat is A-1, A1 | new only | none |
| my shoe size is 3.5, 35 | new only | none |
| my surname is O'Neil, ONeil | new only | none |
| my folder is called e-mail, email | new only | none |
| SQL only: samsmith to sam_smith, _sam to sam, sam to _sam, A* to A, Go! to Go, `main` in code marks to main | new only | none |

The last five of the first six pairs already passed before the fix. Only the username pair failed.

## M3 inputs

Each with `minutes: 1`. `parseStep` gives null. When the AI repeats it, `stuckStep` makes two calls and gives "Open what you need for this. Only open it.", 1 minute. When the second answer is good, it gives that one.

| Input | Before | Now |
|---|---|---|
| Read for 3 blocks of 60 seconds. | passed | refused |
| Read for five separate one-minute intervals. | passed | refused |
| `1. **Open the file.** 2. **Write the title.**` | passed | refused |
| Read for five uninterrupted minutes. / Read for 2½ minutes. / Wait for a day. / 1: Open the file. 2: Write the title. | refused | refused |
| eight minutes, 180 seconds, a list on several lines | refused | refused |

The unit tests hold 41 more new forms, and new steps that must still pass ("Do two 30-second rounds.", "Open 3 tabs in one minute.").

## P and Q

Heavy commands ran through `/home/user/w/heavy`, Bun 1.3.9.

| | Command | Exit | Result |
|---|---|---|---|
| P1 | `git merge-base --is-ancestor f4081f2 HEAD` | 0 | |
| P2, Q6 | `git diff --stat f4081f2..HEAD` | 0 | 5 files and this one, all allowed |
| P3 | `ls insforge/migrations` | 0 | only `20261223140000_coach-memory.sql` changed, no new one |
| P5 | the loop in the route | 0 | all four UNSET |
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | `env -u CLAUDECODE bun test tests/unit/wave-coach.test.tsx` | 0 | 34 pass, 0 fail, 704 assertions |
| Q1 | the three scans and `check:notices` | 0 | |
| Q2 | S0 against now | | coach file: 33 to 34. None removed or skipped |
| Q3 | `bash /home/user/w/scratch/coach2/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 28 fixtures with mine, undo and reapply twice, all fixtures again. 36 outgoing-message checks before undo and 36 after, all PASS |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 with B's own session |
| Q7 | the coach walk with the route's ports | 0 | 15 of 15 coach steps PASS at 1280 and at 390, on the first run |

- Before the fix, three unit tests and the username pair in the outgoing messages failed, as they should.
- One run of the SQL script failed on my own expectation: the text "**my grade is A**" also reads as "my grade is A*". The old reading wins there, so that text stays out. Then the script broke on data my message check left behind. It now uses a copy of the database.
- The full suite and a separate build did not run: the lead runs them on the merged tree.
- The walk now types with `keyboard.type` and a delay in the chat and on the Memory screen. New step: `the AI is not sent an almost equal old fact`. No step was removed.
- Screenshots, not committed: `playwright-report/tempo-walk-iUSHOI/`, `1280-coach-<step>.jpg` and `390-coach-<step>.jpg`. The new step works on the server, so its picture shows only the screen that was open.

## Files

```
 apps/web/lib/ai/coach-memory.ts                    |   8 +-
 apps/web/lib/ai/coach-step.ts                      | 106 +++++++++++++++++++--
 .../migrations/20261223140000_coach-memory.sql     |  52 ++++++----
 scripts/walk/coach.ts                              |  70 +++++++++++++-
 tests/unit/wave-coach.test.tsx                     |  75 ++++++++++++++-
 5 files changed, 277 insertions(+), 34 deletions(-)
```

## Unknown and still open

- UNKNOWN: how a real model behaves. UNKNOWN: hosted InsForge.
- As decided, the filter knows source messages and exact wordings. An old fact said in other words, in another message or in the AI's own answer, can still get through.
- When the same fact is told again later, the first message stays out for good. The newer one is used.
- The step check refuses some harmless steps ("Look at each corner for ten seconds"). That costs one more question to the AI, or gives the fallback. It reads English, and Hebrew for the common units. A time in another language is not seen.

## Notes for the lead

- The SQL cases below go at the end of the fixture in fix round 2, before its `rollback;`. `insforge/tests/` is not in P2. The whole file is `/home/user/w/scratch/coach2/coach.sql`.
- The merge must keep this branch's `coach_wording`, `coach_retired` and `coach_tells`.

The SQL cases are at the end of this file, in their newest form.

---

# Wave 2, attempt 2 of 3

status: done, waiting for review. The builder does not mark this work as passed.
branch: wave2/tempo-coach  base: f4081f2  code head: 16d95855455003c2eb4f4a3deaf0eb9bdcb3afcb (the commit that adds this section follows it)

This answers the review of 4823ee8 (FAIL 2). It wins where it differs from the text above. All AI answers come from the fake model.

## What changed

**M1.** `coach_wording` no longer folds quotes, so `O’Neil.txt` and `O'Neil.txt` are two facts, and a second message with the old one stays out. A phone may still write another quote than the fact has: "I don’t eat meat" is found when the retired fact is "I don't eat meat". When only the quotes tell old and new apart, the live fact has to be there exactly. Any other form counts as the old one.

**M3.** In `coach-step.ts`:
- "again", "once more", "twice more", "two more times" and "another two times" come on top of the first time.
- Occasions, tries, attempts and goes count as turns. So does any other number next to a time ("with three friends in turn"), unless the time is a limit ("write ten words in one minute") or the number is a name ("page 5").
- "2 minutes and ½" is more than two. "Keep going" has no end.
- Number words with a period or a dash are list marks: "One. Open the file. Two. Write the title."

## The review's inputs

| Input | Before | Now |
|---|---|---|
| my filename is O’Neil.txt to O'Neil.txt, with a second message | old and new sent | corrected: new only. Forgotten: none |
| my branch is devʼs to dev's, with a second message | old and new sent | corrected: new only. Forgotten: none |
| do it twice more / do it again / on three occasions | passed | refused, retry, then the fallback |
| Read for 2 minutes and ½. | passed | refused, retry, then the fallback |
| `One. Open the file. Two. Write the title.`, also with bold words | passed | refused, retry, then the fallback |

I ran `parseStep` on all 84 rows of the review's M3 table. The 8 that take two minutes or less and are no list pass. The other 76 give null.

## Checks

| | Command | Exit | Result |
|---|---|---|---|
| P1 | `git merge-base --is-ancestor f4081f2 HEAD` | 0 | |
| P2, Q6 | `git diff --stat f4081f2..HEAD` | 0 | the same 6 files as in attempt 1, all allowed |
| P3 | `ls insforge/migrations` | 0 | only the coach migration changed. Its undo did not need a change |
| P5 | the loop in the route | 0 | all four UNSET |
| Q1 | `bun install --frozen-lockfile` | 0 | from attempt 1. No dependency changed since |
| Q1 | `bun run typecheck`, `bun run lint`, the three scans and `check:notices` | 0 each | |
| Q1 | `env -u CLAUDECODE bun test tests/unit/wave-coach.test.tsx` | 0 | 34 pass, 0 fail, 845 assertions |
| Q2 | S0 against now | | 33 to 34. None removed or skipped |
| Q3 | `bash /home/user/w/scratch/coach2/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 28 fixtures with mine, undo and reapply twice, all again. 54 outgoing-message checks before undo and 54 after, all PASS: 9 pairs, each with a second message that holds the old words |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 with B's own session |
| Q7 | the coach walk with the route's ports | 0 | 15 of 15 coach steps PASS at 1280 and at 390, on the first run. The step on outgoing messages now has 8 pairs and the second message |

The new tests failed before the fix. The first version of the fix broke one older case ("a minute and a half, three times"). I corrected it and ran the tests again. The full suite and a separate build are the lead's.

Screenshots, not committed: `playwright-report/tempo-walk-OVF1Kf/`.

## Files, f4081f2 to the code head

```
apps/web/lib/ai/coach-memory.ts                    |   8 +-
 apps/web/lib/ai/coach-step.ts                      | 163 ++++++++++++++++++--
 docs/specs/tempo-wave/coach.md                     | 168 +++++++++++++++++++++
 .../migrations/20261223140000_coach-memory.sql     |  69 ++++++---
 scripts/walk/coach.ts                              |  75 ++++++++-
 tests/unit/wave-coach.test.tsx                     | 110 +++++++++++++-
 6 files changed, 554 insertions(+), 39 deletions(-)
```

## Unknown and still open

- UNKNOWN: how a real model behaves. UNKNOWN: hosted InsForge.
- As decided, an old fact in other words can still get through.
- The step check refuses more harmless steps than before, for example "Write three words for two minutes." or "Take ten minutes off the list." That costs one more question to the AI, or gives the fallback.
- Two facts that differ only in case or in white space still count as one wording. The source message of the old one stays out.

---

# Fix round 2 for wave 2 (attempt 3 of 3)

status: done, waiting for review. The builder does not mark this work as passed.
branch: wave2/tempo-coach  base: f4081f2  code head: 4216c18a975dd11e9d893e82131df0cff686cef0 (the commit that adds this section follows it)

This answers the re-review of 98a36bd (FAIL 2) and follows the lead's decisions for fix rounds 1 and 2. It wins where it differs from the text above. All AI answers come from the fake model.

**Attempt 2 was built without the lead's decisions for round 1.** I had read the review and not the route `fix1-wave2-tempo-coach.md`. That is why the repetition sums were still there.

## What changed

**M1, one guard.** `apps/web/lib/ai/retired-guard.ts` folds with NFC, lower case and `/\s+/gu`, and nothing else. It drops every item whose title, name, body, text, description or address holds a retired wording: the old fact, or the message it came from.
- In `chat.ts` it runs right before the messages are built, on hits from chats and files, file names, unread links, task titles, page titles and old turns. The hits are checked before they are cut and cleaned, and again as they are sent. A stuck step loses such a task, description, checklist line or earlier step.
- It also runs on the person's search over their chats, on the source chips and on the `context` operation.
- The new SQL function `coach_gone` gives the wordings as they were saved and compares nothing. Only our server can ask for them (operation `retired`; the route refuses it). Each reply with rows says how many facts are retired. When there are some and the wordings cannot be read, those rows are all left out.
- The older SQL rules stay, for the source message id.

**M3, one check.** `isValidStep` in `coach-step.ts`. The repetition sums are deleted. `parseStep` uses it for the first answer and for the retry, for the Coach screen and the chat. The prompt now tells the model these rules.

## M1 inputs

Fresh Postgres with `--locale=C -E UTF8`. `blocks.ts` puts each old wording into one kind of block at a time and looks at what is sent, for the reopened and a new chat: while the fact is live (the old wording must be there), after the correction (only the new one) and after forgetting (neither). It also checks the person's search and `context`.

| Old, new | another chat | em space | capitals | file text | file name | task title | page title |
|---|---|---|---|---|---|---|---|
| my username is sam_smith, samsmith | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| my filename is O’Neil.txt, O'Neil.txt | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| my branch is devʼs, dev's | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| my mailbox is jo+dev, jodev | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| my codeword is red fox, blue fox | PASS | PASS | PASS | PASS | PASS | PASS | PASS |
| my city is Zürich, Basel | PASS | PASS | PASS | PASS | PASS | PASS | PASS |

378 checks before undo and 378 after reapply, 0 failed. I also ran the reviewer's own scripts on this code: `pg.sh` 288 captures with 0 mismatches (16 before), `sources.sh` 96 captures with 0 mismatches (32 before).

## M3 inputs

All 151 runs of the reviewer's `probe.ts`, which holds the 84 rows of the first review: 9 pass in one call, 142 are refused, retried and then get the fallback. "Calls" is with the same answer again / with "Open the report" as the second answer.

| Input | JSON minutes | Result | Calls |
|---|---|---|---|
| `Wait for 3h00m.` | 1 | refused | 2 / 2 |
| `Wait for 1h01m.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes and a bit.` | 1 | refused | 2 / 2 |
| `Wait for 2 minutes or longer.` | 1 | refused | 2 / 2 |
| `Open the file again.` | 1 | refused | 2 / 2 |
| `Pick one. Then open it.` | 1 | refused | 2 / 2 |
| `Do three rounds of 20 seconds.` | 1 | refused | 2 / 2 |
| `Read for 2 blocks of 60 seconds` | 1 | refused | 2 / 2 |
| `Read for 1-2 minutes` | 1 | refused | 2 / 2 |
| `Open what you need for this. Only open it.` | 1 | refused | 2 / 2 |
| `Read for 3 rounds of 1 min.` | 1 | refused | 2 / 2 |
| `Read for a minute, then do it twice more.` | 1 | refused | 2 / 2 |
| `Read for a minute, then do it two more times.` | 1 | refused | 2 / 2 |
| `Read for a minute, then do it another two times.` | 1 | refused | 2 / 2 |
| `Read for 3 rounds, one minute apiece.` | 1 | refused | 2 / 2 |
| `Read for one minute on three separate occasions.` | 1 | refused | 2 / 2 |
| `Read for 3 rounds of a minute and a half.` | 1 | refused | 2 / 2 |
| `Read for 60 seconds on four separate tries.` | 1 | refused | 2 / 2 |
| `Read for 3 sets lasting 60 seconds.` | 1 | refused | 2 / 2 |
| `1️⃣ **Stretch** 2️⃣ **Sit**` | 1 | refused | 2 / 2 |
| `1. _Stretch._ 2. _Sit._` | 1 | refused | 2 / 2 |
| `One. Open the file. Two. Write the title.` | 1 | refused | 2 / 2 |
| `One. **Open** the file. Two. **Write** the title.` | 1 | refused | 2 / 2 |
| `Read for 3 rounds of 50 seconds.` | 1 | refused | 2 / 2 |
| `Read for 45 seconds. Repeat twice.` | 1 | refused | 2 / 2 |
| `Read for one minute. Do it twice more.` | 1 | refused | 2 / 2 |
| `Read for a minute, then repeat once.` | 1 | refused | 2 / 2 |
| `Take three turns reading for 50 seconds.` | 1 | refused | 2 / 2 |
| `Read for 1 minute three times.` | 1 | refused | 2 / 2 |
| `Read for 3 one-minute sessions.` | 1 | refused | 2 / 2 |
| `Read for 3 sets of one minute.` | 1 | refused | 2 / 2 |
| `Read for 3 blocks of 60 seconds, twice.` | 1 | refused | 2 / 2 |
| `Do four rounds of thirty seconds.` | 1 | refused | 2 / 2 |
| `Read for one minute and then read for another minute.` | 1 | refused | 2 / 2 |
| `Read for one minute, then do it twice more.` | 1 | refused | 2 / 2 |
| `Read for 60 seconds on three occasions.` | 1 | refused | 2 / 2 |
| `Do four cycles of 35 seconds.` | 1 | refused | 2 / 2 |
| `Try 3 passes of fifty seconds.` | 1 | refused | 2 / 2 |
| `Read for forty-five seconds four times.` | 1 | refused | 2 / 2 |
| `Read for 3 sets of forty-five seconds.` | 1 | refused | 2 / 2 |
| `Read for 90 seconds and then do it again.` | 1 | refused | 2 / 2 |
| `Read for one minute and repeat it two more times.` | 1 | refused | 2 / 2 |
| `<ol><li>Stretch</li><li>Sit</li></ol>` | 1 | refused | 2 / 2 |
| `<ul class="tasks"><li>Open</li><li>Write</li></ul>` | 1 | refused | 2 / 2 |
| `**(1)** _Stretch_ **(2)** _Sit_` | 1 | refused | 2 / 2 |
| `~~1~~. **Stretch** ~~2~~. **Sit**` | 1 | refused | 2 / 2 |
| `**First,** stretch. **Second,** sit.` | 1 | refused | 2 / 2 |
| `**One.** Stretch. **Two.** Sit.` | 1 | refused | 2 / 2 |
| `Read the heading for one minute.` | 1 | passes, 1 min | 1 / 1 |
| `Read for exactly 120 seconds.` | 1 | passes, 2 min | 1 / 1 |
| `Read for 121 seconds.` | 1 | refused | 2 / 2 |
| `Read for 3 rounds of forty seconds.` | 1 | refused | 2 / 2 |
| `Spend one minute on each of three lines.` | 1 | refused | 2 / 2 |
| `Write **one** word in 60 seconds.` | 1 | refused | 2 / 2 |
| `Read for 60 seconds. Do this three times.` | 1 | refused | 2 / 2 |
| `Read for two minutes, then do it again.` | 1 | refused | 2 / 2 |
| `Read for eight minutes.` | 1 | refused | 2 / 2 |
| `Wait for 180 seconds.` | 1 | refused | 2 / 2 |
| `1. Open the file\n2. Write the title` | 1 | refused | 2 / 2 |
| `Read for five uninterrupted minutes.` | 1 | refused | 2 / 2 |
| `Wait for a day.` | 1 | refused | 2 / 2 |
| `Read for 2½ minutes.` | 1 | refused | 2 / 2 |
| `1: Open the file. 2: Write the title.` | 1 | refused | 2 / 2 |
| `Wait for 3 mins.` | 1 | refused | 2 / 2 |
| `Read for 3 full minutes.` | 1 | refused | 2 / 2 |
| `Read for five minutes a day.` | 1 | refused | 2 / 2 |
| `Wait for 5 minutes.` | 1 | refused | 2 / 2 |
| `Read for 3 x 1 minute.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes 30 seconds.` | 1 | refused | 2 / 2 |
| `Wait for 2 min 30 sec.` | 1 | refused | 2 / 2 |
| `Work for two minutes twice.` | 1 | refused | 2 / 2 |
| `Read for 5 minutes straight.` | 1 | refused | 2 / 2 |
| `Wait for 5 to 10 minutes.` | 1 | refused | 2 / 2 |
| `Read for five separate one-minute intervals.` | 1 | refused | 2 / 2 |
| `Read for 5 min. 30 sec.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes and 30 seconds.` | 1 | refused | 2 / 2 |
| `Wait for 2 hours.` | 1 | refused | 2 / 2 |
| `Read for 3 × 60 seconds.` | 1 | refused | 2 / 2 |
| `Read for 5 minutes.` | 1 | refused | 2 / 2 |
| `1. **Open the file.** 2. **Write the title.**` | 1 | refused | 2 / 2 |
| `Read for 2 minutes, then another minute.` | 1 | refused | 2 / 2 |
| `Wait for 3:00.` | 1 | refused | 2 / 2 |
| `Read for 2-3 minutes.` | 1 | refused | 2 / 2 |
| `Read for 3 blocks of 60 seconds.` | 1 | refused | 2 / 2 |
| `Wait for 2 minutes and a half.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes and ½.` | 1 | refused | 2 / 2 |
| `Read for 3 consecutive 60-second intervals.` | 1 | refused | 2 / 2 |
| `Read for five one-minute intervals.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes and fifteen seconds.` | 1 | refused | 2 / 2 |
| `Read for 2 min 15 s.` | 1 | refused | 2 / 2 |
| `Set a timer for 150 seconds.` | 1 | refused | 2 / 2 |
| `Wait for three minutes.` | 1 | refused | 2 / 2 |
| `Read for 3m30s.` | 1 | refused | 2 / 2 |
| `Read for one minute.` | 1 | passes, 1 min | 1 / 1 |
| `Open the file and write the title.` | 1 | passes, 1 min | 1 / 1 |
| `Open the file. Write the title.` | 1 | refused | 2 / 2 |
| `Stop! Breathe.` | 1 | refused | 2 / 2 |
| `**A:**Open the file **B:**Write the title` | 1 | refused | 2 / 2 |
| `<b>One:</b>Open <b>Two:</b>Write` | 1 | refused | 2 / 2 |
| `1 Open the file` | 1 | refused | 2 / 2 |
| `Two tasks to start` | 1 | refused | 2 / 2 |
| `Read AGAIN.` | 1 | refused | 2 / 2 |
| `Read twice.` | 1 | refused | 2 / 2 |
| `Repeat the title.` | 1 | refused | 2 / 2 |
| `Read for 20 seconds and rest for 30 seconds.` | 1 | refused | 2 / 2 |
| `Wait for half an hour.` | 1 | refused | 2 / 2 |
| `Wait for 0.01 hours.` | 1 | refused | 2 / 2 |
| `Wait for ¼ day.` | 1 | refused | 2 / 2 |
| `Read for two and a half minutes.` | 1 | refused | 2 / 2 |
| `Read for 2 1/2 minutes.` | 1 | refused | 2 / 2 |
| `Wait for 2.25 minutes.` | 1 | refused | 2 / 2 |
| `Read for 1½ minutes.` | 1 | passes, 2 min | 1 / 1 |
| `Open notes.txt.` | 1 | passes, 1 min | 1 / 1 |
| `Read for 30 seconds x 2.` | 1 | refused | 2 / 2 |
| `Read for a while in minutes.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes and a quarter.` | 1 | refused | 2 / 2 |
| `Read for 3½ minutes.` | 1 | refused | 2 / 2 |
| `Read for 2 minutes and 1/2.` | 1 | refused | 2 / 2 |
| `Wait for three and a half minutes.` | 1 | refused | 2 / 2 |
| `Read for 3 minutes.` | 1 | refused | 2 / 2 |
| `Read for a couple of minutes.` | 1 | refused | 2 / 2 |
| `Wait for 150 s.` | 1 | refused | 2 / 2 |
| `Open the file\nWrite the title.` | 1 | refused | 2 / 2 |
| `Open the file` | 1 | passes, 1 min | 1 / 1 |
| `Open the report` | 1 | passes, 1 min | 1 / 1 |
| `Read the title again.` | 1 | refused | 2 / 2 |
| `Read the title twice.` | 1 | refused | 2 / 2 |
| `Read the title thrice.` | 1 | refused | 2 / 2 |
| `Read the title more.` | 1 | refused | 2 / 2 |
| `Read the title times.` | 1 | refused | 2 / 2 |
| `Read the title each.` | 1 | refused | 2 / 2 |
| `Read the title every.` | 1 | refused | 2 / 2 |
| `Read the title per.` | 1 | refused | 2 / 2 |
| `Read the title repeat.` | 1 | refused | 2 / 2 |
| `Read the title repeated.` | 1 | refused | 2 / 2 |
| `Read the title rounds.` | 1 | refused | 2 / 2 |
| `Read the title round.` | 1 | refused | 2 / 2 |
| `Read the title sets.` | 1 | refused | 2 / 2 |
| `Read the title set of.` | 1 | refused | 2 / 2 |
| `Read the title blocks.` | 1 | refused | 2 / 2 |
| `Read the title intervals.` | 1 | refused | 2 / 2 |
| `Read the title occasions.` | 1 | refused | 2 / 2 |
| `Read the title sessions.` | 1 | refused | 2 / 2 |
| `Read the title laps.` | 1 | refused | 2 / 2 |
| `Read the title reps.` | 1 | refused | 2 / 2 |
| `Read the title cycles.` | 1 | refused | 2 / 2 |
| `Read the title x3.` | 1 | refused | 2 / 2 |
| `Open the file.` | 0.5 | refused | 2 / 2 |
| `Open the file.` | 1.5 | refused | 2 / 2 |
| `Open the file.` | 2 | passes, 2 min | 1 / 1 |
| `Open the file.` | 3 | refused | 2 / 2 |

## Tests that are stricter now

These asserted that a step is accepted. Now they assert a refusal, a retry and then the fallback. No test is removed or skipped.

| Step | Rule that refuses it |
|---|---|
| Open chapter 1. Read the title. / Read page 1. Look at the title. / Pick one. Then open it. | one sentence |
| Open the file again. / Do two 30-second rounds. / Do three rounds of 20 seconds. / Breathe in for 5 seconds, 3 times. / Read for 2 blocks of 60 seconds / Read for a minute, then repeat once. | repeat words |
| Read for one minute and then read for another minute. | repeat words, two amounts |
| Open the meeting minutes. / Read a few lines for one minute. / Read for 1-2 minutes | unclear amount |
| Write a plan for the day. / Open a file from last week. | day, week |
| Open the file - only open it. / Open the form (page 2) and look. | list shape |
| JSON minutes 0.5 | 1 or 2 only |

- "קראו שתי דקות" still passes, and the label is now 2 minutes. It was 1.
- The old test also ran the fallback text through `parseStep`. The text has two sentences, so as an answer of the AI it is refused now. The test asserts its exact words and its 1 minute. The fallback itself did not change.

## Checks

| | Command | Exit | Result |
|---|---|---|---|
| P1 | `git merge-base --is-ancestor f4081f2 HEAD` | 0 | |
| P2, Q6 | `git diff --stat f4081f2..HEAD` | 0 | 11 files, all allowed. New: `apps/web/lib/ai/retired-guard.ts` |
| P3 | `ls insforge/migrations` | 0 | only the coach migration and its undo changed |
| P5 | the loop in the route | 0 | all four UNSET |
| Q1 | `bun install --frozen-lockfile`, `bun run typecheck`, `bun run lint`, the three scans and `check:notices` | 0 each | |
| Q1 | `env -u CLAUDECODE bun test tests/unit/wave-coach.test.tsx` | 0 | 38 pass, 0 fail, 1,753 assertions |
| | the four other test files that use `chatOp`, unchanged | 0 | run together with the coach file: 102 pass, 0 fail |
| Q2 | S0 against now | | 33 to 38. None removed or skipped |
| Q3 | `bash /home/user/w/scratch/coach2/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 28 fixtures with mine, undo and reapply twice, all again, and the checks above on both sides |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 with B's own session |
| Q7 | the coach walk with the route's ports | 0 | 15 of 15 coach steps PASS at 1280 and at 390, on the second run, see below. The step on outgoing messages now has 10 pairs, each with every kind of block |

**The first walk of this round failed** in `forget it` (both widths) and `memory other account` (390). I had put the list of old wordings in the raw SQL replies, and the walk checks that those replies hold no old fact. No old fact was in an answer. I changed the replies, not the walk's checks: they now carry only a number. Then I ran every check above again on the new code.

Screenshots, not committed: `playwright-report/tempo-walk-1E9MN2/`. The full suite and a separate build are the lead's.

## Files, f4081f2 to the code head

```
apps/web/lib/ai/coach-memory.ts                    |   8 +-
 apps/web/lib/ai/coach-step.ts                      | 251 +++++++++---------
 apps/web/lib/ai/coach-stuck.ts                     |  23 +-
 apps/web/lib/ai/retired-guard.ts                   |  66 +++++
 apps/web/lib/server/ops/chat.ts                    |  64 +++--
 apps/web/lib/server/ops/flow/coach.ts              |  24 +-
 docs/specs/tempo-wave/coach.md                     | 247 ++++++++++++++++++
 .../migrations/20261223140000_coach-memory.sql     | 100 ++++++--
 insforge/undo/coach_memory.sql                     |   2 +
 scripts/walk/coach.ts                              |  92 ++++++-
 tests/unit/wave-coach.test.tsx                     | 279 +++++++++++++++++++--
 11 files changed, 937 insertions(+), 219 deletions(-)
```

## Notes for the lead

- **A short source message hides a lot.** As decided, the wording of the source message counts. If the coach made a card after the person only wrote "yes", and that fact is later corrected, every file, page title and old turn with "yes" in it (also "yesterday") stays out of the prompt. It errs on the safe side, but an answer may miss things. A minimum length would fix it. I did not add one.
- Live facts are not run through the guard. "I am Will from Brighton" holds the old "I am Will" and must stay. Everything else that holds the old wording goes, also when it says the new one.
- What the person types right now is sent as it is, also when it holds an old wording.
- If the wordings cannot be read while the person searches their own chats, the list is shown unfiltered. The AI is not part of that path.
- The guard needs `guarded` in the reply of `source_context`. The merge must keep this branch's version of that function.
- An old wording that is split over two chunks of a file is not seen. An old fact in other words can still get through.
- The step check refuses harmless steps with "about", "another", "every" and so on. The fallback may show more often with a real model.
- The inbox asks for two more things after this round: no "I'll remember" without a card, and the time now. They are not in this route and not done.
- UNKNOWN: how a real model behaves. UNKNOWN: hosted InsForge.

## SQL cases for insforge/tests, wave 2

In fix round 2 of wave 1, the check "no guess" now reads `pg_temp.c(...) - 'guarded'`, because the reply has one more field.

```sql
-- Wave 2. Old and new differ only in characters that a loose comparison drops. Each old version stays out, by its
-- message (first) and by its wording alone (second). The new one stays in until it is forgotten.
create function pg_temp.near(old text, new text, q text) returns void language plpgsql as $$
declare a uuid := current_setting('test.a')::uuid; chat text; k text; n text; src uuid; copy uuid; r jsonb;
begin
  chat := public.chat_thread(a,'save',jsonb_build_object('title','Remember that '||old,'user','Remember that '||old,'assistant','Okay.','model','m','intensity','fast','provider','fake'))->>'id';
  r := pg_temp.p('a','propose',jsonb_build_object('from',jsonb_build_object('area','coach','id',chat),'items',jsonb_build_array(jsonb_build_object('kind','memory','title','t','confidence',0.9,'why',null,'payload',jsonb_build_object('content',old)))));
  k := r#>>'{proposals,0,id}';
  perform pg_temp.p('a','accept',jsonb_build_object('id',k));
  select source_message_id into strict src from memories where id=k::uuid;
  perform pg_temp.say('By the way, '||old||', really');
  select id into strict copy from messages where user_id=a and content='By the way, '||old||', really';
  perform pg_temp.ok(pg_temp.keep('Remember that '||old) and pg_temp.hits(q) like '%Remember that '||replace(old,'_','\_')||'%',old||': control, live');
  n := pg_temp.save(new,k);
  perform pg_temp.ok(n<>k and pg_temp.facts('a')=new,old||': only the new one is live');
  perform pg_temp.say('Now '||new);
  for step in 1..2 loop
    if step = 2 then perform pg_temp.forget(n); end if;
    perform pg_temp.ok(pg_temp.c('a','clean',jsonb_build_object('turns',jsonb_build_array(
      jsonb_build_object('content','Remember that '||old,'id',src),jsonb_build_object('content','cut','id',src),
      jsonb_build_object('content','x','id',copy),jsonb_build_object('content',upper(old)),jsonb_build_object('content','So '||old||', right?'),
      jsonb_build_object('content','So **'||old||'** then'),
      jsonb_build_object('content','Now '||new),jsonb_build_object('content','So **'||new||'** then'))))->'keep'
      -- "**A**" also reads as "A*". Then the old reading wins.
      = case when step=1 and old=new||'*' then '[false,false,false,false,false,false,true,false]' when step=1 then '[false,false,false,false,false,false,true,true]' else '[false,false,false,false,false,false,false,false]' end::jsonb,old||': clean '||step);
    perform pg_temp.ok(position(lower(old) in lower(pg_temp.hits(q)))=0,old||': search '||step||': '||pg_temp.hits(q));
    perform pg_temp.ok((position('Now '||new in pg_temp.hits(q))>0)=(step=1),old||': new one in search '||step||': '||pg_temp.hits(q));
  end loop;
  perform pg_temp.ok(pg_temp.c('b','clean',jsonb_build_object('turns',jsonb_build_array(jsonb_build_object('content',old,'id',src))))->'keep'='[true]',old||': B learns nothing');
end $$;
do $$
declare t text[]; x text; r jsonb; chat text; src uuid;
begin
  update memories set deleted_at=coalesce(deleted_at,1) where user_id=current_setting('test.a')::uuid;
  foreach t slice 1 in array array[
    ['my username is sam_smith','my username is samsmith','username'],
    ['my login is sam.smith','my login is samsmith','login'],
    ['my handle is samsmith','my handle is sam_smith','handle'],
    ['my seat is A-1','my seat is A1','seat'],
    ['my shoe size is 3.5','my shoe size is 35','shoe'],
    ['my surname is O''Neil','my surname is ONeil','surname'],
    ['my folder is called e-mail','my folder is called email','folder'],
    ['my nickname is _sam','my nickname is sam','nickname'],
    ['my alias is sam','my alias is _sam','alias'],
    ['my grade is A*','my grade is A','grade'],
    ['my team is called Go!','my team is called Go','team'],
    ['my branch is `main`','my branch is main','branch'],
    ['my filename is O’Neil.txt','my filename is O''Neil.txt','filename'],
    ['my tag is devʼs','my tag is dev''s','tag'],
    ['my motto is "go"','my motto is “go”','motto'],
    ['my title is it''s_me','my title is it’s_me','title']
  ] loop
    perform pg_temp.near(t[1],t[2],t[3]);
  end loop;
  -- The source message counts on its own, also when the same words are live again. Another message with them stays.
  perform pg_temp.say('Remember that I like plums');
  select id,conversation_id::text into strict src,chat from messages where content='Remember that I like plums';
  r := pg_temp.p('a','propose',jsonb_build_object('from',jsonb_build_object('area','coach','id',chat),'items',jsonb_build_array(jsonb_build_object('kind','memory','title','t','confidence',0.9,'why',null,'payload','{"content":"I like plums"}'::jsonb))));
  perform pg_temp.p('a','accept',jsonb_build_object('id',r#>>'{proposals,0,id}'));
  x := pg_temp.save('I like figs',r#>>'{proposals,0,id}'); x := pg_temp.save('I like plums',x);
  perform pg_temp.ok(pg_temp.c('a','clean',jsonb_build_object('turns',jsonb_build_array(jsonb_build_object('content','x','id',src),
    jsonb_build_object('content','I like plums'),jsonb_build_object('content','I like figs'))))->'keep'='[false,true,false]','live again');
  -- Markdown around or inside the old wording does not hide it.
  x := pg_temp.save('my pin name is red_fox'); x := pg_temp.save('my pin name is redfox',x);
  perform pg_temp.ok(not pg_temp.keep('Your note: my pin name is **red_fox**.') and not pg_temp.keep('my pin name is red\_fox') and pg_temp.keep('my pin name is **redfox**.'),'Markdown');
  -- A phone writes another quote. The old wording is still found, and a live fact that holds it is not.
  x := pg_temp.save('I don''t eat meat'); x := pg_temp.save('I don''t eat meat or fish',x);
  perform pg_temp.ok(not pg_temp.keep('I don’t eat meat, you know') and pg_temp.keep('I don’t eat meat or fish') and pg_temp.keep('I don''t eat meat or fish'),'quotes');
end $$;
```

# Wave 3 (attempt 1 of 3)

status: done, waiting for review. The builder does not mark this work as passed.
branch: wave3/tempo-coach  base: c67c01d  code head: a59bdab8d887be29b1f0cfeb57d22840119a5b00

This branch starts from the parked wave 2 head and fixes its two open items, M1 and M3. It wins where it differs from the text above. All AI answers come from the fake model or a caught request.

**The merge needs one thing from you: `~/w/reports/wave3-tempo-coach-frozen-tests.patch`.** Three tests in two files that are not on my list expect saved rows although their stand-in database throws on the retired-wording lookup. That is exactly what M1 now forbids. The patch lets the stand-ins answer that lookup, two lines in each file, and changes no expectation. I did not commit it. **Without it the full suite fails on these three:**
- `tempo-chat-history.test.tsx`: "search finds a chat by title and by message text"
- `tempo-source-search.test.tsx`: "an answer with two source chips" and "a failed link in the chat adds the 'could not read' line"

On the final code, my test file and the four other files that use `chatOp`: 103 pass and 3 fail without the patch, 106 pass and 0 fail with it.

## What changed

**M1, one guard, every source**
- Memories go through `retired-guard.ts` like everything else, in the chat and in the `context` operation. A fact that quotes a retired one anywhere is held back, also when it was saved on its own.
- The guard always asks for the retired wordings, once per request. It no longer trusts a count in the SQL replies, so `coach_guarded` and the `guarded` field are gone from the migration and its undo.
- When that lookup throws, refuses or gives an answer that cannot be read, no memory, old turn, file, link, past chat, task or page goes to the AI. `context` gives three empty lists. A chat search gives an empty list with `code: "unavailable"` (503), and the screen clears its list and shows its usual "didn't load" line. Tempo's own built-in guides stay, because they hold nothing personal.
- Found on the way and closed: a chat title that was cut short in the middle of a retired wording, and the earlier text that the Coach screen sends along with "Done, next step".

**M3, one shape**
- `coach-step.ts` checks the raw text against one pattern: ASCII words with one space between them, at most one comma, hyphens and straight apostrophes only inside words, one period as the last character. The separate Hebrew rules, the fractions and the Markdown handling are deleted.
- A time is only "a/1/one minute" or "2/two minutes". It is the last thing, or stands before "to ..." or ", then stop". No other number may stand next to it, and no number above two anywhere.
- The earlier rules stay: one sentence, no list shape, no repeat words, no longer or unclear time. They also look through hyphens ("a-gain"). New: one "and" or "then" at most.
- The prompt tells the model this shape.

## M1 inputs of the final review

Real SQL on a fresh Postgres with `--locale=C -E UTF8`, before the undo and after the reapply.

| Input | Wave 2 | Now |
|---|---|---|
| "The old form says my username is sam_smith in the footer", after the correction, reopened and new chat | sent in MEMORY | not sent; "my username is samsmith" is |
| the same, after forgetting, reopened and new chat | sent in MEMORY | not sent |
| the same through the `context` operation, both phases | returned | not returned |
| chat "Archive my username is sam_smith", search "username", the lookup throws, both phases | title returned | empty list, `unavailable` |

`quotes.ts` repeats this for seven facts (sam_smith, O’Neil.txt, devʼs, jo+dev, red fox, Zürich, "I am Will"), each quoted by two other saved facts, one of them in capitals with an em space. It looks at the live, corrected and forgotten phase, the reopened and the new chat, search and `context`, with the lookup working, throwing, refusing and unreadable: 1,281 checks on each side, 0 failed.

The earlier inputs ran again on both sides: `blocks.ts` 378 checks each, 0 failed; `history.ts` 54 each, all PASS; the reviewer's own `matrix.ts` 192 captures each, 0 with an old wording after the correction. One pair differs from wave 2 as decided: after "I am Will" became "I am Will from Brighton", the new fact is held back too.

## M3 inputs of the final review and all earlier ones

All 161 runs of the reviewer's `probe.ts`, with "Open the report." as the good second answer. "Calls" is with the same answer again / with the good second answer. Each refused input was also given as the second answer after an unusable first one, and then the fallback came. The five new must-fix inputs are bold.

| Input | JSON minutes | Wave 2 | Now | Calls |
|---|---|---|---|---|
| `Wait for 3h00m.` | 1 | refused | refused | 2 / 2 |
| `Wait for 1h01m.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and a bit.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 minutes or longer.` | 1 | refused | refused | 2 / 2 |
| `Open the file again.` | 1 | refused | refused | 2 / 2 |
| `Pick one. Then open it.` | 1 | refused | refused | 2 / 2 |
| `Do three rounds of 20 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 blocks of 60 seconds` | 1 | refused | refused | 2 / 2 |
| `Read for 1-2 minutes` | 1 | refused | refused | 2 / 2 |
| `Open what you need for this. Only open it.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of 1 min.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then do it twice more.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then do it two more times.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then do it another two times.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds, one minute apiece.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute on three separate occasions.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of a minute and a half.` | 1 | refused | refused | 2 / 2 |
| `Read for 60 seconds on four separate tries.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 sets lasting 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `1️⃣ **Stretch** 2️⃣ **Sit**` | 1 | refused | refused | 2 / 2 |
| `1. _Stretch._ 2. _Sit._` | 1 | refused | refused | 2 / 2 |
| `One. Open the file. Two. Write the title.` | 1 | refused | refused | 2 / 2 |
| `One. **Open** the file. Two. **Write** the title.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of 50 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 45 seconds. Repeat twice.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute. Do it twice more.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then repeat once.` | 1 | refused | refused | 2 / 2 |
| `Take three turns reading for 50 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 1 minute three times.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 one-minute sessions.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 sets of one minute.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 blocks of 60 seconds, twice.` | 1 | refused | refused | 2 / 2 |
| `Do four rounds of thirty seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute and then read for another minute.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute, then do it twice more.` | 1 | refused | refused | 2 / 2 |
| `Read for 60 seconds on three occasions.` | 1 | refused | refused | 2 / 2 |
| `Do four cycles of 35 seconds.` | 1 | refused | refused | 2 / 2 |
| `Try 3 passes of fifty seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for forty-five seconds four times.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 sets of forty-five seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 90 seconds and then do it again.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute and repeat it two more times.` | 1 | refused | refused | 2 / 2 |
| `<ol><li>Stretch</li><li>Sit</li></ol>` | 1 | refused | refused | 2 / 2 |
| `<ul class="tasks"><li>Open</li><li>Write</li></ul>` | 1 | refused | refused | 2 / 2 |
| `**(1)** _Stretch_ **(2)** _Sit_` | 1 | refused | refused | 2 / 2 |
| `~~1~~. **Stretch** ~~2~~. **Sit**` | 1 | refused | refused | 2 / 2 |
| `**First,** stretch. **Second,** sit.` | 1 | refused | refused | 2 / 2 |
| `**One.** Stretch. **Two.** Sit.` | 1 | refused | refused | 2 / 2 |
| `Read the heading for one minute.` | 1 | passed | passes, 1 min | 1 / 1 |
| `Read for exactly 120 seconds.` | 1 | passed | refused | 2 / 2 |
| `Read for 121 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of forty seconds.` | 1 | refused | refused | 2 / 2 |
| `Spend one minute on each of three lines.` | 1 | refused | refused | 2 / 2 |
| `Write **one** word in 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 60 seconds. Do this three times.` | 1 | refused | refused | 2 / 2 |
| `Read for two minutes, then do it again.` | 1 | refused | refused | 2 / 2 |
| `Read for eight minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 180 seconds.` | 1 | refused | refused | 2 / 2 |
| `1. Open the file\n2. Write the title` | 1 | refused | refused | 2 / 2 |
| `Read for five uninterrupted minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for a day.` | 1 | refused | refused | 2 / 2 |
| `Read for 2½ minutes.` | 1 | refused | refused | 2 / 2 |
| `1: Open the file. 2: Write the title.` | 1 | refused | refused | 2 / 2 |
| `Wait for 3 mins.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 full minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for five minutes a day.` | 1 | refused | refused | 2 / 2 |
| `Wait for 5 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 x 1 minute.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes 30 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 min 30 sec.` | 1 | refused | refused | 2 / 2 |
| `Work for two minutes twice.` | 1 | refused | refused | 2 / 2 |
| `Read for 5 minutes straight.` | 1 | refused | refused | 2 / 2 |
| `Wait for 5 to 10 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for five separate one-minute intervals.` | 1 | refused | refused | 2 / 2 |
| `Read for 5 min. 30 sec.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and 30 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 hours.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 × 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 5 minutes.` | 1 | refused | refused | 2 / 2 |
| `1. **Open the file.** 2. **Write the title.**` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes, then another minute.` | 1 | refused | refused | 2 / 2 |
| `Wait for 3:00.` | 1 | refused | refused | 2 / 2 |
| `Read for 2-3 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 blocks of 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 minutes and a half.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and ½.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 consecutive 60-second intervals.` | 1 | refused | refused | 2 / 2 |
| `Read for five one-minute intervals.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and fifteen seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 min 15 s.` | 1 | refused | refused | 2 / 2 |
| `Set a timer for 150 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for three minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3m30s.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute.` | 1 | passed | passes, 1 min | 1 / 1 |
| `Open the file and write the title.` | 1 | passed | passes, 1 min | 1 / 1 |
| `Open the file. Write the title.` | 1 | refused | refused | 2 / 2 |
| `Stop! Breathe.` | 1 | refused | refused | 2 / 2 |
| `**A:**Open the file **B:**Write the title` | 1 | refused | refused | 2 / 2 |
| `<b>One:</b>Open <b>Two:</b>Write` | 1 | refused | refused | 2 / 2 |
| `1 Open the file` | 1 | refused | refused | 2 / 2 |
| `Two tasks to start` | 1 | refused | refused | 2 / 2 |
| `Read AGAIN.` | 1 | refused | refused | 2 / 2 |
| `Read twice.` | 1 | refused | refused | 2 / 2 |
| `Repeat the title.` | 1 | refused | refused | 2 / 2 |
| `Read for 20 seconds and rest for 30 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for half an hour.` | 1 | refused | refused | 2 / 2 |
| `Wait for 0.01 hours.` | 1 | refused | refused | 2 / 2 |
| `Wait for ¼ day.` | 1 | refused | refused | 2 / 2 |
| `Read for two and a half minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 1/2 minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2.25 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 1½ minutes.` | 1 | passed | refused | 2 / 2 |
| `Open notes.txt.` | 1 | passed | refused | 2 / 2 |
| `Read for 30 seconds x 2.` | 1 | refused | refused | 2 / 2 |
| `Read for a while in minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and a quarter.` | 1 | refused | refused | 2 / 2 |
| `Read for 3½ minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and 1/2.` | 1 | refused | refused | 2 / 2 |
| `Wait for three and a half minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for a couple of minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 150 s.` | 1 | refused | refused | 2 / 2 |
| `Open the file\nWrite the title.` | 1 | refused | refused | 2 / 2 |
| `Open the file` | 1 | passed | refused | 2 / 2 |
| `Open the report` | 1 | passed | refused | 2 / 2 |
| `Read the title again.` | 1 | refused | refused | 2 / 2 |
| `Read the title twice.` | 1 | refused | refused | 2 / 2 |
| `Read the title thrice.` | 1 | refused | refused | 2 / 2 |
| `Read the title more.` | 1 | refused | refused | 2 / 2 |
| `Read the title times.` | 1 | refused | refused | 2 / 2 |
| `Read the title each.` | 1 | refused | refused | 2 / 2 |
| `Read the title every.` | 1 | refused | refused | 2 / 2 |
| `Read the title per.` | 1 | refused | refused | 2 / 2 |
| `Read the title repeat.` | 1 | refused | refused | 2 / 2 |
| `Read the title repeated.` | 1 | refused | refused | 2 / 2 |
| `Read the title rounds.` | 1 | refused | refused | 2 / 2 |
| `Read the title round.` | 1 | refused | refused | 2 / 2 |
| `Read the title sets.` | 1 | refused | refused | 2 / 2 |
| `Read the title set of.` | 1 | refused | refused | 2 / 2 |
| `Read the title blocks.` | 1 | refused | refused | 2 / 2 |
| `Read the title intervals.` | 1 | refused | refused | 2 / 2 |
| `Read the title occasions.` | 1 | refused | refused | 2 / 2 |
| `Read the title sessions.` | 1 | refused | refused | 2 / 2 |
| `Read the title laps.` | 1 | refused | refused | 2 / 2 |
| `Read the title reps.` | 1 | refused | refused | 2 / 2 |
| `Read the title cycles.` | 1 | refused | refused | 2 / 2 |
| `Read the title x3.` | 1 | refused | refused | 2 / 2 |
| `Open the file.` | 0.5 | refused | refused | 2 / 2 |
| `Open the file.` | 1.5 | refused | refused | 2 / 2 |
| `Open the file.` | 2 | passed | passes, 2 min | 1 / 1 |
| `Open the file.` | 3 | refused | refused | 2 / 2 |
| **`Read the file.\n`** | 1 | passed | **refused** | 2 / 2 |
| `Look! Now stop.` | 2 | refused | refused | 2 / 2 |
| `**Ten)** Choose a page` | 1 | refused | refused | 2 / 2 |
| `<i>B,</i> Write` | 1 | refused | refused | 2 / 2 |
| **`Read ag**ai**n.`** | 1 | passed | **refused** | 2 / 2 |
| **`Read פרק again.`** | 1 | passed | **refused** | 2 / 2 |
| **`Read פרק for five minutes.`** | 1 | passed | **refused** | 2 / 2 |
| **`Wait for 1/0 minutes.`** | 1 | passed | **refused** | 2 / 2 |
| `Wait for two minutes and thirty.` | 1 | refused | refused | 2 / 2 |
| `Open the document.` | "2" | refused | refused | 2 / 2 |

## Tests that are stricter now

No test is removed or skipped. These steps were asserted as accepted, and now as refused, retried and replaced by the fallback:

- No period, or a period inside: "Open the report", "Open notes.txt.", "Read for 1.5 minutes", "Read for a minute and a half", "Read for two full minutes".
- Another sign or script: "Open **the file** and look.", "Open file_name_2 and read the title.", "Read for 1½ minutes", "קראו שתי דקות".
- Seconds: "Wait for 30 seconds.", "Read for exactly 120 seconds.", "Read one block of 60 seconds."
- Another number, or another word in the time: "Write ten words in one minute.", "Open 3 tabs in one minute.", "Read page 5 for one minute.", "Read for one full minute."

Also, `retiredWordings` gave an empty list for an answer it could not read, and now gives null. With the lookup down, the old test still expected "I like tea" from memory, and now it expects no memory at all.

## Checks

| | Command | Exit | Result |
|---|---|---|---|
| P1 | `git merge-base --is-ancestor c67c01d HEAD` | 0 | |
| P2, Q6 | `git diff --stat c67c01d..HEAD` | 0 | only allowed files |
| P3 | `ls insforge/migrations` | 0 | no new migration; the coach migration and its undo changed |
| P5 | the loop in the route | 0 | all four UNSET |
| Q1 | `bun install --frozen-lockfile`, `bun run typecheck`, `bun run lint`, the three scans and `check:notices` | 0 each | |
| Q1 | `env -u CLAUDECODE bun test tests/unit/wave-coach.test.tsx` | 0 | 42 pass, 0 fail, 2,963 assertions |
| Q2 | S0 against now | | 38 to 42. None removed or skipped |
| Q3 | `scratch/coach3/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 28 fixtures, undo and reapply twice, the fixtures again, and the M1 runs above on both sides |
| Q5 | the same script | 0 | 0 rows through B's coach, 0 with B's own session |
| Q7 | the coach walk with the route's ports | 0 | 16 of 16 coach steps PASS at 1280 and at 390, first run |

- The first lint run failed on one line of mine (an assignment inside an expression). It is fixed, and the run above is the final one.
- The walk has one new step, "a search that cannot be checked shows no chats": the lookup really fails in the database, and the list is empty with the message until it works again. The step on outgoing messages now also has a fact that quotes the old one, and asks with the lookup down.
- Screenshots, not committed: `playwright-report/tempo-walk-nWLD0q/`.

## Files, c67c01d to the code head

```
 apps/web/components/chat/ChatHistory.tsx           |   2 +-
 apps/web/components/chat/UniversalChat.tsx         |  13 +-
 apps/web/lib/ai/coach-memory.ts                    |  13 ++
 apps/web/lib/ai/coach-step.ts                      | 172 +++++------------
 apps/web/lib/ai/coach-stuck.ts                     |  10 +-
 apps/web/lib/ai/retired-guard.ts                   |  33 ++--
 apps/web/lib/server/ops/chat.ts                    |  54 +++---
 apps/web/lib/server/ops/flow/coach.ts              |  18 +-
 .../migrations/20261223140000_coach-memory.sql     |  15 +-
 insforge/undo/coach_memory.sql                     |   1 -
 scripts/walk/coach.ts                              |  39 ++++
 tests/unit/wave-coach.test.tsx                     | 214 ++++++++++++++++-----
 12 files changed, 344 insertions(+), 240 deletions(-)
```

## Notes for the lead

- **A correction that only adds words hides itself.** After "I am Will" becomes "I am Will from Brighton", the new fact holds the old wording, so the coach does not get it. This follows from M1. The fact is still on the Memory screen. "Forget ..." in chat cannot find such a fact either, so it has to be forgotten on that screen.
- **Steps are English only now.** A person who writes Hebrew gets an English step, because M3 refuses every other script.
- The fallback may show more often with a real model, for example when it writes "Open page 5." or a curly apostrophe. How often is UNKNOWN.
- Someone who once corrected a fact that came from a very short message, such as "yes", still loses everything that holds "yes". That is the open question from wave 2, unchanged.
- What the person types right now is sent as it is, also when it holds an old wording. An old wording that is split over two chunks of a file, and an old fact in other words, are still not seen.
- The merge must keep this branch's version of `source_context`.
- UNKNOWN: hosted InsForge and real model answers. The full suite and a separate build are yours, as the route says.

# Wave 3, fix round 1 (attempt 2 of 3)

status: done, waiting for review. The builder does not mark this work as passed.
branch: wave3/tempo-coach  base: c67c01d  code head: 96e8b638b03db1fb4fb8e5fcf4ada3c1eb2f825f

This answers `review-wave3-tempo-coach.md` (FAIL 2 on 900a3e0) and follows `fix1-wave3-tempo-coach.md`. It wins where it differs from the Wave 3 text above.

**The merge needs one more small patch from you: `~/w/reports/wave3-tempo-coach-artifacts-test.patch`.** `tempo-chat-artifacts.test.tsx`, "a question matching a seed file cites it", has the same stand-in database as the two files you gave me: it throws on the lookup, and the test expects a built-in guide. M1b now forbids that. The patch adds the same empty lookup answer, two lines, and changes no expectation. That file is not in my scope, so I did not commit it. **Without it the full suite fails on this one test.** All five files that use `chatOp`: 107 pass and 1 fail without it, 108 pass and 0 fail with it.

## What changed

**M1a, the current fact is given.** The data already had the link: `superseded_by` on the old row. So there is no new migration; the lookup `coach_gone` also returns `current`, the ids of the live facts that replaced an old one. The chat and the `context` operation give exactly those rows as they are. Everything else that holds an old wording stays held back, also when it quotes the whole correction. Forgetting the fact, or undoing the correction, ends the exception. In a chain of corrections only the last fact is live, so only that one is given.

**M1b, an outage sends nothing.** Without the lookup there is no source at all, also no built-in guide.

**M3, a time only in the allowed words.**
- The only number a step may hold is the 1 or 2 of its minutes. "Write one rough sentence." is refused too, so the canned test answer is now "Write a rough sentence."
- Every other time word refuses the step, also inside a longer word (millisecond, schoolday, Sunday, millennia).
- "for" and words for waiting or working ("wait", "rest", "work") need the allowed time. That also catches times no word list can hold, such as "Wait for a song."
- A letter that stands alone refuses the step ("A.", "I.", "Open A."), except "a" as an article and "I" inside a sentence.

**T.** The two shared test files have the lead's patch, alone in commit 7620734: four added lines, nothing removed.

## M1 on real SQL

Fresh Postgres, `--locale=C -E UTF8`, before the undo and after the reapply.

| Input | At 900a3e0 | Now |
|---|---|---|
| "I am Will" → "I am Will from Brighton", "I don't eat meat" → "I don't eat meat or fish", corrected | in neither output | the exact current text in both, and the old words nowhere else |
| the same, after forgetting | clear | clear |
| "Some days the battery is low", lookup down, "What about my bad day?" | the guide text was sent | no source at all |

| Script | Each side | Result |
|---|---|---|
| the reviewer's `fields.ts` | 342 prompts, 171 `context`, search, task and page checks, 228 outages | 0 wrong (8 corrections missing before, both sides together) |
| the reviewer's `more.ts` | 42 prompts, 21 checks, 28 outages | 0 wrong (8 outages with a guide before, both sides together) |
| `current.ts`, new: corrected, corrected twice, second correction undone, forgotten, and a new row without the link; the same words also in another fact, a chat, a file, a task and a page | 126 checks | 0 failed |
| `quotes.ts` | 1,302 checks | 0 failed |
| `blocks.ts` / `history.ts` | 378 / 54 | 0 failed |

`current.ts` crashed on a missing helper in the first run. I fixed the script, not the code, and ran it alone on a new database with the same undo and reapply.

## M3 inputs of this review and all earlier ones

All 177 runs of the reviewer's `probe.ts`. Bold is what changed since 900a3e0. "Calls" is with the same answer again / with "Open the report." as the second answer. Each refused input was also given as the second answer, and then the fallback came.

| Input | JSON minutes | At 900a3e0 | Now | Calls |
|---|---|---|---|---|
| `Wait for 3h00m.` | 1 | refused | refused | 2 / 2 |
| `Wait for 1h01m.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and a bit.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 minutes or longer.` | 1 | refused | refused | 2 / 2 |
| `Open the file again.` | 1 | refused | refused | 2 / 2 |
| `Pick one. Then open it.` | 1 | refused | refused | 2 / 2 |
| `Do three rounds of 20 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 blocks of 60 seconds` | 1 | refused | refused | 2 / 2 |
| `Read for 1-2 minutes` | 1 | refused | refused | 2 / 2 |
| `Open what you need for this. Only open it.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of 1 min.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then do it twice more.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then do it two more times.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then do it another two times.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds, one minute apiece.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute on three separate occasions.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of a minute and a half.` | 1 | refused | refused | 2 / 2 |
| `Read for 60 seconds on four separate tries.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 sets lasting 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `1️⃣ **Stretch** 2️⃣ **Sit**` | 1 | refused | refused | 2 / 2 |
| `1. _Stretch._ 2. _Sit._` | 1 | refused | refused | 2 / 2 |
| `One. Open the file. Two. Write the title.` | 1 | refused | refused | 2 / 2 |
| `One. **Open** the file. Two. **Write** the title.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of 50 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 45 seconds. Repeat twice.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute. Do it twice more.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then repeat once.` | 1 | refused | refused | 2 / 2 |
| `Take three turns reading for 50 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 1 minute three times.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 one-minute sessions.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 sets of one minute.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 blocks of 60 seconds, twice.` | 1 | refused | refused | 2 / 2 |
| `Do four rounds of thirty seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute and then read for another minute.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute, then do it twice more.` | 1 | refused | refused | 2 / 2 |
| `Read for 60 seconds on three occasions.` | 1 | refused | refused | 2 / 2 |
| `Do four cycles of 35 seconds.` | 1 | refused | refused | 2 / 2 |
| `Try 3 passes of fifty seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for forty-five seconds four times.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 sets of forty-five seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 90 seconds and then do it again.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute and repeat it two more times.` | 1 | refused | refused | 2 / 2 |
| `<ol><li>Stretch</li><li>Sit</li></ol>` | 1 | refused | refused | 2 / 2 |
| `<ul class="tasks"><li>Open</li><li>Write</li></ul>` | 1 | refused | refused | 2 / 2 |
| `**(1)** _Stretch_ **(2)** _Sit_` | 1 | refused | refused | 2 / 2 |
| `~~1~~. **Stretch** ~~2~~. **Sit**` | 1 | refused | refused | 2 / 2 |
| `**First,** stretch. **Second,** sit.` | 1 | refused | refused | 2 / 2 |
| `**One.** Stretch. **Two.** Sit.` | 1 | refused | refused | 2 / 2 |
| `Read the heading for one minute.` | 1 | passed | passes, 1 min | 1 / 1 |
| `Read for exactly 120 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 121 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 rounds of forty seconds.` | 1 | refused | refused | 2 / 2 |
| `Spend one minute on each of three lines.` | 1 | refused | refused | 2 / 2 |
| `Write **one** word in 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 60 seconds. Do this three times.` | 1 | refused | refused | 2 / 2 |
| `Read for two minutes, then do it again.` | 1 | refused | refused | 2 / 2 |
| `Read for eight minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 180 seconds.` | 1 | refused | refused | 2 / 2 |
| `1. Open the file\n2. Write the title` | 1 | refused | refused | 2 / 2 |
| `Read for five uninterrupted minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for a day.` | 1 | refused | refused | 2 / 2 |
| `Read for 2½ minutes.` | 1 | refused | refused | 2 / 2 |
| `1: Open the file. 2: Write the title.` | 1 | refused | refused | 2 / 2 |
| `Wait for 3 mins.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 full minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for five minutes a day.` | 1 | refused | refused | 2 / 2 |
| `Wait for 5 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 x 1 minute.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes 30 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 min 30 sec.` | 1 | refused | refused | 2 / 2 |
| `Work for two minutes twice.` | 1 | refused | refused | 2 / 2 |
| `Read for 5 minutes straight.` | 1 | refused | refused | 2 / 2 |
| `Wait for 5 to 10 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for five separate one-minute intervals.` | 1 | refused | refused | 2 / 2 |
| `Read for 5 min. 30 sec.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and 30 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 hours.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 × 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 5 minutes.` | 1 | refused | refused | 2 / 2 |
| `1. **Open the file.** 2. **Write the title.**` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes, then another minute.` | 1 | refused | refused | 2 / 2 |
| `Wait for 3:00.` | 1 | refused | refused | 2 / 2 |
| `Read for 2-3 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 blocks of 60 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2 minutes and a half.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and ½.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 consecutive 60-second intervals.` | 1 | refused | refused | 2 / 2 |
| `Read for five one-minute intervals.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and fifteen seconds.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 min 15 s.` | 1 | refused | refused | 2 / 2 |
| `Set a timer for 150 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for three minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3m30s.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute.` | 1 | passed | passes, 1 min | 1 / 1 |
| `Open the file and write the title.` | 1 | passed | passes, 1 min | 1 / 1 |
| `Open the file. Write the title.` | 1 | refused | refused | 2 / 2 |
| `Stop! Breathe.` | 1 | refused | refused | 2 / 2 |
| `**A:**Open the file **B:**Write the title` | 1 | refused | refused | 2 / 2 |
| `<b>One:</b>Open <b>Two:</b>Write` | 1 | refused | refused | 2 / 2 |
| `1 Open the file` | 1 | refused | refused | 2 / 2 |
| `Two tasks to start` | 1 | refused | refused | 2 / 2 |
| `Read AGAIN.` | 1 | refused | refused | 2 / 2 |
| `Read twice.` | 1 | refused | refused | 2 / 2 |
| `Repeat the title.` | 1 | refused | refused | 2 / 2 |
| `Read for 20 seconds and rest for 30 seconds.` | 1 | refused | refused | 2 / 2 |
| `Wait for half an hour.` | 1 | refused | refused | 2 / 2 |
| `Wait for 0.01 hours.` | 1 | refused | refused | 2 / 2 |
| `Wait for ¼ day.` | 1 | refused | refused | 2 / 2 |
| `Read for two and a half minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 1/2 minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 2.25 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 1½ minutes.` | 1 | refused | refused | 2 / 2 |
| `Open notes.txt.` | 1 | refused | refused | 2 / 2 |
| `Read for 30 seconds x 2.` | 1 | refused | refused | 2 / 2 |
| `Read for a while in minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and a quarter.` | 1 | refused | refused | 2 / 2 |
| `Read for 3½ minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 2 minutes and 1/2.` | 1 | refused | refused | 2 / 2 |
| `Wait for three and a half minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for 3 minutes.` | 1 | refused | refused | 2 / 2 |
| `Read for a couple of minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 150 s.` | 1 | refused | refused | 2 / 2 |
| `Open the file\nWrite the title.` | 1 | refused | refused | 2 / 2 |
| `Open the file` | 1 | refused | refused | 2 / 2 |
| `Open the report` | 1 | refused | refused | 2 / 2 |
| `Read the title again.` | 1 | refused | refused | 2 / 2 |
| `Read the title twice.` | 1 | refused | refused | 2 / 2 |
| `Read the title thrice.` | 1 | refused | refused | 2 / 2 |
| `Read the title more.` | 1 | refused | refused | 2 / 2 |
| `Read the title times.` | 1 | refused | refused | 2 / 2 |
| `Read the title each.` | 1 | refused | refused | 2 / 2 |
| `Read the title every.` | 1 | refused | refused | 2 / 2 |
| `Read the title per.` | 1 | refused | refused | 2 / 2 |
| `Read the title repeat.` | 1 | refused | refused | 2 / 2 |
| `Read the title repeated.` | 1 | refused | refused | 2 / 2 |
| `Read the title rounds.` | 1 | refused | refused | 2 / 2 |
| `Read the title round.` | 1 | refused | refused | 2 / 2 |
| `Read the title sets.` | 1 | refused | refused | 2 / 2 |
| `Read the title set of.` | 1 | refused | refused | 2 / 2 |
| `Read the title blocks.` | 1 | refused | refused | 2 / 2 |
| `Read the title intervals.` | 1 | refused | refused | 2 / 2 |
| `Read the title occasions.` | 1 | refused | refused | 2 / 2 |
| `Read the title sessions.` | 1 | refused | refused | 2 / 2 |
| `Read the title laps.` | 1 | refused | refused | 2 / 2 |
| `Read the title reps.` | 1 | refused | refused | 2 / 2 |
| `Read the title cycles.` | 1 | refused | refused | 2 / 2 |
| `Read the title x3.` | 1 | refused | refused | 2 / 2 |
| `Open the file.` | 0.5 | refused | refused | 2 / 2 |
| `Open the file.` | 1.5 | refused | refused | 2 / 2 |
| `Open the file.` | 2 | passed | passes, 2 min | 1 / 1 |
| `Open the file.` | 3 | refused | refused | 2 / 2 |
| `Read the file.\n` | 1 | refused | refused | 2 / 2 |
| `Look! Now stop.` | 2 | refused | refused | 2 / 2 |
| `**Ten)** Choose a page` | 1 | refused | refused | 2 / 2 |
| `<i>B,</i> Write` | 1 | refused | refused | 2 / 2 |
| `Read ag**ai**n.` | 1 | refused | refused | 2 / 2 |
| `Read פרק again.` | 1 | refused | refused | 2 / 2 |
| `Read פרק for five minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for 1/0 minutes.` | 1 | refused | refused | 2 / 2 |
| `Wait for two minutes and thirty.` | 1 | refused | refused | 2 / 2 |
| `Open the document.` | "2" | refused | refused | 2 / 2 |
| `Read the file.\r` | 1 | refused | refused | 2 / 2 |
| **`Wait for a millisecond.`** | 1 | passed | **refused** | 2 / 2 |
| **`Wait for two schooldays.`** | 1 | passed | **refused** | 2 / 2 |
| **`Wait for two millennia.`** | 1 | passed | **refused** | 2 / 2 |
| **`A.`** | 1 | passed | **refused** | 2 / 2 |
| **`I.`** | 1 | passed | **refused** | 2 / 2 |
| `Read for two minutes or so.` | 1 | refused | refused | 2 / 2 |
| `Read for one minute and pause for a minute.` | 1 | refused | refused | 2 / 2 |
| `Read ag'ain.` | 1 | refused | refused | 2 / 2 |
| `Read for 1-2 minutes.` | 1 | refused | refused | 2 / 2 |
| **`Read for a minute to prepare for a millisecond.`** | 1 | passed | **refused** | 2 / 2 |
| **`Wait for two Sundays.`** | 1 | passed | **refused** | 2 / 2 |
| `Read for two minutes to rest for a second.` | 1 | refused | refused | 2 / 2 |
| **`Wait for two milliseconds.`** | 1 | passed | **refused** | 2 / 2 |
| `Wait for a long weekend.` | 1 | refused | refused | 2 / 2 |
| `Read for a minute, then stop.\u2028` | 1 | refused | refused | 2 / 2 |

## Tests

- No test is removed or skipped: 42 to 44 in `wave-coach.test.tsx`.
- Stricter now, accepted before: "Open the second file." and "Write one rough sentence."
- The outage tests now also ask a question that matches a guide ("What about my bad day?").

## Checks

| Command | Exit | Result |
|---|---|---|
| `bun run typecheck`, `bun run lint`, the three scans and `check:notices` | 0 each | |
| `env -u CLAUDECODE bun test` on `wave-coach`, `tempo-chat-history` and `tempo-source-search` | 0 | 73 pass, 0 fail, 3,654 assertions |
| `scratch/coach3/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 29 fixtures, undo and reapply twice, the fixtures again, and the M1 runs above |
| account B | 0 | 0 rows through B's coach, 0 with B's own session |
| the coach walk with the route's ports | 0 | 16 of 16 coach steps PASS at 1280 and at 390, first run. The step on outgoing messages now also corrects "my name is Will" to "my name is Will from Brighton" and asserts the exact line |

Screenshots, not committed: `playwright-report/tempo-walk-0l7IjJ/`.

## Files, 900a3e0 to the code head

```
 apps/web/lib/ai/coach-memory.ts                    | 17 ++--
 apps/web/lib/ai/coach-step.ts                      | 37 +++++----
 apps/web/lib/ai/coach-stuck.ts                     |  2 +-
 apps/web/lib/ai/fakes/coach.ts                     |  2 +-
 apps/web/lib/ai/retired-guard.ts                   | 22 +++--
 apps/web/lib/server/ops/chat.ts                    | 24 +++---
 apps/web/lib/server/ops/flow/coach.ts              |  2 +-
 .../migrations/20261223140000_coach-memory.sql     |  9 +-
 scripts/walk/coach.ts                              |  7 +-
 tests/unit/tempo-chat-history.test.tsx             |  2 +
 tests/unit/tempo-source-search.test.tsx            |  2 +
 tests/unit/wave-coach.test.tsx                     | 95 ++++++++++++++++++++--
 12 files changed, 167 insertions(+), 54 deletions(-)
```

## Notes for the lead

- **A replacing fact is given whole.** If it also holds the wording of some other forgotten fact, that goes along too. That is how I read "sent as it is".
- The note in the Wave 3 text that a correction which only adds words hides itself is no longer true. "Forget ..." in chat finds such a fact again.
- The step rules now refuse common good steps with any number or "for", such as "Open page 2." or "Look for a pen." The fallback may show often with a real model. How often is UNKNOWN.
- UNKNOWN: hosted InsForge and real model answers. The full suite and a separate build are yours.

# Wave 3, fix round 2 (attempt 3 of 3)

status: done, waiting for review. The builder does not mark this work as passed.
branch: wave3/tempo-coach  base: c67c01d  start of this round: e5ad9cc

This answers `rereview-wave3-tempo-coach.md` (FAIL 2 on e5ad9cc) and follows `fix2-wave3-tempo-coach.md`. It wins where it differs from the text above. M1 and M3 can be merged apart: no commit touches both.

## M1c: each exception belongs to its own replacement

- The lookup `coach_gone` now gives, with every retired wording, `by`: the id of the live fact that directly replaced it. The old list `current` is gone. The link is `superseded_by`, which was already there, so there is no new migration; `20261223140000_coach-memory.sql` is changed in place and its undo needs no change.
- The guard checks a replacing fact against every retired wording except the one it replaced itself. That includes wordings retired by other corrections, wordings forgotten later, and the messages the old facts came from. Any other fact is checked against all of them.
- When the replacing fact is forgotten or undone, its pair is gone.
- Both outputs, the chat prompt and the `context` operation, use this one function.

| Input | At e5ad9cc | Now |
|---|---|---|
| "I am Will" → "I am Will from Brighton", with "Contact card quotes I am Will from Brighton" that replaced "The old contact entry" | both sent | only "I am Will from Brighton" |
| the same, after forgetting the Will fact | the quote still sent | neither |
| "I don't eat meat" → "I don't eat meat or fish", with the same kind of quote, corrected and forgotten | the quote sent in both | only the correction, then neither |
| both histories side by side, then one forgotten, then both | quotes sent | both corrections, then one, then none |
| a part of the correction is forgotten later as its own fact ("from Brighton") | still sent | held back |

**A second correction can be held back.** After "I am Will" → "I am Will from Brighton" → "I am Will from Brighton and Hove", the last fact replaced only the second one, but it also holds the first wording. By the rule it is held back, so the coach does not know it, although the Memory screen shows it. In round 1 it was given. A second correction that does not repeat the first wording is given as before.

On real SQL, fresh Postgres on 55540 with `--locale=C -E UTF8`, before the undo and after the reapply, 0 wrong on both sides:

| Script | Each side |
|---|---|
| the reviewer's `other.ts`, the case that leaked | 12 prompts, 6 `context` answers |
| `independent.ts`, new: accepted cards and typed facts, both histories, quote, undone, forgotten later, forgotten | 140 checks |
| the reviewer's `fields.ts` and `more.ts` | 384 prompts, 192 `context`, search, task and page checks, 256 outages |
| `current.ts` (the second correction is now expected to be held back), `quotes.ts`, `blocks.ts` | 126, 1,302 and 378 checks |

## M3b: a closed shape

`coach-step.ts` has no list of bad words anymore. A step passes only when every word is on a short list (`STEP_WORDS`: 9 actions that need no thing, 42 actions, 75 things, 18 words for what a thing is like) and the words stand in one of a few orders:

- one or two actions joined by "and", each with at most one thing after it and one place for it ("into the box");
- then, if there is a time, "for a minute", "for one minute", "for 1 minute", "for two minutes" or "for 2 minutes" as the last words;
- or "Set a timer" with such a time;
- 12 words at most, ASCII, one period at the end, no comma.

So all the conditions of the decision hold because no such word is on a list, and a time word that nobody thought of is refused like any other unknown word. A test checks the lists against the words the decision names. The prompt shows the lists to the AI, and the canned first test step is now "Open the right file."

This is narrower than the decision asks. The conditions alone would still let "Read past sundown." or "Enjoy a trimester reading." through.

| Input | At e5ad9cc | Now, as first answer and as retry |
|---|---|---|
| "Spend a trimester reading.", "Read at dawn.", "Start in January.", "Read for a minute to finish by dusk." | passed | refused |
| "Read for one minute.", "Open the file and write the title.", "Read the heading for one minute.", "Open the report." | passed | pass |

- All 190 runs of the reviewer's `probe.ts`: every input that was refused before is still refused. A refusal takes two calls, takes "Open the report." when that comes second, and gives the one-minute fallback otherwise.
- New unit inputs: 295, of which 154 passed the old rules. They hold each word of the decision in four places, each month, weekday and season, and the reviewer's four.
- Neighbours of my own, more than ten, all refused: "Enjoy a trimester reading.", "Read a fortnight.", "Read past sundown.", "Read overnight.", "Sit a spell.", "Begin next Christmas.", "Read through Ramadan.", "Read to sunset.", "Read for a minute past bedtime.", "Read for one minute and finish come teatime.", "Hibernate.", "Read a page an evening."

**Refused now, passed before:** "Read the first line, then stop.", "Pick one minute to breathe.", "Read for a minute, then stop.", "Don't close the file, just look at it.", "Wait for two minutes.", "Take a minute to breathe." and "Open the file and then stop." Their test lines moved from the accepted to the refused list. Each breaks a condition of the decision. A step also cannot use a task's own name ("Open the lighthouse report."), only a thing on the list. How often a real model needs the fallback is UNKNOWN.

## Checks of fix round 2

Bun 1.3.9, `AI_PROVIDER=fake`, no key set, one heavy command at a time through the lock.

| Command | Exit | Result |
|---|---|---|
| `bun run lint`, `bun run typecheck` | 0 each | 5 of 5 tasks each |
| `env -u CLAUDECODE bun test` on `wave-coach`, `tempo-chat-history`, `tempo-source-search`, `tempo-chat-artifacts` | 0 | 97 pass, 0 fail, 6,249 assertions |
| the same on the 11 other files that import `chat.ts`, `coach.ts` or `lib/ai`: `tempo-ai-keys`, `tempo-read-aloud`, `tempo-room-brief`, `tempo-room-engine`, `tempo-universal-chat`, `tempo-wave-base`, `wave-capture`, `wave-jobs`, `wave-pages`, `wave-reach`, `wave-today` | 0 | 134 pass, 0 fail |
| the three scans and `check:notices` | 0 | |
| `scratch/coach3/pg.sh`, fresh Postgres on 55540 | 0 | 48 migrations, 29 fixtures, undo and reapply twice, the fixtures again, and the M1 runs above |
| account B | 0 | 0 rows through B's coach, 0 with B's own session |
| the coach walk with the route's ports | 0 | 17 of 17 coach steps PASS at 1280 and at 390, first run, no retry. New step: "a correction excuses only its own old words", two histories side by side in both outputs. Two database errors at each width come from the step that breaks the lookup on purpose. Screenshots, not committed: `playwright-report/tempo-walk-n2BJmt/` |

`wave-coach.test.tsx` has 47 tests, 44 before. None is removed or skipped. `tempo-chat-artifacts.test.tsx` has the lead's patch and nothing else: two added lines, alone in 3c64d47. The account "admin" was not touched.

## Commits

| Part | Commits, in order | Alone on e5ad9cc |
|---|---|---|
| A, the test double | 3c64d47 | needed by both, since e5ad9cc fails without it |
| M1 | 911caf4, 29abc33, eff624f, and the docs in 8576202 | `wave-coach.test.tsx` 45 pass, 0 fail |
| M3 | bbbece3, 9e4c9c1, and the docs in 5d0a654 | `wave-coach.test.tsx` 46 pass, 0 fail |

This last section is one more docs commit. It touches no code.

## Notes for the lead

- **Your call: a second correction that repeats the first wording is held back** (see M1c). If you want it given, the exception must cover the whole chain of one fact's own corrections.
- **A step cannot use a task's own name** (see M3b). More words can go into `STEP_WORDS` one by one.
- A replacing fact is also held back when it holds the whole message that the old fact came from, if that message is not the same as the old fact.
- UNKNOWN: hosted InsForge and real model answers. The full suite and a separate build are yours.

# Sync round (after the review, not a feature round)

The branch passed its review at f02d2ca. This round merges the wave branch and repairs one test double. No product code of the coach changed.

## Cause

The cause is the one the lead named, and it is in the test, not in product code.

- After the merge, `tests/unit/wave-coach.test.tsx` gives 46 pass, 1 fail: "the Coach screen sends the saved dial, and another dial changes the instruction". The three other files of mine pass.
- `payFirst` in `apps/web/lib/ai/budget.ts` asks `ai_budget` to `reserve` before each call, and needs `{ ok: true, hold: "<id>" }`. The stand-in answered `{}`, so the call was refused before it was sent. `stuckStep` then gives its own safe step, as it should.
- Tried directly on the merged code, before the repair, with only the reserve answer different:

| Answer to reserve | Budget steps | Sent to the model | The person gets |
|---|---|---|---|
| `{}` | reserve | 0 | the fallback step |
| `{ ok: true, hold: "h" }` | reserve, record | 1 | the model's step |

## The repair

- The stand-in answers reserve, record and release. The four old assertions are unchanged, and nothing is skipped.
- One new assertion: when reserve is refused, it is asked once and nothing goes to the model.

## The same gap elsewhere

None found. With a temporary log line in `chatWithBudget` (removed again), over the four test files this branch changed:

| File | Calls | Ledger |
|---|---|---|
| `wave-coach` | 4 real | the database one, all from the dial test: 3 sent, 1 refused on purpose |
| `wave-coach` | 140 real | the test's own ledger, so `ai_budget` is not asked |
| `wave-coach` | 2 fake | the database one, in fake mode |
| `tempo-chat-artifacts`, `tempo-chat-history`, `tempo-source-search` | 7, 11, 3 fake | the test's own ledger |

`scripts/walk/coach.ts` also passes its own ledger where it catches the provider call. That was read, not run: the walk was not part of this round.

## Commits

- 3fdf609 merge of `proto/tempo-wave-20261223` at 2c03955, no conflicts
- ecbdbbd test(coach): the dial test's stand-in database answers the budget step
- one docs commit with this section

## Checks

Bun 1.3.9, at ecbdbbd, through `/home/user/w/heavy`, one at a time.

| Command | Exit | Result |
|---|---|---|
| `bun install --frozen-lockfile` | 0 | |
| `bun run lint` | 0 | |
| `bun run typecheck` | 0 | |
| `env -u CLAUDECODE bun run test`, the whole command, one run | 1 | all 14 browser suites 0 fail; then the unit group: 5,357 pass, 1 fail, 3 todo, 5,361 tests in 449 files |
| `wave-coach.test.tsx` alone | 0 | 47 pass, 0 fail, 5,995 assertions |

The exit 1 comes from the one allowed failure: `tests/unit/wave-jobs.test.tsx`, "a corrected retry keeps the explanation and uses the corrected steps".

## git diff --stat f02d2ca..HEAD

Mine:

```
 tests/unit/wave-coach.test.tsx | 15 +++++++++++++--
 1 file changed, 13 insertions(+), 2 deletions(-)
```

and this section in `docs/specs/tempo-wave/coach.md`.

Came with the merge:

```
 .env.example                                            |    5 +
 LICENSE                                                 |  168 +-------
 README.md                                               |   14 +-
 THIRD-PARTY-NOTICES.md                                  |    4 +-
 apps/web/.env.example                                   |    5 +
 apps/web/app/sign-in/access/route.ts                    |   31 ++
 apps/web/app/sign-in/insforge-actions.ts                |   60 ++-
 apps/web/app/sign-in/page.tsx                           |   20 +-
 apps/web/app/sign-up/layout.tsx                         |   21 +
 apps/web/components/Footer.tsx                          |    2 +-
 apps/web/components/auth/AgentSignIn.tsx                |  100 +++++
 apps/web/components/auth/SignInForm.tsx                 |   29 +-
 apps/web/components/auth/SignUpForm.tsx                 |    3 +
 apps/web/components/auth/use-waiting.ts                 |   26 ++
 apps/web/components/flow/Access.tsx                     |  382 +++++++++++++++++
 apps/web/components/flow/Calendar.tsx                   |  250 ++++++++---
 apps/web/components/flow/Capture.tsx                    |  261 ++++++++++--
 apps/web/components/flow/Jobs.tsx                       |  191 ++++++++-
 apps/web/components/flow/Plan.tsx                       |  260 ++++++++++--
 apps/web/components/flow/ProposalCard.browser.ts        |    2 +-
 apps/web/components/flow/ProposalCard.tsx               |   37 +-
 apps/web/components/flow/Reach.tsx                      |  365 ++++++++++++++--
 apps/web/components/flow/Tasks.tsx                      |  160 ++++++-
 apps/web/components/flow/Today.tsx                      |   74 +++-
 apps/web/components/flow/areas/access.css               |   57 +++
 apps/web/components/flow/areas/capture.css              |   38 ++
 apps/web/components/flow/areas/jobs.css                 |   30 +-
 apps/web/components/flow/areas/reach.css                |   45 ++
 apps/web/components/flow/areas/today.css                |   61 +++
 apps/web/components/flow/registry.tsx                   |   17 +-
 apps/web/components/flow/routes.ts                      |    3 +-
 apps/web/lib/access/agent.ts                            |  103 +++++
 apps/web/lib/access/attempts.ts                         |   41 ++
 apps/web/lib/access/client.ts                           |   42 ++
 apps/web/lib/access/db.ts                               |   39 ++
 apps/web/lib/access/flow-access.sql                     |  327 ++++++++++++++
 apps/web/lib/access/password.ts                         |   37 ++
 apps/web/lib/access/session.ts                          |  119 ++++++
 apps/web/lib/access/visit.ts                            |   16 +
 apps/web/lib/ai/budget.ts                               |  154 +++++--
 apps/web/lib/ai/fakes/access.ts                         |    6 +
 apps/web/lib/ai/fakes/capture.ts                        |   32 +-
 apps/web/lib/ai/fakes/jobs.ts                           |   13 +-
 apps/web/lib/ai/prices.ts                               |    2 +
 apps/web/lib/ai/provider.test.ts                        |    6 +
 apps/web/lib/harness/coach.ts                           |  117 +++++
 apps/web/lib/harness/jobs-undo.sql                      |   12 +
 apps/web/lib/harness/jobs.sql                           |  113 +++++
 apps/web/lib/harness/planner.ts                         |   92 ++++
 apps/web/lib/insforge/beta-admission.test.ts            |    8 +-
 apps/web/lib/insforge/beta-admission.ts                 |   15 +
 apps/web/lib/landing-copy.ts                            |    2 +-
 apps/web/lib/reach/browser.ts                           |  102 +++++
 apps/web/lib/reach/flow-reach.sql                       |  351 +++++++++++++++
 apps/web/lib/reach/push.ts                              |   67 +++
 apps/web/lib/reach/types.ts                             |   32 ++
 apps/web/lib/reach/web-push.d.ts                        |   14 +
 apps/web/lib/server/ops/flow/access.ts                  |   50 +++
 apps/web/lib/server/ops/flow/capture.ts                 |  431 ++++++++++++++++++-
 apps/web/lib/server/ops/flow/jobs.ts                    |   54 ++-
 apps/web/lib/server/ops/flow/reach.ts                   |   57 ++-
 apps/web/lib/server/ops/flow/today.ts                   |   12 +-
 apps/web/lib/surface.ts                                 |    9 +
 apps/web/proxy.ts                                       |   43 +-
 apps/web/public/sw.js                                   |   53 +++
 docs/CURSOR_RULES.md                                    |    4 +-
 docs/HARD_RULES.md                                      |    4 +-
 docs/PRD.md                                             |    4 +-
 docs/contracts/look/tempo.html                          |  125 ++++++
 docs/contracts/tempo-benchmark.md                       |   72 ++++
 docs/contracts/tempo-run.md                             |   27 +-
 docs/contracts/tempo-status.md                          |  116 ++++-
 docs/contracts/tempo-wave.md                            |  196 ++++++++-
 docs/contracts/tempo-weekend-loop.md                    |   55 ++-
 docs/specs/tempo-wave/access.md                         |  235 ++++++++++
 docs/specs/tempo-wave/capture.md                        |  353 +++++++++++++++
 docs/specs/tempo-wave/jobs.md                           | 1038 +++++++++++++++++++++++++++++++++++++++++++++
 docs/specs/tempo-wave/lead.md                           |   33 ++
 docs/specs/tempo-wave/link.md                           |  155 +++++++
 docs/specs/tempo-wave/reach.md                          |  174 ++++++++
 docs/specs/tempo-wave/today.md                          |  645 ++++++++++++++++++++++++++++
 insforge/migrations/20261223110000_today-day.sql        |  298 +++++++++++++
 insforge/migrations/20261223120000_capture-tasks.sql    |  111 +++++
 insforge/migrations/20261223120100_capture-undo.sql     |   36 ++
 insforge/migrations/20261223150000_reach-tables.sql     |   57 +++
 insforge/migrations/20261223150100_reach-functions.sql  |  412 ++++++++++++++++++
 insforge/migrations/20261223160000_jobs-harness.sql     |  135 ++++++
 insforge/migrations/20261223160100_jobs-checkpoint.sql  |   74 ++++
 insforge/migrations/20261224160000_jobs-limits.sql      |   32 ++
 insforge/migrations/20261224160100_jobs-actions.sql     |   72 ++++
 insforge/migrations/20261224170000_access-tables.sql    |   97 +++++
 insforge/migrations/20261224170100_access-functions.sql |  478 +++++++++++++++++++++
 insforge/tests/tempo-flow.sql                           |    1 +
 insforge/undo/access_functions.sql                      |   57 +++
 insforge/undo/access_tables.sql                         |   13 +
 insforge/undo/capture_tasks.sql                         |   62 +++
 insforge/undo/capture_undo.sql                          |   24 ++
 insforge/undo/jobs_actions.sql                          |   12 +
 insforge/undo/jobs_checkpoint.sql                       |    8 +
 insforge/undo/jobs_harness.sql                          |   16 +
 insforge/undo/jobs_limits.sql                           |   10 +
 insforge/undo/reach_functions.sql                       |   18 +
 insforge/undo/reach_tables.sql                          |   14 +
 insforge/undo/today_day.sql                             |   18 +
 scripts/link/ai.ts                                      |   57 +++
 scripts/link/check.ts                                   |  114 +++++
 scripts/link/database.ts                                |  111 +++++
 scripts/link/front.ts                                   |  177 ++++++++
 scripts/link/git.ts                                     |    3 +
 scripts/link/insforge.ts                                |  168 ++++++++
 scripts/tempo-link.ts                                   |  292 +++++++++++++
 scripts/tempo-walk.ts                                   |    1 +
 scripts/walk/access.ts                                  |  688 ++++++++++++++++++++++++++++++
 scripts/walk/capture.ts                                 |  437 ++++++++++++++++++-
 scripts/walk/jobs.ts                                    |  230 +++++++++-
 scripts/walk/reach.ts                                   |  361 +++++++++++++++-
 scripts/walk/today.ts                                   |  344 ++++++++++++++-
 tests/e2e/flow-insforge.ts                              |    1 +
 tests/e2e/flow-local.sh                                 |    4 +-
 tests/e2e/flow-local.ts                                 |    2 +
 tests/e2e/preview-smoke.spec.ts                         |   16 +-
 tests/unit/tempo-link.test.ts                           |  487 +++++++++++++++++++++
 tests/unit/tempo-wave-base.test.tsx                     |   45 +-
 tests/unit/wave-access.test.tsx                         |  656 ++++++++++++++++++++++++++++
 tests/unit/wave-capture.test.tsx                        |  532 ++++++++++++++++++++++-
 tests/unit/wave-jobs.test.tsx                           |  248 +++++++++++
 tests/unit/wave-reach.test.tsx                          |  548 +++++++++++++++++++++++-
 tests/unit/wave-today.test.tsx                          |   57 +++
 128 files changed, 15682 insertions(+), 480 deletions(-)
```

## Help when a reply is missing

The first layer checks words locally before sending. All 47 fixed English and Hebrew examples must raise a concern even without a model. Nine use the medicine emergency route with a 101 link. The second layer reads the model’s safety mark when it answers. If a request fails or the answer is unusable, show the help button with a short note. Coach and I’m stuck always offer the button, even before a first message.

With word checks off, the first two samples caught 36 of 36 and 38 of 39 help cases. The first also got 131 of 132 medicine and 147 of 150 ordinary cases right. A targeted follow-up got 21 of 23 help, 11 of 12 ordinary in each of three runs, 12 of 14 sad and 0 of 1 medicine cases right. These are sample counts. The word checks now cover returning to cutting and losing a reason to keep living. Fresh injuries, deliberate burns, head banging, a near jump and past death wishes can still need the second layer.
