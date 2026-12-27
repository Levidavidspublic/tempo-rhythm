# Tempo Flow - design system and screen handout

## White and indigo · 27 December 2026

Use white and indigo blue by day and night, inspired by Japanese wave and waterfall prints. Use original artwork only. No cream, parchment, orange or terracotta. Pair every state with words or a mark. Reserve red for danger. Text needs 4.5:1 contrast, large text and meaningful marks 3:1.

The values in `apps/web/app/globals.css` supersede all earlier colour directions and variants below. Use `--tp-*` names. Run `bun scripts/sync-colours.ts --write` to refresh mirrors.

The desk uses sunken, the sheet ground, and cards and floating surfaces paper. Shadows use day ink. Use ink or muted ink for small text on the accent wash. The mark is indigo on white.

Drawing pigments only, the same by day and night. Never place small text on them.

- `--tp-foam` · `#FFFFFF`
- `--tp-mist` · `#DCEAF5`
- `--tp-water` · `#5C97CC`
- `--tp-wave` · `#2F6CAB`
- `--tp-indigo` · `#1F4E8C`
- `--tp-deep` · `#163A6B`

| Token | Day | Night |
| --- | --- | --- |
| `--tp-ground` | `#F3F8FC` | `#0A182B` |
| `--tp-paper` | `#FFFFFF` | `#12263F` |
| `--tp-sunken` | `#E3EDF6` | `#071220` |
| `--tp-hover` | `#E8F1F9` | `#1A3352` |
| `--tp-ink` | `#10233F` | `#EAF3FB` |
| `--tp-ink-muted` | `#3F5877` | `#A9C3DD` |
| `--tp-ink-subtle` | `#4F6886` | `#93AEC9` |
| `--tp-line` | `#D3E0EC` | `#27436A` |
| `--tp-line-strong` | `#A9BFD5` | `#3F6190` |
| `--tp-line-control` | `#6481A0` | `#6F93BC` |
| `--tp-accent` | `#1F4E8C` | `#9CC8EE` |
| `--tp-on-accent` | `#FFFFFF` | `#0A182B` |
| `--tp-accent-wash` | `#DCEAF5` | `#1B3A5F` |
| `--tp-done` | `#2A6650` | `#8FD0B5` |
| `--tp-done-wash` | `#DFEFE9` | `#12362F` |
| `--tp-info` | `#2A5F96` | `#9CC8EE` |
| `--tp-info-wash` | `#DCEAF5` | `#1B3A5F` |
| `--tp-caution` | `#735200` | `#E3C56B` |
| `--tp-caution-wash` | `#F5EDD2` | `#33301A` |
| `--tp-danger` | `#A3262E` | `#F2A0A6` |
| `--tp-danger-wash` | `#F8E1E3` | `#3E1F2B` |
| `--tp-glass-solid` | `#FFFFFF` | `#12263F` |
| `--tp-input` | `#FFFFFF` | `#12263F` |
| `--tp-card` | `#FFFFFF` | `#12263F` |
| `--tp-floating` | `#FFFFFF` | `#12263F` |
| `--tp-edge-light` | `#FFFFFF` | `#3F6190` |
| `--tp-edge-dark` | `#A9BFD5` | `#071220` |
| `--tp-well` | `#E3EDF6` | `#071220` |
| `--tp-soft` | `#E8F1F9` | `#1A3352` |
| `--tp-seal` | `#1F4E8C` | `#9CC8EE` |
| `--tp-on-seal` | `#FFFFFF` | `#0A182B` |
| `--tp-sakura` | `#1F4E8C` | `#9CC8EE` |
| `--tp-sakura-chip` | `#DCEAF5` | `#1B3A5F` |
| `--tp-on-sakura-chip` | `#10233F` | `#EAF3FB` |
| `--tp-sakura-wash` | `#DCEAF5` | `#1B3A5F` |
| `--tp-wave-wash` | `#2F6CAB` | `#5C97CC` |
| `--tp-wave-light` | `#5C97CC` | `#27436A` |
| `--tp-wood` | `#DCEAF5` | `#DCEAF5` |
| `--tp-wood-dark` | `#5C97CC` | `#5C97CC` |
| `--tp-highlight` | `#FFFFFF` | `#FFFFFF` |
| `--tp-shade` | `#10233F` | `#10233F` |

> **This is the design document that counts (26 December 2026).** The Workspace uses its colours. `docs/design/v3/DESIGN.md` is replaced.
> The drawing Amit approved on 24 December, [`docs/contracts/look/tempo.html`](../../contracts/look/tempo.html), is newer. Where it differs from this file, the drawing wins (EXTRAPOLATED). Section 0 says how.

## 0. What changed since this file was written

| Subject | Now | Replaced below |
|---|---|---|
| Language | English only | every Hebrew and right-to-left line: sections 3, 5, 7, 10, 12 |
| Sign-in | A code by email | rule 2 in section 4, "magic link only" |
| Components | shadcn/ui parts, in our look. A part that still looks like the shadcn default is not finished | section 8 as a list of hand-made parts |
| Material | Four layers and no more: desk, sheet, card, what floats. One light from above left. Every shadow has two parts, in warm ink. Fine paper grain that never moves. Most sections have no box. No card inside a card | "one soft shadow" in section 3 |
| Ground colours | See the provisional palette above | Section 3 |
| The day | A wooden rule with quarter hours. The indigo weight on it is now. A block is as long as its time. Free time is drawn | not here before |
| Today | The coach speaks first, in one or two sentences. Three things as rows. Only the first one opens | the Today screen in section 11 |
| Coach | One message box. The answer is plain text on the sheet. Only the person's own message has a soft background | the chat screens in section 11 |
| Menu | Six places, agent rooms, what needs a yes, and More | the rail and the tab bar in section 5 |
| Text size | Body 17, small 15, never under 13 | not here before |
| Movement | Nothing repeats in a rhythm. A finished task gets one ink stroke, once | "slow breath" in section 2, inside the app |

How a screen gets its polish, and what counts as "still looks like HTML", is in [`week-28-dec.md`](../../contracts/week-28-dec.md), section 3.

Everything else in this file still holds: ink, the one indigo action on each screen, the seal used like a stamp, the words we never use, and the accessibility rules. The full polish rules are in [`tempo-wave.md`](../../contracts/tempo-wave.md), sections 8 and 8b.

Zen-calme interface for a planning app that paces work to a person's energy.
This file is the single design reference for the built screens: tokens, rules,
both editions, and the full inventory with file paths.

- **Web edition** - 85 screens at `./<screen-id>.html`, 1280 px baseline, app shell with rail.
- **Mobile edition** - 85 screens at `./mobile/<screen-id>.html`, 390 px baseline.
  - 19 are native mobile designs (PRD platform: mobile).
  - 66 are the web screens reflowed: rail folded into the tab bar, board and
    two-column surfaces stacked, wide toolbars wrapped, controls at 44 px or more.
- **Shared layer** - `assets/` (styles, scripts, tokens, brand files).
- **Catalogues** - `all-screens.html` (previews, EN/HE, web/mobile switch),
  `screens.html` (build index), `mobile/index.html` (phone hub).

## 1. Where this comes from, and what wins

Authority order, highest first:

1. `design-pack/RULES.md` - hard constraints (magic link only, banned words, motion, RTL).
2. `spec-<screen>.md` - per-screen content, states and copy.
3. `examples/*.html` and `reference/*.html` - visual precedent.
4. `DESIGN.md` (this file) and `tokens.css`.
5. Chat conversation.

Anything not in the PRD is marked **EXTRAPOLATED** in its artifact JSON and in the
screen's review notes. Nothing invented is presented as PRD fact.

## 2. The idea

Tempo, not productivity. The interface behaves like a metronome set by the person:
a calm ground, one action allowed to pull forward, and everything else quiet.
Three materials carry the whole system:

- **Paper** - cool white and water-blue sheets, hairline rules, soft top-left light.
- **Ink** - indigo serif type for anything spoken; sans for anything operated.
- **Seal** - one vermilion accent, used like a stamp: never for buttons.

Motion is the third material: a slow breath (4-8 px drift) on decorative washes,
never on text, and always still under `prefers-reduced-motion`.

## 3. Tokens

Use the day and night values above.

Type: **Newsreader** (display and quotes), **Source Sans 3** (interface),
**IBM Plex Mono** (ids, times, counts). Hebrew: **Frank Ruhl Libre** for display,
**Assistant** for interface, with `dir="rtl"` and logical properties throughout.

Spacing runs on a 4 px base (`--tp-space-1..8`); radii are 4/8/12/16 with sheets at
20; one soft shadow, light from the top left.

## 4. Rules that shaped these screens

1. **One indigo action per screen.** Secondary actions are quiet outlines; destructive
   actions never use the seal as a fill.
2. **Magic link only.** No passwords, no social sign-in, no password field anywhere.
3. **Banned words.** failed, overdue, lost streak, hustle, crush it, proven, must -
   none appear in UI copy. See `#copy` for what replaced them.
4. **Marketing surface** - no wave and no watercolour behind content; art stays in
   the margins or above the fold.
5. **Never punish.** Empty, offline, trial-ending and approval-pending states are
   written as information, not as blame.
6. **OPEN vs EXTRAPOLATED** - every artifact states which parts of the screen came
   from the PRD (OPEN) and which were invented to complete a state (EXTRAPOLATED).

## 5. Layout and responsive behaviour

- Web shell: 240 px rail, 64 px top bar, content max 1200 px; review width 1280.
- Phone shell: single column, max 480 px, top bar 56 px, tab bar 64 px with five
  destinations. Two tab bars exist in the pack, both five slots:
  Today / Tasks / Pages / Calendar / More on the reflowed web screens, and
  Today / Tasks / Coach / Notes / More on the native mobile screens. The rail is
  removed entirely in the mobile edition; every rail destination stays reachable
  from the tab bar, cards and sheets.
- Reflow rules used by the 66 reflowed screens:
  - kanban board (`.tp-board`) becomes one vertical column of lists;
  - two-column surfaces (`.tp-blocksurface`, `.tp-choice`) stack;
  - stat groups go 2-up, never 4-up;
  - toolbars wrap and search takes the full row;
  - tables become cards (public landing, coming soon, index only);
  - bottom sheets (`.tp-sheet`) are the phone pattern for detail and create flows.
- Targets: 44 px minimum for any control, 56 px for tab bar items, 8 px minimum
  spacing between adjacent targets.
- No horizontal overflow at 390 or 1280, in either language.

## 6. Colour and emphasis discipline

Indigo is the only interactive colour: primary buttons, selected chips, focus rings,
links. The indigo seal is a brand stamp (logo, seal marks, one headline emphasis) and never
a status. Blue (`done`) is the only "positive state" colour and is always paired
with a word, never colour alone. Muted is for meta; if something matters, it is ink.

## 7. Copy rules {#copy}

- Verb first, sentence case, no exclamation marks.
- Time is described, not counted down: "in 20 minutes", "later today".
- Recoveries, not failures: "Moved to tomorrow" / "Paused for now" / "No streak to
  lose - pick it up when you are ready".
- Buttons name their outcome: "Start focus", "Save note", "Send link", "End trial".
- Hebrew is written, not translated: Frank Ruhl Libre / Assistant, RTL layout, and
  the same calm register. Numbers and Latin ids stay LTR inside RTL text.

## 8. Components in the kit

Buttons (primary, quiet, ghost, danger-quiet), chips and segmented controls, cards,
recessed rows, stat blocks, progress bars, dot rows (7/30 day), switches, fields,
sheets, toasts, empty blocks, the three-plane wash band, and the four mascot states
(steady, leaning, wobbly, resting - `assets/brand/mascot-*.svg`).

The mobile edition reuses the same components; the only structural additions are
the tab bar and the single-column board.

## 9. Motion

- Marketing: washes drift at most 8 px, 24-40 s cycles; no parallax on text.
- App: 120-180 ms ease for state change; no bouncing; toasts slide 8 px and fade.
- `prefers-reduced-motion: reduce` stops all drift, parallax and slide; nothing
  becomes unusable or loses meaning.

## 10. Accessibility

Skip link on every page, one `h1`, landmarks, labelled controls, `aria-pressed`
on toggles, visible focus rings (2 px indigo, 2 px offset), 4.5:1 body contrast,
status never colour-only, and `lang`/`dir` correct on both editions.

## 11. Screen inventory

Counts: 59 alpha, 13 MVP, 6 Gen 1,
7 Gen 2. Platform: 64 web,
19 mobile, 2 desktop.

| Screen | id | Area | Release | Platform | Files |
| --- | --- | --- | --- | --- | --- |
| [Coming Soon](#public-coming-soon) | `public-coming-soon` | Public site | alpha | web | [web](public-coming-soon.html) - [phone](mobile/public-coming-soon.html) |
| [Contact](#public-contact) | `public-contact` | Public site | alpha | web | [web](public-contact.html) - [phone](mobile/public-contact.html) |
| [Pricing](#public-pricing) | `public-pricing` | Public site | alpha | web | [web](public-pricing.html) - [phone](mobile/public-pricing.html) |
| [In Sign In](#sign-in-sign-in) | `sign-in-sign-in` | Sign-in | alpha | web | [web](sign-in-sign-in.html) - [phone](mobile/sign-in-sign-in.html) |
| [In Sign Up](#sign-in-sign-up) | `sign-in-sign-up` | Sign-in | alpha | web | [web](sign-in-sign-up.html) - [phone](mobile/sign-in-sign-up.html) |
| [In Link Sent](#sign-in-link-sent) | `sign-in-link-sent` | Sign-in | alpha | web | [web](sign-in-link-sent.html) - [phone](mobile/sign-in-link-sent.html) |
| [In Approval Pending](#sign-in-approval-pending) | `sign-in-approval-pending` | Sign-in | alpha | web | [web](sign-in-approval-pending.html) - [phone](mobile/sign-in-approval-pending.html) |
| [In Onboarding](#sign-in-onboarding) | `sign-in-onboarding` | Sign-in | alpha | web | [web](sign-in-onboarding.html) - [phone](mobile/sign-in-onboarding.html) |
| [Today](#today-today) | `today-today` | Today and reflection | alpha | web | [web](today-today.html) - [phone](mobile/today-today.html) |
| [Brain Dump](#today-brain-dump) | `today-brain-dump` | Today and reflection | alpha | web | [web](today-brain-dump.html) - [phone](mobile/today-brain-dump.html) |
| [Journal](#today-journal) | `today-journal` | Today and reflection | alpha | web | [web](today-journal.html) - [phone](mobile/today-journal.html) |
| [Insights](#today-insights) | `today-insights` | Today and reflection | alpha | web | [web](today-insights.html) - [phone](mobile/today-insights.html) |
| [Activity](#today-activity) | `today-activity` | Today and reflection | alpha | web | [web](today-activity.html) - [phone](mobile/today-activity.html) |
| [Notifications](#today-notifications) | `today-notifications` | Today and reflection | alpha | web | [web](today-notifications.html) - [phone](mobile/today-notifications.html) |
| [Coach Panel](#chat-coach-panel) | `chat-coach-panel` | Chat (coach) | alpha | web | [web](chat-coach-panel.html) - [phone](mobile/chat-coach-panel.html) |
| [Coach Thread](#chat-coach-thread) | `chat-coach-thread` | Chat (coach) | alpha | web | [web](chat-coach-thread.html) - [phone](mobile/chat-coach-thread.html) |
| [Coach History](#chat-coach-history) | `chat-coach-history` | Chat (coach) | alpha | web | [web](chat-coach-history.html) - [phone](mobile/chat-coach-history.html) |
| [Voice Call](#chat-voice-call) | `chat-voice-call` | Chat (coach) | Gen 1 | web | [web](chat-voice-call.html) - [phone](mobile/chat-voice-call.html) |
| [Notes List](#notes-notes-list) | `notes-notes-list` | Notes | alpha | web | [web](notes-notes-list.html) - [phone](mobile/notes-notes-list.html) |
| [Page Editor](#notes-page-editor) | `notes-page-editor` | Notes | alpha | web | [web](notes-page-editor.html) - [phone](mobile/notes-page-editor.html) |
| [New Page](#notes-new-page) | `notes-new-page` | Notes | alpha | web | [web](notes-new-page.html) - [phone](mobile/notes-new-page.html) |
| [Daily Note](#notes-daily-note) | `notes-daily-note` | Notes | alpha | web | [web](notes-daily-note.html) - [phone](mobile/notes-daily-note.html) |
| [Weekly Page](#notes-weekly-page) | `notes-weekly-page` | Notes | alpha | web | [web](notes-weekly-page.html) - [phone](mobile/notes-weekly-page.html) |
| [Tasks List](#tasks-tasks-list) | `tasks-tasks-list` | Tasks, goals, projects and nags | alpha | web | [web](tasks-tasks-list.html) - [phone](mobile/tasks-tasks-list.html) |
| [Task Sheet](#tasks-task-sheet) | `tasks-task-sheet` | Tasks, goals, projects and nags | alpha | web | [web](tasks-task-sheet.html) - [phone](mobile/tasks-task-sheet.html) |
| [Goals](#tasks-goals) | `tasks-goals` | Tasks, goals, projects and nags | alpha | web | [web](tasks-goals.html) - [phone](mobile/tasks-goals.html) |
| [Goal Detail](#tasks-goal-detail) | `tasks-goal-detail` | Tasks, goals, projects and nags | alpha | web | [web](tasks-goal-detail.html) - [phone](mobile/tasks-goal-detail.html) |
| [Goals Progress](#tasks-goals-progress) | `tasks-goals-progress` | Tasks, goals, projects and nags | alpha | web | [web](tasks-goals-progress.html) - [phone](mobile/tasks-goals-progress.html) |
| [Projects](#tasks-projects) | `tasks-projects` | Tasks, goals, projects and nags | alpha | web | [web](tasks-projects.html) - [phone](mobile/tasks-projects.html) |
| [Project Detail](#tasks-project-detail) | `tasks-project-detail` | Tasks, goals, projects and nags | alpha | web | [web](tasks-project-detail.html) - [phone](mobile/tasks-project-detail.html) |
| [Project Kanban](#tasks-project-kanban) | `tasks-project-kanban` | Tasks, goals, projects and nags | alpha | web | [web](tasks-project-kanban.html) - [phone](mobile/tasks-project-kanban.html) |
| [Nags](#tasks-nags) | `tasks-nags` | Tasks, goals, projects and nags | alpha | web | [web](tasks-nags.html) - [phone](mobile/tasks-nags.html) |
| [Calendar](#calendar-calendar) | `calendar-calendar` | Calendar and planning | alpha | web | [web](calendar-calendar.html) - [phone](mobile/calendar-calendar.html) |
| [Plan](#calendar-plan) | `calendar-plan` | Calendar and planning | alpha | web | [web](calendar-plan.html) - [phone](mobile/calendar-plan.html) |
| [Habits](#habits-habits) | `habits-habits` | Habits and routines | alpha | web | [web](habits-habits.html) - [phone](mobile/habits-habits.html) |
| [Habit Detail](#habits-habit-detail) | `habits-habit-detail` | Habits and routines | alpha | web | [web](habits-habit-detail.html) - [phone](mobile/habits-habit-detail.html) |
| [Routines](#habits-routines) | `habits-routines` | Habits and routines | alpha | web | [web](habits-routines.html) - [phone](mobile/habits-routines.html) |
| [Routine Detail](#habits-routine-detail) | `habits-routine-detail` | Habits and routines | alpha | web | [web](habits-routine-detail.html) - [phone](mobile/habits-routine-detail.html) |
| [Search](#search-search) | `search-search` | Search and navigation | alpha | web | [web](search-search.html) - [phone](mobile/search-search.html) |
| [Command Palette](#search-command-palette) | `search-command-palette` | Search and navigation | alpha | web | [web](search-command-palette.html) - [phone](mobile/search-command-palette.html) |
| [Modules](#modules-modules) | `modules-modules` | Modules and templates | alpha | web | [web](modules-modules.html) - [phone](mobile/modules-modules.html) |
| [Module Preview](#modules-module-preview) | `modules-module-preview` | Modules and templates | alpha | web | [web](modules-module-preview.html) - [phone](mobile/modules-module-preview.html) |
| [Templates](#modules-templates) | `modules-templates` | Modules and templates | alpha | web | [web](modules-templates.html) - [phone](mobile/modules-templates.html) |
| [Template Builder](#modules-template-builder) | `modules-template-builder` | Modules and templates | alpha | web | [web](modules-template-builder.html) - [phone](mobile/modules-template-builder.html) |
| [Template Run](#modules-template-run) | `modules-template-run` | Modules and templates | alpha | web | [web](modules-template-run.html) - [phone](mobile/modules-template-run.html) |
| [Template Editor](#modules-template-editor) | `modules-template-editor` | Modules and templates | alpha | web | [web](modules-template-editor.html) - [phone](mobile/modules-template-editor.html) |
| [Template Sketch](#modules-template-sketch) | `modules-template-sketch` | Modules and templates | alpha | web | [web](modules-template-sketch.html) - [phone](mobile/modules-template-sketch.html) |
| [Profile](#settings-profile) | `settings-profile` | Settings and memory | alpha | web | [web](settings-profile.html) - [phone](mobile/settings-profile.html) |
| [Preferences](#settings-preferences) | `settings-preferences` | Settings and memory | alpha | web | [web](settings-preferences.html) - [phone](mobile/settings-preferences.html) |
| [Privacy](#settings-privacy) | `settings-privacy` | Settings and memory | alpha | web | [web](settings-privacy.html) - [phone](mobile/settings-privacy.html) |
| [Memory](#settings-memory) | `settings-memory` | Settings and memory | alpha | web | [web](settings-memory.html) - [phone](mobile/settings-memory.html) |
| [Memory Import](#settings-memory-import) | `settings-memory-import` | Settings and memory | alpha | web | [web](settings-memory-import.html) - [phone](mobile/settings-memory-import.html) |
| [Ask Founder](#settings-ask-founder) | `settings-ask-founder` | Settings and memory | alpha | web | [web](settings-ask-founder.html) - [phone](mobile/settings-ask-founder.html) |
| [Byok](#settings-byok) | `settings-byok` | Settings and memory | Gen 1 | web | [web](settings-byok.html) - [phone](mobile/settings-byok.html) |
| [Billing](#billing-billing) | `billing-billing` | Plans and billing | alpha | web | [web](billing-billing.html) - [phone](mobile/billing-billing.html) |
| [Trial End](#billing-trial-end) | `billing-trial-end` | Plans and billing | alpha | web | [web](billing-trial-end.html) - [phone](mobile/billing-trial-end.html) |
| [Family Plan](#billing-family-plan) | `billing-family-plan` | Plans and billing | Gen 2 | web | [web](billing-family-plan.html) - [phone](mobile/billing-family-plan.html) |
| [Landing](#public-landing) | `public-landing` | Public site | alpha | web | [web](public-landing.html) - [phone](mobile/public-landing.html) |
| [About](#public-about) | `public-about` | Public site | alpha | web | [web](public-about.html) - [phone](mobile/public-about.html) |
| [Changelog](#public-changelog) | `public-changelog` | Public site | alpha | web | [web](public-changelog.html) - [phone](mobile/public-changelog.html) |
| [Offline](#system-offline) | `system-offline` | System | alpha | web | [web](system-offline.html) - [phone](mobile/system-offline.html) |
| [Empty States](#system-empty-states) | `system-empty-states` | System | alpha | web | [web](system-empty-states.html) - [phone](mobile/system-empty-states.html) |
| [Today](#mobile-today) | `mobile-today` | Mobile app (Expo) | MVP | mobile | [web](mobile-today.html) - [phone](mobile/mobile-today.html) |
| [Capture](#mobile-capture) | `mobile-capture` | Mobile app (Expo) | MVP | mobile | [web](mobile-capture.html) - [phone](mobile/mobile-capture.html) |
| [Coach](#mobile-coach) | `mobile-coach` | Mobile app (Expo) | MVP | mobile | [web](mobile-coach.html) - [phone](mobile/mobile-coach.html) |
| [Voice Call](#mobile-voice-call) | `mobile-voice-call` | Mobile app (Expo) | MVP | mobile | [web](mobile-voice-call.html) - [phone](mobile/mobile-voice-call.html) |
| [Tasks](#mobile-tasks) | `mobile-tasks` | Mobile app (Expo) | MVP | mobile | [web](mobile-tasks.html) - [phone](mobile/mobile-tasks.html) |
| [Notes](#mobile-notes) | `mobile-notes` | Mobile app (Expo) | MVP | mobile | [web](mobile-notes.html) - [phone](mobile/mobile-notes.html) |
| [Journal](#mobile-journal) | `mobile-journal` | Mobile app (Expo) | MVP | mobile | [web](mobile-journal.html) - [phone](mobile/mobile-journal.html) |
| [Habits](#mobile-habits) | `mobile-habits` | Mobile app (Expo) | MVP | mobile | [web](mobile-habits.html) - [phone](mobile/mobile-habits.html) |
| [Calendar](#mobile-calendar) | `mobile-calendar` | Mobile app (Expo) | MVP | mobile | [web](mobile-calendar.html) - [phone](mobile/mobile-calendar.html) |
| [Routines](#mobile-routines) | `mobile-routines` | Mobile app (Expo) | MVP | mobile | [web](mobile-routines.html) - [phone](mobile/mobile-routines.html) |
| [Templates](#mobile-templates) | `mobile-templates` | Mobile app (Expo) | MVP | mobile | [web](mobile-templates.html) - [phone](mobile/mobile-templates.html) |
| [Settings](#mobile-settings) | `mobile-settings` | Mobile app (Expo) | MVP | mobile | [web](mobile-settings.html) - [phone](mobile/mobile-settings.html) |
| [Onboarding](#mobile-onboarding) | `mobile-onboarding` | Mobile app (Expo) | MVP | mobile | [web](mobile-onboarding.html) - [phone](mobile/mobile-onboarding.html) |
| [Study Decks](#mobile-study-decks) | `mobile-study-decks` | Mobile app (Expo) | Gen 1 | mobile | [web](mobile-study-decks.html) - [phone](mobile/mobile-study-decks.html) |
| [Study Review](#mobile-study-review) | `mobile-study-review` | Mobile app (Expo) | Gen 1 | mobile | [web](mobile-study-review.html) - [phone](mobile/mobile-study-review.html) |
| [Study Test](#mobile-study-test) | `mobile-study-test` | Mobile app (Expo) | Gen 1 | mobile | [web](mobile-study-test.html) - [phone](mobile/mobile-study-test.html) |
| [Study Stats](#mobile-study-stats) | `mobile-study-stats` | Mobile app (Expo) | Gen 1 | mobile | [web](mobile-study-stats.html) - [phone](mobile/mobile-study-stats.html) |
| [Enable Push](#mobile-enable-push) | `mobile-enable-push` | Mobile app (Expo) | Gen 2 | mobile | [web](mobile-enable-push.html) - [phone](mobile/mobile-enable-push.html) |
| [Notification Prefs](#mobile-notification-prefs) | `mobile-notification-prefs` | Mobile app (Expo) | Gen 2 | mobile | [web](mobile-notification-prefs.html) - [phone](mobile/mobile-notification-prefs.html) |
| [Settings](#desktop-settings) | `desktop-settings` | Desktop app (Tauri) | Gen 2 | desktop | [web](desktop-settings.html) - [phone](mobile/desktop-settings.html) |
| [Onboarding](#desktop-onboarding) | `desktop-onboarding` | Desktop app (Tauri) | Gen 2 | desktop | [web](desktop-onboarding.html) - [phone](mobile/desktop-onboarding.html) |
| [Marketplace](#marketplace-marketplace) | `marketplace-marketplace` | Marketplace | Gen 2 | web | [web](marketplace-marketplace.html) - [phone](mobile/marketplace-marketplace.html) |
| [Plugin Detail](#marketplace-plugin-detail) | `marketplace-plugin-detail` | Marketplace | Gen 2 | web | [web](marketplace-plugin-detail.html) - [phone](mobile/marketplace-plugin-detail.html) |

## 12. Reviewing a screen

- Width: 390 (phone) and 1280 (web). The phone file centres a 480 px shell at any width.
- State: append `?state=<name>` where the screen defines states (see its `*.artifact.json`).
- Language: append `?lang=he` for Hebrew and RTL.
- Side by side: `all-screens.html`, then press Mobile for the phone build of the same screen.

## 13. Files

```
tempo-flow-site/
  <id>.html                  85 web screens + index, screens, all-screens, admin-approvals
  mobile/<id>.html           85 phone screens (19 native, 66 reflowed)
  assets/
    tp-app.css tp-polish.css mobile.css   shared styles (mobile.css is the phone layer)
    tp-app.js tp-polish.js                shared behaviour (state, lang, toast, drawers)
    tokens.css tokens.json                design tokens
    brand/logo-a.svg logo-b.svg logo-ink.svg
    brand/mascot-steady.svg mascot-leaning.svg mascot-wobbly.svg mascot-resting.svg
  DESIGN.md                  this handout
```

Sharing: open `index.html` for the site, `all-screens.html` for the wall, or
`mobile/index.html` for the phone list. Everything is static; no build step.
