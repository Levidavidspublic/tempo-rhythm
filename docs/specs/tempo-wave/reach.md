# Wave 1 reach: results

status: done, with **Q7 FAIL** (one settings check at 390; every goal 3 step passed). Waiting for review
branch: wave1/tempo-reach  head: 1b0347b8d9c44cb55fd4530341485439881f6f57 (code; the commit that adds this file follows it)

The builder does not mark this work as passed. A reviewer does.

**Browser notifications do not work for testers yet.** The code is there, but the beta proxy answers 404 for `/sw.js`, and that file is frozen. See note 1. Messages inside the app work.

## P1 to P5

| | Command | Result |
|---|---|---|
| P1 | `git merge-base --is-ancestor b472e7f HEAD` | exit 0 |
| P2 | `git diff --stat b472e7f..HEAD` | 15 files before this report, all in the list |
| P3 | `ls insforge/migrations` | `20261223150000_reach-tables.sql`, `20261223150100_reach-functions.sql` |
| P4 | names only | Three new optional names: `TEMPO_VAPID_PUBLIC_KEY`, `TEMPO_VAPID_PRIVATE_KEY`, `TEMPO_VAPID_SUBJECT`. Tests invent them. Without them messages stay in the app |
| P5 | the loop in the route | all four UNSET |

## Q1 to Q7, on 1b0347b unless a line says otherwise

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile`, `bun run lint`, `bun run typecheck`, the three scans and `check:notices`, the build | 0 each | Bun 1.3.9. Lint and the scans ran outside the lock; they are light |
| Q1 | `env -u CLAUDECODE bun run test:unit` | 0 | 5,164 tests: 5,161 pass, 3 todo that were there before, 0 fail |
| Q1 | `env -u CLAUDECODE bun run test:browser` | **1, then 0** | I ran the two halves of `bun run test` apart. On this commit five suites passed, then KB-61 hung in its setup for 56 minutes on the loaded machine. KB-61 and the eight suites after it were run again, by name: 174 tests, 0 fail. So all 14 suites passed on this commit, in two runs |
| Q2 | unit count | | S0 5,146, now 5,164. No test removed or skipped |
| Q3 | script: `initdb`, `pg_ctl`, `psql`, port 55550, socket in a temp folder | 0 | 49 migrations, 27 older fixtures, my fixture. My undo files and migrations twice. All 18 undo files and their migrations again |
| Q4 | same script, second connection | 0 | 1 row. Eight ticks at once sent 1 message |
| Q5 | same script | 0 | B gets `{"items": []}`. A direct read: `permission denied for table coach_outreach` |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | every path is in P2 |
| Q7 | `TEMPO_WALK_AREAS=reach` walk, ports 3150, 55550, 47250, 47251 | **1** | FAIL after 3 tries, below. Only my area's steps ran, not the full walk |

**Q7, the three tries**

1. The tick failed: the walk's InsForge stand-in cannot pass a null id. Fixed.
2. API calls timed out at 1280 while the machine was making a snapshot (load about 66). At 390 a row left over from that failure got in the way. I made the step clean up after itself, and corrected two of my own steps that expected one message where the morning plan was due too.
3. On 5c114cd: 47 PASS, 1 FAIL. All 15 reach steps passed at 1280 and 14 of 15 at 390.

The last error:

```
FAIL 390 reach: settings — timed out in toHaveValue on locator('.reach-times').getByLabel('Evening wrap-up') at walk/reach.ts:249
```

The new time was saved in the database. After a reload the form had not appeared within 5 seconds, and the screenshot shows an empty Notifications screen. The same step passed at 1280 in this run and at both widths in try 2. Slowness is the likely cause, not proven. It showed a real fault: the screen stayed blank while loading. It now says "Loading the coach's messages…" (1b0347b), with a unit test. **The walk has not been run since that change.**

## Goal checks (works with a fake model)

Every step wakes the tick twice and reads the rows back. Pictures: `playwright-report/tempo-walk-krpeOm/<width>-reach-<step>.jpg` (not committed).

| Check | Steps | 1280 | 390 |
|---|---|---|---|
| One morning plan, one nudge at the block, one evening wrap-up that names what was done. Three rows that day | morning, open the plan, start, start it, evening | PASS | PASS |
| "In 10 minutes" brings the same message back once | start | PASS | PASS |
| Skip two and it slows down. One answer brings the pace back | skip two, answer one | PASS | PASS |
| At most five a day, with eight moments and the evening | five a day | PASS | PASS |
| Quiet at 03:00 | quiet at night | PASS | PASS |
| One tap pauses, one tap resumes | pause, resume | PASS | PASS |
| The person's own words from Reminders | own words | PASS | PASS |
| Change the times and the most in a day | settings | PASS | **FAIL** |
| B's message is not on A's screen or in A's API, and A cannot answer it | other account | PASS | PASS |
| Browser message | not in the walk: it blocks service workers and has no keys | not tested | not tested |

For browser messages I checked the parts: a message encrypted with invented keys and opened again as a browser would, and `sw.js` in a real Chrome, where the same message delivered twice showed one notification (a throwaway script, not in the repo). No real push was sent.

## changed

`git diff --stat b472e7f..HEAD`, before this report:

```
 apps/web/components/flow/Reach.tsx                 | 368 +++++++++++++++++--
 apps/web/components/flow/areas/reach.css           |  45 +++
 apps/web/lib/reach/browser.ts                      |  56 +++
 apps/web/lib/reach/flow-reach.sql                  | 288 +++++++++++++++
 apps/web/lib/reach/push.ts                         |  66 ++++
 apps/web/lib/reach/types.ts                        |  37 ++
 apps/web/lib/reach/web-push.d.ts                   |  14 +
 apps/web/lib/server/ops/flow/reach.ts              |  57 ++-
 apps/web/public/sw.js                              |  54 +++
 .../migrations/20261223150000_reach-tables.sql     |  57 +++
 .../migrations/20261223150100_reach-functions.sql  | 403 +++++++++++++++++++++
 insforge/undo/reach_functions.sql                  |  18 +
 insforge/undo/reach_tables.sql                     |  14 +
 scripts/walk/reach.ts                              | 281 +++++++++++++-
 tests/unit/wave-reach.test.tsx                     | 320 +++++++++++++++-
 15 files changed, 2042 insertions(+), 36 deletions(-)
```

## unknowns

- UNKNOWN: a real browser message from Google, Mozilla, Microsoft or Apple, on a computer or a phone.
- UNKNOWN: hosted InsForge. Nothing was run against it.
- UNKNOWN: whether the 390 settings step passes on the last commit.

## notes for the lead

### 1. Needed before browser messages can work for testers (files I may not touch)

| File | Request | Why |
|---|---|---|
| `apps/web/proxy.ts` or `lib/surface.ts` | Let the beta proxy pass `GET /sw.js` for an approved session | Checked: an approved tester gets **404** for `/sw.js` today, so the browser cannot be turned on. The screen then says "That didn't work this time. Your messages still show here." |
| `.env.example`, `apps/web/.env.example` | Add the names `TEMPO_VAPID_PUBLIC_KEY`, `TEMPO_VAPID_PRIVATE_KEY`, `TEMPO_VAPID_SUBJECT` (a `mailto:` or `https:` address) | I chose these names. The rules here deny reading the example files, so I could not check whether other names are in them |
| a web app manifest with `display: standalone` | New file | An iPhone allows browser messages only for a site saved to the home screen as an app. I found no manifest in `apps/web/app` or `public` |

### 2. For the merge

- **Jobs:** call `announceJob(db, u, { key, body, targetId })` from `lib/server/ops/flow/reach.ts` when a job is done or needs a yes. `key` is for example `<run id>:done`. Nothing calls it yet.
- **SQL tests:** `insforge/tests/` is not in my list, so the fixture is `apps/web/lib/reach/flow-reach.sql`, in the same shape. Please copy it to `insforge/tests/flow-reach.sql`, or CI will not run it.
- **Tick:** the server's own work calls `flow_reach` with the all-zero id, because the walk's InsForge stand-in cannot pass a null id. A null owner is still refused.
- **Reading other areas:** the SQL reads `tasks`, `time_blocks`, `calendar_events`, `day_plans` and `user_preferences` directly, because the owners' operations are empty on this base. It writes to none of them. It does not use the new `first_step`, `do_on` or `mode` columns yet.
- **Other screens:** a new message shows on Today, Reminders and Notifications. The other screens show nothing, because `App.tsx` is frozen.
- **Sign out:** a browser that was turned on keeps getting that person's messages after sign out, until it is turned off or the next person turns it on. Calling `unsubscribe` on sign out would fix it; that is in `App.tsx`.

### 3. Choices to check

1. Only a tap on "Skip this one" counts as a skip. A message nobody answers does not slow the coach down.
2. "Half as many" is: hold one, send one. A message about a job is never held, but it counts towards the five.
3. The last of the five places is kept for the evening, so a day full of blocks gives at most four before it.
4. A morning plan can still come up to four hours late, an evening wrap-up three hours, "time to start" 15 minutes. After that it is dropped.
5. A snooze is the same message again and takes no new place in the day. If its block is done by then, or the day is over, it does not come back.
6. A block moved to a new time gets a new nudge.
7. Defaults: 08:30, 20:30, quiet 22:00 to 07:00. The coach says nothing until the browser has told it the time zone.
8. "Let the coach write first" uses the saved "In-app notifications" choice. I took the "Email reminders" box off the screen because no email is sent. Its saved value is untouched.
9. The words are fixed sentences with the person's own titles, not AI. So there are no canned AI replies and no proposals in this area.
10. A browser address is accepted only from the message services of Google, Mozilla, Microsoft and Apple, because our server posts to it.

### 4. Look

On Today the coach's message sits below Next up and Tasks, so on a phone the person has to scroll to it. `<Reminders />` in `Today.tsx` belongs to the today area. I suggest moving it to the top.
