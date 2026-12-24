# Updates area: results (goal 10)

status: ready for review. The builder does not mark this work as passed. A reviewer does.
branch: wave3/tempo-updates  base: `ebc5e48`

A working agent says how it is going without being asked: when it starts, every 15 minutes while it works (15, 30, 60 or not at all), when it needs a yes, and when it is done. `/agents`, "Who is doing what", shows every job and every room agent.

## How it works

- **Tables:** `agent_updates` and `update_settings`. Row security is on, with no direct grants. Migration `20261225120000_updates-agents.sql`, undo `updates_agents.sql`.
- **The tick:** `updatesTick(now)` calls `flow_updates('_tick')`. It locks each person's settings row. A second tick beside it leaves that person alone. The unique key `<who>:<run>:<kind>:<moment>` is the second guard.
- **One run of a job** is `version - completed`. A finished step adds one to both, so the number stays the same while the job runs and is new each time it starts, waits or ends. Nothing had to change in jobs.
- **One run of a room agent** starts with the first tick that sees it working. It ends when it rests, fails or leaves, or when it has given an answer and works on the next one.
- **Sentences** are put together in SQL from the plan, the finished steps and the state. The reason of a paused job is not repeated, because a model wrote it.
- Jobs, rooms and proposals are read without a lock, so a tick never makes the jobs worker skip a turn.

## What it says

| Moment | Example |
|---|---|
| start | I started “Garden checklist”. Step 1 of 3 is “List options and trade-offs”. |
| start, after a pause or a stop | I picked up “Garden checklist” again at step 2 of 3, “Put the steps in order”. So far 1 step is finished and 2 are left. |
| working | I am on step 2 of 3 of “Garden checklist”: “Put the steps in order”. So far 1 step is finished and 2 are left. |
| needs a yes, plan | The plan for “Garden checklist” is ready. I need your yes before I start. |
| needs a yes, paused | I paused “Garden checklist” with 1 of 3 steps finished. The job says why, and I need your yes to go on. |
| done | I finished “Garden checklist”, all 3 steps. There is a draft for you to check. |
| done, stopped | “Stop me” is stopped with 1 of 2 steps finished. What I finished is saved. |
| done, not now | You said not now to “Later”. I have not started it. |
| done, undone | You took back the draft from “Garden checklist”. The job is over. |
| room, working | Scout is still working in “Trip”. It started 15 minutes ago and has not answered yet. |
| room, needs a yes | Scout needs your yes in “Trip”. Until then it waits. |
| room, done | Scout answered in “Trip”. It is resting now. |
| room, failed | Scout ran into a problem in “Trip”. It is not working now. |

## Choices for the reviewer

1. `settings` also gives back `version`, and a change must send it. wave3.md's table does not list it, but its rules for all four areas ask for it. A second tap for the same choice answers with the setting, not `stale`.
2. `list`'s `before` takes a time or the id of the last update on the page. Updates of one tick share their time, so a time alone can lose some between two pages.
3. `_tick` also gives back `failed`, the number of people whose updates went wrong. The others still get theirs.
4. A job that started and finished between two ticks gives one update, `done`. The missed start is not written afterwards.
5. A finished job whose draft still waits shows "Needs your yes" on the map. Its update is `done`.
6. The map shows all that works or needs a yes, every room agent, and the ten newest resting jobs. The rest stays on Jobs.
7. An agent in a room that is still marked as working five minutes past its own time limit was left behind by a server that went down. It counts as "did not answer in time". A webhook agent may answer later, so it does not.
8. Work that was over before this migration gets no update.
9. While the first answer loads, the empty sentence is in the page but hidden, because `tempo-wave3-base.test.tsx` looks for its words.

