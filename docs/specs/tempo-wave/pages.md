# Pages · attempt 1 of 3

status: done
branch: wave4/tempo-pages-keep  head: 997ac83 (implementation and tests before report)
base: 049e329

WALK · Local evidence for independent review. No remote, hosted service, paid provider or changes to the admin account. The walk uses invented accounts and fake model replies.

## Preconditions

| Check | Command | Exit | Evidence |
| --- | --- | --- | --- |
| P1 | `git merge-base --is-ancestor 6dbda93 HEAD` and same for 19e8a2e | 0 each | Merge 7beaba2 is in the starting branch |
| P2 | `git status -sb` and allow list comparison below | 0 | Only allowed paths |
| P3 | `ls insforge/migrations` | 0 | 20261226120000_pages-tasks.sql and undo/pages_tasks.sql |
| P4 | `AI_PROVIDER=fake` as set by the walk | 0 | Build, database, proposal and accept succeeded. No new settings |
| P5 | Name check below | 0 | Four UNSET |

```bash
for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do
  [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"
done
test -z "$(git diff --name-only 049e329..HEAD | grep -Evf /home/user/w/allow/wave4-tempo-pages-keep.txt)"
/home/user/w/heavy env -u CLAUDECODE AI_PROVIDER=fake TEMPO_WALK_WEB_PORT=3130 TEMPO_WALK_PG_PORT=55530 TEMPO_WALK_INSFORGE_PORT=47230 TEMPO_WALK_CONVEX_PORT=47231 PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_AREAS=pages bun scripts/tempo-walk.ts
```

## Test results (cloud agent sandbox)

Bun 1.3.9. Heavy commands ran one at a time through `/home/user/w/heavy`.

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Q1 | `bun --version` and `bun install --frozen-lockfile` | 0, 0 | 1.3.9, 2456 packages |
| S0 | `env -u CLAUDECODE bun test tests/unit/wave-pages.test.tsx` | 0 | 46 pass / 0 fail / 0 skip / 0 todo |
| Tests first | Same command on baseline with new cases | 1 | 46 pass / 3 fail / 0 skip / 0 todo |
| Q1 | `bun run lint` | 1, 0 | Initial hook dependency fixed |
| Q1 | `bun run typecheck` | 0, 0 | App and packages |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | 5794 pass / 0 fail / 0 skip / 3 todo |
| Q1 | `env -u CLAUDECODE bun test ./apps/web/components/flow/review.browser.ts` | 0 | 10 pass / 0 fail / 0 skip / 0 todo |
| Q1 | `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0 | Local checks |
| Q2 | Focused S0 command | 0, 1, 0 | 50 pass / 0 fail / 0 skip / 0 todo. Preview rendering uses web package React imports |
| Q3 | `bash /tmp/keep4/sql.sh` | 0, 0 | Fresh PostgreSQL 16, temporary socket 55530. All migrations, undo tasks and links, reapply links and tasks |
| Q4 and Q5 | Same command, checkPages and two inline tasks | 0 | Daily readback 1, other account results 0. Foreign write and stale save refused. Page tick and three task ticks kept both links and trailing text |
| Q6 | `git diff --check 049e329..HEAD` and scope comparison | 0 | Diff below |
| Q7 | Pages walk above | 1, 1 | Each run printed 169 PASS, 1 FAIL, 0 NOT RUN. See diagnostics below |
| Q7 | Same command with `bun /tmp/keep4/final-dash.ts` | 0 | One isolated retry of final dash with login at both widths. 20 PASS, 0 FAIL |

The complete suite includes 326 browser tests and 5,468 unit passes. The three todos are existing Agent component tests. The route's pages walk builds apps/web and uses only the four assigned ports. The standalone build is reserved for merge by the trim route. The separate cloud Playwright command was not run because its configuration uses port 3000 outside this assignment.

### Walk diagnostics

Run 1 failed the Preview id comparison only at 390. The screenshot showed Call checked. The test clicked the editor centre, on the task label at that width, starting a tick before paste. The walk now clicks the first paragraph, waits for unsaved changes and also verifies the copied task is unchecked and all three surrounding lines remain. Run 2 passed that comparison and every new case at both widths.

Run 2 timed out at 390 waiting for Save page to enable after the second save of final dash (pages.ts:132,348). The same step passed in run 1. Load from `uptime` near the timeout was 30.24, 24.95, 23.39. The standalone rerun selects just this step from the same exported steps and imports the unchanged walk driver. The test timeout and assertions are unchanged.

Screenshots are under `playwright-report/tempo-walk-wFDFhO/`, with prefixes `390-pages-` and `1280-pages-`. Examples include `390-pages-Keep-Preview.jpg`, `1280-pages-Keep-handle.jpg`, `390-pages-One-task.jpg`, and `1280-pages-Return-to-list.jpg`. The output below gives each run's directory.


## Goal checks

| Case | What the walk checks |
| --- | --- |
| P1 | Keep web pastes native and GitHub-style boxes from a real HTML clipboard. Keep Preview copies a rendered checklist and task with Ctrl+C, replaces the selection with Ctrl+V and checks the id changed |
| P2 | Keep handle drags a task onto an item. The task sits beside the list at the root after reload. Task drag and Task drag copy still refuse selections. Drag words moves ordinary text |
| P3 | Keep drag template, damaged and header exercise real pointer drags, check the notice and compare saved bytes |
| P4 | Keep header and different header double the source. Both paragraphs and tasks survive. One header remains active, with differing metadata retained as literal text |
| P5 | One task checks and unchecks from the page, Tasks and daily note, reloads and compares all three views and the same database id after every change |
| P6 | Return to list filters 30 pages, scrolls to row 20 and opens a shared sheet by mouse, keyboard and touch. Close and Escape return focus to the same control and preserve the filter and row position |
| Goal 6 | Daily id, link and backlink, restore, before/after coach proposal and undo, independent account, mixed Markdown and wave 1 round trips |
| K1–K7 | Checklist typing, fences at the end and above other blocks, broken and corrected fences, soft breaks, trailing break reload and typing above a task |
| M1, M2 and trim | Markdown paste, blank line in code, cut and copy, nested and plain paste, repeated ids, indented marks, typed arithmetic and identifiers, list and tilde fences |

## Notes for the lead

The day surface is the daily note. A new task uses scheduledAt if present, otherwise local noon on the page date or today's date. Existing tasks keep their due date. No second date or label was added. Existing pages acquire task links on save. Removing a block unlinks its task and preserves the task row. A separate Today issue is outside this scope. `apps/web/components/flow/Today.tsx:14-15` filters to open tasks. To support unticking on Today itself, render completed tasks for the selected date with TaskRow in a separate section outside the open queue.

The accepted trim limits still apply. Outer spaces may disappear from HTML and marked or multiline text. A fence typed in a nested item may stay literal and blank lines may save as HTML breaks.

## Changed before this report

```text
apps/web/components/flow/Pages.tsx                 |  70 +++++++-
 apps/web/components/flow/editor/Blocks.tsx         |   8 +-
 apps/web/components/flow/editor/page-editor.ts     |  35 ++--
 apps/web/lib/insforge/flow/markdown.ts             |  13 +-
 apps/web/lib/server/ops/flow/pages.ts              |  19 ++-
 insforge/migrations/20261226120000_pages-tasks.sql |  98 ++++++++++++
 insforge/undo/pages_tasks.sql                      |   4 +
 scripts/walk/pages.ts                              | 176 +++++++++++++++++++++
 tests/unit/wave-pages.test.tsx                     |  66 ++++++++
 9 files changed, 467 insertions(+), 22 deletions(-)
```

## Diagnostics

red

```text
  }

- Expected  - 16
+ Received  + 9

      at db (/home/user/w/wave4-tempo-pages-keep/tests/unit/wave-pages.test.tsx:321:19)
      at flowSql (/home/user/w/wave4-tempo-pages-keep/apps/web/lib/server/ops/flow/proposals.ts:23:21)
      at <anonymous> (/home/user/w/wave4-tempo-pages-keep/apps/web/lib/server/ops/flow/pages.ts:7:25)
      at <anonymous> (/home/user/w/wave4-tempo-pages-keep/tests/unit/wave-pages.test.tsx:315:8)
(fail) only validated task blocks go to the page save operation [9.00ms]

3 tests failed:
(fail) doubling a page keeps one header, both paragraphs and independent tasks [8.00ms]
(fail) selected content containing any Tempo atom cannot be dropped into a list [8.00ms]
(fail) only validated task blocks go to the page save operation [9.00ms]

 46 pass
 3 fail
 149 expect() calls
Ran 49 tests across 1 file. [2.61s]
```

lint

```text
tempo-rhythm-web:lint: Diagnostics not shown: 132.
tempo-rhythm-web:lint: Checked 1073 files in 3s. No fixes applied.
tempo-rhythm-web:lint: Found 1 error.
tempo-rhythm-web:lint: Found 66 warnings.
tempo-rhythm-web:lint: Found 85 infos.
tempo-rhythm-web:lint: lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:   × Some errors were emitted while running checks.
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:
tempo-rhythm-web:lint: error: script "lint" exited with code 1
 ERROR  tempo-rhythm-web#lint: command (/home/user/w/wave4-tempo-pages-keep/apps/web) /home/user/w/bun139/bin/bun run lint exited (1)

 Tasks:    4 successful, 5 total
Cached:    4 cached, 5 total
  Time:    4.139s
Failed:    tempo-rhythm-web#lint

 ERROR  run failed: command  exited (1)
error: script "lint" exited with code 1
```

detail

```text
    511 │     }, () => { if (active) setFailed(true); });
    512 │     return () => { active = false; };
  > 513 │   }, [client, uid, rows]);
        │                    ^^^^
    514 │   const today = tasks.filter(task => task.dueAt != null && cal.date(task.dueAt) === date && task.status !== "cancelled");
    515 │   if (failed) return <p role="alert">Couldn’t load tasks for this day.</p>;

  i Unsafe fix: Remove the extra dependencies from the list.

    513 │ ··},·[client,·uid,·rows]);
        │                  ------

Checked 1073 files in 3s. No fixes applied.
Found 1 error.
lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  × Some errors were emitted while running checks.


error: script "lint" exited with code 1
```

unit2

```text
bun test v1.3.9 (cf6cdbbb)

tests/unit/wave-pages.test.tsx:

# Unhandled error between tests
-------------------------------
error: Cannot find module 'react/jsx-dev-runtime' from '/home/user/w/wave4-tempo-pages-keep/tests/unit/wave-pages.test.tsx'
-------------------------------


 0 pass
 1 fail
 1 error
Ran 1 test across 1 file. [121.00ms]
```

walk1

```text
PASS 390 pages: K5 soft fence
PASS 390 pages: K5 soft above
PASS 390 pages: K6 trailing
PASS 390 pages: K7 click
PASS 390 pages: K7 end
PASS 390 pages: K7 fence
PASS 390 pages: K7 empty
PASS 390 pages: final dash
PASS 390 pages: final star
PASS 390 pages: daily
PASS 390 pages: typing
PASS 390 pages: tempo block
PASS 390 pages: blocks
PASS 390 pages: backlinks
PASS 390 pages: proposal
PASS 390 pages: accept
PASS 390 pages: mixed Markdown
PASS 390 pages: legacy Markdown
PASS 390 pages: privacy
playwright-report/tempo-walk-LBGJHv
```

walk2

```text
PASS 390 pages: K5 soft fence
PASS 390 pages: K5 soft above
PASS 390 pages: K6 trailing
PASS 390 pages: K7 click
PASS 390 pages: K7 end
PASS 390 pages: K7 fence
PASS 390 pages: K7 empty
FAIL 390 pages: final dash — timed out in toBeEnabled on getByRole('button', { name: 'Save page', exact: true }).first() at walk/pages.ts:132 < walk/pages.ts:348
PASS 390 pages: final star
PASS 390 pages: daily
PASS 390 pages: typing
PASS 390 pages: tempo block
PASS 390 pages: blocks
PASS 390 pages: backlinks
PASS 390 pages: proposal
PASS 390 pages: accept
PASS 390 pages: mixed Markdown
PASS 390 pages: legacy Markdown
PASS 390 pages: privacy
playwright-report/tempo-walk-wFDFhO
```

## Walk output and screenshots


```text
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
PASS 1280 pages: Keep web
PASS 1280 pages: Keep Preview
PASS 1280 pages: Keep handle
PASS 1280 pages: Keep header
PASS 1280 pages: Keep different header
PASS 1280 pages: Keep drag template
PASS 1280 pages: Keep drag damaged
PASS 1280 pages: Keep drag header
PASS 1280 pages: One task
PASS 1280 pages: Return to list
PASS 1280 pages: Indent tea milk page
PASS 1280 pages: Indent tea milk line
PASS 1280 pages: Indent tea page
PASS 1280 pages: Indent tea line
PASS 1280 pages: Indent Head page
PASS 1280 pages: Indent Head line
PASS 1280 pages: Indent a page
PASS 1280 pages: Indent a line
PASS 1280 pages: Indent one page
PASS 1280 pages: Indent one line
PASS 1280 pages: Space HTML
PASS 1280 pages: Space HTML item
PASS 1280 pages: Drag words
PASS 1280 pages: Task drag
PASS 1280 pages: Task drag copy
PASS 1280 pages: Task double
PASS 1280 pages: Task cut
PASS 1280 pages: Task empty cut
PASS 1280 pages: Task copy
PASS 1280 pages: Task nested
PASS 1280 pages: Task plain
PASS 1280 pages: Task source
PASS 1280 pages: Task twice
PASS 1280 pages: Task undo cut
PASS 1280 pages: S1 check identifier
PASS 1280 pages: S1 check arithmetic
PASS 1280 pages: Space between
PASS 1280 pages: Space checklist
PASS 1280 pages: Space only
PASS 1280 pages: Space marked
PASS 1280 pages: Space multiline
PASS 1280 pages: Heading in checklist
PASS 1280 pages: M1 Markdown
PASS 1280 pages: M1 in code
PASS 1280 pages: M2 cut
PASS 1280 pages: M2 copy
PASS 1280 pages: S1 arithmetic
PASS 1280 pages: S1 identifier
PASS 1280 pages: S2 tilde
PASS 1280 pages: S3 list fence
PASS 1280 pages: K1 checklist
PASS 1280 pages: K2 fence
PASS 1280 pages: K3 fence above checklist
PASS 1280 pages: K4 plain
PASS 1280 pages: K4 corrected
PASS 1280 pages: K5 soft text
PASS 1280 pages: K5 soft checklist
PASS 1280 pages: K5 soft fence
PASS 1280 pages: K5 soft above
PASS 1280 pages: K6 trailing
PASS 1280 pages: K7 click
PASS 1280 pages: K7 end
PASS 1280 pages: K7 fence
PASS 1280 pages: K7 empty
PASS 1280 pages: final dash
PASS 1280 pages: final star
PASS 1280 pages: daily
PASS 1280 pages: typing
PASS 1280 pages: tempo block
PASS 1280 pages: blocks
PASS 1280 pages: backlinks
PASS 1280 pages: proposal
PASS 1280 pages: accept
PASS 1280 pages: mixed Markdown
PASS 1280 pages: legacy Markdown
PASS 1280 pages: privacy
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 pages: Keep web
FAIL 390 pages: Keep Preview — UI assertion failed in not.toContain at walk/pages.ts:451 < tempo-walk.ts:732
PASS 390 pages: Keep handle
PASS 390 pages: Keep header
PASS 390 pages: Keep different header
PASS 390 pages: Keep drag template
PASS 390 pages: Keep drag damaged
PASS 390 pages: Keep drag header
PASS 390 pages: One task
PASS 390 pages: Return to list
PASS 390 pages: Indent tea milk page
PASS 390 pages: Indent tea milk line
PASS 390 pages: Indent tea page
PASS 390 pages: Indent tea line
PASS 390 pages: Indent Head page
PASS 390 pages: Indent Head line
PASS 390 pages: Indent a page
PASS 390 pages: Indent a line
PASS 390 pages: Indent one page
PASS 390 pages: Indent one line
PASS 390 pages: Space HTML
PASS 390 pages: Space HTML item
PASS 390 pages: Drag words
PASS 390 pages: Task drag
PASS 390 pages: Task drag copy
PASS 390 pages: Task double
PASS 390 pages: Task cut
PASS 390 pages: Task empty cut
PASS 390 pages: Task copy
PASS 390 pages: Task nested
PASS 390 pages: Task plain
PASS 390 pages: Task source
PASS 390 pages: Task twice
PASS 390 pages: Task undo cut
PASS 390 pages: S1 check identifier
PASS 390 pages: S1 check arithmetic
PASS 390 pages: Space between
PASS 390 pages: Space checklist
PASS 390 pages: Space only
PASS 390 pages: Space marked
PASS 390 pages: Space multiline
PASS 390 pages: Heading in checklist
PASS 390 pages: M1 Markdown
PASS 390 pages: M1 in code
PASS 390 pages: M2 cut
PASS 390 pages: M2 copy
PASS 390 pages: S1 arithmetic
PASS 390 pages: S1 identifier
PASS 390 pages: S2 tilde
PASS 390 pages: S3 list fence
PASS 390 pages: K1 checklist
PASS 390 pages: K2 fence
PASS 390 pages: K3 fence above checklist
PASS 390 pages: K4 plain
PASS 390 pages: K4 corrected
PASS 390 pages: K5 soft text
PASS 390 pages: K5 soft checklist
PASS 390 pages: K5 soft fence
PASS 390 pages: K5 soft above
PASS 390 pages: K6 trailing
PASS 390 pages: K7 click
PASS 390 pages: K7 end
PASS 390 pages: K7 fence
PASS 390 pages: K7 empty
PASS 390 pages: final dash
PASS 390 pages: final star
PASS 390 pages: daily
PASS 390 pages: typing
PASS 390 pages: tempo block
PASS 390 pages: blocks
PASS 390 pages: backlinks
PASS 390 pages: proposal
PASS 390 pages: accept
PASS 390 pages: mixed Markdown
PASS 390 pages: legacy Markdown
PASS 390 pages: privacy
playwright-report/tempo-walk-LBGJHv
```

```text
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
PASS 1280 pages: Keep web
PASS 1280 pages: Keep Preview
PASS 1280 pages: Keep handle
PASS 1280 pages: Keep header
PASS 1280 pages: Keep different header
PASS 1280 pages: Keep drag template
PASS 1280 pages: Keep drag damaged
PASS 1280 pages: Keep drag header
PASS 1280 pages: One task
PASS 1280 pages: Return to list
PASS 1280 pages: Indent tea milk page
PASS 1280 pages: Indent tea milk line
PASS 1280 pages: Indent tea page
PASS 1280 pages: Indent tea line
PASS 1280 pages: Indent Head page
PASS 1280 pages: Indent Head line
PASS 1280 pages: Indent a page
PASS 1280 pages: Indent a line
PASS 1280 pages: Indent one page
PASS 1280 pages: Indent one line
PASS 1280 pages: Space HTML
PASS 1280 pages: Space HTML item
PASS 1280 pages: Drag words
PASS 1280 pages: Task drag
PASS 1280 pages: Task drag copy
PASS 1280 pages: Task double
PASS 1280 pages: Task cut
PASS 1280 pages: Task empty cut
PASS 1280 pages: Task copy
PASS 1280 pages: Task nested
PASS 1280 pages: Task plain
PASS 1280 pages: Task source
PASS 1280 pages: Task twice
PASS 1280 pages: Task undo cut
PASS 1280 pages: S1 check identifier
PASS 1280 pages: S1 check arithmetic
PASS 1280 pages: Space between
PASS 1280 pages: Space checklist
PASS 1280 pages: Space only
PASS 1280 pages: Space marked
PASS 1280 pages: Space multiline
PASS 1280 pages: Heading in checklist
PASS 1280 pages: M1 Markdown
PASS 1280 pages: M1 in code
PASS 1280 pages: M2 cut
PASS 1280 pages: M2 copy
PASS 1280 pages: S1 arithmetic
PASS 1280 pages: S1 identifier
PASS 1280 pages: S2 tilde
PASS 1280 pages: S3 list fence
PASS 1280 pages: K1 checklist
PASS 1280 pages: K2 fence
PASS 1280 pages: K3 fence above checklist
PASS 1280 pages: K4 plain
PASS 1280 pages: K4 corrected
PASS 1280 pages: K5 soft text
PASS 1280 pages: K5 soft checklist
PASS 1280 pages: K5 soft fence
PASS 1280 pages: K5 soft above
PASS 1280 pages: K6 trailing
PASS 1280 pages: K7 click
PASS 1280 pages: K7 end
PASS 1280 pages: K7 fence
PASS 1280 pages: K7 empty
PASS 1280 pages: final dash
PASS 1280 pages: final star
PASS 1280 pages: daily
PASS 1280 pages: typing
PASS 1280 pages: tempo block
PASS 1280 pages: blocks
PASS 1280 pages: backlinks
PASS 1280 pages: proposal
PASS 1280 pages: accept
PASS 1280 pages: mixed Markdown
PASS 1280 pages: legacy Markdown
PASS 1280 pages: privacy
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 pages: Keep web
PASS 390 pages: Keep Preview
PASS 390 pages: Keep handle
PASS 390 pages: Keep header
PASS 390 pages: Keep different header
PASS 390 pages: Keep drag template
PASS 390 pages: Keep drag damaged
PASS 390 pages: Keep drag header
PASS 390 pages: One task
PASS 390 pages: Return to list
PASS 390 pages: Indent tea milk page
PASS 390 pages: Indent tea milk line
PASS 390 pages: Indent tea page
PASS 390 pages: Indent tea line
PASS 390 pages: Indent Head page
PASS 390 pages: Indent Head line
PASS 390 pages: Indent a page
PASS 390 pages: Indent a line
PASS 390 pages: Indent one page
PASS 390 pages: Indent one line
PASS 390 pages: Space HTML
PASS 390 pages: Space HTML item
PASS 390 pages: Drag words
PASS 390 pages: Task drag
PASS 390 pages: Task drag copy
PASS 390 pages: Task double
PASS 390 pages: Task cut
PASS 390 pages: Task empty cut
PASS 390 pages: Task copy
PASS 390 pages: Task nested
PASS 390 pages: Task plain
PASS 390 pages: Task source
PASS 390 pages: Task twice
PASS 390 pages: Task undo cut
PASS 390 pages: S1 check identifier
PASS 390 pages: S1 check arithmetic
PASS 390 pages: Space between
PASS 390 pages: Space checklist
PASS 390 pages: Space only
PASS 390 pages: Space marked
PASS 390 pages: Space multiline
PASS 390 pages: Heading in checklist
PASS 390 pages: M1 Markdown
PASS 390 pages: M1 in code
PASS 390 pages: M2 cut
PASS 390 pages: M2 copy
PASS 390 pages: S1 arithmetic
PASS 390 pages: S1 identifier
PASS 390 pages: S2 tilde
PASS 390 pages: S3 list fence
PASS 390 pages: K1 checklist
PASS 390 pages: K2 fence
PASS 390 pages: K3 fence above checklist
PASS 390 pages: K4 plain
PASS 390 pages: K4 corrected
PASS 390 pages: K5 soft text
PASS 390 pages: K5 soft checklist
PASS 390 pages: K5 soft fence
PASS 390 pages: K5 soft above
PASS 390 pages: K6 trailing
PASS 390 pages: K7 click
PASS 390 pages: K7 end
PASS 390 pages: K7 fence
PASS 390 pages: K7 empty
FAIL 390 pages: final dash — timed out in toBeEnabled on getByRole('button', { name: 'Save page', exact: true }).first() at walk/pages.ts:132 < walk/pages.ts:348
PASS 390 pages: final star
PASS 390 pages: daily
PASS 390 pages: typing
PASS 390 pages: tempo block
PASS 390 pages: blocks
PASS 390 pages: backlinks
PASS 390 pages: proposal
PASS 390 pages: accept
PASS 390 pages: mixed Markdown
PASS 390 pages: legacy Markdown
PASS 390 pages: privacy
playwright-report/tempo-walk-wFDFhO
```

```text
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
PASS 1280 pages: final dash
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 pages: final dash
playwright-report/tempo-walk-mcu3oT
```

## Done

WALK · Local changes and evidence on the assigned branch.

## Needs me

Independent review and merge by the lead.

## UNKNOWN

Hosted deployment, real model output and browsers other than Chromium. No standalone merge build or cloud e2e on the unassigned port. The G1 proof covers saved inline tasks with the local InsForge fixture. Practice mode retains local Markdown and does not use this SQL operation.
