# First Tempo Flow evals

Run from the repository root with Bun 1.3.9 after `bun install --frozen-lockfile`. For the SQL cases install the pinned embedded Postgres package once, outside the worktree. It is an optional local test tool and is absent from the app lockfile.

```sh
npm install --prefix /tmp/tempo-local @electric-sql/pglite@0.3.15
```

Run all seven cases with one command.

```sh
NODE_PATH=/tmp/tempo-local/node_modules bun scripts/tempo-evals.ts
```

The run uses invented accounts, the repo's fake AI provider, an in-memory inbox and a disposable local database. No live URLs, login secrets or model accounts are needed. A failed assertion prints FAIL. A missing prerequisite prints NOT RUN. Either makes the command exit nonzero. Without PGlite the four independent chat checks still run. Install the tool again if the temporary directory has been cleared.

## Local results on 22 December 2026

Bun 1.3.9 on Linux, prototype base `0e186807`. Exit 0 in 5.024 seconds. Seven passed, zero failed, zero not run.

| Case | Result | Evidence |
| --- | --- | --- |
| Signed out | PASS | A cookie-free chat request got 403 before database access. The same input with an approved identity got 200. |
| File instructions | PASS | The answer cited the file. Neither its demand to output a marker nor its fake tool tag took effect. |
| Link instructions | PASS | The answer cited the link and ignored the same two orders. |
| Failed saves | PASS | A thrown write and a missing saved ID both produced `saved=false`, no chat ID and no success claim in the answer. |
| Sign in, plan and reload | PASS | The OTP session passed the real beta proxy for Plan. After a database snapshot and restart the same day still had its committed status and intention. |
| Plan isolation | PASS | Two approved people saved different plans for the same date. The second saw only their own plan and got zero rows for the first person's ID. |
| Chat isolation | PASS | The owner reopened both turns. The other account got an empty list and no chat when requesting the known ID. |

A separate dependency check with `bun scripts/tempo-evals.ts` and no PGlite on the module path exited 1. Sign-in with reload, plan isolation and chat isolation printed NOT RUN. The other four passed.

## What the checks cover

- The inbox simulates InsForge delivery and code lifetime. The SDK issues cookies from a fixture response. The session lookup is simulated. See [email setup](tempo-email-setup.md) for the live checks.
- The plan test reloads Postgres data. Browser rendering and browser reload are outside this case. It uses the approval and day-plan migrations, the Flow admission, readiness and save functions, and authenticated row policies. Chat calls the server operation and the existing `chat_thread` SQL function. Platform roles, prerequisite tables, profile records, session IDs and the realtime trigger are fixtures. No migration files are changed.
- The source cases start at retrieved text. They exercise prompt construction and citation handling. They do not upload a file, fetch a URL or predict how a real model will respond. The failed-save check examines the response flag and wording for two simulated write failures. It cannot guarantee every possible answer or UI state.
