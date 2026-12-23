# Tempo Flow weekend loop

> **State: DRAFT 2, 23 December 2026. The eight goals and the days are agreed. The build has not started.** Nobody builds until this line says GO.
> Read with [tempo-wave.md](tempo-wave.md): it holds the tables, server operations, file ownership and migration numbers.
> **AMIT** = his words or decision. **DECISION** = the lead's choice, for him to correct. **UNKNOWN** = not checked.

## 1. The goal line

**AMIT, 23 December:** Notion and Muse combined, designed as a proactive executive function coach for adults with ADHD. The eight goals are for the first overnight run, ready to try on Thursday morning. Agent rooms, progress updates and bring your own key come by Sunday or Monday.

A tester signs in and does all of this without help, with a real AI model:

1. **Empty their head.** The mess becomes tasks, events and notes. They accept what they want.
2. **Get a day that fits.** Three main things, with times.
3. **Hear from the coach first.** A morning plan, a nudge when something should start, an evening wrap-up.
4. **Say "I'm stuck".** One tiny next step.
5. **Have a bad day.** The plan shrinks to three small things, with no shame.
6. **Use pages like Notion.** Type, drag blocks, add checklists, link pages. The coach can build and change a page too.
7. **Be remembered.** Tell it once and it knows next week. They can see and fix what it knows.
8. **Give it a job.** It works in the background, asks before it acts, and reports back.

By Sunday or Monday, also:

9. **Agent rooms.** People and several agents share one conversation, with one brief.
10. **Progress updates.** A working agent says how it is going without being asked.
11. **Bring your own key.** Add a key, test it, and see on each answer that it was used.

## 2. The days

| When | New | Always |
|---|---|---|
| Night of Wednesday 23 | Wave 0, then wave 1: goals 1 to 8, then fixes | |
| Thursday 24 | Amit tries the eight. Wave 2: what he and the tests found, then depth | |
| Friday 25 and Saturday 26 | Wave 3: rooms, progress updates, bring your own key | 1 to 8 still pass |
| Sunday 27 | A new tester's first five minutes, then polish. Nothing new after noon, except finishing 9 to 11 | everything so far still passes |
| Monday 28 | Testers get it. Fixes, and anything left of 9 to 11 | everything passes |

A day that slips does not stop the next one. The miss is named in that day's report.

## 3. The loop

```
  6 branches, 3 on each of 2 machines, all from one contract commit
        |
  the other model reviews each branch
        |
  merge all 6 together
        |
  every check, then sign in and look ---PASS---> next 6 branches
        |
  each failure takes the next free slot, before any new feature
```

- At least three loops. At most six branches are building at any time.
- After three rounds with no progress on one item, it is parked and named in the report. Everything else goes on.
- A merge that fails its checks does not reach the test link. The link stays on the last merge that passed.

## 4. Who does what, and where

**AMIT:** up to six Git trees at the same time, each on Astra or Opus 5.6, on boat.

| Role | Who | Where |
|---|---|---|
| Lead: contract, wave 0, merging, checks, reports | the Tempo chat (Opus 5.6) | its own cloud machine and boat |
| 3 builders | Opus 5.6, on the Claude subscription | boat machines A and B |
| 3 builders | GPT-6.3 Astra, on the Codex subscription | boat machines A and B |
| Reviewer | the model that did not write the branch | same machine, separate session, read only |

**CHECKED on 23 December** by starting one machine for a few minutes:

- Two machines may run at once and both were free. Each has 4 cores and 8 GB of memory.
- Claude Code and Codex are signed in there with subscriptions. Opus 5.6 and Astra each answered a one-word test.
- The machine can read this repo. It has Docker and Chrome. It has Bun 1.3.14 and no Postgres, so the setup step installs Bun 1.3.9 and Postgres 16.
- The machine also carries pay-per-use key names (`OPENAI_API_KEY`, `MISTRAL_API_KEY`).

Rules that follow from that:

1. **No pay-per-use coding.** The start script removes `OPENAI_API_KEY`, `MISTRAL_API_KEY` and `ANTHROPIC_API_KEY` before any builder starts. If Codex or Claude then says it is not signed in, that builder stops.
2. **One heavy job at a time on each machine.** Three builders write at the same time, but build, full tests and the walk wait in a queue. Three at once would not fit in 8 GB.
3. **Each tree has its own folder, port, database and Chrome profile.** The setup script gives these out by branch.
4. **Builders commit and never push.** Only the lead pushes, and only to `wave*/tempo-*` and `proto/tempo-wave-20261223`.
5. **Machines stop by themselves.** Each start sets a stop time. Work stays inside the hours already in the plan. No top-up and no upgrade.
6. The OmniAgent loop uses the same subscriptions on the same days. If either one falls under 25% of its week, the lead tells Amit and moves work to the other model.

## 5. Every branch is a route

```
ROUTE wave<N>/tempo-<area>
GOAL  <one sentence: what a person can do afterwards>

P1 the branch starts at the wave's contract commit            [compare the commit]
P2 its files are in its row of tempo-wave.md and in no other  [script reads the table]
P3 its migration numbers are free                             [list insforge/migrations/]
P4 every setting name it needs exists, or it uses the fake    [names only]
P5 no pay-per-use key is set                                  [names only]

S1 write the failing test for the goal
S2 write the code until it passes
S3 run the checks

Q1 install --frozen-lockfile, lint, typecheck, test, scans, build   exit 0
Q2 no test was removed or skipped                                   count >= the base count
Q3 every migration and its undo runs on a fresh local Postgres      exit 0
Q4 the saved rows are read back by a second query                   1 or more, zero = FAIL
Q5 account B cannot read them                                       0 rows
Q6 only allowed files changed                                       git diff against the table
Q7 the walk does the goal at 390 and 1280                           PASS lines + screenshots

I  no secret printed; access checks unchanged; nothing deleted; no spending;
   convex/, apps/mobile/ and .github/ untouched

R  P fails  -> stop, report which one
   Q fails  -> one diagnosis, one fix, run Q again
   3 tries  -> parked, the wave goes on without it
```

The merged wave has its own route: Q1 to Q7 on the merged code, then:

```
Q8  sign in on the test link; goals 1 to 8 (later 1 to 11)     PASS or FAIL each
Q9  break it: empty input, very long input, double taps, closed tab,
    lost connection, two tabs, account B                       PASS or FAIL each
```

**PASS** means a tester signed in, did it on the screen, and the saved row was read back. A builder never passes its own work. A result from the fake model is written "works with a fake model" and does not prove answer quality.

## 6. What Amit opens on Thursday morning

- A private link to the merged app on one of the two machines. It uses a throwaway database. The live site and the hosted database are not touched.
- He signs in with a test address. The code shows on a small test inbox page behind the same private link, because no real email is sent.
- **UNKNOWN until wave 0:** that sign-in works through the private link on a phone. If it does not, he gets it on the computer and the report says so.
- Anyone who has the link can open it, so it goes to Amit only. It is not the address testers get on Monday.

## 7. Real AI

- Tests always use the fake model.
- The test link uses DeepSeek V4.1 Flash through DeepInfra (AMIT, 15 and 16 December). The name the app reads is `DEEPINFRA_API_KEY`. CHECKED on 23 December: DeepInfra lists it as `deepseek-ai/DeepSeek-V4.1-Flash-1214`, at $0.20 per million tokens in and $0.60 out.
- Daily limit: `TEMPO_AI_DAILY_BUDGET_USD=5`. The app stops calling the model at that amount. **Waits for Amit's yes.**
- Without that yes, or without the key, the run goes on with the fake model and the report says so.

## 8. Ideas taken from the tools Amit sent on 23 December

Ideas only, in our own words. No code, text, art or layout is copied. Read from public pages. Nobody signed in to them.

| Tool | What it is | What Tempo learns |
|---|---|---|
| [Switch](https://github.com/sandbox-quantum/switch) | Agents and people in shared chat rooms. Apache 2.0 with the Commons Clause, which limits selling it, so no code is used | An agent sees only the rooms it is in. Each agent has a role, instructions and its own allowed apps. Rooms can be linked |
| [Demarly](https://www.demarly.dev/) | One desk for directing several agents. Its page names no licence, so no code is used | A simple map of who is doing what. The exact change is shown before a yes. Reading and writing are separate permissions |
| [Kyndred](https://getkyndred.com/) | Talking characters with memory | Memory the person can read, edit and clear. A coach with a real personality. Its voice calls are not part of this weekend |

## 9. What Amit hears

At most six short lines each time: what works and how it was seen, what failed, what is next, what needs him.

1. Started, and all six builders are working.
2. All six merged, with the checks.
3. **Thursday morning: the link, and what to try.**
4. After each later loop: what is new and what failed.
5. Each evening: how many of the goals pass.

At once: anything only he can fix, or a subscription under 25%. The lead checks on the builders about every 45 minutes. Silence means it is running.

## 10. Limits

Draft pull requests only. No merge into `integration`, `release` or `master`. No deploy. No change to tempoflow.dev. No change to a hosted database. No message to anyone but Amit. No payment, upgrade or top-up. No key is typed, printed or stored by a builder. Nothing is deleted, and no test is weakened or skipped. The repo is public, so nothing personal goes in it.

The repo's quiet hours are for tickets that people run by hand. Amit asked for this run to go overnight.

## 11. Needs Amit

| # | What | Blocks |
|---|---|---|
| 1 | Go | everything |
| 2 | Yes to real AI at up to $5 a day | real answers on the test link |
| 3 | Where testers open it on Monday, and who they are | Monday |
| 4 | Yes to that site and its test database | Monday |

3 and 4 do not block tonight.
