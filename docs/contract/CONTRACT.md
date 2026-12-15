# Tempo Flow prototype contract · 15 December 2026

This is the single source of truth for the web, mobile and backend teams. Update
this file first when changing an operation, field, screen or permission. It describes
the target prototype. A route or method here does not imply that it already ships.

Reviewed [PRD](../PRD.md) §§3–6, 13–15, [app flow](../APP-FLOW.md) §§1–9,
[UI brief](../UI-BRIEF.md) §§3–7, [backend schema](../BACKEND-SCHEMA.md) §§1–7,
the [web](../../apps/web/app) and [Expo](../../apps/mobile/app) routes and
[InsForge migrations](../../insforge/migrations) at `integration` commit
`34242af`. Reuse the planner interactions from #2240 (draft #2268), the
typed client and session adapters from #2241 (draft #2267) and the bilingual
Expo navigation from #2246 (draft #2269) where they match this contract.

## Ownership and decisions

| Owner | Folders | Responsibility |
| --- | --- | --- |
| web | `apps/web/app`, `apps/web/components`, `apps/web/lib/insforge` | Next.js routes, browser session adapter, accessible controls, English and Hebrew presentation, web tests. |
| mobile | `apps/mobile/app`, `apps/mobile/components`, `apps/mobile/lib` | Expo Router, native controls, secure device session adapter, English and Hebrew presentation, mobile tests. Leave `apps/mobile/app.json` unlinked and ready for `eas init`. |
| backend | `packages/utils/src`, `insforge/migrations` | Shared TypeScript request and result types, validation, client operations, owner policies, RPCs and their tests. Publish the client from `packages/utils/src/tempo-backend.ts`. Supply SQL as files only. |
| contract | `docs/contract/CONTRACT.md` | Shared names, wire formats, access rules and acceptance criteria. |

* Both shells consume the backend owner’s `createTempoBackend(client)` facade.
  The web and mobile owners supply their own session adapters in their folders.
  A screen never constructs a database query. No new Convex work, hosted SQL,
  environment changes, release changes, deployment or EAS linking.
* Planner views share existing Postgres records and stable IDs. Markdown owns
  page content, including inline tasks. An inline task belongs to its page.
  Never copy it into the planner on read. Study stays separate from Today,
  general search, coaching context and activity.
* Use InsForge email codes for this prototype. The older flow describes magic
  links and the old phone UI has a password field. Preserve existing legacy
  entry guards. The new app surface starts at signIn, restores an existing
  session if available and resolves to waiting, onboarding or today. Preserve
  only approved internal destinations across login. Never put private text,
  account IDs or credentials in navigation parameters.
* Missing setup shows a localized explanation. If provided, explicitly selected
  practice starts empty, stays in memory and disappears on exit or reload.
  It has no network access, no administrator privileges and no automatic
  fallback from a failed live request. Both shells use the same interfaces.

## Design source

**Tempo Zen, variant A “Ukiyo-e glass”, is binding for both Next.js web
and Expo React Native.** Amit confirmed this on 15 December 2026. Use
[`docs/design/zen/`](../design/zen/) at `integration` `34242af`, introduced
by #2085 (`64e88c98`) and #2087 (`e4970181`). The exports govern appearance, subject to the overrides below.
This contract retains every route, feature, permission and data call.

| Binding reference | How both shells use it |
| --- | --- |
| [DESIGN.md](../design/zen/DESIGN.md) | Use the screen inventory, paper and glass surfaces, typography, layout, responsive rules, motion and accessibility requirements. |
| [CONVERSION-NOTES.md](../design/zen/CONVERSION-NOTES.md) | Apply its corrections over the exported examples. Keep the six-digit InsForge email code even where the ID says link sent. Follow the code’s routes. Do not loop motion. |
| [SCREEN-ROUTE-MAP.md](../design/zen/SCREEN-ROUTE-MAP.md) | Use the IDs in §§2–3 and corrections in §6. A design ID identifies a visual reference. It never introduces a route, control, provider or API. |
| [Web edition](../design/zen/web/) and [phone edition](../design/zen/mobile/) | Review `docs/design/zen/web/<screen-id>.html` at 1280 px and `docs/design/zen/mobile/<screen-id>.html` at 390 px. Use the native `mobile-*` ID where mapped for Expo. Narrow web uses the phone reflow of its web ID. Keep language, loading, empty, error and offline examples within the same screen. |
| [assets/tokens.css](../design/zen/assets/tokens.css) and [assets/tokens.json](../design/zen/assets/tokens.json) | Use the Zen semantic roles for both shells, including light and dark variants. Expo maps the same values to native styles. Use the exported HTML and assets as design references, with app components at runtime. |
| [Brand assets](../design/zen/assets/brand/) | Use the supplied [logo-a.svg](../design/zen/assets/brand/logo-a.svg), [logo-b.svg](../design/zen/assets/brand/logo-b.svg), [logo-ink.svg](../design/zen/assets/brand/logo-ink.svg) and `docs/design/zen/assets/brand/mascot-*.svg`. Keep the logo still and pair mascot status with text. |

Use warm paper ground `#F7F3EA`, ink type `#1C1B19`, small sakura accents and
**one indigo primary action** (`#1F3A5F`) per screen. Reserve vermilion
`#B3362B` exclusively for the seal, stamp or logo. Never apply it to a button,
destructive action or status, even where an older token aliases danger to seal.
Keep glass on floating controls with an opaque fallback. Use Newsreader for
display, Source Sans 3 for UI and IBM Plex Mono for times, counts and IDs.
Hebrew uses Frank Ruhl Libre for display and Assistant for UI, with RTL layout,
logical spacing and independent direction for mixed text.

Use 120–180 ms transitions that play once and settle. Reduced motion disables
animation. Preserve visible focus, labelled controls, 4.5:1 body contrast and
44 px minimum targets. Check both widths in English and Hebrew for overflow.

The web implementation reference is
[`packages/ui/src/theme/tempo-flow-tokens.css`](../../packages/ui/src/theme/tempo-flow-tokens.css)
with Zen `--tp-*` scoped to `[data-tempo-flow]`. Follow the React examples in
[`apps/web/components/coming-soon/*`](../../apps/web/components/coming-soon/),
[`apps/web/app/pricing/PricingDesignPreview.tsx`](../../apps/web/app/pricing/PricingDesignPreview.tsx)
and [`apps/web/app/pricing/pricing-design.css`](../../apps/web/app/pricing/pricing-design.css).
The same visual rules apply to Expo’s native components.

[`docs/UI-BRIEF.md`](../UI-BRIEF.md) remains binding **for features and copy
only**. `docs/design/zen/` supersedes its §4 tokens. Do not take visual
values from the v3 `--tp-*` in `apps/web/app/globals.css`, `docs/design/v3/`,
`docs/design/claude-export/`, `apps/mobile/components/v3/*` or
`apps/mobile/tailwind.config.js`. Retire the orange accent and striped mark
from both prototypes.

### Reading the Zen columns

Each ID links to its checked-in HTML reference. **†** marks a shared styling
reference where the map has no dedicated design. Keep that screen’s existing
layout and use only the shared Zen shell, tokens and applicable components.
For Expo approvals, adapt the web reference to the phone layout because the
export has no phone file. A dash means the shell has no separate screen.
Grouped IDs follow route order. Study uses the deck and review states of the same screen. For the coach panel
inside Today use [chat-coach-panel](../design/zen/web/chat-coach-panel.html)
and its [phone edition](../design/zen/mobile/chat-coach-panel.html). Keep
the coach thread on its existing route. Use the
[web](../design/zen/web/system-offline.html) and
[phone](../design/zen/mobile/system-offline.html) `system-offline` references
for offline presentation only.

## Screens

Each row assigns the web route, mobile route and backend work for one screen.
Web paths map to `apps/web/app/(tempo)/<path>/page.tsx` and mobile paths to
`apps/mobile/app/(tempo)/<path>.tsx` unless a top-level group or root is shown. The mobile
`(tabs)` group is nested inside `(tempo)`. Strip the leading slash. `root/` means relative to the platform’s app folder with no
group. Group names are filesystem locations and never part of the public URL.
A leading `+` marks a proposed route. A sheet, panel or step lives inside the
indicated parent route. Dynamic detail IDs are UUIDs unless stated otherwise.
Missing or invalid IDs show a localized unavailable state with a way back.

Each backend cell is owned by `packages/utils/src` and `insforge/migrations`
unless it says local. A gated call requires provider setup.
**R** means `list`, **C** `create`, **U** `update`, and
**D** `archive` with its matching restore. A letter group applies to the
following resource names up to the next comma. All approved screens also use
the session gate, cached `account` and `R user_preferences`. Local means no
additional provider call. The operation and shape tables below specify the
parameters, return types and failures for every combination.

| Screen key | web · apps/web/app | mobile · apps/mobile/app | backend · client and SQL | Behavior | Zen web ID | Zen Expo ID |
| --- | --- | --- | --- | --- | --- | --- |
| signIn | root/sign-in | (auth)/sign-in | restore, requestCode | Email entry, switch to signUp, optional practice. | [`sign-in-sign-in`](../design/zen/web/sign-in-sign-in.html) | [`sign-in-sign-in`](../design/zen/mobile/sign-in-sign-in.html) |
| signUp | root/sign-up | (auth)/sign-up | requestCode | Explain approval, link terms and privacy, send code. | [`sign-in-sign-up`](../design/zen/web/sign-in-sign-up.html) | [`sign-in-sign-up`](../design/zen/mobile/sign-in-sign-up.html) |
| verify | root/sign-in/verify | (auth)/sign-in step | verifyCode, account, requestCode | Six digits, resend, edit address. | [`sign-in-link-sent`](../design/zen/web/sign-in-link-sent.html) | [`sign-in-link-sent`](../design/zen/mobile/sign-in-link-sent.html) |
| waiting | root/sign-in gate | (auth)/sign-in gate | restore, account, signOut | Show pending or unavailable access and recheck. | [`sign-in-approval-pending`](../design/zen/web/sign-in-approval-pending.html) | [`sign-in-approval-pending`](../design/zen/mobile/sign-in-approval-pending.html) |
| onboarding | (bare)/onboarding | (auth)/onboarding | updateProfile, RCU user_preferences | Save name and language, mark onboarded, continue to Today. | [`sign-in-onboarding`](../design/zen/web/sign-in-onboarding.html) | [`mobile-onboarding`](../design/zen/mobile/mobile-onboarding.html) |
| today | /today | (tabs)/today | RCU tasks, R calendar_events time_blocks habits day_plans nags, RCD habit_check_ins | Next up, quick add, tick or undo, bring earlier open tasks forward, agenda, habit strip, daily note, plan, focus and capture. | [`today-today`](../design/zen/web/today-today.html) | [`mobile-today`](../design/zen/mobile/mobile-today.html) |
| dump | /brain-dump | /capture | C notes | Split text locally on submit, keep as brain-dump note only on request. | [`today-brain-dump`](../design/zen/web/today-brain-dump.html) | [`mobile-capture`](../design/zen/mobile/mobile-capture.html) |
| proposal | /brain-dump step | /capture step | addPlan | Edit, drop or restore rows, start over or confirm the accepted count. | [`today-brain-dump`](../design/zen/web/today-brain-dump.html) | [`today-brain-dump`](../design/zen/mobile/today-brain-dump.html) |
| daily | (bare)/daily-note | +/daily-note | RCU notes | Local day, open or save daily Markdown, previous and next. | [`notes-daily-note`](../design/zen/web/notes-daily-note.html) | [`notes-daily-note`](../design/zen/mobile/notes-daily-note.html) |
| weekly | /week and /week/[week] | +/week/[week] | RCU notes | Resolve ISO YYYY-Www to its Monday. Open or create that weekly page. | [`notes-weekly-page`](../design/zen/web/notes-weekly-page.html) | [`notes-weekly-page`](../design/zen/mobile/notes-weekly-page.html) |
| plan | /plan | +/plan | R tasks habits calendar_events time_blocks, RCU day_plans, writeTimeBlock | Commit intention, energy and top three. Schedule, edit, finish, skip or remove a block. | [`calendar-plan`](../design/zen/web/calendar-plan.html) | [`calendar-plan`](../design/zen/mobile/calendar-plan.html) |
| calendar | /calendar | /calendar | R calendar_events time_blocks | Day, week and month, local dates, fixed events first. Open event or plan. | [`calendar-calendar`](../design/zen/web/calendar-calendar.html) | [`mobile-calendar`](../design/zen/mobile/mobile-calendar.html) |
| event | /calendar sheet | /calendar sheet | RCUD calendar_events | Title, timed or all-day range, save, remove and undo. | [`calendar-calendar`](../design/zen/web/calendar-calendar.html) | [`mobile-calendar`](../design/zen/mobile/mobile-calendar.html) |
| tasks | /tasks | (tabs)/tasks | RCUD tasks | Open and completed lists, add, tick, remove and undo. | [`tasks-tasks-list`](../design/zen/web/tasks-tasks-list.html) | [`mobile-tasks`](../design/zen/mobile/mobile-tasks.html) |
| task | /tasks sheet | (tabs)/tasks sheet | RUD tasks, R notes | Title, project, description, priority, energy, due day, duration, flexibility and status. | [`tasks-task-sheet`](../design/zen/web/tasks-task-sheet.html) | [`tasks-task-sheet`](../design/zen/mobile/tasks-task-sheet.html) |
| priority | /tasks/priority | +/tasks/priority | RU tasks | Keep fixed work first. Filter or adjust priority. | [`tasks-tasks-list`](../design/zen/web/tasks-tasks-list.html)† | [`mobile-tasks`](../design/zen/mobile/mobile-tasks.html)† |
| energy | /tasks/energy | +/tasks/energy | RU tasks | Filter or adjust energy. | [`tasks-tasks-list`](../design/zen/web/tasks-tasks-list.html)† | [`mobile-tasks`](../design/zen/mobile/mobile-tasks.html)† |
| checklists | /tasks/checklists | +/tasks/checklists | RU tasks | Add, tick and remove steps by ID. | [`tasks-tasks-list`](../design/zen/web/tasks-tasks-list.html)† | [`mobile-tasks`](../design/zen/mobile/mobile-tasks.html)† |
| projects | /projects | +/projects | RC notes, R tasks | Project pages and counts. Create a project page. | [`tasks-projects`](../design/zen/web/tasks-projects.html) | [`tasks-projects`](../design/zen/mobile/tasks-projects.html) |
| project | /projects/[id] | +/projects/[id] | RU notes, RCUD tasks | Edit project text, add and finish linked work, open board. | [`tasks-project-detail`](../design/zen/web/tasks-project-detail.html) | [`tasks-project-detail`](../design/zen/mobile/tasks-project-detail.html) |
| board | /projects/[id]/kanban | +/projects/[id]/kanban | R notes, RU tasks | Group by status, button alternative to drag, preserve task IDs. | [`tasks-project-kanban`](../design/zen/web/tasks-project-kanban.html) | [`tasks-project-kanban`](../design/zen/mobile/tasks-project-kanban.html) |
| notes | /notes | (tabs)/notes | RUD notes | Search visible text, pin, open, remove and undo. | [`notes-notes-list`](../design/zen/web/notes-notes-list.html) | [`mobile-notes`](../design/zen/mobile/mobile-notes.html) |
| page | /notes/[id] and /p/[pageId] | /page/[id] | RUD notes, C templates | Edit Markdown, render blocks, toggle inline tasks, save as template. | [`notes-page-editor`](../design/zen/web/notes-page-editor.html) | [`notes-page-editor`](../design/zen/mobile/notes-page-editor.html)† |
| newPage | /notes/new | +/notes/new | R templates flow_items, C notes | Start blank or preview a template. Write on confirmation. | [`notes-new-page`](../design/zen/web/notes-new-page.html) | [`notes-new-page`](../design/zen/mobile/notes-new-page.html) |
| journal | /journal | /journal | RC notes | Dated reflections open in page. | [`today-journal`](../design/zen/web/today-journal.html) | [`mobile-journal`](../design/zen/mobile/mobile-journal.html) |
| templates | /templates | /templates | R templates flow_items | Built-ins, enabled outlines and own templates. Open builder, editor or run. | [`modules-templates`](../design/zen/web/modules-templates.html) | [`mobile-templates`](../design/zen/mobile/mobile-templates.html) |
| builder | (bare)/templates/builder | +/templates/builder | C templates | Name, period, Markdown, preview and save. | [`modules-template-builder`](../design/zen/web/modules-template-builder.html) | [`modules-template-builder`](../design/zen/mobile/modules-template-builder.html) |
| sketch | /templates/sketch | +/templates/sketch | local | Turn a typed outline into an editable builder draft. | [`modules-template-sketch`](../design/zen/web/modules-template-sketch.html) | [`modules-template-sketch`](../design/zen/mobile/modules-template-sketch.html) |
| editor | /templates/editor/[id] | +/templates/editor/[id] | RUD templates | Edit an owned template, preview or remove. | [`modules-template-editor`](../design/zen/web/modules-template-editor.html) | [`modules-template-editor`](../design/zen/mobile/modules-template-editor.html) |
| run | (bare)/templates/run/[id] | +/templates/run/[id] | R templates flow_items, C notes | Resolve tokens, preview and create an independent page. | [`modules-template-run`](../design/zen/web/modules-template-run.html) | [`modules-template-run`](../design/zen/mobile/modules-template-run.html) |
| habits | /habits | /habits | RC habits, RCD habit_check_ins | Add a daily or weekly habit. Check and undo by local day. | [`habits-habits`](../design/zen/web/habits-habits.html) | [`mobile-habits`](../design/zen/mobile/mobile-habits.html) |
| habit | /habits/[id] | +/habits/[id] | RUD habits, RCD habit_check_ins | Edit cadence and name, show six weeks of local dates. | [`habits-habit-detail`](../design/zen/web/habits-habit-detail.html) | [`habits-habit-detail`](../design/zen/mobile/habits-habit-detail.html) |
| routines | /routines | /routines | RC flow_items | List or add ordered steps of kind routine. | [`habits-routines`](../design/zen/web/habits-routines.html) | [`mobile-routines`](../design/zen/mobile/mobile-routines.html) |
| routine | /routines/[id] | +/routines/[id] | RUD flow_items | Step through, restart, edit or remove. | [`habits-routine-detail`](../design/zen/web/habits-routine-detail.html) | [`mobile-routines`](../design/zen/mobile/mobile-routines.html) |
| goals | /goals | +/goals | RC goals | Create and open goals. | [`tasks-goals`](../design/zen/web/tasks-goals.html) | [`tasks-goals`](../design/zen/mobile/tasks-goals.html) |
| goal | /goals/[id] | +/goals/[id] | RUD goals | Edit title, description, target date, progress and state. | [`tasks-goal-detail`](../design/zen/web/tasks-goal-detail.html) | [`tasks-goal-detail`](../design/zen/mobile/tasks-goal-detail.html) |
| progress | /goals/progress | +/goals/progress | R goals | Totals and per-goal progress from the same rows. | [`tasks-goals-progress`](../design/zen/web/tasks-goals-progress.html) | [`tasks-goals-progress`](../design/zen/mobile/tasks-goals-progress.html) |
| tracking | /tracking | /tracking | RC focus_blocks | Log minutes, show totals and history, start focus. | [`today-insights`](../design/zen/web/today-insights.html)† | [`today-insights`](../design/zen/mobile/today-insights.html)† |
| focus | /tracking player | /session-player | RC focus_blocks | Local running timer, optional task link, explicitly save elapsed time on stop. | [`habits-routine-detail`](../design/zen/web/habits-routine-detail.html)† | [`habits-routine-detail`](../design/zen/mobile/habits-routine-detail.html)† |
| movement | +/movement | /movement | local | Choose guided exercise, step, pause, resume or exit. | [`habits-routine-detail`](../design/zen/web/habits-routine-detail.html)† | [`habits-routine-detail`](../design/zen/mobile/habits-routine-detail.html)† |
| breathwork | +/breathwork | /breathwork | local | Timed inhale and exhale, pause or stop, reduced-motion text mode. | [`habits-routine-detail`](../design/zen/web/habits-routine-detail.html)† | [`habits-routine-detail`](../design/zen/mobile/habits-routine-detail.html)† |
| insights | /insights | +/insights | R tasks habits habit_check_ins notes focus_blocks goals | Period summaries with empty and retry states. | [`today-insights`](../design/zen/web/today-insights.html) | [`today-insights`](../design/zen/mobile/today-insights.html) |
| activity | /activity | +/activity | R tasks habits habit_check_ins notes focus_blocks goals | Most recently changed first, open source record. | [`today-activity`](../design/zen/web/today-activity.html) | [`today-activity`](../design/zen/mobile/today-activity.html) |
| coach | /coach | (tabs)/coach | RCU coach_settings, addPlan, C notes templates, gated coachReply | Dial, panic grounding, crisis stop, review a proposed action before writing. State whether live replies are available. | [`chat-coach-thread`](../design/zen/web/chat-coach-thread.html) | [`mobile-coach`](../design/zen/mobile/mobile-coach.html) |
| history | /history | +/history | R conversations messages | Select a thread and show messages in time order. | [`chat-coach-history`](../design/zen/web/chat-coach-history.html) | [`chat-coach-history`](../design/zen/mobile/chat-coach-history.html) |
| voice | /coach panel | /voice-call | gated voiceAvailability, startVoice, stopVoice | Check availability. Explain when voice is unavailable, offer text or focus. | [`chat-voice-call`](../design/zen/web/chat-voice-call.html) | [`mobile-voice-call`](../design/zen/mobile/mobile-voice-call.html) |
| memory | /settings/memory | +/settings/memory | RCUD memories | Search, edit, forget one or all after confirmation, local Markdown export. | [`settings-memory`](../design/zen/web/settings-memory.html) | [`settings-memory`](../design/zen/mobile/settings-memory.html) |
| importMemory | /settings/memory/import | +/settings/memory/import | RC memories | Review source and deduplicated candidates. Keep only selected lines. | [`settings-memory-import`](../design/zen/web/settings-memory-import.html) | [`settings-memory-import`](../design/zen/mobile/settings-memory-import.html) |
| nags | /settings/nags | +/settings/nags | RCUD nags | User phrases, explicit acceptance, enable, pause, do now, snooze or dismiss today. | [`tasks-nags`](../design/zen/web/tasks-nags.html) | [`tasks-nags`](../design/zen/mobile/tasks-nags.html) |
| modules | /modules | +/modules | RCU flow_items | Draft a module outline, turn off or use plain mode. | [`modules-modules`](../design/zen/web/modules-modules.html) | [`modules-modules`](../design/zen/mobile/modules-modules.html) |
| preview | /modules/preview/[draftId] | +/modules/preview/[draftId] | RUD flow_items | Preview, edit, approve or discard an owned outline. | [`modules-module-preview`](../design/zen/web/modules-module-preview.html) | [`modules-module-preview`](../design/zen/mobile/modules-module-preview.html) |
| marketplace | /marketplace | +/marketplace | local | Filter example catalog. No remote installation. | [`marketplace-marketplace`](../design/zen/web/marketplace-marketplace.html) | [`marketplace-marketplace`](../design/zen/mobile/marketplace-marketplace.html) |
| plugin | /marketplace/[slug] | +/marketplace/[slug] | local | Catalog slug, description and requested permissions. No code execution. | [`marketplace-plugin-detail`](../design/zen/web/marketplace-plugin-detail.html) | [`marketplace-plugin-detail`](../design/zen/mobile/marketplace-plugin-detail.html) |
| study | +/study | +/study | RCUD flow_items | Kind card only. Reveal answer, self-check and edit, isolated from daily work. | [`mobile-study-decks`](../design/zen/web/mobile-study-decks.html), [`mobile-study-review`](../design/zen/web/mobile-study-review.html) | [`mobile-study-decks`](../design/zen/mobile/mobile-study-decks.html), [`mobile-study-review`](../design/zen/mobile/mobile-study-review.html) |
| search | /search | +/search | R tasks notes | Query visible titles and prose locally. Open source by ID. | [`search-search`](../design/zen/web/search-search.html) | [`search-search`](../design/zen/mobile/search-search.html) |
| command | /command | +/explore | local | Localized destination search, keyboard palette on web, Explore on mobile. Hide unauthorized destinations. | [`search-command-palette`](../design/zen/web/search-command-palette.html) | [`search-command-palette`](../design/zen/mobile/search-command-palette.html) |
| empty | /empty-states | +/empty-states | local | Explain empty views and link to the real action. | [`system-empty-states`](../design/zen/web/system-empty-states.html) | [`system-empty-states`](../design/zen/mobile/system-empty-states.html) |
| notifications | /notifications | +/notifications | R notifications, markNotificationRead, markAllNotificationsRead | Unread status, mark one or all. | [`today-notifications`](../design/zen/web/today-notifications.html) | [`today-notifications`](../design/zen/mobile/today-notifications.html) |
| alerts | /notifications settings | /settings panel | RCU user_preferences | Email and in-app preferences. No delivery promise. | [`today-notifications`](../design/zen/web/today-notifications.html) | [`mobile-notification-prefs`](../design/zen/mobile/mobile-notification-prefs.html) |
| settings | /settings | /settings | account, signOut | Account and settings index, switch language, sign out or exit practice. | [`settings-preferences`](../design/zen/web/settings-preferences.html)† | [`mobile-settings`](../design/zen/mobile/mobile-settings.html) |
| profile | /settings/profile | +/settings/profile | account, updateProfile | View verified address and edit display name. | [`settings-profile`](../design/zen/web/settings-profile.html) | [`settings-profile`](../design/zen/mobile/settings-profile.html) |
| preferences | /settings/preferences | +/settings/preferences | RCU user_preferences | Language, theme, week start and time zone. | [`settings-preferences`](../design/zen/web/settings-preferences.html) | [`settings-preferences`](../design/zen/mobile/settings-preferences.html) |
| accessibility | /settings/preferences panel | /accessibility | local | Text scale, reading mode, reduced motion. | [`settings-preferences`](../design/zen/web/settings-preferences.html)† | [`settings-preferences`](../design/zen/mobile/settings-preferences.html)† |
| integrations | /settings/integrations | +/settings/integrations | connectionStatus | Read-only connection status, no credentials. | [`settings-preferences`](../design/zen/web/settings-preferences.html)† | [`mobile-settings`](../design/zen/mobile/mobile-settings.html)† |
| privacy | /settings/privacy | +/settings/privacy | local | Explain consent, link policies and memory. Learning and sharing remain off. | [`settings-privacy`](../design/zen/web/settings-privacy.html) | [`settings-privacy`](../design/zen/mobile/settings-privacy.html) |
| founder | /ask-founder | +/ask-founder | local | Editable mail draft. Only an explicit action opens the mail app. | [`settings-ask-founder`](../design/zen/web/settings-ask-founder.html) | [`settings-ask-founder`](../design/zen/mobile/settings-ask-founder.html) |
| billing | /billing | (auth)/paywall/index | account | Plan and premium status. Keep billing visible. No transaction. | [`billing-billing`](../design/zen/web/billing-billing.html) | [`billing-billing`](../design/zen/mobile/billing-billing.html)† |
| trial | (bare)/billing/trial-end | (auth)/paywall/index panel | account | Explain expiry and link to billing. Do not infer a trial date. | [`billing-trial-end`](../design/zen/web/billing-trial-end.html) | [`billing-trial-end`](../design/zen/mobile/billing-trial-end.html)† |
| approvals | /admin/approvals | +/admin/approvals | approvals, decideApproval | Admin only. Review pending accounts, approve or revoke, then refresh. | [`admin-approvals`](../design/zen/web/admin-approvals.html) | [`admin-approvals`](../design/zen/web/admin-approvals.html)† |

### Existing entry points and other screens

These paths retain the current [entry rules](../../apps/web/lib/rootEntry.ts).
They do not create a second set of planner operations. Web has the existing
public website. Mobile opens its public links in the system browser. The launch
surface can be more restrictive than the app surface.

| Surface | web · apps/web/app | mobile · apps/mobile/app | backend or action | Zen web ID | Zen Expo ID |
| --- | --- | --- | --- | --- | --- |
| Landing | root/page.tsx | — | Public marketing when signed out, approved app entry resolves to today. | [`public-landing`](../design/zen/web/public-landing.html) | — |
| Launch and waitlist | root/coming-soon | — | Public joinWaitlist. Joining never approves the account. | [`public-coming-soon`](../design/zen/web/public-coming-soon.html) | — |
| About, changes | root/about, root/changelog | — | Static copy. Keep existing proxy rules. | [`public-about`](../design/zen/web/public-about.html), [`public-changelog`](../design/zen/web/public-changelog.html) | — |
| Pricing, receipt | root/pricing, root/success | (auth)/paywall/index | Public web copy and optional checkout_id display. Only account determines premium in-app. | [`public-pricing`](../design/zen/web/public-pricing.html), [`billing-billing`](../design/zen/web/billing-billing.html)† | [`billing-billing`](../design/zen/mobile/billing-billing.html)† |
| Terms, privacy, contact | root/terms, root/privacy, root/contact | External links | Public static pages, explicit link or mail action. | [`public-contact`](../design/zen/web/public-contact.html) (shared styling only for terms and privacy†) | — |
| Auth entry | root/sign-in | (auth)/index | Redirect to signIn. | [`sign-in-sign-in`](../design/zen/web/sign-in-sign-in.html) | [`sign-in-sign-in`](../design/zen/mobile/sign-in-sign-in.html) |
| Old dashboard and home | (app)/dashboard | (authenticated)/index | Redirect or link to today after account checks. | [`today-today`](../design/zen/web/today-today.html) | [`mobile-today`](../design/zen/mobile/mobile-today.html)† |
| Passkeys | root/settings/passkeys | — | Preserve legacy availability notice, no enrollment in this build. | [`settings-preferences`](../design/zen/web/settings-preferences.html)† | — |
| Sample pages | root/page1, root/page2, root/page3 | (authenticated)/page1, (authenticated)/page2 | Legacy only. Preserve existing auth and premium guards, no planner state. | [`today-today`](../design/zen/web/today-today.html)† | [`mobile-today`](../design/zen/mobile/mobile-today.html)† |
| Unknown route, calendar error | Framework 404, (tempo)/calendar/error.tsx | root/+not-found | Go back safely or retry the original calendar read. No write. | [`system-empty-states`](../design/zen/web/system-empty-states.html)†, [`calendar-calendar`](../design/zen/web/calendar-calendar.html) | [`system-empty-states`](../design/zen/mobile/system-empty-states.html)† |

## Shapes

Fields are strings unless qualified. `?` means optional, `~` nullable. UUIDs are canonical
lowercase. Ms is a safe integer UTC epoch millisecond, Day is a valid local
YYYY-MM-DD, Level is low/medium/high, Period is none/daily/weekly/monthly.
Day/week/month ranges use calendar arithmetic, half-open ends and local time.
Use the saved IANA zone or the device zone when absent. Calendar weeks default
to Monday. ISO weekly note identity always uses Monday. Postgres columns use
snake_case. Every list row adds `_id:UUID, createdAt:Ms, updatedAt:Ms`. Reads filter deleted_at IS NULL.
The client binds user_id to the verified account. Caller fields cannot override
ownership, ID, timestamps, approval, entitlement or deletion.

| Resource | Writable fields or read projection |
| --- | --- |
| tasks | title, description?~, status todo/in_progress/done/cancelled, priority Level, energy?~ Level, timeEstimate?~ integer minutes, flexibility?~ fixed/elastic, dueAt?~ Ms, completedAt?~ Ms, projectId?~ string, projectName?~, parentTaskId?~ UUID, checklist?~ array of {id:string,text:string,completed:boolean}. repeatCfgId?~ UUID read only. |
| notes | title, body Markdown, pinned? boolean, periodType? Period, date?~ Day, pageType?~ daily/weekly/plain/project/template/journal/brain-dump. Unique live daily or weekly page by owner, type and date. |
| templates | name, description?~, periodType Period, body Markdown. |
| habits | name, cadence daily/weekly. |
| habit_check_ins | habitId UUID, localDate Day, checkedAt Ms, source habits/today/suggestion/legacy, note?~. One live check per habit and date. |
| goals | title, description?~, targetDate?~ Ms, progressPercent? number 0–100, status? active/completed/archived. |
| calendar_events | title, startsAtMs?~ Ms, endsAtMs?~ Ms, startDate?~ Day, endDate?~ Day. Timed start with optional end, or two all-day dates. Clear the other pair. Every provided end is exclusive and after start. |
| day_plans | localDate Day, timezone?~, intention?~, topTaskIds?~ UUID[0..3], energy?~ Level, status draft/committed, committedAt?~ Ms, reflection?~. Unique live owner/day. |
| time_blocks | localDate Day, dayPlanId?~ UUID, title, startMinute integer 0–1439, durationMinutes integer 5–720, startsAtMs and endsAtMs Ms, kind focus/task/habit/break/other, taskId?~ and habitId?~ UUID, status planned/done/skipped, source user/coach. RPC only. |
| focus_blocks | startedAtMs Ms, durationMs integer 1–28800000, label~ up to 120 chars, taskId~ UUID. Insert only. |
| user_preferences | theme? system/light/dark, locale? en/he, weekStartsOn? 0/1/6, timeZone? IANA, emailReminders?, inAppNotifications?, coachWebSearch? booleans. One live row. |
| coach_settings | dial? integer 0–10, panicUntil?~ Ms. One live row. |
| conversations | title?, technique?~. History is read-only in the prototype. |
| messages | Read only. conversationId UUID, role user/assistant/system, content~. |
| notifications | Read only. title, body, kind system/reminder/billing, readAt~ Ms. |
| memories | content 1–2000 chars, sector general/semantic/episodic/procedural/emotional, salience and decayRate nonnegative numbers, lastAccessed Ms, accessCount nonnegative integer, source~ chatgpt/claude/grok/other, importedAt~ Ms. |
| nags | label 1–60 chars, enabled? boolean, phrases? array of {id,text,source user/derived,status proposed/accepted/rejected}. Enabled requires accepted text without emoji. |
| flow_items | kind routine/module/card, title 1–200 chars, body 1–20000 chars, enabled boolean. Text only. New table, immutable kind. |

### Identity and view types

`uid` is the UUID of the verified InsForge user. `T[]` is an ordered array.
`Row<K>` combines the common row fields with the projection for resource K
above. The adapter maps `id` to `_id` on read. Inserts take `id`, not `_id`.
Nullable keys accept explicit null to clear a value. Absent patch keys leave
the row unchanged. Reject unknown fields, invalid dates, nonfinite numbers and
empty required text. Keep the casing of nested JSON keys. Only top-level
column names convert between camelCase and snake_case.

| Type | Fields and invariants |
| --- | --- |
| User | {id:UUID, email:string, emailVerified:true}. Normalize email by trimming and lowercasing. |
| Access | {status:pending/approved/revoked, isAdmin:boolean, email:string, paid:boolean}. Only approved users can be paid in this projection. |
| Profile | {name:string~, fullName:string~, onboardedAt:Ms~}. Owned profile only. |
| Account | {user:User, access:Access~, premium:boolean, profile:Profile~}. When approval is absent, premium is false and profile is null. |
| Session | Discriminated by status. signedOut has no payload, restricted has account, approved has account and the scoped data client. No session credentials in view state. |
| Approval | {id:UUID, email:string~, status:pending/approved/revoked}. ID is the target user. |
| ConnectionState | pending_confirm, connected, needs_reauth, unavailable, revoking or disconnected. Null means no connection. |
| PlanRow | {id:UUID, title:string 1–500, dueAt:Ms}. Allocate once per accepted draft row. |
| Proposal | {day:Day, rows:`Array<{id:UUID, sourceLine:string, title:string, durationMin?:integer 1–1440, reason?:string, decision:keep/drop}>`}. Local only. Preserve order, remove dropped items and project to PlanRow on confirm. |
| BlockDetails | {title:string, startMinute:integer 0–1439, durationMinutes:integer 5–720, startsAtMs:Ms, endsAtMs:Ms, kind:focus/task/habit/break/other}. Positive interval matching the local schedule. Reject nonexistent local times. |
| TimeBlockAction | One of {action:create, id:UUID, localDate:Day, taskId?:UUID, habitId?:UUID} plus BlockDetails, {action:edit, id:UUID, version:Ms} plus BlockDetails, {action:status, id:UUID, version:Ms, status:planned/done/skipped}, or {action:remove, id:UUID, version:Ms}. Version is the prior updatedAt. |
| MemoryCandidate | {id:UUID, content:string, source:chatgpt/claude/grok/other, selected:boolean, duplicate:boolean}. Local until reviewed. Compare trimmed normalized content with existing and other incoming lines. Preserve the source and set importedAt on save. |
| Phrase | {id:string, text:string, source:user/derived, status:proposed/accepted/rejected}. New IDs use phr_ plus ULID. Show the user’s original wording alongside any suggestion. Only accepted phrases may display as reminders. |
| NagAnswer | {nagId:UUID, answer:now/snooze/notToday, until:Ms~}. Local. Resume after the snooze or next local midnight. No background scheduler. |
| Timer | {startedAt:Ms, pausedAt:Ms~, pausedMs:integer, taskId:UUID~, label:string~}. Calculate duration from timestamps. Only focus saves a focus_blocks row. |
| Exercise | {id:string, title:Localized, steps:`Array<{text:Localized, seconds:positive integer}>`}. Position and play state are local. |
| Localized, catalog entry | Localized = {en:string, he:string}. Entry = {slug:string, title:Localized, description:Localized, permissions:Localized[]}. Local catalog only. |
| Device preferences | {largeText:boolean, readingMode:boolean, reducedMotion:boolean, plainMode:boolean}. Respect OS reduced motion. No private content in device preferences. |
| Founder draft | {subject:string, body:string}. Encode mail link locally to the published support address. No automatic send. |
| Undo | {resource:string, id:UUID, expiresAt:Ms, previous?:partial Row}. In memory, scoped to one session. For an edit restore only the changed fields after checking for a later edit. |
| Failure | {code:ErrorCode, retryable:boolean, resource?:string, id?:UUID}. Unconfirmed writes retain owner and draft ID privately for reconciliation. Do not expose SDK messages or payloads. |

### Derived views

A project is a note with pageType project. New tasks reference its ID as text. Resolve legacy project IDs or slugs only within the owner’s rows,
falling back to the existing project name when no ID exists. Board columns are
task statuses. Search returns local {resource:tasks/notes, id:UUID, title:string,
excerpt:string}. Activity is {resource, id:UUID, title:string, updatedAt:Ms}
sorted newest first. Insights and progress group the same rows by local period
and return counts, focus minutes and percentages. No separate write model.
For `flow_items`, routine body is ordered nonblank lines, module body is an
inert Markdown outline and card title/body are the question/answer. Read a
specific kind only in its designated view. Only enabled modules appear in
templates. Never execute content or use a module to alter permissions.

### Markdown, templates and local transforms

Use the [v1 codec](../../packages/utils/src/blocks.ts) for fenced `json tempo`.
The strict envelope is {id:blk_ plus ULID, v:1, type, data}. Block IDs are
stable and unique within a page. A block’s pageType is daily, weekly, project,
plain or template. A journal or brain-dump row can use plain content.

| Block | Data |
| --- | --- |
| page-meta | {pageType, date?:Day, tags:string[]}. At most one per page. |
| task | {title:string, durationMin:integer 1–1440 default 15, status:now/later/done, order:nonnegative integer, inelastic:boolean, reason?:string, scheduledAt?:ISO instant~, doneAt?:ISO instant~}. Instants include an offset or Z. |
| template | {name:string, forPageType:pageType, isDefault:boolean, tokens:string[], origin:builtin/user, status:draft/live, enabled:boolean}. Resolve supported date tokens in the preview before copying. |

`parseTempoBlocks(body:string)` returns ordered segments with {source:string,
start:integer, end:integer} and either {kind:markdown}, {kind:valid, position:integer,
block:Envelope} or {kind:broken, position:integer, blockId?:string, errorCode:string}.
`serializeTempoBlocks(segments)` returns Markdown. Preserve unrelated and
malformed segments verbatim. A broken, duplicate, oversized, unclosed or unknown
block shows a localized repair hint. Never show serialized JSON. Limits in UTF-16
units are 1,048,576 per body, 65,536 per block, 500 per text field and 200 per
short string. Maximum 256 blocks, 100 items per array, nesting depth 16.
Apply accepted edits by ID, reject a missing ID, then use `update` on notes.
No second planner write. Built-ins use stable catalog keys separate from owned
UUIDs. Running a template creates a new note with fresh block IDs.

## Operations and failures

These are the shared asynchronous client signatures. The results below are the
resolved values. Reject with Failure on errors. A shell can adapt an existing
SDK response or server-action status to this contract. Never treat a failed
read as an empty list. A zero-result detail lookup is `missing`.

| ErrorCode | Required handling |
| --- | --- |
| validation, invalid-email, invalid-code | Invalid input or malformed response. Retain editable fields, discard an expired code and offer resend. |
| session, approval, forbidden | Stop the request. Clear private state on sign-out, revoked access or account change. Show login, waiting or a denied action as appropriate. |
| missing, conflict, stale, expired | No matching live record, duplicate or changed payload, old version, or expired deadline. Reload the authoritative row before offering another edit. |
| rate-limit, unavailable | Show a local retry state. Respect provider delay. Missing configuration is unavailable until configured. Never silently switch providers. |
| unconfirmed | A write may have reached the server. Reconcile under its original owner and ID before replay. Never blindly repeat generated-ID inserts. |

All calls may fail with `validation` or `unavailable`. Identity-bound calls can
also fail with `session`. Approved operations can also fail with `approval` or
`forbidden`. Every write may be `unconfirmed`. The last column lists additional failures for each call. The SDK handles tokens privately.

| Operation | Inputs | Output | Additional errors |
| --- | --- | --- | --- |
| requestCode | email:string | void after request accepted. Web action returns {status:requested}. | invalid-email, rate-limit. Do not reveal account existence. |
| verifyCode | email:string, code:string of six digits | User. Web action returns {status:verified}, then read current. Both shells resolve account before opening any private view. | invalid-email, invalid-code, rate-limit, session |
| current | none, session credential held by adapter | User | session on missing, expired or unverified identity |
| restore | none, web cookie refresh or device secure refresh token | Session | expired credential resolves signedOut. Transport failure stays unavailable. |
| startGoogle | redirectTo:approved callback URL | {url:HTTPS URL, codeVerifier?:string} | forbidden redirect, missing verifier on native |
| finishGoogle | one-time code:string, verifier?:string | User | session, expired, invalid-code, forbidden callback or replay |
| googleIdToken | native idToken:string | User | session, expired, forbidden provider |
| signOut | none | void, clear local state even if remote revocation fails | session, unconfirmed revocation |
| account | none | Account. Read own account_gate and only if approved read profiles and premium. | missing profile, session on identity change |
| has_complimentary_premium | no arguments, approved unpaid caller only, used inside account | boolean | approval, forbidden. Unknown benefit must never be treated as paid. |
| updateProfile | uid, nonempty partial Profile | Profile | missing |
| list | uid, resource K | `Row<K>[]` of live owned records. Page internally by ascending ID in batches of 100 until exhausted. | forbidden on wrong owner, validation on deleted or malformed response |
| create | uid, writable K, fields for K plus id:UUID except goals and user_preferences | UUID of inserted row | conflict, missing linked row |
| update | uid, writable K, id:UUID, nonempty partial fields for K | UUID of updated row | missing, conflict, stale |
| archive | uid, archivable K, id:UUID, restore:boolean | server timestamp Ms. False soft-deletes, true restores. | missing, conflict, expired after five minutes |
| addPlan | uid, rows:PlanRow[1..100] in display order | UUID[] in the same order, all or none | conflict for duplicate ID or changed retry payload |
| writeTimeBlock | uid, input:TimeBlockAction | UUID matching input.id | stale version, missing linked task, habit or block, conflict |
| markNotificationRead | uid, notificationId:UUID | integer 0 or 1 changed | invalid count is validation |
| markAllNotificationsRead | uid | nonnegative integer changed | invalid count is validation |
| connectionStatus | uid | ConnectionState or null for this owner’s Executor connection | forbidden on credential access |
| approvals | uid of admin | Approval[] excluding deleted users, admins and self | forbidden unless approved active admin |
| decideApproval | uid of admin, target:UUID, status:approved/revoked | target UUID | forbidden for self or admin target, missing, conflict |

### Resource permissions and SQL binding

* **List** accepts exactly the resource rows in Shapes. **Create and update**
  accept tasks, notes, templates, habits, habit_check_ins, goals, calendar_events,
  day_plans, user_preferences, coach_settings, memories, nags and flow_items.
  **Create only** additionally accepts focus_blocks. Conversations, messages
  and notifications are read-only here. Time blocks and notification read state
  change only by named RPC. No client can write a role, entitlement, access
  decision, user ID, deletion timestamp or generated column through generic CRUD.
* **Archive and restore** accept only tasks, notes, templates, habits,
  habit_check_ins, goals, calendar_events, memories, nags and flow_items.
  Disable a nag on archive. Restoring it leaves it paused. Keep deleted rows out
  of all ordinary reads. No hard delete. Retain tombstones for the 30-day
  recovery policy. Purging is an operator job outside this build.
* The client binds owner and creation/update timestamps where required by
  grants. Preferences use database timestamps. Inserts omit the ID only for
  generated-ID tables. Existing row uniqueness must survive retries. On a
  conflict compare the original owner, ID and accepted content. A different
  payload must never overwrite an existing row. Multiple accepted memories or
  forgetting all use the individual operations and report any partial result.
* Day plans reference at most three distinct live tasks owned by the caller.
  On task completion set completedAt, on reopen clear it. Daily and weekly notes
  are unique by live owner, pageType and date. Concurrent first opens reread
  the winner. A checked habit is unique by live owner, habitId and localDate.
  Calendar intervals intersect a view when start precedes its end and end
  follows its start. A timed event with no end is a point.
* Bind `writeTimeBlock` to existing `write_time_block`. Convert action keys to
  `p_` plus snake_case, except version becomes `p_expected_updated_at`. The
  server assigns the plan, provenance and next version. Existing notification
  calls use `mark_notification_read(notification_id)` and
  `mark_all_notifications_read()`.
* The backend owner supplies proposed RPCs `flow_add_plan(p_rows jsonb)`,
  `flow_archive(p_resource text,p_id uuid,p_restore boolean)`,
  `flow_connection_status()`, `flow_approvals()` and
  `flow_decide_approval(p_id uuid,p_status text)`. Use the matching method’s
  return type. Plan rows use {id,title,due_at}. Assign todo, medium priority
  and increasing creation stamps in a transaction. Within the same priority
  and fixed/elastic group display by createdAt then ID. Retrying identical
  live IDs never duplicates work. Validate every table name against the
  archive allowlist. Check the five-minute deadline on the server.
* The wire owner comes from the authenticated request. Never pass the client’s
  uid as a privileged RPC argument. Recheck the session before publishing the
  response. A driver must validate the returned ID, owner, row count and type.

### Existing web boundaries

The web owner maintains the existing route handlers under `apps/web/app`.
These are compatibility boundaries. Mobile uses only the shared account
and planner contract and native session storage. No prototype screen calls
checkout, MCP or a provider webhook.

| Call or route | Input and access | Output | Errors |
| --- | --- | --- | --- |
| joinWaitlist · POST /api/waitlist | Public same-origin {email:string up to 254, company?:string}, at most 2048 bytes | {ok:true} for accepted or duplicate signup or ignored filled honeypot. Insert pending waitlist_signups only. | {ok:false, reason:string, upstream?:number}. 400 invalid, 403 forbidden, 429 slow_down, 502 unavailable, 503 not_configured. |
| POST /api/auth/insforge/refresh | InsForge mode, same-site session cookies and X-Tempo-Session header equal to 1 | {user:{id:string,email:string} or null}, rotated cookies if needed, no-store. Verify identity before access. | 401 signed out, 403 header missing, 503 unavailable. |
| GET /api/health | No input, public | {ok:true,service:tempo-web,proof:P-CLAUDE,commit:string,revision:string~} | Network or service unavailable. No user data. |
| GET /checkout | Legacy guarded web route, products query with product ID | Redirect to configured sandbox checkout | Provider or configuration failure. The receipt URL grants no access. |
| GET or POST /api/mcp | Legacy user bearer token, protocol headers, optional MCP request body | Upstream status and protocol response stream | Upstream auth, scope or protocol error, 502 unreachable. No app-session fallback. |
| POST /api/whop/webhook | Signed raw provider event with signature headers. Server only. | {received:true,handled:boolean} | {received:false,reason:string}. 400 invalid, 401 bad_signature, 413 too_large, 502 unavailable, 503 not_configured. |

### Provider-dependent actions

These operations define the boundary for the matching screen if the provider
is approved and wired. Until then keep them unavailable, with **no outgoing
request**. The existing offline paths remain usable. Never fabricate a reply,
recording, transaction, install or completed delivery.

| Operation | Input | Output | Additional errors |
| --- | --- | --- | --- |
| coachReply | uid, {requestId:UUID, conversationId?:UUID, text:string, locale:en/he, dial:integer 0–10} | {conversationId:UUID, message:`Row<messages>`, proposal?:Proposal}. A proposal has no write effect. | rate-limit, unavailable, forbidden if consent or processing requirements fail, conflict on changed requestId payload |
| voiceAvailability | uid, locale:en/he, platform:web/ios/android | {available:boolean, reason?:setup/unsupported/permission/privacy} | unavailable, forbidden |
| startVoice | uid, locale:en/he, explicit fresh microphone permission | {sessionId:UUID, expiresAt:Ms}. Keep transport credentials private to the adapter. | forbidden, rate-limit, unavailable |
| stopVoice | uid, sessionId:UUID | void, idempotent. Stop local capture immediately including on exit or error. | expired, unavailable. Never keep recording while retrying. |

Model and voice require verified processing arrangements and owner setup.
The consent screen for learning and anonymized sharing remains informational
until the data categories, anonymization, retention and policy are approved.
No quota bonus is granted while off. Screen sharing, background recording,
external sync, purchases, push delivery and scheduled jobs are outside this
prototype. Show their state honestly and never request permissions on load.

## Authentication and authorization

| Effective state | Allowed destinations and operations | Transition |
| --- | --- | --- |
| Signed out or unverified | Public website, signIn, signUp, verify, restore and configured sign-in operations. No owner data. | On verified identity read account. Missing configuration offers setup guidance. |
| Pending, revoked, inactive, deleted, missing or ambiguous gate | waiting, account recheck, signOut. No planner or profile data. | Only an approved, active, verified account can continue. Never infer approval from payment, waitlist or a URL. |
| Approved, onboarding incomplete | onboarding, own profile, preferences and signOut | Save profile and locale. Continue once onboardedAt exists. Retry without losing the name. |
| Approved, onboarded | All ordinary app screens, own resources only | On expiry restore or return to signIn. On revocation return to waiting. |
| Approved admin | Ordinary owner access plus approvals and decideApproval | Recheck live admin role on each decision. Demotion clears the queue immediately. |
| Practice | In-memory owner-shaped fixtures and local actions only | Exit clears everything. No credential, remote write, admin or external provider action. |

1. Verify the InsForge session server-side. Trust the provider’s verified
   identity, then require exactly one matching `account_gate.user_id` with
   `deleted_at IS NULL`, `coalesce(is_active,true)` and approved status for
   private rows. Pending and revoked users may see only their own gate result.
   Profile, paid status, role, entitlement and approval are separate checks.
   New accounts begin pending. Verify legacy paired identities on the existing
   web routes that require them. Preserve the launch-only surface restrictions.
2. RLS and least-privilege grants must protect every table and operation.
   For owner data require `user_id = auth.uid()` and `account_is_active()`
   on reads, updates and resulting rows, including inserts. Check live
   same-owner references. No anonymous planner access, reassignment or direct
   permanent deletion. Reject cross-owner IDs without confirming existence.
   Approved users cannot mutate gate rows directly. Admin RPCs recheck caller
   role and restrict the target to another live non-admin. Return only Approval
   fields. Admin rights do not confer read access to another person’s content.
3. The web adapter owns SSR cookies and refresh. Native keeps access tokens in
   memory, refresh credentials and temporary PKCE verification material in
   SecureStore, scoped to the configured preview origin. Never ship a service
   credential. Allowlist callbacks, bind the verifier to a single attempt and
   consume it once. OAuth is an optional adapter. Hide it without setup.
4. On initial entry, foreground, session change or rejected authorization,
   resolve identity and access again. Fence pending results to their original
   user. Clear cached rows, sensitive drafts, undo history, timers and admin
   projections on account change, revocation or sign-out. A stale result must
   never repopulate another user’s screen. Avoid raw text, tokens, OTPs and
   personal data in logs, analytics, navigation and error messages.
5. Check crisis language locally before any coach action. Stop processing,
   show fixed localized resources and make no model call or persistent write.
   Panic instead offers grounding and one ten-second action. If the user
   reports a bad day, offer a two-level reduction, bounded at zero. Show
   the change. No external action or proposed edit executes without explicit
   acceptance. Discard raw pasted imports, rejected lines and transient audio.

## Cross-platform acceptance

* Both shells use the same keys, call signatures and IDs. English is LTR and
  Hebrew RTL. Set language and direction on the shell, resolve mixed paragraphs
  independently, mirror directional controls and keep dates, email and codes
  legible. Use existing semantic tokens, light/dark/system themes, visible
  keyboard focus, text scaling, accessible names, sufficient contrast and
  reduced motion. Provide buttons for drag actions and keyboard navigation on
  web. Narrow screens must remain usable without horizontal page scrolling.
* Every screen distinguishes loading, empty, ready and failed reads. Localize
  errors, retain unsaved input across a failed write, offer retry, and prevent
  double submits. A disabled provider explains what is missing. A removed
  record offers five-minute Undo wherever archive is supported. A destructive
  action without restore requires confirmation. Failed or expired Undo must
  never report success.
* Start with an approved empty account. Capture three lines, edit one, drop
  one, confirm two, reload and check the same IDs and order on the other
  shell. Tick one, undo, remove and restore. Rejecting all writes nothing.
  Verify local midnight, week boundaries, non-UTC dates, daylight-saving
  transitions, Hebrew content inside English and English inside Hebrew.
* Exercise denied reads and writes as a second owner, revoked user and
  non-admin. Verify duplicate retries, stale time-block edits, changed
  identities during writes, malformed blocks, duplicate memory imports,
  crisis stop and provider absence. Check both languages for every screen
  and every gate. Record contract checks, mocked tests, device runs and live
  backend evidence separately. A practice run cannot establish persistence
  or RLS enforcement. This document authorizes no hosted changes.
