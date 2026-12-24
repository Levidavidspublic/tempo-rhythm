# Wave 2 access: results

status: fix round 2 done, waiting for review
branch: wave2/tempo-access  head: 30f7ac31559c5621ec11f6d0d625a0ae3720554f (code; the commit that updates this file follows it)

The builder does not mark this work as passed. A reviewer does.

Patch (lead's decision, not a fix round): new code head b2328e8be91f20c3474cc0146931c408be8d0536. The approved patch to `beta-admission.test.ts` is applied, 4 of 4 pass, so the note below that asks for it is done.

## Fix round 2 (attempt 3 of 3)

The re-review is `rereview-wave2-tempo-access.md`, FAIL 3 on 860a523. Where an older section says something else about sessions or money, this one counts.

**Before this goes live, look at one hosted token.** The lead's rule is fail closed: a token without its own id (`jti`) reads nothing. Whether InsForge puts a `jti` in its tokens is UNKNOWN; nothing here could check it. If it does not, the agent account can sign in and sees empty screens. Nobody else is affected. Then something else unique has to be registered at sign-in.

| Item | What changed | Proof |
|---|---|---|
| M2, one id | Only `jti` tells a session's token from another. No falling back to times. A missing, empty, null or very short id is never registered | `flow-access.sql`: for each of sign out everywhere, new password and switch off, the ended token, an emailed code's token and a token without an id read 0 tasks and 0 notes, all with the same `iat` and `exp` as the new one. Failed on the old code |
| M2, sign-out | An ordinary sign-out first ends this device's session in the database, then asks InsForge. Another device stays in. If the database cannot do it (tried twice), sign-out fails and keeps the cookies, so the screen says it could not be confirmed, with Retry | unit test with 503 from InsForge and with a dead database; walk step `an ordinary sign-out, and InsForge does not answer`: InsForge still takes the token, and it reads 0 tasks and 0 notes |
| M3, both limits | One SQL call locks the site's day and the agent's row, always in that order, and checks both. The money set aside counts for both, for every account (`ai_holds`, `ai_budget_days`) | 20 real connections, room for 3: 3 passed, once for the site and once for the account. The table below |
| M3, the most a call can cost | One token for each byte of the whole request, plus the full answer, rounded up. The real cost is charged after, and the rest is free | the same |
| R3 | The helper gives the caller's role back | the file exits 0 as `postgres` and as `project_admin` |

The reviewer's table, with the real `chatWithBudget`, `rpcLedger` and Postgres, and an invented provider. The prompt is 2,000 characters, and the most one call can cost is $0.0059:

| Start | Case | Dispatches | Site ends at |
|---|---|---:|---:|
| $4.9940 | just under | 1 | $4.9996 |
| $4.9941 | exact | 1 | $4.9997 |
| $4.9942 | over | 0 | $4.9942 |
| $4.9960 | your higher input case | 0 | $4.9960 |
| $4.9941 | higher input, and it fits | 1 | $4.9987 |
| $4.9941 | two calls, account has room for one | 1 | $4.9997 |
| $4.9941 | two calls, site has room for one | 1 | $4.9997 |
| $4.9960 | your two calls on the site | 0 | $4.9960 |
| $4.9823 | eight calls, site has room for three | 3 | $4.9991 |

**Three more leaks I found on the way, closed too:**
- One question can be sent several times: again after a timeout, or to the second provider. Money is now set aside for each send. What the provider refused is given back. What may have been answered keeps its money until the day ends.
- An answer without a token count was charged $0. Now it is charged all that was set aside.
- A call that begins before midnight UTC and ends after it is charged to the day that made room for it.

**What this costs:** the byte rule sets aside about four times what a plain English prompt uses, until the answer is there. Near the limit a call can be refused that would have fitted. A long run of timeouts uses up the site's day without answers.

### Checks

| Check | Exit | Result |
|---|---|---|
| Q1 install, lint, typecheck, three scans, notices | 0 each | no full suite, as you said. The walk made its own build |
| `bun test` on the changed test file, with budget, admission, sign-out and link tests | 0 | 59 pass, 0 fail |
| `bun test` on `apps/web/lib` and 10 area files | 1, then 0 | 2,163 pass, 1 fail under load: reach's `two people in one browser`. That file alone, twice: 26 pass, 0 fail |
| Q2 | | `wave-access.test.tsx` has 29 tests, as before. The old limit tests are replaced by stricter ones; none is skipped |
| Q3 all 53 migrations, both undo files and migrations twice, and once more with rows | 0 | |
| `flow-access.sql` as `postgres` and as `project_admin`; `insforge/tests/tempo-flow.sql` and every other fixture | 0 | |
| Q4, Q5 | 0 | 6 emails and 12 visits by a second connection. Account B: `forbidden`, and `permission denied` directly |
| Q7 the walk at both widths | 0 | 49 PASS, 0 FAIL, first run, no step repeated. Screenshots in `playwright-report/tempo-access-hVmrNH` |

A database that ran an earlier version of the two access migrations must undo that version first.
`embed()` calls are still outside every limit, as before this branch.

## Fix round 1 (attempt 2 of 3)

The review is `review-wave2-tempo-access.md`, FAIL 8 on 31f6daa. The lead's decisions set the scope. This section is the current state. Where a section below says something else, this one counts.

**One thing the merge needs from you: `apps/web/lib/insforge/beta-admission.test.ts`.** Its last test fails with M4, and that file is on no list of mine, so I left it as it is. The test answers the try counter with a 401 and still expects a sign-in, which is exactly what M4 forbids. The patch is ready: `~/w/reports/wave2-tempo-access-beta-admission-test.patch`. It gives the test's stand-in a counter that answers and the request's headers, and changes no expectation. In a scratch copy: 4 of 4 pass. **Without it the full suite in the merge proof fails on this one test.**

| Item | What changed | Failing test first, then green |
|---|---|---|
| M1 | A yes is about the email. An account whose email is not verified keeps a closed gate, whichever comes first, and `admit` opens it at the check. The line says "Approved. Gets in once the email is checked" | `flow-access.sql`, both orders, by approve and by preapprove_email, and declined then approved. Before the fix it failed at `approve`. An unverified person reads 0 profile rows |
| M2 | Row security lets an agent account's token read data only when an open password session showed that token to Tempo's door. `agent_tokens` keeps when the token was issued and ends, never the token. Sign out everywhere, a new password and switch off delete them, for good. `account_is_active` asks this for agent accounts and answers as before for everyone else | `flow-access.sql`: after each of the three, and after a new visit opens, the old token and an emailed-code token read 0 rows. The walk does it with real calls to the data |
| M3 | Before the call, one token for each two characters plus 200, and the full answer length, rounded up. Size is counted in bytes: the same for English, more for letters that take more tokens. The fake model is asked only after the check | `wave-access.test.tsx`: $4.9974 and 2,000 characters is refused by the account's limit and by the site's, and the model is never called; calls that fit pass and end at $5.00 or less |
| M4 | A code is checked only when both counts went through. Every counter fault gives the same "try again in a moment" | `wave-access.test.tsx`: error, 401, empty answer, no answer: no call to InsForge's sign-in |
| M5 | The session goes with the reservation, and the visit that set the money aside pays. Each device has its own last moment and its own 30 minutes. Money that no visit asked for, like a job that goes on by itself, is shown apart as "by jobs in the background" | `flow-access.sql` with two open visits; walk step `two devices at once` |
| M6 to M8 | One commit, `chore(access): register access in shared test lists`, with only the six files you named | see the table below |

Should fix:
- **Older waiting people:** the list has "Show older", 200 lines at a time.
- **Typed passwords** are now looked for in the server's log at the end of the walk.
- **The forwarded address** on the hosted site is still UNKNOWN.

**A correction.** The first report blamed the server for POSTs that never got an answer. That was wrong. On one server, plain `fetch` left 0 of 4,550 calls without an answer, and Playwright's own request client, run by Bun, left 10 of 4,550, on any address. `scripts/walk/access.ts` now uses plain `fetch` and has no retries. `post` in `scripts/tempo-walk.ts` uses that client (`page.request.post`), which probably explains its changing `timed out in post` failures. The same change there should end them; that file was open to me for one line only.

I changed the two access migrations themselves, since they have been in no merged tree. **A database that already ran the first version must undo it first.**

### Checks

| Check | Exit | Result |
|---|---|---|
| Q1 install, lint, typecheck, the three scans, notices | 0 each | The full suite was not run, as you said. The build ran as part of the walk |
| `bun test` on `apps/web/lib`, `components/flow` and five area test files, with the patch above, in a scratch copy | 0 | 2,118 pass, 0 fail |
| Q2 | | `wave-access.test.tsx` 26 to 29. No test removed or skipped |
| Q3 all 53 migrations, both undo files and migrations twice, and once more with rows | 0 | |
| `insforge/tests/tempo-flow.sql` and every other fixture, `ON_ERROR_STOP=1`, fresh database with every migration | 0 | |
| Q4, Q5 | 0 | 6 decided emails and 10 visits by a second connection. Account B: `forbidden`, and `permission denied` directly |
| 20 reservations at one moment, room for 3 | | 3 passed |
| Q6 `git diff --stat e2e2d06..HEAD` | 0 | the list of the first round, plus `lib/access/visit.ts` and the six shared files |
| Q7 the walk | 0 | 47 PASS, 0 FAIL, no retries. Screenshots in `playwright-report/tempo-access-caI9fV`. The build is of the final app code |
| `tests/e2e/flow-local.sh` in a scratch copy, on my ports | **1** | Its five parts pass: facade, pending refused, sign-in and onboarding, Plan, and rows kept after reload. Its last check wants no console errors, and `flow_today`, `flow_proposal` and `flow_reach` were never registered in that fixture, so they answer 503. The base ends the same way: the same five PASS lines, exit 1, the same 503s. I registered `flow_access` only, as you wrote |

### Left open

- Hosted InsForge must hand the token's `iat` and `exp` to the database (`request.jwt.claims`). PostgREST does this; I could not check it there. If it does not, the agent account reads nothing. Nobody else is affected.
- Two tokens of the agent account issued in the same second look alike, unless InsForge gives tokens an id. An emailed-code session would have to start in that very second.
- After its token is renewed, the agent's screen can be empty until its next call to Tempo, a minute at most.
- `flow_decide_approval`, the older function that the old Settings screen used, still approves without asking about the email. No screen calls it now. It is not in my files.
- The realtime channel rule (`tempo_owner_subscribe`) looks only at the owner, for every account. An old agent token could still hear that a row changed, with its table and id and no words.
- `scripts/link/insforge.ts` must also pass the token's claims on, or the agent account reads nothing on the test link.

## Read first: what the merge needs (first round; 1, 2 and 7 are done now)

Without these, the shared walk and a hosted site cannot sign anyone in. A sign-in code is only sent when the try can be counted, on purpose.

1. **`scripts/tempo-walk.ts`** (and `tests/e2e/flow-insforge.ts`, not run here): add `"flow_access",` to `serviceFunctions`. I ran the full shared walk with this one line in a scratch copy: exit 1. `OTP alone` and `diagnostics` fail as in lead.md. Two more failures: `pending chat and jobs` at 1280 is the request client described under Fix round 1 (390 passes), and `reach: start` at both widths depends on the time of day. The earlier `tick` step uses the real clock, so after 08:30 it sends a real morning message, and that card is still there. The same failure is in your logs from before this branch. The reach area alone passes `start` on the base and on this branch.
2. **`insforge/tests/tempo-flow.sql`**: add `$q$flow_access(gen_random_uuid(),'list','{}')$q$` to the list of denied calls. With that line, all fixtures pass on a fresh database.
3. **Hosted order:** the migrations go on before the code. `INSFORGE_API_KEY` must be set. `TEMPO_SURFACE=invite-beta` still needs one email in `BETA_ALLOWLIST_EMAILS`, or the site falls back to the launch page.
4. **`app/api/flow/access/route.ts` was not on my list.** `proxy.ts` rewrites `POST /api/flow/access` to `app/sign-in/access/route.ts`. If you want the usual place, move that file and drop the rewrite.
5. `flowAreas` in `contract.ts` does not name `access`. If you add it, `tempo-wave-base.test.tsx` also asks for the route file above, a line in `flow.css` and an empty function in `lead-areas.sql`. `callAccess` casts the name until then.
6. `scripts/link/insforge.ts` makes codes for its four addresses only. It needs new accounts and passwords before goals 13 and 14 can be tried on the test link. `scripts/walk/access.ts` has both.
7. `tests/e2e/preview-smoke.spec.ts` line 152 expects `/sign-up` to go to sign-in on the beta. Now it is a page. That suite runs against a preview only.
8. The landing page has no link to `/sign-up`. Its files are not on my list. The sign-in page has one.
9. SQL fixture: `apps/web/lib/access/flow-access.sql`. Copy it to `insforge/tests/` if CI should run it.

(A paragraph here blamed the server for unanswered POSTs. See the correction under Fix round 1.)

## Goal checks

`scripts/walk/access.ts`, works with the fake model. It has its own stand-in for InsForge, because the shared one has fixed people. Emails, codes and passwords are typed key by key. Passwords are random at run time. Screenshots are not committed: `playwright-report/tempo-access-ku77T0`, named `<width>-<step>.jpg`.

| Goal | What it did, at 1280 and 390 | Screenshot |
|---|---|---|
| 13 | A stranger signs up with the emailed code and sees one waiting screen. Every app screen, every flow address, chat, sources and the data itself refuse them | `stranger-signs-up`, `stranger-is-refused-everywhere` |
| 13 | The admin opens Settings, then Approvals, and sees both lists, newest first. Approve: the waiting screen opens Tempo by itself | `admin-approves-on-the-one-screen`, `stranger-gets-in-by-itself` |
| 13 | A pre-approved email, and an approved email from the landing page list, get in at once | `pre-approved-email-gets-in-at-once` |
| 13 | Pre-approved, then declined, then signed up: stays out | `declined-stays-out` |
| 13 | Too many codes for one email, and for one address: refused. The same words for a known and an unknown email | `too-many-tries` |
| 14 | The admin types an email and a password. The agent signs in: one visit, one line for the admin with time, device and spend. Another line after 30 minutes of quiet (the clock is moved in the database) | `agent-signs-in-with-email-and-password`, `one-alert-line-for-the-admin` |
| 14 | A wrong password, a person's own account and an unknown email get one and the same answer | `a-wrong-password-and-a-person-s-account-are-refused-alike` |
| 14 | Limit $0.01, already used: the next call is refused, and two at one moment are both refused. With room for one, exactly one of two passes | `limit-of-one-cent`, `two-calls-at-one-moment-room-for-one` |
| 14 | No approvals screen, no admin operations, no token, nobody else's tasks | `agent-is-no-admin-and-sees-nobody-else` |
| 14 | Reset data, sign out everywhere, switch off (out at once), and an emailed code is no way in | `switched-off-it-is-out-at-once` |

On a real Postgres, 20 reservations at one moment with room for 3: exactly 3 passed.

**The browser notification was not seen in a real browser.** Unit and SQL tests prove that only the admins' browsers are chosen, one message for each visit. Sending needs an outside message service, and no hosted call was allowed.
**Email alert: UNKNOWN / not built.** The web app has no mail sender on the InsForge side; only InsForge's own sign-in codes are mailed.

## Decisions to check

1. **InsForge never gets the typed password.** Tempo keeps a scrypt hash. InsForge gets a second secret, worked out from `INSFORGE_API_KEY` and the email, so nobody can sign in at InsForge directly and pass by the limit and the alert. If that key changes, the agent account must be made again.
2. An agent account is made new and stays one. A person's account never becomes one. SQL marks it in `account_gate.legacy_convex_id` (`agent:<id>`), because the proxy already reads that column and `server-session.ts` was not on my list. A column of its own would be cleaner.
3. The alert ignores quiet hours and the coach's five a day, since it is a security message. It reads `push_subscriptions` and `outreach_settings`, which belong to reach, and writes nothing there. The browser message says only "Tempo has a message for you", as reach decided.
4. The alert line is drawn above Notifications from the visits table, so no row is written into another area's table. Reset data is the exception: it soft-deletes the agent's own rows in every table, and removes them where a table has no `deleted_at`.
5. A new password also signs the account out everywhere.
6. An approved tester gets 404 on `/sign-up` and `/admin/approvals`, as `beta-flow.test.ts` asks.
7. With the fake model an agent account is charged an estimate, so its limit can be tried. Those amounts do not count for the site's day.
8. Limits: 6 codes an hour for each email and 40 for each address; 12 and 80 code checks an hour; 10 and 40 passwords in 15 minutes. If counting fails, no code is sent. A code check goes on, because InsForge limits those too.

## P1 to P5

| | Command | Output |
|---|---|---|
| P1 | `git merge-base --is-ancestor e2e2d06 HEAD` | exit 0 |
| P2 | `git diff --stat e2e2d06..HEAD` | every path is in the list. The frozen files change in one commit only, the first: `chore(access): open frozen files for access`. It does not build by itself, since the files it names follow |
| P3 | `ls insforge/migrations` | `20261224170000_access-tables.sql`, `20261224170100_access-functions.sql` |
| P4 | names only | no new setting. Tests and the walk use `AI_PROVIDER=fake`; the budget unit tests use an invented key and a fetch that never leaves the process |
| P5 | the loop in the route | all four UNSET |

## Q1 to Q7

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile`, `bun run lint`, `bun run typecheck` | 0 each | |
| Q1 | the three scans and `check:notices` | 0 each | |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | all browser suites, then unit: 5,226 pass, 3 todo that were there before, 0 fail |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | unit test count | | 5,203 on a clean copy of the base, 5,229 now. No test removed, skipped or edited |
| Q3 | a script with `initdb`, `pg_ctl` and `psql`, port 55570, socket in a temp folder | 0 | all 53 migrations; both undo files and migrations twice, and once more with rows in the tables; `flow-access.sql` |
| Q4 | the same, by a second connection | 0 | 5 decided emails, 4 visits, 2 charges |
| Q5 | the same | 0 | account B asks for the visits: `{"error": "forbidden"}`. A direct read: `permission denied for table agent_visits`. In the walk, B's screen and data calls show none of A's rows |
| Q6 | `git diff --stat e2e2d06..HEAD` | 0 | below |
| Q7 | `bun scripts/walk/access.ts` with the ports of the route | 0 | 45 PASS, 0 FAIL |

## unknowns

- Hosted InsForge: nothing was run against it. Three things to try there first: `autoConfirm` on `POST /api/auth/users` with the server key (without it, making the agent account answers "unavailable" and may mail a code), password sign-in being on, and the order of addresses in `x-forwarded-for`. The limit uses the last address. Behind a CDN that could be one address for many people.
- After "sign out everywhere" the data closes at once. If the agent signs in again, an old browser still cannot use Tempo, but its InsForge token can read the agent's own made-up rows until it runs out.
- `embed()` calls for search are not in any budget, for any account. This was so before.
- A browser notification on a real device: not tested.

## changed

```
 apps/web/app/sign-in/access/route.ts               |  31 +
 apps/web/app/sign-in/insforge-actions.ts           |  60 +-
 apps/web/app/sign-in/page.tsx                      |  20 +-
 apps/web/app/sign-up/layout.tsx                    |  21 +
 apps/web/components/auth/AgentSignIn.tsx           | 100 +++
 apps/web/components/auth/SignInForm.tsx            |  29 +-
 apps/web/components/auth/SignUpForm.tsx            |   3 +
 apps/web/components/auth/use-waiting.ts            |  26 +
 apps/web/components/flow/Access.tsx                | 382 ++++++++++++
 apps/web/components/flow/areas/access.css          |  57 ++
 apps/web/components/flow/registry.tsx              |  17 +-
 apps/web/components/flow/routes.ts                 |   3 +-
 apps/web/lib/access/agent.ts                       | 103 +++
 apps/web/lib/access/attempts.ts                    |  41 ++
 apps/web/lib/access/client.ts                      |  42 ++
 apps/web/lib/access/db.ts                          |  39 ++
 apps/web/lib/access/flow-access.sql                | 327 ++++++++++
 apps/web/lib/access/password.ts                    |  37 ++
 apps/web/lib/access/session.ts                     | 119 ++++
 apps/web/lib/access/visit.ts                       |  16 +
 apps/web/lib/ai/budget.ts                          | 154 ++++-
 apps/web/lib/ai/fakes/access.ts                    |   6 +
 apps/web/lib/insforge/beta-admission.test.ts       |   8 +-
 apps/web/lib/insforge/beta-admission.ts            |  15 +
 apps/web/lib/server/ops/flow/access.ts             |  50 ++
 apps/web/lib/surface.ts                            |   9 +
 apps/web/proxy.ts                                  |  40 +-
 docs/specs/tempo-wave/access.md                    | 183 ++++++
 .../migrations/20261224170000_access-tables.sql    |  97 +++
 .../migrations/20261224170100_access-functions.sql | 478 ++++++++++++++
 insforge/tests/tempo-flow.sql                      |   1 +
 insforge/undo/access_functions.sql                 |  57 ++
 insforge/undo/access_tables.sql                    |  13 +
 scripts/tempo-walk.ts                              |   1 +
 scripts/walk/access.ts                             | 688 +++++++++++++++++++++
 tests/e2e/flow-insforge.ts                         |   1 +
 tests/e2e/flow-local.sh                            |   4 +-
 tests/e2e/flow-local.ts                            |   2 +
 tests/e2e/preview-smoke.spec.ts                    |  16 +-
 tests/unit/wave-access.test.tsx                    | 656 ++++++++++++++++++++
 40 files changed, 3892 insertions(+), 60 deletions(-)
```
