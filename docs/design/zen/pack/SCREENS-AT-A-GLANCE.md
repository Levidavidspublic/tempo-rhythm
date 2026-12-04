# Tempo Flow — every screen at a glance (8 Nov 2026)

**Verdict:** one page per screen would be 85 files, so this is the short version. For each screen: what it's for, what's on it, its states, and how the design treats it. The full spec, with every string, is `spec-<id>.md`. Order = build order. Marketing pages must match the `example-*.html` pages; app screens follow DESIGN › App screens.

Legend: **motion** marketing = scenes and reveals; app = 250 ms rules · **mascot** scenes / status (28 px + word) / status+overwhelm / small-still · **wave** where the overwhelm set may appear (WAVES.md) · **wash** = watercolour allowed.

## alpha — 59 screens

### Coming soon (public landing until launch)  ·  `spec-public-coming-soon.md`
*Public site · marketing · motion marketing · mascot scenes · wave yes · wash yes*  
**For:** The coming-soon page, identical to the mockup: waitlist sign-up and beta sign-in.  
**Sections:** header → hero (waitlist form, art stack, benefit pills) → keynote line → the problem (4 cards) → meet your metronome (4 scene cards, wave) → see it work (3-tab demo) → honesty strip → compare table → closing band → footer  

### Contact  ·  `spec-public-contact.md`
*Public site · marketing · motion marketing · mascot scenes · wave no · wash yes*  
**Sections:** Glass pill header, "Contact" active → Hero: eyebrow pill, two-tone H1 "Talk to a person. / A real human reads every message.", lede; art stack with 2 floating chips; mountains horizon → Glass form card "Write to us": email (LTR), topic select, message (dir=auto), "Send message" (the one main button), success line → Side column: Beta testers card (magic-link sign-in), Prices and the trial card (link to pricing FAQ), calm crisis card with the resting metronome (ERAN 1201) → OPEN note: no ticket yet → Closing band → Footer  

### Pricing  ·  `spec-public-pricing.md`
*Public site · marketing · motion marketing · mascot scenes · wave no · wash yes*  
**Sections:** Glass pill header (same as every public page), "Pricing" active → Hero: eyebrow pill, two-tone H1 "Clear prices. / Always visible.", lede; art = blobs → frosted disc → ensō → steady metronome → 3 floating chips; ink mountains horizon → Four tier cards on a wash, in a tilted grid: Free beta · Trial ($1, the one main button, "Start here" badge) · Pro · Max; each with a small metronome, price in mono, a voice-time meter and 3 checks → Annual note + the OPEN prices note → "Every plan / What you always get." on a torn-edge band with 6 checks and the steady metronome → FAQ: six glass accordion items (240 ms open) → Closing band (indigo, torn top edge, swell band, fading resting metronome) → Footer  

### Sign in  ·  `spec-sign-in-sign-in.md`
*Sign-in · auth · motion app · mascot small-still · wave no · wash no*  
**For:** A person enters their email and gets a magic link to sign in, with no password.  
**Has:** AuthCard, EmailField, Button, primary, Error summary, Offline banner, DividerText  
**States:** default, loading, empty, invalid, error, offline, success, disabled, preview-only  

### Sign up  ·  `spec-sign-in-sign-up.md`
*Sign-in · auth · motion app · mascot small-still · wave no · wash no*  
**For:** A person leaves their email to ask to join Tempo, without the screen ever saying whether the email is already known.  
**Has:** AuthCard, EmailField, Human check, Button, primary, Note, Error summary, Error alert, "Already in? Sign in", LanguageSwitch  
**States:** default, loading (sending), empty, invalid, error, offline, success, disabled, already listed  
**Note:** Change (Amit, 8 Nov): two ways in.  

### Link sent  ·  `spec-sign-in-link-sent.md`
*Sign-in · auth · motion app · mascot small-still · wave no · wash no*  
**For:** Tell the person the sign-in link is on its way, show the address it went to, and let them resend it or go back.  
**Has:** AuthCard, StatusPanel, Email, Resend link, Back to sign in, Resend wait line, Error alert  
**States:** default, loading (resending), empty, error, offline, success (resent), disabled  

### Approval pending  ·  `spec-sign-in-approval-pending.md`
*Sign-in · auth · motion app · mascot small-still · wave no · wash no*  
**For:** Tell the person they are on the list and that one email will come when they are let in.  
**Has:** AuthCard, StatusPanel, Email, Back to sign in, Offline banner  
**States:** default, empty, offline  
**Note:** Change (Amit, 8 Nov): below the status panel, add a quiet "Skip the wait" block with an outline button "Start the $1 trial" and the line "Your free beta spot stays saved."  

### Onboarding  ·  `spec-sign-in-onboarding.md`
*Sign-in · onboarding · motion marketing · mascot scenes · wave yes · wash yes*  
**For:** A new person sets language and reading font, a name for the coach, the coach dial, a first brain dump and privacy, in five short steps.  
**Has:** AuthCard, Progress line, Step 1, Radio groups, Step 2, Field, Step 3, Dial, Step 4, Textarea, Step 5, Switch, Buttons:, Error alert  
**States:** default, loading, empty, saving, error, offline, success, disabled, resume, Hebrew chosen, dyslexia font chosen  
**Note:** Onboarding is the bridge (DESIGN › App screens): it may use marketing motion. No new step is added: the five steps of the 2 Nov spec stay as they are.  

### Today  ·  `spec-today-today.md`
*Today and reflection · app · motion app · mascot status+overwhelm · wave yes · wash no*  
**For:** Show today's daily page: one Next up task, the intention, an energy pick, the task list and time blocks.  
**Has:** TempoShell, Page head, NextUpCard, Intention, EnergyBlock, TaskBlock / TaskRow, TimeBlock rows, Backlinks, StateEmpty, UndoToast, CoachButton  
**States:** default, loading, empty, error, offline, success (tick), all done, timer running / paused, undo  
**Note:** This is the dashboard. The `/dashboard` route has no ticket; Today is the home.  

### Brain dump  ·  `spec-today-brain-dump.md`
*Today and reflection · app · motion app · mascot status · wave no · wash no*  
**For:** The person types everything on their mind, gets a proposed plan, and accepts, edits or rejects each line before anything goes onto Today.  
**Has:** Page head, Textarea field, Button, primary, Secondary actions, Proposal section, Proposal row, Add button, UndoToast, StateEmpty, CoachButton / CoachPanel  
**States:** default, loading, empty, error, offline, review, editing a row, disabled, success, undo  

### Journal  ·  `spec-today-journal.md`
*Today and reflection · app · motion app · mascot status · wave no · wash no*  
**For:** Show one gentle prompt for today and let the person save one entry, with past entries below.  
**Has:** Page head, Today's prompt, Entry form, Search and month filter, Earlier entries, Load more, UndoToast, StateEmpty  
**States:** default, loading, empty, error, offline, success, end of list  

### Insights  ·  `spec-today-insights.md`
*Today and reflection · app · motion app · mascot status · wave no · wash no*  
**For:** Show a few gentle patterns in plain words, plus two charts (tasks by weekday, focus minutes by week), each with a one-sentence summary.  
**Has:** Page head, Range filter, Pattern cards, BarChart, LineChart, ChartSummary, Notice, Coach observations, StateEmpty  
**States:** default, loading, empty, error, offline, no observations  

### Recent activity  ·  `spec-today-activity.md`
*Today and reflection · app · motion app · mascot status · wave no · wash no*  
**For:** Show everything that changed in the last seven days, by the person or by the coach, with a 5-minute Undo on coach changes.  
**Has:** Page head, Notice, Segmented filter, Day groups, ListRow, End slot, Load more, UndoToast, StateEmpty  
**States:** default, loading, empty, filtered to nothing, error, offline, success (undo), disabled, undo countdown, end of list  

### Notifications  ·  `spec-today-notifications.md`
*Today and reflection · app · motion app · mascot status · wave no · wash no*  
**For:** List in-app notices, newest first, and let the person mark one or all as read.  
**Has:** Page head, Groups, ListRow, Preferences row, StateEmpty  
**States:** default, loading, empty, error, offline, success, disabled  

### Coach panel  ·  `spec-chat-coach-panel.md`
*Chat (coach) · app · motion app · mascot status · wave no · wash no*  
**For:** The coach opens beside Today, answers in short lines, and shows an exact preview of any change that the person can accept, edit or reject.  
**Has:** CoachPanel, CoachMessage, ProposalCard, Composer, TypingIndicator, UndoToast, Moved note, StateError, CoachButton  
**States:** default, loading, empty, error, offline, thinking, success (accept), rejected, editing, disabled, undo, message errors  

### Coach conversation  ·  `spec-chat-coach-thread.md`
*Chat (coach) · app · motion app · mascot status · wave no · wash no*  
**For:** The full conversation with the coach: every proposal kind, streaming replies, the coach-style dial, the "I'm overwhelmed" grounding card, and the crisis view.  
**Has:** Page head, PanicButton, "Coach style" button + sheet, "Talk with voice" link, GroundingCard, UserMessage, ProposalCard, Streaming turn, CrisisCard, Composer, UndoToast, StateError  
**States:** default, loading, empty, error, offline, success (accept), disabled, streaming, rejected / editing, dial sheet, grounding, crisis, undo  

### Chat history  ·  `spec-chat-coach-history.md`
*Chat (coach) · app · motion app · mascot status · wave no · wash no*  
**For:** List every past conversation with the coach, grouped by time, and find one by meaning or by exact words.  
**Has:** Page head, ChatSearch, Count, ChatHistoryList, StateEmpty  
**States:** default, loading, empty, filtered to nothing, error, offline, success, disabled  

### Notes list  ·  `spec-notes-notes-list.md`
*Notes · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees all their pages in one list, narrows it by period, search or pinned, and starts a new page.  
**Has:** TempoShell, Sidebar / PageTree, Page header, Period filter, Search field, Pinned-only toggle, List rows, Count status, Undo notice, Empty state, Error state, Offline banner  
**States:** default, loading, empty, error, offline, success, filtered-to-nothing, undo  

### Page editor  ·  `spec-notes-page-editor.md`
*Notes · app · motion app · mascot status · wave no · wash no*  
**For:** A person reads and writes one Markdown page, with tasks and other blocks drawn in place, and it saves on its own.  
**Has:** TempoShell, Topbar, NotesScreen + PageEditorView / PageEditor, BlockHandle, SlashMenu, Backlinks, Wikilink, TaskBlock / TaskRow, CoachButton, TabBar, Offline banner  
**States:** default, loading, empty, error, offline, success, slash menu open, broken block, backlinks empty, undo  

### New page  ·  `spec-notes-new-page.md`
*Notes · app · motion app · mascot status · wave no · wash no*  
**For:** When a person starts a page, the app proposes one template; they accept it in one tap, pick another, start a plain note, or save the page as a template.  
**Has:** TempoShell, Empty PageEditor, TemplateBlock, Template picker, Buttons, State switch, Undo toast, Offline banner  
**States:** default, loading, empty, error, offline, success, offer dismissed, undo  

### Daily note  ·  `spec-notes-daily-note.md`
*Notes · app · motion app · mascot status · wave no · wash no*  
**For:** A person opens today's page in a quiet focus view, accepts the Daily template once, and writes the day's sections.  
**Has:** Bare top bar, Page, TemplateBlock, Sections after accept, EnergyBlock / Dial, TaskBlock / TaskRow, Backlinks, Offline banner  
**States:** default, loading, empty, error, offline, success, plain (offer dismissed)  

### Weekly page  ·  `spec-notes-weekly-page.md`
*Notes · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees one week: their intentions at the top and their tasks grouped by day, with a 7-day strip to pick a day.  
**Has:** TempoShell, Page head, WeekStrip, Section, ListRow, Backlinks, Offline banner  
**States:** default, loading, empty, error, offline, day selected, day with nothing planned  

### Tasks list  ·  `spec-tasks-tasks-list.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees all their open tasks in one calm list, finds one with search, filter and sort, and ticks it off.  
**Has:** TempoShell, Page header, Toolbar, SearchInput, Segmented filter, SortMenu, ListRow, LoadMore, Undo toast, State parts  
**States:** default, loading, empty, filtered-to-nothing, error, offline, success, all loaded, undo  

### Task sheet  ·  `spec-tasks-task-sheet.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person edits one task's details, or writes a new one, and can ask Tempo to nag them about it in their own words.  
**Has:** Sheet / dialog, Form, Field, TextInput, Select, Radio, Segmented, Switch, Textarea, Checkbox, Buttons, Background, Offline banner  
**States:** default, loading, empty, invalid, error, offline, success, disabled, nag form open, undo  

### Goals  ·  `spec-tasks-goals.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees the goals they wrote in their own words, with a status for each, narrows them with a filter, and writes a new one.  
**Has:** TempoShell, Page header, Segmented filter, ListRow, ProjectStatus, Create, State parts  
**States:** default, loading, empty, filtered-to-nothing, error, offline, success, goal with no project, undo  

### Goal detail  ·  `spec-tasks-goal-detail.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person opens one goal and sees its linked projects and tasks and one suggested next step.  
**Has:** TempoShell, Page header, Why this matters, Next step, Linked projects, Linked tasks, Primary action, State parts  
**States:** default, loading, empty, error, offline, no next step, undo  

### Goals progress  ·  `spec-tasks-goals-progress.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees a quiet picture of how their goals are going: done tasks per goal and small steps per week, each chart with a one-sentence summary.  
**Has:** TempoShell, Page header, BarChart, LineChart, ChartSummary, Range switch, In words list, State parts  
**States:** default, loading, empty, error, offline, highlighted bar  

### Projects  ·  `spec-tasks-projects.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their projects with a status for each, narrows them by status, and starts a new one.  
**Has:** TempoShell, Page header, Segmented filter, ListRow, ProjectStatus, Per-project links, Create, State parts  
**States:** default, loading, empty, filtered-to-nothing, error, offline, success, paused, undo  

### Project detail  ·  `spec-tasks-project-detail.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person opens one project and sees its pages, tasks and goals in one place, and adds a task.  
**Has:** TempoShell, Page head, Section "Goals", Section "Tasks", Section "Pages in this project", Backlinks, State parts  
**States:** default, loading, empty, error, offline, success, undo  

### Project kanban  ·  `spec-tasks-project-kanban.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees a project's tasks as three columns and moves each card with buttons, never needing drag.  
**Has:** TempoShell, Page header, Kanban, KanbanCard, Undo toast, State parts  
**States:** default, loading, empty (board), empty (column), error, offline, success, disabled, undo  

### Nags  ·  `spec-tasks-nags.md`
*Tasks, goals, projects and nags · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees every nag they set up, adds phrases in their own words, and can switch a nag on only once it has an accepted phrase.  
**Has:** TempoShell, Page header, Add a phrase form, Your nags list, Phrase rows, Disabled-switch reason, Undo toast, State parts  
**States:** default, loading, empty, error, offline, success, disabled, suggested phrase, undo  

### Calendar  ·  `spec-calendar-calendar.md`
*Calendar and planning · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their month, week or day, picks a day to see its events, and adds, edits or deletes an event.  
**Has:** PageHeader, MonthGrid, Dot, Legend, WeekColumns, DayTimeline, Day agenda, Add event sheet, Edit and delete, UndoToast, StateOffline  
**States:** default, loading, empty, empty day, error, form error, offline, success, disabled, delete confirm  

### Plan  ·  `spec-calendar-plan.md`
*Calendar and planning · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees the same time data as a day, a week or a month, with fixed items held in place and flexible items around them.  
**Has:** PageHeader, Segmented, Legend line, DayTimeline, WeekColumns, MonthGrid, StateOffline  
**States:** default, week, month, loading, empty, error, offline  

### Habits  ·  `spec-habits-habits.md`
*Habits and routines · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees each habit with its last 7 days and logs today with one tap, with no streak and no blame.  
**Has:** PageHeader, Section, HabitBlock, ListRow, Welcome-back notice, Form, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, welcome back, add form error  

### Habit detail  ·  `spec-habits-habit-detail.md`
*Habits and routines · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees one habit over the last 6 weeks, logs or un-logs a day, and sets a reminder in their own words.  
**Has:** PageHeader, HabitBlock, Summary line, Reminder block, Reminder sheet, Start fresh / Pause, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, paused, reminder form error  

### Routines  ·  `spec-habits-routines.md`
*Habits and routines · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their routines, sees which one fits right now, and starts or resumes it.  
**Has:** PageHeader, ListRow, Routine card / row content, "Fits right now" badge, Paused line, Footnote, StateOffline  
**States:** default, loading, empty, error, offline, success, paused run, no suggestion  

### Routine detail  ·  `spec-habits-routine-detail.md`
*Habits and routines · app · motion app · mascot status · wave no · wash no*  
**For:** A person walks through a routine one step at a time, can pause, and ends on a calm finish.  
**Has:** PageHeader, Guided step, Primary button, Secondary actions, Paused notice, Step list, Finish panel, StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, paused, finished, skipped  

### Search  ·  `spec-search-search.md`
*Search and navigation · app · motion app · mascot status · wave no · wash no*  
**For:** A person types a word or a half-remembered idea and finds it across pages, tasks and coach chats.  
**Has:** PageHeader, SearchInput, Kind filter, Mode filter, When filter, Result count, Result groups, ListRow, Recent searches, StateOffline  
**States:** default, loading, empty, no results, error, offline, filtered to nothing  

### Command palette  ·  `spec-search-command-palette.md`
*Search and navigation · app · motion app · mascot status · wave no · wash no*  
**For:** A person presses Ctrl K and jumps to a page, a place or an action without leaving the keyboard.  
**Has:** CommandPalette dialog, SearchInput, Listbox, Jump targets, Actions, Key hint footer, StateOffline  
**States:** default, loading, empty, error, offline, success, filtered  

### Modules  ·  `spec-modules-modules.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees every module and scheduled job, turns any of them on or off, and can switch on Plain mode to pause all their own modules at once.  
**Has:** PageHeader, SettingsSection, PlainModeBanner, Section "Your modules", ModuleCard, Section "Scheduled jobs", Section "Built in", ModuleSummary, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, plain, failed job run  

### Module preview  ·  `spec-modules-module-preview.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees a module the coach wrote, drawn on a real page, and approves or discards it; a module that failed its check can never go live.  
**Has:** PageHeader, Split, Preview card, CoachArtifact, ModuleSummary, Approve, Notice, MobileSheet, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, invalid, discard confirm, discarded  

### Templates  ·  `spec-modules-templates.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person finds a template, built-in or their own, and uses, edits, duplicates or deletes it.  
**Has:** PageHeader, Toolbar, Section "Built-in", Section "Yours", Help card, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, filtered, filtered to nothing  

### Template builder  ·  `spec-modules-template-builder.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person builds a template as blocks, sees a live preview of the page it makes, and saves it.  
**Has:** MobileTopBar, Split `--even`, PageEditor, Blocks, BlockHandle, SlashMenu, TemplatePreview, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, slash menu open  

### Template run  ·  `spec-modules-template-run.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person uses a template by answering its questions one at a time, then makes the page.  
**Has:** MobileTopBar, Split, TemplateRunStep, RunSteps, Card "The page will get", StatusPanel, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, skipped step, resume  

### Template editor  ·  `spec-modules-template-editor.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person edits a template as a plain form: name, purpose, page type, tags and sections in order.  
**Has:** PageHeader, FormErrorSummary, Form, Field, Section "Sections, in order", "Add a section", Switch row, "Save changes", UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, invalid  

### Template sketch  ·  `spec-modules-template-sketch.md`
*Modules and templates · app · motion app · mascot status · wave no · wash no*  
**For:** A person writes a rough outline in plain lines, and the coach turns it into a template proposal they can accept, edit or reject; nothing saves until Accept.  
**Has:** PageHeader, Split `--even`, Form, Hints card, TypingIndicator, CoachMessage, ProposalCard, Notice, UndoToast, StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, thinking, stale, rejected  

### Profile  ·  `spec-settings-profile.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person edits their full name, the name Tempo calls them, their Hebrew address form, their email and their language.  
**Has:** TempoShell, SettingsSection, Form, FormErrorSummary, Field / TextInput, Radio, EmailField, Select, Button, primary, Button, ghost, SettingRow, StateLoading / StateError / StateOffline, UndoToast  
**States:** default, loading, error, field-errors, offline, success, disabled, email-change pending  

### Preferences  ·  `spec-settings-preferences.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person sets how Tempo looks, how the coach behaves and how their week works, and each change saves at once.  
**Has:** TempoShell, SettingsSection, SettingRow, Segmented, Switch, Badge, Dial, Select, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success, disabled, dial-moving  

### Privacy  ·  `spec-settings-privacy.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person controls usage data, asks for a copy of everything, and can delete their account with a 30-day grace period.  
**Has:** TempoShell, Notice, pending deletion, SettingsSection, SettingRow, SettingRow `tone=danger`, ConfirmDialog, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success, disabled, export requested, deletion pending, restored  

### What Tempo remembers  ·  `spec-settings-memory.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees every memory Tempo keeps and every link it guessed, and can forget one, confirm a guess, export all, or forget everything.  
**Has:** TempoShell, Segmented, MemoryItem, MemoryItem, guess variant, ExportArea, SettingRow `tone=danger`, Confirm sheet, UndoToast, StateEmpty / StateLoading / StateError / StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, filtered-to-nothing, undo (one), undo (all)  

### Import memory  ·  `spec-settings-memory-import.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person brings what ChatGPT or Claude remembers about them into Tempo, choosing item by item what to keep, with nothing saved until Save.  
**Has:** TempoShell, Step 1 section, Step 2 section, StatusPanel, UndoToast, StateEmpty / StateLoading / StateError / StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, empty paste, review (`?view=review`), edit item, drop item, duplicate, undo  

### Ask the founder  ·  `spec-settings-ask-founder.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person sends a message to Amit, with only their name and email attached.  
**Has:** TempoShell, SettingsSection, Form, Field / TextInput, Textarea, Radio, Notice, info, Button, primary, StatusPanel, StateLoading / StateError / StateOffline  
**States:** default, loading, error, field-errors, offline, success (sent), disabled  

### Plan and billing  ·  `spec-billing-billing.md`
*Plans and billing · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees every price in full, their current plan, and exactly when they will be told before any charge.  
**Has:** TempoShell, BillingNotice, Segmented, TierCard, SettingsSection, SettingRow, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success, disabled, yearly, current plan  

### Trial ending  ·  `spec-billing-trial-end.md`
*Plans and billing · app · motion app · mascot status · wave no · wash no*  
**For:** A person on the trial learns plainly what happens when it ends, and picks one of three calm choices.  
**Has:** AuthCard, Facts list, Button, primary, Button, secondary, Button, danger-ghost, Notice, caution, StatusPanel, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success (continued), success (cancelled), disabled, confirm cancel  

### Landing  ·  `spec-public-landing.md`
*Public site · marketing · motion marketing · mascot scenes · wave yes · wash yes*  
**For:** The public home page says what Tempo is, who it is for and what it costs, and offers one action: Ask to join.  
**Has:** SiteHeader, LanguageSwitch, Hero, FeatureRow, HowItWorks, FeatureRow, live voice, Who it's for, Pricing, FAQ, SiteFooter, StateOffline  
**States:** default, offline, Hebrew  
**Note:** Header and footer (all public pages): copy them exactly from `example-pricing.html`: the logo plus "Tempo Flow"; Pricing · About · Contact · עברית · "Beta tester? Sign in" in a glass pill header; the footer with the logo line, the crisis line and Pricing · About · Contact · Privacy · Terms · עברית. The 2 Nov header strings (brand "Tempo", "What it is", "Sign in", the EN/עב pill) are replaced.  
**Note:** Before launch: this route serves the coming-soon page, identical to the reference (see `public-coming-soon.md`).  

### About  ·  `spec-public-about.md`
*Public site · marketing · motion marketing · mascot scenes · wave no · wash yes*  
**For:** The About page says why Tempo exists, makes five promises, and ends with one action: Ask to join.  
**Has:** SiteHeader, LanguageSwitch, Hero, "Why it exists", "What we promise", "What Tempo is not", Button, primary, StateOffline  
**States:** default, offline, Hebrew  
**Note:** Header and footer (all public pages): copy them exactly from `example-pricing.html`: the logo plus "Tempo Flow"; Pricing · About · Contact · עברית · "Beta tester? Sign in" in a glass pill header; the footer with the logo line, the crisis line and Pricing · About · Contact · Privacy · Terms · עברית. The 2 Nov header strings (brand "Tempo", "What it is", "Sign in", the EN/עב pill) are replaced.  

### Changelog  ·  `spec-public-changelog.md`
*Public site · marketing · motion marketing · mascot scenes · wave no · wash yes*  
**For:** A plain list of what changed in Tempo, newest first, each change marked New, Better or Fixed.  
**Has:** SiteHeader, LanguageSwitch, Hero, ChangelogEntry, Closing block, StateOffline  
**States:** default, offline, Hebrew  
**Note:** Header and footer (all public pages): copy them exactly from `example-pricing.html`: the logo plus "Tempo Flow"; Pricing · About · Contact · עברית · "Beta tester? Sign in" in a glass pill header; the footer with the logo line, the crisis line and Pricing · About · Contact · Privacy · Terms · עברית. The 2 Nov header strings (brand "Tempo", "What it is", "Sign in", the EN/עב pill) are replaced.  
**Note:** ChangelogEntry (TFV2-0316), one per release: "Version {n}", date, and a short list of changes. Each change has an icon and a word: New, Better or Fixed.  

### Offline  ·  `spec-system-offline.md`
*System · system · motion app · mascot none · wave no · wash no*  
**For:** When the device has no connection, Tempo still opens and says plainly that it is offline, instead of showing a dead page.  
**Has:** Service worker, StateOffline, Offline page, Manifest + icons  
**States:** offline, success  

### Empty states gallery  ·  `spec-system-empty-states.md`
*System · system · motion app · mascot none · wave no · wash yes*  
**For:** One internal page shows every empty, loading, error and offline pattern in Tempo, each labelled with the screen it belongs to.  
**Has:** TempoShell, Copy rules card, Four sections, CardGrid, StateEmpty / StateLoading / StateError / StateOffline, SettingsSection  
**States:** default, offline  

## MVP — 13 screens

### Today  ·  `spec-mobile-today.md`
*Mobile app (Expo) · app · motion app · mascot status+overwhelm · wave yes · wash no*  
**For:** The phone's home tab: a greeting, the day's tasks and a button to capture a thought.  
**Has:** MobileTopBar, Greeting, TaskRow, Floating capture button "+", StateLoading, StateEmpty, StateError, StateOffline, UndoToast, TabBar, v3 only, scope OPEN:  
**States:** default, loading, empty, error, offline, success, undo  

### Capture  ·  `spec-mobile-capture.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person writes down one thought fast and saves it, with an Undo.  
**Has:** MobileSheet, Text input, Save button, Hint, Segmented, "Where should it go?", PushToTalk "Hold to talk", "Not now", StateError notice, StateOffline, UndoToast  
**States:** default, loading, empty, error, offline, success, disabled, undo  

### Coach  ·  `spec-mobile-coach.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person talks with the coach in writing, and can switch to a voice call when voice is on.  
**Has:** MobileTopBar, Thread list rows, Conversation, ProposalCard + ChangePreview, ReadAloudButton, Composer, Mic entry, Starting points, TypingIndicator, StateError, TabBar  
**States:** default, loading, empty, error, offline, mic-disabled, disabled, undo  

### Voice call  ·  `spec-mobile-voice-call.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person talks with the coach out loud and sees every word as text; until voice is live, the screen says plainly that it is not connected.  
**Has:** VoiceCall frame, CallMinutes, LanguageChip, State word, AudioLevel, LiveTranscript, CallActionConfirm, Interrupt, MicToggle, EndCall, PushToTalk "Hold to talk", "Back to chat", Notice  
**States:** default (not-connected), loading (connecting), empty, live, paused, ending, error, unavailable reasons, offline, low minutes, success, disabled  

### Tasks  ·  `spec-mobile-tasks.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their open tasks, ticks them done and adds new ones.  
**Has:** MobileTopBar, PageHeader, SearchInput, Segmented filter, Section heads, TaskRow, "Add a task", StateLoading, UndoToast, TabBar  
**States:** default, loading, empty, error, offline, success, undo, filtered-to-nothing  

### Notes  ·  `spec-mobile-notes.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person finds and opens their notes.  
**Has:** MobileTopBar, PageHeader, SearchInput, Tag filters, Note list, Floating "+", StateLoading, TabBar  
**States:** default, loading, empty, error, offline, filtered-to-nothing  

### Journal  ·  `spec-mobile-journal.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person writes a short entry for today and reads past entries.  
**Has:** MobileTopBar, PageHeader, New entry / today's entry form, Entries list, StateLoading, TabBar  
**States:** default, loading, empty, error, offline, success  

### Habits  ·  `spec-mobile-habits.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their habits and logs today's check-ins.  
**Has:** MobileTopBar, PageHeader, Habit cards, Last 7 days, Welcome-back notice, "New habit", UndoToast, StateLoading, TabBar  
**States:** default, loading, empty, error, offline, success, welcome back, paused / undo  

### Calendar  ·  `spec-mobile-calendar.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their days and the events on the day they pick.  
**Has:** MobileTopBar, PageHeader, Day picker, Legend, Day agenda, Day empty, StateLoading, TabBar  
**States:** default, loading, empty, error, offline, day with nothing  

### Routines  ·  `spec-mobile-routines.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person picks a routine and runs it one step at a time.  
**Has:** MobileTopBar, PageHeader, Resume card, Routine list, "Make a new routine with the coach", Guided step, Step controls, Paused notice, Finish panel, StateLoading, TabBar  
**States:** default, loading, empty, error, offline, running, paused, success (finished)  

### Templates  ·  `spec-mobile-templates.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees ready-made page templates and makes a new page from one with a single tap.  
**Has:** MobileTopBar, PageHeader, Ask-the-coach card + Button, primary, SearchInput, Segmented filter, Section, Template card, Badge, UndoToast, StateLoading / StateEmpty / StateError / StateOffline, TabBar  
**States:** default, loading, empty, error, offline, success, disabled, filtered-to-nothing, undo  

### Settings  ·  `spec-mobile-settings.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person changes their profile, preferences, accessibility and language on the phone, and each change applies at once.  
**Has:** MobileTopBar, PageHeader, SettingsSection, TouchRow, Switch, Segmented, Field, Dial 0–10, MobileSheet, Button, StateLoading / StateError / StateOffline, TabBar  
**States:** default, loading, empty, error, offline, success, disabled, switch on / off, sign-out confirm, delete confirm  

### Onboarding  ·  `spec-mobile-onboarding.md`
*Mobile app (Expo) · onboarding · motion marketing · mascot scenes · wave yes · wash yes*  
**For:** A new person is welcomed and sets their first preferences, then lands on Today.  
**Has:** Welcome view, Step indicator, Radio, Field, Dial 0–10, Textarea, SettingRow + Switch, Button, primary, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success, disabled, step 1–5, skipped  

## Gen 1 — 6 screens

### Live voice call  ·  `spec-chat-voice-call.md`
*Chat (coach) · app · motion app · mascot status · wave no · wash no*  
**For:** A live voice conversation with the coach: speak and hear replies, cut in, see everything said as text, and end the call.  
**Has:** Mic entry in the coach composer, VoiceCall dialog, AudioLevel, State word, Hint, LiveTranscript, In-call action line, Controls, LanguageChip, Error notice  
**States:** default (live), loading (connecting), empty, error, offline, success, disabled, idle, paused, interrupted, push-to-talk held, ending / ended, voice-off / voice-language / voice-budget, session ended by server  

### Bring your own key  ·  `spec-settings-byok.md`
*Settings and memory · app · motion app · mascot status · wave no · wash no*  
**For:** A person stores their own AI keys, sees them only masked, tests a connection, and deletes a key.  
**Has:** Key list, Add key form, Status line per key, Delete confirm, StateEmpty / StateLoading / StateError / StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, testing, tested-ok, tested-fail  

### Study decks  ·  `spec-mobile-study-decks.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees their study decks with how many cards are due today, and starts a review.  
**Has:** Deck list, ListRow / TouchRow, Button, primary, StateLoading / StateEmpty / StateError / StateOffline  
**States:** default, loading, empty, error, offline, disabled  

### Study review  ·  `spec-mobile-study-review.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person goes through due flashcards one at a time and rates how well they knew each one.  
**Has:** Flashcard, Quality buttons, Session complete, StateLoading / StateError / StateOffline  
**States:** default (active), loading, empty, error, offline, success (complete), disabled, answered (feedback), front / back  

### Study test  ·  `spec-mobile-study-test.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person takes a recall quiz on a deck and sees their score.  
**Has:** Quiz, Score result, Button, StateLoading / StateError / StateOffline  
**States:** default (active), loading, empty, error, offline, success (complete), disabled, answered  

### Study progress  ·  `spec-mobile-study-stats.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person sees how many of their study cards are new, learning and reviewing.  
**Has:** Counts, BarChart, ChartSummary, StateLoading / StateEmpty / StateError / StateOffline  
**States:** default, loading, empty, error, offline  

## Gen 2 — 7 screens

### Family  ·  `spec-billing-family-plan.md`
*Plans and billing · app · motion app · mascot status · wave no · wash no*  
**For:** A family-plan owner sees members, invites someone by email and removes a member; a member can leave; nobody sees anyone else's data.  
**Has:** FamilyMembers, Invite, StateEmpty / StateLoading / StateError / StateOffline  
**States:** default, loading, empty, error, offline, success, disabled, member limit, pending invite  

### Turn on reminders  ·  `spec-mobile-enable-push.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** The app explains why reminders help and asks once for push permission.  
**Has:** Card, Button, primary, Button, secondary or ghost, Link  
**States:** default, loading (requesting), error, offline, success (granted), disabled, denied  

### Notifications  ·  `spec-mobile-notification-prefs.md`
*Mobile app (Expo) · app · motion app · mascot status · wave no · wash no*  
**For:** A person turns reminder types on or off and sees whether push notifications are on.  
**Has:** Switch rows, Push status row, SettingsSection / SettingRow, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success, disabled, push denied  

### Desktop settings  ·  `spec-desktop-settings.md`
*Desktop app (Tauri) · app · motion app · mascot status · wave no · wash no*  
**For:** A person picks start-at-login, automatic updates and theme for the desktop app, saved on this computer.  
**Has:** Switch, Segmented, SettingRow, StateLoading / StateError  
**States:** default, loading, error, success, disabled  

### Desktop onboarding  ·  `spec-desktop-onboarding.md`
*Desktop app (Tauri) · onboarding · motion marketing · mascot scenes · wave no · wash yes*  
**For:** On first launch after sign-in, a short three-step setup picks language and theme, then opens Today.  
**Has:** Step 1, Welcome, Step 2, Language, Step 3, Theme, Button, primary, Skip, StateLoading / StateError  
**States:** default, loading, error, success, disabled, skipped, Hebrew picked  

### Marketplace  ·  `spec-marketplace-marketplace.md`
*Marketplace · app · motion app · mascot status · wave no · wash no*  
**For:** A signed-in person browses published plugins with search, a category filter and a sort, and opens one.  
**Has:** TempoShell, PageHeader, SearchInput, Segmented, SortMenu, MarketplaceList, StateLoading / StateEmpty / StateError / StateOffline  
**States:** default, loading, empty, error, offline, disabled, filtered-to-nothing  

### Plugin detail  ·  `spec-marketplace-plugin-detail.md`
*Marketplace · app · motion app · mascot status · wave no · wash no*  
**For:** A person reads what one plugin does and which permissions it asks for, before choosing to install it.  
**Has:** PageHeader, ModuleSummary, PermissionList, Button, primary, StateLoading / StateError / StateOffline  
**States:** default, loading, error, offline, success, disabled, not-found, update available  
