# Cloud lead status

Kept by the cloud lead on branch `cloud/status`. Format: section 7 of [cloudroom.md](cloudroom.md). Times are UTC, newest first.

```
UPDATED 2026-12-25 12:44  STATE building
CREDITS 41571 plan left (921 used on the account since the start at 12:11; the bought 20000 untouched)
BRANCHES
  cloud/habits-small   bf95c7dd built (Opus 5.6), Codex gpt-6.3-astra review running  try 1 of 3
  cloud/capture-small  507e4544 review FAIL 5 (Opus 5.6), repair running (Codex gpt-6.3-astra)  try 2 of 3
  cloud/guide          e16c74ad review FAIL 4 (Opus 5.6), repair and the real model running (Codex gpt-6.3-astra)  try 2 of 3
  cloud/agents-b       e4b673b9 built (Opus 5.6), Codex gpt-6.3-astra review running  try 1 of 3
  cloud/rooms-small    building (Codex gpt-6.3-astra; Opus 5.6 reviews)  from ebb96428  try 1 of 3
  cloud/speed          waiting: starts when fix/tempo-fast-checks has its PASS
  fix/tempo-fast-checks  69535a82 (not mine) in review by Codex gpt-6.3-astra: can a step or a test go missing
READY none
NEEDS AMIT none
NEEDS THE SUPERVISING CHAT  one migration for cloud/habits-small, no number is in its row (proposal 20261227120000_habits-keep-tick.sql with its undo): in flow_habits, done_after := coalesce(done_after, n>=target or (tick.id is not null and n>=before_count)). Without it "+ 1" on a day that was done under a smaller goal takes the tick away until the new goal is reached. The screen says so, and Undo brings it back
UNKNOWN how many tokens one picture takes at DeepInfra (docs.deepinfra.com/chat/vision.md: billed as input tokens, no number). The real try of the guide needs the link
AGREED FILES cloud/agents-b (before the first line of code)
  new      insforge/migrations/20261227110000_jobs-team.sql, insforge/undo/jobs_team.sql, apps/web/lib/harness/team.ts, apps/web/components/flow/JobTeam.tsx, tests/unit/wave-jobs-team.test.tsx
  changed  apps/web/lib/server/ops/flow/jobs.ts, apps/web/lib/ai/fakes/jobs.ts, apps/web/components/flow/Jobs.tsx (as few lines as possible), apps/web/components/flow/areas/jobs.css, scripts/walk/jobs.ts (steps added), docs/specs/tempo-wave/agents-b.md
  one line apps/web/lib/harness/coach.ts (export ask), apps/web/components/flow/AgentMap.tsx (the sentence that says updates stay on that page)
  The lead on the server: if fix/tempo-updates-small or a look branch holds one of these, write it in tempo-status.md
LOG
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
