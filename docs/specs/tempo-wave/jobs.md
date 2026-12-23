# Goal 8 · Background jobs

status: done
branch: wave1/tempo-jobs  head: a1075d94c02d14491af909f1bb878f31967b58a3 (code, followed by the report commit)

WALK · Locally tested with the fake provider. The reviewer and lead decide acceptance. No push, merge or deployment.

## Preconditions

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| P1 | `git merge-base --is-ancestor b472e7f HEAD` | 0 | Started at b472e7f on wave1/tempo-jobs |
| P2 | `git status -sb` and `git diff --stat b472e7f..HEAD` | 0 | Clean start. Only the listed jobs paths below plus this report |
| P3 | `ls insforge/migrations` | 0 | Only 20261223160000_jobs-harness.sql added |
| P4 | `rg -l 'AI_PROVIDER\|TEMPO_CRON_SECRET\|NEXT_PUBLIC_INSFORGE_URL\|INSFORGE_API_KEY' apps/web/lib/ai/provider.ts apps/web/lib/server/ops/connect.ts scripts/tempo-walk.ts` | 0 | Existing settings and local fake, no new setting |
| P5 | `for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"; done` | 0 | All four UNSET |

## Test results (cloud agent sandbox)

S0 recorded before edits from lead.md at 116810f. `git diff --exit-code 116810f..b472e7f -- . ':!docs'` exited 0. Identical code and tests. I cancelled the duplicate baseline command while queued for the lock. The recorded baseline was 5,146 unit tests in 447 files, 5,143 passing, 3 todo and 0 failing, plus 261 browser tests.

Q1 used Bun 1.3.9, AI_PROVIDER=fake and `flock /home/user/w/heavy.lock bash /tmp/jobchecks/checks` for the following commands and Q7.

| Check | Command | Exit | Result |
|---|---|---:|---|
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile` | 0 | Installed |
| Q1 | `bun run lint` | 0 | 5 successful tasks |
| Q1 | `bun run typecheck` | 0 | 5 successful tasks |
| Q1, Q2 | `env -u CLAUDECODE bun run test` | 0 | 14 browser suites, 261 passing. 5,151 unit tests in 447 files, 5,148 passing, 3 existing todo, 0 failing. Five added, none removed or skipped |
| Q1 | `bun run scan:forbidden-tech` | 0 | Completed |
| Q1 | `bun run scan:ram-only-audit` | 0 | Completed |
| Q1 | `bun run scan:design-tokens` | 0 | Completed |
| Q1 | `bun run check:notices` | 0 | Completed |
| Q1 | `CI=1 bunx playwright test --reporter=line` | 0 | 54 passed, 90 skipped by existing test conditions |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | 1 successful task |
| Q3 | `bash /tmp/jobchecks/pg` | 0 | PostgreSQL 16 initdb and pg_ctl, temp socket on 55560. Applied scripts/insforge-local/stub.sql, then 48 migrations as project_admin. Ran all 17 available undo files in reverse order, then their migrations again |
| Q4 | `psql -Xq -v ON_ERROR_STOP=1 -1 -f apps/web/lib/harness/jobs.sql`, then separate psql query below | 0 | 1 run, 2 finished steps, 1 pending proposal. No page written |
| Q5 | Separate psql query below | 0 | 0 runs for B. SQL also checked missing on foreign get and approve, table and RPC privileges |
| Q6 | `git diff --stat b472e7f..HEAD` and `git diff --check b472e7f..HEAD` | 0 | Scope below. After the checks only trailing blank lines in three test files were trimmed and the report added |
| Q7 | Jobs walk command below | 0 | 28 PASS lines including 10 Jobs steps, 0 failures |

No P or Q command failed. Before implementation the new unit suite failed on the absent coach module. After correcting a duplicate account fixture the SQL test failed on the missing waiting state. The final focused run of `AI_PROVIDER=fake bun test tests/unit/wave-jobs.test.tsx tests/unit/tempo-wave-base.test.tsx` exited 0 with 46 passing. The SQL fixture also checks a late worker after stop and resume and reclaim after a lease expires.

```sql
select count(distinct r.id),count(s.id),count(distinct p.id)
from harness_runs r join harness_steps s on r.id=s.run_id
join flow_proposals p on p.from_id=r.id::text
where s.result is not null and p.status='pending';
-- 1|2|1
select jsonb_array_length(flow_jobs('00000000-0000-4000-8000-00000000000b','list','{}')->'runs');
-- 0
```

## Goal checks

At each width a signed-in tester gave a goal and completion criteria. A tick before approval left zero steps complete. The tester approved in a separate Jobs tab and closed it. Two concurrent ticks with the same time completed one step. An old version returned HTTP 409 stale. Stop held across a tick and reload. Resume kept the first step's id, text and finish time. The final tick and its replay produced one pending page proposal and no matching note. The card showed Accept, Edit and Reject. The walk left the decision open.

Both accounts checked a foreign job by id and list with a spoofed owner and on screen. At 390 B also checked A's actual completed run and proposals. The "Private outline 1280" visible at 390 belongs to B, created as the foreign fixture during A's walk.

```sh
env -u CLAUDECODE AI_PROVIDER=fake PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3160 TEMPO_WALK_PG_PORT=55560 TEMPO_WALK_INSFORGE_PORT=47260 TEMPO_WALK_CONVEX_PORT=47261 TEMPO_WALK_AREAS=jobs flock /home/user/w/heavy.lock bun scripts/tempo-walk.ts
```

Recorded walk output and screenshots

```
PASS 1280 jobs: review plan
PASS 1280 jobs: closed tab and duplicate tick
PASS 1280 jobs: stop
PASS 1280 jobs: resume and pending proposal
PASS 1280 jobs: other account
PASS 390 jobs: review plan
PASS 390 jobs: closed tab and duplicate tick
PASS 390 jobs: stop
PASS 390 jobs: resume and pending proposal
PASS 390 jobs: other account
playwright-report/tempo-walk-Fd3CEU/1280-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-Fd3CEU/1280-jobs-other-account.jpg
playwright-report/tempo-walk-Fd3CEU/1280-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-Fd3CEU/1280-jobs-review-plan.jpg
playwright-report/tempo-walk-Fd3CEU/1280-jobs-stop.jpg
playwright-report/tempo-walk-Fd3CEU/390-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-Fd3CEU/390-jobs-other-account.jpg
playwright-report/tempo-walk-Fd3CEU/390-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-Fd3CEU/390-jobs-review-plan.jpg
playwright-report/tempo-walk-Fd3CEU/390-jobs-stop.jpg
```

## Changed

`git diff --stat b472e7f..HEAD` at the code head

```
 apps/web/components/flow/Jobs.tsx                  | 163 ++++++++++++++++++++-
 apps/web/components/flow/areas/jobs.css            |  30 +++-
 apps/web/lib/ai/fakes/jobs.ts                      |  13 +-
 apps/web/lib/harness/coach.ts                      | 101 +++++++++++++
 apps/web/lib/harness/jobs.sql                      |  57 +++++++
 apps/web/lib/server/ops/flow/jobs.ts               |  40 ++++-
 .../migrations/20261223160000_jobs-harness.sql     | 135 +++++++++++++++++
 insforge/undo/jobs_harness.sql                     |  16 ++
 scripts/walk/jobs.ts                               | 101 ++++++++++++-
 tests/unit/wave-jobs.test.tsx                      |  58 ++++++++
 10 files changed, 696 insertions(+), 18 deletions(-)
```

## Notes for the lead

The worker reads matching chats and sources through source_context. A job drafts a new page. The last step and the lead's flow_proposal operation with op propose share a SQL transaction to prevent a duplicate card on retry. A tick claims up to four jobs, one step each, with a ten-minute lease. A provider failure pauses the job for manual resume. The isolated route unit test has no database, so the default worker returns without a claim in test mode when the InsForge URL is absent. The injected unit worker and local walk exercise claims. The shared form's Saved toast refers to the job plan.

Done · Local implementation, SQL checks and browser evidence recorded.
Needs me · No file requests. Independent review and merge remain with the assigned reviewer and lead.
UNKNOWN · The referenced 20 December TRD sections 3.4 and 7 and a separate jobs spec were absent. The checkout's TRD section 7 covers security. Run and step fields follow the wave contract and route. Live AI, hosted scheduling and physical device accessibility were not tested.
