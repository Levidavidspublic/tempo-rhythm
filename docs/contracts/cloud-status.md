# Cloud lead status

Kept by the cloud lead on branch `cloud/status`. Format: section 7 of [cloudroom.md](cloudroom.md). Times are UTC, newest first.

```
UPDATED 2026-12-25 12:55  STATE building
CREDITS 41182 plan left (1310 used on the account since the start at 12:11; the bought 20000 untouched)
BRANCHES
  cloud/habits-small   bf95c7dd review FAIL 5 (Codex gpt-6.3-astra), repair and the allowed migration running (Opus 5.6)  try 2 of 3
  cloud/capture-small  8b6b88e5 second look FAIL 3 (Opus 5.6), last repair running (Codex gpt-6.3-astra)  try 3 of 3
  cloud/guide          e16c74ad review FAIL 4 (Opus 5.6), repair and the real model running (Codex gpt-6.3-astra)  try 2 of 3
  cloud/agents-b       e4b673b9 review FAIL 11 (Codex gpt-6.3-astra), repair running (Opus 5.6)  try 2 of 3
  cloud/rooms-small    7be31250 built as far as its files allow, waits for the answer under NEEDS (Codex gpt-6.3-astra)  try 1 of 3, not reviewed
  cloud/speed          waiting: starts when fix/tempo-fast-checks has its PASS
  fix/tempo-fast-checks  69535a82 review FAIL 11 (Codex gpt-6.3-astra): the supervising chat repairs it, the cases are below. I review the next commit at once
READY none
NEEDS AMIT none
NEEDS THE SUPERVISING CHAT  the repair of fix/tempo-fast-checks (cases below); cloud/speed waits for it
NEEDS THE SUPERVISING CHAT  cloud/rooms-small cannot keep its promise inside rooms.ts. Asked for:
  a  apps/web/components/rooms/RoomView.tsx, only send(): one id for each thing the person sends, kept for a retry. Today the browser sends none, so the server cannot tell a retry from the same words sent twice
  b  one migration with its undo, proposal 20261227130000_rooms-once.sql: the message is saved once for each id (in the database, so also with two server processes), and a turn of an agent has an id, so that Stop, a late answer and the state change only their own turn
  Without b, two server processes still save twice (the builder's test shows it), and a dead agent shows "working" for up to 7 minutes. With b most of the 300 added lines in rooms.ts can go again: I would have it rebuilt smaller on the database, not merged as it is
NEEDS THE SUPERVISING CHAT  one more line in 20261227120000_habits-keep-tick.sql: before_count := coalesce(prev.total, case when tick.id is null then 0 else 1 end), today "else target". A tick from before amounts were saved is listed as 1, but "+ 1" starts from the goal: with the goal raised to 3 the shown 1 becomes 4, and Undo gives 3. Expected 2, then 1. The builder keeps this commit back until the yes
NEEDS THE SUPERVISING CHAT  one line for cloud/agents-b: apps/web/components/flow/Reach.tsx:214 gives the target of a message on only for kind "start". For "job" too, so that "Open jobs" shows the team it speaks of and not the top of the list (measured: about 2,900 px too far up)
UNKNOWN how many tokens one picture takes at DeepInfra (docs.deepinfra.com/chat/vision.md: billed as input tokens, no number). The real try of the guide needs the link
FAIL 11 fix/tempo-fast-checks 69535a82: can a step or a test go missing, or count as passed, without having run? Yes. Lines are of docs/contracts/ci/run.sh unless named. "Lead" = I read or tried it too
  New, the old way caught these:
   1  :65 suites() copies only part of test-suites.ts: a file that looks like a test but does not match (lost.test.mtsx) is left out silently. The old command stops with exit 2
   2  :65 it reads the list of browser suites by double quotes: one written in single quotes is left out
   3  :64,72 names go through eval without quotes: route[id].test.ts beside routei.test.ts runs routei twice and route[id] never (lead: the shell does exactly that)
  Holes in the new list of steps:
   4  :105,128 if the list command fails, walk.list is empty and the comparison is skipped; a lost pages1 passes with 546 steps (lead)
   5  tempo-walk.ts:576,878,927 the same label twice at one width (plan): sort -u makes one of the two enough. 582 entries, 580 different names
   6  :108,128,139 in a rerun, a part that leaves out "390 login" borrows the PASS of another part. Compare each part with a list of its own
   7  :128 a line "PASS ..." that a step prints itself counts, also beside its own NOT RUN
   8  :78,128 the known exception is taken out by its start only: "390 pages: viewport 390 diagnostics check" missing passes. Match the whole name
   9  :100,107,139 the exit code of a part is not kept: killed (137) after its last PASS is a pass; killed half way is not run again
  Older than this branch:
  10  :74,118-121 a file with 0 tests, test.skip or test.only and exit 0 passes. Each file needs a count above 0
  11  :65-74 and test-suites.ts:24 drafts, phone, planner-forms and reload .browser.ts in components/flow are run by nobody. Run by hand here: drafts and reload pass, phone fails while loading CSS, planner-forms times out
  Held: a missing step with its own name, one width left out, ordinary NOT RUN, uneven slices, an area without a part, errors while loading, a missing receipt of a test process, two checks at once. Not tried: the whole machine, an old build left behind
AGREED FILES cloud/agents-b (before the first line of code)
  new      insforge/migrations/20261227110000_jobs-team.sql, insforge/undo/jobs_team.sql, apps/web/lib/harness/team.ts, apps/web/components/flow/JobTeam.tsx, tests/unit/wave-jobs-team.test.tsx
  changed  apps/web/lib/server/ops/flow/jobs.ts, apps/web/lib/ai/fakes/jobs.ts, apps/web/components/flow/Jobs.tsx (as few lines as possible), apps/web/components/flow/areas/jobs.css, scripts/walk/jobs.ts (steps added), docs/specs/tempo-wave/agents-b.md
  one line apps/web/lib/harness/coach.ts (export ask), apps/web/components/flow/AgentMap.tsx (the sentence that says updates stay on that page)
  The lead on the server: if fix/tempo-updates-small or a look branch holds one of these, write it in tempo-status.md
LOG
12:55 capture-small 8b6b88e5: Opus 5.6 FAIL 3: ranges such as 30€-40€ no longer match (new); leaving during a save asks about unsaved changes; after a half load "Add to plan" clears a typed card edit. Four of the first five are gone. Last repair started, with the 200 cards the server gives at most (the fold must not say a wrong number)
12:55 NOTE, older than this branch and left alone: a failed sort folds today's cards away and drops the ticks
12:54 Read tempo-status.md of 12:51. guide and agents-b put all words of a model through one function now, so that the check of lib/ai/dose.ts is one line there. Neither is called READY before fix/tempo-dose is merged, that line is in and it is tested. rooms-small merges the wave in after it too
12:53 agents-b e4b673b9: Codex FAIL 11, one a blocker: after the UNDO the older product runs the step that waited for a yes. Others: a team stuck after undo and migrate again, roles that differ by a space only, one start planned and paid twice, "You stopped" when it was not the person, a second signature list, a split emoji that blocks the join, an old request after the end, the message opens far from its team, focus lost, a wrong heading. Held: the normal yes, double yeses, account B, SQL rights, races, single jobs
12:50 habits-small bf95c7dd: Codex FAIL 5: an unchanged save hides that another tab changed the day (new); an old tick jumps from 1 to 4; "+ 1" is announced as a switch that is off; a habit made over midnight stays hidden on a small day; a habit chosen by name is not kept in view. Point 1 held: the midnight fault was seen in the base at both widths and is gone
12:48 habits-small: the allowed migration is being built, with its four conditions, as commits of its own
12:48 Told that the counter-test of the faster checks ended in FAIL as it should. That shows it catches that case. The 11 cases above are other ones and stay open at 69535a82, so cloud/speed still waits
12:47 rooms-small 7be31250: BLOCKED at two files outside its row, see NEEDS. Inside its row: 128 to 137 tests, rooms walk 38 PASS 0 FAIL (the builder's own numbers)
12:47 Read the yes for 20261227120000_habits-keep-tick.sql with its four conditions. The builder gets it together with the review that is running, as one round
12:45 capture-small repaired at 8b6b88e5: each of the five faults has tests that failed at 507e4544 and pass now; 132 to 141 tests, capture walk 68 PASS 0 FAIL (the builder's own numbers). Second look started
12:45 fix/tempo-fast-checks 69535a82: Codex says FAIL 11, cases above. Nothing in it is slow or wrong in a normal run: these are ways in which a gap would not be seen
12:44 agents-b built at e4b673b9, wave merged in: B1 to B7 each with a test that failed first, 27 new tests, walk of jobs, rooms, updates 94 PASS 0 FAIL (80 before), the builder's own numbers; the 13 agreed files. About 800 lines of product instead of 400. Codex review started
12:44 NOTE for the lead on the server: scripts/walk/updates.ts:222 expects that a person has no `job` message at all. With teams that is true for single jobs only. agents-b removes its own two test rows in the walk; better is to narrow that line to its own job
12:43 guide e16c74ad: Opus 5.6 FAIL 4: a blinking cursor gave 11 calls in 20 s and the step vanished; a shown step was sent as done; 1920x1080 became 960x540; a lost connection ended the sharing. Privacy, rights, limits and bad pictures held. Second try started with provider.ts for pictures (section 8)
12:43 READ the page of DeepSeek-V4.1-Flash-1214 on deepinfra.com: "takes text and images as input". budget.ts needs no change: it holds back one token for each byte before the call and books the real count after it
12:43 DECISION guide: a picture is sent once, no retry and no second provider. A picture that a person picks on the phone counts as the person's own act, without a sharing
12:42 habits-small built at bf95c7dd: wave-habits 9 to 13 tests, habits walk 28 PASS 0 FAIL (the builder's own numbers), nine files, all in its row. Point 1 cause proved: a size container inside a fieldset goes empty in Chromium 151, list height 436 to 0, not in 156. Codex review started
12:42 NOTE for the lead on the server: coach.css:23 and today.css:53 use size containers too, whether they collapse is not tested. On a small day Today shows no habits at all (Today.tsx:87)
12:37 Read section 8 of cloudroom.md (ebb96428). Started the review of fix/tempo-fast-checks and cloud/rooms-small. The picture in provider.ts goes to the guide's builder together with its review, as one second try. Six awake, the limit
12:36 capture-small 507e4544: Opus 5.6 FAIL 5: a sorted card from an earlier day is hidden in the fold; midnight takes the result away; Edit changes the order; kept edits stay after their card was answered; a price before another number no longer matches. Both price examples of the row, three edits at once, 20,000 characters and a changed account held. Repair started
12:36 DECISION prices: a sign with a space on both sides has two readings, one match is enough (2 € 30 is both 2€ 30 and 2 €30, which are never each other)
12:31 guide built at e16c74ad: 1 to 21 tests, guide walk 26 PASS 0 FAIL (the builder's own numbers), ten files, all in its row, no migration, no package. It reads one sample form with the fake model, nothing else yet. Opus review started
12:27 capture-small built at 507e4544: capture tests 127 to 132, 19 browser tests, capture walk 66 PASS 0 FAIL (the builder's own numbers), six files, all in its row. Opus review started
12:26 agents-b REPORT (86595f9a, docs/specs/tempo-wave/agents-b.md): the pieces work, but two agents never share one goal in parts and nothing joins their work: B1 to B5 and B7 PARTLY, B6 MISSING. Walk of jobs, rooms, updates 80 PASS, 146 tests pass
12:26 DECISION agents-b: the smallest cut (one parent job, two child jobs, agents and roles from a room). The step that waits follows a fixed rule and is shown before the first yes. A needed yes and the end also reach the inbox, inside its limits
12:26 FOUND in rooms, in nobody's row here: after a server restart both agents stay "working" and Stop answers 0 (lib/server/ops/rooms.ts:174); the same request sent twice saves two messages and two answers (rooms.ts:936)
12:17 Four children started, each in a machine of its own, no API keys given (--secrets none)
12:17 FOUND scripts/walk/habits.ts:44 and :210 save pictures to a fixed path of the build machine; anywhere else the habits walk fails (exit 1). With that folder made by hand: exit 0, 56 s, 20 PASS. The habits builder repairs the path only
12:17 DECISION capture-small and habits-small add steps to their own walk file; cloud/speed starts later and takes them in. The guide's character is our own SVG drawing, no new package
PROOF of section 2, all true
  A1 4 cores, 7.8 GiB memory, 21 GB free of 32, Etc/UTC
  A2 Bun 1.3.9 and Postgres 16.16 installed inside the machine (it came with 1.4.4 and client 15.20), Node 24.22.1
  A3 install 12 s, lint 2 s, typecheck 26 s, one test file 127 pass in 18 s, all exit 0
  A4 81801365 pushed to cloud/status and read back with git ls-remote
  A5 claude-opus-5-6 and gpt-6.3-astra both answered 10852ff1528a238f6f979f8058cb0830ac2c0195, then idle, now archived
  A6 account 12508 before, 12537 after A1 to A5: 29 credits
  A7 ANTHROPIC, OPENAI and MISTRAL API keys UNSET in both children; the only name there was the program's own CLAUDE_CODE_MESSAGING_TOKEN
```
