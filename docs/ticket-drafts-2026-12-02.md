# Ticket drafts — 2026-12-02

Drafts for Amit's review. Not GitHub issues. Nothing here is dispatched.

Compared the product docs (`docs/PRD.md`, `docs/TRD.md`, `docs/ROADMAP.md`, `docs/APP-FLOW.md`, `docs/BACKEND-SCHEMA.md`, `docs/UI-BRIEF.md`) with `integration` at `172d3970`. Each draft below is a feature those docs specify and the code does not implement yet. Size is S or M only.

**Convex.** Several drafts name files under `convex/`. Factory rules currently treat that folder as read-only until Stage 5 of `docs/backlog/INSFORGE-MIGRATION-PLAN.md`. These drafts do not waive that. Amit decides whether a ticket may edit Convex or must wait for an InsForge port.

**One cron.** `convex/pageCleanup.test.ts` test 13 requires exactly one cron: `expire transient page payloads` → `pageCleanup:runBatch`, every 5 minutes. A draft that needs a schedule folds its scan into that mutation. It does not add a second `crons.interval`.

## Already in the code

Not drafted, because a check on this commit found them:

- Markdown pages with `json tempo` blocks for `page-meta`, `task`, `template`, and `broken`. JSON stays out of the render tests (`packages/utils/src/blocks.ts`, `packages/ui/src/blocks/`).
- Magic link, and a waiting screen until approval (`apps/web/components/approval/WaitingForApproval.tsx`, `public.account_gate`).
- Memory remember, recall, list, forget, export, and reviewed import (`convex/memory.ts`, `convex/memoryImport.ts`).
- Crisis card that skips the model (`convex/lib/crisisWords.ts`).
- Coach dial, panic window, and task load (`convex/schema.ts` `coachSettings`).
- English and Hebrew locale, `dir="rtl"`, and `dir="auto"` on user-written text.
- Nag authoring: own words, emoji rejected, cannot enable with no accepted phrase (`convex/nags.ts`, `convex/b03.test.ts`).
- Day plans, habit check-ins by local day, focus blocks, wiki links, and backlinks.
- Five-minute Undo on the page ledger (`convex/lib/pageLedger.ts`).
- Floating coach button and header initials (`apps/web/components/tempo/CoachButton.tsx`, `Topbar.tsx`).
- Inbound MCP for tasks, notes, calendar, today, and brain dump (`convex/mcpTools.ts`). No memory tools.
- Template tokens `date`, `weekday`, `day`, `title`, `week` (`apps/web/lib/editor/markdown-model.ts`). Not `next_monday`.

## Parked

Specified, and not drafted, because the slice is larger than M or a gate is still UNKNOWN:

- Study mode as a whole (F-90): record, deck, test, Anki, RAG. A pure SM-2 function is TD-11, and it can wait.
- Life graph with embeddings, inferred edges, and a map (F-54 beyond TD-08). Reflect / observations (F-55): needs a model call and a nightly pass.
- Code modules and Vercel Sandbox (F-46). Pricing is UNKNOWN in the TRD. Do not start a paid sandbox from a draft.
- Plugin marketplace (F-45), native shells (F-121, F-122), Tauri desktop (F-123), BYOK (F-102), Executor connectors (F-100).
- Nag delivery outside the app (F-61). The channel is UNKNOWN.
- Meeting capture (R-05), Slack / Gmail / money (R-06), EU model-hosting proof (R-09 / G-1). Those are gates, not build slices.
- NVIDIA speech-to-speech (F-34). Licence and Hebrew are UNKNOWN.

## Drafts

### TD-01 — Fill `{{next_monday}}` when a template becomes a page

- **Size:** S
- **Horizon:** MVP (PRD F-08)
- **Goal:** Creating a page from a template replaces `{{next_monday}}` with the next Monday on or after the person's local date, as `YYYY-MM-DD`.
- **Files:** `apps/web/lib/editor/markdown-model.ts`, `apps/web/lib/editor/markdown-model.test.ts`
- **Acceptance:** `bun test apps/web/lib/editor/markdown-model.test.ts` passes, including these cases. For local date `2026-12-02` (Wednesday), `{{next_monday}}` becomes `2026-12-07`. For a date that is already Monday, the token stays that Monday. A token inside a `json tempo` fence is unchanged. An unknown token such as `{{not_a_token}}` stays as typed. `dayTokens` still returns `date`, `weekday`, `day`, `title`, and `week`.
- **Out of scope:** Week-start preference, other calendar tokens, Convex, and the template editor UI.

### TD-02 — Remove the passkeys screen and its public flag

- **Size:** S
- **Horizon:** next week (TRD §7 rule 9; PRD F-01, magic link only)
- **Goal:** `/settings/passkeys` is gone, and `NEXT_PUBLIC_ENABLE_PASSKEYS` is not read anywhere.
- **Files:** `apps/web/app/settings/passkeys/page.tsx`, `apps/web/app/settings/passkeys/passkeys-view.ts`, `apps/web/app/settings/passkeys/passkeys-view.test.ts`, `scripts/build-standalone.ts`, `tests/e2e/fix/passkeys-signed-in.spec.ts`, `tests/e2e/feature-sweep.spec.ts`
- **Acceptance:** `rg -n "NEXT_PUBLIC_ENABLE_PASSKEYS|settings/passkeys" --glob '!docs/ticket-drafts-2026-12-02.md'` prints nothing. `bun test apps/web/app/settings/passkeys/passkeys-view.test.ts` is deleted with the screen, or replaced by one test that the route is absent. The feature sweep no longer opens `/settings/passkeys`.
- **Out of scope:** Convex Auth providers, magic-link copy, and the approval gate.

### TD-03 — Deliver an in-app nag and record the answer

- **Size:** M
- **Horizon:** MVP (PRD F-60; App flow §6 steps 5–7)
- **Goal:** When a nag is due, the app shows one accepted phrase in the person's own words, and Do it now, Snooze, or Not today writes an answer. A nag with no accepted phrase never fires.
- **Files:** `convex/schema.ts` (answer rows; suggested name `nagEvents`), `convex/nags.ts`, `convex/nagDelivery.ts` (new), `convex/nagDelivery.test.ts` (new), `convex/pageCleanup.ts`, `apps/web/app/(tempo)/settings/nags/NagsScreen.tsx`
- **Acceptance:** `bun test convex/nagDelivery.test.ts` passes. With a fixed clock: an enabled nag whose `nextFireAt` is due returns one accepted phrase and no emoji; answering `notToday` stores `{ answer: "notToday" }` and a second pick the same local day returns nothing; answering `snooze` sets a later `nextFireAt` and does not mark the day closed; `doItNow` stores `now` and returns the target id. `setEnabled(true)` still throws when no phrase is accepted (`convex/b03.test.ts` keeps that case). The due scan runs inside the existing `pageCleanup.runBatch` mutation (a helper that takes `ctx`). `convex/pageCleanup.test.ts` test 13 still sees one cron, named `expire transient page payloads`, targeting `pageCleanup:runBatch`, every 5 minutes.
- **Out of scope:** Push, email, SMS, stock phrases, partial-credit copy, and turning nags into `json tempo` blocks (that is TD-06).

### TD-04 — A scheduled job writes into Today only after approval

- **Size:** M
- **Horizon:** next week, one job type (PRD F-47; TRD §5d)
- **Goal:** After the person approves, a weekday job appends one task block to that local day's daily page. The modules list can switch that job off. Off means the run writes nothing.
- **Files:** `convex/schema.ts` (suggested table `scheduledJobs`), `convex/scheduledJobs.ts` (new), `convex/scheduledJobs.test.ts` (new), `convex/pageCleanup.ts`, `apps/web/components/modules/ModulesScreen.tsx`, `apps/web/components/modules/ModulesScreen.test.tsx` (new)
- **Acceptance:** `bun test convex/scheduledJobs.test.ts apps/web/components/modules/ModulesScreen.test.tsx` passes. A job in `draft` does not write. After `approve`, a due run appends a valid `task` block to the daily note for that local date and is idempotent for the same slot. `enabled: false` skips the write. The modules render includes the job name and an off switch, and the HTML does not contain `json tempo` or a `blk_` id. The due scan is a helper called from `pageCleanup.runBatch` with the same `ctx`. `convex/pageCleanup.test.ts` test 13 still sees one cron on `pageCleanup:runBatch`.
- **Out of scope:** Arbitrary agent tasks, a new cron package, model calls, voice, and Plain mode (TD-05).

### TD-05 — Plain mode, and a switch on each built-in module

- **Size:** M
- **Horizon:** next week (PRD F-43; TRD §4a)
- **Goal:** Plain mode ignores every user module. A built-in template can be switched off and cannot be deleted. The modules screen saves those switches.
- **Files:** `convex/schema.ts` (`userPreferences.plainMode`, optional, missing means false), `convex/preferences.ts`, `convex/users.test.ts` (the existing `describe("preferences")` block), `apps/web/components/modules/ModulesScreen.tsx`, `apps/web/components/modules/ModulesScreen.test.tsx` (new)
- **Acceptance:** `bun test convex/users.test.ts apps/web/components/modules/ModulesScreen.test.tsx` passes. `preferences.get` returns `plainMode: false` when the field is absent. A pure helper, given `plainMode: true`, drops every module with `origin: "user"` and keeps `origin: "builtin"`. `enabled: false` on a builtin drops it from the list a new page may use. A delete call on `origin: "builtin"` throws. The screen test finds a switch per built-in row, and no switch that only looks on while nothing is saved (today's `data-on="true"` with the copy "always on" does not satisfy this).
- **Out of scope:** Authoring a new module, scheduled jobs (TD-04), and deleting built-in templates.

### TD-06 — Event, habit, and nag blocks, plus a monthly page type

- **Size:** M
- **Horizon:** MVP (PRD F-07, F-10; Backend schema §4.4; TRD §4)
- **Goal:** The block codec accepts `event`, `habit`, and `nag`, and `pageType: "monthly"`. A habit block has no streak. A nag cannot be enabled with no phrase, and an emoji phrase is invalid.
- **Files:** `packages/utils/src/blocks.ts`, `packages/utils/src/blocks.test.ts`, `packages/ui/src/blocks/catalog.ts`, `packages/ui/src/blocks/catalog.test.ts`, `convex/schema.ts` (`notes.pageType`, `noteBlocks`)
- **Acceptance:** `bun test packages/utils/src/blocks.test.ts packages/ui/src/blocks/catalog.test.ts` passes. An `event` fence with `inelastic: true` validates; `inelastic: false` is `invalid_data`. A `habit` fence with a `streak` field is `invalid_data`. A `nag` with `enabled: true` and `phrases: []` is `invalid_data`; a phrase containing an emoji is `invalid_data`; `origin: "derived"` without `sourceRef` is `invalid_data`. `page-meta` with `pageType: "monthly"` validates. The catalog render test's HTML does not contain `json tempo`, `blk_`, or the raw JSON. Existing `task` and `template` fixtures still pass.
- **Out of scope:** Migrating `tasks`, `calendarEvents`, or `habits` rows into blocks. Nag firing (TD-03). Coach artifacts (TD-07). `dump` and `study` page types.

### TD-07 — Save a coach artifact as a block from the catalog only

- **Size:** M
- **Horizon:** MVP (PRD F-28; TRD §4b)
- **When:** After TD-06. Both edit `packages/utils/src/blocks.ts` and the catalog.
- **Goal:** Flashcard, quiz, checklist, and tracker specs validate against Tempo's catalog, save as an `artifact` block, and draw with the same registry. Any other component name is rejected.
- **Files:** `packages/utils/src/blocks.ts`, `packages/utils/src/blocks.test.ts`, `packages/ui/src/blocks/catalog.ts`, `packages/ui/src/blocks/catalog.test.ts`
- **Acceptance:** `bun test packages/utils/src/blocks.test.ts packages/ui/src/blocks/catalog.test.ts` passes. One fixture per component (`Flashcard`, `Quiz`, `Checklist`, `Tracker`) validates and renders. A spec whose component is `Script` or any name outside that set fails validation. The rendered HTML does not contain `json tempo` or a `{` from the spec. No test calls a model.
- **Out of scope:** Study mode, SM-2, Anki export, streaming UI inside the chat, and a `makeArtifact` model tool.

### TD-08 — Life-graph edges the person wrote, with no guesses

- **Size:** S
- **Horizon:** MVP slice of F-54 (TRD §5c). Persistence and the map stay later.
- **Goal:** A pure function turns `[[links]]` in a page into edges with `origin: "extracted"`. It never emits an inferred edge.
- **Files:** `packages/utils/src/life-graph.ts` (new), `packages/utils/src/life-graph.test.ts` (new). It may call `packages/utils/src/wiki-links.ts`. It does not change that file.
- **Acceptance:** `bun test packages/utils/src/life-graph.test.ts` passes. Body `See [[Thesis outline]]` yields one edge `{ origin: "extracted", toTitle: "Thesis outline" }`. The same link inside a `json tempo` fence yields none. A model-shaped field named `inferred` is not in the result type. Empty and unclosed `[[` yield none.
- **Out of scope:** `entities` and `edges` tables, embeddings, a graph screen, and any model call.

### TD-09 — MCP memory read, and a write only when confirm is true

- **Size:** M
- **Horizon:** Future (PRD R-08, extending F-101)
- **Goal:** A token can list and recall that person's memories, and can add one only when the call sets `confirm: true`. Deleted memories stay out. One token cannot read another person's rows.
- **Files:** `convex/mcpTools.ts`, `convex/mcp.test.ts`. Calls the existing `memory.list`, `memory.recall`, and `memory.remember`.
- **Acceptance:** `bun test convex/mcp.test.ts` passes, including: `memories_list` returns only the token owner's rows; a forgotten row is absent; `memories_remember` with `confirm` omitted or `false` inserts nothing; `confirm: true` inserts one row owned by the token user; a `userId` inside the tool args is ignored. Unknown tool names still throw.
- **Out of scope:** Basic Memory, ChatGPT or Claude account access, new OAuth scopes, and export of the whole memory file (that query already exists in the app).

### TD-10 — Learning and sharing stay off until a clear yes

- **Size:** M
- **Horizon:** Future (PRD R-10, 27 Nov 2026)
- **Goal:** One switch covers learning from the person's own use and sharing anonymised data. It is off when missing. Turning it on stores a consent time. Turning it off clears that grant on the same write. A helper reports quota ×1 off and ×1.2 on.
- **Files:** `convex/schema.ts` (`userPreferences`, optional fields, same pattern as `coachWebSearch`), `convex/preferences.ts`, `convex/users.test.ts` (the existing `describe("preferences")` block), `apps/web/components/notifications-preferences/PreferencesForm.tsx`, `apps/web/components/notifications-preferences/PreferencesForm.test.tsx`
- **Acceptance:** `bun test convex/users.test.ts apps/web/components/notifications-preferences/PreferencesForm.test.tsx` passes. A row with the field absent reads `learningShare: false` and `learningShareGrantedAt: null`. Update to on sets `learningShare: true` and a numeric `learningShareGrantedAt`. Update to off sets `learningShare: false` and clears `learningShareGrantedAt`. `inferenceQuotaMultiplier` returns `1` when off and `1.2` when on. The form test shows the switch off on first paint, and the HTML does not claim a privacy-policy section that this ticket does not add.
- **Out of scope:** The anonymisation method, retention, which fields are shared, post-training, OmniAgent, and actually calling a model with the larger quota. Those stay UNKNOWN, as the PRD says.

### TD-11 — SM-2 intervals as a pure function

- **Size:** S
- **Horizon:** End product (PRD F-90; Roadmap P5 names `sm2.ts` first). Safe to leave parked.
- **Goal:** A pure SM-2 step updates ease, repetitions, and the next interval from a quality score 0–5. No deck and no screen.
- **Files:** `packages/utils/src/sm2.ts` (new), `packages/utils/src/sm2.test.ts` (new)
- **Acceptance:** `bun test packages/utils/src/sm2.test.ts` passes. Quality 5 increases the interval and ease. Quality below 3 resets repetitions to 0 and the interval to 1 day. Ease never drops below 1.3. The same input always returns the same output. The module imports nothing from React, Convex, or a model client.
- **Out of scope:** Study screens, recording, flashcard storage, Anki export, and RAG.

### TD-12 — Save a link to an inbox without fetching it

- **Size:** M
- **Horizon:** Future (PRD R-04). Ingestion stays blocked on gate G-4.
- **Goal:** The person can save a link or a short note as an inbox item. Nothing is fetched. Status starts as `unsorted`. Dismiss marks it `dismissed` and hides it from the unsorted list.
- **Files:** `convex/schema.ts` (suggested table `inboxItems`), `convex/inbox.ts` (new), `convex/inbox.test.ts` (new)
- **Acceptance:** `bun test convex/inbox.test.ts` passes. `add` stores `rawText`, `status: "unsorted"`, and the caller's `userId`. A second user's list does not include it. `dismiss` sets `status: "dismissed"` and `list` with `unsorted` omits it. The test asserts no `fetch` and no host name is contacted. Input over the length cap is rejected.
- **Out of scope:** Article, PDF, YouTube, and Instagram ingestion, transcripts, mobile share, and sorting into a task (brain dump already covers that path).

## Overlap

TD-06 and TD-07 both edit the block codec and the catalog. TD-07 waits for TD-06. TD-03, TD-04, and TD-05 all edit `convex/schema.ts`. One open schema change at a time, matching Backend schema §3.
