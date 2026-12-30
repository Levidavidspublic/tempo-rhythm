# Twenty people on one computer

From the repository root use Bun 1.3.9, Node 24, Chromium and a PostgreSQL 17 installation with
`initdb`, `pg_ctl` and `psql`. Run as an ordinary user with ports 4187 and 4188 free.
Use a clean checkout without environment files. No provider account or credential is needed.

```sh
bun install --frozen-lockfile
bun test scripts/load/twenty.test.ts
PG_BIN=/usr/lib/postgresql/17/bin bun scripts/load/twenty.ts
```

The runner builds the web workspace in production mode and starts Next on IPv4 loopback.
It creates a temporary home, starts a socket-only cluster and runs `scripts/insforge-local/run.sh`
with the repository migrations and an empty fixture directory. The runner owns the cluster
and stops and removes it in normal cleanup. The local SQL fixture suite is separate.
No URL argument is accepted. The web server receives an explicit environment with fake AI.
The local adapter handles SDK requests at the fetch boundary. Only a per-run marker
connects the Next process to the loopback adapter. Browser requests outside the two local
origins are blocked.

## Reading a run

Each JSON line after startup describes one cohort. The first person warms the server.
Three independent groups of 20 follow, then 40. The final group of 41 only requests
codes to check the address limit. Each group starts with fresh accounts and attempt counters.
The owner is a separate seeded admin outside the count. Every group uses one shared address.

- People request and verify a code through the production sign-up server actions. The
  practice backend has no Auth service. Its stand-in collects one code per invented mailbox
  in memory, creates the verified auth row and returns a distinct local session. The app
  sets the cookies. Each account must see waiting, then admission after the owner approves it.
- The runner sets the onboarding timestamp as fixture data and chooses afternoon local
  time to keep reminders outside quiet hours. It inserts the first note and task with
  authenticated SQL claims, as a stand-in for the client record API. Reads omit the owner
  filter so the database policies must isolate the rows. Server operations use a separate
  pool. Browser reads implement only the projections needed on fresh accounts.
- The group sets one common deadline six seconds ahead, accepts the AI notice and asks
  Coach for a first step. The expected canned answer and one zero-cost fake ledger entry
  per person are required. The runner calls the real tick after the deadline and repeats it.
  It compares returned reminder IDs, database ownership, task links and inboxes.
  `lateMs` measures the latest stored sent timestamp minus the deadline.
  `tickResponseMs` includes the whole first HTTP response. The scheduler is manual.
- `Today` runs from navigation in a fresh isolated Chromium context with the person's
  cookies until their task is visible and the page text has been checked. The viewport
  is 390 × 760. Browser creation is outside the timer. All navigations start together.
  The machine runs the browsers, database, adapter and app at the same time.
- `ms` gives sample counts and nearest-rank p50 and p95 in milliseconds. Action and flow
  times include reading the response. Insert times include the authenticated transaction.
  `page.` is browser network timing, `browser.` is adapter service time, and `/api/`
  is service time for nested server SDK calls. These intervals overlap. Do not sum them.
  A failed assertion exits nonzero. A partial line is not a completed cohort.

## Defaults at the measured revision

| Item | Code and interpretation |
| --- | --- |
| AI | `apps/web/lib/ai/budget.ts:22,102-106,229-245` and `insforge/migrations/20261224170100_access-functions.sql:97-127` set a $5 shared daily default for built-in AI. Ordinary people have no separate dollar cap here. Only agent accounts get the extra $5 default, configurable from $0 to $5 in `20261224170000_access-tables.sql:24-29`. Fake calls cost $0. |
| Sign-up and sign-in | `apps/web/components/auth/SignInForm.tsx:24,87-90,130-132` and `apps/web/app/sign-in/insforge-actions.ts:44-55,75-86` use the same code flow. `apps/web/lib/access/attempts.ts:7-10,31-41` allows 6 requests and 12 checks per email/address pair per hour, 40 and 80 per address, and 60 per email per bucket per hour. Agent passwords allow 10 per pair and 40 per address per 15 minutes. Twenty first tries fit. Forty leave no request headroom. |
| Mail | `apps/web/lib/insforge/otp.ts:44-54` requests one code. Approval updates SQL in `20261224170100_access-functions.sql:369-396`. Reminders use the inbox and optional browser push in `apps/web/lib/server/ops/flow/reach.ts:35-54`. With one code each, 20 sign-ups + 20 approvals + 20 reminders produce 20 + 0 + 0 emails. Provider plan limit UNKNOWN. |
| Tick | `insforge/migrations/20261223150100_reach-functions.sql:153-165,184-211,265-277` loops over all eligible people, with no fixed cohort batch size. `20261223150000_reach-tables.sql:11` defaults to 5 per person per day, subject to quiet hours and the evening reservation. `20261231210700_task-reminders.sql:37-57` ties the reminder to its task. |

All shortened SQL filenames above are under `insforge/migrations/`. Results do not measure
hosted Auth, hosted SQL transport, external networks, device delivery, paid inference,
provider throttling or production capacity.

## Local measurements

The timing table was measured in a cloud development sandbox with all Chromium
sessions, Next and PostgreSQL on one computer. The reviewer's comparison attributed
roughly two thirds of the 20-person Today time to running twenty browsers on that
computer. Treat that share as an estimate for this setup.

To repeat the comparison, keep the same twenty accounts and start them together.
Measure Today in one browser. Have the other nineteen people issue the same requests
with their own sessions, including the Today data calls, without rendering pages.
Compare the single browser's time to a visible task with the twenty-browser run on
the same machine. The table below uses the twenty-browser method.

Base `21a0c8976fbe257a32ff5bbdd07325a22d948bed`. Linux reported five available logical CPUs
with a four-core CPU quota and 16 GiB memory limit. PostgreSQL 17.6 ran on a Unix socket.
The installed server bundle lacked psql. For this run a temporary pg client executed the
harness's setup commands, including all 109 migrations. The script expects standard psql.
Bun 1.3.9 ran the driver. The same production server served all five full cohorts.

| People | Errors | Foreign | Notes | Tasks | Reminders | Fake calls | Emails | Sent first | Repeated | Last late ms | Tick response ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 0 | 41 | 172 |
| 20 A | 0 | 0 | 20 | 20 | 20 | 20 | 20 | 20 | 0 | 5 | 40 |
| 20 B | 0 | 0 | 20 | 20 | 20 | 20 | 20 | 20 | 0 | 17 | 959 |
| 20 C | 0 | 0 | 20 | 20 | 20 | 20 | 20 | 20 | 0 | 13 | 89 |
| 40 | 0 | 0 | 40 | 40 | 40 | 40 | 40 | 40 | 0 | 89 | 169 |

At 41 concurrent code requests from one address the app accepted 40 and limited one.

Cells below give p50 / p95 in milliseconds (sample count). A dash means no completed sample.

| Call | 1 | 20 A | 20 B | 20 C | 40 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `Today` | 5000.9 / 5000.9 (1) | 51313.2 / 52034.2 (20) | 60124.7 / 63783.7 (20) | 63551.7 / 64105.6 (20) | 119554 / 121595 (40) |
| `access.approve` | 97.3 / 97.3 (1) | 852.6 / 913.5 (20) | 1999.5 / 2082.4 (20) | 416.9 / 421.9 (20) | 806.4 / 957.2 (40) |
| `access.me` | 129.2 / 424 (2) | 476.8 / 606.6 (40) | 288.6 / 368.7 (40) | 345.8 / 2450 (40) | 596 / 1937.5 (80) |
| `coach.accept_first_words` | 108.3 / 108.3 (1) | 496.3 / 559.7 (20) | 1261.6 / 1269.1 (20) | 131.7 / 152.8 (20) | 2357.7 / 2405.5 (40) |
| `coach.stuck` | 827.7 / 827.7 (1) | 726.6 / 740.5 (20) | 788 / 1507.5 (20) | 286 / 299.7 (20) | 963 / 2801.7 (40) |
| `insert.notes` | 62 / 62 (1) | 115.4 / 200.4 (20) | 61.4 / 90 (20) | 72.5 / 141.3 (20) | 217.3 / 1179.3 (40) |
| `insert.tasks` | 36.9 / 36.9 (1) | 29.1 / 148.5 (20) | 32 / 105.3 (20) | 33.7 / 155 (20) | 165.1 / 1262.5 (40) |
| `reach.inbox` | 61.2 / 61.2 (1) | 202.2 / 210.5 (20) | 310.5 / 318.6 (20) | 199.9 / 227 (20) | 679.1 / 682.1 (40) |
| `reach.remind` | 98.3 / 98.3 (1) | 257.1 / 498.1 (20) | 405 / 542.3 (20) | 244.3 / 245.6 (20) | 759.5 / 792.1 (40) |
| `reach.settings` | 183.3 / 183.3 (1) | 483.9 / 536.1 (20) | 422 / 551.5 (20) | 377 / 398.2 (20) | 981.9 / 2561.9 (40) |
| `requestInsforgeOtp` | 158.7 / 158.7 (1) | 321.8 / 393.7 (20) | 278 / 330.8 (20) | 1140.9 / 1210.1 (20) | 442.9 / 681.9 (40) |
| `tick.first` | 170.2 / 170.2 (1) | 39.5 / 39.5 (1) | 951.6 / 951.6 (1) | 84.1 / 84.1 (1) | 166.6 / 166.6 (1) |
| `tick.repeat` | 66.5 / 66.5 (1) | 41.1 / 41.1 (1) | 118.9 / 118.9 (1) | 41.1 / 41.1 (1) | 62.3 / 62.3 (1) |
| `verifyInsforgeOtp` | 488.6 / 488.6 (1) | 562.5 / 695.9 (20) | 607.1 / 684.2 (20) | 621.8 / 623.6 (20) | 3985.6 / 3998.5 (40) |
| `page./api/auth/insforge/refresh` | 308.4 / 308.4 (1) | 4908.4 / 6155.6 (20) | 4742.9 / 5559.3 (20) | 4303.6 / 4342.7 (20) | 3823.3 / 8501.9 (69) |
| `page./api/flow/access` | 260.9 / 260.9 (1) | 2187.9 / 2425.1 (20) | 3017.6 / 3308.4 (20) | 2651.5 / 4124.1 (20) | 3141.4 / 3870.2 (40) |
| `page./api/flow/coach` | 213.3 / 213.3 (1) | 1493.9 / 2040.7 (20) | 2560.6 / 2711.3 (20) | 1998.7 / 2798.8 (20) | 2564.6 / 3324 (40) |
| `page./api/flow/reach` | 184.1 / 219.6 (3) | 3298.8 / 4599.7 (28) | 3027 / 3713.6 (44) | 3368.1 / 4043.4 (24) | 2629 / 5014.5 (120) |
| `page./api/flow/today` | 164.3 / 217.2 (2) | 3540.4 / 4766.6 (40) | 2391.3 / 4226.6 (40) | 3392.4 / 4399.9 (40) | 3375.8 / 8203.7 (80) |
| `page./api/rooms` | 181.8 / 181.8 (1) | 3931.9 / 4982.4 (20) | 2538.7 / 4345.8 (20) | 4037.5 / 5402 (20) | 3435.2 / 8727.4 (40) |
| `page./today` | 438.9 / 438.9 (1) | 2541.9 / 2776.9 (20) | 3856.7 / 4136.3 (20) | 3899.2 / 4286.6 (20) | 9089.3 / 10648.3 (40) |
| `browser./api/auth/sessions/current` | 0.1 / 3.8 (61) | 0 / 0.5 (1198) | 0 / 0.4 (1190) | 0 / 1 (1167) | 0 / 0.4 (2352) |
| `browser./api/database/records/account_gate` | 16.6 / 54.2 (20) | 215.8 / 691.3 (396) | 232.4 / 1109.8 (394) | 421.9 / 1288.4 (386) | 364 / 957.6 (785) |
| `browser./api/database/records/calendar_events` | 54 / 54 (1) | 544 / 763.3 (20) | 659.9 / 1008.8 (20) | 366.8 / 1634 (20) | 167.7 / 731.1 (40) |
| `browser./api/database/records/day_plans` | 28.8 / 28.8 (1) | 610.5 / 767.3 (20) | 788.7 / 1083.1 (20) | 363.3 / 1195.9 (20) | 405.6 / 854.3 (40) |
| `browser./api/database/records/habit_check_ins` | 33.1 / 33.1 (1) | 632 / 774 (20) | 754.5 / 1030.2 (20) | 363 / 1250.4 (20) | 246.6 / 854.1 (40) |
| `browser./api/database/records/habits` | 24.4 / 24.4 (1) | 630 / 776.8 (20) | 788.5 / 1033.3 (20) | 372.2 / 1094.6 (20) | 163.6 / 845.3 (40) |
| `browser./api/database/records/nags` | 22.3 / 22.3 (1) | 641.8 / 811.3 (20) | 798.5 / 1062.9 (20) | 372.3 / 1114.6 (20) | 269.8 / 856.1 (40) |
| `browser./api/database/records/notifications` | 3.3 / 3.3 (1) | 172.9 / 605.9 (20) | 333.7 / 941.3 (20) | 524.2 / 1215.1 (20) | 194.7 / 605 (40) |
| `browser./api/database/records/profiles` | 19.1 / 148 (17) | 260.3 / 814.9 (332) | 342.6 / 1039.5 (331) | 1396.1 / 3247 (326) | 267.1 / 961.1 (651) |
| `browser./api/database/records/tasks` | 47.6 / 162.7 (2) | 368.6 / 749.9 (40) | 373.8 / 1007.8 (40) | 358.9 / 1970 (40) | 180.7 / 655.4 (80) |
| `browser./api/database/records/time_blocks` | 46.7 / 46.7 (1) | 639.7 / 789.3 (20) | 641.9 / 1009.2 (20) | 357.3 / 1276.8 (20) | 370.9 / 780.9 (40) |
| `browser./api/database/records/user_preferences` | 53.6 / 53.6 (1) | 516.3 / 661.1 (20) | 559 / 863.4 (20) | 2195.5 / 3273.4 (20) | 180.6 / 526.4 (40) |
| `browser./api/database/rpc/has_complimentary_premium` | 14.2 / 14.2 (1) | 96 / 196.8 (20) | 108.8 / 188.8 (20) | 180.2 / 520.9 (20) | 169.5 / 423 (40) |
| `/api/auth/email/send-otp` | 0.2 / 0.2 (1) | 0.1 / 0.2 (20) | 0 / 0.2 (20) | 0 / 0.2 (20) | 0 / 0.3 (40) |
| `/api/auth/sessions` | 4.6 / 4.6 (1) | 27.9 / 57 (20) | 30.6 / 77.2 (20) | 27.7 / 56 (20) | 86.1 / 271 (40) |
| `/api/auth/sessions/current` | 0.1 / 1.9 (42) | 0 / 0.1 (818) | 0 / 0.1 (822) | 0 / 0.1 (822) | 0 / 0.1 (1746) |
| `/api/database/records/account_gate` | 7.7 / 24.7 (41) | 50.7 / 681.6 (798) | 63.8 / 532.3 (802) | 44.3 / 1066.8 (797) | 139.6 / 1122 (1662) |
| `/api/database/rpc/ai_budget/record` | 4.5 / 4.5 (1) | 4.2 / 7.4 (20) | 9.3 / 27.2 (20) | 2.5 / 11.8 (20) | 14.3 / 66.8 (40) |
| `/api/database/rpc/connect_needs_you` | 7.5 / 7.5 (1) | 119 / 407.5 (20) | 85.8 / 204.4 (20) | 228.1 / 457.8 (20) | 65.1 / 224 (40) |
| `/api/database/rpc/executor_cleanup/claim` | 13.2 / 35.9 (2) | 3.1 / 3.3 (2) | 7.6 / 7.8 (2) | 11.8 / 12.5 (2) | 6.6 / 34.8 (2) |
| `/api/database/rpc/first_words/accept` | 4.5 / 4.5 (1) | 7.6 / 18.7 (20) | 20.6 / 84.2 (20) | 2.2 / 5.5 (20) | 20.8 / 647.3 (40) |
| `/api/database/rpc/first_words/read` | 3.7 / 4.5 (2) | 5.2 / 62.7 (40) | 20.9 / 126.9 (40) | 5.9 / 240.1 (40) | 23.2 / 96.7 (80) |
| `/api/database/rpc/flow_access/admit` | 3.3 / 3.3 (1) | 3.7 / 8.8 (20) | 6.5 / 14.8 (20) | 4.7 / 38.4 (20) | 32.6 / 52.9 (40) |
| `/api/database/rpc/flow_access/approve` | 7.2 / 7.2 (1) | 34.2 / 78.4 (20) | 12.2 / 20.2 (20) | 5.3 / 12.4 (20) | 106.8 / 195.1 (40) |
| `/api/database/rpc/flow_access/attempt` | 1.7 / 8.4 (2) | 10.9 / 52.6 (40) | 9.3 / 65.8 (40) | 14.1 / 32.6 (40) | 21 / 37 (80) |
| `/api/database/rpc/flow_access/me` | 3.4 / 3.8 (2) | 5.5 / 17.7 (40) | 3 / 7.6 (40) | 8.9 / 22.4 (40) | 7.6 / 55.4 (80) |
| `/api/database/rpc/flow_coach/retired` | 5.9 / 5.9 (1) | 29 / 96.5 (20) | 13.4 / 37.1 (20) | 8.5 / 11.6 (20) | 22.9 / 46.3 (40) |
| `/api/database/rpc/flow_coach/stuck` | 3.3 / 3.3 (1) | 9.7 / 69 (20) | 7.7 / 20.2 (20) | 4.7 / 17 (20) | 9.9 / 26.2 (40) |
| `/api/database/rpc/flow_jobs/_claim` | 9.6 / 89.4 (2) | 4.2 / 6.4 (2) | 7.4 / 12.4 (2) | 2 / 8 (2) | 1.4 / 35.1 (2) |
| `/api/database/rpc/flow_proposal/list` | 8.3 / 8.3 (1) | 148.9 / 443.2 (20) | 54.1 / 350.2 (20) | 70.8 / 199.5 (20) | 68.3 / 340.8 (40) |
| `/api/database/rpc/flow_reach/inbox` | 3.3 / 4.3 (2) | 8.7 / 128.2 (40) | 13 / 105.2 (40) | 17.8 / 91.8 (40) | 26.7 / 80.7 (80) |
| `/api/database/rpc/flow_reach/remind` | 13.5 / 13.5 (1) | 17.6 / 124.3 (20) | 23.6 / 44.8 (20) | 5 / 18.2 (20) | 27 / 109.9 (40) |
| `/api/database/rpc/flow_reach/settings` | 25.7 / 41.2 (3) | 72.2 / 384.5 (69) | 71.3 / 255.5 (71) | 69.5 / 417.4 (66) | 78.6 / 288 (149) |
| `/api/database/rpc/flow_reach/tick` | 10.5 / 75.3 (2) | 23.2 / 26.7 (2) | 21.8 / 31.8 (2) | 22.2 / 64 (2) | 37.6 / 53.6 (2) |
| `/api/database/rpc/flow_reach/zone` | 1.7 / 1.7 (1) | 4.4 / 31.4 (20) | 13.6 / 20 (20) | 3 / 5.2 (20) | 7.1 / 23.9 (40) |
| `/api/database/rpc/flow_self/words` | 6.8 / 6.8 (1) | 5.5 / 42.5 (20) | 9.3 / 30.9 (20) | 3.1 / 8.2 (20) | 14 / 43.4 (40) |
| `/api/database/rpc/flow_today/open_day` | 78 / 78 (1) | 245.1 / 563.5 (20) | 152.5 / 297.8 (20) | 288.3 / 708.7 (20) | 144.6 / 571.6 (40) |
| `/api/database/rpc/flow_updates/_tick` | 9.7 / 45.1 (2) | 3.1 / 6 (2) | 6.7 / 7.9 (2) | 7.6 / 11.5 (2) | 5.6 / 27.7 (2) |
| `/api/database/rpc/room/approvals` | 20.1 / 20.1 (1) | 98.7 / 446.1 (20) | 65.9 / 350.3 (20) | 71.5 / 277.5 (20) | 64.6 / 391.5 (40) |
| `/api/database/rpc/room/list` | 18.6 / 18.6 (1) | 113.9 / 453.9 (20) | 60.7 / 350.1 (20) | 71.5 / 280 (20) | 78 / 275.7 (40) |
