# The private test link: results

status: fix round 2 done, waiting for review
branch: wave1/tempo-link  code head: 00d5f62 (the commit that updates this file follows it)

The builder does not mark this work as passed. A reviewer does.

**Follow-up `fix/tempo-link-access`:** new people can sign up, and agent accounts work. See "People and agent accounts" below. The sections "Checks", "Fix round 1" and "Fix round 2" are about the first version.

**Follow-up `fix/tempo-link-mailbox`:** each tester gets a personal mailbox link. The full inbox stays the admin's.

`scripts/tempo-link.ts` serves one checkout on port 3200, with a test inbox and a throwaway local database.

## Start and stop

```
bun scripts/tempo-link.ts <tree>           # start. Ctrl-C stops everything
bun scripts/tempo-link.ts <tree> --fresh   # start empty. The old data is moved aside, not deleted
bun scripts/tempo-link.ts <tree> --check   # separate data, a real browser, exit 0 or 1
```

- `<tree>` is the checkout to serve. The default is the current folder. It needs `bun install`, and no `.env` file in `apps/web`.
- Do not put it behind `heavy` or `flock`. It stays up, and it waits for its own turn when it has to build.
- It builds when there is no build, or when the build is from other code or other ports. A build made by the walk is replaced. While the link is up, do not build in the same tree.
- `--check` uses the same port, so stop the link first, or move the ports (see "Ports").
- To keep it up after the terminal closes, run it in `tmux`.
- Data is in `/home/user/w/link/live` (`--check`: `/home/user/w/link/check`). Screenshots are in `/home/user/w/link/shots`.

## Addresses

| What | Path |
|---|---|
| App | `/` (it opens `/today`, or `/sign-in` first) |
| Test inbox | `/__inbox?key=<printed at start>` |
| Personal mailbox | `/__inbox?email=<address>&key=<that address's key>` |
| Data calls from the browser | `/api/database/...` and `GET /api/auth/sessions/current` |

On this machine the address is `http://localhost:3200`. The script prints the four test addresses and the full inbox address.
The run id and the inbox key stay the same until `--fresh`, so a saved link keeps working.

**For a private address:** the link listens on 127.0.0.1 only, and no setting changes that. The lead publishes port 3200, for example with `host 3200 --localhost --private`. I did not do that.
It must be HTTPS: the app's sign-in cookies are refused on a plain `http://` address other than localhost.
If sign-in does not go on after the email address, the forwarder hides the public address. Then start with `TEMPO_LINK_ORIGIN=https://<the public address>`. A value that is not a readable address stops the start. The personal link uses this origin when it is set; otherwise the admin's browser fills in the address it is using.

## People and agent accounts

- **A new person:** open `/sign-up`, type any address, and read the code on the test inbox page. No email is sent. The right code makes the account, with its email verified. The app then shows "Waiting for approval".
- **Approve them:** sign in as the `admin-...` address, then Settings, then Approvals. The waiting page opens Tempo by itself, within 30 seconds or when the person comes back to it.
- **An agent account:** the admin makes it on the same screen, with an email and a password. It signs in with "Sign in as an agent" on `/sign-in`.
- The four test accounts are always on the inbox page. Any other address is there while it has a code that still works, newest first, at most 200.
- **A personal mailbox:** the admin opens the full inbox, types an address in the form, and copies the link. That link shows only the codes sent to that address, newest first, with the time, and refreshes itself. It works before the person has an account. A wrong key, a changed address, or a cut key answers 403 with the same plain page. The full inbox key and a personal key do not make each other.

How the admin makes and sends a link:

1. Open the full inbox with its key.
2. Press "Make a personal mailbox". That page does not refresh.
3. Type the tester's address and send the form.
4. Copy the personal link. "Copied" means the browser took it. If Copy cannot, press and hold the link.
5. Send that link to the tester. It works before they sign up.

Approval can take half a minute to show. The waiting page has "Check approval".
- **The app's own limits count here too**, also after a restart: 6 codes an hour for one address, and 40 for everyone who comes from the same network address.

### What the access code asks of InsForge

| Call | With | The stand-in's answer |
|---|---|---|
| `POST /api/auth/email/send-otp` | public key | A code for any address, on the inbox page only. Always the same answer. It makes no account |
| `POST /api/auth/sessions`, `method: "otp"` | public key | The right code signs in. The first one makes the row in `auth.users`; the app's own trigger makes it wait. 401 for a wrong code |
| `POST /api/auth/sessions`, password | public key | Signs in an account that has a password here. The SDK sends no `method`; the app's own call sends `"password"`. Both work. Otherwise 401 |
| `POST /api/auth/users` | **server key** | Makes a verified account with a password. 403 without the server key or without `autoConfirm: true`, 409 when the address is taken |
| `GET /api/auth/sessions/current` | session | The person, for anyone in `auth.users` |
| `POST /api/auth/refresh` | refresh token | A new access token. The refresh token stays the same |
| `POST /api/auth/logout` | session | Ends this sign-in: its access tokens and its refresh token |
| `POST /api/database/rpc/...` (`flow_access`, `flow_reach`) | **server key** | Runs in Postgres as `project_admin`, as before |
| `GET /api/database/records/account_gate` | session | Runs in Postgres as that person, as before |
| `PATCH /api/database/records/account_gate` (`BETA_ALLOWLIST_EMAILS`) | server key | 401, as before. So nobody on the link skips the admin |

- The server key opens one thing more than before: `POST /api/auth/users`. From outside, the front server passes on the same calls as before, and refuses the server key.
- Each new token has its own id, and the database gets the token's claims. Without them an agent account would read nothing.

### What is kept

- `link.passwords` is new, made with `create table if not exists`. It holds an argon2id hash, never a password. The app's roles cannot read the `link` schema.
- `state.json` gets a `serviceKey` at the next start; the rest of the file stays. Before, the server key was new at each start. The app works out an agent account's InsForge password from that key, so no agent account could have signed in after a restart.
- `state.json` also gets a `mailboxKey` at the next start, mode 0600, kept over a restart. A personal key is HMAC-SHA-256 of the lower-cased, trimmed address, keyed with that secret. An old folder without it gets one and keeps the rest.
- Old rows, sessions and accounts stay as they are.

### Ports

`TEMPO_LINK_PORT` (3200), `TEMPO_LINK_APP_PORT` (47301), `TEMPO_LINK_INSFORGE_PORT` (47300) and `TEMPO_LINK_PG_PORT` (55600) move the ports, so a check can run beside the link. `TEMPO_LINK_DIR` must then be another folder. With the usual folder the script stops: a second copy would stop the running link's database.

```
TEMPO_LINK_DIR=/tmp/link-check TEMPO_LINK_PORT=3180 TEMPO_LINK_APP_PORT=47381 TEMPO_LINK_INSFORGE_PORT=47380 \
  TEMPO_LINK_PG_PORT=55680 bun scripts/tempo-link.ts --check
```

`--check` signs in as account A and as the admin twice, so the code limit stops the fourth run within an hour on the same data. Then add `--fresh`.
The unit test starts its own Postgres 16. `PG_BIN` names its folder if it is not in `/usr/lib/postgresql/16/bin`.

## How it works

| Part | Where | Seen from outside |
|---|---|---|
| Front server | 127.0.0.1:3200 | Yes, the only one |
| App (`next start`, invite-beta) | 127.0.0.1:47301 | Only through the front |
| InsForge stand-in | 127.0.0.1:47300 | Data calls only. Sign-in goes through the app |
| Postgres 16, port 55600 | A socket in the data folder | No |

- The build has the stand-in's private address in it. The front server replaces that text with the page's own origin, so one build works on any address. There is no path prefix, because the InsForge SDK drops it. If a build uses the address in a way it cannot replace, the script stops.
- On a restart, only new migrations run. If an old migration changed after it ran, the script stops and asks for `--fresh`.
- The coach's tick runs once a minute.
- A sign-in code works once, for 10 minutes, and stops after 5 wrong tries.

## AI

- Without `DEEPINFRA_API_KEY` in the environment: the fake model. The chat's model menu, the start text and the inbox page all say "fake model".
- The script asks only whether that name is set and not empty. It never looks at what the key holds. A key of only spaces therefore counts as set.
- With it: `deepseek-ai/DeepSeek-V4.1-Flash-1214`, `TEMPO_AI_DAILY_BUDGET_USD=5`. The key goes to the app's server process only.
- At every start with the key, the script first spends invented money through the served tree's own budget code until it refuses. If it does not refuse by $5, the link does not start.

## Checks (first round, at bbeb73e)

| Q | Command | Exit | Result |
|---|---|---|---|
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | It does not cover `scripts/`. A separate strict `tsc` run on `scripts/tempo-link.ts` also gave no errors |
| Q1 | `env -u CLAUDECODE bun test tests/unit/tempo-link.test.ts` | 0 | 15 pass, 0 fail |
| Q2 | `bun scripts/tempo-link.ts --check` | 0 | CHECK PASS at 390 and 1280. The browser used `http://localhost:3200` only; every other origin was blocked, and none was tried. Screenshots: `/home/user/w/link/shots/{390,1280}-{today,tasks,chat}.png` |
| Q3 | the unit test and `--check` | 0 | 403 without the key or with a wrong one. A code asked for another address is never made or shown |
| Q4 | the unit test and `--check` | 0 | No key: the app runs on the fake, and the chat says "fake model". The budget test makes no network call |
| Q6 | `git diff --stat b472e7f..HEAD` | 0 | Only `scripts/tempo-link.ts`, `scripts/link/`, the unit test and this file |

Also run, with throwaway scripts that are not in the repo:

- **Start, stop, start again:** Ctrl-C, TERM and HUP each stop everything with exit 0. No process, port or Postgres is left. A task from the first start was there after the second. A second copy refuses to start. `--fresh` kept the old folder.
- **A phone-size browser through a local HTTPS forwarder:** sign-in and the Tasks screen work when the forwarder keeps the public address, when it sends it in `x-forwarded-host`, and when it hides it and `TEMPO_LINK_ORIGIN` is set. This was Chromium with an iPhone profile, not a real phone.
- **The limit, in the running app:** started with an invented key, in a sandbox with no network. With $5 of invented spend in the database, the chat answered 429: "Today's built-in AI budget is used up." Under the limit it tried the model and answered 502, because there was no network. The invented key was in no log and no file
- The four repo scans: exit 0.

The whole test suite and the full walk were not run. No app file changed.

## Unknown

- Sign-in on a real phone, through the real private address. Safari was not tested.
- Whether `host ... --private` keeps its access on every request the page makes.
- Real answers from DeepSeek. No real key was used, and no call was made to DeepInfra.
- Phone notifications. The link sets no push keys, because no contract names them yet.

## Failed first, then fixed

- `--check` failed at 390: the Workspace did not open. The InsForge SDK drops a path prefix, so its session call went to the app. The calls now keep their own paths.
- `--check` failed at 1280: it expected one canned answer, and the fake model gave its other one. It now accepts both, as the walk does.

## For the lead

- **The daily limit has gaps in the app's own code**, which this branch may not change (`apps/web/lib/ai/`). It checks the total before a call and saves the cost after, so calls at the same moment can go a little over $5. A call that times out is not counted. `embed()` has no limit at all; nothing calls it today, so a branch that starts to use it needs one.
- The model has no price in `prices.ts`, so each call counts as $2 per million tokens. The contract says $0.20 in and $0.60 out. The limit therefore stops early, well before a real $5.
- The app's own `/` page does not work behind `next start` on 127.0.0.1: it goes to sign-in, and gives 500 with a forwarded `https`. The link opens the app at `/` instead.
- The build and `--check` wait for `~/w/heavy`. With all the builders at work, that wait was between 1 and 95 minutes. A restart does not build again unless the app's code changed, so build once before the link is needed.

## Fix round 1

Each item has its own commit. The unit tests passed at each one.

| Item | Commit | What changed | Test in `tests/unit/tempo-link.test.ts` |
|---|---|---|---|
| M1 | e8d701b | `TEMPO_LINK_HOST` is gone. `openDoor` in `scripts/link/front.ts` always binds 127.0.0.1 | "listens on 127.0.0.1 only, also when a setting asks for more" |
| M2 | ffec4b9 | `hasRealModel` checks that the name is set and not empty. The key goes to the app's server unchanged | "the key is not inspected: any text that is not empty counts, and goes on unchanged". The old test no longer expects spaces to count as no key |
| S1 | 94afece | The inbox key is compared by byte length first | "refuses a wrong key with as many characters but more bytes" |
| S2 | 9ae3acd | git gets `PATH` and `HOME` only (`scripts/link/git.ts`) | "git gets PATH and HOME, and never the key" |

Checks at 9ae3acd, each through `/home/user/w/heavy`:

| Command | Exit | Result |
|---|---|---|
| `bun run lint` | 0 | 5 of 5 tasks, from the cache |
| `bun run typecheck` | 0 | 5 of 5 tasks, from the cache. It does not cover `scripts/` |
| `bunx tsc --noEmit --strict ... scripts/tempo-link.ts` | 0 | No errors in the link's own files |
| `env -u CLAUDECODE bun test tests/unit/tempo-link.test.ts` | 0 | 19 pass, 0 fail |
| `bun scripts/tempo-link.ts --check` | 0 | CHECK PASS at 390 and 1280, port 3200 only. It used the build that was there |
| `TEMPO_LINK_HOST=0.0.0.0 bun scripts/tempo-link.ts`, with an empty data folder, then Ctrl-C | 0 | Inbox: 403 with no key, a wrong key, and a wrong key of 32 two-byte characters. `/sign-in`: 200. 3200, 47300 and 47301 listened on 127.0.0.1 only, and 127.0.0.2:3200 refused the connection. After the stop, no listener and no Postgres were left |
| `git diff --check b472e7f..HEAD` | 0 | Only the route's allowed files changed |

Not run: the whole test suite and a new build (the lead runs them on the merged tree), and a start with a key, real or invented. The unit tests cover the key's path.

Seen, not changed, because this round does not include it:

- `--check` still prints the full inbox address (the review's third "should fix").
- `buildTurn` in `scripts/tempo-link.ts` knows two of the three heavy slots. If the link runs behind `heavy` in the third slot and has to build, it waits for a second slot. Started without `heavy`, as described above, it takes one slot.

## Fix round 2

One item, one commit, and only the unit test changed.

| Item | Commit | What changed |
|---|---|---|
| M1 | 00d5f62 | The git check no longer reads or writes the test's own environment. It runs `scripts/link/git.ts` in a child process that gets `PATH`, `HOME` and two invented names, all with invented values. It still checks every name git receives. It is now called "git gets PATH and HOME, and no other name", and replaces the test named under S2 above |

- **Does the new test catch the fault?** Yes. With `git.ts` changed for a moment to pass on its whole environment, the test failed on the two invented names. The change was undone.
- **Other reads of the key's value:** a search of the link's files found none in the tests. The other tests that use the key's name pass in their own invented objects. The one setting a test still saves and puts back is `TEMPO_LINK_HOST`, which is not a secret.
- **In the launcher, unchanged:** `scripts/link/ai.ts` checks that the key is not empty, and hands it to the app's server. The link needs both to use the real model.

Checks at 00d5f62:

| Command | Exit | Result |
|---|---|---|
| `bun run lint` | 0 | 5 of 5 tasks, from the cache |
| `bun run typecheck` | 0 | 5 of 5 tasks, from the cache. It does not cover `scripts/` or this test |
| `bunx tsc --noEmit --strict ... scripts/tempo-link.ts tests/unit/tempo-link.test.ts` | 0 | No errors |
| `env -u CLAUDECODE bun test tests/unit/tempo-link.test.ts` | 0 | 19 pass, 0 fail |
| `bun scripts/tempo-link.ts`, with only `PATH`, `HOME` and an empty data folder set, then Ctrl-C | 0 | Inbox: 403 with no key and with a wrong one. `/sign-in`: 200. It ran on the fake model and used the build that was there. 3200, 47300 and 47301 listened on 127.0.0.1 only. After the stop, no listener and no Postgres were left |

The start ran without `heavy`, as described under "Start and stop"; the other commands went through it.

Not run: the whole test suite, a new build, `--check`, and a start with a key.
