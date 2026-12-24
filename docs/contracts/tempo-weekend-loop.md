# Tempo Flow weekend loop

> **State: GO.** Amit said go on 23 December 2026, 23:27. Wave 0 is merged at `8182f8c`. Wave 1 is running from the commit that carries this line.
> Machines and workers: [tempo-run.md](tempo-run.md). It wins on those.
> Read with [tempo-wave.md](tempo-wave.md): it holds the tables, server operations, file ownership and migration numbers.
> **AMIT** = his words or decision. **DECISION** = the lead's choice, for him to correct. **UNKNOWN** = not checked.

## 1. The goal line

**AMIT, 23 December:** Notion and Muse combined, designed as a proactive executive function coach for adults with ADHD. The eight goals are for the first overnight run, ready to try on Thursday morning. Agent rooms, progress updates and bring your own key come by Sunday or Monday, and so does a guide that sees the shared screen.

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
11. **Bring your own key.** One page of AI providers, like Ideavo's. Add a key, test it, and see on each answer that it was used. Subscription sign-in only where the provider allows it.
12. **The guide.** An animated character. The person shares their screen, it sees what they see, and it talks them through one step at a time. It looks and talks. It never clicks or types for them.

Added by Amit on 24 December, for the regular Tempo site, by Monday:

13. **Open sign-up.** Anyone can sign up and lands on a waiting list. Amit approves by hand. A pre-approved email gets in at once.
14. **An agent test account.** An outside agent such as Cursor signs in with an email and a password. It can spend at most $5 a day, and Amit gets an alert each time it is opened.

16. **It works for its owner.** Amit imports his memories, his words and his skills, and Tempo plans his day with them or directs agents for him. One of the two is enough, and it is the gate for the closed beta. Details: tempo-wave.md, section 11b. (15 is a later goal in tempo-wave.md.)

## 2. The days

| When | New | Always |
|---|---|---|
| Night of Wednesday 23 | Wave 0, then wave 1: goals 1 to 8, then fixes | |
| Thursday 24 | The machine was off from 05:01 to about 09:40, so the link moves to the evening. Then Amit tries the eight. Wave 2: open sign-up and the agent account (13, 14), what he and the tests found, then depth | |
| Friday 25 and Saturday 26 | Wave 3: rooms, progress updates, bring your own key, the guide | 1 to 8 still pass |
| Sunday 27 | A new tester's first five minutes, then the craft pass (tempo-wave.md, section 8): its arrangement step may start on Friday, its paper, layers and shadows come after the features are merged. Nothing new after noon, except finishing 9 to 12 | everything so far still passes |
| Monday 28 | Testers get it. Fixes, and anything left of 9 to 12 | everything passes |

**Ideal deadline, AMIT 24 December, 18:09: Sunday morning.** Goals 1 to 14 and goal 16 half A, on the test link and tried by 10:00 Israel time on Sunday 27 December. Getting there earlier is fine. The reviews and the proof stay as they are. If something does not fit, it slips by name: first the guide (12), then goal 16 half B. Sunday is then for Amit's own test, polish and fixes.

**Order of the look:** craft-base with the shadcn parts, then Today and Coach, then Calendar, Habits, Projects, Tasks and Pages. Goals 17, 18 and 19 are in tempo-wave.md, section 8b. The guide (12) and the second half of goal 16 slip before these do.

**Who tries it, and when**

| When | Who | Where | What must be true first |
|---|---|---|---|
| Friday 25 | Amit | test link | goals 1 to 8 tried signed in with the real model |
| Saturday 26, evening | Amit and two or three people he picks | test link, each with an own account he pre-approved | sign-up works on the link, no one sees another's data, the list of known faults is written. The link has a pretend mailbox, so they need a way to get their sign-in code: `fix/tempo-link-access` says how |
| Sunday 27 | Amit, goal 16 | test link | `wave3/tempo-self` merged |
| Monday 28 | approved people | the regular site | G is done |

A day that slips does not stop the next one. The miss is named in that day's report.

## 3. The loop

```
  6 branches on one boat machine, all from one contract commit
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

### The loop since 24 December, 16:30

```
A  BUILD    up to nine branches, each with its own files
              |
B  REVIEW   a model from another company tries to break it. PASS or FAIL
              |  FAIL: fix, three tries, then take the failing part out
C  PROOF    a script merges it into a trial tree and runs every check
              |  all true: it is in the draft. One false: nothing moved
D  LINK     after each merge that a tester can notice, at the latest after five
              |  the private test link moves to that commit
E  REAL TRY the supervising chat uses it signed in, real AI model, computer and phone,
              |  reload, read the rows back. A failure goes to the front of A
              '--> A again, until the goal line works for real

F  LOOK     shell first, then Today, Coach, Pages, Tasks, Jobs. From the drawing.
              |  Each one goes through B, C, D and E like a feature
G  LIVE     one pull request into integration, one from there to release, with
              every required check, CodeRabbit, the database steps of docs/RELEASE.md,
              a recorded way back, and a signed-in try of the live site afterwards
```

- A to E run now. F starts with the shell when the wave 3 base is merged. The drawing has Amit's yes. Screens follow as their feature branches merge, so that nobody polishes a file that is still being built.
- **G has Amit's yes since 24 December, 16:31** ("I approve all of the above", in answer to: deploy to tempoflow.dev and update its live database without asking again, once every check and the supervising chat's real try pass). It holds only when all of this is true: E is green for goals 1 to 8, 13 and 14, goal 16 has passed, every required check is green on the current head, CodeRabbit approved that head, the database steps of docs/RELEASE.md passed with a backup and a tried way back, and nothing unfinished is switched on. The supervising chat says go in the inbox; the lead does not start G alone. Never `--admin`, never a direct push, never a changed check.
- docs/RELEASE.md keeps two steps for Amit himself: the `release-approved` label and the merge of the release pull request. OPEN: he is asked whether the supervising chat may do those two for him. Until he answers, they are his.
- "Works with a fake model" is not a pass in E. The fake model must send the same shape as the real one, including its last message that carries only the usage numbers.
- **Demo people** in the local database: a new one with nothing, a busy one with 40 tasks, 15 pages, a full calendar week, memories and jobs, and an admin. Every polish picture is taken with the busy one and the new one. The script refuses a database that is not local.

## 4. Who does what, and where

**AMIT:** up to six Git trees at the same time, each on Astra or Opus 5.6. One boat machine for Tempo, one for OmniAgent, and the VPS for orchestration only. The details are in [tempo-run.md](tempo-run.md).

- Three builders on Opus 5.6 and three on Astra, on the subscriptions. The model that did not write a branch reviews it.
- Six can write at once. Heavy tests take turns, because the machine has 4 cores and 8 GB of memory.
- The OmniAgent loop uses the same subscriptions on the same days. If either one falls under 25% of its week, the lead tells Amit and moves work to the other model.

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
Q8  sign in on the test link; goals 1 to 8 (later 1 to 12)     PASS or FAIL each
Q9  break it: empty input, very long input, double taps, closed tab,
    lost connection, two tabs, account B                       PASS or FAIL each
```

**PASS** means a tester signed in, did it on the screen, and the saved row was read back. A builder never passes its own work. A result from the fake model is written "works with a fake model" and does not prove answer quality.

## 6. What Amit opens on Thursday morning

- A private link to the merged app on the boat machine. It uses a throwaway database. The live site and the hosted database are not touched.
- He signs in with a test address. The code shows on a small test inbox page behind the same private link, because no real email is sent.
- **UNKNOWN until wave 0:** that sign-in works through the private link on a phone. If it does not, he gets it on the computer and the report says so.
- Anyone who has the link can open it, so it goes to Amit only. It is not the address testers get on Monday.

## 7. Real AI

- Tests always use the fake model.
- The test link uses DeepSeek V4.1 Flash through DeepInfra (AMIT, 15 and 16 December). The name the app reads is `DEEPINFRA_API_KEY`. CHECKED on 23 December: DeepInfra lists it as `deepseek-ai/DeepSeek-V4.1-Flash-1214`, at $0.20 per million tokens in and $0.60 out.
- Daily limit: `TEMPO_AI_DAILY_BUDGET_USD=5`. The app stops calling the model at that amount. **Amit said yes on 23 December.**
- Without the key, the run goes on with the fake model and the report says so.

## 8. Ideas taken from the tools Amit sent on 23 December

Ideas only, in our own words. No code, text, art or layout is copied. Read from public pages. Nobody signed in to them.

| Tool | What it is | What Tempo learns |
|---|---|---|
| [Switch](https://github.com/sandbox-quantum/switch) | Agents and people in shared chat rooms. Apache 2.0 with the Commons Clause, which limits selling it, so no code is used | An agent sees only the rooms it is in. Each agent has a role, instructions and its own allowed apps. Rooms can be linked |
| [Demarly](https://www.demarly.dev/) | One desk for directing several agents. Its page names no licence, so no code is used | A simple map of who is doing what. The exact change is shown before a yes. Reading and writing are separate permissions |
| [Kyndred](https://getkyndred.com/) | Talking animated characters with memory, voice and screen sharing | The guide, goal 12. AMIT: a VTuber that shares the screen and guides the person through things. Also memory the person can read, edit and clear |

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
| 1 | Yes to put it on the regular Tempo site and change that site's database, once it has passed | Monday |
| 2 | The OpenAI interest form, so people can use their ChatGPT plan in Tempo | That sign-in only |
| 3 | Which OpenMan feature comes first after goals 9 to 14 | Later waves |

Neither blocks the first nights.
