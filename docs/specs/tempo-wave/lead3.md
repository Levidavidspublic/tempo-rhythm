# Wave 3 base: results

status: ready for review. The wave branch is merged, the agent account is refused rooms, keys and billing, and the access walk passes
branch: wave3/tempo-base  code: 7e1cb7e (the commit with this file follows it)

The builder does not mark this work as passed. A reviewer does.

**The lead answered every note. What was done is in "Lead follow-up".** Everything after that section is the first report, at `5711ea7`. Notes 1, 2 and the updates line of note 4 are out of date.

## The agent account: decided and done

**Lead's decision, 24 December:** refuse the agent account in `apps/web/proxy.ts`, the way access refuses it elsewhere. Done in `7e1cb7e`. This answers "I need a decision" below, and the access walk's failure there is out of date.

| Path | Agent account | Approved person and admin |
|---|---|---|
| `/rooms`, `/rooms/<id>`, `/needs-you`, `/settings/ai-keys` | 404 | open, as before |
| `/billing` and below | 404 | 404, as before: the beta closes it for everyone |
| `/api/rooms`, `/api/flow/rooms`, `/api/ai-keys`, `/api/flow/keys`, and any path under them | 404, every method | POST open, as before |

- The refusal is the proxy's plain 404, the same one the agent account gets on `/admin/approvals`.
- The proxy knows the account by access's own `isAgent` (`lib/access/session.ts`). There is no second check. No access file and no walk file changed.
- **One path you did not name: `/api/flow/keys`.** I closed it too, because `tempo-wave.md` says that this account cannot add keys. The area is still empty, so nothing is lost today.
- The check is in the proxy only. The routes themselves do not ask.
- The menu and Settings are not changed, so the agent account still sees links to these screens and gets a 404 there.

All through `/home/user/w/heavy`, one at a time, on the tree of `7e1cb7e`:

| Command | Exit | Result |
|---|---:|---|
| `tempo-wave3-base` before the change in `proxy.ts` | 1 | 9 of the 10 new tests fail, as they should. The tenth is `/billing`, which was closed already |
| `bun run lint` | 0 | |
| `bun run typecheck` | 0 | |
| `env -u CLAUDECODE bun test` on the three files | 0 | 107 pass, 0 fail |
| `bun scripts/walk/access.ts` | 0 | 49 PASS, 0 FAIL, 0 NOT RUN |
| walk, `rooms,updates,keys,guide,reach` | 0 | 52 PASS, 0 FAIL, 0 NOT RUN |

No step timed out, so nothing was run again. The full walk, the full unit suite, the scans and a separate build were not on the list and were not run. The wave branch was not merged again. Screenshots in `playwright-report/` (not committed): `tempo-access-mJeomb`, `tempo-walk-oKaX12`.

## Sync with the wave branch

**Merged in `42635e7`, but the access walk fails.** I merged `proto/tempo-wave-20261223` at `ad70fed`, its head when I started. Only the three expected files conflicted. While the walks ran, the wave branch moved to `5a725b1`. That changes three files in `docs/contracts/` and no code, and it is not merged here.

### I need a decision: what may the agent account open?

`scripts/walk/access.ts:507` expects 404 for the agent account on `/rooms`, `/settings/ai-keys` and `/billing`. This branch opens the first two to every approved account, and the agent account is approved. So the step "agent is no admin and sees nobody else" fails at both widths, and the nine steps after it do not run.

What the agent account gets on the merged tree:

| Request | Answer |
|---|---:|
| `GET /rooms` | 200 |
| `GET /settings/ai-keys` | 200 |
| `GET /billing` | 404 |
| `POST /api/ai-keys`, `list` | 200 |
| `POST /api/rooms`, `list` | 200 |

- **AI keys: this breaks a rule.** `tempo-wave.md` says that the agent account cannot "add keys". `aiKeysRoute` in `lib/server/ops/ai-keys.ts` has no check for an agent account. I did not try to add a key as the agent. My proposal: refuse the agent account on both the screen and the API, and keep line 507 as it is for this path.
- **Rooms: your choice.** The contract does not name rooms. If the agent may use them, `/rooms` comes out of line 507. If not, refuse it in the same place as AI keys.

I changed nothing for this. `scripts/walk/access.ts` and `lib/server/ops/ai-keys.ts` are not my files. `proxy.ts` could refuse both with `isAgent(identity)`, but you asked for no other change in this merge. If you say yes, I can do it there with a test.

**The nine steps that did not run pass otherwise.** I ran a copy of the access walk that prints the answers above in place of the check on line 507. Every step passed: 49 PASS, 0 FAIL. The copy is not committed. This does not replace a passing access walk.

### Results

All through `/home/user/w/heavy`, one at a time, on the tree of `42635e7`.

| Command | Exit | Result |
|---|---:|---|
| `bun install --frozen-lockfile` (Bun 1.3.9) | 0 | no changes |
| `bun run lint` | 0 | warnings only |
| `bun run typecheck` | 0 | |
| `env -u CLAUDECODE bun test` on the three files | 0 | 97 pass, 0 fail |
| walk, `rooms,updates,keys,guide,reach` | 0 | 52 PASS, 0 FAIL (52 result lines) |
| `bun scripts/walk/access.ts` | **1** | 29 PASS, 20 FAIL lines: 2 real, 18 "NOT RUN" after them (49 result lines) |
| full walk | **1** | 299 PASS, 5 FAIL, 0 NOT RUN (304 result lines) |
| reach again alone, for the timeout | 0 | 52 PASS, 0 FAIL (52 result lines) |

- The access walk ran with `TEMPO_WALK_KEEP_BUILD=1`, its own option. It used the build of the walk just before it: same tree, same ports, same public settings.
- I did not run the full unit suite, the scans, the SQL script or a separate build. They were not on the list.

The two real access failures:

```
FAIL 390 agent is no admin and sees nobody else — failed at line 507
FAIL 1280 agent is no admin and sees nobody else — failed at line 507
```

The five failures of the full walk. Four are the known ones. The timeout passed at both widths when reach ran again alone:

```
FAIL 1280 OTP alone — redirect /sign-in
FAIL 1280 diagnostics — diagnostics 217 events
FAIL 390 reach: other account — timed out in post at tempo-walk.ts:656 < walk/reach.ts:285 < tempo-walk.ts:670
FAIL 390 OTP alone — redirect /sign-in
FAIL 390 diagnostics — diagnostics 165 events
```

The menu, the room pages, the pending account and `tick` pass at both widths in the full walk. The diagnostics counts were 192 and 166 before the merge. I did not compare the two lists this time.

Screenshots in `playwright-report/` (not committed): `tempo-walk-P6zbQu` (areas), `tempo-access-Mha6w2` (access), `tempo-walk-KTLCT2` (full), `tempo-walk-FZpqvq` (reach alone), `tempo-access-wTE8DG` (the copy).

### The three resolved hunks

Both sides are kept and nothing else changed. In the walk, access's `flowAreas` line is replaced by our `walkAreas` line, which includes all of `flowAreas`. The `tick` step still runs after the area steps.

```diff
diff --cc apps/web/components/flow/registry.tsx
index 3ec465d,4b3acb5..0000000
--- a/apps/web/components/flow/registry.tsx
+++ b/apps/web/components/flow/registry.tsx
@@@ -1,9 -1,5 +1,10 @@@
  import type { ReactNode } from "react";
 +import { NeedsYouScreen } from "@/components/rooms/NeedsYou";
 +import { RoomsScreen } from "@/components/rooms/RoomList";
 +import { RoomScreen } from "@/components/rooms/RoomView";
+ import { Access, AccessLink, AgentAlerts } from "./Access";
 +import { AgentMap } from "./AgentMap";
 +import { AiKeys } from "./AiKeys";
  import { Calendar } from "./Calendar";
  import { Capture } from "./Capture";
  import { Chat, Coach } from "./Coach";
diff --cc apps/web/lib/surface.ts
index dd0d800,ae4f39d..0000000
--- a/apps/web/lib/surface.ts
+++ b/apps/web/lib/surface.ts
@@@ -193,25 -190,17 +193,34 @@@ export const BETA_API_POSTS: ReadonlySe
    "/api/chat",
    "/api/sources/upload",
    "/api/sources/link",
 +  ...wave3Areas.map((area) => `/api/flow/${area}`),
 +  "/api/rooms",
 +  "/api/ai-keys",
 +]);
 +
 +/** Signed in but not approved: these screens answer 404, so the person is not told that they exist. */
 +export const HIDDEN_FROM_PENDING: ReadonlySet<string> = new Set([
 +  "/chat",
 +  "/jobs",
 +  "/rooms",
 +  "/needs-you",
 +  "/agents",
 +  "/settings/ai-keys",
 +  "/guide",
  ]);
  
 +/** One room's address, an id and nothing else. Hidden in the same way. */
 +export const ROOM_PATH = /^\/rooms\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
 +
+ /**
+  * The access area. Its handler lives beside the sign-in pages, so the proxy sends this address there.
+  * A person who waits may ask here too, and the route tells them only that they wait.
+  */
+ export const ACCESS_PATH = "/api/flow/access";
+ export const ACCESS_ROUTE = "/sign-in/access";
+ /** The admin's one screen. The proxy opens it for a proven admin only, and 404s it for everyone else. */
+ export const ACCESS_ADMIN_PATH = "/admin/approvals";
+ 
  /** The wake-up address. A scheduler calls it, so it has a secret header and no session. */
  export const TICK_PATH = "/api/flow/tick";
  export const CRON_HEADER = "x-tempo-cron-secret";
diff --cc scripts/tempo-walk.ts
index f601751,5ed85b6..0000000
--- a/scripts/tempo-walk.ts
+++ b/scripts/tempo-walk.ts
@@@ -175,7 -172,8 +175,8 @@@ const serviceFunctions = new Set(
  	"source_context",
  	"source_vector_search",
  	"flow_proposal",
+ 	"flow_access",
 -	...flowAreas.map((area) => "flow_" + area),
 +	...walkAreas.map((area) => "flow_" + area),
  ]);
  const tables = new Set([...Object.keys(readable), "profiles", "account_gate"]);
  const functions = new Set([
```

## Lead follow-up

### What changed

| Item | Commit | Result |
|---|---|---|
| 1 and 3, frozen files | `85a2759` "chore(wave3): open frozen files for wave 3 areas" | Only the note 1 patch (every changed line is the same) and the third entry in `app/api/flow/tick/run.ts`. Typecheck exit 0. Both base test files: 64 pass, 0 fail |
| 3, the empty `updatesTick(now)` | `5a2af31`, just before it | In `updates.ts`, which is not frozen, so it stays out of the frozen commit. The tick tests, the walk's `tick` step and `scripts/walk/reach.ts` expect `updates: "ok"`. The tick checks fail at this one commit and pass from the next |
| 2, `/rooms/<id>` and `/needs-you` | `851802d` | Open for an approved session only. Pending and revoked: 404. Signed out: to sign-in |
| 5, decisions | `ecbd5c8` | All marked "confirmed by the lead, 24 December". `wave3.md` also has a table of the names and addresses now |
| 4, the tick step | no change | It stays after the area steps. It wakes the coach at the real time, which leaves a real morning message on Today, and `reach: start` expects none. This explains the `reach: start` failure seen on the merged trees |
| 6, file list | no change | Accepted by the lead |

Item 2 in detail:
- The pattern is `ROOM_PATH` in `lib/surface.ts`, used in `proxy.ts`: `/rooms/` and one lower-case UUID, nothing before or after it. Tests refuse 14 near misses, such as `/rooms/new`, a slash at the end, `%2fx`, upper case and an id without dashes.
- `go("room", id)` opens a room now. `go("rooms", id)`, from the old note 2, shows the list again.
- "Needs you" is in the menu under "All destinations" (More on a phone). A single room is not a menu entry.
- No API path was opened. Both screens use `POST /api/rooms`.

### Checks again

P1 exit 0. P2: 46 files; the new ones are the frozen files above and `scripts/walk/reach.ts`. P3: still one migration. P4: no new setting. P5: all four UNSET.

| Q | Command | Exit | Result |
|---|---|---:|---|
| Q1 | `bun --version`, `bun install --frozen-lockfile` | 0 | 1.3.9, no changes |
| Q1 | `bun run lint`, `bun run typecheck`, the three scans, `check:notices` | 0 | |
| Q1 | full suite, build | not run | As you asked: your merge proof runs them. The walk made its own build, and that passed |
| Q1 | `env -u CLAUDECODE bun test` on both changed test files | 0 | `tempo-wave-base` 44 pass, `tempo-wave3-base` 24 pass, 0 fail |
| Q1 | the same, plus every `wave-*`, surface, beta and Flow test: 16 files | **1** | 195 pass, 1 fail. See below |
| Q2 | the two base files | 0 | 64 tests before, 68 now. None removed or skipped. Two old checks changed: "stay closed" became "open for approved only", and the tick expects a third answer. The full count is UNKNOWN until your merge proof |
| Q3 | the same script on port 55500 | 0 | 55 migrations, undo and apply twice, 27 fixtures, all 24 undo files and back |
| Q4 | `pg_proc` | 0 | 4 rows |
| Q5 | the same script, and the walk | 0 | B gets `{"error": "validation"}` from all four functions. New: a tester who opens another tester's room sees "This room isn't here", never its title |
| Q6 | `git diff --stat 610b2b6..HEAD`, `git diff --check` | 0 | `convex/`, `apps/mobile/`, `.github/`, `package.json` and `bun.lock` untouched |
| Q7 | the walk, same ports | **1** | 300 PASS, 4 FAIL, 0 NOT RUN. The 4 are the known ones |

**The one test failure:** "two people in one browser > the next person never gets the words of the one before", in `wave-reach.test.tsx`. It waits a few seconds for a notification and got none, while the machine's load was about 27. Alone it passed 3 of 3 right after, at a load of about 25. The same test failed once in my first session. I read it as timing, not this change, and did not touch it. It can fail your merge proof too, so it is worth a fix by the reach builder.

Q7, the failures and the new lines:

```
FAIL 1280 OTP alone — redirect /sign-in
FAIL 1280 diagnostics — diagnostics 192 events
FAIL 390 OTP alone — redirect /sign-in
FAIL 390 diagnostics — diagnostics 166 events
```

```
PASS pending wave 3            (now with /rooms/<id> and /needs-you)
PASS menu needs-you
PASS beta create room          (from the form to the room's own page)
PASS beta room reload
PASS beta room from the list
PASS beta room other account
PASS beta needs-you
PASS reach: start
PASS tick                      (reach, jobs and updates, twice)
```

Each of these passed at 1280 and at 390. Screenshots: `playwright-report/tempo-walk-KyaIwD/` (not committed), such as `390-beta-create-room.jpg` and `1280-beta-room-other-account.jpg`.

The diagnostics counts went up from 173 and 160. I compared the two lists: the new lines are page loads the browser dropped when it moved on, blocked sockets, and the 404s a pending account should get. No page error and no server error.

### For you to know

- The small line above "Room" and "Needs you" says "Pages", not "Coach". The `coach` group in `Zen.tsx` needs `"room", "needsYou"`. That is outside the exact patch, so I left it.
- Both screens show two titles, as Rooms does, because the older components bring their own `h1`. That is for the rooms builder.

## P1 to P5

| | Command | Result |
|---|---|---|
| P1 | `git merge-base --is-ancestor 610b2b6 HEAD` | exit 0 |
| P2 | `git diff --name-only 610b2b6..HEAD` | 40 files. The ones P2 does not name one by one are in note 6 |
| P3 | `ls insforge/migrations` | one new file, `20261225100000_lead3-areas.sql` |
| P4 | names only | no new setting. Tests and the walk use `AI_PROVIDER=fake` |
| P5 | the loop in the route | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `GITHUB_TOKEN`: all UNSET |

## Q1 to Q7

All of these ran on the head above. Install, typecheck, test, build and walk went through `/home/user/w/heavy`, one at a time.

| Q | Command | Exit | Result |
|---|---|---:|---|
| Q1 | `bun --version` | 0 | 1.3.9 |
| Q1 | `bun install --frozen-lockfile` | 0 | |
| Q1 | `bun run lint` | 0 | |
| Q1 | `bun run typecheck` | 0 | |
| Q1 | `env -u CLAUDECODE bun run test` | 0 | 14 browser suites, 0 failures. Unit: 5,274 tests in 453 files, 0 failures, 3 todo from before |
| Q1 | the three scans and `check:notices` | 0 | |
| Q1 | `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build` | 0 | |
| Q2 | S0 was `bun run test:unit` before any change | 0 | Before: 5,249 tests in 448 files. After: 5,274 in 453. None removed or skipped. Four existing checks changed, see note 6 |
| Q3 | a script with `initdb`, `pg_ctl` and `psql`, port 55500, socket in a temp folder | 0 | 55 migrations. The new undo and its migration twice. 27 SQL fixtures. All 24 undo files newest first, then their migrations again |
| Q4 | the same script, `pg_proc` | 0 | 4 rows. After the undo: 0 |
| Q5 | the same script, and the walk | 0 | No rows exist yet: there is no new table. B asks each function for A's data and gets `{"error": "validation"}`. `authenticated` and `anon` cannot run them |
| Q6 | `git diff --stat 610b2b6..HEAD`, `git diff --check` | 0 | `convex/`, `apps/mobile/`, `.github/`, `package.json` and `bun.lock` untouched |
| Q7 | the walk with the ports in the route | **1** | 292 PASS, 4 FAIL, 0 NOT RUN |

Q3 to Q5, the output:

```
applied 55 migrations
after undo: 0
after apply: 4
after undo: 0
after apply: 4
flow_guide|u uuid, op text, a jsonb|jsonb|authenticated false|anon false
flow_keys|u uuid, op text, a jsonb|jsonb|authenticated false|anon false
flow_rooms|u uuid, op text, a jsonb|jsonb|authenticated false|anon false
flow_updates|u uuid, op text, a jsonb|jsonb|authenticated false|anon false
B, flow_rooms list: {"error": "validation"}
B, flow_updates list: {"error": "validation"}
B, flow_keys list: {"error": "validation"}
B, flow_guide list: {"error": "validation"}
27 fixtures passed
24 undo files matched of 24
undid 24
applied again 24
final: 4
```

Q7, the four failures. They are the known ones:

```
FAIL 1280 OTP alone — redirect /sign-in
FAIL 1280 diagnostics — diagnostics 173 events
FAIL 390 OTP alone — redirect /sign-in
FAIL 390 diagnostics — diagnostics 160 events
```

Q7, the lines for this branch. Screenshots are in `playwright-report/tempo-walk-b1vzs6/` (not committed), named like `390-menu-rooms.jpg`, `1280-menu-settings-ai-keys.jpg`, `1280-pending-wave-3.jpg`.

```
PASS 1280 pending wave 3
PASS 1280 menu rooms
PASS 1280 menu agents
PASS 1280 menu guide
PASS 1280 menu settings/ai-keys
PASS 1280 beta rooms
PASS 1280 beta settings/ai-keys
PASS 1280 closed needs-you
PASS 1280 closed room page
PASS 1280 wave 3 unknown op
PASS 1280 reach: start
PASS 1280 tick
PASS 390 pending wave 3
PASS 390 menu rooms
PASS 390 menu agents
PASS 390 menu guide
PASS 390 menu settings/ai-keys
PASS 390 beta rooms
PASS 390 beta settings/ai-keys
PASS 390 closed needs-you
PASS 390 closed room page
PASS 390 wave 3 unknown op
PASS 390 reach: start
PASS 390 tick
```

Earlier runs, for the record:
- The first walk, at `2944b49`, had 274 PASS, 6 FAIL and 16 NOT RUN: the 4 known ones, and `reach: start` at both widths. One diagnosis and one fix, see note 6.
- One reach browser test, "two people in one browser", failed once while I was trying the patch of note 1 on a busy machine. It passed 3 of 3 alone after that, and in both full runs.

## Unknowns

- UNKNOWN: hosted InsForge. Nothing was run against it.
- UNKNOWN: which model will read the guide's pictures.
- UNKNOWN: the look of the older rooms and keys screens with Hebrew saved.

## Notes for the lead

### 1. Three frozen files need your edit before the wave 3 builders start

They are not in P2, so I did not change them. I tried this patch in the tree: typecheck exit 0, and both base test files pass (64 tests). Then I took it out again.

- `lib/insforge/flow/contract.ts`: without it, `callFlow("rooms", ...)` and `<ProposalCard area="rooms">` are type errors for every wave 3 branch.
- `components/flow/Zen.tsx`: today the four screens are in the menu under "All destinations" (More on a phone), not in the side rail. The small line above their titles says "Pages".
- `components/flow/Settings.tsx`: today "AI providers" is in the menu and not in the list on the Settings screen.

```diff
diff --git a/apps/web/components/flow/Settings.tsx b/apps/web/components/flow/Settings.tsx
index 6329b04..480d191 100644
--- a/apps/web/components/flow/Settings.tsx
+++ b/apps/web/components/flow/Settings.tsx
@@ -238,6 +238,7 @@ export function Settings() {
         "memory",
         "nags",
         "privacy",
+        "aiKeys",
         "integrations",
         "billing",
         "founder",
diff --git a/apps/web/components/flow/Zen.tsx b/apps/web/components/flow/Zen.tsx
index 3840223..874893e 100644
--- a/apps/web/components/flow/Zen.tsx
+++ b/apps/web/components/flow/Zen.tsx
@@ -44,7 +44,7 @@ const groups = {
   ],
   calendar: ["plan", "calendar", "tracking", "movement", "breathwork"],
   notes: ["notes", "page", "newPage", "study"],
-  coach: ["coach", "chat", "jobs", "history"],
+  coach: ["coach", "chat", "jobs", "rooms", "agentMap", "guide", "history"],
   templates: [
     "templates",
     "sketch",
@@ -64,6 +64,7 @@ const groups = {
     "founder",
     "memory",
     "importMemory",
+    "aiKeys",
     "integrations",
     "privacy",
     "approvals",
@@ -137,7 +138,7 @@ export function Rail({ screen, go }: NavProps) {
         <kbd dir="ltr">⌘ K</kbd>
       </Button>
       <nav aria-label="Main">
-        {(["today", "plan", "tasks", "coach", "chat", "jobs", "dump"] as const).map(link)}
+        {(["today", "plan", "tasks", "coach", "chat", "jobs", "rooms", "agentMap", "guide", "dump"] as const).map(link)}
       </nav>
       <nav aria-label="Pages">
         <p className="eyebrow">Pages</p>
diff --git a/apps/web/lib/insforge/flow/contract.ts b/apps/web/lib/insforge/flow/contract.ts
index 429cb1c..953cd37 100644
--- a/apps/web/lib/insforge/flow/contract.ts
+++ b/apps/web/lib/insforge/flow/contract.ts
@@ -254,7 +254,7 @@ export const failureCodes: readonly FailureCode[] = [
 ];

 /** The areas with their own route, POST /api/flow/<area> (docs/contracts/tempo-wave.md section 6). */
-export const flowAreas = ["today", "capture", "pages", "coach", "reach", "jobs"] as const;
+export const flowAreas = ["today", "capture", "pages", "coach", "reach", "jobs", "rooms", "updates", "keys", "guide"] as const;
 export type FlowArea = (typeof flowAreas)[number];

 /** Something the AI wants to save. It waits for the person (section 5). */
```

### 2. A new room opens a 404 until you decide

`/rooms/<id>` and `/needs-you` stay closed. The route names four screens and "nothing else new", while tempo-wave.md section 3 also names `room` and `needsYou` for this base. I took the narrower one. So a tester can create a room, and then `router.push("/rooms/<id>")` lands on a 404. Two ways out:
- You open them: add both to `flow/routes.ts`, `betaScreens` and `registry.tsx`, and to `HIDDEN_FROM_PENDING`. That set holds exact paths, so `/rooms/<id>` needs a pattern in `proxy.ts`.
- Or the rooms builder uses `go("rooms", id)`. `registry.tsx` already draws that room under `/rooms`. A reload goes back to the list. No screen calls it yet, so this path is not tested. `NeedsYou` would need a place on the rooms screen.

### 3. Paths opened in the proxy, for an approved session only

| Path | Method |
|---|---|
| `/rooms`, `/agents`, `/settings/ai-keys`, `/guide` | GET, HEAD |
| `/api/flow/rooms`, `/api/flow/updates`, `/api/flow/keys`, `/api/flow/guide` | POST |
| `/api/rooms` | POST. The only path `components/rooms/**` calls |
| `/api/ai-keys` | POST. The only path `components/settings/AiKeys.tsx` calls |

A pending or revoked session gets 404 on the screens and 403 on the API paths. `/api/rooms/agent-reply` stays closed: no screen calls it. Webhook agents therefore cannot answer later on this site.

### 4. Things a builder will meet

- **updates:** nothing calls it on a timer. `app/api/flow/tick/run.ts` wakes only `reach` and `jobs`, and it is frozen. It needs a third entry for `updates`, and the walk's `tick` step then needs the new answer.
- **guide:** `ChatMessage` in `lib/ai/provider.ts` holds text only, and the guide branch does not own that file. It needs a picture part, and a model that can read pictures. UNKNOWN which one. `flowRoute` takes 512 KB at most.
- **keys:** `BYOK_ENCRYPTION_KEY` must be set on the test link. Without it, adding a key answers `no_server_key`.
- **access (wave 2):** goal 14 says the agent account cannot add keys. Done in the proxy in `7e1cb7e`, see the top.
- **rooms:** the list has its own `h1`, so the screen shows "Rooms" twice.
- **rooms and keys:** the older screens use the older shell's words. With Hebrew saved they may show Hebrew, and new Workspace text is English only. Not tested.
- Do not start a helper function's name with `flow_`: `insforge/tests/tempo-flow.sql` counts them. Use `<area>_...` and revoke execute from public, anon and authenticated.
- Your undo file puts the empty function of `20261225100000_lead3-areas.sql` back.
- `areas/<area>.css` for wave 3 loads from `registry.tsx`, because `flow.css` is frozen. Start each selector with `.tf[data-tempo-flow]`.
- The walk for one area: `TEMPO_WALK_AREAS=rooms`, with your own ports. `rooms`, `updates`, `keys` and `guide` all work there.

### 5. DECISIONs in wave3.md to confirm

- rooms: R1 (old operations stay at `/api/rooms`), R2 (an agent's setup is per room), R3 (every write waits for a yes), R4 (apps only from the operator's list), R5 (a digest ties the yes to what was shown), R6 (say so when "before" is not known).
- updates: U1 (15, 30, 60 or none), U2 (counted from the start), U3 (unique key per moment), U4 (sentences from saved facts, no model), U5 (stopped and failed end it too), U6 (on this screen only, no push), U7 (two new tables).
- keys: K1 (a key only ever goes to `/api/ai-keys`), K2 (`replace` keeps the old key if saving fails), K3 ("whose key" from the saved answer), K4 (more than one key for a provider), K5 (our own simple marks until you read the logo rules).
- guide: G1 (no session on the server), G2 (words always on), G3 (picture size), G4 (screen text is not an instruction), G5 (same daily limit), G6 (ask when unclear).
- Also mine: the addresses `/agents` and `/guide`, and the names "Rooms", "Who is doing what", "AI providers" and "Guide".

### 6. Edges of the file list. Please judge these

| File | Why |
|---|---|
| `app/(tempo)/agents/page.tsx`, `app/(tempo)/guide/page.tsx` | Without a page file Next.js answers 404. The same as `/jobs` in wave 0 |
| `scripts/tempo-walk.ts` | Q7 needs it. The steps `closed rooms` and `closed settings/ai-keys` expected 404 "until wave 3". They are now `beta rooms` and `beta settings/ai-keys` and expect the screen. New: `pending wave 3`, `closed room page`, `wave 3 unknown op` |
| `tests/unit/tempo-wave-base.test.tsx` | It expected `/rooms`, `/settings/ai-keys` and three API paths to be closed. Those lines moved to `tempo-wave3-base.test.tsx`, now expecting them open for approved only. It also names its six areas now, so the patch above does not break it |
| `insforge/tests/tempo-flow.sql` | It refuses any new `flow_*` function without a denial case. Four cases added |

I also moved the walk's `tick` step to after the area steps, with its checks unchanged. It wakes the coach at the real time. By day that left a real morning message on Today, and `reach: start` expects none, so it failed at both widths. The same failure is in `merge-5d9134d.md`, from before this branch, where it was put down to load.

## Changed

With the follow-up, without the last edit of this file:

```
 apps/web/app/(tempo)/agents/page.tsx               |  11 ++++
 apps/web/app/(tempo)/guide/page.tsx                |  11 ++++
 apps/web/app/api/flow/guide/route.ts               |   7 +++
 apps/web/app/api/flow/keys/route.ts                |   7 +++
 apps/web/app/api/flow/rooms/route.ts               |   7 +++
 apps/web/app/api/flow/tick/run.ts                  |  16 +++--
 apps/web/app/api/flow/updates/route.ts             |   7 +++
 apps/web/components/flow/AgentMap.tsx              |  11 ++++
 apps/web/components/flow/AiKeys.tsx                |   8 +++
 apps/web/components/flow/Guide.tsx                 |  11 ++++
 apps/web/components/flow/Settings.tsx              |   1 +
 apps/web/components/flow/Zen.tsx                   |   5 +-
 apps/web/components/flow/areas/guide.css           |   2 +
 apps/web/components/flow/areas/keys.css            |   2 +
 apps/web/components/flow/areas/rooms.css           |   2 +
 apps/web/components/flow/areas/updates.css         |   2 +
 apps/web/components/flow/registry.tsx              |  31 +++++++++-
 apps/web/components/flow/routes.ts                 |  12 ++++
 apps/web/lib/ai/fakes/guide.ts                     |   7 +++
 apps/web/lib/ai/fakes/keys.ts                      |   7 +++
 apps/web/lib/ai/fakes/rooms.ts                     |   7 +++
 apps/web/lib/ai/fakes/updates.ts                   |   7 +++
 apps/web/lib/insforge/flow/contract.ts             |   2 +-
 apps/web/lib/server/ops/flow/guide.ts              |   5 ++
 apps/web/lib/server/ops/flow/keys.ts               |   5 ++
 apps/web/lib/server/ops/flow/rooms.ts              |   5 ++
 apps/web/lib/server/ops/flow/updates.ts            |   8 +++
 apps/web/lib/surface.ts                            |  20 ++++++
 apps/web/proxy.ts                                  |   5 +-
 docs/specs/tempo-wave/lead3.md                     | 273 +++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
 docs/specs/tempo-wave/wave3.md                     | 184 ++++++++++++++++++++++++++++++++++++++++++++++++++++++
 insforge/migrations/20261225100000_lead3-areas.sql |  39 ++++++++++++
 insforge/tests/tempo-flow.sql                      |   4 ++
 insforge/undo/lead3_areas.sql                      |   5 ++
 scripts/tempo-walk.ts                              | 147 +++++++++++++++++++++++++++++++++++++-------
 scripts/walk/guide.ts                              |   5 ++
 scripts/walk/keys.ts                               |   5 ++
 scripts/walk/reach.ts                              |   2 +-
 scripts/walk/rooms.ts                              |   5 ++
 scripts/walk/updates.ts                            |   5 ++
 tests/unit/tempo-wave-base.test.tsx                |  27 ++++----
 tests/unit/tempo-wave3-base.test.tsx               | 202 ++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
 tests/unit/wave-guide.test.tsx                     |  19 ++++++
 tests/unit/wave-keys.test.tsx                      |  19 ++++++
 tests/unit/wave-rooms.test.tsx                     |  19 ++++++
 tests/unit/wave-updates.test.tsx                   |  19 ++++++
 46 files changed, 1166 insertions(+), 44 deletions(-)
```
