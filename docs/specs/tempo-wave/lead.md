# Wave 0 base: results

status: done, waiting for review (fix round 1, attempt 2 of 3). The walk still exits 1, on the same four older failures
branch: wave0/tempo-base  head: 116810f27e872ac25f3b12f08c9b2238a296469e (code; the commit that updates this file follows it)

The builder does not mark this work as passed. A reviewer does.

## Fix round 2

Branch `wave0/tempo-card-times` from `b472e7f`. Code and tests at `4a301bd5430627566821ec7bde310472bc75090f`. Local results for independent review, attempt 3 of 3.

| Item | Commit | Change and test |
|---|---|---|
| M1 | `4a301bd` | The card shows both UTC offsets when they differ or either endpoint is within a day of a clock change. An open-ended event also shows its offset near a transition. The render tests cover Jerusalem's repeated and skipped hours, a single ambiguous start, winter to summer, and a UTC range from 10:00:05.123 to 10:00:05.456. The mounted browser fixture now requires both fractions at 390 and 1280. |
| M2 | `4a301bd` | Display and date edits share a remainder in 0–59,999 ms. “Moving both dates across the epoch” checks the UTC preview for −55,000 and −10,000 ms and the full edited instants 86,345,000 and 86,390,000 ms on 1970-01-01. |

### Test results (cloud agent sandbox)

Heavy commands ran under `flock /home/user/w/heavy.lock`. The regression tests ran first against the unchanged component.

| Check | Command | Exit | Result |
|---|---|---:|---|
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile` | 0 | 1,263 installs checked, no changes |
| S0 | `env -u CLAUDECODE bun run test:unit` | 0 | 5,146 total, 5,143 passed, 3 existing todos |
| Regression control | `env -u CLAUDECODE bun test tests/unit/tempo-wave-base.test.tsx -t 'both offsets\|fractional seconds\|across the epoch'` | 1 | All three new tests failed as expected on the old card. Both edited instants were 60,000 ms early. |
| Focused | `env -u CLAUDECODE bun test tests/unit/tempo-wave-base.test.tsx` | 0 | 43 passed |
| Q1 | `bun run lint` | 0 | 5/5 tasks |
| Q1 | `bun run typecheck` | 0 | 5/5 tasks |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | 261 browser tests across 14 suites, including 8 card tests. Unit tests across 447 files, 5,146 passed, 3 existing todos, 0 failed |
| Q1 | `bun run scan:forbidden-tech` | 0 | Clean |
| Q1 | `bun run scan:ram-only-audit` | 0 | 6 hard deletes against baseline 10 |
| Q1 | `bun run scan:design-tokens` | 0 | Arbitrary hex 2/18, raw hex 2/2 |
| Q1 | `bun run check:notices` | 0 | 71 documented |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | Production build completed |
| Q2 | `test 5149 -ge 5146` | 0 | Three more unit tests, none removed or newly skipped |
| Q6 | `git diff --stat b472e7f..HEAD` and `git diff --check b472e7f..HEAD` | 0 each | Only ProposalCard.tsx, ProposalCard.browser.ts, tempo-wave-base.test.tsx and this lead report |

The route calls for Q1, Q2 and Q6 in this round. The earlier database and walk results below belong to prior rounds.

## Fix round 1

The review is `review-wave0-tempo-base.md`, at 450927a. This section is the current state. The sections below it are the first round, kept as they were, except the fixture count (S2).

| Item | Commit | What changed | Test |
|---|---|---|---|
| M1 | cfea1bb | I chose to derive the title. `propose` stores the title from the payload, for a memory the start of its content, and for a changed page the page's own name. The table refuses a row whose two titles disagree. The card shows the title and every other field from the payload, with both dates and times of an event | `insforge/tests/flow-proposals.sql`, "The card's title is always..."; `tempo-wave-base.test.tsx`, "shows the title and the times that Accept saves" and "shows every other field that Accept saves"; the browser suite |
| M2 | d7ba944 | An edit changes only the fields the person changed. Start and end keep their milliseconds | `tempo-wave-base.test.tsx`, "a title-only edit keeps every instant"; SQL, "An event keeps its instants"; the browser suite |
| M3 | 9b0172d | `from.id: null` gives only proposals without a source id. No `from`, or no `id`, means no filter | SQL, "A source without an id is its own source" |
| M4 | none | Allowed by the lead. `Pages.tsx` was not touched in this round | |
| M5 | 8e7b1f9 | Commented names with placeholders: all six in `.env.example`, and `TEMPO_CRON_SECRET` in `apps/web/.env.example`. I added lines at the end without reading the files, because this repo's rules deny reading them | none |
| M6 | bc763fa | `ProposalCard.browser.ts`: Accept, Undo, Edit then save, Cancel, Reject and a refused Accept, at 390 and 1280. It uses the real card, form, `callFlow` and stylesheet, with invented server answers. `scripts/test-suites.ts` lists it, because Bun does not find `.browser.ts` files | 8 tests |
| S1 | none | Left as it is | |
| S2 | this commit | 27 SQL fixture files, not 29. Two runs were repeats | |
| S3 | 199f397, b22276c | English in both name slots of Chat and Jobs | `tempo-wave-base.test.tsx`, "their names are English in every slot" |
| S4 | 116810f | A failed step now names the call, the element and the line. It never prints an assertion's values | `tempo-wave-base.test.tsx`, "the walk names what failed" |

The M1 tests and the M2 unit test failed on the old code before the fix. The M3 test failed when I put only the old filter back, in a scratch copy: it returned both proposals. The M2 SQL check passes on the old code too, because that fault was in the card. For S4 I also ran the walk with two throwaway steps that must fail (not committed). It printed: `timed out in waitFor on getByRole('button', { name: 'No such button' }) to be visible at walk/today.ts:6 < tempo-walk.ts:720`.

| Q | Command (through the lock) | Exit | Result |
|---|---|---|---|
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | 14 browser suites, 261 tests, 0 failures. Unit: 5,146 tests in 447 files, 5,143 pass, 3 todo that were there before, 0 failures |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | the unit half of the same run | | S0 was 5,100 tests. No test was removed or skipped |
| Q3 | a script with `initdb`, `pg_ctl` and `psql` on port 55500, socket in a temp folder | 0 | 47 migrations, 27 fixtures, both new undo files and their migrations twice, all 16 undo files and their migrations |
| Q4 | the same script, second connection | 0 | 1 row. Four accepts at once gave one `savedId` and one task |
| Q5 | the same script | 0 | B gets `{"proposals": []}`. A direct read: `permission denied for table flow_proposals` |
| Q6 | `git diff --stat e14b6ce..HEAD` | 0 | New since the review: the two example files, `ProposalCard.browser.ts` and `scripts/test-suites.ts`, all allowed by the lead. `convex/`, `apps/mobile/` and `.github/` are untouched |
| Q7 | `env -u CLAUDECODE TEMPO_WALK_...=(3100, 55500, 47200, 47201) PG_BIN=/usr/lib/postgresql/16/bin bun scripts/tempo-walk.ts` | **1** | 184 PASS, 4 FAIL, 0 NOT RUN, 180 screenshots in `playwright-report/tempo-walk-8gohoj/`. All chat, Jobs, pending, tick and proposal steps pass at 1280 and 390, for example `390-menu-jobs.jpg` and `1280-menu-chat.jpg`. The four failures are the known `OTP alone` and `diagnostics` at each width |

Notes for wave 1 builders:
- The title you give to `propose` is replaced by the payload's title. Give the same one.
- `list` with `from: { area, id: null }` no longer means "everything from this area". Leave `id` out for that.
- The suite needs `env -u CLAUDECODE bun run test` when Claude runs it.
- Put a new `.browser.ts` suite in the list in `scripts/test-suites.ts`, or it never runs. That file belongs to no wave 1 area, so ask the lead. I left alone `drafts`, `phone`, `planner-forms`, `practice` and `reload.browser.ts`: no runner names them today.

## P1 to P5 (first round)

| | Command | Output |
|---|---|---|
| P1 | `git merge-base --is-ancestor e14b6ce HEAD` | exit 0 |
| P2 | `git diff --stat e14b6ce..HEAD` | 75 files. Files to judge are listed under "Edges of the file list" |
| P3 | `ls insforge/migrations` | `20261223100000_lead-proposals.sql`, `20261223100100_lead-areas.sql` |
| P4 | names only | `TEMPO_CRON_SECRET` is the one new setting. Tests and the walk set an invented value |
| P5 | the loop in the route | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `GITHUB_TOKEN`: all UNSET |

## Q1 to Q7 (first round)

**Q1: FAIL (one of the commands).** Bun 1.3.9, through the lock.

| Command | Exit |
|---|---|
| `bun install --frozen-lockfile` | 0 |
| `bun run lint` | 0 |
| `bun run typecheck` | 0 |
| the three scans and `check:notices` | 0 |
| `bun run build` with the example Convex address | 0 |
| `bun run test` | **1, three times. Stopped there, as the route says** |

`bun run test` runs the browser suites one by one, then the unit suite, and stops at the first failure. Each run stopped later than the one before, and each cause was in the machine's setup:

1. KB-04. Bun hides the names of passing tests when `CLAUDECODE` is set, and this suite looks for those names. Its own child run said 17 pass, 0 fail. Unsetting `CLAUDECODE` fixed it.
2. KB-59. "Installed Chromium required". It looks only for `/usr/bin/chromium` or Playwright's own Chromium. The machine has only Google Chrome. I linked Chrome in a scratch folder with `PLAYWRIGHT_BROWSERS_PATH`.
3. KB-66. The last error:

```
error: launch: Executable doesn't exist at /home/user/w/scratch/wave0/browsers/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell
0 pass  19 fail  Ran 19 tests across 1 file.
tests/unit/kb-66.test.tsx failed (exit 1)
```

My link in step 2 caused this one: it had no `headless_shell`. In the third run KB-04, 07, 08, 09, 59, 61 and 64 passed (135 tests, 0 failures).
**Never run on this branch:** the KB-67, KB-70, KB-73, KB-74 and habit and goal template suites. The base was not run through the browser suites either, so there is no comparison.

Likely fix, not tried: install Playwright's Chromium for the worker home (`bunx playwright install chromium`, a free download), then `env -u CLAUDECODE bun run test`. Every wave 1 tree will meet the same problem.

**Q2: count is higher.** `bun run test:unit`, which is the second half of `bun run test`, run alone.

| | Tests | Pass | Todo | Fail | Files |
|---|---|---|---|---|---|
| S0, before any change | 5100 | 5097 | 3 | 0 | 440 |
| now | 5140 | 5137 | 3 | 0 | 447 |

No test file was removed. No existing unit test was edited. No skip was added.

**Q3: exit 0.** A fresh Postgres 16 on port 55500, socket in a temp folder. All 47 migrations. All 27 SQL fixtures. The two new undo files and their migrations, twice. Then all 16 undo files in the repo, newest first, and their migrations again. The older migrations have no undo file.

**Q4: 1 row.** A proposal accepted through `flow_proposal`, read back by a second connection. The walk does the same through the API. Four accepts at the same moment gave one `savedId` and one task.

**Q5: 0 rows.** Account B gets `{"proposals": []}`. B's accept, reject and undo of A's proposal give `missing`. A direct read is refused: `permission denied for table flow_proposals`.

**Q6:** every path is in P2 or under "Edges of the file list".

**Q7: every access and proposal step PASS at 1280 and 390. The command itself exits 1.** 184 PASS lines, 4 FAIL lines, 180 screenshots in `playwright-report/tempo-walk-pAd6iF/` (not committed). For example `1280-menu-chat.jpg`, `390-menu-jobs.jpg`, `390-beta-chat-answer.jpg`, `1280-pending-chat-and-jobs.jpg`.

- PASS at both widths: `menu chat`, `menu jobs`, `beta chat`, `beta chat answer` (saved rows read back), `pending chat and jobs`, `closed rooms`, `closed needs-you`, `closed settings/ai-keys`, `tick`, `proposal accept`, `proposal other account`, `proposal undo`.
- FAIL at both widths: `OTP alone` and `diagnostics`. Both already failed in `docs/status/tempo-walk.md`. I left them as they are. `OTP alone` opens the older shell without its older login. `diagnostics` counts requests that Chromium cancels and sockets that the walk blocks. The only HTTP errors in it are the 404s the walk asks for. There were no page errors.

The proposal steps call the API. No screen shows a `ProposalCard` yet. I clicked Accept, Edit, Reject and Undo in a real browser with a throwaway page and invented answers, at both widths. That check is not in the repo.

## Edges of the file list

Please judge these. They follow from section 3 but P2 does not name them one by one.

| File | Why |
|---|---|
| `app/(tempo)/jobs/page.tsx` | Without a page file Next.js answers 404 for `/jobs` |
| `lib/server/ops/flow/proposals.ts` | The proposal operations, and the shared guard for all area routes |
| `scripts/tempo-tick.ts` | The "small script" in item 4 |
| `insforge/tests/tempo-flow.sql` | It refuses any new `flow_*` function without a denial case. I added 17 cases and removed nothing |
| `components/flow/Pages.tsx` | One import path, after the split |
| `components/flow/Zen.tsx` | Chat and Jobs in the menu |

## Decisions to check

1. **The tick passes the beta proxy**, although it is not in the route's list of open paths. Without that nothing could reach it. The proxy lets it through only with the right secret, and the route checks again. Without the secret it is 404, also for an approved tester.
2. **Pending accounts get 404 on `/chat` and `/jobs`**, as the route says. On every other screen they are still sent to sign-in. Signed-out visitors are sent to sign-in everywhere. Pending API calls get 403, as before.
3. **Three walk steps changed their meaning.** `beta rooms`, `beta needs-you` and `beta settings/ai-keys` failed before because they expected these to open. They are now `closed ...` and expect 404, as the contract says until wave 3.
4. **A browser cannot make a proposal.** `propose` is for server code only. A browser can list, accept, reject and undo.
5. **The walk has its own copy of the local InsForge stand-in.** The original, `tests/e2e/flow-insforge.ts`, has fixed ports and is outside P2. One shared file would be better.
6. The radio buttons in chat were drawn far too large in the Workspace. I fixed that in `flow.css`, because it is frozen after this wave.

## changed

`git diff --stat e14b6ce..HEAD`: 75 files changed, 3856 insertions(+), 1127 deletions(-)

```
 THIRD-PARTY-NOTICES.md                                |  16 ++
 apps/web/app/(tempo)/jobs/page.tsx                    |  11 +
 apps/web/app/api/flow/capture/route.ts                |   7 +
 apps/web/app/api/flow/coach/route.ts                  |   7 +
 apps/web/app/api/flow/jobs/route.ts                   |   7 +
 apps/web/app/api/flow/pages/route.ts                  |   7 +
 apps/web/app/api/flow/reach/route.ts                  |   7 +
 apps/web/app/api/flow/tick/route.ts                   |  12 +
 apps/web/app/api/flow/tick/run.ts                     |  32 +++
 apps/web/app/api/flow/today/route.ts                  |   7 +
 apps/web/components/flow/App.tsx                      |  77 +-----
 apps/web/components/flow/Calendar.tsx                 | 213 +----------------
 apps/web/components/flow/Capture.tsx                  | 153 ++++++++++++
 apps/web/components/flow/Coach.tsx                    | 199 ++++++++++++++++
 apps/web/components/flow/Jobs.tsx                     |  11 +
 apps/web/components/flow/Memory.tsx                   | 227 ++++++++++++++++++
 apps/web/components/flow/Pages.tsx                    |   2 +-
 apps/web/components/flow/Personal.tsx                 | 519 +---------------------------------------
 apps/web/components/flow/Plan.tsx                     | 213 +++++++++++++++++
 apps/web/components/flow/ProposalCard.tsx             | 236 +++++++++++++++++++
 apps/web/components/flow/Reach.tsx                    | 149 ++++++++++++
 apps/web/components/flow/Settings.tsx                 |  47 +---
 apps/web/components/flow/Tasks.tsx                    | 268 +--------------------
 apps/web/components/flow/Today.tsx                    | 106 +++++++++
 apps/web/components/flow/Zen.tsx                      |   4 +-
 apps/web/components/flow/areas/capture.css            |   2 +
 apps/web/components/flow/areas/coach.css              |   2 +
 apps/web/components/flow/areas/jobs.css               |   2 +
 apps/web/components/flow/areas/pages.css              |   2 +
 apps/web/components/flow/areas/reach.css              |   2 +
 apps/web/components/flow/areas/today.css              |   2 +
 apps/web/components/flow/flow.css                     |  42 ++++
 apps/web/components/flow/registry.tsx                 |  93 ++++++++
 apps/web/components/flow/routes.ts                    |   4 +
 apps/web/components/flow/ui.tsx                       |   2 +-
 apps/web/lib/ai/fakes/capture.ts                      |   7 +
 apps/web/lib/ai/fakes/coach.ts                        |   7 +
 apps/web/lib/ai/fakes/jobs.ts                         |   7 +
 apps/web/lib/ai/fakes/pages.ts                        |   7 +
 apps/web/lib/ai/fakes/reach.ts                        |   7 +
 apps/web/lib/ai/fakes/today.ts                        |   7 +
 apps/web/lib/insforge/flow/contract.ts                |  41 ++++
 apps/web/lib/insforge/flow/operations.ts              |  21 ++
 apps/web/lib/server/ops/flow/capture.ts               |   5 +
 apps/web/lib/server/ops/flow/coach.ts                 |   5 +
 apps/web/lib/server/ops/flow/jobs.ts                  |   9 +
 apps/web/lib/server/ops/flow/pages.ts                 |   5 +
 apps/web/lib/server/ops/flow/proposals.ts             | 101 ++++++++
 apps/web/lib/server/ops/flow/reach.ts                 |   9 +
 apps/web/lib/server/ops/flow/today.ts                 |   5 +
 apps/web/lib/surface.ts                               |  26 ++
 apps/web/package.json                                 |   4 +-
 apps/web/proxy.ts                                     |  13 +
 bun.lock                                              | 230 +++++++++++++++++-
 insforge/migrations/20261223100000_lead-proposals.sql | 371 +++++++++++++++++++++++++++++
 insforge/migrations/20261223100100_lead-areas.sql     |  55 +++++
 insforge/tests/flow-proposals.sql                     | 189 +++++++++++++++
 insforge/tests/tempo-flow.sql                         |  20 +-
 insforge/undo/lead_areas.sql                          |   7 +
 insforge/undo/lead_proposals.sql                      |  19 ++
 scripts/tempo-tick.ts                                 |  23 ++
 scripts/tempo-walk.ts                                 | 615 ++++++++++++++++++++++++++++++++++++++++++++++--
 scripts/walk/capture.ts                               |   5 +
 scripts/walk/coach.ts                                 |   5 +
 scripts/walk/jobs.ts                                  |   5 +
 scripts/walk/pages.ts                                 |   5 +
 scripts/walk/reach.ts                                 |   5 +
 scripts/walk/today.ts                                 |   5 +
 tests/unit/tempo-wave-base.test.tsx                   | 334 ++++++++++++++++++++++++++
 tests/unit/wave-capture.test.tsx                      |  19 ++
 tests/unit/wave-coach.test.tsx                        |  19 ++
 tests/unit/wave-jobs.test.tsx                         |  19 ++
 tests/unit/wave-pages.test.tsx                        |  19 ++
 tests/unit/wave-reach.test.tsx                        |  19 ++
 tests/unit/wave-today.test.tsx                        |  19 ++
 75 files changed, 3856 insertions(+), 1127 deletions(-)
```

## unknowns

- UNKNOWN: hosted InsForge. Nothing was run against it.
- `bun run test` leaves an untracked `work/` folder in the tree. Do not commit it. I moved mine to the scratch folder.

## notes for the lead (for wave 1 builders)

**Server**
- Fill `lib/server/ops/flow/<area>.ts`. It gets `{ u, op, input, db }`. `u` is the owner from the session. Never read an owner from `input`.
- `flowSql(db, "flow_<area>", u, op, input)` throws when SQL returns `{"error": "<FailureCode>"}`. The route turns that into the right status.
- Fill the SQL with `create or replace function public.flow_<area>` in your own block. Your undo file puts the empty version back (copy it from `20261223100100_lead-areas.sql`).
- **Do not start a helper function's name with `flow_`.** `insforge/tests/tempo-flow.sql` counts those, and no branch owns that file. Use `<area>_...` and revoke execute from public, anon and authenticated.
- In the browser: `callFlow(area, op, input)` from `lib/insforge/flow/operations.ts`, inside `run` from `useFlow()`.

**Proposals**
- Make them with `propose(db, u, { items, from })` from `lib/server/ops/flow/proposals.ts`. `from.area` can only be `coach`, `capture`, `jobs` or `rooms`. Today and Pages should use `coach`.
- `proposals.list`, `.accept`, `.reject` and `.undo` work on every area's address.
- Show them with `<ProposalCard proposal area onChange />` from `components/flow/ProposalCard.tsx`.
- Payload fields. Any other field is refused:
  - task: `title`, `description`, `priority`, `energy`, `timeEstimate`, `flexibility`, `dueAt`, `projectId`, `projectName`, `parentTaskId`, `checklist`
  - event: `title` with `startsAtMs` and optional `endsAtMs`, or with `startDate` and `endDate` (the end day is not included)
  - block: `title`, `localDate`, `startMinute`, `durationMinutes`, `startsAtMs`, `endsAtMs`, `kind`, `taskId`
  - page: `title`, `body`, `pageType`, `date` for a new one, or `noteId`, `before`, `after` for a changed one
  - memory: `content`, `sector`
- When your table gets a new column (`do_on`, `first_step`, `superseded_by`), replace `flow_proposal_<kind>` in your own block. Your undo file puts the old one back.
- Undo of a page gives `stale` if the person typed in it after Accept. Their words stay.

**Tick**
- Fill `reachTick(now, db)` and `jobsTick(now, db)`. One that fails does not stop the other.
- With `AI_PROVIDER=fake` the body `{"now": <ms>}` moves the clock. With a real provider it is ignored.
- `TEMPO_CRON_SECRET=<value> bun scripts/tempo-tick.ts` calls it every minute. The header is `x-tempo-cron-secret`.

**Look and canned answers**
- `areas/<area>.css` loads before `flow.css`. Start each selector with `.tf[data-tempo-flow]`.
- Add canned answers to `lib/ai/fakes/<area>.ts` with the key `tool:<area>-<name>`, and put `[[tool:<area>-<name>]]` in the system message. Your handler already loads the file.
- `web-push` has no types of its own. Reach needs a small declaration file in `lib/reach/`.
- Coach: `UniversalChat` has its own `h1`, so the Chat screen has two.
- `Tasks.tsx` and `Personal.tsx` still pass a few screens on, because older tests draw them that way. `registry.tsx` decides in the app.

**The walk for one area** (it skips the other screens; the full one took about 4 minutes)

```
PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3110 TEMPO_WALK_PG_PORT=55510 \
TEMPO_WALK_INSFORGE_PORT=47210 TEMPO_WALK_CONVEX_PORT=47211 TEMPO_WALK_AREAS=today \
flock ~/w/heavy.lock bun scripts/tempo-walk.ts
```

- Use your own row of the port table. The walk also uses the web port plus one.
- Put steps in `scripts/walk/<area>.ts`. Each gets `page`, `navigate`, `flow`, `api`, `rows` (reads the database), `propose`, `tick`, `user` and `other`.
