# Tempo Flow — screen map for the Ukiyo-e glass rebuild

Written 4 Dec 2026 by the research sub-agent (read-only). Repo checked: `Levidavidspublic/tempo-rhythm`, branch `integration`, commit `0809841` (2 Dec 2026), shallow clone in `scratchpad/repos/tempo-rhythm`.

**Verdict.** The design export covers 86 screens (85 in `screens.json` plus `admin-approvals`). 70 already have a route or component in the repo, so they are reskins. 15 have a ticket but no route yet. 1 has no ticket (`public-pricing`). Two warnings before any build starts. First, every TFV2 ticket id lives only in `docs/backlog/BACKLOG-v2.md` on branch `docs/source-2026-11-01`. Its PR, #1352, was closed without merging on 20 Nov, so none of these tickets are GitHub issues and none are on `integration`. Second, the repo's ticket rule allows at most 3 files and 1 test per ticket. So each "PR" below has to be a factory loop batch of small ticket PRs, not one big PR.

Short names used below:
- `TFS/` = `C:\Users\User\Downloads\Tempo-Flow-Screens\` (the final Open Design export)
- `pack/` = `C:\Users\User\Downloads\tempo-design-2026-11-08\design-pack\`
- `r2/` = `C:\Users\User\Downloads\tempo-design-2026-11-08\open-design-round-2\`

## 0. Which sources won

| Question | Answer | Evidence |
|---|---|---|
| Final HTML export | `TFS/`. It is newest: folder 10 Nov, its `DESIGN.md` 9 Nov 19:03. It has 85 web screens + `admin-approvals.html` + 85 phone screens in `TFS/mobile/`. The 66 web screens reflowed for phone are copies; 19 are native phone designs. | Shepherd `BUILD-STATUS.md` line 1 names `exports\tempo-site-20261109-1646.zip` (9 Nov 16:46, 88 HTML files, no mobile edition) as final. `TFS/` came after it and adds the mobile edition. |
| Design rules | `pack/RULES.md` (draft 2) and `pack/DESIGN.md` (draft 4), 8 Nov 16:10. They are 2 minutes newer than the `r2/` copies, which differ slightly; `pack/` wins. `TFS/DESIGN.md` (9 Nov) is the newest and adds a screen inventory plus app motion of 120–180 ms. | file timestamps |
| Screen list and tickets | `pack/screens.json` (85 screens). All 85 TFV2 ids in it exist in BACKLOG-v2 (checked one by one). | `gh api …/BACKLOG-v2.md?ref=docs/source-2026-11-01` |
| Tokens | `TFS/assets/tokens.css` + `tokens.json` (themes A light, A dark, B sumi). `pack/` mentions `tokens.css` and `tokens.json`, but those files are missing from `pack/`. | `find` |
| Theme | Variant A, "Ukiyo-e glass". `RULES.md` H9 still says EXTRAPOLATED. Today's session log says Amit confirmed `A-ukiyo-e-glass.html` for marketing on 4 Dec. That is UNVERIFIED here, and nothing in the repo records it. | `pack/RULES.md:73`, `.remember/now.md` |
| Noir separation | No Noir or OmniAgent strings in `TFS/`, the pack specs, `apps/web` or `packages/ui`. OmniAgent work lives only in the shepherd folder (`omniagent-site/`, `exports/omniagent-*`), which must not be copied. | grep for `noir`, `omniagent` and `#121110`: 0 hits |

## 1. Stack facts (quoted from the repo)

- **Web framework:** Next.js 16 App Router + React 19 + Tailwind CSS v4. `apps/web/package.json:46` `"next": "^16.0.0"`, `:47` `"react": "19.2.3"`, `:57` `"@tailwindcss/postcss": "^4.1.18"`, `:64` `"tailwindcss": "^4.1.18"`. `docs/HARD_RULES.md:31` says web stays on Tailwind v4. `factory/SLOTS.md:52`: "Web shell: `apps/web` (Next.js, Tailwind v4)."
- **Web routes:** `apps/web/app/`. Signed-in screens sit in `apps/web/app/(tempo)/…/page.tsx`, wrapped by `(tempo)/layout.tsx:11-12` (`<ApprovalGate><TempoShell>`). Focus screens with no shell are in `(bare)/`. Public pages are at the app root (`app/page.tsx`, `about/`, `changelog/`, `contact/`, `coming-soon/`, `sign-in/`, `sign-up/`). There is no `(marketing)` group, even though the specs say `(marketing)`. `HARD_RULES.md:59`: route files follow Next conventions. The shell parts are in `apps/web/components/tempo/` (`TempoShell.tsx`, `Topbar.tsx`, `Sidebar.tsx`, `TabBar.tsx`, `CommandPalette.tsx`, `CoachButton.tsx`).
- **Mobile:** Expo 54 + expo-router 6 + NativeWind 4 on Tailwind 3. `apps/mobile/package.json:39` `"expo": "~54.0.9"`, `:45` `"expo-router": "~6.0.19"`, `:51` `"nativewind": "^4.2.1"`, `:70` `"tailwindcss": "^3.4.19"`. Routes are in `apps/mobile/app/(tempo)/…` and `(tempo)/(tabs)/…`.
- **Desktop:** none. `factory/SLOTS.md:54`: "Desktop shell: UNKNOWN (no desktop app in the workspaces)."
- **Theme and tokens:**
  - `HARD_RULES.md:183`: "The 'Soft Editorial' palette is defined in **`packages/ui`** and **`apps/web/app/globals.css`** (Tailwind v4 `@theme` / CSS variables)." `:200-201`: shared tokens consolidate there; no arbitrary Tailwind values.
  - The live app tokens are still the old v3 "warm editorial" set: `apps/web/app/globals.css:205` `--tp-ground: #F3EEE4`, with dark mode at `:316`. The old rust accent `#A3461F` is in `docs/design/v3/tokens.css:35`, and `pack/DESIGN.md` retires it.
  - The Ukiyo-e tokens are already in the repo but only for one page: `packages/ui/src/theme/tempo-flow-tokens.css:1-4` (scoped to `[data-tempo-flow]`, light values only). Only `apps/web/components/coming-soon/ComingSoon.tsx:1` uses them.
  - Fonts: `globals.css:249-251` (`--tp-font-serif` Newsreader / Frank Ruhl Libre, `--tp-font-sans` "Source Sans 3" / Assistant, mono IBM Plex). Local font files are in `apps/web/fonts/`. Missing: Atkinson Hyperlegible (named in CSS but has no file) and Shippori Mincho B1 (theme B only).
  - Mobile palette: `apps/mobile/tailwind.config.js:33` `ground: '#F3EEE4'` (old v3). The TS mirror is `packages/ui/src/theme/tokens.ts`; its source is `docs/design/claude-export/design-system/tokens.css`.
- **Commands** (`AGENTS.md:24-32`, `factory/SLOTS.md:56-65`): Bun 1.3.9, then `bun install --frozen-lockfile`, `bun run lint` (Biome), `bun run typecheck`, `bun run test`, `bun run scan:forbidden-tech && bun run scan:ram-only-audit && bun run scan:design-tokens && bun run check:notices`, `CI=1 bunx playwright test --reporter=line`, and `NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud bun run build`. `scan:design-tokens` is a ratchet: new raw hex in `apps/web/app` or `apps/web/components` fails (`scripts/scan-design-tokens.ts`, baseline `scripts/scan-baselines.json`).
- **Target branch:** `integration`. `factory/SLOTS.md:5`: "Default branch: `integration`. Live branch: `master`." `HARD_RULES.md:261`: "All work lands through a pull request against `integration`." `AGENTS.md:144`: "a **draft** PR **into `integration`** (never `master` or `live`)".
- **Ticket and PR rules:**
  - `AGENTS.md:72`: SCOPE is "at most 3 files + 1 test".
  - `AGENTS.md:83`: "One ticket = one folder, one branch, one PR. Branch name: `t/<issue-number>-<short-slug>`."
  - `AGENTS.md:94`: "Open your PR as a draft and never ask for a review bot run… CodeRabbit reviews the whole loop once, on the batch PR."
  - `AGENTS.md:86`: `convex/**` stays read-only until Stage 5; a screen that needs backend gets an InsForge port ticket.
- **Merge rules:**
  - `AGENTS.md:97`: "Agents may merge a PR when it is secure and every required check passes (CodeRabbit, CI), or when Amit explicitly says so."
  - `AGENTS.md:174`: merge flow is ticket PRs → batch branch → CodeRabbit on the batch → integration (preview) → promotion to master every 5 previews.
  - `factory/SLOTS.md:74-80`: 5 required checks: `ci`, `e2e-preview`, `secret-scan`, `config-guard`, `scope-guard`.
  - `HARD_RULES.md:252-254`: all scans must pass before merge.
  - `factory/LOOP.md`: component PRs are drafts into `batch/<loop-id>`, with one CodeRabbit review per batch.
  - `docs/design/**` is not a guarded path (`scripts/factory/config-guard.mjs:32-38`), so design files can land in a plain docs PR. That PR must not include `docs/tickets/**`.

## 2. Screen table (one row per design screen)

Status meanings: **EXISTS** = reskin an existing route or component. **TICKETED-NEW** = no route yet, but a TFV2 ticket exists (in BACKLOG-v2 on the branch only). **OPEN** = no ticket. "TEMPO-B0x-yy" tickets are in `docs/tickets/` on `integration`; `#n` = an open GitHub issue.

| Screen id | Release | Design files | Spec | Ticket(s) | Existing route / component | Status | Notes (data, conflicts) |
|---|---|---|---|---|---|---|---|
| public-coming-soon | alpha | `TFS/public-coming-soon.html`, `TFS/mobile/public-coming-soon.html` | `pack/screens/public-coming-soon.md` | none | `apps/web/app/coming-soon/page.tsx` | **EXISTS** | Waitlist + $1 trial link (`trialCheckoutUrl`). Already on the Ukiyo-e skin (`components/coming-soon/*`, scoped `tempo-flow-tokens.css`). Fix: demo auto-advance every 5.2 s (`ComingSoonEffects.tsx:6`) breaks the 11 s rule; make it play once or manual-only. |
| public-contact | alpha | `TFS/public-contact.html`, `TFS/mobile/public-contact.html` | `pack/screens/public-contact.md` | none; #497 is only a "factory proof line" (not a redesign ticket) | `apps/web/app/contact/page.tsx` | **EXISTS** | Static page with a `mailto:` link (no form in the repo route). No design ticket. |
| public-pricing | alpha | `TFS/public-pricing.html`, `TFS/mobile/public-pricing.html` | `pack/screens/public-pricing.md` | none; #1208 exists but is labelled `superseded-by-v5` | none | **OPEN** | No route. Prices still OPEN ($10/$20/$40 vs $20/$50); payments provider (Whop vs Paddle) still open (#2083). |
| sign-in-sign-in | alpha | `TFS/sign-in-sign-in.html`, `TFS/mobile/sign-in-sign-in.html` | `pack/screens/sign-in-sign-in.md` | TFV2-0057 (BACKLOG-v2, branch only); #1155 | `apps/web/app/sign-in/page.tsx` | **EXISTS** | CONFLICT: design says magic link (RULES R10, 8 Nov); code and Amit 4 Dec (#2083) say InsForge 6-digit email code. Newest wins: email field + "Send code". Uses `components/auth/SignInForm.tsx`. |
| sign-in-sign-up | alpha | `TFS/sign-in-sign-up.html`, `TFS/mobile/sign-in-sign-up.html` | `pack/screens/sign-in-sign-up.md` | TFV2-0058 (BACKLOG-v2, branch only); #1156, #492 | `apps/web/app/sign-up/page.tsx` | **EXISTS** | Ask-to-join request; never reveals if email is known; $1 trial as secondary button. Same 6-digit-code conflict. |
| sign-in-link-sent | alpha | `TFS/sign-in-link-sent.html`, `TFS/mobile/sign-in-link-sent.html` | `pack/screens/sign-in-link-sent.md` | TFV2-0059 (BACKLOG-v2, branch only) | `apps/web/app/sign-in/verify/page.tsx` | **EXISTS** | Exists as the code-entry screen (`requestInsforgeCode`, `finishInsforgeSignIn`). Redesign as "enter the 6-digit code" (resend, change email), not "link sent". screens.json says "not yet": stale. |
| sign-in-approval-pending | alpha | `TFS/sign-in-approval-pending.html`, `TFS/mobile/sign-in-approval-pending.html` | `pack/screens/sign-in-approval-pending.md` | TFV2-0060 (BACKLOG-v2, branch only); #1161 | `apps/web/components/approval/WaitingForApproval.tsx` | **EXISTS** | Component, rendered by `ApprovalGate` in `(tempo)/layout.tsx`; no own route. $1 trial "Skip the wait" button. |
| sign-in-onboarding | alpha | `TFS/sign-in-onboarding.html`, `TFS/mobile/sign-in-onboarding.html` | `pack/screens/sign-in-onboarding.md` | TFV2-0061 (BACKLOG-v2, branch only); TEMPO-B04-05, #1154, #477 | `apps/web/app/(bare)/onboarding/page.tsx` | **EXISTS** | Five steps: language, reading font, coach name, dial, first brain dump, privacy. Only screen besides marketing that may use scenes, wave and watercolour. |
| today-today | alpha | `TFS/today-today.html`, `TFS/mobile/today-today.html` | `pack/screens/today-today.md` | TFV2-0124 (BACKLOG-v2, branch only); TEMPO-B05-03, #449 | `apps/web/app/(tempo)/today/page.tsx` | **EXISTS** | Day plan, Next up, energy, tasks, time blocks, habits strip. Mascot status 64 px; overwhelm = still WaveBand on Next up + "Make it smaller". `/dashboard` (`(app)/dashboard`) has no ticket; Today is home. |
| today-brain-dump | alpha | `TFS/today-brain-dump.html`, `TFS/mobile/today-brain-dump.html` | `pack/screens/today-brain-dump.md` | TFV2-0126 (BACKLOG-v2, branch only); TEMPO-B03-02 | `apps/web/app/(tempo)/brain-dump/page.tsx` | **EXISTS** | Brain-dump draft + proposal accept/edit/reject per line. |
| today-journal | alpha | `TFS/today-journal.html`, `TFS/mobile/today-journal.html` | `pack/screens/today-journal.md` | TFV2-0130 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/journal/page.tsx` | **EXISTS** | Today prompt, one entry, past entries. |
| today-insights | alpha | `TFS/today-insights.html`, `TFS/mobile/today-insights.html` | `pack/screens/today-insights.md` | TFV2-0142 (BACKLOG-v2, branch only); TEMPO-B02-06 | `apps/web/app/(tempo)/insights/page.tsx` | **EXISTS** | Two charts with one-line summaries; must never stick on skeleton. |
| today-activity | alpha | `TFS/today-activity.html`, `TFS/mobile/today-activity.html` | `pack/screens/today-activity.md` | TFV2-0143 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/activity/page.tsx` | **EXISTS** | 7-day change log; 5-minute Undo on coach changes. |
| today-notifications | alpha | `TFS/today-notifications.html`, `TFS/mobile/today-notifications.html` | `pack/screens/today-notifications.md` | TFV2-0146 (BACKLOG-v2, branch only); TEMPO-B04-07, #474 | `apps/web/app/(tempo)/notifications/page.tsx` | **EXISTS** | Notices list, mark read / all read. |
| chat-coach-panel | alpha | `TFS/chat-coach-panel.html`, `TFS/mobile/chat-coach-panel.html` | `pack/screens/chat-coach-panel.md` | TFV2-0221, TFV2-0200 (BACKLOG-v2, branch only) | `apps/web/components/coach/CoachPanel.tsx` | **EXISTS** | Panel beside Today (400 px docked; 2 Nov G2 says ticket wants 360 px). Proposal cards Accept / Edit / Not now + 5-min Undo. Typing dots: code loops 1.2 s forever (`tempo.css:1168`); design wants uneven 1.4 s that stops after 20 s. |
| chat-coach-thread | alpha | `TFS/chat-coach-thread.html`, `TFS/mobile/chat-coach-thread.html` | `pack/screens/chat-coach-thread.md` | TFV2-0222 (BACKLOG-v2, branch only); TEMPO-B05-04 (for /coach) | `apps/web/app/(tempo)/coach/page.tsx` | **EXISTS** | Design route `/coach/[threadId]` does not exist; map to existing `/coach` (CoachChat + CoachControls + CoachProposalCard + crisis card). Per-thread route is OPEN. Crisis card: no wave, no red, no model call. |
| chat-coach-history | alpha | `TFS/chat-coach-history.html`, `TFS/mobile/chat-coach-history.html` | `pack/screens/chat-coach-history.md` | TFV2-0223 (BACKLOG-v2, branch only); #461, #1218 | `apps/web/app/(tempo)/history/page.tsx` | **EXISTS** | Thread list grouped by time, search by meaning/words. |
| chat-voice-call | Gen 1 | `TFS/chat-voice-call.html`, `TFS/mobile/chat-voice-call.html` | `pack/screens/chat-voice-call.md` | TFV2-0376, TFV2-0388 (BACKLOG-v2, branch only); #865, #866 (both HOLD) | `apps/web/components/coach/voice/VoiceCall.tsx` | **EXISTS** | Gen 1. Live voice; transcript; audio-level bars must not loop a steady beat. |
| notes-notes-list | alpha | `TFS/notes-notes-list.html`, `TFS/mobile/notes-notes-list.html` | `pack/screens/notes-notes-list.md` | TFV2-0063 (BACKLOG-v2, branch only); TEMPO-B02-04 | `apps/web/app/(tempo)/notes/page.tsx` | **EXISTS** | Search, pinned, period filter, new page. |
| notes-page-editor | alpha | `TFS/notes-page-editor.html`, `TFS/mobile/notes-page-editor.html` | `pack/screens/notes-page-editor.md` | TFV2-0062 (BACKLOG-v2, branch only); TEMPO-B02-03 | `apps/web/app/(tempo)/notes/[id]/page.tsx` | **EXISTS** | Markdown page with blocks; `/p/[pageId]` only redirects here. Blinking caret loops 1 s (`tempo.css:363`). |
| notes-new-page | alpha | `TFS/notes-new-page.html`, `TFS/mobile/notes-new-page.html` | `pack/screens/notes-new-page.md` | TFV2-0064 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | No `(tempo)/notes/new` route. Template proposal on new page. |
| notes-daily-note | alpha | `TFS/notes-daily-note.html`, `TFS/mobile/notes-daily-note.html` | `pack/screens/notes-daily-note.md` | TFV2-0125 (BACKLOG-v2, branch only); #450 | `apps/web/app/(bare)/daily-note/page.tsx` | **EXISTS** | Focus view of today's page. |
| notes-weekly-page | alpha | `TFS/notes-weekly-page.html`, `TFS/mobile/notes-weekly-page.html` | `pack/screens/notes-weekly-page.md` | TFV2-0148 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/week/[week]/page.tsx` | **EXISTS** | Week intentions + tasks by day; `/week` index has no ticket. |
| tasks-tasks-list | alpha | `TFS/tasks-tasks-list.html`, `TFS/mobile/tasks-tasks-list.html` | `pack/screens/tasks-tasks-list.md` | TFV2-0128 (BACKLOG-v2, branch only); #452; sub-views TEMPO-B02-07/08/09 | `apps/web/app/(tempo)/tasks/page.tsx` | **EXISTS** | `/tasks/priority`, `/tasks/energy`, `/tasks/checklists` exist with B02 tickets but have no design file: keep them in the same skin, no new layout. |
| tasks-task-sheet | alpha | `TFS/tasks-task-sheet.html`, `TFS/mobile/tasks-task-sheet.html` | `pack/screens/tasks-task-sheet.md` | TFV2-0129 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | `components/tasks/TaskSheet.tsx` does not exist; nearest piece is `components/tasks/TaskRowEditor.tsx`. Nag-in-own-words field. |
| tasks-goals | alpha | `TFS/tasks-goals.html`, `TFS/mobile/tasks-goals.html` | `pack/screens/tasks-goals.md` | TFV2-0136 (BACKLOG-v2, branch only); #1142 | `apps/web/app/(tempo)/goals/page.tsx` | **EXISTS** | Goals in own words with status. 2 Nov G20: no projects table / goal links yet. |
| tasks-goal-detail | alpha | `TFS/tasks-goal-detail.html`, `TFS/mobile/tasks-goal-detail.html` | `pack/screens/tasks-goal-detail.md` | TFV2-0137 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/goals/[id]/page.tsx` | **EXISTS** | Linked projects/tasks + one next step (backend link OPEN, G20). |
| tasks-goals-progress | alpha | `TFS/tasks-goals-progress.html`, `TFS/mobile/tasks-goals-progress.html` | `pack/screens/tasks-goals-progress.md` | TFV2-0138 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/goals/progress/page.tsx` | **EXISTS** | Two quiet charts with summaries. |
| tasks-projects | alpha | `TFS/tasks-projects.html`, `TFS/mobile/tasks-projects.html` | `pack/screens/tasks-projects.md` | TFV2-0139 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/projects/page.tsx` | **EXISTS** | Projects with status filter (no projects table, G20). |
| tasks-project-detail | alpha | `TFS/tasks-project-detail.html`, `TFS/mobile/tasks-project-detail.html` | `pack/screens/tasks-project-detail.md` | TFV2-0140 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/projects/[id]/page.tsx` | **EXISTS** |  |
| tasks-project-kanban | alpha | `TFS/tasks-project-kanban.html`, `TFS/mobile/tasks-project-kanban.html` | `pack/screens/tasks-project-kanban.md` | TFV2-0141 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/projects/[id]/kanban/page.tsx` | **EXISTS** | Three columns, button moves (no drag). |
| tasks-nags | alpha | `TFS/tasks-nags.html`, `TFS/mobile/tasks-nags.html` | `pack/screens/tasks-nags.md` | TFV2-0147 (BACKLOG-v2, branch only); TEMPO-B05-07, B03-06/07 | `apps/web/app/(tempo)/settings/nags/page.tsx` | **EXISTS** | Design route `/nags` does not exist; code has `/settings/nags` (newer B05 ticket). Map there. Nags: own words only, no emoji. |
| calendar-calendar | alpha | `TFS/calendar-calendar.html`, `TFS/mobile/calendar-calendar.html` | `pack/screens/calendar-calendar.md` | TFV2-0131 (BACKLOG-v2, branch only); TEMPO-B02-02 | `apps/web/app/(tempo)/calendar/page.tsx` | **EXISTS** | Month/week/day, add/edit/delete event with Undo. |
| calendar-plan | alpha | `TFS/calendar-plan.html`, `TFS/mobile/calendar-plan.html` | `pack/screens/calendar-plan.md` | TFV2-0127 (BACKLOG-v2, branch only); TEMPO-B05-02 | `apps/web/app/(tempo)/plan/page.tsx` | **EXISTS** | Day timeline + TimeBlockDialog; fixed vs flexible. |
| habits-habits | alpha | `TFS/habits-habits.html`, `TFS/mobile/habits-habits.html` | `pack/screens/habits-habits.md` | TFV2-0132 (BACKLOG-v2, branch only); TEMPO-B05-05, B01-07 | `apps/web/app/(tempo)/habits/page.tsx` | **EXISTS** | Last 7 days, log today; no streak wording. |
| habits-habit-detail | alpha | `TFS/habits-habit-detail.html`, `TFS/mobile/habits-habit-detail.html` | `pack/screens/habits-habit-detail.md` | TFV2-0133 (BACKLOG-v2, branch only); TEMPO-B01-08, #1030 | `apps/web/app/(tempo)/habits/[id]/page.tsx` | **EXISTS** | 6-week grid. CONFLICT: B01-08 shows "current and longest streak"; RULES R5/HARD_RULES §1 ban streak shaming. Show counts without "streak lost". |
| habits-routines | alpha | `TFS/habits-routines.html`, `TFS/mobile/habits-routines.html` | `pack/screens/habits-routines.md` | TFV2-0134 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/routines/page.tsx` | **EXISTS** |  |
| habits-routine-detail | alpha | `TFS/habits-routine-detail.html`, `TFS/mobile/habits-routine-detail.html` | `pack/screens/habits-routine-detail.md` | TFV2-0135 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/routines/[id]/page.tsx` | **EXISTS** | Step-by-step runner, pause, calm finish. |
| search-search | alpha | `TFS/search-search.html`, `TFS/mobile/search-search.html` | `pack/screens/search-search.md` | TFV2-0144 (BACKLOG-v2, branch only); TEMPO-B04-09, B05-05 | `apps/web/app/(tempo)/search/page.tsx` | **EXISTS** |  |
| search-command-palette | alpha | `TFS/search-command-palette.html`, `TFS/mobile/search-command-palette.html` | `pack/screens/search-command-palette.md` | TFV2-0145 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/command/page.tsx` | **EXISTS** | Ctrl K overlay is `components/tempo/CommandPalette.tsx` (glass chrome); `/command` is the page form. |
| modules-modules | alpha | `TFS/modules-modules.html`, `TFS/mobile/modules-modules.html` | `pack/screens/modules-modules.md` | TFV2-0275 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/modules/page.tsx` | **EXISTS** | Module list, on/off, Plain mode. |
| modules-module-preview | alpha | `TFS/modules-module-preview.html`, `TFS/mobile/modules-module-preview.html` | `pack/screens/modules-module-preview.md` | TFV2-0276 (BACKLOG-v2, branch only); #797 | `apps/web/app/(tempo)/modules/preview/[draftId]/page.tsx` | **EXISTS** |  |
| modules-templates | alpha | `TFS/modules-templates.html`, `TFS/mobile/modules-templates.html` | `pack/screens/modules-templates.md` | TFV2-0286 (BACKLOG-v2, branch only); TEMPO-B04-02, B05-08 | `apps/web/app/(tempo)/templates/page.tsx` | **EXISTS** |  |
| modules-template-builder | alpha | `TFS/modules-template-builder.html`, `TFS/mobile/modules-template-builder.html` | `pack/screens/modules-template-builder.md` | TFV2-0287 (BACKLOG-v2, branch only); TEMPO-B04-04, B05-08 | `apps/web/app/(bare)/templates/builder/page.tsx` | **EXISTS** |  |
| modules-template-run | alpha | `TFS/modules-template-run.html`, `TFS/mobile/modules-template-run.html` | `pack/screens/modules-template-run.md` | TFV2-0288 (BACKLOG-v2, branch only); TEMPO-B04-03 | `apps/web/app/(bare)/templates/run/[id]/page.tsx` | **EXISTS** |  |
| modules-template-editor | alpha | `TFS/modules-template-editor.html`, `TFS/mobile/modules-template-editor.html` | `pack/screens/modules-template-editor.md` | TFV2-0289 (BACKLOG-v2, branch only); TEMPO-B04-04 | `apps/web/app/(tempo)/templates/editor/[id]/page.tsx` | **EXISTS** |  |
| modules-template-sketch | alpha | `TFS/modules-template-sketch.html`, `TFS/mobile/modules-template-sketch.html` | `pack/screens/modules-template-sketch.md` | TFV2-0290 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/templates/sketch/page.tsx` | **EXISTS** | Outline -> coach proposal; nothing saves until Accept. |
| settings-profile | alpha | `TFS/settings-profile.html`, `TFS/mobile/settings-profile.html` | `pack/screens/settings-profile.md` | TFV2-0308 (BACKLOG-v2, branch only); TEMPO-B04-06, B05-06 | `apps/web/app/(tempo)/settings/profile/page.tsx` | **EXISTS** | Delete account behind typed confirm, 30-day grace. |
| settings-preferences | alpha | `TFS/settings-preferences.html`, `TFS/mobile/settings-preferences.html` | `pack/screens/settings-preferences.md` | TFV2-0309 (BACKLOG-v2, branch only); TEMPO-B04-07, B05-06 | `apps/web/app/(tempo)/settings/preferences/page.tsx` | **EXISTS** | Theme / dyslexia font / text size. G22: device vs account storage OPEN. |
| settings-privacy | alpha | `TFS/settings-privacy.html`, `TFS/mobile/settings-privacy.html` | `pack/screens/settings-privacy.md` | TFV2-0310 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/settings/privacy/page.tsx` | **EXISTS** |  |
| settings-memory | alpha | `TFS/settings-memory.html`, `TFS/mobile/settings-memory.html` | `pack/screens/settings-memory.md` | TFV2-0224 (BACKLOG-v2, branch only); TEMPO-B03-08/09, B05-07 | `apps/web/app/(tempo)/settings/memory/page.tsx` | **EXISTS** |  |
| settings-memory-import | alpha | `TFS/settings-memory-import.html`, `TFS/mobile/settings-memory-import.html` | `pack/screens/settings-memory-import.md` | TFV2-0225 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/settings/memory/import/page.tsx` | **EXISTS** |  |
| settings-ask-founder | alpha | `TFS/settings-ask-founder.html`, `TFS/mobile/settings-ask-founder.html` | `pack/screens/settings-ask-founder.md` | TFV2-0291 (BACKLOG-v2, branch only) | `apps/web/app/(tempo)/ask-founder/page.tsx` | **EXISTS** |  |
| settings-byok | Gen 1 | `TFS/settings-byok.html`, `TFS/mobile/settings-byok.html` | `pack/screens/settings-byok.md` | TFV2-0364 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 1. Masked keys only, test, delete. |
| billing-billing | alpha | `TFS/billing-billing.html`, `TFS/mobile/billing-billing.html` | `pack/screens/billing-billing.md` | TFV2-0284 (BACKLOG-v2, branch only); TEMPO-B04-08, #473 | `apps/web/app/(tempo)/billing/page.tsx` | **EXISTS** | Design route `/settings/billing`; code route `/billing`. Real plan only, no invented price (prices OPEN). |
| billing-trial-end | alpha | `TFS/billing-trial-end.html`, `TFS/mobile/billing-trial-end.html` | `pack/screens/billing-trial-end.md` | TFV2-0285 (BACKLOG-v2, branch only); #473 | `apps/web/app/(bare)/billing/trial-end/page.tsx` | **EXISTS** |  |
| billing-family-plan | Gen 2 | `TFS/billing-family-plan.html`, `TFS/mobile/billing-family-plan.html` | `pack/screens/billing-family-plan.md` | TFV2-0453 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. |
| public-landing | alpha | `TFS/public-landing.html`, `TFS/mobile/public-landing.html` | `pack/screens/public-landing.md` | TFV2-0303 (BACKLOG-v2, branch only); #1206, #751, #752 | `apps/web/app/page.tsx` | **EXISTS** | `LandingPage` + en/he copy. SCHEMA OQ3: coming-soon may replace landing until launch. Hero motion must play once. |
| public-about | alpha | `TFS/public-about.html`, `TFS/mobile/public-about.html` | `pack/screens/public-about.md` | TFV2-0304 (BACKLOG-v2, branch only) | `apps/web/app/about/page.tsx` | **EXISTS** | screens.json says "not yet": stale, route exists. |
| public-changelog | alpha | `TFS/public-changelog.html`, `TFS/mobile/public-changelog.html` | `pack/screens/public-changelog.md` | TFV2-0305 (BACKLOG-v2, branch only) | `apps/web/app/changelog/page.tsx` | **EXISTS** | screens.json says "not yet": stale, route exists. |
| system-offline | alpha | `TFS/system-offline.html`, `TFS/mobile/system-offline.html` | `pack/screens/system-offline.md` | TFV2-0313 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | No service worker / offline page in `apps/web`. |
| system-empty-states | alpha | `TFS/system-empty-states.html`, `TFS/mobile/system-empty-states.html` | `pack/screens/system-empty-states.md` | TFV2-0315 (BACKLOG-v2, branch only); #469 | `apps/web/app/(tempo)/empty-states/page.tsx` | **EXISTS** | Internal gallery; #469 asks keep-or-remove from nav. Watercolour allowed here. |
| mobile-today | MVP | `TFS/mobile-today.html`, `TFS/mobile/mobile-today.html` | `pack/screens/mobile-today.md` | TFV2-0322 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/(tabs)/today.tsx` | **EXISTS** | NativeWind 4 / Tailwind 3: tokens via `apps/mobile/tailwind.config.js` (still v3 rust palette). |
| mobile-capture | MVP | `TFS/mobile-capture.html`, `TFS/mobile/mobile-capture.html` | `pack/screens/mobile-capture.md` | TFV2-0323 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/capture.tsx` | **EXISTS** |  |
| mobile-coach | MVP | `TFS/mobile-coach.html`, `TFS/mobile/mobile-coach.html` | `pack/screens/mobile-coach.md` | TFV2-0324 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/(tabs)/coach.tsx` | **EXISTS** |  |
| mobile-voice-call | MVP | `TFS/mobile-voice-call.html`, `TFS/mobile/mobile-voice-call.html` | `pack/screens/mobile-voice-call.md` | TFV2-0325, TFV2-0389 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/voice-call.tsx` | **EXISTS** | Says plainly "not connected" until voice is live. |
| mobile-tasks | MVP | `TFS/mobile-tasks.html`, `TFS/mobile/mobile-tasks.html` | `pack/screens/mobile-tasks.md` | TFV2-0326 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/(tabs)/tasks.tsx` | **EXISTS** |  |
| mobile-notes | MVP | `TFS/mobile-notes.html`, `TFS/mobile/mobile-notes.html` | `pack/screens/mobile-notes.md` | TFV2-0327 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/(tabs)/notes.tsx` | **EXISTS** | G5: "notes" vs "pages" naming. |
| mobile-journal | MVP | `TFS/mobile-journal.html`, `TFS/mobile/mobile-journal.html` | `pack/screens/mobile-journal.md` | TFV2-0328 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/journal.tsx` | **EXISTS** |  |
| mobile-habits | MVP | `TFS/mobile-habits.html`, `TFS/mobile/mobile-habits.html` | `pack/screens/mobile-habits.md` | TFV2-0329 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/habits.tsx` | **EXISTS** |  |
| mobile-calendar | MVP | `TFS/mobile-calendar.html`, `TFS/mobile/mobile-calendar.html` | `pack/screens/mobile-calendar.md` | TFV2-0330 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/calendar.tsx` | **EXISTS** |  |
| mobile-routines | MVP | `TFS/mobile-routines.html`, `TFS/mobile/mobile-routines.html` | `pack/screens/mobile-routines.md` | TFV2-0331 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/routines.tsx` | **EXISTS** |  |
| mobile-templates | MVP | `TFS/mobile-templates.html`, `TFS/mobile/mobile-templates.html` | `pack/screens/mobile-templates.md` | TFV2-0332 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/templates.tsx` | **EXISTS** |  |
| mobile-settings | MVP | `TFS/mobile-settings.html`, `TFS/mobile/mobile-settings.html` | `pack/screens/mobile-settings.md` | TFV2-0333 (BACKLOG-v2, branch only) | `apps/mobile/app/(tempo)/settings.tsx` | **EXISTS** |  |
| mobile-onboarding | MVP | `TFS/mobile-onboarding.html`, `TFS/mobile/mobile-onboarding.html` | `pack/screens/mobile-onboarding.md` | TFV2-0334 (BACKLOG-v2, branch only) | `apps/mobile/app/(auth)/onboarding.tsx` | **EXISTS** | Scenes allowed (onboarding). #425: remove password sign-in on mobile. |
| mobile-study-decks | Gen 1 | `TFS/mobile-study-decks.html`, `TFS/mobile/mobile-study-decks.html` | `pack/screens/mobile-study-decks.md` | TFV2-0343 (BACKLOG-v2, branch only); #1125 (notebook study tools, different scope) | none | **TICKETED-NEW** | Gen 1. |
| mobile-study-review | Gen 1 | `TFS/mobile-study-review.html`, `TFS/mobile/mobile-study-review.html` | `pack/screens/mobile-study-review.md` | TFV2-0344 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 1. |
| mobile-study-test | Gen 1 | `TFS/mobile-study-test.html`, `TFS/mobile/mobile-study-test.html` | `pack/screens/mobile-study-test.md` | TFV2-0345 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 1. |
| mobile-study-stats | Gen 1 | `TFS/mobile-study-stats.html`, `TFS/mobile/mobile-study-stats.html` | `pack/screens/mobile-study-stats.md` | TFV2-0346 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 1. |
| mobile-enable-push | Gen 2 | `TFS/mobile-enable-push.html`, `TFS/mobile/mobile-enable-push.html` | `pack/screens/mobile-enable-push.md` | TFV2-0428 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. |
| mobile-notification-prefs | Gen 2 | `TFS/mobile-notification-prefs.html`, `TFS/mobile/mobile-notification-prefs.html` | `pack/screens/mobile-notification-prefs.md` | TFV2-0429 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. |
| desktop-settings | Gen 2 | `TFS/desktop-settings.html`, `TFS/mobile/desktop-settings.html` | `pack/screens/desktop-settings.md` | TFV2-0423 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. No desktop shell in the workspace (SLOTS.md:54 "Desktop shell: UNKNOWN"). |
| desktop-onboarding | Gen 2 | `TFS/desktop-onboarding.html`, `TFS/mobile/desktop-onboarding.html` | `pack/screens/desktop-onboarding.md` | TFV2-0424 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. No desktop shell. |
| marketplace-marketplace | Gen 2 | `TFS/marketplace-marketplace.html`, `TFS/mobile/marketplace-marketplace.html` | `pack/screens/marketplace-marketplace.md` | TFV2-0409 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. |
| marketplace-plugin-detail | Gen 2 | `TFS/marketplace-plugin-detail.html`, `TFS/mobile/marketplace-plugin-detail.html` | `pack/screens/marketplace-plugin-detail.md` | TFV2-0410 (BACKLOG-v2, branch only) | none | **TICKETED-NEW** | Gen 2. |
| admin-approvals (export only, not in screens.json) | alpha (EXTRAPOLATED) | `TFS/admin-approvals.html` (no mobile file) | none | #1275 TEMPO-KB-BETA-QUEUE-UI (open, kitchen-kb), #1178 | `apps/web/app/(tempo)/admin/approvals/page.tsx` | **EXISTS** | Where Amit approves beta testers. Uses `components/approval/AdminApprovals.tsx`. PRD OQ4 asked for an alpha ticket; #1275 is the closest live one. |

**Code routes with no design screen.** Leave their layout alone; give them the new skin only through shared tokens and shell. A real redesign needs Amit and a ticket. Never invent one.
- With a ticket on `integration`: `/tasks/priority`, `/tasks/energy`, `/tasks/checklists` (TEMPO-B02-07/08/09), `/tracking` (TEMPO-B02-05).
- Without any ticket: `/settings` index, `/settings/integrations`, `/settings/passkeys`, `/p/[pageId]` (redirects to `/notes/[id]`), `/week` index, `/dashboard`, `/terms`, `/privacy`, `/success`, `/page1-3`, `/checkout` (API route only). Mobile: `paywall`, `accessibility`, `breathwork`, `movement`, `session-player`, `tracking`, `page/[id]`, `(authenticated)/*`.

## 3. Duplicates and variants (same screen, several files)

- **Web vs phone:** each of the 85 ids has `TFS/<id>.html` (1280 px) and `TFS/mobile/<id>.html` (390 px). For the 66 web screens, the phone file is a reflow of the same screen: rail folded into the tab bar, columns stacked. Build them as one responsive route. For the 19 `mobile-*` ids, the phone file is the real design and the web file is a reflowed copy; build those in Expo.
- **The same screen on both platforms** (two routes, one design idea; share copy and states):
  - today-today / mobile-today
  - chat-coach-thread / mobile-coach
  - chat-voice-call / mobile-voice-call
  - tasks-tasks-list / mobile-tasks
  - notes-notes-list / mobile-notes
  - today-journal / mobile-journal
  - habits-habits / mobile-habits
  - calendar-calendar / mobile-calendar
  - habits-routines + habits-routine-detail / mobile-routines
  - modules-templates / mobile-templates
  - settings-* / mobile-settings
  - sign-in-onboarding / mobile-onboarding / desktop-onboarding
  - settings-preferences / desktop-settings
  - today-notifications / mobile-notification-prefs (the prefs half)
  - today-brain-dump / mobile-capture (the quick-capture half)
- **States in one file:** each export file uses `?state=default|empty|loading|error|offline` (plus extras such as `?view=crisis` and `?state=undo`) and `?lang=he`. These are one screen each; do not make separate routes.
- **Same route, two design screens:**
  - `chat-coach-panel` (panel inside `/today`) and `chat-coach-thread` (`/coach`) share `CoachChat` and the proposal cards.
  - `today-today` and `/dashboard` (the design says Today is the dashboard).
  - `notes-page-editor` and `/p/[pageId]` (redirect).
  - `search-command-palette` exists as a page (`/command`) and as the Ctrl K overlay (`components/tempo/CommandPalette.tsx`).
- **Marketing pages:** `public-coming-soon` and `public-landing` are alternatives. SCHEMA open question 3 asks whether coming-soon replaces the landing until launch. `TFS/index.html` (167 KB) is the landing again under the catalogue name; skip it. `pack/reference/A-ukiyo-e-glass.html` is the landing mock-up (the "identical" target).
- **Catalogue pages (not product screens; never build them):** `TFS/all-screens.html`, `TFS/screens.html`, `TFS/index.html`, `TFS/mobile/index.html`.
- **Older copies of the same specs:** `screens-tempo-flow-2026-11-02/screens/*.md` (82 specs). The pack copies them word for word under its 8 Nov design layer, and `r2/spec-*.md` repeats the pack specs. Use only `pack/screens/*.md`.

## 4. Proposed PR order

Each "PR" here is one factory loop: a set of small ticket PRs (each at most 3 files + 1 test, branch `t/<issue>-<slug>`, draft) merged into `batch/<loop-id>`, then one batch PR into `integration` with one CodeRabbit review (`factory/LOOP.md`). Every reskin is presentation only: same hooks and data, and no `convex/**` change (`AGENTS.md:86`). **Before PR 1, each TFV2 ticket used must be filed as a GitHub issue with the 11 fields.** Today the tickets are not issues.

Every ticket must read: `docs/design/zen/RULES.md`, `docs/design/zen/DESIGN.md`, `docs/design/zen/SCHEMA.md`, `docs/design/zen/html/assets/tokens.css`, plus each of its screens' `screens/<id>.md` and `html/<id>.html` (and `html/mobile/<id>.html`).

| # | PR (loop) | Screens | Extra design files to read | What changes |
|---|---|---|---|---|
| 0 | **docs: add the Tempo zen design set** (docs only, no ticket) | none | n/a | Commits the files listed below into `docs/design/zen/`. Adds a short `README.md` saying `docs/design/v3` is superseded (move it to `_to_delete` only if Amit says so). |
| 1 | **Foundation: tokens + fonts** | system-empty-states (proof page) | `html/assets/tokens.json`, `HANDOUT.md` §3 | Swap the `--tp-*` values in `globals.css` (light + dark) to theme A. Fold `tempo-flow-tokens.css` into the global set. Update `packages/ui/src/theme/tokens.ts` and the mobile `tailwind.config.js` (separate ticket). Add the Atkinson Hyperlegible font (OFL). Body font stays Source Sans 3 (conflict C4). Theme B (`data-skin="sumi"`) not in scope. |
| 2 | **Foundation: glass surfaces + shell + brand** | search-command-palette, chat-coach-panel | `html/assets/brand/*.svg`, `tempo-kit-svg.html` | Glass on floating chrome only (top bar, palette, coach button, sheets, toasts), with a solid fallback and `prefers-reduced-transparency`. New `Logo` (T-metronome, always still) and `MascotStatus` (28/64 px, always with a word, 240 ms cross-fade) per `SCHEMA.md` §4. |
| 3 | **Foundation: motion rules** | public-coming-soon (fix only) | `WAVES.md`, `VERIFICATION-LOOPS.md`, `verify/verify-polish.mjs` | Global reduced-motion switch-off. In-app 120–180 ms, cap 250 ms, transform and opacity only. Remove steady loops under 11 s: caret blink 1 s (`tempo.css:363`), typing dots 1.2 s (`tempo.css:1168`; make them uneven and stop after 20 s, "Thinking…" under reduced motion), skeleton shimmer (`tempo.css:465`, G11), `animate-spin`/`animate-pulse` loaders (37 hits), coming-soon demo every 5.2 s (`ComingSoonEffects.tsx:6`). Add one browser test: at 10 s, no infinite animation under 11 s. Add `WaveBand` and `MascotScene` (marketing and onboarding only). |
| 4 | **Sign-in and onboarding** | sign-in-sign-in, sign-in-sign-up, sign-in-link-sent (→ `/sign-in/verify`), sign-in-approval-pending, sign-in-onboarding | `reference/A-hebrew-hero.html` (RTL check) | Use the 6-digit code wording (conflict C1), never magic link. Add the $1 trial secondary button only where the spec has it. |
| 5 | **Today loop** | today-today, today-brain-dump, notes-daily-note, today-journal, today-insights | `WAVES.md` (still band) | Today: mascot 64 px, overwhelm band, at most 4 big things (H11, EXTRAPOLATED). |
| 6 | **Coach and history** | chat-coach-thread (→ `/coach`), chat-coach-history, today-activity, today-notifications, search-search | — | Crisis card stays plain (R7). User messages on an indigo wash. |
| 7 | **Notes** | notes-notes-list, notes-page-editor, notes-weekly-page | — | No washes behind the editor. |
| 8 | **Tasks, nags and goals** | tasks-tasks-list, tasks-nags (→ `/settings/nags`), tasks-goals, tasks-goal-detail, tasks-goals-progress | — | Sub-views `/tasks/priority`, `/tasks/energy`, `/tasks/checklists` take the skin only. |
| 9 | **Projects and calendar** | tasks-projects, tasks-project-detail, tasks-project-kanban, calendar-calendar, calendar-plan | — | Kanban moves by buttons. |
| 10 | **Habits and routines** | habits-habits, habits-habit-detail, habits-routines, habits-routine-detail | — | Habit detail: no "streak lost" wording (conflict C6). |
| 11 | **Templates** | modules-templates, modules-template-builder, modules-template-run, modules-template-editor, modules-template-sketch | — | — |
| 12 | **Modules and settings A** | modules-modules, modules-module-preview, settings-profile, settings-preferences, settings-privacy | — | Preferences: theme, dyslexia font, text size. |
| 13 | **Settings B, billing, admin** | settings-memory, settings-memory-import, settings-ask-founder, billing-billing (→ `/billing`), billing-trial-end, admin-approvals | — | Billing shows the real plan only (prices OPEN). |
| 14 | **Marketing pages** | public-landing, public-about, public-changelog, public-contact | `reference/A-ukiyo-e-glass.html`, `examples/*.html` | Marketing motion and depth rules (R15, R16). Scenes play once when 35% visible. |
| 15 | **Mobile A** (Expo) | mobile-today, mobile-capture, mobile-coach, mobile-tasks, mobile-notes | `html/mobile/mobile-*.html`, `html/assets/mobile.css` | Needs the mobile token ticket from PR 1. |
| 16 | **Mobile B** | mobile-journal, mobile-habits, mobile-calendar, mobile-routines, mobile-templates, mobile-settings | same | — |
| 17 | **Onboarding (phone) and voice** | mobile-onboarding, mobile-voice-call, chat-voice-call (Gen 1) | same | Voice audio bars must stop (4 runs). #865 and #866 are on HOLD. |
| 18 | **New alpha routes** (TICKETED-NEW) | notes-new-page, tasks-task-sheet, system-offline | — | Needs GitHub issues first. Any backend goes through an InsForge port ticket. |
| 19 | **Gen 1 new** | settings-byok, mobile-study-decks, mobile-study-review, mobile-study-test, mobile-study-stats | — | Later. |
| 20 | **Gen 2 new** | billing-family-plan, mobile-enable-push, mobile-notification-prefs, marketplace-marketplace, marketplace-plugin-detail (+ desktop-settings, desktop-onboarding once a desktop shell exists) | — | Later. |
| — | **Blocked** | public-pricing (OPEN) | — | Needs a ticket and Amit's prices first. |

### Design files to commit (PR 0) — about 5.7 MB, no file over 2 MB

All go into `docs/design/zen/`. Keep the export's own folder layout under `html/` so the relative `assets/` links still work.

| Commit as | From | Size |
|---|---|---|
| `RULES.md`, `DESIGN.md`, `SCHEMA.md`, `WAVES.md`, `VERIFICATION-LOOPS.md`, `screens.json`, `verify/verify-polish.mjs` | `pack/` | ~0.15 MB |
| `HANDOUT.md` | `TFS/DESIGN.md` (9 Nov screen handout; renamed so it doesn't clash with `pack/DESIGN.md`) | 22 KB |
| `screens/*.md` (85 specs) | `pack/screens/` | 1.18 MB |
| `html/<id>.html` (85 screens + `admin-approvals.html`) | `TFS/*.html`, without `all-screens`, `screens` and `index` | 3.58 MB |
| `html/mobile/mobile-*.html` (19 native phone designs only) | `TFS/mobile/` | 0.38 MB |
| `html/assets/` (tokens.css/json, tp-app.css/js, tp-polish.css/js, mobile.css, brand SVGs: logo a/b/ink and 4 mascot states) | `TFS/assets/` | 0.16 MB |
| `reference/A-ukiyo-e-glass.html`, `reference/A-hebrew-hero.html`, `kit/tempo-kit-svg.html`, `kit/WAVES-sheet.html` | `pack/reference/`, `r2/` | ~0.39 MB |

**Skip:**
- the 66 reflowed phone copies (build the web route responsively instead)
- every PNG (`A-ukiyo-e-glass.png` 5.3 MB, `B-sumi-e.png` 6.0 MB, `r2` screenshots)
- `B-sumi-e.html` (theme B not chosen)
- `pack/examples/` (optional, 0.49 MB; only PR 14 needs it, so add it there if wanted)
- everything in `open-design-shepherd-2026-11-08/` (working files, zips, OmniAgent)
- the `sogni-*.json` files
- `screens-tempo-flow-2026-11-02/` (superseded by `pack/screens`)

If 5.7 MB is too big for one PR, split it into two: (a) docs + specs + assets, (b) HTML.

## 5. Counts and OPEN list

| Status | Count | Screens |
|---|---|---|
| EXISTS | 70 | 69 from `screens.json` + `admin-approvals` |
| TICKETED-NEW | 15 | notes-new-page, tasks-task-sheet, system-offline, settings-byok, billing-family-plan, mobile-study-decks, mobile-study-review, mobile-study-test, mobile-study-stats, mobile-enable-push, mobile-notification-prefs, desktop-settings, desktop-onboarding, marketplace-marketplace, marketplace-plugin-detail |
| OPEN | 1 | public-pricing |
| **Total** | **86** | |

By release: alpha 60 (59 + admin), MVP 13, Gen 1 6, Gen 2 7.

- **OPEN (no ticket):** `public-pricing`. Issue #1208 exists but is labelled `superseded-by-v5`.
- **EXISTS but with no design ticket.** They have a route, but you need a ticket before you redesign them:
  - `public-coming-soon`: already reskinned in the repo, needs only the motion fix.
  - `public-contact`: #497 covers only a proof line.
  - `admin-approvals`: it has #1275, a kitchen-kb issue, not a screen ticket.
- **Strict reading, EXTRAPOLATED.** Suppose only tickets on `integration` or open GitHub issues count. Then all 15 TICKETED-NEW screens become OPEN, giving 16 OPEN. That matters because Codex Cloud builds from issues.

## 6. Conflicts (newest wins)

| # | Conflict | Older | Newer, which wins | Action |
|---|---|---|---|---|
| C1 | Sign-in method | `pack/RULES.md` R10 (8 Nov): magic link only, "Link sent" screen | Amit 4 Dec (#2083): InsForge 6-digit email code; code already does this (`sign-in/verify/page.tsx`) | Design "enter code" screens. `pack/RULES.md` R10 and `HARD_RULES`/PRD need docs-sync (#2083 is open). |
| C2 | Tickets for screens | `screens.json` / 2 Nov map: "every screen backed by a ticket in BACKLOG-v2" | BACKLOG-v2 PR #1352 closed unmerged 20 Nov; `integration` has only B01–B05 tickets | File GitHub issues before building. |
| C3 | Route existence | `screens.json` `code_on_integration` (2 Nov) | Repo 2 Dec: `about`, `changelog`, `sign-in/verify`, `/billing`, `/settings/nags`, `/coach` now exist | Use the table above, not `screens.json`. |
| C4 | Body font | `HARD_RULES.md:192` "Body: Inter"; `:194` OpenDyslexic for dyslexia mode | `pack/DESIGN.md` and the code: Source Sans 3 body; Atkinson Hyperlegible for dyslexia mode (code has both) | Keep Source Sans 3. HARD_RULES needs docs-sync (2 Nov G4). |
| C5 | In-app motion length | `pack/DESIGN.md`/`RULES.md` H2: ≤ 250 ms | `TFS/DESIGN.md` §9 (9 Nov): 120–180 ms | Use 120–180 ms, never over 250. |
| C6 | Habit streaks | TEMPO-B01-08: "current and longest streak" | `RULES.md` R5 and `HARD_RULES.md` §1: never shame, no "streak lost" | Show counts with no loss wording; Amit to confirm whether "streak" may appear at all. |
| C7 | Steady loops under 11 s | Code: caret 1 s, typing dots 1.2 s, shimmer, spinners, coming-soon demo 5.2 s; `pack/DESIGN.md` itself says demo auto-advances "every 5.2 s" and dots run a 1.4 s cycle | Amit's standing rule: nothing loops a steady beat under 11 s; play once and settle | Demo plays once or manual-only. Dots stop (or become "Thinking…"). Remove the loops in PR 3. `tf-bob 11s … alternate` (coming-soon) is right at the limit with even keyframes; R1 says even keyframes fail, so make it uneven. |
| C8 | Design route names | Specs: `/coach/[threadId]`, `/nags`, `/settings/billing`, `/notes/new`, `(marketing)/…`, `link-sent`, `approval-pending` | Code: `/coach`, `/settings/nags`, `/billing`, none, root pages, `/sign-in/verify`, `WaitingForApproval` component | Map to existing routes (Amit's rule). New routes only through a ticket. |
| C9 | Release of mobile | Backlog: mobile = Gen 1 | Amit 5 Nov ladder: mobile = MVP (study = Gen 1, push = Gen 2) | Ladder wins (as `screens.json` `release`). |
| C10 | Theme A vs B | `RULES.md` H9: A default, EXTRAPOLATED | 4 Dec session log: A confirmed for marketing (UNVERIFIED) | Build A; B out of scope. Amit to confirm A for the app and log it in `docs/DECISIONS.md`. |
| C11 | Prices / payments | Repo $10/$20/$40 | Amit 25 Oct $20/$50; #2083 (4 Dec): Whop vs Paddle still open | Pricing stays OPEN; billing shows the real plan only. |
| C12 | Coach panel width | `DESIGN.md`/token 400 px | TFV2-0200: 360 px (2 Nov G2, never answered) | Keep 400 px (design is newer than the backlog); flag. |
| C13 | Repo design docs | `docs/design/v3/*` (12 Oct, rust accent `#A3461F`), cited by `HARD_RULES` §7 as "Soft Editorial" | `pack/DESIGN.md` (8 Nov) retires the rust accent | Commit the zen set; mark v3 superseded; HARD_RULES §7 needs docs-sync. |

Still unanswered from the sources: 2 Nov G1–G23 (`screens-tempo-flow-2026-11-02/OPEN-QUESTIONS.md`) and PRD open questions 1–8 (`pack/PRD-TEMPO-FLOW-SCREENS.md:229-238`).
