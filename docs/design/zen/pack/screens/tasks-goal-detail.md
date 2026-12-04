# Goal detail — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/goals/[id]` | TFV2-0137 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Task rows are at least 44 px: title, minutes in IBM Plex Mono, tag. Done rows strike through at once and show the Undo toast.
- No red for lateness and no "overdue" (RULES R5). Due times are neutral ink.
- Kanban cards move with buttons; the card slides 180 ms between columns (EXTRAPOLATED, earlier marked OPEN).
- Nags show only the user's own words: no emoji, no icon (RULES R6).

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] In-app motion ≤ 250 ms, transform and opacity only; the mascot never swings here.
- [ ] No watercolour behind content on this screen.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-goal-detail.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/goals/[id]` (`apps/web/app/(tempo)/goals/[id]/page.tsx`, exists on integration; `components/goals/goal-detail-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/goal-detail.html`
**Built by:** TFV2-0137 (screen) · TFV2-0097 (component) · TFV2-0069 (backend; `goals.get` in TFV2-0069a, `goals.nextStep` in TFV2-0069b)

### Purpose
A person opens one goal and sees its linked projects and tasks and one suggested next step.

### Who sees it and when
- A signed-in person who opens a goal from the Goals list or from Goals progress (v3 `goals.html`, `goals-progress.html`: open a goal → `/goals/[id]`).
- Listed in APP-FLOW §1 as a Library route (placeholder today, #458).

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header** (v3): back link "All goals", goal title, status word with icon (ProjectStatus TFV2-0096 pattern), gentle progress line ("4 of 9 linked tasks done").
- **Why this matters** (v3): the goal's why in the person's words, editable.
- **Next step** (TFV2-0137 SPEC "Next step"; v3 "Next small step" in a NextUpCard TFV2-0051 pattern): one task, its minutes, a one-line reason.
- **Linked projects** (TFV2-0137 SPEC): ListRow (TFV2-0097) per project, with its status word; each opens the project.
- **Linked tasks** (TFV2-0137 SPEC): task rows that can be ticked (v3; TaskRow TFV2-0042 pattern).
- **Primary action**: "Add a step" (TFV2-0137 SPEC). Also "Link a project" (TFV2-0137 SPEC action).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Title, status, why, next step, linked projects, linked tasks. | TFV2-0137 SPEC + TESTS |
| loading | Skeleton; v3 label "Loading this goal". | TFV2-0137 SPEC; v3 |
| empty | No steps yet: "This goal has no steps yet." / "You can link a project that already exists, or add one small task that points here." | TFV2-0137 SPEC + TESTS |
| error | "Couldn't open this goal." plus Retry. | TFV2-0137 SPEC + TESTS |
| offline | Banner; read and tick, sync later. | TFV2-0137 SPEC; v3 flow 6 |
| success | n/a as a screen state. A ticked task updates the progress line at once (v3). | v3 flow 5 |
| disabled | n/a. | TFV2-0137 |
| no next step | `goals.nextStep` returns `null` when no open task exists. What shows is not specified. See OPEN. | TFV2-0069b SPEC |
| undo | v3: ticking a task and linking a project offer Undo for 5 minutes. | v3 header |

### Visible strings (EN / HE)

### From the ticket (TFV2-0137) — these win where the v3 file differs
| EN | HE |
|---|---|
| This goal has no steps yet. | למטרה הזו עדיין אין צעדים. |
| You can link a project that already exists, or add one small task that points here. | אפשר לקשר פרויקט שכבר קיים, או להוסיף משימה קטנה אחת שמכוונת לשם. |
| Next step | הצעד הבא |
| Couldn't open this goal. | לא הצלחנו לפתוח את המטרה הזו. |

### Full string table from `docs/design/v3/screens/web/goal-detail.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.plan` | Plan | תכנון |
| `nav.dump` | Brain dump | פריקת מחשבות |
| `nav.coach` | Coach | מאמן |
| `rail.library` | Library | ספרייה |
| `nav.tasks` | Tasks | משימות |
| `nav.calendar` | Calendar | לוח שנה |
| `nav.notes` | Notes | פתקים |
| `nav.habits` | Habits | הרגלים |
| `nav.goals` | Goals | מטרות |
| `nav.projects` | Projects | פרויקטים |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `gd.title` | Feel settled at home | להרגיש בבית |
| `top.saved` | Saved | נשמר |
| `gd.back` | All goals | כל המטרות |
| `status.active` | Active | פעילה |
| `gd.along` | Moving along. | מתקדם בנחת. |
| `gd.of` | of | מתוך |
| `gd.tasksdone` | linked tasks done. | משימות מקושרות בוצעו. |
| `gd.link` | Link a project | לקשר פרויקט |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `gd.why.h` | Why this matters | למה זה חשוב |
| `gd.why` | Coming home should feel easy, not like another list. A smaller flat closer to work, a kitchen that works, and evenings that are mine again. | לחזור הביתה צריך להרגיש קל, לא עוד רשימה. דירה קטנה יותר קרוב לעבודה, מטבח שעובד, וערבים שהם שוב שלי. |
| `gd.next` | Next small step | הצעד הקטן הבא |
| `task.books` | Pack one box of books | לארוז קרטון אחד של ספרים |
| `gd.next.why` | It's the smallest piece that moves the flat forward. One box is enough for today. | זה החלק הקטן ביותר שמקדם את הדירה. קרטון אחד מספיק להיום. |
| `unit.min` | min | דק׳ |
| `energy.quiet` | Quiet | שקט |
| `gd.start` | Start 15 minutes | להתחיל 15 דקות |
| `gd.notnow` | Not now | לא עכשיו |
| `gd.smaller` | Make it smaller | להקטין את זה |
| `gd.proj.h` | Linked projects | פרויקטים מקושרים |
| `pr.moving` | Moving flat | מעבר דירה |
| `gd.done` | done | בוצעו |
| `gd.moving.m` | Moving day 1 November | יום המעבר 1 בנובמבר |
| `pr.home` | Home reset | איפוס הבית |
| `gd.home.m` | Waiting until after the move | מחכה לאחרי המעבר |
| `status.paused` | Paused | מושהה |
| `gd.tasks.h` | Open tasks for this goal | משימות פתוחות למטרה הזו |
| `gd.open` | open | פתוחות |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `task.van` | Ask Yoni about the van | לשאול את יוני על הטנדר |
| `task.shelf` | Pick one shelf to clear | לבחור מדף אחד לפנות |
| `empty.title` | This goal has no steps yet. | למטרה הזו עדיין אין צעדים. |
| `empty.body` | That's fine. Link a project you already have, or add one small task that points this way. | זה בסדר. אפשר לקשר פרויקט שכבר קיים, או להוסיף משימה קטנה אחת שמכוונת לשם. |
| `loading` | Loading this goal | טוען את המטרה |
| `error.title` | Couldn't open this goal. | לא הצלחנו לפתוח את המטרה הזו. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `tab.pages` | Pages | דפים |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `gd.started` | Timer started. Go gently. | הטיימר התחיל. בנחת. |
| `gd.swapped` | Here's another small step. | הנה צעד קטן אחר. |
| `task.call` | Call the electricity company | להתקשר לחברת החשמל |
| `gd.call.why` | Five minutes on the phone, and the new flat has power on day one. | חמש דקות בטלפון, ובדירה החדשה יהיה חשמל מהיום הראשון. |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, muted `--tp-ink-muted`, lines `--tp-line`.
- Next-step card: `--tp-paper` on `--tp-line-card`, `--tp-shadow-card`, radius `--tp-radius-lg`; chips radius `--tp-radius-pill`.
- Rows radius `--tp-radius-sm`, ≥56 px (TFV2-0097). Status badge radius `--tp-radius-pill`, word always shown.
- Primary `--tp-accent` / `--tp-on-accent`; secondary `--tp-line-control`. Done task `--tp-done` + word.
- Counts and minutes `.tp-num`. Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`.

### Interactions, keyboard and screen reader
- Load: `goals.get`, `projects.listByGoal`, `tasks.listByGoal`, `goals.nextStep` (TFV2-0137 MUTATES).
- Add a step (primary): adds a task that points to this goal (TFV2-0137 SPEC). The mutation is not named. See OPEN.
- Link a project: v3 `goals.linkProject`, Undo 5 minutes.
- Project row: opens `/projects/[id]`. Tick a task: v3 `tasks.complete`, Undo 5 minutes; the progress line updates.
- Next step comes from a query, never a model call (TFV2-0137 DO_NOT; TFV2-0069b "no model call").
- Keyboard: header back link → primary → next step → project rows → task ticks. Rows are links with a focus ring.
- Screen reader: goal title is the `<h1>`; the progress line is read as text; ticks are `role="checkbox"`.
- Hebrew: full mirror; the why and titles `dir="auto"`.

### Motion
- The ticket says none. Only the shared button press (120 ms), check pop (180 ms) and Undo toast if kept.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Header actions wrap under the title. Next-step card full width.
- **1280:** rail + centred paper (max 760). Sections stack in one column.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: open → next step, empty, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0137 | Goal detail screen | MVP | OPEN: `projects.listByGoal` missing |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0069 | Goals backend (0069a get, 0069b nextStep) | MVP | 0069b OPEN: task→goal link |

### OPEN
- OPEN goal-detail-1: `projects.listByGoal` has no backend (no `projects` table). Where do linked projects come from? (TFV2-0137 OPEN)
- OPEN goal-detail-2: How does a task link to a goal? `tasks.listByGoal` and `goals.nextStep` both need it, and `tasks` has no `goalId`. (TFV2-0069b OPEN)
- OPEN goal-detail-3: The primary is "Add a step" in the ticket; v3's primary is "Start 15 minutes" on the next step (`focus.start`). The sources have no Hebrew for "Add a step". Which primary, and what are the EN and HE labels? (TFV2-0137 SPEC vs v3 flow 2)
- OPEN goal-detail-4: Which mutations do "Add a step" and "Link a project" call? The ticket names neither; v3 names `goals.linkProject`, which no ticket defines. (TFV2-0137)
- OPEN goal-detail-5: `goals.nextStep` returns only a task id (TFV2-0069b). v3 shows minutes and a one-line why. Where does the why come from, and what shows when it returns `null`? (TFV2-0069b vs v3)
- OPEN goal-detail-6: Keep v3's "Not now" (`goals.skipNextStep`), "Make it smaller" (`coach.splitTask`) and the editable why (`goals.update`)? None is in the ticket; "Make it smaller" asks the coach. (v3 vs TFV2-0137)
- OPEN goal-detail-7: Copy differs from v3 ("…That's fine." on the empty title, "Your data is safe." on error, "Next small step"). The design uses the ticket copy; confirm. (TFV2-0137 SPEC vs v3)
