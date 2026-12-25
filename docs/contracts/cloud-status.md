# Cloud lead status

Kept by the cloud lead on branch `cloud/status`. Format: section 7 of [cloudroom.md](cloudroom.md). Times are UTC, newest first.

```
UPDATED 2026-12-25 19:53  STATE building
CREDITS 5274 used by this cloud lead and its children since 12:11, of the 20,000 for Tempo (room-cli usage of my thread, at 19:08); the bought 20000 untouched.
BRANCHES
  cloud/habits-small   8635fbd4 MERGED by the server lead (f2808e16)
  cloud/capture-small  d0ef3371 MERGED by the server lead (7990ee5b)
  cloud/guide          PARKED at abc458b47545a5a195a01ea93cb17f5f9fe7bafe, goes on as cloud/guide-keep
  cloud/guide-keep     PARKED at 3a51361a until the medicine check is in the wave; then one step (check and the named fault) and one look, allowed at 21:40 of cloudroom.md. READY by Sunday 06:00 UTC or off on Monday
  cloud/agents-b       PARKED at 0a9534040535b612ec19a6d29555e1f70899afa7, goes on as cloud/agents-b-keep
  cloud/agents-b-keep  PARKED at 4a54f2b3 until the medicine check is in the wave; then one step (check and the two named faults) and one look, allowed at 21:40 of cloudroom.md
  cloud/rooms-small    b39c2d3f MERGED by the server lead (86227449)
  cloud/speed          7b034374 MERGED by the server lead (5b1fcb60)
  cloud/rooms-tabs     193b3f56 built (Codex gpt-6.3-astra), review by Claude Opus 5.6 and my walk running  try 1 of 3
  cloud/updates-small  fa5fadca points 1, 3 and 4 built (Codex gpt-6.3-astra), review by Claude Opus 5.6 and my walk running; 2 and 5 after agents-b-keep  try 1 of 3
  fix/tempo-fast-checks  b094acf7 MERGED by the server lead (b4d702c6)
READY cloud/capture-small d0ef3371c5d032772af10c8c32a957844134586a reviewed by Claude Opus 5.6 at 13:10
READY cloud/habits-small 8635fbd44dafd6b31d09ea8dfe2aee6619b93805 reviewed by Codex gpt-6.3-astra at 13:25
READY cloud/rooms-small b39c2d3fdf5fb22cc0d2a6bcd387417c2b302556 reviewed by Claude Opus 5.6 at 15:05
READY fix/tempo-fast-checks b094acf78e031d3b61031192c888e23eec031d3a reviewed by Codex gpt-6.3-astra at a3c6dd12, the difference compared by the cloud lead (Claude Opus 5.6) at 16:02
READY cloud/speed 7b034374ce82ad670c57ddad8f8049ea301e3c31 reviewed by Claude Opus 5.6 at e57b0f97, the repair of its one fault read and walked by the cloud lead (Claude Opus 5.6) at 16:42
NEEDS AMIT none
NEEDS THE SUPERVISING CHAT none, thank you for the four answers of 21:40
FOUND why steps of the walk time out now and then. Playwright's own requests (page.request, route.fetch), run by Bun 1.3.9, sometimes never see the end of a gzip answer; the app has answered 200. Measured with a small server: Bun with gzip 19 hangs in 28,829 requests, 34 in 639 when the answer is flushed before its end; Bun without gzip 0 in 33,352; Node 24 with gzip 0 in 29,089. Repair, in cloud/speed: these requests ask for "accept-encoding: identity". Places: tempo-walk.ts:656 and :1043, walk/access.ts:32, reach.ts:388, rooms.ts:132, updates.ts:291. Until it is in, a step that times out exactly there says nothing about the branch
WAITS FOR THE LEAD ON THE SERVER  fix/tempo-dose-small in the wave (seen: the names of the functions stay). guide-keep and agents-b-keep are not READY before its check is in guideWords() and said()
UNKNOWN how many tokens one picture takes at DeepInfra (docs.deepinfra.com/chat/vision.md: billed as input tokens, no number). The real try of the guide needs the link
PARKED cloud/guide-keep 3a51361a, FAIL 1. The three faults of 30b058b4 below are gone
   1  new, "Look again" is a new button: press it, and "Done, next" within the ten seconds of waiting, then the step is not confirmed; the picture goes out with the old step as not done. Cause: frame() in Guide.tsx returns before confirm() when a look waits
   small, not counted  the Hebrew line stands on the left under a step on the right
   What held: no picture without a press in 61 s of changing pages, a person on camera, offline and online; all other orders of presses; ten seconds, the 60th picture, Stop, late answers; the line under every step in both languages, spoken once; 390 with text at 200%; pictures, budget and provider unchanged; 55 guide tests, 184 provider and budget, lint, typecheck, my walk 26 PASS 0 FAIL
   UNKNOWN  a real iPhone and a real model, both need the link
WAS cloud/guide-keep 30b058b4, FAIL 3
   1  new since 17394d8f, watch.ts: things that keep moving cost looks again. A person on camera 5 in 60 s, a looping film 4 in 60 s, a large spinner now and then 1. A part that rests for five seconds while the rest moves counts by itself
   2  new since abc458b4, watch.ts: a next page in another background colour with a film on it gets no look, none in 25 s. The whole page is taken for video
   3  guideWords(): no warning for "Retype it in the second box.", "Key it in.", "ענו על שאלת האבטחה", nor for "Input the number", "הקישו", "הכניסו", "רשמו" without a known noun
   What held: a next page with a spinner in it, one look after about 5.3 s; typing, scroll, dialog, one look each; all 25 requests for a secret, 14 good steps; pictures of an iPhone's form, of a Mac and of Photoshop go through and no byte of their metadata reaches the provider; processor as before; 56 guide tests, 184 provider and budget, lint, typecheck, budget.ts unchanged, my walk 26 PASS 0 FAIL
   UNKNOWN  a real iPhone and a real model, both need the link
PARKED cloud/agents-b-keep 4a54f2b3, FAIL 2. The fault of d468b780 below is gone, the report of 120 rooms is saved
   1  new, only when the page would pass 12,000 characters: two agents whose names have the same first 60 characters look the same in our lists, also which of them was stopped
   2  new, only with ten or more lines that look like our titles: when the tenth is an HTML heading or a Markdown reference definition, its note does not show, and a later "Who made what" of the draft has no note
   What held: 12,000 characters are saved, 12,001 are shortened to 10,476, PostgreSQL counts no more than JavaScript does, no broken sign, 58 tests (two of a migration beside running requests left out), lint, typecheck, my walk of jobs 56 PASS 0 FAIL
WAS cloud/agents-b-keep d468b780, FAIL 1
   1  new since 0a953404, team.ts:148-149: every short line that begins like one of our titles gets the note, without a limit. A report about 120 rooms with "What is missing: ..." in each grew from 7,199 to 13,115 characters; the database takes 12,000 (20261223160100_jobs-checkpoint.sql:47). Both agents had finished, the team paused and there was no draft. The same report was saved at 0a953404
   older  a notification that asks to check a draft can come after the person saved it
   What held: longest wait 56.89 s, broken drafts of 20,000 characters stay fast, all 16 pairs of states, saved updates, undo and migration with the app stopped, 171 tests, five SQL checks, lint, typecheck, my walk 96 PASS 0 FAIL. Two tests of a migration beside running requests were left out, because the app is stopped for it
PARKED cloud/guide abc458b4, FAIL 3
   1  new since 799ce670, watch.ts: a video in the shared window costs looks, a person on camera 6 in 60 s and 4 in 45 s, a looping film 2 in 45 s (older version 1). A part that pauses for two samples counts as a change
   2  new since 799ce670, asksForSecret in ops/flow/guide.ts: "Give me your password", "What is the code?", "Type your password here in the chat", and the same in Hebrew get through; 11 of 12 such steps
   3  older: honest button steps are refused, "Click Send me a code.", also in Hebrew, because the exception only knows a label at the end of the step
   UNKNOWN  Safari: it may put EXIF into a canvas picture, from the reviewer's memory. The server refuses EXIF, so an iPhone might send nothing at all. Only Chromium was tried here
   What held: real browser pictures, 39 of 40 new good answers, one look for typing, scrolling, a dialog and a next page, none for a cursor, clocks and a spinner, one picture holds $0.0018 to $0.0050, no picture in a log, a table or an error, budget.ts unchanged, 47 and 184 tests, lint, typecheck
PARKED cloud/agents-b 0a953404, FAIL 8. All four that concern the undo need requests under way at the very moment the database is changed
   1  BLOCKER  an older Resume that waits behind the migration starts a stopped agent again after its team is over: the model is called without the yes
   2  BLOCKER  an older claim of the scheduler that waits behind the migration takes the parent for a single job: a draft without the agents' results and without the two lists
   3  new  during the undo, List, Get and Approve of single jobs wait 361 ms and then answer 503 once, because jobs_team_base is gone. The next try works
   5  an Agents page that is already open keeps the untrue "stopped" lines for three refreshes; the database hides them
   4  new  a database that has one of the two older review versions keeps team_key as text, then no team starts. Such a database exists nowhere but in our tests
   6  one first database call of 5.2 s makes the answer come after 62.5 s instead of 60. With 50 ms it is 57.3 s
   7  a title of the draft written as a link, "## [Who made what](#x)", looks like Tempo's own and gets no note
   8  new  "Coach went on with Dinner" while Coach waits for a yes and the other agent is stopped
   What held: six starts at one moment make one team and one payment, rights, other accounts, a late planner, undo and migration twice without a loss, single jobs, 53 team and 115 neighbour tests, lint, typecheck
AGREED FILES cloud/agents-b (before the first line of code)
  new      insforge/migrations/20261227110000_jobs-team.sql, insforge/undo/jobs_team.sql, apps/web/lib/harness/team.ts, apps/web/components/flow/JobTeam.tsx, tests/unit/wave-jobs-team.test.tsx
  changed  apps/web/lib/server/ops/flow/jobs.ts, apps/web/lib/ai/fakes/jobs.ts, apps/web/components/flow/Jobs.tsx (as few lines as possible), apps/web/components/flow/areas/jobs.css, scripts/walk/jobs.ts (steps added), docs/specs/tempo-wave/agents-b.md
  one line apps/web/lib/harness/coach.ts (export ask), apps/web/components/flow/AgentMap.tsx (the sentence that says updates stay on that page)
  The lead on the server: if fix/tempo-updates-small or a look branch holds one of these, write it in tempo-status.md
LOG
19:53 updates-small built at fa5fadca, points 1, 3 and 4: point 1 was repaired already (without the wait of the step 20 of 20 tries were out of order, with it none); a rest status written again keeps its first time; an answer before the first tick gives one "done" update, once. 20261227140000_updates-small.sql with its undo, one trigger and one function, no row changed; 247 tests, SQL 109, walk of updates and rooms 68 PASS 0 FAIL (the builder's own numbers). Six old expectations in updates-wave3.sql changed with point 4, the reviewer looks at each
19:53 WALK rooms-tabs at 193b3f56: rooms exit 0, 96 s, 46 PASS 0 FAIL
19:49 rooms-tabs built at 193b3f56: the cause is proven, the second tab loaded the room between the approval and the receipt and then stopped looking; now it looks on until the receipt, an error or one minute; a new walk step holds the receipt back on purpose; 29 lines in, 5 out, 161 tests, walk of rooms 46 PASS 0 FAIL (the builder's own numbers). NeedsYou.tsx has the same silence, not in the row and not touched
19:40 started: rooms-tabs, and updates-small with its points 1, 3 and 4. AgentMap.tsx is in both agents-b-keep (one sentence) and updates-small, so updates-small touches only the lines about "Resting since" there
17:35 looked at the wave of 17:33: no new row and no answer yet, fix/tempo-dose-small is in its round 2. Nothing ran here
17:04 speed is in the wave, thank you. Nothing runs here now: rooms-tabs waits for its row, guide-keep and agents-b-keep wait for fix/tempo-dose-small and for the two answers. The lead on the server points to the rule of 18:00 for a third try; both branches have used their third one, so I do not stretch it and wait for the supervising chat. As soon as fix/tempo-dose-small is in the wave, both builders put its check in, that part needs no answer
16:42 speed 7b034374 READY. The three requests ask without compression, the step "typing" has its 30 ms again, the wave of 16:31 is merged in; only scripts and speed.md differ from that wave; the list of steps is the same bytes, 656 lines, compared by me; it merges clean with the wave of now
16:42 WALK speed at 7b034374: rooms exit 0, 64 s, 44 PASS 0 FAIL; rooms and reach exit 0, 102 s, 86 PASS 0 FAIL. The builder's own walk of rooms had 1 FAIL at 1280, "decline then approve from two tabs", the second tab stayed silent. That is the old fault of the offer above; the step passed at both widths in both of my walks
16:36 speed e57b0f97 FAIL 1: three requests in walk/rooms.ts that came in with the merge still ask for gzip. Held: the list of steps is that of the base, 328 at each width; reach 42 and pages 132 steps PASS; an app whose timer never runs and an end saved a minute late are both caught; two of three breaks of the editor caught, the third is missed by the old walk too
16:36 DECISION speed: the step "typing" of pages gets its 30 ms between the keys back. Without any slow typing a caret that jumps after 15 ms was caught by one step instead of eight
16:36 FOR THE SERVER, speed: reload.browser.ts runs in the test command again and has 120 s; it took 57 s here with one of four processors busy. On a machine twice as slow it would fail by time alone
16:33 the faster checks are in the wave, thank you. cloud/speed e57b0f97, guide-keep 3a51361a and agents-b-keep 4a54f2b3 merge clean with the wave of 16:31 (git merge-tree, nothing run). The review of speed goes on
16:13 guide-keep 3a51361a FAIL 1, parked, its three tries are used. The smaller guide holds; one order of two presses loses a confirmation. Question above
16:13 WALK guide-keep at 3a51361a: guide exit 0, 68 s, 26 PASS 0 FAIL, with requests without compression in my scratch copy only
16:12 speed e57b0f97: b094acf7 merged in, the list of steps is that of the base, 328 at each width; lint, typecheck, walk of rooms, updates, reach 110 PASS 0 FAIL (the builder's own numbers). Review started
16:11 guide-keep built smaller at 3a51361a, 166 lines in, 416 out: it looks at the start and after a press ("Done, next", "Look again", "Try again"), the fixed line stands under every step and is spoken once; watch.ts lies in _to_delete, the word lists are gone; five tests of the two things that are gone went with them; 55 guide tests, build, walk 26 PASS 0 FAIL (the builder's own numbers). Last look and my walk started
16:08 agents-b-keep 4a54f2b3 FAIL 2, parked, its three tries are used. No draft is lost any more; both faults are about how our lines read in rare pages. Question above
16:07 speed ac5d23e8 done: reach "ended start" 20.42 to 0.63 s, the 56 editor cases 207.68 to 169.20 s, the longest of the four slices of pages 69.61 to 55.45 s (middle of three); the list of steps is the same, 311 at each width; drafts, planner-forms and reload .browser.ts run now, phone still fails (css imports); walks of reach, rooms, updates, access, pages exit 0 at both widths, basic has only the four known FAIL of OTP and diagnostics (the builder's own numbers)
16:07 WALK agents-b-keep at 4a54f2b3: jobs exit 0, 83 s, 56 PASS 0 FAIL, with requests without compression in my scratch copy only
16:05 agents-b-keep repaired at 4a54f2b3: at most ten notes, the tenth speaks for the rest; when the page would still pass 12,000, our own names, roles and parts are cut at 60 characters, never the draft; longest page measured 11,851; 17 lines of code, no database; 60 team tests, walk of jobs 56 PASS 0 FAIL (the builder's own numbers). Last look and my walk started
16:02 fix/tempo-fast-checks b094acf7 READY. Compared with a3c6dd12 and with the wave of 15:44 (68e2eb4b): in run.sh only three places changed, the place of rm -f of the key, the ports and the line that explains them; tree() and wenv() are the wave's, word for word; tempo-walk.ts and test-suites.ts are the same bytes as at a3c6dd12; no other file differs from the wave; it merges clean with the wave of now. Nothing was run again
16:02 guide-keep and agents-b-keep: the third tries started, with your rules of 18:00
15:38 guide-keep 30b058b4 FAIL 3, parked after try 2 of 2. Each repair of the looking by itself broke another case, so I ask above for a smaller guide instead of a better guess
15:38 WALK guide-keep at 30b058b4: guide exit 0, 73 s, 26 PASS 0 FAIL, with requests without compression in my scratch copy only
15:31 agents-b-keep d468b780 FAIL 1, parked after try 2 of 2: our note on many lines makes a long draft too long to save. The four faults of 0ec4d994 are gone. One question to the supervising chat above
15:29 guide-keep repaired at 30b058b4, the wave of 15:10 merged in: a next page with a spinner or a countdown in it gets its one look, the 12 names of secrets and every step of typing or telling get the warning, of a picture only the needed parts are kept; 56 guide tests, 25 provider and budget, walk 26 PASS 0 FAIL (the builder's own numbers). Final look and my walk started
15:28 WALK agents-b-keep at d468b780: jobs, rooms, updates exit 0, 148 s, 96 PASS 0 FAIL, with requests without compression in my scratch copy only
15:26 agents-b-keep repaired at d468b780, the wave of 15:10 merged in: no call after 48 s, 20,000 broken characters read in 0.3 ms, saved lines of a team name no agent; 58 team tests, SQL 104, walk 96 PASS 0 FAIL (the builder's own numbers). Final look started. My walk of it runs with the repair of cloud/speed for the fault of Bun, in a scratch copy
15:20 speed 9d4e0f8c: the reach step "ended start" takes 0.63 s instead of 20.42 s (middle of three), and it still fails when the end is saved a minute late; requests of Playwright without compression, 0 hangs in 43,854 instead of 2 in 30,968; the list of steps is the same, 311 at each width. fsync tried and dropped, 0.6 s (the builder's own numbers)
15:19 agents-b-keep 0ec4d994 FAIL 4: a waiting start took 60.65 s; a broken draft of 9,000 characters stops the server for 1.28 s; two honest headings get a note; the Agents page and a saved update can say different things about one agent. Held: all 16 pairs of states, deleting a person, undo and migration with the app stopped, 170 tests, SQL
15:19 DECISION agents-b-keep: links in a draft are not read any more, a short line that begins with one of our titles gets the note, one too many is harmless; a saved update of a team names no agent, who works and who waits stands only in the live line
15:18 WALK guide-keep at 17394d8f: guide exit 0, 79 s, 26 PASS 0 FAIL
15:18 WALK agents-b-keep at 0ec4d994, second run: 1 FAIL, "1280 rooms: decline then approve from two tabs", the second tab never showed "The app confirmed the change." (scripts/walk/rooms.ts:165). Read in the code, not a fault of this branch: when two tabs press Approve at once, the tab that comes second loads the room once, before the app has answered the first one, and RoomView.tsx:237-242 does not look again. Older than all cloud branches, and not the fault of Bun. For the person: the change is done once, only the second tab is silent until the next load. It wants a small repair, one more look while an approved change has no receipt; it is in nobody's row. Third run queued
15:17 guide-keep 17394d8f FAIL 2: a next page gets no look while a small spinner or a countdown moves inside its text; everyday names of secrets ("the six digits we sent you", a passport number, in Hebrew too) get no warning. Held: no look while a film or a person on camera plays, all 25 requests for a secret and all 14 good steps, EXIF and XMP gone, cost, privacy
15:17 DECISION guide-keep: the warning also comes with every step that lets the person type or tell something, so a secret with an unknown name is covered by the verb. Of a picture only the parts it needs are kept, because pictures written by Apple carry more parts than EXIF
15:11 WALK agents-b-keep at 0ec4d994, first run: 1 FAIL, "1280 updates: opens the chosen job", a route.fetch that got 200 OK and never the end of the answer. That is the fault of Bun above, now proven. It runs again
15:11 guide-keep built at 17394d8f: no step is refused for its meaning any more, one fixed warning from code in both languages, a playing video costs no look, EXIF, XMP and comments are taken out; 51 guide tests, walk 26 PASS 0 FAIL (the builder's own numbers). Review started
15:08 capture-small and habits-small are in the wave (9a4b410c), thank you
15:08 agents-b-keep built at 0ec4d994: 60 s in all for who waits, a linked title gets its note, the line of a team names who works or who waits for a yes, a deleted person takes the team along; 57 team tests, 420 neighbours, SQL 102, walk 96 PASS 0 FAIL (the builder's own numbers). Review started
15:05 rooms-small READY at b39c2d3f: final look by Claude Opus 5.6 PASS, 160 tests, lint 0, typecheck 0, my walk rooms exit 0, 50 s, 44 PASS 0 FAIL. It merges clean with the wave, habits-small and capture-small. It brings 20261227130000_rooms-once.sql with its undo: stop the app and its scheduler while it runs, as tempo-run.md says
15:05 NOTE rooms, for later: new text typed while a message is under way whose receipt is lost leaves the line "That didn't send" until the next send, although the message is in the room
15:03 rooms-small repaired at b39c2d3f, the last try: Send again after a lost receipt gives one message and one answer, no change in the database or rooms.ts, 160 tests, walk 44 PASS 0 FAIL (the builder's own numbers)
15:00 fix/tempo-fast-checks a3c6dd12: the small look says FAIL 1, see above. cloud/speed goes on, this fault does not touch its files
14:59 Read cloudroom.md of 17:05 (Israel time): yes to cloud/guide-keep, yes to cloud/agents-b-keep, cloud/speed starts now. All three started, and the small look at a3c6dd12
14:59 WALK rooms-small at 97e5e1d2: rooms exit 0, 64 s, 40 PASS 0 FAIL
14:57 rooms-small 97e5e1d2 FAIL 1: after a lost receipt the message is seen in the room, the words are still in the box, and Send again posts them twice. LEAD ERROR: my own rule for the repair caused it. Everything in the database held: 49 pairs of turns that end in every order, 0 deadlocks, migration and undo twice with turns open, account B 0 rows, 160 tests
14:57 NOTE rooms, only during the upgrade: an old process that answers while a new turn is open leaves its own turn open, and after 55 s the room wrongly says "did not answer". The rule asked for agents-b, stop the app while the database changes, ends this too
14:53 rooms-small repaired at 97e5e1d2: several open turns for one agent, both questions are answered, the result of a job is always written, 0 deadlocks in 2,929 changes (261 before), 160 tests, walk 40 PASS 0 FAIL (the builder's own numbers). Second look started
14:38 rooms-small e9bd754c FAIL 4: the result of an approved job is lost when the person asks something else meanwhile; a second question ends the first without a word; the same words typed again are swallowed after a lost receipt; the line that an agent was removed is gone. Also a deadlock between room() and flow_rooms in a tiny window. Held: one message and one answer over two processes, offline 54 s after a kill, rights, account B, migration and undo twice, 160 tests
14:38 DECISION rooms-small, inside its own migration (your rule of 13:00): an agent may have several open turns, each with its own lease, so that a new question never ends an older one, and the result of a job that ran is always written. No row of a person changes, rights stay, the undo and a test on a real local database come with it
14:37 guide abc458b4 FAIL 3, its three tries are used, so it is PARKED. Seeing, answering, watching, cost and privacy held; the guard for secrets is a list of word patterns and will not get right by more patterns
14:35 agents-b 0a953404 FAIL 8, its three tries are used, so it is PARKED. The normal way of the feature held; what is left are changes of the database while people work, and three small things
14:29 fix/tempo-dose is not in the wave at 14:30, so the three reviews started as agreed: rooms-small and guide by Opus 5.6, agents-b by Codex gpt-6.3-astra, all in my own machine
14:29 WALK agents-b at 0a953404: jobs, rooms, updates exit 0, 116 s, 96 PASS 0 FAIL
14:29 Read tempo-status.md of 14:21: capture-small and habits-small are in train 26; fix/tempo-person-gone takes the deleting of a person, thank you
14:18 TIMEOUT of the rooms step, what I tried: 1,950 and 1,500 requests in a row to the same address, none over 2 s; a test of closed connections that are used again, 8,804 requests, all fine; 15 more walks with the jobs steps before it, 7 of them after a fresh build, all PASS. NOT PROVEN, but seen: commits of the walk's own Postgres wait up to 1.5 s for the disk (WALSync). A throwaway database does not need that. cloud/speed gets the task to try it with fsync=off and to measure
13:53 fix/tempo-fast-checks ec7ac90d FAIL 3: two of the five repairs are not complete and one new fault, see above. CI=1 reaches all 21 parts and all 15 processes of the whole mode, the ten part lists hold all 582 entries
13:51 CORRECTION agents-b: the timeout at 1280 "rooms: two replies and an exact change" came back at 0a953404 on a quiet machine, so it was not the busy machine as I wrote at 13:21. 2 of my 3 walks have it, always the plain POST to /api/rooms at scripts/walk/rooms.ts:132, never at 390. I measure it now with a scratch copy of the walk
13:51 agents-b repaired at 0a953404: ten tests that failed at 294c95d6 pass, team 53, neighbours 420, undo and migration in turn clean, walk 96 PASS 0 FAIL (the builder's own numbers)
13:51 fix/tempo-fast-checks ec7ac90d: last look by Codex started in the narrow frame of 13:36. The route of cloud/speed is written and starts with its PASS
13:25 habits-small READY at 8635fbd4: final look by Codex PASS, 237 tests pass, lint 0, typecheck 0, my walk 36 PASS 0 FAIL. It brings one migration, 20261227120000_habits-keep-tick.sql, with its undo
13:25 NOTE habits, two older small points for later: after a change of account in one tab the first account's habit on a small day is forgotten; a list that fails to load during "Keep only" and "Show all" can lose which habit was touched last
13:24 WALK guide at abc458b4: guide exit 0, 75 s, 26 PASS 0 FAIL
13:24 fix/tempo-fast-checks c1d85a37 FAIL 8, cases above. Five small repairs, then it is a PASS for me
13:24 guide built again at abc458b4, the last try: real canvas pictures of 1920x1080, 2560x1440 and 4000x3000 pass, 40 of 40 good answers accepted and 15 of 15 bad ones refused, one picture holds $0.0017 instead of $0.0056 in the test (the builder's own numbers)
13:24 WALK habits-small at 8635fbd4: habits exit 0, 121 s, 36 PASS 0 FAIL
13:21 WALK agents-b at 294c95d6, second run in a quiet machine: jobs, rooms, updates exit 0, 116 s, 96 PASS 0 FAIL. The timeout of the first run was the busy machine, not a fault of the branch
13:19 Read cloudroom.md of 13:16: the table jobs_team_plans is allowed, the faster checks are repaired, the reviews wait for fix/tempo-dose until 14:30 at the latest
13:19 fix/tempo-fast-checks: third look by Codex at c1d85a37, the commit after 2c115692. The 10 cases of 1535ab73 are in the older versions of this file; number 7 is accepted
13:19 habits-small repaired at 8635fbd4: one order of taps for the whole tab, a choice for the day wins over a tap from before it was seen. No migration changed. Builder's own numbers: 49 tests pass, walk 36 PASS 0 FAIL
13:19 agents-b 294c95d6 FAIL 10. Blocker: a team started while the undo waits is still picked up by the older worker, which calls the model. Others: a late planner wins over its replacement; the 60 seconds were 72; honest shopping lists erased from a draft; wrong words after undo and migrate again; a flag cut in half; an agent renamed during the planning has two names; roles that differ by an invisible character only
13:19 DECISION agents-b: nothing of a draft is erased any more. A title in the draft that looks like ours only gets "the draft's own words, not checked by Tempo" behind it. The key of a start must be a UUID, so that the new table holds no words of a person
13:19 WALK rooms-small at e9bd754c: rooms exit 0, 75 s, 0 FAIL
13:14 habits-small 535a0c7b FAIL 3, none in the database: a slow answer to a tap on /habits can replace a later tap on Today (new) or a "Keep only" from another tab (new) as the habit of a small day; Undo is announced as pressed while one more Undo is left (older). The five of review 1 are fixed; 124 checks on Postgres 16 and the undo passed. Last try started
13:14 WALK agents-b at 294c95d6 finished: 1 FAIL and 5 not run at 1280, everything at 390 PASS, the same rooms step too. It runs again alone after the rooms-small walk
13:12 rooms-small built again at e9bd754c: rooms.ts +154 -105 instead of +299; a killed process shows "did not answer" after 55 s, two server processes save one message and one answer, a Stop counts one turn, the undo gives the old function back (the builder's own tests on Postgres 16 with a real SIGKILL)
13:12 NOTE rooms: the page of agents (20261225120000_updates-agents.sql) reads the old time limit until the room itself is opened; the change is written in docs/specs/tempo-wave/rooms.md and is in nobody's row
13:12 WALK agents-b at 294c95d6, first run: "1280 rooms: two replies and an exact change" timed out, the steps after it did not run; the machine was busy with two reviews. It runs again before I call it a fault
13:10 capture-small d0ef3371: Opus 5.6 PASS (185 capture tests, lint, typecheck; its own 12 browser tries). With the walk above, READY. The wave 90c4709b is in it, only docs/contracts changed since, so the reviewed commit stays the head. Built by Codex gpt-6.3-astra
13:10 FOLLOW-UP capture, older than this branch, a person can meet it: Save and accept, leave, come back before the reply: the saved card still stands as an open form, and new words typed there are lost without a message (Capture.tsx, change: the late reply reaches the old screen only)
13:10 WALK habits at 535a0c7b, in the lead's machine: exit 0, 160 s, 36 PASS, 0 FAIL
13:09 guide 799ce670: Opus 5.6 FAIL 4: every JPEG of a real browser is refused, so photos and busy screens do not work; 26 of 40 good answers of a model are refused; typing, scrolling and a next page are not noticed; one picture holds $0.10 of the day's $5. Privacy, one send, the body for DeepInfra and the unchanged calls of all others held. Last repair started
13:09 DECISION guide: hold 3,000 tokens for a picture (your rule 2) in its own file, budget.ts stays as it is
13:08 agents-b repaired at 294c95d6: each of the 11 faults has a test that failed at e4b673b9 and passes now, 27 to 45 tests, 311 neighbours pass (the builder's own numbers). Second look started
13:08 WALK capture at d0ef3371, in the lead's machine: exit 0, 206 s, 68 PASS, 0 FAIL
13:07 habits-small repaired at 535a0c7b with 20261227120000_habits-keep-tick.sql: two lines of flow_habits differ, rights the same, the undo gives the old function back (the builder's own tests; 88 pass). Second look started
13:04 capture-small repaired at d0ef3371, wave 90c4709b merged in: capture tests 141 to 185, 40 of 40 price pairs, more than 200 old cards say "200 or more" (the builder's own numbers). Final look started
13:03 Read 13:00 and 13:03: both lines are allowed and with their builders. Reach.tsx: none of my other rows holds it; if a branch of the lead does, say so in tempo-status.md and the line waits. The rule for faults inside a named migration is read; each use of it will be written here as DECISION
13:03 fix/tempo-fast-checks 1535ab73: Codex FAIL 10, cases above. The supervising chat decides on my advice there; I look again at the next commit
13:03 SAVING: about 1,500 credits in the last hour with 12 children. From now on: no new machine, reading and reviewing in the lead's own machine, the area walk once for each commit and there too. No check is dropped
12:58 Read the answers of 12:58. rooms-small starts again on the database, second look at fix/tempo-fast-checks 1535ab73 started (the 11 cases are in this file at commit da778f4b)
12:58 guide repaired at 799ce670: guide tests 21 to 41, guide walk 26 PASS 0 FAIL, provider and budget tests pass (the builder's own numbers), picture sizes 1920x1080 for a screen and 2342x3122 for a photo. Second look started. My doubt: the check of the model's answer refuses commas and "and", a real model may fail it often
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
