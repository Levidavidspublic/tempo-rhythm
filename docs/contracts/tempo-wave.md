# Tempo wave contract

> **Status: DRAFT 1, 23 December 2026. Not agreed. No builder may start from this version.**
> The owner's interview is open. Lines marked `[ASK]` wait for an answer. Lines marked `[PROPOSED]` are the lead's suggestion.
> The version that builders use will say **AGREED** here and name its commit.

Base: `t/2333-tempo-walk` at `21114116`. Wave branch: `proto/tempo-wave-20261223`.
Rule chain: `docs/HARD_RULES.md`, then this contract, then the area spec, then the PRD and TRD.
Only the lead edits this file. A builder that needs a change stops and asks the lead.

## 1. What the waves produce

One app. The planner comes first. The coach and the agent rooms work inside it.

Today there are two shells in the same build:

| Shell | Data | Who can reach it |
|---|---|---|
| Workspace, `apps/web/components/flow/**` | InsForge | Approved testers |
| Older routes, `apps/web/app/(tempo)/**` | Mostly Convex, plus the new chat, rooms, needs-you and AI-key screens | Only a paired older login. Testers get 404 |

**D1 [PROPOSED].** The Workspace is Tempo. Chat, rooms, needs-you and AI keys become Workspace screens. Nobody adds features to the older routes, and nobody deletes them.

## 2. Words with one meaning

| Word | Meaning |
|---|---|
| Task | Something to do. Row in `tasks`. May have a day (`due_at`) |
| Event | Something that happens at a time. Row in `calendar_events` |
| Block | Time set aside for a task, habit or break. Row in `time_blocks` |
| Page | A Markdown document. Row in `notes`. A daily note is a page with `page_type = 'daily'` and a date |
| Proposal | Something the AI wants to save. It waits for the person. Row in `flow_proposals` |
| Later | Unfinished tasks from past days, folded into one list. No overdue count |

## 3. Wave 0, the shared base (lead only)

Built by the lead after the owner's go, before any wave 1 branch. Every wave 1 branch starts from this one commit.

1. **Split shared files** with no change in behaviour, so that each area owns whole files.

   | From | To |
   |---|---|
   | Today part of `flow/Tasks.tsx` | `flow/Today.tsx` |
   | `Capture` in `flow/Tasks.tsx` | `flow/Capture.tsx` |
   | `Plan` and `BlockEditor` in `flow/Calendar.tsx` | `flow/Plan.tsx` |
   | `Memories` in `flow/Personal.tsx` | `flow/Memory.tsx` |
   | `Coach` in `flow/Personal.tsx` | `flow/Coach.tsx` |
   | The `switch` in `flow/App.tsx` | `flow/registry.tsx` |

2. **Open the new screens to approved testers.** Add `chat`, `rooms`, `room`, `needsYou` and `aiKeys` to `flow/routes.ts`. Let the beta proxy pass the exact API paths in section 6 for an approved session. Every other path stays closed.
3. **Add `flow_proposals`** and its operations (section 5).
4. **Add an empty handler, SQL function, stylesheet and test file per area**, so that no two branches create the same file.
5. **Extend `scripts/tempo-walk.ts`** to load one step file per area from `scripts/walk/<area>.ts`.

Frozen after wave 0: `flow/App.tsx`, `flow/registry.tsx`, `flow/routes.ts`, `flow/ui.tsx`, `flow/Zen.tsx`, `flow/flow.css`, `lib/insforge/flow/contract.ts`, `operations.ts`, `adapter.ts`, `proxy.ts`, `lib/surface.ts`, `package.json`, `bun.lock`, `scripts/tempo-walk.ts`, everything under `.github/`, `convex/` and `apps/mobile/`.

## 4. Data and owners

Additive only. Each migration has an undo file. New tables use row security, no direct grants, and one function per area. Other areas read through the owner's operations and never write to a table they do not own.

| Table | Owner | Change |
|---|---|---|
| `tasks` | tasks | `[ASK]` whether a task needs its own "do on this day" date as well as a due date |
| `day_plans` | today | `mood smallint` 1 to 5, `mode text` (`normal`, `small`) `[PROPOSED]` |
| `calendar_events`, `time_blocks` | calendar | `time_blocks.buffer_minutes`, `first_step` `[PROPOSED]` |
| `notes`, `note_blocks`, `templates` | notes | new `note_links(from_note, to_note, heading)` for links and backlinks `[PROPOSED]` |
| `conversations`, `messages`, `sources`, `source_chunks` | coach | none known |
| `memories` | coach | `superseded_by`, `valid_from`, `valid_to`, `agent_handle`, `room_id` |
| `rooms`, `room_*` | rooms | none known |
| `connect_jobs`, `connect_skills` | rooms | none known |
| `habits`, `habit_check_ins`, `goals`, `flow_items` | habits (wave 2) | `[ASK]` |
| `harness_runs`, `harness_steps` | helpers (wave 2) | new, as in the 20 December TRD section 3.4 |
| `flow_proposals` | lead | new, section 5 |

### Migration numbers

A branch uses only its own block. File name: `<number>_<area>-<words>.sql`. Undo: `insforge/undo/<area>_<words>.sql`.

| Block | Branch |
|---|---|
| `20261223100000` to `100900` | wave 0, lead |
| `20261223110000` to `110900` | today |
| `20261223120000` to `120900` | calendar |
| `20261223130000` to `130900` | notes |
| `20261223140000` to `140900` | tasks |
| `20261223150000` to `150900` | coach |
| `20261223160000` to `160900` | rooms |
| `20261224100000` to `160900`, same order | wave 2 |
| `20261225100000` to `160900`, same order | wave 3 |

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
  from: { area: "coach" | "capture" | "rooms" | "helpers"; id: string | null };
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
- `propose` never writes a real row, whatever the confidence. `[ASK]` HARD_RULES 6.3 allows an automatic save with undo at 0.8 and above. Asking every time is the safer default.
- An event always waits for a yes.

## 6. Server operations

One route per area: `POST /api/flow/<area>` with `{ op, ...input }`. Handler: `lib/server/ops/flow/<area>.ts`. SQL: `flow_<area>(u uuid, op text, a jsonb) returns jsonb`.
Errors: `{ error: FailureCode }` with the codes already in `contract.ts`. The server takes the owner from the session and never from the input.
Existing routes keep their shape: `/api/chat`, `/api/rooms`, `/api/sources/upload`, `/api/sources/link`, `/api/ai-keys`.

| Area | Operation | Input | Output |
|---|---|---|---|
| today | `open_day` | `{ date }` | `{ plan, tasks, later, events, blocks, load: { minutes, limit } }` |
| today | `set_mood` | `{ date, mood }` | `{ plan }` |
| today | `start_fresh` | `{ date }` | `{ moved }`. Undates old tasks. Undo for 5 minutes |
| calendar | `range` | `{ from, to }`, 42 days at most | `{ events, blocks }` |
| calendar | `move` | `{ kind: "event" \| "block", id, version, startsAtMs, endsAtMs }` | `{ item }`, or `stale` |
| calendar | `block_from_task` | `{ taskId, date, startMinute, durationMinutes }` | `{ block }` |
| notes | `open_daily` | `{ date }` | `{ note, created }`. One page per date, always |
| notes | `links` | `{ noteId }` | `{ out: NoteRef[], back: NoteRef[] }` |
| notes | `find` | `{ text, limit? }` | `{ notes: NoteRef[] }` |
| tasks | `split` | `{ text }`, 1 to 20,000 characters | `{ proposals, later: string[] }` |
| tasks | `break_down` | `{ taskId, level }`, level 1 to 5 | `{ steps: { text, minutesLow, minutesHigh }[], firstStep }` |
| coach | `context` | `{ text }` | `{ memories, tasks, notes }`, each with its id |
| coach | `remember` | `{ content, replaces? }` | `{ memory }`. The old one keeps its history |
| rooms | `write_back` | `{ roomId, taskId }` | `{ proposal }` with kind `memory` |

`NoteRef = { id, title, pageType, date }`. Times are milliseconds. Dates are `YYYY-MM-DD` in the person's time zone.

## 7. Wave 1 branches and the files each may touch

No file appears twice. Paths are under `apps/web/` unless they start with another folder.

| Branch | Builder | Reviewer | May touch |
|---|---|---|---|
| `wave1/tempo-today` | Opus | Astra | `components/flow/Today.tsx`, `components/flow/Plan.tsx` |
| `wave1/tempo-calendar` | Astra | Opus | `components/flow/Calendar.tsx` |
| `wave1/tempo-notes` | Astra | Opus | `components/flow/Pages.tsx`, `lib/insforge/flow/markdown.ts` |
| `wave1/tempo-brain-dump` | Opus | Astra | `components/flow/Tasks.tsx`, `components/flow/Capture.tsx` |
| `wave1/tempo-coach-memory` | Opus | Astra | `components/flow/Coach.tsx`, `components/flow/Memory.tsx`, `components/chat/**`, `lib/server/ops/chat.ts`, `lib/ai/**` |
| `wave1/tempo-rooms` | Astra | Opus | `components/rooms/**`, `lib/rooms/**`, `lib/server/ops/room*.ts`, `lib/server/ops/room-adapters/**` |

Every branch also owns, for its own area name only: `lib/server/ops/flow/<area>.ts`, `components/flow/areas/<area>.css`, `tests/unit/wave-<area>.test.tsx`, `scripts/walk/<area>.ts`, its migration block, its undo files, and `docs/specs/tempo-wave/<area>.md` for its results.

No new dependency without the lead. Area names: `today`, `calendar`, `notes`, `tasks`, `coach`, `rooms`.

## 8. Shared parts and look

- Use `Button`, `To`, `Field`, `Area`, `Select`, `Empty` and `Missing` from `flow/ui.tsx`. Use the `--tp-*` colours, fonts, spacing and shadows that exist. No raw colours.
- One new shared part in wave 0: `ProposalCard`, with Accept, Edit, Reject and Undo.
- Ink and paper look, the metronome mark, small seal-red and sakura accents. No motion repeats in a regular rhythm. Reduced motion turns movement off.
- English only. Short plain sentences. No shame words and no overdue counts.
- Widths: 390 and 1280. Nothing cut off, nothing scrolls sideways, keyboard focus is visible.
- State is shown in words, not only in colour.

## 9. Test accounts

All local, all invented, on a throwaway database.

| Account | Use |
|---|---|
| `a-<run>@example.invalid` | Approved. Does the walk |
| `b-<run>@example.invalid` | Approved. Must never see A's data |
| `pending-<run>@example.invalid` | Not approved. Must stay out |
| `admin-<run>@example.invalid` | Approves accounts |

The sign-in code comes from the local fake mail. AI answers come from `AI_PROVIDER=fake`. A missing key is listed by name in the wave report.

## 10. What proves each item

A builder never marks its own work as passed. **PASS** means a tester signed in, did it on the screen, and the saved row was read back from the database.

| Item | Check at both widths |
|---|---|
| Access | An approved tester opens chat, rooms, needs-you and AI keys from the menu. A pending account cannot |
| Today | An unfinished task from three days ago shows only under Later. Mood 1 shows three items, and mood 4 brings the rest back |
| Calendar | Drag a task onto a time, reload, and the block is there. Two tabs moving one block: the second gets a clear message |
| Notes | Open the daily note twice: one row. Link page A to page B: B lists A |
| Brain dump | A messy text with three projects gives cards. Nothing is saved before Accept. One Accept puts a task on Today |
| Coach | Tell it a fact, start a new chat, and it uses the fact. Correct the fact, and it uses the new one |
| Rooms | Ask an agent to act: a card waits. Accept runs it once. The result is offered to memory |
| Together | Brain dump, accept, see it on Today, give it a time, see it in the calendar, ask the coach about it |
| Privacy | Account B sees none of the above through the screen or the API |

After each merge the lead runs install, lint, typecheck, tests, scans, build, every migration and its undo on a real local Postgres, then the walk, and looks at the screenshots. Each failure becomes work in the next wave.

## 11. Later waves [PROPOSED]

- **Wave 2:** habits, routines and small-day mode; helpers that split big jobs; break it down, tone check and rewrite; reminders in the person's own words; search and links across everything; first-day setup for testers.
- **Wave 3:** failures from waves 1 and 2; look, depth and motion; phone polish; speed; the full perfect-day walk.

## 12. Not in these waves

Live voice calls, payments, deploys, store builds, `apps/mobile`, changes to `convex/`, new Hebrew screens, body doubling and screen sharing, full study tools, phone calls on the person's behalf. `[ASK]` for anything to add or remove.

## 13. Open questions for the interview

1. The perfect day, from morning to night.
2. Is D1 right: one app with the planner first?
3. Daily note and Today: one screen or two?
4. Outside calendars: read them now, or only Tempo's own calendar for now?
5. Should the AI ever save by itself with an undo, or always ask?
6. Coach and chat: one place or two?
7. What must a room agent really do by Sunday?
8. What does a bad day look like on the screen?
9. What must testers be able to do on Sunday 27 December?
10. What must not be built?
