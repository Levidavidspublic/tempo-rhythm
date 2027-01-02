# Goal 16, half B: direct two agents

status: part 1 (the report below) done; part 2 (the smallest cut) built, repaired after the first review (try 2)
branch: cloud/agents-b, from the wave at `10852ff1`

# Part 2: what was built

One goal on the page Jobs goes to the Coach and the Conductor of a room, each with its role from that room. A team is three rows in `harness_runs`: the goal, and one job for each agent.

| | Now | Test that failed first |
|---|---|---|
| B1 | One goal, two different parts, two roles. Only a room with both agents and two different roles can be chosen | "one goal makes one parent and two children with different roles" |
| B2 | Jobs and the page of agents name each agent, its role and its part | "the map names each agent, its role and its part" |
| B3 | A needed yes and the end reach Notifications once each. Start and the 15 minutes stay on the page of agents | "a needed yes and the end reach the inbox once, also with two ticks" |
| B4 | The plan names the one step that waits. The yes counts for that job, version and step | "a marked step waits; an old version or another step's number does not start it" |
| B5 | Stop one, also while it waits. The other ends its part | "one child stops with step 1 kept, the other finishes, also with a new worker" |
| B6 | One draft. Code writes who made what and what is missing, above the text of the model | "one draft says who made what and names the stopped agent's missing steps" |
| B7 | Each start has a key. Repeated ticks double nothing. Account B gets `missing` | "the same start twice makes one team; B gets missing; eight ticks make one draft" |

## How the tests were checked

- On the code of the wave 23 of 27 tests fail. Without the migration they fail because the function is not there.
- So ten single faults were put into a scratch copy, one at a time: no parking, any step number accepted, no waiting step, no key, no lock on the parent, a yes that survives Stop, a second end after Undo, a parent that never stops, a draft for each agent, a second plan for the same start. Each made at least one test fail. The unchanged copy passed.
- The walk found two faults on the screen, each fixed after a failing test: "waits for your yes" stayed after the yes, and again after the draft.

- An old walk step meets the new rule. `scripts/walk/updates.ts:222` says that this person has no message of kind `job` at all. That is now true for single jobs only. The file is not in this ticket, so it is unchanged. The jobs walk checks that only the team wrote messages, and then removes those rows of its own.

## Try 2: what the review found

Each test failed on `e4b673b9` and passes now. All are in `tests/unit/wave-jobs-team.test.tsx`.

| | Rule now | Test |
|---|---|---|
| 1 | The undo stops every team that is not over and leaves a guard: the older product can start none of its jobs, by no operation | "the undo leaves no team that the older product can move, in any state, and the migration puts each one back" |
| 2 | The undo keeps each state in `undone`. The migration puts it back exactly, twice in a row | the same, and "one done and one stopped, then the undo and the migration before the join: the team is joined" |
| 3 | Roles are compared with Unicode white space made one and none at the ends (try 3 adds the format characters, and keeps the saved role) | "roles are compared without the white space that nobody sees" |
| 4 | One start key is planned once. Who comes beside it waits for the same team. A failed planning frees the key, a dead one after 15 minutes | "one start key is planned once, and a failed or dead planning gives the key back" |
| 5 | The draft names the cause: stopped, had failed and was then stopped, or "did not finish" | "the draft names the real cause when an agent did not finish", "the draft says that an agent had failed before it was stopped" |
| 6 | A line says that all above it is from Tempo. Titles like ours were erased; try 3 replaced that | replaced, see 6 and 7 of try 3 |
| 7 | Every cut is between whole characters. The server makes the short labels, SQL cuts nothing any more | "long names, roles and goals are cut between whole characters, in the draft and in every update" |
| 8 | A message goes, or closes, when its job goes on, stops or ends. An answer and a tick wait for each other | "a question that has its answer leaves the messages, for that job and step only" |
| 9 | `Reach.tsx` keeps the target of a job message. Jobs opens the team for its own id and for those of its agents | "a message opens the team it speaks of, under four newer jobs, at 390" and "at 1280" |
| 10 | After Yes and Stop the focus goes to the next button of that agent, or to the goal. The state line says the change, once | "after Yes and after Stop the focus stays in the team, at 390" and "at 1280" |
| 11 | The state line says what each agent does | "the heading says the real state, for every combination of the two" |

## Try 3: what the second review found

Each test failed on `294c95d6` and passes now, in the same file. Twelve single faults in scratch copies each made one of them fail, or never end.

| | Rule now | Test |
|---|---|---|
| 0 | `jobs_team_plans` holds ids and times only, is closed for everyone but the server, and goes with its person. A start key is a UUID, or the start is refused | "the place of a start is closed, holds no words, and goes with its person and with the undo", "one start key is planned once…", B1 |
| 1 | The undo and the migration first take every lock, in one order, and then look. The guard refuses a status that works and also a lease | "beside the undo and beside the migration no request puts a team to work", "the undo and the migration never lock each other out with the work of every day" |
| 2 | The undo leaves finished jobs alone. The migration takes back what the older tick said meanwhile | "after an undo, a tick and the return the page says the real state" |
| 3 | For the comparison every character of Unicode Cf counts as nothing. The saved role is the person's own | "roles are compared without the white space that nobody sees" |
| 4 | Only who holds the lease now saves the plan or frees the place. Who comes too late gets the team, or "try again" | "a planner that comes back too late changes nothing" |
| 5 | 60 seconds by the clock. The pause grows from 250 ms to 2 seconds, so about 30 calls | "who waits for the plan of another start waits a minute at most, with few calls" |
| 6, 7 | No text of a draft is erased. A line that is one of our titles gets "(the draft’s own words, not checked by Tempo)" behind it | "the draft keeps every word, and a title like ours says whose it is", B6 |
| 8 | The page of agents uses the same short labels as the saved updates | "long names, roles and goals are cut between whole characters, in the draft and in every update" |
| 9 | A missing label falls back to the name. An odd row keeps the words of every job and stops nobody else | "a row without labels has its name, and an odd row never stops the updates of the others" |
| 10 | A team keeps the agents its plan was made with, everywhere. If an agent or the room is gone, the start is a conflict | "a team keeps the agents that its plan was made with, everywhere" |

**The order of the locks:** `harness_runs`, `update_settings`, `jobs_team_plans`, `agent_updates`. The tick of the updates goes from the jobs to the settings, so a start takes a light lock on the jobs first. The place of a start hangs on the row of the settings and not on `auth.users`: dropping a table with a key to `auth.users` locks every account, and that tick already holds one.

Run the undo in one transaction. Its first statement refuses anything else.

## Branch agents-b-keep: what the final looks found

Tested on the code of `0a953404` first, in the same file. Try 2 changed b, c and d, each after a test that failed on `0ec4d994`.

| | Rule now | Test |
|---|---|---|
| a | The app and its scheduler are stopped while the migration or the undo runs. Both say so in the first line. The locks and the guard stay: the guard is what keeps the older product from going on with a team later | "the migration and its undo say first that the app and its scheduler are stopped" |
| b | A start that waits for another one answers within 60 seconds, from the first line of `startTeam`. A call takes 10 seconds at most and is not tried again. The clock is read before and after every pause, and no call begins after second 48 | "a start answers within 60 seconds in all, from its first line, with few calls" |
| c | A line of at most 80 letters whose letters begin with one of our titles gets the note, whatever follows. At most ten lines get it. Our own line above the draft speaks for all of it, also where a note does not show. Nothing is erased, and no pattern gets slow on a broken draft. When the page would pass the 12,000 characters of the database, our own names, roles and parts are cut at 60 characters instead of 200, and at 40 when that is not enough. Both agents always have their number in front, "1. " and "2. ", in both lists: names are not compared, because two can look the same and be written differently | "the draft keeps every word, and a title like ours says whose it is", "a broken draft of any length is read at once", "ten lines at most get the note, and the draft with its lists fits the database", "our line speaks for every heading of the draft, also when a note does not show", "two agents always have their number, in both lists and in every sentence" |
| d | A saved line of a team says what happened, "Work on “Dinner” went on.", and names no agent. Who works and who waits stands in the live line of the page of agents, which is worked out each time, and in the updates of the agents themselves | "the line of a team names who works now, and else who waits for a yes", "after an undo, a tick and the return the page says the real state" |
| e | The owner of `jobs_team_plans` keeps DELETE. A deleted person leaves nothing in the tables of a team. This held before; the test is new, and fails when the right or the link is taken away | "a deleted person takes the team, the plan under way and the messages along" |

**One note too many is harmless.** "What is missing in the kitchen" is an honest heading of a draft and gets the note too. The note is true of every line of a draft, so links and pictures are not read any more. Without a note stay: a title after other words or after a picture, a title whose link address makes the line longer than 80 letters, and the text of an HTML picture. The line "Tempo wrote everything above this line. The draft below, with its headings, is the agents’ own words, not checked by Tempo." stands above all of them.

A press in the moment the page was drawn could lose the focus after Yes or Stop. It was there before the safety rules, about once in 14 to 24 tries on a busy machine. The focus is now set while the page is drawn: "a press in the moment the page is drawn keeps the focus too".

The model has its own limit for each answer (`provider.ts`, 180 seconds). So the start that plans can take longer than the one that waits for it, which then hears "Please wait".

All words of a model in a team pass one function: `said` in `apps/web/lib/harness/team.ts`. The rules below stand right behind it, at each of the four places.

### The safety rules of a team

A team is a job and gets what a job has (`dose.md`). The helpers are those of `coach.ts`: `saidOf`, `checked` and `askOr`. The tests begin with "safety:".

| | Rule |
|---|---|
| Start | The help panel stands in front of "Plan it for two" (`HelpFirst`, the same one as for a job). Nothing is sent while it stands |
| Plan | An emergency in the goal fails before any call and claims no place. A part that says a medicine counts as not given: one second try, then "unavailable". A mark of the model is "unavailable" at once |
| Step | As a step of a job. What was said is the goal of the team and the part of the agent |
| Join | An emergency in the goal, in a result of either agent or as the mark makes the page the help text alone, without our lists, so the page still knows it. A draft that is Tempo's own medicine text stands alone too. When the goal speaks of a dose, Tempo's sentence stands above our lists and counts into the 12,000 characters |
| Page | A draft that is the help text shows the help panel under its card |

**Who wrote what stands in our own lists.** Names, roles and the goal are the person's words, or the name that Tempo gave a built-in agent. The steps are the fixed sentences of `planner.ts`; a model only chooses among them. The part of an agent is the one thing a model wrote. It is checked in `planTeam`, before it is saved. A team that was planned before this rule keeps its parts as they are.

## Where it differs from the plan below

- The key is called `team_key`, not `once_key`.
- The two lists stand above the draft, not under it. So nothing in the model's text can hide them. Its own sections with the same names stay, and their titles say whose they are.

## Known limits

- The plan's own first yes does not go to Notifications. The person is looking at it. The page of agents shows it.
- A question that waited in Notifications at an undo is asked again by the first tick after the migration.
- A message about a job that is gone opens Jobs with the line "This job no longer exists".
- After a lost answer and a reload, the same goal typed again makes a second team. The page Jobs keeps no drafts, so there is no place for the key.
- `updates_clip` of the wave still cuts the names of rooms and single jobs by code point. A team does not use it.
- Someone who plans the same start again after the server died waits up to a minute, then hears "Please wait". A changed goal has a new key and starts at once.
- Accept, then Undo of the draft: no second "finished" in Notifications.
- After the draft a stopped agent cannot go on. That needs a new goal.
- A child whose model call fails becomes paused, as every job does. The join waits until the person resumes or stops it.
- While it is undone, the older code shows a team as three stopped jobs. Its Resume button is there and is refused.
- `insforge/undo/jobs_team.sql` keeps the new columns, so nothing saved is lost.

UNKNOWN: how well a real model splits a goal and joins two parts (only the fake one was used), a real 15 minutes, a real push message.

# Part 1: the report

**The pieces work, but not on one goal.** Rooms have agents with roles, a yes for one exact change, and Stop. Jobs have saved steps, survive a closed tab, and end in one draft. Nothing connects them: two agents never share one goal in parts, and nothing joins what they made.

## How it was tried

- The production build, `next start`, a local Postgres 16 with every migration, `AI_PROVIDER=fake`, signed in with the emailed code, at 1280 (person a) and 390 (person b).
- A throwaway copy of `scripts/tempo-walk.ts` outside the repo, with its own steps. Changes to the copy: it can hold a fake answer back (it delays the local `ai_budget` call), and it can kill and restart the web server.
- Every line below was read back from the tables. Both widths gave the same result, apart from the order of two agents that work at once.
- The clock of the tick was moved for "15 minutes later". Nobody waited 15 real minutes.
- The fake model gives fixed sentences. So this proves who was called and what was saved, never how good an answer is.

Room "Market": `@conductor` with the role Planner, `@coach` with the role Checker, both set on the screen.
Goal: `Plan a small street market for Sunday. שוק קטן ביום ראשון`. The Hebrew came back unchanged everywhere.

## What works today

| | State | In one line |
|---|---|---|
| B1 | PARTLY | Only when the person names both agents. Both get the same text, nobody gets a part |
| B2 | PARTLY | Role and state show in the room. The page of agents shows no role and no part |
| B3 | PARTLY | Start, on time, needs a yes and end are written without asking, on one page only |
| B4 | PARTLY | Works for one app change in a room. A job has one yes for the whole plan |
| B5 | PARTLY | Works while the server keeps running. After a restart, Stop does nothing |
| B6 | MISSING | Nothing joins two agents, and nothing says what is missing |
| B7 | PARTLY | Closed tab, reload and account B hold. A restart loses the work, a repeated request doubles it |

### B1 one goal reaches two agents: PARTLY

- Tried: sent the goal in the room without names. Rows in `room_messages`: 1 human, 1 `conductor`. The coach was not asked.
- Tried: `@conductor @coach` and the same goal. Rows: 1 human, 1 `conductor`, 1 `coach`.
- Tried: the goal on the Jobs screen. Rows: 1 `harness_runs`, 2 `harness_steps`. Neither table has a column for an agent.
- Does it: `apps/web/lib/server/ops/rooms.ts:121` (`pickTargets`), `rooms.ts:501` (both at once), role in the prompt at `room-adapters/builtin.ts:65`.
- Stops at: `rooms.ts:129`, without a name only the conductor answers. Every agent gets the whole message as it is, there is no split. `insforge/migrations/20261223160000_jobs-harness.sql:2`, a job has no agent.

### B2 who does what: PARTLY

- Room screen: `Conductor @conductor Planner Ready`, `Coach @coach Checker Ready`.
- Page of agents: `Coach · Resting · Market 1280 · Coach answered in "Market 1280". It is resting now.` No role, no part of the goal.
- Two jobs both show there as `Tempo`.
- Does it: `components/rooms/AgentStrip.tsx:83`, `components/flow/AgentMap.tsx:170`.
- Stops at: `20261225120000_updates-agents.sql:304` (name `Tempo`, and for a room only its title).

### B3 updates without asking: PARTLY

- Tried: both answers held back, tick at T twice, at T+15 min twice, then released, tick at T+16 min twice.
- Rows in `agent_updates`: `start` x2, `working` x2 ("It started 15 minutes ago and has not answered yet"), `done` x2. Never one twice.
- A card that waits: one `needs_yes`, "Conductor needs your yes in "Market 1280". Until then it waits."
- Does it: `lib/server/ops/flow/updates.ts:17`, `20261225120000_updates-agents.sql:149` (on time) and `:45` (once).
- Stops at:
  1. A turn that begins and ends between two ticks gets only `done`, no `start`.
  2. The updates stay on the page of agents (`AgentMap.tsx:138` says so). `announceJob` in `lib/server/ops/flow/reach.ts:60` was built for "a job is done or needs a yes", and **no product code calls it**. `coach_outreach` had 0 rows of kind `job`, and Today showed nothing.
  3. A built-in room agent is cut off after 120 seconds (`20261221080000_tempo-rooms.sql:56`, `rooms.ts:376`). So its 15-minute update appears only when a test moves the clock.

### B4 one step waits for a yes: PARTLY

Room, `@conductor` may write to the local paper app. Two messages, so two cards with the same words:
- Before a yes: both `pending`, no receipt from the app.
- Wrong digest: 409 `stale`. The older `decide` route: refused.
- Double click on Approve, then the same yes twice more: card one `approved` with one receipt, one "The app confirmed the change." Card two still `pending`, then declined, with no receipt.
- Does it: `20261225110000_rooms-agent-apps.sql:12` (guard), `:76` (digest), `:79` (only once), `lib/server/ops/room-apps.ts:86`.

Job:
- No yes: two ticks later still `waiting`, 0 steps. Old version: 409. Two yeses at once: one 200, one 409.
- Stops at: `20261223160100_jobs-checkpoint.sql:58`. The yes is for the whole plan. After it, every step runs. No step can wait.
- After the yes in a room the agent does not go on: only the two system lines follow.

### B5 stop one, the other goes on: PARTLY

- Tried in the room: conductor answered, coach held back, pressed "Stop @coach". Rows: the conductor's answer, `Stopped @coach.`, both `idle`. No late answer from the coach. Its 3 earlier answers were kept.
- Tried with two jobs: one stopped after step 1 of 2, tab closed, three more ticks. Rows: `stopped`, 1 finished step with its result kept; the other `done`, 2 of 2.
- Does it: `rooms.ts:548`, `20261223160100_jobs-checkpoint.sql:59`.
- Stops at: `rooms.ts:174`. Running calls live in the server's memory. After a restart Stop answers `{"stopped":0}` and both agents stay `working`. A room turn is all or nothing, so a stopped turn has no finished part to keep. Two jobs are two goals, not one.

### B6 one joined result: MISSING

- After both answers: 0 `flow_proposals` from rooms, 0 messages with an artifact.
- Asked by hand, "@conductor join what you made": one more chat answer. Nothing in the code adds who made what, or what is missing.
- A finished job makes one draft page (`20261223160100_jobs-checkpoint.sql:42`), from one worker, without names. The stopped job made no draft.
- Stops at: `rooms.ts:503`. The turn ends with the separate answers.

### B7 it survives, B sees nothing, nothing doubles: PARTLY

| Tried | Read back |
|---|---|
| Tab closed while both agents were held | Both answers saved: 3 new rows. After reload 19 of 19 messages on the screen |
| Jobs with the tab closed | They went on to the end |
| Web server killed while both were held | Only the human message. Both agents `working`, no answer ever comes (`rooms.ts:329` runs inside the request) |
| Double click on Send | One message, one answer |
| The same request twice (a retry after a lost answer) | **2 messages, 2 answers.** The `post` operation has no key (`rooms.ts:936`) |
| Every tick twice, two at once | No update, step or draft twice |
| Account B, screen | "This room isn't here. It may belong to another account." |
| Account B, API and SQL | room `null`, post `no_room`, change 404 `missing`, map and list without the room |

## The plan: a team is three jobs

One goal becomes a **parent job** with two **child jobs**, one for each agent of a room. All are rows in `harness_runs`, so the tick, leases, saved steps, versions, Stop, Resume, the draft and the updates are the ones that exist. The agents, roles and instructions come from the room. No new table, no second runner.

1. On Jobs the person writes one goal and picks a room with two agents. One model call gives each agent a part and one to five of the approved steps.
2. One yes starts both. Until then nothing runs.
3. A marked step does not run. The child becomes `paused`. The yes carries the job, its version and the number of the step.
4. Stop on one child uses the existing `stop`. The other goes on.
5. The parent is parked while the children work (`lease_until = 'infinity'`, so the claim passes it by). When both are over and at least one is done, the next tick joins them into one draft.
6. **Code, not the model, writes the two lists under the draft**: who made what, and what is missing because of the stop.

Tried on a scratch Postgres, no code kept: a parked job is not claimed and a freed one is; a trigger on `agent_updates` can put in the agent's name and queue one `coach_outreach` row; a second tick doubles neither. Also seen: `stop` on a paused job gives `conflict` today, so the new function must allow it.

### What is missing, and the test that fails first

All in a new file `tests/unit/wave-jobs-team.test.tsx`, on a real local Postgres like `wave-updates.test.tsx`, plus new steps in `scripts/walk/jobs.ts`.

| | Test that fails first | Files |
|---|---|---|
| B1 | "one goal makes one parent and two children with different roles" | migration, `lib/harness/team.ts` (new), `lib/server/ops/flow/jobs.ts`, `lib/ai/fakes/jobs.ts`, `components/flow/Jobs.tsx` |
| B2 | "the map names each agent, its role and its part" | migration (wraps `flow_updates`), `components/flow/JobTeam.tsx` (new) |
| B3 | "a needed yes and the end reach the inbox once, also with two ticks" | migration (trigger, uses `flow_reach`), one sentence in `components/flow/AgentMap.tsx` |
| B4 | "a marked step waits; an old version or another step's number does not start it" | migration, `JobTeam.tsx` |
| B5 | "one child stops with step 1 kept, the other finishes, also with a new worker" | migration, `JobTeam.tsx` |
| B6 | "one draft says who made what and names the stopped agent's missing steps" | migration, `team.ts`, `jobs.ts` |
| B7 | "the same start twice makes one team; B gets missing; eight ticks make one draft" | migration (a key for each start) |

**Migration: yes, one.** `insforge/migrations/20261227110000_jobs-team.sql`, undo `insforge/undo/jobs_team.sql`.
- `harness_runs`: `parent uuid`, `agent jsonb` (handle, name, role and instructions as they were at the start), `once_key text`, unique for each person.
- `harness_steps`: `asks boolean`, `allowed_at bigint`.
- `flow_jobs` is wrapped by renaming, as the two wave 2 files of jobs did.

**MAY TOUCH I ask for**
- New: the migration and its undo, `apps/web/lib/harness/team.ts`, `apps/web/components/flow/JobTeam.tsx`, `tests/unit/wave-jobs-team.test.tsx`
- Changed: `apps/web/lib/server/ops/flow/jobs.ts`, `apps/web/lib/harness/coach.ts` (export `ask`), `apps/web/lib/ai/fakes/jobs.ts`, `apps/web/components/flow/Jobs.tsx`, `apps/web/components/flow/AgentMap.tsx`, `apps/web/components/flow/areas/jobs.css`, `scripts/walk/jobs.ts`, this file

**Files that another open branch may touch**
- `scripts/walk/jobs.ts`: `cloud/speed` (waiting only). I only add steps at the end.
- `lib/harness/coach.ts`, `AgentMap.tsx`, the updates SQL: `fix/tempo-updates-small`. `tempo-status.md` says its route is written and names a job fault in it. It is not on GitHub, so its files are UNKNOWN.
- `Jobs.tsx`, `jobs.css`: the wave 4 look branches on the server, UNKNOWN for the same reason.
- Not needed: guide, habits, capture, Today, menu (`App.tsx`), Calendar, Pages, Projects, Memory, Skills, `components/rooms/**`, `lib/server/ops/rooms.ts`.

### Size, and the smallest cut

Estimates, not measured:

| | Product lines | Tests and walk |
|---|---|---|
| Whole plan | about 570 | about 330 |
| Smallest cut | about 400 | about 200 |

The whole plan is over 600 with its tests. **I advise the smallest cut.** It still covers B1 to B7:
- exactly two built-in agents, from a room that exists
- the step that waits is fixed by a rule in code: a step that drafts a message, or else the last step of the second agent. The whole plan lets the person mark steps
- updates stay on the page of agents, so no inbox and no change to `AgentMap.tsx`

### Left out

- Writing to an app from a team. A team only drafts. App changes stay in rooms, where the exact yes already works.
- Three or more agents, webhook and Executor agents, agents that answer each other, "stop all", a schedule.
- Two faults in rooms that are there today: agents stay `working` after a restart, and the same request twice is saved twice. The team does not use that path. They need a small branch of their own on `rooms.ts`.

### For the lead to decide

1. The whole plan or the smallest cut. My advice: the cut.
2. Is the rule for the step that waits good enough, or must the person mark it?
3. Does "gets an update without asking" need Today and the inbox? Then add the B3 trigger to the cut, about 15 lines, and the sentence in `AgentMap.tsx`.
4. The files under MAY TOUCH.

## UNKNOWN

- How well the real model splits a goal and joins two parts. Only the fake model was used.
- A real 15 minutes of work.
- The files of `fix/tempo-updates-small` and of the wave 4 look branches.
- The machine is arm64, so Bun 1.3.9 is the `linux-aarch64` build and not the x64 one in the route.
