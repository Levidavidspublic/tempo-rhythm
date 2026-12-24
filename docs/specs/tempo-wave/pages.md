# Wave 2 · Pages

status: stuck
branch: wave2/tempo-pages  head: 3738dc1 (implementation before this report)

WALK · Local implementation and checks. The independent reviewer and lead own the verdict. The base is 19e8a2e, older than the prototype head. No push, merge, or deployment.

## Preconditions

| Check | Command | Exit | Evidence |
| --- | --- | --- | --- |
| P1 | `git merge-base --is-ancestor 19e8a2e HEAD` | 0 | Wave 1 tip is an ancestor |
| P2 | `git status -sb` and `git diff --name-only 19e8a2e..HEAD` | 0 | Clean tracked base. Only scoped paths changed |
| P3 | `ls insforge/migrations` | 0 | No new migration. Existing 20261223130000_pages-links.sql retained |
| P4 | `AI_PROVIDER=fake bun test tests/unit/wave-pages.test.tsx` | 0 | No new settings. Fake draft produces a page proposal |
| P5 | Shell loop below | 0 | All four names UNSET |

```bash
for n in OPENAI_API_KEY ANTHROPIC_API_KEY MISTRAL_API_KEY GITHUB_TOKEN; do
  [ -n "${!n}" ] && echo "$n SET" || echo "$n UNSET"
done
```

## Test results (cloud agent sandbox)

Bun 1.3.9. Heavy commands below used `/home/user/w/heavy` one at a time, with `AI_PROVIDER=fake`.

| Check | Command | Exit | Evidence |
| --- | --- | --- | --- |
| S0 | `env -u CLAUDECODE bun run test` | 0 | 14 browser suites. 5,155 unit tests in 447 files, 5,152 passed, three existing todos |
| S1 | `env -u CLAUDECODE bun test tests/unit/wave-pages.test.tsx` | 1 then 0 | Missing editor before implementation. Then 16 passed, 37 assertions |
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile` | 0, 0 | Frozen files unchanged |
| Q1 | `bun run lint` | 1, 0 | Five tasks successful on rerun. Web reported 65 warnings and 79 infos. Diagnostic command `bun run --cwd apps/web lint --diagnostic-level=error` exited 1 before the fix |
| Q1 | `bun run typecheck` | 0, 0 | Five successful tasks each time |
| Q1, Q2 | `env -u CLAUDECODE bun run test` | 1, 0 | First run 5,157 passed and one failed. Final run 5,158 passed and three existing todos, 5,161 total in 447 files. All 14 browser suites completed. Six more tests, none removed or skipped |
| Q1 | `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices` | 0, 0 | All four checks OK each time |
| Additional E2E | `CI=1 bunx playwright test --reporter=line` twice, then the same command with `--workers=1` | 1, 1, 0 | Both parallel runs had 52 passed, 90 skipped by the suite, 2 failed. Phone type at /tasks/energy and a 30 s timeout navigating to /tasks/priority. Serial run 54 passed, 90 skipped by the suite, 0 failed. The mock configuration logged a deployment name error. |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0, 0 | One successful task each time |
| Q3 | `bash /tmp/w2pg/db` | 0 | Fresh Postgres 16, temporary socket, port 55530. Applied stub and all migrations, ran existing pages_links.sql undo, reapplied Pages migration |
| Q4, Q5 | `bash /tmp/w2pg/db` running `checkPages` | 0 | Daily readback 1. Other account results 0. Same daily ID, restored backlink, foreign links missing |
| Q6 | `git diff --stat 19e8a2e..HEAD` and `git diff --check 19e8a2e..HEAD` | 0 | Only scoped paths, including this report |
| Q7 | Walk below | 143, 0, 1 | The first run ended with signal 15 after the missing flow binding in the restore step. The second returned 70 PASS, 0 FAIL, 0 NOT RUN. Final run 69 PASS, 1 FAIL, 0 NOT RUN. The 1280 px K7 fence locator timed out after reload at scripts/walk/pages.ts:132. No fourth attempt. |

## Goal checks

```sh
/home/user/w/heavy env -u CLAUDECODE AI_PROVIDER=fake TEMPO_WALK_WEB_PORT=3130 TEMPO_WALK_PG_PORT=55530 TEMPO_WALK_INSFORGE_PORT=47230 TEMPO_WALK_CONVEX_PORT=47231 PG_BIN=/usr/lib/postgresql/16/bin TEMPO_WALK_AREAS=pages bun scripts/tempo-walk.ts
```

Run 2 completed all cases at both widths. On the final implementation, all 390 px cases and all 1280 px cases except K7 fence completed. For that case the first database read included the JavaScript fence. The screenshot at `playwright-report/tempo-walk-8FFZwT/1280-pages-K7-fence.jpg` shows Hello, one code block and Call. The assertion waiting for the editor had timed out, so the second save and byte comparison did not run for that case. The walk output below is from the final run.

The signed-in Pages walk uses a fake coach and a throwaway local Postgres database. Each keyboard case types at 30 ms per character, presses the named keys, checks the editor, saves, queries the owner's note, reloads, checks again, saves again and compares the stored bytes.

- K1 ticks tea and leaves milk unchecked.
- K2 types Hello and a JavaScript fence, then closes it with backticks.
- K3 inserts the same fence after Middle, checks the caret on the opening line and keeps the checklist and Tail below the code.
- K4 erases the entire opening marker and types plain, then separately repairs a two-backtick marker and finishes the code.
- K5 exercises Shift+Enter with Buy and milk, text above Tail, a checklist and a fence after See.
- K6 saves Hello with a trailing line break before adding code after reload.
- K7 inserts Call, clicks at the right edge of the line or uses Ctrl+End, then types more words. It also checks a fence and an empty paragraph above the task.
- Other steps cover both bullet styles, splitting a code line, one daily row per date, dragging the checked item before Pick seeds, linking Planting to Garden, following the title, looking up backlinks, removing and restoring Garden, and checking the backlink again.
- The proposal check compares Before to the database body and After to the fake rewrite. It reloads the waiting card, accepts and reads the new body. The mixed and legacy checks compare Markdown bytes and exercise an inline task. Privacy checks the other account's search, direct page and API access.


### Walk output and screenshots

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
FAIL 1280 pages: K7 fence — timed out in toHaveCount on locator('.milkdown .ProseMirror') at walk/pages.ts:132 < walk/pages.ts:149 < tempo-walk.ts:658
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
playwright-report/tempo-walk-8FFZwT
```

```text
playwright-report/tempo-walk-8FFZwT/1280-pages-K1-checklist.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K2-fence.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K3-fence-above-checklist.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K4-corrected.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K4-plain.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K5-soft-above.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K5-soft-checklist.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K5-soft-fence.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K5-soft-text.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K6-trailing.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K7-click.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K7-empty.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K7-end.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-K7-fence.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-accept.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-backlinks.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-blocks.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-daily.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-final-dash.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-final-star.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-legacy-Markdown.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-mixed-Markdown.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-privacy.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-proposal.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-tempo-block.jpg
playwright-report/tempo-walk-8FFZwT/1280-pages-typing.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K1-checklist.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K2-fence.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K3-fence-above-checklist.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K4-corrected.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K4-plain.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K5-soft-above.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K5-soft-checklist.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K5-soft-fence.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K5-soft-text.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K6-trailing.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K7-click.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K7-empty.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K7-end.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-K7-fence.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-accept.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-backlinks.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-blocks.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-daily.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-final-dash.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-final-star.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-legacy-Markdown.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-mixed-Markdown.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-privacy.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-proposal.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-tempo-block.jpg
playwright-report/tempo-walk-8FFZwT/390-pages-typing.jpg
```

The second walk at f993108 recorded the following result for the same case.

```text
PASS 1280 pages: K7 fence
playwright-report/tempo-walk-cgpKFU/1280-pages-K7-fence.jpg
```

The other second-run screenshots are under `playwright-report/tempo-walk-cgpKFU/`. The third used the implementation with the Markdown source disclosure.

## Failure tails

### red · exit 1

```text
bun test v1.3.9 (cf6cdbbb)

tests/unit/wave-pages.test.tsx:

# Unhandled error between tests
-------------------------------
error: Cannot find module '../../apps/web/components/flow/editor/page-editor' from '/home/user/w/wave2-tempo-pages/tests/unit/wave-pages.test.tsx'
-------------------------------


 0 pass
 1 fail
 1 error
Ran 1 test across 1 file. [34.00ms]
```

### walk1 · exit 143

```text
PASS 1280 pages: final star
PASS 1280 pages: daily
PASS 1280 pages: typing
PASS 1280 pages: tempo block
PASS 1280 pages: blocks
FAIL 1280 pages: backlinks — UI assertion failed at walk/pages.ts:275 < tempo-walk.ts:658 < tempo-walk.ts:720
NOT RUN 1280 pages: proposal — requires pages: backlinks
NOT RUN 1280 pages: accept — requires pages: proposal
PASS 1280 pages: mixed Markdown
PASS 1280 pages: privacy
PASS 390 replay form
PASS 390 sign-in
PASS 390 verify
PASS 390 wrong code
PASS 390 login
PASS 390 used code
PASS 390 onboarding
PASS 390 pages: K1 checklist
PASS 390 pages: K2 fence
PASS 390 pages: K3 fence above checklist
```

### lint · exit 1

```text
tempo-rhythm-web:lint: Diagnostics not shown: 125.
tempo-rhythm-web:lint: Checked 1025 files in 1115ms. No fixes applied.
tempo-rhythm-web:lint: Found 1 error.
tempo-rhythm-web:lint: Found 65 warnings.
tempo-rhythm-web:lint: Found 79 infos.
tempo-rhythm-web:lint: lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:   × Some errors were emitted while running checks.
tempo-rhythm-web:lint:
tempo-rhythm-web:lint:
tempo-rhythm-web:lint: error: script "lint" exited with code 1
 ERROR  tempo-rhythm-web#lint: command (/home/user/w/wave2-tempo-pages/apps/web) /home/user/w/bun139/bin/bun run lint exited (1)

 Tasks:    4 successful, 5 total
Cached:    4 cached, 5 total
  Time:    1.736s
Failed:    tempo-rhythm-web#lint

 ERROR  run failed: command  exited (1)
error: script "lint" exited with code 1
```

### suite · exit 1

```text
(pass) useHabitCheckInsForDate > passes skip to habitCheckIns:listForDate and returns its result unchanged [1.00ms]
(pass) useHabitCheckInsForDate > HabitCheckInStrip reads check-ins through useHabitCheckInsForDate

3 tests todo:
(todo) Agent component under Bun: unresolved coverage > scheduler-driven deletion (deleteAllForThreadIdAsync) under Bun fake timers
(todo) Agent component under Bun: unresolved coverage > streaming deltas, abort and timeout cleanup (streams.*)
(todo) Agent component under Bun: unresolved coverage > vector and text search over saved messages


1 tests failed:
(fail) Flow workspace browser regressions [30962.28ms]

 5157 pass
 3 todo
 1 fail
 94553 expect() calls
Ran 5161 tests across 447 files. [94.59s]

unit tests (95 files in tests/unit, browser suites excluded) failed (exit 1)
error: script "test" exited with code 1
```

### e2e · exit 1

```text

[141/144] [chromium] › tests/e2e/wiring/settings-account.spec.ts:16:9 › settings + account wiring › /billing mounts its component
[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example

[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:405395) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:405575) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  2 failed
    [chromium] › tests/e2e/phone-reading.spec.ts:21:7 › readable phone type and no sideways scroll at /tasks/energy
    [chromium] › tests/e2e/task-views-core.spec.ts:14:7 › core task views › today, inbox, project, priority, and energy views share one persisted task record
  90 skipped
  52 passed (3.6m)
```

### race · exit 1

```text
      at /home/user/w/wave2-tempo-pages/apps/web/components/flow/review.browser.ts:49:24
      at processTicksAndRejections (native:7:39)
(fail) title edits are dirty until Save page or an inline toggle succeeds [3124.87ms]
(pass) Santiago's skipped midnight keeps the month and block counts usable [4325.81ms]

 8 pass
 2 fail
 18 expect() calls
Ran 10 tests across 1 file. [37.63s]

      at <anonymous> (/home/user/w/wave2-tempo-pages/apps/web/components/flow/Flow.test.tsx:203:64)
(fail) Flow workspace browser regressions [37681.34ms]

1 tests failed:
(fail) Flow workspace browser regressions [37681.34ms]

 22 pass
 1 fail
 301 expect() calls
Ran 23 tests across 2 files. [39.21s]
```

### e2e2 · exit 1

```text
[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[WebServer] [browser] [CONVEX FATAL ERROR] Couldn't parse deployment name example
[WebServer] [browser] Uncaught Error: [CONVEX FATAL ERROR] Couldn't parse deployment name example

[141/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/builder?from=<id> mounts its component
[142/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/editor/[id] mounts its component
[WebServer] (node:446541) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[143/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /templates/run/[id] mounts its component
[WebServer] (node:446565) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
[WebServer] (Use `node --trace-warnings ...` to show where the warning was created)

[144/144] [chromium] › tests/e2e/wiring/templates-onboarding.spec.ts:26:9 › templates and onboarding wiring › /onboarding mounts its component
  2 failed
    [chromium] › tests/e2e/phone-reading.spec.ts:21:7 › readable phone type and no sideways scroll at /tasks/energy
    [chromium] › tests/e2e/task-views-core.spec.ts:14:7 › core task views › today, inbox, project, priority, and energy views share one persisted task record
  90 skipped
  52 passed (2.6m)
```

### walk3 · exit 1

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
playwright-report/tempo-walk-8FFZwT
```

### Lint diagnostic · exit 1

```text
    190 │   });

  i Either remove this return or remove the returned value.

    186 │   doc.forEach((node, pos) => {
    187 │     if (node.type.name === "bullet_list" || node.type.name === "ordered_list") {
  > 188 │       node.forEach((item, offset) => result.push({ node: item, list: node, pos: pos + 1 + offset }));
        │                                      ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
    189 │     } else result.push({ node, pos });
    190 │   });


Checked 1025 files in 1666ms. No fixes applied.
Found 1 error.
lint ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  × Some errors were emitted while running checks.


error: script "lint" exited with code 1
```

## Changed

`git diff --stat 19e8a2e..HEAD` including this report, computed from the staged tree.

```text
 apps/web/components/flow/Pages.tsx             |  10 +-
 apps/web/components/flow/areas/pages.css       |  78 ++-
 apps/web/components/flow/editor/Blocks.tsx     | 249 +++++----
 apps/web/components/flow/editor/page-editor.ts | 238 +++++++++
 docs/specs/tempo-wave/pages.md                 | 675 ++++++++++++-------------
 scripts/walk/pages.ts                          | 283 +++++++----
 tests/unit/wave-pages.test.tsx                 |  26 +
 7 files changed, 948 insertions(+), 611 deletions(-)
```

## Notes for the lead

Use the branch from 19e8a2e. No server, schema, package or access changes. The editor uses Milkdown CommonMark, GFM, history, listener and source preservation. Tempo fences are atomic nodes. An opening fence stays editable text until Enter. Closing it at the document end leaves an empty typing paragraph which Milkdown omits from Markdown.

The optional Markdown source disclosure edits the same draft. The registered Flow browser suite simulates a queued edit during an inline save by dispatching an input to a textarea. Its first run timed out looking for the textarea. After adding source editing, the focused command `env -u CLAUDECODE bun test tests/unit/wave-pages.test.tsx apps/web/components/flow/Flow.test.tsx` exited 1 because source text was included in the accessible label. An explicit label fixed the ambiguity. The full suite then exercised the queued edit successfully. Lint initially rejected a list iterator returning the length from push. The callback now returns nothing.

Separate fixtures in apps/web/components/flow/{drafts,reload,practice}.browser.ts still try to fill a visible textarea on the page. They are outside P2 and are not registered by the full suite. The lead should update those selectors to use the editable document. The frozen shell's transient Saved notice partly covers the Checklist button in the 390 px mixed screenshot. Next generated apps/web/AGENTS.md and browser suites generated work/ as untracked output. Neither was committed.

**Done · WALK** Local implementation and evidence above.

**Needs me · AT** Lead review and integration checks on the combined tree.

**UNKNOWN** Physical phone keyboards, touch dragging, real model responses and merged-tree behavior. The cause of the final 1280 px editor mount timeout is unknown. The failure screenshot cannot prove a second save.
