# Tempo wave contract

> **Status: GO. Amit said go on 23 December 2026, 23:27. Wave 0 is merged at `8182f8c` (23 December, 23:12 UTC). Wave 1 builders start from the commit that carries this line.**
> Lines marked **DECISION** are the lead's choice, for Amit to correct. `[ASK]` waits for his answer.
> The version that builders use will say **GO** here and name its commit.
> The goals, days, machines and proofs are in [tempo-weekend-loop.md](tempo-weekend-loop.md).

Base: `t/2333-tempo-walk` at `21114116`. Wave branch: `proto/tempo-wave-20261223`.
Rule chain: `docs/HARD_RULES.md`, then this contract, then the area spec, then the PRD and TRD.
Only the lead edits this file. A builder that needs a change stops and asks the lead.

## 1. What the waves produce

One app: Notion and Muse combined, as a proactive executive function coach. The coach is the centre. The planner and the pages are what it works on. The goals are in section 1 of the loop file. Machines and workers are in [tempo-run.md](tempo-run.md).

Today there are two shells in the same build:

| Shell | Data | Who can reach it |
|---|---|---|
| Workspace, `apps/web/components/flow/**` | InsForge | Approved testers |
| Older routes, `apps/web/app/(tempo)/**` | Mostly Convex, plus the new chat, rooms, needs-you and AI-key screens | Only a paired older login. Testers get 404 |

**D1 (DECISION).** The Workspace is Tempo. Chat, rooms, needs-you and AI keys become Workspace screens. Nobody adds features to the older routes, and nobody deletes them.

## 2. Words with one meaning

| Word | Meaning |
|---|---|
| Task | Something to do. Row in `tasks`. May have a day (`due_at`) |
| Event | Something that happens at a time. Row in `calendar_events` |
| Block | Time set aside for a task, habit or break. Row in `time_blocks` |
| Page | A Markdown document. Row in `notes`. A daily note is a page with `page_type = 'daily'` and a date |
| Proposal | Something the AI wants to save. It waits for the person. Row in `flow_proposals` |
| Reach-out | A message the coach sends first. Row in `coach_outreach` |
| Job | Work the coach does in the background. Row in `harness_runs`, with steps in `harness_steps` |
| Later | Unfinished tasks from past days, folded into one list. No overdue count |

## 3. Wave 0, the shared base (lead only)

Built by the lead after Amit's go, before any wave 1 branch. Every wave 1 branch starts from this one commit.

1. **Split shared files** with no change in behaviour, so that each area owns whole files.

   | From | To |
   |---|---|
   | Today part of `flow/Tasks.tsx` | `flow/Today.tsx` |
   | `Capture` in `flow/Tasks.tsx` | `flow/Capture.tsx` |
   | `Plan` and `BlockEditor` in `flow/Calendar.tsx` | `flow/Plan.tsx` |
   | `Memories` in `flow/Personal.tsx` | `flow/Memory.tsx` |
   | `Coach` in `flow/Personal.tsx` | `flow/Coach.tsx` |
   | `Reminders` and `Nags` in `flow/Personal.tsx`, `Notifications` in `flow/Settings.tsx` | `flow/Reach.tsx` |
   | The `switch` in `flow/App.tsx` | `flow/registry.tsx` |

2. **Open the coach chat and a new Jobs screen to approved testers.** Add `chat` and `jobs` to `flow/routes.ts`. Let the beta proxy pass the exact API paths in section 6 for an approved session. Every other path stays closed. `rooms`, `room`, `needsYou` and `aiKeys` are opened the same way in the wave 3 base.
3. **Add `flow_proposals`** and its operations (section 5), and the shared `ProposalCard`.
4. **Add one wake-up address**, `POST /api/flow/tick`. It checks a secret header (`TEMPO_CRON_SECRET`), then calls `reachTick(now)` and `jobsTick(now)`. On a test machine a small script calls it every minute. On a hosted site an InsForge schedule can do it; their shortest interval is one minute, and a failed run is not repeated, so a tick must be safe to run twice.
5. **Add the packages** the areas need: Milkdown (MIT) for pages and `web-push` (MPL-2.0) for notifications. Their notices go in `THIRD-PARTY-NOTICES.md`.
6. **Add an empty handler, SQL function, stylesheet, canned AI reply file and test file per area**, so that no two branches create the same file.
7. **Extend `scripts/tempo-walk.ts`** to load one step file per area from `scripts/walk/<area>.ts`.
8. **Prove the machine**: every check and the walk run on the boat machine, with one port and database per tree.

Frozen after wave 0: `flow/App.tsx`, `flow/registry.tsx`, `flow/routes.ts`, `flow/ui.tsx`, `flow/Zen.tsx`, `flow/Personal.tsx`, `flow/Settings.tsx`, `flow/flow.css`, `lib/insforge/flow/contract.ts`, `operations.ts`, `adapter.ts`, `proxy.ts`, `lib/surface.ts`, `app/api/flow/tick/`, `package.json`, `bun.lock`, `scripts/tempo-walk.ts`, everything under `.github/`, `convex/` and `apps/mobile/`.

## 4. Data and owners

Additive only. Each migration has an undo file. New tables use row security, no direct grants, and one function per area. Other areas read through the owner's operations and never write to a table they do not own.

| Table | Owner | Change |
|---|---|---|
| `tasks` | capture | `do_on date`, the day to do it, separate from `due_at` (DECISION) |
| `day_plans` | today | `mood smallint` 1 to 5, `mode text` (`normal`, `small`) |
| `calendar_events`, `time_blocks` | today | `time_blocks.buffer_minutes`, `first_step` |
| `notes`, `note_blocks`, `templates` | pages | new `note_links(from_note, to_note, heading)` for links and backlinks |
| `conversations`, `messages`, `sources`, `source_chunks` | coach | none known |
| `memories` | coach | `superseded_by`, `valid_from`, `valid_to`, `agent_handle`, `room_id` |
| `nags`, `notifications` | reach | none known |
| `outreach_settings` | reach | new: `user_id`, `timezone`, `morning_at`, `evening_at`, `quiet_from`, `quiet_to`, `max_per_day`, `browser_on`, `paused_until` |
| `coach_outreach` | reach | new: `id`, `user_id`, `kind` (`morning`, `start`, `evening`, `job`), `due_at`, `sent_at`, `body`, `target_id`, `state` (`waiting`, `sent`, `opened`, `snoozed`, `skipped`), `once_key` unique per person |
| `push_subscriptions` | reach | new: `id`, `user_id`, `endpoint`, `keys`, `created_at`, `deleted_at` |
| `harness_runs`, `harness_steps` | jobs | new, as in the 20 December TRD section 3.4 |
| `flow_proposals` | lead | new, section 5 |
| `habits`, `habit_check_ins`, `goals`, `flow_items` | nobody in wave 1 | exists, untouched |
| `rooms`, `room_*`, `ai_keys`, `connect_jobs`, `connect_skills` | nobody in wave 1. Wave 3: rooms, updates, keys | exists |

### Migration numbers

A branch uses only its own block. File name: `<number>_<area>-<words>.sql`. Undo: `insforge/undo/<area>_<words>.sql`.

| Block | Branch |
|---|---|
| `20261223100000` to `100900` | wave 0, lead |
| `20261223110000` to `110900` | today |
| `20261223120000` to `120900` | capture |
| `20261223130000` to `130900` | pages |
| `20261223140000` to `140900` | coach |
| `20261223150000` to `150900` | reach |
| `20261223160000` to `160900` | jobs |
| `20261224100000` to `160900`, same order | wave 2 |
| `20261224170000` to `170900` | access, wave 2 |
| `20261225100000` to `160900`: lead, then rooms, updates, keys, guide | wave 3 |
| `20261225170000` to `170900` | self, wave 3 |

## 5. The proposal, shared by every area

Anything the AI wants to save goes through this one path. This is what lets a brain dump, the coach and a room agent all put things on Today, in the calendar or in notes in the same way.

```ts
type ProposalKind = "task" | "event" | "block" | "page" | "memory";
type Proposal = {
  id: string;
  kind: ProposalKind;
  title: string;                     // what the card shows
  payload: Record<string, unknown>;  // exact fields for that kind, checked in SQL
  confidence: number;                // 0 to 1
  why: string | null;                // one short sentence
  from: { area: "coach" | "capture" | "jobs" | "rooms"; id: string | null };
  status: "pending" | "accepted" | "rejected" | "undone";
  createdAt: number;
  undoUntil: number | null;          // 5 minutes after accept
};
```

| Operation | Input | Output |
|---|---|---|
| `propose` | `{ items: { kind, title, payload, confidence, why }[] }`, 1 to 20, and `from` | `{ proposals: Proposal[] }` |
| `list` | `{ status?: "pending", from?: { area, id } }` | `{ proposals: Proposal[] }` |
| `accept` | `{ id, payload? }`. A changed payload is an edit | `{ proposal, savedId }` |
| `reject` | `{ id }` | `{ proposal }` |
| `undo` | `{ id }` | `{ proposal }`, or `expired` |

Rules:
- `accept` writes the real row and the proposal in one transaction. A second tap returns the same `savedId`.
- `propose` never writes a real row, whatever the confidence. **DECISION:** the AI always asks this weekend. HARD_RULES 6.3 also allows an automatic save with undo at 0.8 and above; that can be switched on later.
- An event always waits for a yes.

## 6. Server operations

One route per area: `POST /api/flow/<area>` with `{ op, ...input }`. Handler: `lib/server/ops/flow/<area>.ts`. SQL: `flow_<area>(u uuid, op text, a jsonb) returns jsonb`.
Errors: `{ error: FailureCode }` with the codes already in `contract.ts`. The server takes the owner from the session and never from the input.
Existing routes keep their shape: `/api/chat`, `/api/rooms`, `/api/sources/upload`, `/api/sources/link`, `/api/ai-keys`.

| Area | Operation | Input | Output |
|---|---|---|---|
| today | `open_day` | `{ date }` | `{ plan, tasks, later, events, blocks, load: { minutes, limit } }` |
| today | `suggest_day` | `{ date }` | `{ proposals }`: three main things, each with a time |
| today | `set_mood` | `{ date, mood }` | `{ plan }`. Mood 1 or 2 sets `small` mode |
| today | `start_fresh` | `{ date }` | `{ moved }`. Undates old tasks. Undo for 5 minutes |
| today | `range` | `{ from, to }`, 42 days at most | `{ events, blocks }` |
| today | `move` | `{ kind: "event" \| "block", id, version, startsAtMs, endsAtMs }` | `{ item }`, or `stale` |
| today | `block_from_task` | `{ taskId, date, startMinute, durationMinutes }` | `{ block }` |
| capture | `split` | `{ text }`, 1 to 20,000 characters | `{ proposals, later: string[] }` |
| capture | `break_down` | `{ taskId, level }`, level 1 to 5 | `{ steps: { text, minutesLow, minutesHigh }[], firstStep }` |
| pages | `open_daily` | `{ date }` | `{ note, created }`. One page per date, always |
| pages | `links` | `{ noteId }` | `{ out: NoteRef[], back: NoteRef[] }` |
| pages | `find` | `{ text, limit? }` | `{ notes: NoteRef[] }` |
| pages | `draft` | `{ ask, noteId? }` | `{ proposal }` with kind `page`: a new page, or a changed one with before and after |
| coach | `stuck` | `{ taskId?, text? }` | `{ firstStep, minutes, askNext }`. Two minutes or less |
| coach | `context` | `{ text }` | `{ memories, tasks, notes }`, each with its id |
| coach | `remember` | `{ content, replaces? }` | `{ memory }`. The old one keeps its history |
| reach | `settings` | `{ change? }` | `{ settings }` |
| reach | `inbox` | `{ }` | `{ items }`, newest first |
| reach | `answer` | `{ id, action: "open" \| "snooze" \| "skip", minutes? }` | `{ item }` |
| reach | `subscribe`, `unsubscribe` | the browser's push details | `{ on }` |
| jobs | `start` | `{ goal, doneWhen? }` | `{ run }` with a plan of 1 to 5 steps, waiting for a yes |
| jobs | `approve`, `stop`, `resume` | `{ id, version }` | `{ run }` |
| jobs | `list`, `get` | `{ id? }` | `{ runs }` or `{ run, steps }` |

`NoteRef = { id, title, pageType, date }`. Times are milliseconds. Dates are `YYYY-MM-DD` in the person's time zone.

**How the coach speaks first (DECISION, for Amit to correct)**

- Three moments: morning plan, "time to start", evening wrap-up. Also when a job is done or needs a yes.
- It arrives inside the app and as a browser notification, on a computer or a phone. No email. On iPhone, browser notifications need the site saved to the home screen first.
- It uses the person's own words from `nags`, or sounds like a friend. Never "Reminder:" and never guilt.
- At most five in a day. After two in a row are skipped, it sends half as many until the person answers one. Quiet at night. One tap pauses it for the day.
- `once_key` makes sure one moment never sends twice, even if the tick runs twice.

**How a job runs (DECISION)**

- The engine for this weekend is the small one already designed in the 20 December TRD, section 7: plan, yes, steps, check, merge, with every step saved. It needs no extra server.
- DeerFlow stays the plan for later. It needs its own server, and keeping testers apart in it has not been tested.
- A job may read the person's Tempo data. Everything it wants to save becomes a proposal.

## 7. Branches and the files each may touch

No file appears twice inside one wave. Paths are under `apps/web/` unless they start with another folder.

### Wave 1, the first night

| Branch | Goals | Builder | Reviewer | May touch |
|---|---|---|---|---|
| `wave1/tempo-today` | 2, 5 | Astra | Opus | `components/flow/Today.tsx`, `components/flow/Plan.tsx`, `components/flow/Calendar.tsx` |
| `wave1/tempo-capture` | 1 | Opus | Astra | `components/flow/Tasks.tsx`, `components/flow/Capture.tsx` |
| `wave1/tempo-pages` | 6 | Astra | Opus | `components/flow/Pages.tsx`, `components/flow/editor/**`, `lib/insforge/flow/markdown.ts` |
| `wave1/tempo-coach` | 4, 7 | Opus | Astra | `components/flow/Coach.tsx`, `components/flow/Memory.tsx`, `components/chat/**`, `lib/server/ops/chat.ts`, `lib/ai/**` except other areas' canned replies |
| `wave1/tempo-reach` | 3 | Opus | Astra | `components/flow/Reach.tsx`, `lib/reach/**`, `public/sw.js` |
| `wave1/tempo-jobs` | 8 | Astra | Opus | `components/flow/Jobs.tsx`, `lib/harness/**` |

### Wave 2, Thursday

Fixes from wave 1 first, in the same areas and files. Then depth in this order: the coach can use every area's proposals from one chat, search across everything, connected calendar through Executor (read only), phone polish.

**`wave2/tempo-access` (AMIT, 24 December), goals 13 and 14.** Builder Opus, reviewer Astra. It starts in the first free slot after the wave 1 fixes, and before other wave 2 depth.
It may touch: `app/sign-up/**`, `app/sign-in/**`, `components/auth/**`, `components/flow/Access.tsx` (new), `lib/access/**` (new), `lib/insforge/beta-admission.ts`, `lib/ai/budget.ts`, and its own area files (area name `access`). The lead opens what it needs in the frozen `proxy.ts`, `lib/surface.ts`, `flow/routes.ts` and `flow/registry.tsx` first, in one commit.

What exists already: a waiting list form on the landing page, sign-in with an emailed code, new accounts that start as `pending`, an approvals screen for the admin, and a pre-approved list in the setting `BETA_ALLOWLIST_EMAILS`.

- **Open sign-up (AMIT):** anyone can sign up. A new person goes on the waiting list, and Amit approves by hand. An email that is already pre-approved gets in at once.
  - The sign-up page works on the regular site address, with the emailed code. A person who waits sees one calm screen that says so, and nothing else in the app or the API answers them.
  - DECISION: one admin screen shows both lists together, the landing-page emails and the new accounts, newest first, with Approve and Decline. Approving an email that has no account yet makes it pre-approved.
  - DECISION: the pre-approved list moves into the database, so Amit can add an email on that screen. The old setting keeps working. Only a verified email counts. A declined account stays out, even if its email is on the list.
  - Limits on sign-up attempts for each address and each email. The page never says whether an email is known.
- **Agent test account (AMIT):** an account that an outside agent such as Cursor can drive, with an email and a password, at most $5 a day, and an alert to Amit each time it is opened.
  - The limit belongs to the account and is checked on the server before each model call, on top of the site's own daily limit. Two calls at the same moment cannot pass it together.
  - DECISION: password sign-in exists only for accounts marked as agent accounts. Everyone else keeps the emailed code. Amit types the password himself on the admin screen. It is never shown again, logged or put in a file or test. He can change it, sign the account out everywhere, or switch the account off.
  - DECISION: it is not an admin. It cannot approve people, see other accounts, pay, add keys or connect real apps. It has made-up data only, with a button that resets it.
  - Alert at each sign-in, and when it is used again after 30 minutes of quiet: a browser notification and a line in Tempo, with the time, the device and today's spend. Email too if the site can send one: UNKNOWN, the builder checks.
  - The admin screen lists its visits and what each one spent.

### Wave 3, Friday and Saturday

| Branch | Goals | Builder | Reviewer | May touch |
|---|---|---|---|---|
| `wave3/tempo-rooms` | 9 | Astra | Opus | `components/rooms/**`, `lib/rooms/**`, `lib/server/ops/room*.ts`, `lib/server/ops/room-adapters/**` |
| `wave3/tempo-updates` | 10 | Opus | Astra | `components/flow/AgentMap.tsx`, `lib/updates/**` |
| `wave3/tempo-keys` | 11 | Opus | Astra | `components/flow/AiKeys.tsx`, `lib/ai/byok.ts`, `lib/server/ops/ai-keys.ts` |
| `wave3/tempo-guide` | 12 | Astra | Opus | `components/flow/Guide.tsx`, `components/guide/**`, `lib/guide/**` |
| `wave3/tempo-self` | 16 | Opus | Astra | `components/flow/Memory.tsx`, `components/flow/Skills.tsx`, `lib/self/**`, `lib/server/ops/flow/self.ts`. One separate commit first for the two shared places: the context step in `lib/server/ops/chat.ts` and one button on Today. Starts when coach M1 and today are merged |

The other two trees go to fixes and to the look: depth, calm motion, phone.

- **Rooms:** an agent sees only the rooms it is in. Each one has a role, instructions and its own allowed apps, with reading and writing kept apart. The card shows the exact change before a yes.
- **Progress updates:** when it starts, every 15 minutes while it works, when it needs a yes, and when it is done. One or two plain sentences. The person can change how often. One screen shows who is doing what.
- **Bring your own key:** much of this is built but testers cannot reach it. Open it, test it with a second account, and show on each answer whose key was used.
  - AMIT, 24 December: it should work like [Ideavo](https://ideavo.ai/), his reference. One Settings page, "AI providers": a plain list with a logo and a name, and a row that opens to show the ways to connect it. Connected rows go to the top and say so. Test, replace and remove are on the row. Our own look and words, nothing copied.
  - Way 1, an API key, for every provider in the list. Keep the ones we have and add the coding-plan providers whose documents allow a key in other apps: xAI, OpenCode Go, Kimi, MiniMax, Z.ai, Meta, Ollama Cloud. The builder checks each base address in that provider's own documents, and leaves out any it cannot confirm. OpenRouter stays out.
  - Way 2, a subscription sign-in, only where the provider offers it to other apps. A row shows this way only when it works.

    | Provider | What their own documents say (read 24 December) | This weekend |
    |---|---|---|
    | OpenAI, ChatGPT plan | "Sign in with ChatGPT" can share a person's plan. It is documented for open-source and locally hosted apps. A paid or remotely hosted app must send an interest form first | Not in the app until OpenAI says yes. Amit sends the form |
    | xAI, Grok plan | Several other apps offer it. UNKNOWN: xAI's own rule for a hosted app like ours | Builder looks for xAI's own page. No page, no button |
    | Anthropic, Claude plan | An app may not offer a Claude login, hold a Claude token, or send requests through a person's plan | Never inside Tempo. Anthropic API key only |
  - **Claude plan, the allowed way (AMIT's idea):** the person has their own cloud computer with the real, unmodified Claude Code program on it, and signs in there, inside that program, themselves. Tempo hands it jobs and reads the results. Tempo never sees, stores or passes on the sign-in. This needs Anthropic's commercial terms for a product that preinstalls Claude Code, and one computer for each person. LATER, after Monday, with goal 15.
- **The guide:** an original character of our own, animated, that speaks and also shows its words. The person picks what to share and sees a clear marker while sharing. It says one small step, looks again, and says the next. Pictures of the screen are read in memory and never saved. It cannot click or type. It works on a computer first: phone browsers cannot share their screen, so on a phone the person can send a picture instead. Voice starts with the browser's own voice and push to talk. `three` and `@pixiv/three-vrm` (MIT) may be used after the lead reads their licence files. The character model must be our own or openly licensed.

Every branch also owns, for its own area name only: `lib/server/ops/flow/<area>.ts`, `lib/ai/fakes/<area>.ts`, `components/flow/areas/<area>.css`, `tests/unit/wave-<area>.test.tsx`, `scripts/walk/<area>.ts`, its migration block, its undo files, and `docs/specs/tempo-wave/<area>.md` for its results.

No new dependency without the lead.

## 8. Shared parts and look

- Use `Button`, `To`, `Field`, `Area`, `Select`, `Empty` and `Missing` from `flow/ui.tsx`. Use the `--tp-*` colours, fonts, spacing and shadows that exist. No raw colours.
- One new shared part in wave 0: `ProposalCard`, with Accept, Edit, Reject and Undo.
- Ink and paper look, the metronome mark, small seal-red and sakura accents. No motion repeats in a regular rhythm. Reduced motion turns movement off.
- English only. Short plain sentences. No shame words and no overdue counts.
- Widths: 390 and 1280. Nothing cut off, nothing scrolls sideways, keyboard focus is visible.
- State is shown in words, not only in colour.

### Motion references (AMIT, 24 December)

[Open UI, 21ar/open-ui](https://github.com/21ar/open-ui) is a gallery of about 2,400 recorded interactions from real apps, each with a short guide at `guides/references/<code>/DESIGN.md`. It is not a component library, and it has no licence file. So: look, learn how the movement works, and build our own. Copy no code, image, video, icon, mascot, text or layout from it, add no package, and commit no file from it. Fetch single guides, never the whole repo: the recordings are very large.

The polish trees use these, two for each screen at most:

| Tempo screen | Reference codes | What to learn |
|---|---|---|
| Today and Calendar, moving a block | 1847992053 (Amie), 1926076783 (Things 3) | One thing stays in place while the rest moves. Letting go outside cancels |
| How are you feeling? | 1423619683 (How We Feel) | Choosing a feeling can feel gentle. Keep our five steps, with words |
| Accepting something big | 1590015945 (Opal, hold to commit) | A held press for what is hard to undo. Always with a normal button too |
| When the coach may speak | 1414418684 (LookUp, time picker) | Setting times by hand on one line |
| How hard it thinks | 1226705455 (ChatGPT, slider) | One control, three clear stops |
| The guide, goal 12 | 1641945550 (Bevel), 1779835124 (ChatGPT) | A character that reacts and then rests. Ours is our own drawing |
| Voice, listening | 1334528278 (ChatGPT) | Listening, thinking and speaking look different |
| First five minutes | 1337030421 (Tiimo) | One idea on each screen |

The rules above win over any reference: calm ink and paper, nothing that repeats in a regular rhythm, no confetti, streaks or reward sounds, a keyboard way for every gesture, and no movement when reduced motion is on.

### The craft pass (AMIT, 24 December)

**AMIT:** take the screens from Notion and others on Mobbin, keep the right architecture, and make it look less "AI vibe coded". Once the features are built, put texture, layers and shadows on top. [Thymer](https://thymer.com/docs/) is very close to what he wants.

**DECISION, what "take the screens" means:** we learn how a screen is arranged and how it behaves, and build it with our own parts, words, colours and drawings. We copy no code, text, logo, icon, picture, mascot or brand colour. Mobbin pictures are never saved in this repo.

**Why it looks machine-made now** (seen on the test link, 24 December): every section is the same outlined box; boxes sit inside boxes, up to four deep in Chat; one narrow column holds everything while half the screen is empty; the small grey text is in a code font; the menu is a list of words with no icons and no grouping; three radio buttons and a model list push Send far below the message; dates look like `2026-12-24 11:55`.

**Step 1, arrangement.** Branch `wave4/tempo-craft-base`: the shell and the shared parts only.

| Screen | Learn from | What Tempo does |
|---|---|---|
| Shell, 1280 | Notion ([page and side chat](https://mobbin.com/screens/fa353249-a50d-499c-9c72-ffc28f1bd0f0)) | Menu, page, and the coach in a panel that opens beside the page and closes. Menu rows are lower, have an icon, and sit in groups. The menu can fold |
| Side by side | Thymer, panels and peek | Any page opens beside the one you are on. On a phone, one at a time |
| Today, 1280 | Amie ([list and calendar](https://mobbin.com/screens/0352d620-9a82-4c67-aaa0-4ac09eed18af)) | Three main things on the left, the day as a timeline on the right, with a line for now |
| Today, 390 | Tiimo ([today](https://mobbin.com/screens/ba0d1fd1-f9dd-4d60-8ad2-5b475604091a)), Structured ([timeline](https://mobbin.com/screens/5e644756-2f41-4b88-90c2-2c4aab56667b)) | Morning, afternoon, evening. The length of a block shows how long it takes |
| Tasks | Todoist ([today](https://mobbin.com/screens/8514ba3e-5372-4b61-ab79-e11ef6ea7121)) | Plain rows with thin lines, no box for each row. Details appear when needed |
| Chat | Notion ([chat](https://mobbin.com/screens/fe636b00-83ba-4864-82ed-02cfb03d40fc)) | One line to write in, at the bottom, always in view. The model and how hard it thinks sit in one small menu inside it |
| Pages | Notion ([page](https://mobbin.com/screens/f496e09a-815b-4c2e-9253-3db3b53db191)), Thymer | Text on the sheet itself, no box around it. Handles show on hover and on focus. The coach's change is marked in the text, with keep and undo |

**From Thymer, how it works, in this order. Only what is missing:**
1. A task lives on the page where it was written and also shows on its day. A tick in one place is a tick in both.
2. The deadline and the day you plan to do it are two different things. Tempo has both (`due_at`, `do_on`): say them in different words.
3. Nothing moves to tomorrow by itself. The evening wrap-up offers each open task: tomorrow, later, or let it go.
4. One key opens a box that goes anywhere and makes anything.
5. Focus mode: one page, everything else hidden.

**Step 2, material.** On top of step 1, after the wave 3 merge. Tokens first (`--tp-*`), then screens.

- **Paper:** a very fine grain on the desk and a lighter one on the sheet. Our own, made in code, one small file. It never sits under small text strongly enough to lower contrast, and it does not move.
- **Layers, four and no more:** desk, sheet, card, and what floats (menus, dialogs, a dragged block). Each has its own tone, edge and shadow. A card never sits inside a card.
- **Light:** one light, from above left. Every shadow is two parts: a tight one where it touches and a soft one further out, in warm ink and not grey. A dragged block lifts, and its shadow grows.
- **Edges:** a thin light line on the top edge and a thin dark one below, instead of the same grey outline everywhere. Most sections lose their box: a heading, space and a thin line do the job.
- **Ink:** the seal-red mark, the metronome and brush lines are drawn by hand in SVG. A finished task gets one ink stroke, once.
- **Type:** headings in the serif, everything else in the sans. The code font only for code and shortcuts. Dates in words: "today 11:55", "by Friday".
- **Corners:** small on rows, medium on cards, large on sheets. Not one size for all.
- **Dark:** the same four layers. Higher means lighter, not only a shadow.

**The drawing (AMIT, 24 December, 16:24: "do what I did in OmniAgent for the polishing").** [look/tempo.html](look/tempo.html), opened with `?s=today`, `page`, `phone-today`, `phone-coach`, `calendar`, `month`, `habits` or `project`, and `&t=dark`. Computer screens at 1366 by 768, phone at 390 by 844. It shows step 1 and step 2 together. It is a drawing, not code to paste: build it with the app's own parts and tokens. State: **APPROVED by Amit, 24 December, 16:31.** `wave4/tempo-craft-base` starts when `wave3/tempo-base` is merged.

What the drawing decides:

1. One thing to do on each screen. It has the only filled button near the top. Everything else is quiet.
2. The coach speaks first, at the top of Today, in the serif, in one or two sentences, with a reason.
3. The three things are rows with thin lines. Only the first one opens, and shows one small step with Start and "I'm stuck".
4. The day is a wooden rule with quarter-hour marks. The red metronome weight on it is "now". The length of a block is its time. Free time is drawn on purpose, with a dashed edge. A block's words are never covered by the line.
5. Boxes and strokes look drawn by hand. A finished task gets one ink stroke. Nothing moves by itself, and nothing repeats in a rhythm.
6. The menu shows six places, then agent rooms, what needs a yes, and "More". Nothing is removed: the rest is under More and in Find.
7. One message box everywhere, in the same shape: text on top, one row under it with add, how hard it thinks, microphone, send. Provider and model names stay in Settings. An answer that used the person's own key says so in its small line.
8. The coach's answer is plain text on the sheet. Only the person's own message has a soft background. One small line says what the answer used.
9. A change by the coach is marked in the page, with Keep and Undo beside it.
10. Something that is not connected says "Not on yet" before it is pressed.
11. Chat titles are a few whole words and can be renamed. Body text is 17 pixels, small text 15, never under 13 in the menu bar of a phone.

**DONE when**
- Contrast is at least 4.5 to 1 for text, measured with the texture on. Focus is visible on every layer.
- No card inside a card on Today, Tasks, Chat, Pages, Jobs. The walk counts it.
- At 1280 x 900, Today shows the three things and the timeline without scrolling, and Chat shows the message box. At 390 nothing scrolls sideways.
- Today loads no slower: at most 40 KB more in total. No texture on a layer that scrolls repaints it.
- Every earlier walk step still passes. No feature is lost, renamed or hidden.
- Before and after pictures of those five screens, both widths, light and dark, are in the report. **The other model reviews them, then the supervising chat looks, then Amit decides.**

## 8b. One set of parts, and three screens that need more (AMIT, 24 December, 18:22)

His words: "The screens are still blocking and HTML ... they look like they were coded in HTML. The chat function isn't there. There needs to be multiple variants of the calendar. Project habits. Again, look at habitify and other things for that ... So that they look clean, incorporate this repo for all of the components and the blocks. https://ui.shadcn.com/"

**What is wrong (read in the code):** docs/UI-BRIEF.md locks shadcn on Tailwind v4, but `components/ui` holds five parts and `components/flow` uses its own buttons, fields and boxes with 1,570 lines of `flow.css`. That is why it looks like plain HTML.

**Rule from now on: every control on every Workspace screen is a shadcn part, in our look.**

1. `wave4/tempo-craft-base` comes first and starts with this. Add the parts with the official command (`shadcn add`, look first with `--dry-run`), into `apps/web/components/ui`. MIT: name it in THIRD-PARTY-NOTICES. One primitive base for the whole app: Radix, which is already there. Check that the command writes Radix versions before the first one is added.
2. Parts: button, button-group, input, input-group, textarea, field, label, select, combobox, checkbox, switch, slider, toggle-group, tabs, dialog, alert-dialog, sheet, drawer, popover, dropdown-menu, context-menu, command, tooltip, card, item, badge, separator, progress, chart, calendar, date-picker, table, scroll-area, resizable, sidebar, skeleton, empty, toast, avatar, kbd, message, message-scroller, bubble, attachment, questionnaire. Only what a screen uses is shipped.
3. Blocks: the sidebar blocks for the menu, the sign-in blocks for sign-in and the waiting screen, the dashboard block's arrangement for Progress.
4. The look stays ours: the parts read our tokens (paper, ink, layers, serif headings). A part that still looks like the shadcn default is not finished.
5. `components/flow/ui.tsx` keeps its names and draws the new parts inside, so all screens change at once. Native `<select>`, bare `<input>`, "Nothing here yet." and headings in the code font go. An empty screen says one useful sentence and offers one button.
6. The walk checks: no native select, no control without a shadcn part, contrast, focus, 390 without sideways scrolling. Every old step still passes.

| Branch | Goal | Builder | Reviewer | May touch | Migrations |
|---|---|---|---|---|---|
| `wave4/tempo-calendar` | 17 | Astra | Opus | `components/flow/Calendar.tsx`, `components/calendar/**`, `lib/calendar/**` | none |
| `wave4/tempo-habits` | 18 | Opus | Astra | `components/flow/Life.tsx` (habits only), `components/habits/**`, `lib/habits/**` | `20261226100000` to `100900` |
| `wave4/tempo-projects` | 19 | Cursor | Opus | the project screens in `components/flow/Tasks.tsx`, moved out in a first commit to `components/projects/**` | `20261226110000` to `110900` |

They start on `wave4/tempo-craft-base` once it has passed review.

- **17 Calendar.** Views: Day, 3 days, Week, Month, List. The phone starts on Day and has 3 days, Month and List. The last view is remembered. FullCalendar's standard plugins, as docs/TRD.md already chose: version 7 installs as shadcn parts (`@fullcalendar/monarch-event-calendar` or another flavour, https://fullcalendar.io/docs/shadcn), MIT. Never its premium plugins. Drag to move, pull to make longer, click an empty place to add. "Not planned yet" beside it: drag a task onto a day, or "Find a place for one". Free time is drawn. The day view keeps our wooden rule. DONE: in each view a block is moved, the page reloaded, and it is still there; two tabs give the clear message; the same block shows in all five.
- **18 Habits.** Learned from Habitify ([today](https://mobbin.com/screens/fc8ed47d-b30e-41fc-9e97-1653d9722015)): groups by time of day, an amount to reach (times, minutes, glasses), and one button that fits the habit: plus one, start, did it. Views: Today, Week, Progress. Ours: no streak that breaks and no red. "23 of the last 32 days" and "nothing starts again from zero". "Keep only one" on a hard day, and the small day shows at most one habit. A habit can be put after something in the day. New columns only: amount, unit, part of the day, days a week. DONE: 2 of 4 glasses, reload, still 2; a second person reads nothing; old habits still work.
- **19 Projects.** Learned from Asana ([list and task](https://mobbin.com/screens/4cd7914d-de14-4bd5-8f49-7867c19d2c2a)) and Thymer. A list of projects, and "Resting" for the ones on hold. Views of one project: Next step, List, Board, Dates. The next small step is always at the top, with Start and "I'm stuck". Four columns: To do, Doing now, Waiting for, Done. Progress on the wooden bar. DONE: a card dragged to Doing now shows the same on Today and in Tasks after a reload.
- **Chat** is built and on the test link. It is in the menu under Coach. The craft pass joins Coach and Chat into one place called Coach, with the shadcn message parts and OpenUI for what the coach makes.

## 9. Test accounts

All local, all invented, on a throwaway database.

| Account | Use |
|---|---|
| `a-<run>@example.invalid` | Approved. Does the walk |
| `b-<run>@example.invalid` | Approved. Must never see A's data |
| `pending-<run>@example.invalid` | Not approved. Must stay out |
| `admin-<run>@example.invalid` | Approves accounts |

The sign-in code comes from the local fake mail. In tests, AI answers come from `AI_PROVIDER=fake`. A missing key is listed by name in the wave report.

## 10. What proves each goal

A builder never marks its own work as passed. **PASS** means a tester signed in, did it on the screen, and the saved row was read back from the database.

| Goal | Check at both widths |
|---|---|
| Access | An approved tester opens the coach and Jobs from the menu. A pending account cannot |
| 1 Empty their head | A messy text with three projects gives cards. Nothing is saved before Accept. One Accept puts a task on Today |
| 2 A day that fits | Tempo suggests three things with times. Drag one to a new time, reload, and it is still there. Two tabs moving one block: the second gets a clear message |
| 3 Coach speaks first | Set the clock to the morning, the start of a block and the evening: one message each, never two. Skip two and it slows down. Pause stops it |
| 4 Stuck | Say "I'm stuck" on a task: one step of two minutes or less, then "done" offers the next |
| 5 Bad day | Mood 1 shows three small things. Mood 4 brings the rest back. A task from three days ago shows only under Later |
| 6 Pages | Drag a block, tick a checklist, link page A to page B, reload: all kept, and B lists A. The saved text is Markdown. The coach changes a page: before and after are shown first |
| 7 Remembered | Tell it a fact, start a new chat, and it uses it. Correct the fact, and it uses the new one. Forget it, and it is gone from answers |
| 8 Jobs | Give a job, approve the plan, close the tab, come back: it went on. Stop and resume keeps finished steps. Its result waits for a yes |
| 9 Rooms | Two agents in one room. Mention one, and only that one answers. An agent outside the room sees nothing |
| 10 Updates | A working agent posts at the start, on time, and at the end, without being asked |
| 11 Own key | Add, test and remove a key. It is never shown again. The answer says it was used |
| 12 The guide | Share a test window with a made-up form. It names what is on the screen and gives one correct step. Change the window, and the next step changes too. Stop sharing, and it sees nothing. No picture is found in the database or on disk |
| 13 Open sign-up | A stranger signs up, sees the waiting screen, and every app screen and API refuses them. The admin approves, and they get in. A pre-approved email gets in at once. A declined one never does |
| 14 Agent account | Sign in with email and password. One alert arrives. With the limit set to $0.01, the next model call is refused, also when two arrive together. It cannot open the admin screen. A normal account cannot use a password. Switched off, it is out at once |
| Together | Brain dump, accept, see it on Today, get the nudge, say "I'm stuck", finish, evening wrap-up mentions it |
| Privacy | Account B sees none of the above through the screen or the API |

After each merge the lead runs install, lint, typecheck, tests, scans, build, every migration and its undo on a real local Postgres, then the walk, and looks at the screenshots. Each failure becomes work in the next loop.

## 11. OpenMan, the reference for agent work (AMIT, 24 December)

[OpenMan](https://github.com/nickvasilescu/openman) is an open-source agent workspace, MIT licence, version 0.1. Its names and logos are trademarks and stay out. It runs on Orgo computers, bills through Orgo and offers no own-key choice, so Tempo takes the ideas, not the base. Any copied code needs the lead's yes and its notice in `THIRD-PARTY-NOTICES.md`.

| OpenMan has | In Tempo |
|---|---|
| Tasks that plan, run and ask first, with follow-ups | Goal 8, jobs |
| Projects with shared instructions and files | Goal 9, rooms with one brief. Files in a brief: wave 3 if time allows |
| Automations on a schedule or a trigger | NEXT: "do this every morning", built on the jobs tick. First new branch after goals 9 to 14 |
| Skills from a library | NEXT |
| Connectors to apps, and custom MCP | NEXT, through Executor. The calendar comes first, read only |
| Slides, documents, charts | NEXT: a job can hand back a page. Slides later |
| Its own cloud computer with a live screen and take-over | LATER, goal 15 |
| Meeting notes, agent email and phone, building websites, public API | LATER |

**Goal 15 (LATER):** a cloud computer for each person, where agents work and the person can watch and take over. It costs money for each person, so it needs Amit's yes on a provider and a price.

## 11b. Goal 16: it works for its owner (AMIT, 24 December, 16:31)

His words: "could I use it out of the box once I import all of my memories and [Amit-isms] and skills to plan out my day and orchestrate agents? Needs to do at least one of those jobs. Then we would know it's ready as a prototype and a closed beta for approved users."

**This is the gate for the closed beta.** Half A or half B must pass. We build A first and aim for both.

What the code does on 24 December (read, not run): the import screen takes one pasted memory per line, 2,000 characters each. The skills screen takes `.md` and `.zip` and stores them. **"Suggest my day" is SQL only and reads no memories. The coach never opens an imported skill.** So importing changes nothing yet.

`wave3/tempo-self` makes this true:

1. **Bring yourself in.** One screen, three boxes: memories, my words and rules, skills. Paste, or drop files (`.md`, `.txt`, `.zip`). An export with headings, bullets and dates is split into single facts. The person sees the list, unticks what they do not want, and saves. A wrong import can be undone in one press.
2. **My words.** Short pairs, such as a word the person uses and what it means, and rules about how to talk to them. The coach always gets these. At most 4,000 characters, and the screen says when it is full.
3. **The day plan reads them.** "Plan my day with me" gives the coach today's tasks, the calendar, the mood, the memories that fit and at most two skills that fit. It answers with the normal day card. Nothing is saved before Accept. One small line says which memories and skills it used, and each can be opened.
4. **A skill is advice, never permission.** Imported text cannot give a tool, skip a yes, change a limit or run code. The review tries a skill that asks for exactly that.
5. If the model does not answer, "Suggest my day" works as before.

| Half | Passes when, on the test link, signed in, with the real model |
|---|---|
| A. Plan the day | A person with 200 memories, 30 word pairs and 20 skills imports them in under five minutes. They write a messy morning text and ask for a plan. The card fits the free time, follows at least three imported facts that a plan without them breaks, and uses their words correctly. Accept, reload, it is still there |
| B. Direct agents | One goal goes to two agents with different roles. The person sees who does what, gets an update without asking, says yes to one step, stops one agent, and gets one joined result. Uses jobs, rooms and updates. Their own outside agents through Executor come after this |

- Builders and reviewers use an invented person. **Amit's own memories, words and skills never go into the repo, a test, a log, a report or an agent's prompt.** He imports them himself.
- The last try is Amit's own, with his own import. Only he can mark goal 16 as passed.

## 12. After the web app works (AMIT, 24 December)

In this order. Each stage starts when the one before it passes on the test link.

**Benchmark.** [tempo-benchmark.md](tempo-benchmark.md): Thymer, then Notion.

**Chat and artifacts.** The web app already renders blocks with OpenUI (`@openuidev/react-lang`, MIT). AMIT wants it polished the way OmniAgent's chat was:
- One message box with one row of controls. At 1366 x 768 it is at most 150 pixels high when empty. It stays in view.
- The answer is plain text on the page, not in a card. Only the person's own message has a soft background. One reading column.
- Three blocks work and look right in the chat first: checklist, plan for the day, table. Then a small chart and a form. A broken block shows as plain text. No raw HTML.
- A larger result, such as a page or a job's draft, opens beside the chat, and can be saved, changed and undone.
- `@openuidev/react-ui` has ready chat layouts and parts, MIT. The lead reads its licence file and tries it in one branch. It comes in only if it can wear our own look and passes the keyboard and screen reader checks.
- Other open libraries: MIT, Apache 2.0, BSD or ISC only, with a line in `THIRD-PARTY-NOTICES.md`.

**Stage A, the phone app.** The web app is already React 19 on Next.js, written in TypeScript. Nothing is rewritten. `apps/mobile` is an Expo app that still talks to the old Convex backend. **AMIT opens `apps/mobile` for this stage.** Until the stage starts it stays off limits.
- First branch: sign-in with InsForge, Today, brain dump, coach chat, settings. Logic shared through `packages/core`. Screens are native, not a web page in a frame.
- Settings are the same list on web and phone: name, times, quiet hours, what the coach remembers, AI providers, export, delete my account.
- Proof: a development build runs, signs in to a local backend, and a task made on the phone shows on the web. No store build and no paid build service without his yes.

**Stage B, host it yourself.** Starts as soon as stage A works.

- **Why this stage matters for our own site too:** InsForge has announced that its hosted service closes on 31 March 2027 (read 24 December in a public copy of its email; its backend stays open source). So the steps for hosting it yourself must also be able to move tempoflow.dev: database, sign-in, files and jobs, with a tested copy and a way back. Nothing moves without Amit's yes.
- One command starts all of it on an own server: Tempo's web app (it already builds as a standalone server), InsForge with Postgres, and the clock that runs jobs and messages. Same migrations as the hosted app.
- Then a Railway template and a Hostinger guide. InsForge has a template for Railway and an install page on Hostinger. Use those, do not make our own backend image.
- All secrets are made at install and never shipped. The first person to sign up is the owner. Sign-up is then closed until the owner opens it. No waiting list. Nothing calls home.
- Proof: a clean machine, only the guide, a stranger's steps, under 30 minutes. Sign in, make a task, restart everything, the task is still there. Back up and restore works.
- **Claude Code on the person's own server:** they install the real, unmodified program and sign in inside it, themselves. Tempo hands it jobs through the program and reads the results. Tempo never asks for, sees or stores that sign-in. This is only for someone's own server and their own use.
- **Licence: MIT (AMIT, 24 December), so that more people install it.** Every dependency must allow that. No GPL or AGPL code. `apps/mobile` started from someone else's template, so MIT does not cover it and it will be replaced (AMIT, 24 December). Stage A starts a new app in a new folder from Expo's own MIT starter. Nothing is copied from `apps/mobile`.

## 13. Later

Habits and routines, tone check and rewrite, reminders with more personality, Notion-style databases and tables, DeerFlow as the job engine.

## 14. Not this weekend

Payments, live two-way voice calls, study tools, the guide controlling a computer, deploys, store builds, `apps/mobile` before stage A, changes to `convex/`, new Hebrew screens, phone calls on the person's behalf. Pages have blocks, checklists and links, and no databases yet (DECISION).

## 15. Open for Amit

0. ANSWERED 24 December: the licence is MIT.
1. ANSWERED 24 December: testers open the regular Tempo site. Sign-up is open to anyone, through the waiting list. Putting it live still needs his yes, once it has passed.
1. ANSWERED 24 December: the agent features he meant are OpenMan's, section 11.
1. Which one of the NEXT rows in section 11 comes first.
2. Any DECISION line above that is wrong.
