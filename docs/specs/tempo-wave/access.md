# Wave 2 access: results

status: done, waiting for review
branch: wave2/tempo-access  head: cb78032cb236e3fd17155306b1dd092128d0bbc9 (code; the commit that adds this file follows it)

The builder does not mark this work as passed. A reviewer does.

## Read first: what the merge needs

Without these, the shared walk and a hosted site cannot sign anyone in. A sign-in code is only sent when the try can be counted, on purpose.

1. **`scripts/tempo-walk.ts`** (and `tests/e2e/flow-insforge.ts`, not run here): add `"flow_access",` to `serviceFunctions`. I ran the full shared walk with this one line in a scratch copy: exit 1. `OTP alone` and `diagnostics` fail as in lead.md. Two more failures: `pending chat and jobs` at 1280 is the server fault below (390 passes), and `reach: start` at both widths depends on the time of day. The earlier `tick` step uses the real clock, so after 08:30 it sends a real morning message, and that card is still there. The same failure is in your logs from before this branch. The reach area alone passes `start` on the base and on this branch.
2. **`insforge/tests/tempo-flow.sql`**: add `$q$flow_access(gen_random_uuid(),'list','{}')$q$` to the list of denied calls. With that line, all fixtures pass on a fresh database.
3. **Hosted order:** the migrations go on before the code. `INSFORGE_API_KEY` must be set. `TEMPO_SURFACE=invite-beta` still needs one email in `BETA_ALLOWLIST_EMAILS`, or the site falls back to the launch page.
4. **`app/api/flow/access/route.ts` was not on my list.** `proxy.ts` rewrites `POST /api/flow/access` to `app/sign-in/access/route.ts`. If you want the usual place, move that file and drop the rewrite.
5. `flowAreas` in `contract.ts` does not name `access`. If you add it, `tempo-wave-base.test.tsx` also asks for the route file above, a line in `flow.css` and an empty function in `lead-areas.sql`. `callAccess` casts the name until then.
6. `scripts/link/insforge.ts` makes codes for its four addresses only. It needs new accounts and passwords before goals 13 and 14 can be tried on the test link. `scripts/walk/access.ts` has both.
7. `tests/e2e/preview-smoke.spec.ts` line 152 expects `/sign-up` to go to sign-in on the beta. Now it is a page. That suite runs against a preview only.
8. The landing page has no link to `/sign-up`. Its files are not on my list. The sign-in page has one.
9. SQL fixture: `apps/web/lib/access/flow-access.sql`. Copy it to `insforge/tests/` if CI should run it.

**A server fault I met, not in this area:** `next start` sometimes never answers a POST that the proxy refuses, when many arrive close together. I saw it on `/api/flow/today` and `/api/flow/pages`, which this branch does not change. The untouched base does it too: under the same load, 1 round in 12 on the base and 0 in 12 on this branch, though an earlier run here hung as well. `~/w/logs` has the same timeouts from before. In the walk, a refused call without an answer is asked again and counted: 2 in the last full run.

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
 apps/web/app/sign-in/insforge-actions.ts           |  44 +-
 apps/web/app/sign-in/page.tsx                      |  20 +-
 apps/web/app/sign-up/layout.tsx                    |  21 +
 apps/web/components/auth/AgentSignIn.tsx           | 100 ++++
 apps/web/components/auth/SignInForm.tsx            |  29 +-
 apps/web/components/auth/SignUpForm.tsx            |   3 +
 apps/web/components/auth/use-waiting.ts            |  26 +
 apps/web/components/flow/Access.tsx                | 369 ++++++++++++
 apps/web/components/flow/areas/access.css          |  57 ++
 apps/web/components/flow/registry.tsx              |  17 +-
 apps/web/components/flow/routes.ts                 |   3 +-
 apps/web/lib/access/agent.ts                       | 103 ++++
 apps/web/lib/access/attempts.ts                    |  41 ++
 apps/web/lib/access/client.ts                      |  38 ++
 apps/web/lib/access/db.ts                          |  39 ++
 apps/web/lib/access/flow-access.sql                | 219 +++++++
 apps/web/lib/access/password.ts                    |  37 ++
 apps/web/lib/access/session.ts                     | 104 ++++
 apps/web/lib/ai/budget.ts                          |  71 ++-
 apps/web/lib/ai/fakes/access.ts                    |   6 +
 apps/web/lib/insforge/beta-admission.ts            |  15 +
 apps/web/lib/server/ops/flow/access.ts             |  50 ++
 apps/web/lib/surface.ts                            |   9 +
 apps/web/proxy.ts                                  |  40 +-
 .../migrations/20261224170000_access-tables.sql    |  69 +++
 .../migrations/20261224170100_access-functions.sql | 389 +++++++++++++
 insforge/undo/access_functions.sql                 |  38 ++
 insforge/undo/access_tables.sql                    |   9 +
 scripts/walk/access.ts                             | 643 +++++++++++++++++++++
 tests/unit/wave-access.test.tsx                    | 484 ++++++++++++++++
 31 files changed, 3085 insertions(+), 39 deletions(-)
```
