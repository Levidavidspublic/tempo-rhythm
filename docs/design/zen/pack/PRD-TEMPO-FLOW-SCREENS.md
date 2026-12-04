# PRD — Tempo Flow screens on the Zen design (draft 2, 8 Nov 2026)

## Verdict

- This PRD tells Open Design **what every Tempo Flow screen needs** in the new design. It does not draw the screens: Open Design builds each one as **HTML** from its spec file. That HTML is the baseline; it is then uploaded to your converter and turned into TypeScript/React.
- **85 screens**, each with its own spec in `screens/`: alpha 59 (the 56 web screens plus coming soon, pricing and contact), MVP 13 (mobile), Gen 1 6, Gen 2 7.
- **The coming-soon landing must be identical to the mockup.** Its spec carries the exact copy and an "identical" test.
- **Two ways in:** a free beta request that Amit approves by hand, or a **$1 trial for instant access** with no approval.
- **Polish is checked**, not hoped for: four verification loops (`VERIFICATION-LOOPS.md`) plus a script, run in Open Design and again after the React conversion.

## Where to run it / what to attach

- **Design:** Open Design, a new project. Attach the whole `design-pack` folder and paste the prompt from `OPEN-DESIGN-PROMPT.md`.
- **Convert:** upload Open Design's HTML to your HTML→React converter (UNKNOWN which tool: name it and I'll add its steps). It keeps the `--tp-*` variables and the semantic HTML.
- **Build:** the React output goes into `Levidavidspublic/tempo-rhythm` on the `integration` branch (GitHub is the source of truth). Each screen or component is one ticket, built by a mid-tier model and reviewed by another (factory rules).

## The pipeline

```
DESIGN.md + RULES.md + SCHEMA.md (tokens.json, screens.json) + WAVES.md + reference/ + examples/ + screens/*.md
        │
        ▼
Open Design ── builds HTML per screen (EN/HE · 390/1280 · every state)
        │        └─ runs verification loops 1–4 per batch, fixes, repeats
        ▼
HTML baseline (one file per screen, semantic HTML, --tp-* variables only)
        │
        ▼
Converter ── HTML/CSS → TypeScript / React components
        │        └─ verification loops 1–4 again on the preview URL
        ▼
tempo-rhythm (integration → preview → Amit approves → deploy)
```

Rules for the HTML so conversion is easy (EXTRAPOLATED but low-risk):
- Semantic elements (`header`, `nav`, `main`, `section`, `button`, `form`, `label`), not div soup.
- Colours, sizes, spacing and durations only through `var(--tp-*)`; no hard-coded hex values.
- Repeated parts marked with the component names from `SCHEMA.md` §4 and the 2 Nov brief (`data-component="NextUpCard"`), so the converter can make one React component per name.
- Strings in the markup exactly as in the spec, with `data-i18n` keys where the spec gives them.
- Motion in CSS (keyframes and scroll timelines) plus one small script for the in-view trigger. Nothing depends on a framework.

## The product in one paragraph

Tempo Flow is an executive-function coach and daily planner for adults with ADHD, autism or learning disabilities: an agent-first, modifiable Markdown note-taker with a built-in coach. You pour your head out (talk or type), Tempo turns it into one next step and a day sized to your energy, and it nudges you in your own words. Kind by default; a coach, not a therapist. English first with full Hebrew (right-to-left). Every page is Markdown with JSON rendering behind it, but the UI shows notes, tasks and events, never JSON.

## Access and pricing (Amit, 8 Nov)

```
Landing ── "Join the waitlist" ──▶ Sign up (free request) ──▶ Approval pending
   │                                    │                          │
   │                                    │  "Don't want to wait?"   │  "Skip the wait"
   │                                    ▼                          ▼
   │                              $1 trial ── hosted checkout (Paddle / Whop) ──┐
   │                                                                            │
   │        Amit approves (free beta, premium free) ── magic link ───────────┐   │
   │                                                                       ▼   ▼
   └── "Beta tester? Sign in" ──▶ Sign in (magic link) ──▶ Link sent ──▶ Onboarding (first time) ──▶ Today
```

- **Free beta:** anyone can ask to join; Amit approves each person by hand; approved testers get premium free. The screen never reveals whether an email is already known.
- **$1 trial:** instant access, no waiting for approval. Offered on sign-up and approval-pending as the secondary button, so "Ask to join" stays the one main action. The landing is unchanged (open question 1).
- **After the trial:** the paid plans. Prices are OPEN: the repo says $10 / $20 / $40, and Amit's 25 Oct decision says $20 and $50 (newest wins until confirmed). There is no free plan.
- **Sign-in** is by magic link only (Resend), never a password. Guest sign-in exists on preview only, never live.

## Release ladder (Amit, 5 Nov)

| Release | What it is | Screens |
|---|---|---|
| **Alpha** (web, target end of November) | coming soon, pricing, contact + the 56 web screens: sign-in, Today, brain dump, coach, notes, tasks, calendar, habits, modules, settings, billing, system | 59 |
| **MVP** | alpha + the Expo mobile app | +13 |
| **Gen 1** | BYOK, live voice call, study (StudyFetch-like) | +6 |
| **Gen 2** | family plan, desktop app, marketplace, push prompts | +7 |

The backlog labels mobile as Gen 1; the 5 Nov ladder moves it to MVP (newest wins). `screens.json` keeps both labels.

## Requirements that apply to every screen

1. **Style guide:** `DESIGN.md` (look, components, motion, app-screen rules) and `RULES.md` (18 RULES, 12 HEURISTICS). RULES win over everything else.
2. **Tokens:** `tokens.json` / `tokens.css` only. Version A (light and dark) is the default; Version B is the `data-skin="sumi"` theme.
3. **Depth and waves:** at least 3 planes per section and 6 per hero (RULES R15, `DEPTH-KIT.md`); waves per `WAVES.md`. Marketing pages match the `examples/` pages.
4. **Logo:** the still T-metronome (`reference/tempo-logo-*.svg`) in every header and the auth card.
5. **Mascot:** the metronome as the user's state, always with its word (`SCHEMA.md` §3). Scenes on marketing and onboarding only; a still status in the app.
6. **Motion:** marketing gets full scenes in view, played once. The app gets ≤ 250 ms, transform and opacity only. Nothing loops a steady rhythm. Reduced motion stops everything.
7. **Languages and widths:** every screen in EN and HE at 390 and 1280, with every state its spec lists.
8. **Copy:** exactly as in each spec. New strings are marked EXTRAPOLATED and need Amit's yes. Never shaming.
9. **Accessibility:** WCAG 2.2 AA, 13 px floor, 44 px targets, visible focus, read-aloud friendly, dyslexia mode, text size S / M / L.
10. **Verification:** loops 1–4 pass for every screen before a batch is called done.

## Key flows to design end to end

1. **First visit:** coming soon → join the waitlist → sign-up → approval-pending (with "Skip the wait").
2. **Approved tester:** email → magic link → onboarding (five steps; the metronome scenes in step 1's header) → Today.
3. **Trial:** sign-up → "Start now with the $1 trial" → hosted checkout → magic link → onboarding → Today.
4. **Daily loop (the first-release gate):** Today → Brain dump → proposal → "Add N to Today" → Today → tick with Undo → coach "Make it smaller".
5. **Overwhelm:** the state goes `wobbly` → Today shows the still wave band and the wobbly mascot with "A lot today" → "Make it smaller" → the coach proposes → accept → `steady`.
6. **Crisis:** crisis words → the plain crisis card in the thread (no model call, local resource, breathing). No wave, no red.

## Not screens here (on purpose)

- Component test pages (`/e2e/components/*`).
- Code routes with no ticket yet (from the 2 Nov map): `/admin/approvals`, `/settings/integrations`, `/settings/nags`, `/settings`, `/tracking`, `/tasks/priority`, `/tasks/energy`, `/tasks/checklists`, `/coach`, `/p/[pageId]`, `/week`, `/settings/passkeys`, `/dashboard` (Today is the dashboard), `/terms`, `/privacy`, `/contact`, `/success`, `/page1-3`; mobile `paywall`, `accessibility`, `breathwork`, `movement`, `session-player`, `tracking`, `page/[id]`. Each needs a ticket before it gets a design. Note: the admin approvals page is where Amit approves beta testers, so it likely needs a ticket for alpha (open question 4).

## Acceptance (per release)

- [ ] Every screen in the release has HTML for EN and HE at 390 and 1280, with every state in its spec.
- [ ] Coming soon passes its "identical" test against the reference.
- [ ] Loops 1–4 pass for every screen; the script exits 0.
- [ ] The two access paths (free approval, $1 trial) work end to end in the HTML prototype, with checkout stubbed.
- [ ] The hand-back lists every OPEN item by screen file.
- [ ] After conversion, the same loops pass on the preview URL.

## Build batches (Open Design order)

- **Public pages + design system (then stop for review):** public-coming-soon, public-pricing, public-about, public-contact, public-changelog, public-landing, and the design system page.
- **Batch 1 (alpha, 15):** sign-in-sign-in, sign-in-sign-up, sign-in-link-sent, sign-in-approval-pending, sign-in-onboarding, system-offline, system-empty-states, settings-profile, settings-preferences, settings-privacy, settings-memory, settings-memory-import, settings-ask-founder, billing-billing, billing-trial-end.
- **Batch 2 (alpha, 11):** today-today, today-brain-dump, today-journal, today-insights, today-activity, today-notifications, chat-coach-panel, chat-coach-thread, chat-coach-history, search-search, search-command-palette.
- **Batch 3 (alpha, 14):** notes-notes-list, notes-page-editor, notes-new-page, notes-daily-note, notes-weekly-page, tasks-tasks-list, tasks-task-sheet, tasks-goals, tasks-goal-detail, tasks-goals-progress, tasks-projects, tasks-project-detail, tasks-project-kanban, tasks-nags.
- **Batch 4 (alpha, 13):** calendar-calendar, calendar-plan, habits-habits, habits-habit-detail, habits-routines, habits-routine-detail, modules-modules, modules-module-preview, modules-templates, modules-template-builder, modules-template-run, modules-template-editor, modules-template-sketch.
- **Batch 5 (MVP mobile, 13):** mobile-today, mobile-capture, mobile-coach, mobile-voice-call, mobile-tasks, mobile-notes, mobile-journal, mobile-habits, mobile-calendar, mobile-routines, mobile-templates, mobile-settings, mobile-onboarding.
- **Batch 6 (Gen 1 and Gen 2, 13):** chat-voice-call, settings-byok, mobile-study-decks, mobile-study-review, mobile-study-test, mobile-study-stats, mobile-enable-push, mobile-notification-prefs, desktop-settings, desktop-onboarding, marketplace-marketplace, marketplace-plugin-detail, billing-family-plan.

## Screen inventory (each links to its spec)

### alpha (59 screens)

| Screen spec | Area | Surface | What it is for |
|---|---|---|---|
| [`public-coming-soon`](screens/public-coming-soon.md) | Public site | marketing | The coming-soon page: waitlist sign-up and beta sign-in, identical to the reference mockup. |
| [`public-contact`](screens/public-contact.md) | Public site | marketing | Write to a real person; beta sign-in and pricing shortcuts; a calm crisis note. Matches example-contact.html. |
| [`public-pricing`](screens/public-pricing.md) | Public site | marketing | Every price on one page: free beta (approval), $1 trial, Pro, Max, what every plan has, FAQ. Matches example-pricing.html. |
| [`sign-in-sign-in`](screens/sign-in-sign-in.md) | Sign-in | auth | A person enters their email and gets a magic link to sign in, with no password. |
| [`sign-in-sign-up`](screens/sign-in-sign-up.md) | Sign-in | auth | A person leaves their email to ask to join Tempo, without the screen ever saying whether the email is already known. |
| [`sign-in-link-sent`](screens/sign-in-link-sent.md) | Sign-in | auth | Tell the person the sign-in link is on its way, show the address it went to, and let them resend it or go back. |
| [`sign-in-approval-pending`](screens/sign-in-approval-pending.md) | Sign-in | auth | Tell the person they are on the list and that one email will come when they are let in. |
| [`sign-in-onboarding`](screens/sign-in-onboarding.md) | Sign-in | onboarding | A new person sets language and reading font, a name for the coach, the coach dial, a first brain dump and privacy, in five short steps. |
| [`today-today`](screens/today-today.md) | Today and reflection | app | Show today's daily page: one Next up task, the intention, an energy pick, the task list and time blocks. |
| [`today-brain-dump`](screens/today-brain-dump.md) | Today and reflection | app | The person types everything on their mind, gets a proposed plan, and accepts, edits or rejects each line before anything goes onto Today. |
| [`today-journal`](screens/today-journal.md) | Today and reflection | app | Show one gentle prompt for today and let the person save one entry, with past entries below. |
| [`today-insights`](screens/today-insights.md) | Today and reflection | app | Show a few gentle patterns in plain words, plus two charts (tasks by weekday, focus minutes by week), each with a one-sentence summary. |
| [`today-activity`](screens/today-activity.md) | Today and reflection | app | Show everything that changed in the last seven days, by the person or by the coach, with a 5-minute Undo on coach changes. |
| [`today-notifications`](screens/today-notifications.md) | Today and reflection | app | List in-app notices, newest first, and let the person mark one or all as read. |
| [`chat-coach-panel`](screens/chat-coach-panel.md) | Chat (coach) | app | The coach opens beside Today, answers in short lines, and shows an exact preview of any change that the person can accept, edit or reject. |
| [`chat-coach-thread`](screens/chat-coach-thread.md) | Chat (coach) | app | The full conversation with the coach: every proposal kind, streaming replies, the coach-style dial, the "I'm overwhelmed" grounding card, and the crisis view. |
| [`chat-coach-history`](screens/chat-coach-history.md) | Chat (coach) | app | List every past conversation with the coach, grouped by time, and find one by meaning or by exact words. |
| [`notes-notes-list`](screens/notes-notes-list.md) | Notes | app | A person sees all their pages in one list, narrows it by period, search or pinned, and starts a new page. |
| [`notes-page-editor`](screens/notes-page-editor.md) | Notes | app | A person reads and writes one Markdown page, with tasks and other blocks drawn in place, and it saves on its own. |
| [`notes-new-page`](screens/notes-new-page.md) | Notes | app | When a person starts a page, the app proposes one template; they accept it in one tap, pick another, start a plain note, or save the page as a template. |
| [`notes-daily-note`](screens/notes-daily-note.md) | Notes | app | A person opens today's page in a quiet focus view, accepts the Daily template once, and writes the day's sections. |
| [`notes-weekly-page`](screens/notes-weekly-page.md) | Notes | app | A person sees one week: their intentions at the top and their tasks grouped by day, with a 7-day strip to pick a day. |
| [`tasks-tasks-list`](screens/tasks-tasks-list.md) | Tasks, goals, projects and nags | app | A person sees all their open tasks in one calm list, finds one with search, filter and sort, and ticks it off. |
| [`tasks-task-sheet`](screens/tasks-task-sheet.md) | Tasks, goals, projects and nags | app | A person edits one task's details, or writes a new one, and can ask Tempo to nag them about it in their own words. |
| [`tasks-goals`](screens/tasks-goals.md) | Tasks, goals, projects and nags | app | A person sees the goals they wrote in their own words, with a status for each, narrows them with a filter, and writes a new one. |
| [`tasks-goal-detail`](screens/tasks-goal-detail.md) | Tasks, goals, projects and nags | app | A person opens one goal and sees its linked projects and tasks and one suggested next step. |
| [`tasks-goals-progress`](screens/tasks-goals-progress.md) | Tasks, goals, projects and nags | app | A person sees a quiet picture of how their goals are going: done tasks per goal and small steps per week, each chart with a one-sentence summary. |
| [`tasks-projects`](screens/tasks-projects.md) | Tasks, goals, projects and nags | app | A person sees their projects with a status for each, narrows them by status, and starts a new one. |
| [`tasks-project-detail`](screens/tasks-project-detail.md) | Tasks, goals, projects and nags | app | A person opens one project and sees its pages, tasks and goals in one place, and adds a task. |
| [`tasks-project-kanban`](screens/tasks-project-kanban.md) | Tasks, goals, projects and nags | app | A person sees a project's tasks as three columns and moves each card with buttons, never needing drag. |
| [`tasks-nags`](screens/tasks-nags.md) | Tasks, goals, projects and nags | app | A person sees every nag they set up, adds phrases in their own words, and can switch a nag on only once it has an accepted phrase. |
| [`calendar-calendar`](screens/calendar-calendar.md) | Calendar and planning | app | A person sees their month, week or day, picks a day to see its events, and adds, edits or deletes an event. |
| [`calendar-plan`](screens/calendar-plan.md) | Calendar and planning | app | A person sees the same time data as a day, a week or a month, with fixed items held in place and flexible items around them. |
| [`habits-habits`](screens/habits-habits.md) | Habits and routines | app | A person sees each habit with its last 7 days and logs today with one tap, with no streak and no blame. |
| [`habits-habit-detail`](screens/habits-habit-detail.md) | Habits and routines | app | A person sees one habit over the last 6 weeks, logs or un-logs a day, and sets a reminder in their own words. |
| [`habits-routines`](screens/habits-routines.md) | Habits and routines | app | A person sees their routines, sees which one fits right now, and starts or resumes it. |
| [`habits-routine-detail`](screens/habits-routine-detail.md) | Habits and routines | app | A person walks through a routine one step at a time, can pause, and ends on a calm finish. |
| [`search-search`](screens/search-search.md) | Search and navigation | app | A person types a word or a half-remembered idea and finds it across pages, tasks and coach chats. |
| [`search-command-palette`](screens/search-command-palette.md) | Search and navigation | app | A person presses Ctrl K and jumps to a page, a place or an action without leaving the keyboard. |
| [`modules-modules`](screens/modules-modules.md) | Modules and templates | app | A person sees every module and scheduled job, turns any of them on or off, and can switch on Plain mode to pause all their own modules at once. |
| [`modules-module-preview`](screens/modules-module-preview.md) | Modules and templates | app | A person sees a module the coach wrote, drawn on a real page, and approves or discards it; a module that failed its check can never go live. |
| [`modules-templates`](screens/modules-templates.md) | Modules and templates | app | A person finds a template, built-in or their own, and uses, edits, duplicates or deletes it. |
| [`modules-template-builder`](screens/modules-template-builder.md) | Modules and templates | app | A person builds a template as blocks, sees a live preview of the page it makes, and saves it. |
| [`modules-template-run`](screens/modules-template-run.md) | Modules and templates | app | A person uses a template by answering its questions one at a time, then makes the page. |
| [`modules-template-editor`](screens/modules-template-editor.md) | Modules and templates | app | A person edits a template as a plain form: name, purpose, page type, tags and sections in order. |
| [`modules-template-sketch`](screens/modules-template-sketch.md) | Modules and templates | app | A person writes a rough outline in plain lines, and the coach turns it into a template proposal they can accept, edit or reject; nothing saves until Accept. |
| [`settings-profile`](screens/settings-profile.md) | Settings and memory | app | A person edits their full name, the name Tempo calls them, their Hebrew address form, their email and their language. |
| [`settings-preferences`](screens/settings-preferences.md) | Settings and memory | app | A person sets how Tempo looks, how the coach behaves and how their week works, and each change saves at once. |
| [`settings-privacy`](screens/settings-privacy.md) | Settings and memory | app | A person controls usage data, asks for a copy of everything, and can delete their account with a 30-day grace period. |
| [`settings-memory`](screens/settings-memory.md) | Settings and memory | app | A person sees every memory Tempo keeps and every link it guessed, and can forget one, confirm a guess, export all, or forget everything. |
| [`settings-memory-import`](screens/settings-memory-import.md) | Settings and memory | app | A person brings what ChatGPT or Claude remembers about them into Tempo, choosing item by item what to keep, with nothing saved until Save. |
| [`settings-ask-founder`](screens/settings-ask-founder.md) | Settings and memory | app | A person sends a message to Amit, with only their name and email attached. |
| [`billing-billing`](screens/billing-billing.md) | Plans and billing | app | A person sees every price in full, their current plan, and exactly when they will be told before any charge. |
| [`billing-trial-end`](screens/billing-trial-end.md) | Plans and billing | app | A person on the trial learns plainly what happens when it ends, and picks one of three calm choices. |
| [`public-landing`](screens/public-landing.md) | Public site | marketing | The public home page says what Tempo is, who it is for and what it costs, and offers one action: Ask to join. |
| [`public-about`](screens/public-about.md) | Public site | marketing | The About page says why Tempo exists, makes five promises, and ends with one action: Ask to join. |
| [`public-changelog`](screens/public-changelog.md) | Public site | marketing | A plain list of what changed in Tempo, newest first, each change marked New, Better or Fixed. |
| [`system-offline`](screens/system-offline.md) | System | system | When the device has no connection, Tempo still opens and says plainly that it is offline, instead of showing a dead page. |
| [`system-empty-states`](screens/system-empty-states.md) | System | system | One internal page shows every empty, loading, error and offline pattern in Tempo, each labelled with the screen it belongs to. |

### MVP (13 screens)

| Screen spec | Area | Surface | What it is for |
|---|---|---|---|
| [`mobile-today`](screens/mobile-today.md) | Mobile app (Expo) | app | The phone's home tab: a greeting, the day's tasks and a button to capture a thought. |
| [`mobile-capture`](screens/mobile-capture.md) | Mobile app (Expo) | app | A person writes down one thought fast and saves it, with an Undo. |
| [`mobile-coach`](screens/mobile-coach.md) | Mobile app (Expo) | app | A person talks with the coach in writing, and can switch to a voice call when voice is on. |
| [`mobile-voice-call`](screens/mobile-voice-call.md) | Mobile app (Expo) | app | A person talks with the coach out loud and sees every word as text; until voice is live, the screen says plainly that it is not connected. |
| [`mobile-tasks`](screens/mobile-tasks.md) | Mobile app (Expo) | app | A person sees their open tasks, ticks them done and adds new ones. |
| [`mobile-notes`](screens/mobile-notes.md) | Mobile app (Expo) | app | A person finds and opens their notes. |
| [`mobile-journal`](screens/mobile-journal.md) | Mobile app (Expo) | app | A person writes a short entry for today and reads past entries. |
| [`mobile-habits`](screens/mobile-habits.md) | Mobile app (Expo) | app | A person sees their habits and logs today's check-ins. |
| [`mobile-calendar`](screens/mobile-calendar.md) | Mobile app (Expo) | app | A person sees their days and the events on the day they pick. |
| [`mobile-routines`](screens/mobile-routines.md) | Mobile app (Expo) | app | A person picks a routine and runs it one step at a time. |
| [`mobile-templates`](screens/mobile-templates.md) | Mobile app (Expo) | app | A person sees ready-made page templates and makes a new page from one with a single tap. |
| [`mobile-settings`](screens/mobile-settings.md) | Mobile app (Expo) | app | A person changes their profile, preferences, accessibility and language on the phone, and each change applies at once. |
| [`mobile-onboarding`](screens/mobile-onboarding.md) | Mobile app (Expo) | onboarding | A new person is welcomed and sets their first preferences, then lands on Today. |

### Gen 1 (6 screens)

| Screen spec | Area | Surface | What it is for |
|---|---|---|---|
| [`chat-voice-call`](screens/chat-voice-call.md) | Chat (coach) | app | A live voice conversation with the coach: speak and hear replies, cut in, see everything said as text, and end the call. |
| [`settings-byok`](screens/settings-byok.md) | Settings and memory | app | A person stores their own AI keys, sees them only masked, tests a connection, and deletes a key. |
| [`mobile-study-decks`](screens/mobile-study-decks.md) | Mobile app (Expo) | app | A person sees their study decks with how many cards are due today, and starts a review. |
| [`mobile-study-review`](screens/mobile-study-review.md) | Mobile app (Expo) | app | A person goes through due flashcards one at a time and rates how well they knew each one. |
| [`mobile-study-test`](screens/mobile-study-test.md) | Mobile app (Expo) | app | A person takes a recall quiz on a deck and sees their score. |
| [`mobile-study-stats`](screens/mobile-study-stats.md) | Mobile app (Expo) | app | A person sees how many of their study cards are new, learning and reviewing. |

### Gen 2 (7 screens)

| Screen spec | Area | Surface | What it is for |
|---|---|---|---|
| [`billing-family-plan`](screens/billing-family-plan.md) | Plans and billing | app | A family-plan owner sees members, invites someone by email and removes a member; a member can leave; nobody sees anyone else's data. |
| [`mobile-enable-push`](screens/mobile-enable-push.md) | Mobile app (Expo) | app | The app explains why reminders help and asks once for push permission. |
| [`mobile-notification-prefs`](screens/mobile-notification-prefs.md) | Mobile app (Expo) | app | A person turns reminder types on or off and sees whether push notifications are on. |
| [`desktop-settings`](screens/desktop-settings.md) | Desktop app (Tauri) | app | A person picks start-at-login, automatic updates and theme for the desktop app, saved on this computer. |
| [`desktop-onboarding`](screens/desktop-onboarding.md) | Desktop app (Tauri) | onboarding | On first launch after sign-in, a short three-step setup picks language and theme, then opens Today. |
| [`marketplace-marketplace`](screens/marketplace-marketplace.md) | Marketplace | app | A signed-in person browses published plugins with search, a category filter and a sort, and opens one. |
| [`marketplace-plugin-detail`](screens/marketplace-plugin-detail.md) | Marketplace | app | A person reads what one plugin does and which permissions it asks for, before choosing to install it. |

## Open questions (one place)

1. Landing: add a "$1 trial — start now" button, or keep the landing identical and offer the trial only on sign-up and approval-pending? (The specs currently do the latter.)
2. Which theme ships at alpha, A or B? Does B need dark mode?
3. Prices after the $1 trial: $20 / $50 (25 Oct) or the repo's $10 / $20 / $40?
4. Does the admin approvals page (where you approve beta testers) get a ticket for alpha?
5. Which tool converts the HTML into TypeScript/React? I'll add its steps to this PRD.
6. The mascot signals in `SCHEMA.md` §3, especially "more than 4 big things means wobbly": right?
7. Hebrew address form: plural everywhere (DESIGN says so), or keep the mixed forms in the 2 Nov strings until reviewed?
8. The 2 Nov global questions G1–G23 in `screens-tempo-flow-2026-11-02/OPEN-QUESTIONS.md` still stand. Answering them before batch 1 saves rework.
