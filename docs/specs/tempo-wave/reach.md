# Wave 1 reach: results

## Clock (fix/tempo-coach-clock)

Morning and evening texts are fixed SQL sentences. They call no model, so they get no clock line. A "Time to start" card leaves Today once its block has ended, or was moved, done, skipped or deleted. On Notifications it stays as history, without a Start button. The inbox read adds the block's end, start, status and whether it is gone. The card also leaves while Today stays open, when the block's end arrives.

## Fix round 1 (attempt 2 of 3)

When a start card expires while Notifications stays open, it moves at once from the top to “From the coach” as history, without Start. Both lists come from one calculation with one now. The walk’s ended-card step starts the block in the past and then changes only the end, so the moved check cannot hide the card.

## Fix round 2 (attempt 3 of 3)

`flow_reach` `seen` keeps the browser's zone in `zone_seen`; `zone` reads the chosen zone and the seen one. The screen and the server turn old zone names into present ones, so a browser that says Asia/Katmandu can load the coach's messages. Turning "Let the coach write first" on or off as the very first preference keeps the seen zone. The walk again proves that two ticks send one start, beside the step that changes only the end.


status: done. Fix round 1 is below; the sections after it are the first report, corrected where fix round 1 changed them. Waiting for review
branch: wave1/tempo-reach  head: 82a79ae41d46aa800f04f36400d2499873378d49 (code; the commit that updates this file follows it)

The builder does not mark this work as passed. A reviewer does.

## Fix round 1 (attempt 2 of 3)

The review: FAIL 5 on cfc68bb. The lead's decisions set the scope.

| Item | What changed | Commit | Test |
|---|---|---|---|
| M1 | `proxy.ts` lets exactly `GET /sw.js` through on beta, for any visitor. Nothing else in the gate changed | 4a0f15d | `the beta gate` (2 tests; the first failed with 307 before the change), walk step `message worker` |
| M1 | The three `TEMPO_VAPID_*` names, with empty values, in both example files. They were added without reading the files, which the rules deny; `git diff --numstat` shows 5 added and 0 removed lines in each | 49d0b04 | none |
| M2 | A push holds only the message id and "Tempo has a message for you". `sw.js` shows that fixed line whatever arrives, and a tap opens `/notifications` | 9ba82a6 | the decrypted payload; `public/sw.js`; `two people in one browser` |
| M2 | On load, on return to the page and every minute, Reach asks the server whether this browser is the signed-in person's. If not, it unsubscribes the browser and the server drops the address | 9ba82a6 | `two people in one browser`, `flow-reach.sql`, walk step `shared browser` |
| M2 | On sign-out, `sw.js` sees the app's sign-out request, unsubscribes first, then lets it go on. It waits 3 seconds at most and never blocks a sign-out | 9ba82a6 | same suite, in a real Chrome with the real `sw.js` |
| M3 | Left, as decided. See the notes for the lead | | |
| M4 | After two skips the hold counts for job messages too, done or in need of a yes. A held one is never sent later | 96c6c69 | `flow-reach.sql`; failed at `pace of run-3:done` before the change |
| M5 | `--tp-space-4` and `--tp-space-3` in `reach.css` | 32b3dc4 | `scan:design-tokens` |
| S1 | The walk presses real keys and waits for Reach's data (`.reach[data-loaded]`) before it says that something is absent | 82a79ae | the walk |
| S2 | Left, as decided | | |
| S3 | "On" shows only when the server says that this browser's address belongs to the signed-in person | 9ba82a6 | `says On only when…`, walk step `shared browser` |
| S4 | A snoozed message comes back only when its block still starts at the same time. A moved block gets its new time only | e8ff151 | `flow-reach.sql`; failed at `the old time is not said again` before the change |

**How the two accounts were tested**

- Real Chrome, the real `sw.js` and the real `lib/reach/browser.ts`, with a small stand-in server. A turns messages on, then B signs in. A push that carries A's words is delivered through Chrome's developer tools: the notification shows only the fixed line. Then the browser and the server both let go of A's subscription. B can turn it on, and A, coming back, finds it off.
- The walk does the screen, the route and the database for real: B's screen does not show A's words, A's row is dropped, "Off" is shown, then "On" for the signed-in person.
- Invented in both: the browser's push address, because a real one needs an outside service.
- In the 390 pictures "Words of the other tester 1280" is the 390 tester's own row: the 1280 walk plants it for them. It is not a leak.

**Q1 to Q7 of this round**

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile`, `bun run lint`, `bun run typecheck` | 0 each | Bun 1.3.9. The first typecheck exited 2 on one type in `browser.ts`; fixed |
| Q1 | `bun run scan:forbidden-tech`, `scan:ram-only-audit`, `scan:design-tokens`, `check:notices` | 0 each | |
| Q1 | `env -u CLAUDECODE bun test tests/unit/wave-reach.test.tsx` | 0 | 26 pass, 0 fail |
| Q1 | the three beta gate files, `tempo-wave-base`, `Flow.test.tsx` | 0 | 63 pass, 0 fail |
| Q1 | full suite and build | NOT RUN | the lead runs them on the merged tree. The walk made its own build |
| Q2 | tests in `wave-reach.test.tsx` | | 1 at S0, 19 before this round, now 26. Three tests were replaced, because the lead's decision ended what they tested: answering from the browser message, a lost answer there, and one page per kind of message. The new test is `a tap opens the coach's messages and sends nothing`. No test is skipped. The full count was not run again |
| Q3 | script on a fresh Postgres 16, port 55550 | 0 | 49 migrations, my fixture, 27 older fixtures, my undo and migrations twice, my fixture again |
| Q4 | same script, second connection | 0 | 1 row after eight ticks at once |
| Q5 | same script | 0 | B gets `{"items": []}`; a direct read: `permission denied for table coach_outreach` |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | the paths of P2, plus the lead's exceptions: `apps/web/proxy.ts` and the two example files |
| Q7 | reach walk, ports 3150, 55550, 47250, 47251 | 0 | All 17 reach steps pass at 1280 and at 390, on the code commit named above. Pictures: `playwright-report/tempo-walk-s8xru4/<width>-reach-<step>.jpg` (not committed). Only my area ran, not the full walk |

## P1 to P5

| | Command | Result |
|---|---|---|
| P1 | `git merge-base --is-ancestor b472e7f HEAD` | exit 0 |
| P2 | `git diff --stat b472e7f..HEAD` | 15 files before this report, all in the list |
| P3 | `ls insforge/migrations` | `20261223150000_reach-tables.sql`, `20261223150100_reach-functions.sql` |
| P4 | names only | Three new optional names: `TEMPO_VAPID_PUBLIC_KEY`, `TEMPO_VAPID_PRIVATE_KEY`, `TEMPO_VAPID_SUBJECT`. Tests invent them. Without them messages stay in the app |
| P5 | the loop in the route | all four UNSET |

## Q1 to Q7 of the first report, on 1b0347b unless a line says otherwise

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

The new time was saved in the database. After a reload the form had not appeared within 5 seconds, and the screenshot shows an empty Notifications screen. The same step passed at 1280 in this run and at both widths in try 2. Slowness is the likely cause, not proven. It showed a real fault: the screen stayed blank while loading. It now says "Loading the coach's messages…" (1b0347b), with a unit test. Fix round 1 ran the walk again; see above.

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

## notes for the lead

### 1. Browser messages: what is still missing

- The three `TEMPO_VAPID_*` values on the test site. Without them messages stay inside the app.
- A web app manifest with `display: standalone`. An iPhone allows browser messages only for a site saved to the home screen as an app. I found none in `apps/web/app` or `public`.

### 2. For the merge

- **Jobs:** call `announceJob(db, u, { key, body, targetId })` from `lib/server/ops/flow/reach.ts` when a job is done or needs a yes. `key` is for example `<run id>:done`. Nothing calls it yet.
- **SQL tests:** `insforge/tests/` is not in my list, so the fixture is `apps/web/lib/reach/flow-reach.sql`, in the same shape. Please copy it to `insforge/tests/flow-reach.sql`, or CI will not run it.
- **Tick:** the server's own work calls `flow_reach` with the all-zero id, because the walk's InsForge stand-in cannot pass a null id. A null owner is still refused.
- **Reading other areas (M3, your decision):** this stays for wave 1, read-only and filtered by the owner. You move it to owner operations in wave 2. The SQL reads `tasks`, `time_blocks`, `calendar_events`, `day_plans` and `user_preferences` directly, because the owners' operations are empty on this base. It writes to none of them. It does not use the new `first_step`, `do_on` or `mode` columns yet.
- **Other screens:** a new message shows on Today, Reminders and Notifications. The other screens show nothing, because `App.tsx` is frozen.
- **Two additions to section 6 of the contract**, both optional: `settings` takes `endpoint` and then also answers `here` (true or false). `unsubscribe` with an address and its keys also drops it for another person; without the right keys it does not.
- **Sign out:** `sw.js` watches for `/api/auth/insforge/sign-out`. If that path changes, change it there too; the test uses `betaSignOutPath` and will fail. If a page is not under the worker (after a forced reload), the next person's Today, Reminders or Notifications screen does the clean-up instead. The other screens do not mount Reach.

- **Migration changed in place:** `20261223150100_reach-functions.sql` was edited, not followed by a new one, because this branch is not merged. A database that already ran the older version needs `reach_functions.sql` (undo) and then this file.

### 3. Choices to check

1. Only a tap on "Skip this one" counts as a skip. A message nobody answers does not slow the coach down.
2. "Half as many" is: hold one, send one, for every kind. A held message about a job that needs a yes is not sent later; the Jobs screen has to show it.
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

### 5. Changed in fix round 1

- "In 10 minutes" and "Skip this one" are no longer on the browser message itself. It has no words, so the person answers in Tempo.
- The push goes to `/notifications` for every kind of message.
