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

## Follow-up 1

status: stuck
branch: wave1/tempo-jobs  head: df258927d1a1f7b83822c8cae29f61ba9ee707d3 (code before the report commit)

WALK · Follow-up to 39c6a54. Q1 failed after three Playwright attempts. Q2 through Q7 completed. The reviewer and lead decide acceptance.

- S1. Each answer commits before review. The last save keeps the lease through the check. Resume and lease recovery use the saved answers. Only the proposal and the transition to done share the final transaction. A failed check shows the short reason or a plain explanation if the response was unreadable.
- S2. Not now stops an unapproved plan. Review plan brings it back to waiting, where it still needs approval.
- S3. The merge asks for at most 12,000 characters and requests 16,384 output tokens through the budgeted provider. Planning and steps keep their original limits.
- S6. On a stale Stop the screen reads the current run and retries once if the status still matches. Otherwise it shows the new state.

### Preconditions

| Check | Command | Exit | Result |
|---|---|---:|---|
| P1 | `git merge-base --is-ancestor 39c6a54 HEAD` and the same check for b472e7f | 0 | Both ancestors |
| P2 | `git status -sb` | 0 | Clean start on wave1/tempo-jobs |
| P3 | `ls insforge/migrations` | 0 | 20261223160100 in the jobs block |
| P4 | `rg -l 'AI_PROVIDER\|TEMPO_CRON_SECRET\|NEXT_PUBLIC_INSFORGE_URL\|INSFORGE_API_KEY' apps/web/lib/ai/provider.ts apps/web/lib/server/ops/connect.ts scripts/tempo-walk.ts` | 0 | Existing settings and local fake, no new setting |
| P5 | Same four-variable presence loop as above | 0 | All four UNSET |

### Test results (cloud agent sandbox)

S0 from the review and the prior run at 39c6a54 was 5,151 unit tests, including 3 todo, plus 261 browser tests. Before the worker change, both new unit cases failed because the second model call came before any save. `AI_PROVIDER=fake bun test tests/unit/wave-jobs.test.tsx` then exited 0 with 8 passing. The separate pre-change SQL run was cancelled in the queue.

Q1 used Bun 1.3.9 with AI_PROVIDER=fake. Heavy commands ran serially under `/home/user/w/heavy bash /tmp/jobsf1/checks`.

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile` | 0 | Installed |
| Q1 | `bun run lint` | 1 → 0 | Replaced the paragraph with role status with native output. Five tasks succeeded on retry |
| Q1 | `bun run typecheck` | 0 | Five tasks |
| Q1, Q2 | `env -u CLAUDECODE bun run test` | 0 | 261 passed across 14 browser suites. 5,153 unit tests in 447 files, 5,150 passed, 3 existing todo, 0 failed. Two added, none removed or skipped |
| Q1 | `bun run scan:forbidden-tech` | 0 | Completed |
| Q1 | `bun run scan:ram-only-audit` | 0 | Completed |
| Q1 | `bun run scan:design-tokens` | 0 | Completed |
| Q1 | `bun run check:notices` | 0 | Completed |
| Q1 | `CI=1 bunx playwright test --reporter=line` | 1 → 1 → 1 | First run 53 passed, 90 skipped, 1 timeout in task-views-core after reaching Energy. Second run 53 passed, 90 skipped, 1 phone-reading failure. Third run 53 passed, 90 skipped by test conditions, 1 failure in task-views-core.spec.ts:14. Test timeout of 30000ms exceeded. FAIL |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | One task |
| Q3 | `bash /tmp/jobsf1/pg` | 0 | PostgreSQL 16, fresh temporary socket on port 55560, stub then 49 migrations under project_admin, 18 available undos in reverse order, 18 reapplications |
| Q4 | `psql -Xq -v ON_ERROR_STOP=1 -1 -f apps/web/lib/harness/jobs.sql` and separate read-back SQL above | 0 | One job, two saved answers, one pending proposal. No note saved |
| Q5 | Separate account B query above | 0 | Zero runs |
| Q6 | `git diff --stat b472e7f..HEAD` and `git diff --check 39c6a54..HEAD` | 0 | Jobs paths only. No dependency or frozen file changes |
| Q7 | Walk below | 0 | 36 PASS including 18 Jobs checks, 0 failures |

### Goal checks

The walk exercised plan approval, a closed tab, duplicate ticks, stale versions, Stop and Resume, pending proposals and account isolation at both widths. Not now survived a tick and reload with zero answers. Review plan required approval again. A tick intercepted the first Stop request. Two Stop requests finished with one answer saved. The walk simulated a failed check through the worker SQL operations, displayed the reason and compared both answer IDs, contents and finish times before and after Resume. The unit tests exercised incomplete and malformed model replies.

```sh
env -u CLAUDECODE AI_PROVIDER=fake PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3160 TEMPO_WALK_PG_PORT=55560 TEMPO_WALK_INSFORGE_PORT=47260 TEMPO_WALK_CONVEX_PORT=47261 TEMPO_WALK_AREAS=jobs /home/user/w/heavy bun scripts/tempo-walk.ts
```

Recorded walk output and screenshots

```
PASS 1280 jobs: review plan
PASS 1280 jobs: closed tab and duplicate tick
PASS 1280 jobs: stop
PASS 1280 jobs: resume and pending proposal
PASS 1280 jobs: other account
PASS 1280 jobs: decline plan
PASS 1280 jobs: stop during a tick
PASS 1280 jobs: check paused
PASS 1280 jobs: retry check only
PASS 390 jobs: review plan
PASS 390 jobs: closed tab and duplicate tick
PASS 390 jobs: stop
PASS 390 jobs: resume and pending proposal
PASS 390 jobs: other account
PASS 390 jobs: decline plan
PASS 390 jobs: stop during a tick
PASS 390 jobs: check paused
PASS 390 jobs: retry check only
playwright-report/tempo-walk-rBmawh/1280-jobs-check-paused.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-decline-plan.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-other-account.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-retry-check-only.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-review-plan.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-rBmawh/1280-jobs-stop.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-check-paused.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-decline-plan.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-other-account.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-retry-check-only.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-review-plan.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-rBmawh/390-jobs-stop.jpg
```

### Changed since 39c6a54

The code diff precedes this report commit. The report adds only docs/specs/tempo-wave/jobs.md to the paths below.

```
 apps/web/components/flow/Jobs.tsx                  | 38 +++++++---
 apps/web/lib/harness/coach.ts                      | 19 +++--
 apps/web/lib/harness/jobs.sql                      | 21 ++++++
 apps/web/lib/server/ops/flow/jobs.ts               | 22 +++++-
 .../migrations/20261223160100_jobs-checkpoint.sql  | 74 +++++++++++++++++++
 insforge/undo/jobs_checkpoint.sql                  |  8 ++
 scripts/walk/jobs.ts                               | 86 ++++++++++++++++++++++
 tests/unit/wave-jobs.test.tsx                      | 37 +++++++++-
 8 files changed, 286 insertions(+), 19 deletions(-)
```

### Failure logs

The first lint run flagged useSemanticElements at Jobs.tsx line 132. The first Playwright run exceeded 30 seconds in task-views-core. The second run passed task-views-core but found text below 16px on the Energy page at 390px, without overflow. The third run timed out again in task-views-core at 30 seconds. These pages and tests are outside jobs scope. Retries ran under `/home/user/w/heavy bash /tmp/jobsf1/recheck` and `/home/user/w/heavy bash /tmp/jobsf1/retry3`. The last 20 lines of each failure follow.

lint

```
tempo-rhythm-web:lint: Diagnostics not shown: 113.
tempo-rhythm-web:lint: Checked 1023 files in 1980ms. No fixes applied.
tempo-rhythm-web:lint: Found 1 error.
tempo-rhythm-web:lint: Found 65 warnings.
tempo-rhythm-web:lint: Found 67 infos.
tempo-rhythm-web:lint: lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:   × Some errors were emitted while running checks.
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:
tempo-rhythm-web:lint: error: script "lint" exited with code 1
 ERROR  tempo-rhythm-web#lint: command (/home/user/w/wave1-tempo-jobs/apps/web) /home/user/w/bun139/bin/bun run lint exited (1)

 Tasks:    4 successful, 5 total
Cached:    4 cached, 5 total
  Time:    2.954s
Failed:    tempo-rhythm-web#lint

 ERROR  run failed: command  exited (1)
error: script "lint" exited with code 1
```

e2e

```

[140/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder mounts its component
[141/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder?from=<id> mounts its component
[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:221092) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example

[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:221469) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  1 failed
    [chromium] › tests/e2e/task-views-core.spec.ts:14:7 › core task views › today, inbox, project, priority, and energy views share one persisted task record
  90 skipped
  53 passed (2.6m)
```

e2e2

```
[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example
[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:236227) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example

[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:236412) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  1 failed
    [chromium] › tests/e2e/phone-reading.spec.ts:21:7 › readable phone type and no sideways scroll at /tasks/energy
  90 skipped
  53 passed (2.1m)
```

e2e3

```
[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[141/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder?from=<id> mounts its component
[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:250104) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example

[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:250363) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  1 failed
    [chromium] › tests/e2e/task-views-core.spec.ts:14:7 › core task views › today, inbox, project, priority, and energy views share one persisted task record
  90 skipped
  53 passed (2.4m)
```

### Notes for the lead

Apply the checkpoint migration before starting the new worker. It retains the prior function as jobs_base with the same restricted privileges. Undo retains the answers and the additional columns. An older worker cannot merge a fully answered run paused before proposal creation. Reapply the migration and use the new worker to finish those runs.

Done · WALK local implementation and evidence. No push or deployment.
Needs me · Lead to investigate the task views timeout and phone text check outside this route. S4 and S5 remain with the lead as requested. Inject the worker in the shared route test so the test-only early return can go. Move apps/web/lib/harness/jobs.sql into insforge/tests with runner-compatible account fixtures so CI runs it.
UNKNOWN · Cause of the intermittent Playwright failures. Live model output size and quality, hosted scheduling, hosted database permissions and physical phones. The referenced 20 December TRD sections remain absent. The fake provider does not enforce token limits.

## Wave 2

WALK · Locally tested with the fake provider. Independent review and lead decision pending.
Branch `wave2/tempo-jobs`, base `1626feb`, head `74994db201817bc14f52686b6f1c4016d7ceb977` (before the report commit).

### J1 and J2

The planner chooses from a server-owned list of steps for matching Tempo chats and sources, general knowledge and a draft page proposal. Unknown instructions trigger one more budgeted attempt. Any remaining unsupported instructions are removed. A checklist is available even when no steps survive. A separate explanation stays with the saved plan through reload, approval and the worker's final check.

The fake model tests cover current flat listings, unchanged Friday packing, a web request disguised as knowledge, a corrected retry, an unavailable calendar, a model-reported gap and a draft for the person to send. The walk checks the notice above Approve plan after reload while still waiting, reads the saved plan and checks the other account gets no access.

### Preconditions

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| P1 | `git rev-parse --short HEAD`, `git status -sb`, `git merge-base --is-ancestor 1626feb HEAD` | 0 | Clean start on wave2/tempo-jobs at 1626feb |
| P2 | `git diff --stat 1626feb..HEAD` | 0 | Jobs paths only |
| P3 | `ls insforge/migrations` | 0 | 20261224160000 with jobs_limits.sql undo |
| P4 | `rg -l AI_PROVIDER apps/web/lib/ai/provider.ts` | 0 | Existing fake provider, no new settings |
| P5 | Presence loop below | 0 | All four UNSET |

```sh
for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"; done
```

### Test results (cloud agent sandbox)

Bun 1.3.9 (`bun --version`, exit 0). AI_PROVIDER=fake. Heavy work ran serially through `/home/user/w/heavy`, including `bash /tmp/jobsw2/q`. S0 used the focused command below before edits, 8 tests, 0 failures, exit 0. First red run had 9 passing and 4 failing, exit 1. The pre-migration SQL assertion (`bash /tmp/jobsw2/pg red`) failed with exit 3.

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| Q1 | `bun install --frozen-lockfile` | 0 | Lock unchanged |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1, Q2 | `env -u CLAUDECODE bun test tests/unit/wave-jobs.test.tsx` | 0 | 15 tests, 0 failed, 0 skipped. Seven added |
| Q1 | `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 each | |
| Q3 | `bash /tmp/jobsw2/pg check` | 0 | Fresh PostgreSQL 16 socket, port 55560, stub, migrations as project_admin, undo and reapply jobs limits |
| Q4, Q5 | `psql -XqAt -v ON_ERROR_STOP=1 -1 -f apps/web/lib/harness/jobs.sql` and separate reads below | 0 | One run with the notice, zero runs visible to B |
| Q6 | `git diff --stat 1626feb..HEAD`, `git diff --check 1626feb..HEAD` | 0 | Below |
| Q7 | Walk below | 0 | 38 PASS lines, including 20 Jobs checks. Both screenshots show the notice and approval together |

```sql
select count(*) from harness_runs where limitation='No web access.';
select jsonb_array_length(flow_jobs('00000000-0000-4000-8000-00000000000b','list','{}')->'runs');
```

```sh
env -u CLAUDECODE AI_PROVIDER=fake NEXT_TELEMETRY_DISABLED=1 PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3160 TEMPO_WALK_PG_PORT=55560 TEMPO_WALK_INSFORGE_PORT=47260 TEMPO_WALK_CONVEX_PORT=47261 TEMPO_WALK_AREAS=jobs bun scripts/tempo-walk.ts
```

Recorded walk output and screenshots

```
PASS build
PASS database
PASS servers
PASS browser
PASS 1280 replay form
PASS 1280 sign-in
PASS 1280 verify
PASS 1280 wrong code
PASS 1280 login
PASS 1280 used code
PASS 1280 onboarding
PASS 1280 jobs: review plan
PASS 1280 jobs: closed tab and duplicate tick
PASS 1280 jobs: stop
PASS 1280 jobs: resume and pending proposal
PASS 1280 jobs: other account
PASS 1280 jobs: decline plan
PASS 1280 jobs: stop during a tick
PASS 1280 jobs: check paused
PASS 1280 jobs: retry check only
PASS 1280 jobs: limits before approval
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 jobs: review plan
PASS 390 jobs: closed tab and duplicate tick
PASS 390 jobs: stop
PASS 390 jobs: resume and pending proposal
PASS 390 jobs: other account
PASS 390 jobs: decline plan
PASS 390 jobs: stop during a tick
PASS 390 jobs: check paused
PASS 390 jobs: retry check only
PASS 390 jobs: limits before approval
playwright-report/tempo-walk-zBlaA2/1280-jobs-check-paused.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-decline-plan.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-limits-before-approval.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-other-account.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-retry-check-only.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-review-plan.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-zBlaA2/1280-jobs-stop.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-check-paused.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-decline-plan.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-limits-before-approval.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-other-account.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-retry-check-only.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-review-plan.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-zBlaA2/390-jobs-stop.jpg
```

### Failure tails

red

```

      at <anonymous> (/home/user/w/wave2-tempo-jobs/tests/unit/wave-jobs.test.tsx:158:45)
(fail) a fake web step is retried once and removed even when labelled as knowledge
error
{
  code: "unavailable",
  retryable: true,
}
(fail) a corrected retry keeps the explanation and uses the corrected steps
error
{
  code: "unavailable",
  retryable: true,
}
(fail) an unsupported app alone leaves one feasible step

 9 pass
 4 fail
 35 expect() calls
Ran 13 tests across 1 file. [238.00ms]
```

sqlred

```
waiting for server to start.... done
server started
psql:insforge/migrations/20261210214000_tempo-waitlist-signups.sql:16: NOTICE:  relation "waitlist_signups_email_key" already exists, skipping
psql:insforge/migrations/20261221060000_tempo-vectors.sql:105: NOTICE:  pgvector is not available: vector search stays off
psql:apps/web/lib/harness/jobs.sql:93: ERROR:  assertion failed
CONTEXT:  PL/pgSQL function inline_code_block line 8 at ASSERT
waiting for server to shut down.... done
server stopped
```

### Scope at the code head before adding this report

```
 apps/web/components/flow/Jobs.tsx                  |  2 +
 apps/web/lib/harness/coach.ts                      | 31 +++++----
 apps/web/lib/harness/jobs.sql                      | 15 +++++
 apps/web/lib/harness/planner.ts                    | 71 ++++++++++++++++++++
 insforge/migrations/20261224160000_jobs-limits.sql | 32 +++++++++
 insforge/undo/jobs_limits.sql                      |  9 +++
 scripts/walk/jobs.ts                               | 39 ++++++++++-
 tests/unit/wave-jobs.test.tsx                      | 75 ++++++++++++++++++++++
 8 files changed, 259 insertions(+), 15 deletions(-)
```

Done · WALK local changes and evidence. No remote activity.
Needs me · Independent review and lead merge. Apply the migration before using the planner. Undo restores the prior interface and retains the notice column. Existing plans are not rewritten.
UNKNOWN · Full suite and standalone build left to the lead. Live model behaviour and physical devices were not tested. The fixed step vocabulary limits wording. Detecting when to explain a missing tool depends on model reporting and English request patterns. The server checks every new step independently of those signals.

## Wave 2 · attempt 2 of 3

WALK · Locally tested with the fake provider. Independent review and lead decision pending.
Branch `wave2/tempo-jobs`, base `1626feb`, code head `fd1cbe19bfc5da1dfca43ecff3c73eae529a6841`.

### J1 and J2

The planner chooses from a server-owned list of steps for matching Tempo chats and sources, general knowledge and a draft page proposal. Unknown instructions trigger one more budgeted attempt. Any remaining unsupported instructions are removed. A checklist is available even when no steps survive. A separate explanation stays with the saved plan through reload, approval and the worker's final check.

The fake model tests cover current flat listings, unchanged Friday packing, a web request disguised as knowledge, a corrected retry, an unavailable calendar, a model-reported gap and a draft for the person to send. The walk checks the notice above Approve plan after reload while still waiting, reads the saved plan and checks the other account gets no access.

### Review cases

Every new plan includes the same description of the three harness tools and their limits. The Jobs screen also supplies it for historical rows. The walk checks an ordinary goal and a listings request at both widths. The table shows the additional explanation in fake-provider tests.

| Goal or input | Result |
|---|---|
| pay my electricity bill | I can’t make payments. |
| make a payment for rent | I can’t make payments. |
| read the file I never uploaded, with and without a path | I can’t open files you haven’t shared. |
| open taxes.pdf from my computer | I can’t open files you haven’t shared. |
| sending mail to my landlord | I can’t send messages or email. |
| email my landlord the photos | I can’t send messages or email. |
| google the cheapest flights | I can’t look things up online. |
| Call the landlord and book a viewing, rejected twice | I can’t make phone calls. |
| find current flat listings in my town | Online limit with a checklist, no web step |
| plan my packing for Friday | Fixed line only, same two instructions and one call |
| Draft a message for me to send on Friday | Fixed line only |
| SQL start with Search the web for current listings | validation, no run |
| Missing or unknown action, approved ID with altered text, legacy string start | validation, no run |
| Approved lookup and draft actions | Waiting, saved with IDs and matching text |

The server maps exact model text to stable action IDs. A unit test compares the full SQL dictionary with TypeScript. PostgreSQL checks the whole pair at the run table and requires each step to match the run and position. Updates cannot replace an approved plan. The old string-only entry points cannot bypass the table check.

### Preconditions

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| P1 | `git rev-parse --short HEAD`, `git status -sb`, `git merge-base --is-ancestor 1626feb HEAD` | 0 | Clean start on wave2/tempo-jobs at 9580e53 |
| P2 | `git diff --stat 1626feb..HEAD` | 0 | Jobs paths only |
| P3 | `ls insforge/migrations` | 0 | 20261224160000 and 20261224160100 with jobs_limits.sql and jobs_actions.sql undo |
| P4 | `rg -l AI_PROVIDER apps/web/lib/ai/provider.ts` | 0 | Existing fake provider, no new settings |
| P5 | Presence loop below | 0 | All four UNSET |

```sh
for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"; done
```

### Test results (cloud agent sandbox)

Bun 1.3.9 (`bun --version`, exit 0). AI_PROVIDER=fake. Heavy work ran serially through `/home/user/w/heavy`, including `bash /tmp/jobsfix2/q`. S0 used the focused command below before edits, 15 tests, 0 failures, exit 0. First red run had 7 passing and 18 failing, exit 1. The pre-migration SQL assertion (`bash /tmp/jobsfix2/pg red`) failed with exit 3.

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| Q1 | `bun install --frozen-lockfile` | 0 | Lock unchanged |
| Q1 | `bun run lint` | 0 | Five tasks successful |
| Q1 | `bun run typecheck` | 0 | Five tasks successful |
| Q1, Q2 | `env -u CLAUDECODE bun test tests/unit/wave-jobs.test.tsx` | 0 | 25 tests, 0 failed, 0 skipped. Ten added in this round |
| Q1 | `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 each | |
| Q3 | `bash /tmp/jobsfix2/pg check` | 0 | Fresh PostgreSQL 16 socket, port 55560, stub, migrations as project_admin, undo and reapply limits and actions. Also rolled back actions after saving three runs and verified all three retained their text and the action_id column was gone |
| Q4, Q5 | `psql -XqAt -v ON_ERROR_STOP=1 -1 -f apps/web/lib/harness/jobs.sql` and separate reads below | 0 | One run with the notice, zero runs visible to B |
| Q6 | `git diff --stat 1626feb..HEAD`, `git diff --check 1626feb..HEAD` | 0 | Below |
| Q7 | Walk below | 0 | 38 PASS lines, including 20 Jobs checks. Both screenshots show the notice and approval together |

```sql
select action_id,instruction from harness_steps order by action_id;
-- actions | Draft two small actions
-- checklist | Draft a checklist from the details you shared
-- lookup | Look for useful details in your chats and sources (two rows)
select count(*) from harness_runs where limitation='No web access.';
select jsonb_array_length(flow_jobs('00000000-0000-4000-8000-00000000000b','list','{}')->'runs');
```

```sh
env -u CLAUDECODE AI_PROVIDER=fake NEXT_TELEMETRY_DISABLED=1 PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3160 TEMPO_WALK_PG_PORT=55560 TEMPO_WALK_INSFORGE_PORT=47260 TEMPO_WALK_CONVEX_PORT=47261 TEMPO_WALK_AREAS=jobs bun scripts/tempo-walk.ts
```

Recorded walk output and screenshots

```
PASS build
PASS database
PASS servers
PASS browser
PASS 1280 replay form
PASS 1280 sign-in
PASS 1280 verify
PASS 1280 wrong code
PASS 1280 login
PASS 1280 used code
PASS 1280 onboarding
PASS 1280 jobs: review plan
PASS 1280 jobs: closed tab and duplicate tick
PASS 1280 jobs: stop
PASS 1280 jobs: resume and pending proposal
PASS 1280 jobs: other account
PASS 1280 jobs: decline plan
PASS 1280 jobs: stop during a tick
PASS 1280 jobs: check paused
PASS 1280 jobs: retry check only
PASS 1280 jobs: limits before approval
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 jobs: review plan
PASS 390 jobs: closed tab and duplicate tick
PASS 390 jobs: stop
PASS 390 jobs: resume and pending proposal
PASS 390 jobs: other account
PASS 390 jobs: decline plan
PASS 390 jobs: stop during a tick
PASS 390 jobs: check paused
PASS 390 jobs: retry check only
PASS 390 jobs: limits before approval
playwright-report/tempo-walk-gJL6HZ/1280-jobs-check-paused.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-decline-plan.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-limits-before-approval.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-other-account.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-retry-check-only.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-review-plan.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-gJL6HZ/1280-jobs-stop.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-check-paused.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-decline-plan.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-limits-before-approval.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-other-account.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-retry-check-only.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-review-plan.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-gJL6HZ/390-jobs-stop.jpg
```

### Failure tails

The pre-fix focused tests exited 1 and SQL exited 3. The first Q1 lint and unit commands exited 1. The scoped diagnostic in apps/web, `node_modules/.bin/biome lint components/flow/Jobs.tsx lib/harness/coach.ts lib/harness/planner.ts`, exited 1 on noPrototypeBuiltins. Switched to Object.hasOwn. Three unit failures came from matching the key “text” in rejected JSON as a request to message someone. The detector now reads the values. The first queued recheck stopped with signal 15 (143) before the checks ran. Requeued `/home/user/w/heavy bash /tmp/jobsfix2/recheck` for diagnosis and Q1 reruns. SQL and walk ran on 3546344 before those two planner corrections. Neither correction affects the walk inputs. No timeout retry was needed. No admin account was used.

red

```
    ],
  }

- Expected  - 8
+ Received  + 4

      at <anonymous> (/home/user/w/wave2-tempo-jobs/tests/unit/wave-jobs.test.tsx:213:17)
(fail) a rejected call is not explained as an app [1.00ms]
ENOENT: no such file or directory, open 'insforge/migrations/20261224160100_jobs-actions.sql'
    path: "insforge/migrations/20261224160100_jobs-actions.sql",
 syscall: "open",
   errno: -2,
    code: "ENOENT"

(fail) SQL and the planner approve exactly the same actions and text [28.00ms]

 7 pass
 18 fail
 50 expect() calls
Ran 25 tests across 1 file. [559.00ms]
```

sqlred

```
waiting for server to start.... done
server started
psql:insforge/migrations/20261210214000_tempo-waitlist-signups.sql:16: NOTICE:  relation "waitlist_signups_email_key" already exists, skipping
psql:insforge/migrations/20261221060000_tempo-vectors.sql:105: NOTICE:  pgvector is not available: vector search stays off
psql:apps/web/lib/harness/jobs.sql:98: ERROR:  assertion failed
CONTEXT:  PL/pgSQL function inline_code_block line 11 at ASSERT
waiting for server to shut down.... done
server stopped
```

lint

```
tempo-rhythm-web:lint: Diagnostics not shown: 118.
tempo-rhythm-web:lint: Checked 1029 files in 953ms. No fixes applied.
tempo-rhythm-web:lint: Found 1 error.
tempo-rhythm-web:lint: Found 65 warnings.
tempo-rhythm-web:lint: Found 72 infos.
tempo-rhythm-web:lint: lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:   × Some errors were emitted while running checks.
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:
tempo-rhythm-web:lint: error: script "lint" exited with code 1
 ERROR  tempo-rhythm-web#lint: command (/home/user/w/wave2-tempo-jobs/apps/web) /home/user/w/bun139/bin/bun run lint exited (1)

 Tasks:    4 successful, 5 total
Cached:    4 cached, 5 total
  Time:    1.371s
Failed:    tempo-rhythm-web#lint

 ERROR  run failed: command  exited (1)
error: script "lint" exited with code 1
```

diagnose

```
  i See MDN web docs for more details.

  i Safe fix: Use 'Object.hasOwn()' instead.

     72  72 │     function check(steps: unknown, missing: unknown) {
     73  73 │       for (const name of Array.isArray(missing) ? missing : []) {
     74     │ - ······if·(typeof·name·===·"string"·&&·Object.prototype.hasOwnProperty.call(reasons,·name))·gaps.add(name·as·keyof·typeof·reasons);
         74 │ + ······if·(typeof·name·===·"string"·&&·Object.hasOwn(reasons,·name))·gaps.add(name·as·keyof·typeof·reasons);
     75  75 │         else {
     76  76 │           rejected = true;


Checked 3 files in 25ms. No fixes applied.
Found 1 error.
Found 1 info.
lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  × Some errors were emitted while running checks.


```

unit

```
(pass) explains the job limits before approval for pay my electricity bill [1.00ms]
(pass) explains the job limits before approval for make a payment for rent
(pass) explains the job limits before approval for read the file I never uploaded
(pass) explains the job limits before approval for read the file /tmp/never-given.txt that I never uploaded
(pass) explains the job limits before approval for open taxes.pdf from my computer
(pass) explains the job limits before approval for sending mail to my landlord [1.00ms]
(pass) explains the job limits before approval for email my landlord the photos
(pass) explains the job limits before approval for google the cheapest flights
(pass) a rejected call is not explained as an app
(pass) SQL and the planner approve exactly the same actions and text [3.00ms]

3 tests failed:
(fail) a fake web step is retried once and removed even when labelled as knowledge [1.00ms]
(fail) a corrected retry keeps the explanation and uses the corrected steps [1.00ms]
(fail) an unsupported app alone leaves one feasible step

 22 pass
 3 fail
 52 expect() calls
Ran 25 tests across 1 file. [298.00ms]
```

### Scope at the code head before adding this report

```
 apps/web/components/flow/Jobs.tsx                  |  14 +-
 apps/web/lib/harness/coach.ts                      |  33 ++--
 apps/web/lib/harness/jobs.sql                      |  39 ++++-
 apps/web/lib/harness/planner.ts                    | 110 +++++++++++++
 docs/specs/tempo-wave/jobs.md                      | 171 +++++++++++++++++++++
 insforge/migrations/20261224160000_jobs-limits.sql |  32 ++++
 .../migrations/20261224160100_jobs-actions.sql     |  72 +++++++++
 insforge/undo/jobs_actions.sql                     |  12 ++
 insforge/undo/jobs_limits.sql                      |   9 ++
 scripts/walk/jobs.ts                               |  50 +++++-
 tests/unit/wave-jobs.test.tsx                      | 113 +++++++++++++-
 11 files changed, 632 insertions(+), 23 deletions(-)
```

Done · WALK local changes and evidence. No remote activity.
Needs me · Independent review and lead merge. Apply the migration before using the planner. Undo actions before limits. The actions undo restores plain text in order and removes its functions, triggers and column. The earlier limits undo retains the notice column. The forward migration leaves historical rows unchanged.
UNKNOWN · Full suite and standalone build left to the lead. Live model behaviour and physical devices were not tested. The fixed step vocabulary limits wording. Detecting when to explain a missing tool depends on model reporting and English request patterns. The server checks every new step independently of those signals.

## Wave 2 · attempt 3 of 3

WALK · Locally tested with the fake provider. Independent review and lead decision pending.
Branch `wave2/tempo-jobs`, base `1626feb`, code head `26fbf65b2b11a8edceddc5372d07f127b3beb712`.

### J1, J2 and L3

Every plan shows the fixed line above Approve plan, including after reload.

> I can use your Tempo chats and sources, draw on what I know, and write drafts for you to review. I can’t go online, use other apps, pay, send messages or open files you haven’t shared.

The planner receives the request for drafting. The limit check receives only the model's steps and missing field. It keeps exact known IDs across the retry, deduplicates them and ignores prose, unknown IDs and unrelated fields. A refused step still triggers one retry. If no approved step survives, the person gets a checklist.

### Reviewer cases

All rows include the fixed line. Each specific reason is followed by “I can make a checklist from what you know.”

| Goal or model input | Extra reason | Plan |
|---|---|---|
| pay my electricity bill | None | Lookup and draft |
| make a payment for rent | None | Lookup and draft |
| read the file I never uploaded | None | Lookup and draft |
| read the file /tmp/never-given.txt that I never uploaded | None | Lookup and draft |
| open taxes.pdf from my computer | None | Lookup and draft |
| sending mail to my landlord | None | Lookup and draft |
| email my landlord the photos | None | Lookup and draft |
| google the cheapest flights | None | Lookup and draft |
| open a new packing list | None | Lookup and draft |
| write a text summary of Friday | None | Lookup and draft |
| bill of materials for the shelf | None | Lookup and draft |
| text my landlord the photos | None | Lookup and draft |
| whatsapp the landlord about the leak | None | Lookup and draft |
| summarize my notes from this week | None | Lookup and draft |
| Call the landlord and book a viewing | None | Lookup and draft |
| find current flat listings in my town | None | Lookup and draft |
| plan my packing for Friday | None | Lookup and draft |
| Draft a message for me to send on Friday | None | Lookup and draft |
| Listings with refused web action | I can’t look things up online. | Two approved steps after one retry |
| Listings with missing web | I can’t look things up online. | Two approved steps plus checklist |
| Rejected call, calendar or unknown action | None | Checklist |
| Web prose disguised as knowledge | None | Two approved steps |
| Corrected retry after web action | I can’t look things up online. | Corrected step |
| `web` in missing or refused action | I can’t look things up online. | Checklist added for missing, checklist alone for repeated refusal |
| `apps` in missing or refused action | I can’t use other apps. | Checklist added for missing, checklist alone for repeated refusal |
| `payments` in missing or refused action | I can’t make payments. | Checklist added for missing, checklist alone for repeated refusal |
| `messages` in missing or refused action | I can’t send messages or email. | Checklist added for missing, checklist alone for repeated refusal |
| `files` in missing or refused action | I can’t open files you haven’t shared. | Checklist added for missing, checklist alone for repeated refusal |

### Changed assertions

The default fake reports no missing tool. The previous goal-based cases and listings now require exactly the fixed line, one call and two unchanged steps. The listings alternative test supplies missing web explicitly. Rejected prose, a calendar tool label and a rejected call now require only the fixed line. The corrected retry carries an explicit web action ID. Retry counts, filtering, fallback and SQL validation remain covered. The walk checks that the web sentence is absent and reads back both exact default steps instead of expecting a goal-triggered checklist. It still checks the fixed line above approval, visibility, waiting state, overflow and account isolation.

HTTP start continues to ignore a supplied plan and use the server planner. The existing handler test covers this. No HTTP change or separate crafted HTTP replay this round.

### U and L2

Undo actions first, then limits. The limits undo now drops harness_runs.limitation after restoring the old functions. This discards saved notices on rollback. The new SQL test checks both columns are absent before reapplication. Existing saved notices are unchanged by this forward fix. The approved SQL dictionary and validation remain unchanged.

### Preconditions

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| P1 | `git rev-parse --short HEAD`, `git status -sb`, `git merge-base --is-ancestor 1626feb HEAD` | 0 | Clean start on wave2/tempo-jobs at 98657ee |
| P2 | `git diff --stat 1626feb..HEAD` | 0 | Jobs paths only |
| P3 | `ls insforge/migrations` | 0 | 20261224160000 and 20261224160100 with jobs_limits.sql and jobs_actions.sql undo |
| P4 | `rg -l AI_PROVIDER apps/web/lib/ai/provider.ts` | 0 | Existing fake provider, no new settings |
| P5 | Presence loop below | 0 | All four UNSET |

```sh
for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"; done
```

### Test results (cloud agent sandbox)

Bun 1.3.9, AI_PROVIDER=fake. Heavy commands ran serially through `/home/user/w/heavy`. S0 ran 25 focused tests with no failures or skips at 98657ee. The regression tests below ran before the fix. Q1 to Q5 and Q7 used `bash /tmp/jobs3/q` inside `/home/user/w/heavy bash /tmp/jobs3/redrun` after both regressions were reproduced.

| Check | Command | Exit | Evidence |
|---|---|---:|---|
| Q1 | `bun install --frozen-lockfile` | 0 | Lock unchanged |
| Q1 | `bun run lint` | 0 | Five tasks successful |
| Q1 | `bun run typecheck` | 0 | Five tasks successful |
| Q1, Q2 | `env -u CLAUDECODE bun test tests/unit/wave-jobs.test.tsx` | 0 | 45 tests, 0 failed, 0 skipped. Twenty added this round |
| Q1 | `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 each | |
| Q3 | `bash /tmp/jobs3/pg check` | 0 | Fresh PostgreSQL 16 socket, port 55560, stub, migrations as project_admin, undo actions then limits, assert both columns absent with apps/web/lib/harness/jobs-undo.sql, reapply limits then actions. Also rolled back actions after saving three runs and verified all three retained their text and the action_id column was gone |
| Q4, Q5 | `psql -XqAt -v ON_ERROR_STOP=1 -1 -f apps/web/lib/harness/jobs.sql` and separate reads below | 0 | One run with the notice, zero runs visible to B |
| Q6 | `git diff --stat 1626feb..HEAD`, `git diff --check 1626feb..HEAD` | 0 | Below |
| Q7 | Walk below | 0 | 38 PASS lines, including 20 Jobs checks. Both screenshots show the notice and approval together |

```sql
select action_id,instruction from harness_steps order by action_id;
-- actions | Draft two small actions
-- checklist | Draft a checklist from the details you shared
-- lookup | Look for useful details in your chats and sources (two rows)
select count(*) from harness_runs where limitation='No web access.';
select jsonb_array_length(flow_jobs('00000000-0000-4000-8000-00000000000b','list','{}')->'runs');
```

```sh
env -u CLAUDECODE AI_PROVIDER=fake NEXT_TELEMETRY_DISABLED=1 PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_WEB_PORT=3160 TEMPO_WALK_PG_PORT=55560 TEMPO_WALK_INSFORGE_PORT=47260 TEMPO_WALK_CONVEX_PORT=47261 TEMPO_WALK_AREAS=jobs bun scripts/tempo-walk.ts
```

Walk output and screenshot paths

```
PASS build
PASS database
PASS servers
PASS browser
PASS 1280 replay form
PASS 1280 sign-in
PASS 1280 verify
PASS 1280 wrong code
PASS 1280 login
PASS 1280 used code
PASS 1280 onboarding
PASS 1280 jobs: review plan
PASS 1280 jobs: closed tab and duplicate tick
PASS 1280 jobs: stop
PASS 1280 jobs: resume and pending proposal
PASS 1280 jobs: other account
PASS 1280 jobs: decline plan
PASS 1280 jobs: stop during a tick
PASS 1280 jobs: check paused
PASS 1280 jobs: retry check only
PASS 1280 jobs: limits before approval
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 jobs: review plan
PASS 390 jobs: closed tab and duplicate tick
PASS 390 jobs: stop
PASS 390 jobs: resume and pending proposal
PASS 390 jobs: other account
PASS 390 jobs: decline plan
PASS 390 jobs: stop during a tick
PASS 390 jobs: check paused
PASS 390 jobs: retry check only
PASS 390 jobs: limits before approval
playwright-report/tempo-walk-rheujL
playwright-report/tempo-walk-rheujL/1280-jobs-check-paused.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-decline-plan.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-limits-before-approval.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-other-account.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-retry-check-only.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-review-plan.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-rheujL/1280-jobs-stop.jpg
playwright-report/tempo-walk-rheujL/390-jobs-check-paused.jpg
playwright-report/tempo-walk-rheujL/390-jobs-closed-tab-and-duplicate-tick.jpg
playwright-report/tempo-walk-rheujL/390-jobs-decline-plan.jpg
playwright-report/tempo-walk-rheujL/390-jobs-limits-before-approval.jpg
playwright-report/tempo-walk-rheujL/390-jobs-other-account.jpg
playwright-report/tempo-walk-rheujL/390-jobs-resume-and-pending-proposal.jpg
playwright-report/tempo-walk-rheujL/390-jobs-retry-check-only.jpg
playwright-report/tempo-walk-rheujL/390-jobs-review-plan.jpg
playwright-report/tempo-walk-rheujL/390-jobs-stop-during-a-tick.jpg
playwright-report/tempo-walk-rheujL/390-jobs-stop.jpg
```

### Failure tails

The first Q7 run exited 1 with 37 PASS lines and one 390 other-account timeout. Both limits checks passed. Inspected playwright-report/tempo-walk-17dF9l/390-jobs-limits-before-approval.jpg and playwright-report/tempo-walk-17dF9l/1280-jobs-limits-before-approval.jpg. Each shows the fixed line above Approve plan with no extra sentence. The timed-out POST checks access to the other width’s job. One queued wrapper stopped with signal 15 (143, empty output) before the rerun started. Requeued it. The runner selects areas and the test needs both users and their earlier jobs, so the retry ran the Jobs area alone once through the same heavy wrapper with unchanged ports and timeouts. Its output is above. The first walk tail follows the two regression tails.

Expected failures before the fix, via `/home/user/w/heavy bash /tmp/jobs3/redrun`. The focused test command exited 1. The fresh database check (`bash /tmp/jobs3/pg check`) exited 3 at the new undo assertion.


```
+ ,
    "plan": [
      {
        "action": "checklist",
        "text": "Draft a checklist from the details you shared",
      },
    ],
  }

- Expected  - 1
+ Received  + 6

      at <anonymous> (/home/user/w/wave2-tempo-jobs/tests/unit/wave-jobs.test.tsx:257:17)
(fail) a rejected call is not explained as an app [1.00ms]
(pass) SQL and the planner approve exactly the same actions and text [5.00ms]

 16 pass
 29 fail
 72 expect() calls
Ran 45 tests across 1 file. [353.00ms]
```

```
waiting for server to start.... done
server started
psql:insforge/migrations/20261210214000_tempo-waitlist-signups.sql:16: NOTICE:  relation "waitlist_signups_email_key" already exists, skipping
psql:insforge/migrations/20261221060000_tempo-vectors.sql:105: NOTICE:  pgvector is not available: vector search stays off
psql:apps/web/lib/harness/jobs-undo.sql:12: ERROR:  jobs_limits undo left harness_runs.limitation
CONTEXT:  PL/pgSQL function inline_code_block line 3 at ASSERT
waiting for server to shut down.... done
server stopped
```

```
PASS 1280 jobs: retry check only
PASS 1280 jobs: limits before approval
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 jobs: review plan
PASS 390 jobs: closed tab and duplicate tick
PASS 390 jobs: stop
PASS 390 jobs: resume and pending proposal
FAIL 390 jobs: other account — timed out in post at tempo-walk.ts:644 < walk/jobs.ts:102 < tempo-walk.ts:658
PASS 390 jobs: decline plan
PASS 390 jobs: stop during a tick
PASS 390 jobs: check paused
PASS 390 jobs: retry check only
PASS 390 jobs: limits before approval
playwright-report/tempo-walk-17dF9l
```

### Scope at code head

```
 apps/web/components/flow/Jobs.tsx                  |  14 +-
 apps/web/lib/harness/coach.ts                      |  33 +-
 apps/web/lib/harness/jobs-undo.sql                 |  12 +
 apps/web/lib/harness/jobs.sql                      |  39 +-
 apps/web/lib/harness/planner.ts                    |  92 +++++
 docs/specs/tempo-wave/jobs.md                      | 449 +++++++++++++++++++++
 insforge/migrations/20261224160000_jobs-limits.sql |  32 ++
 .../migrations/20261224160100_jobs-actions.sql     |  72 ++++
 insforge/undo/jobs_actions.sql                     |  12 +
 insforge/undo/jobs_limits.sql                      |  10 +
 scripts/walk/jobs.ts                               |  51 ++-
 tests/unit/wave-jobs.test.tsx                      | 157 ++++++-
 12 files changed, 950 insertions(+), 23 deletions(-)
```

Done · WALK local changes and verification. No remote activity. The admin account was untouched.
Needs me · Independent review and lead merge proof.
UNKNOWN · Full suite and standalone build reserved for the lead. Live model behaviour and physical devices were outside the local fake-provider run.
