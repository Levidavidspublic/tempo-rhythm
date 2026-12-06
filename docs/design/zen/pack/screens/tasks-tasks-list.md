# Tasks list — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/tasks` | TFV2-0128 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-tasks-list.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/tasks` (`apps/web/app/(tempo)/tasks/page.tsx`, exists on integration; `components/tasks/tasks-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/tasks.html`
**Built by:** TFV2-0128 (screen) · TFV2-0097, TFV2-0098, TFV2-0099, TFV2-0100, TFV2-0101 (components) · Toolbar TFV2-0089 (shared component named in SPEC) · TFV2-0065 (backend)

### Purpose
A person sees all their open tasks in one calm list, finds one with search, filter and sort, and ticks it off.

### Who sees it and when
- Any signed-in person. "Tasks" in the Library group of the rail and the "Tasks" tab on the phone (APP-FLOW §1; TFV2-0025).
- From Today, "the rest link to `/tasks`" when more than 3 open tasks exist (APP-FLOW §3).
- PRD F-05: tasks are task blocks; this list shows them all in one place.

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header**: title "Tasks" (TFV2-0128 SPEC).
- **Toolbar** (TFV2-0089, shared component): holds the three controls below. Wraps to two rows at 390.
- **SearchInput** (TFV2-0099): labelled; placeholder "Search…"; Escape clears.
- **Segmented filter** (TFV2-0098): one choice, dot + word. v3 options: Energy All / Quiet / Steady / Push.
- **SortMenu** (TFV2-0100): label "Sort"; radio items. v3 options: Day / Energy, quiet first / Shortest first.
- **ListRow** (TFV2-0097): one row per task, ≥56 px, title, meta, end slot. Tick checkbox in the row (TFV2-0128 SPEC).
- **LoadMore** (TFV2-0101): "Showing {shown} of {total}" always; "Show more" only while more exist.
- **Undo toast** after a tick (TFV2-0128 SPEC; UndoToast TFV2-0038, shared component).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Header, toolbar, task rows, LoadMore status. | TFV2-0128 SPEC + TESTS |
| loading | Skeleton rows; v3 label "Loading your tasks". | TFV2-0128 SPEC; TFV2-0121 |
| empty | "No tasks yet. An empty list is a good place to start." plus "Add one from quick add, or dump everything in a brain dump and pick from there." | TFV2-0128 SPEC |
| filtered-to-nothing | "Nothing here for this filter." v3 adds a "Clear filters" button. | TFV2-0128 SPEC; v3 flow 4 |
| error | "Couldn't load tasks." plus Retry. | TFV2-0128 SPEC + TESTS |
| offline | Banner above the list; the list stays usable. | TFV2-0128 SPEC; TFV2-0123 |
| success | After a tick: the row strikes through and an Undo toast shows. | TFV2-0128 SPEC |
| disabled | n/a. | TFV2-0128 |
| all loaded | LoadMore shows the status line only, no button. | TFV2-0101 |
| undo | Undo on the toast un-ticks the task. | TFV2-0128 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0128) — these win where the v3 file differs
| EN | HE |
|---|---|
| Tasks | משימות |
| No tasks yet. An empty list is a good place to start. | עוד אין משימות. רשימה ריקה היא מקום טוב להתחיל בו. |
| Add one from quick add, or dump everything in a brain dump and pick from there. | אפשר להוסיף אחת בהוספה המהירה, או לפרוק הכול בפריקת מחשבות ולבחור משם. |
| Couldn't load tasks. | לא הצלחנו לטעון את המשימות. |
| Nothing here for this filter. | אין כאן כלום עם הסינון הזה. |
| Sort | מיון |

### Full string table from `docs/design/v3/screens/web/tasks.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגו לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.plan` | Plan | תכנון |
| `nav.dump` | Brain dump | פריקת מחשבות |
| `nav.coach` | Coach | מאמן |
| `nav.history` | Chat history | היסטוריית שיחות |
| `rail.library` | Library | ספרייה |
| `nav.tasks` | Tasks | משימות |
| `nav.calendar` | Calendar | לוח שנה |
| `nav.notes` | Notes | פתקים |
| `nav.journal` | Journal | יומן |
| `nav.habits` | Habits | הרגלים |
| `nav.routines` | Routines | שגרות |
| `nav.goals` | Goals | מטרות |
| `nav.projects` | Projects | פרויקטים |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.weekend` | Weekend reset | איפוס סוף שבוע |
| `nav.checklist` | Moving checklist | רשימת המעבר |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.newpage` | New page | דף חדש |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `tk.title` | Tasks | משימות |
| `tk.sub` | Everything you've written down, in one calm list. Pick what fits your energy right now. | כל מה שכתבת, ברשימה רגועה אחת. אפשר לבחור לפי האנרגיה שיש לך עכשיו. |
| `tk.dump` | Brain dump | פריקת מחשבות |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `tk.qa.label` | Quick add | הוספה מהירה |
| `tk.qa.add` | Add task | הוספת משימה |
| `tk.qa.help` | Type it the way you'd say it. You can add details later. | אפשר לכתוב כמו שאומרים. את הפרטים מוסיפים אחר כך. |
| `tk.qa.err` | Write a few words first, then press Add task. | כדאי לכתוב כמה מילים קודם, ואז ללחוץ על הוספת משימה. |
| `tk.search` | Search tasks | חיפוש משימות |
| `tk.energy` | Energy | אנרגיה |
| `tk.all` | All | הכול |
| `energy.quiet` | Quiet | שקט |
| `energy.steady` | Steady | יציב |
| `energy.push` | Push | דחיפה |
| `tk.prio` | Priority | עדיפות |
| `tk.prio.any` | Any priority | כל עדיפות |
| `prio.high` | High priority | עדיפות גבוהה |
| `prio.normal` | Normal priority | עדיפות רגילה |
| `prio.low` | Low priority | עדיפות נמוכה |
| `tk.sort` | Sort: | מיון: |
| `tk.sort.due` | Day | יום |
| `tk.sort.label` | Sort tasks | מיון משימות |
| `tk.sort.energy` | Energy, quiet first | אנרגיה, מהשקטה |
| `tk.sort.min` | Shortest first | הקצרות קודם |
| `tk.showing` | Showing | מוצגות |
| `tk.tasks` | tasks | משימות |
| `tk.nomatch` | Nothing matches these filters right now. That's fine. | שום דבר לא מתאים לסינון הזה כרגע. זה בסדר. |
| `tk.clear` | Clear filters | ניקוי הסינון |
| `tk.open` | open | פתוחות |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `task.plants` | Water the plants | להשקות את העציצים |
| `task.donenote` | Done at | בוצע ב־ |
| `tk.week` | This week | השבוע |
| `task.bank` | Call the bank about the deposit | להתקשר לבנק על הפיקדון |
| `day.wed` | Wed | ד׳ |
| `task.rehearse` | Rehearse the talk out loud | לחזור על ההרצאה בקול |
| `task.van` | Ask Yoni to borrow his van | לבקש מיוני את הטנדר |
| `day.fri` | Fri | ו׳ |
| `tk.checklists` | Checklists | רשימות תיוג |
| `task.kitchen` | Pack the kitchen | לארוז את המטבח |
| `day.sat` | Sat | ש׳ |
| `ck.boxes` | Buy boxes | לקנות קרטונים |
| `ck.glasses` | Wrap the glasses | לעטוף את הכוסות |
| `ck.pans` | Pack the pans | לארוז את הסירים |
| `ck.label` | Label each box | לסמן כל קרטון |
| `ck.fridge` | Clear the fridge | לפנות את המקרר |
| `tk.later` | Later | בהמשך |
| `tk.later.sub` | No day yet, and that's okay | עוד בלי יום, וזה בסדר |
| `task.photos` | Sort old photos | למיין תמונות ישנות |
| `task.haircut` | Book a haircut | לקבוע תספורת |
| `task.library` | Return the library books | להחזיר את הספרים לספרייה |
| `task.bike` | Fix the bike light | לתקן את הפנס של האופניים |
| `task.dinner` | Plan Mum's birthday dinner | לתכנן ארוחת יום הולדת לאמא |
| `more.showing` | Showing | מוצגות |
| `more.of` | of | מתוך |
| `tk.more` | Show more | להציג עוד |
| `tk.empty.t` | No tasks yet. A clear list is a fine place to start. | עוד אין משימות. רשימה ריקה היא מקום טוב להתחיל בו. |
| `tk.empty.b` | Add one with Quick add, or empty your head into a brain dump and pick from there. | אפשר להוסיף אחת בהוספה המהירה, או לפרוק הכול בפריקת מחשבות ולבחור משם. |
| `tk.loading` | Loading your tasks | טוען את המשימות שלך |
| `tk.error` | Couldn't load your tasks. | לא הצלחנו לטעון את המשימות. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `coach.hello` | Want me to pick one task that fits your energy right now? I'll suggest, and nothing changes until you say yes. | רוצה שאבחר משימה אחת שמתאימה לאנרגיה שלך עכשיו? אציע, ושום דבר לא ישתנה עד שתאשרי. |
| `composer.label` | Message the coach | הודעה למאמן |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.search [aria-label]` | Search | חיפוש |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `tk.qa.ph [placeholder]` | Call the bank tomorrow at 10:00 | להתקשר לבנק מחר ב־10:00 |
| `tk.sort.label [aria-label]` | Sort tasks | מיון משימות |
| `task.open [aria-label]` | Open task | פתיחת המשימה |
| `tk.ck.label [aria-label]` | Steps for Pack the kitchen | שלבים לאריזת המטבח |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `coach.close [aria-label]` | Close coach | סגירת המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.voice [aria-label]` | Talk with voice | לדבר בקול |
| `composer.send [aria-label]` | Send | שליחה |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |
| `more.all` | That's everything. | זה הכול. |
| `read.aloud` | Read aloud | הקראה |
| `read.stop` | Stop reading | עצירת ההקראה |
| `checklist.of` | of | מתוך |
| `checklist.done` | done | בוצעו |
| `habit.logged` | Logged today | נרשם היום |
| `habit.log` | Log today | לרשום להיום |
| `habit.dayDone` | logged | נרשם |
| `habit.dayOpen` | not logged | לא נרשם |
| `switch.on` | On | פועל |
| `switch.off` | Off | כבוי |
| `tk.added` | Added to Today | נוסף להיום |
| `tk.justnow` | Just added | נוסף עכשיו |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `dow.mon`, `dow.tue`, `dow.wed`, `dow.thu`, `dow.fri`, `dow.sat`, `dow.sun`, `kind.fixed`, `kind.flex`

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, meta `--tp-ink-muted`, row lines `--tp-line`.
- Rows radius `--tp-radius-sm`, ≥56 px; done rows `--tp-done` + the word "Done" (TFV2-0097; TFV2-0042).
- Segmented track `--tp-sunken`, chosen `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- Search outline `--tp-line-control`, radius `--tp-radius-md` (TFV2-0099).
- Sort menu `--tp-glass`, radius `--tp-radius-lg`, `--tp-shadow-float` (TFV2-0100).
- LoadMore button secondary (`--tp-line-control`); counts `.tp-num` / `--tp-font-mono` (TFV2-0101).
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`.

### Interactions, keyboard and screen reader
- Load: `tasks.list` and `tasks.listChecklists` (TFV2-0128 MUTATES). Filter and sort go to the query, not the client, where the query supports it (TFV2-0128 DO_NOT).
- Search "bank": rows filter. Choose a sort: rows reorder. Pick a filter: rows narrow (TFV2-0128 TESTS).
- Tick: `tasks.toggleCompletion`, optimistic, then Undo (TFV2-0128 SPEC).
- Show more: loads the next page; the status updates.
- v3: the edit button on a row opens the Task sheet (`?task=<id>`, see `tasks-task-sheet.md`).
- Keyboard: Segmented is a radiogroup, arrows swapped in RTL. SortMenu: arrows, Enter, Esc, focus returns to the trigger. Search: Escape clears.
- Screen reader: the "Showing…" line is a live status. The tick is `role="checkbox"` with `aria-checked`.
- Hebrew: full mirror. Task titles `dir="auto"`. Counts LTR.

### Motion
- Tick strike ≤250 ms (TFV2-0128 SPEC): check pop 180 ms, strike fades in. Toast rises 240 ms, exits 160 ms. Sort menu opacity ≤250 ms (TFV2-0100). Ease-out in, ease-in out.
- Reduced motion: all instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Toolbar wraps to two rows; Segmented is full width. Rows full width.
- **1280:** rail + centred paper (max 760). Toolbar in one row: search grows, filter inline, sort at the end.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: search → filter → sort → tick, plus empty and error, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0128 | Tasks list screen | MVP | |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0098 | Segmented / Filter | MVP | |
| TFV2-0099 | SearchInput | MVP | |
| TFV2-0100 | SortMenu | MVP | |
| TFV2-0101 | LoadMore | MVP | |
| TFV2-0065 | Tasks soft delete, carry-over, move-to-day (backend) | MVP | |

### OPEN
- OPEN tasks-list-1: The ticket says "One primary: none (list)". v3 has a Quick add form with a primary "Add task" (`tasks.quickAdd`). Keep Quick add on this screen, and if so, is "Add task" the primary? (TFV2-0128 SPEC vs v3 flow 2)
- OPEN tasks-list-2: Which filter options and sort options? The ticket names none. v3 has Energy All / Quiet / Steady / Push, a Priority select, and sort Day / Energy, quiet first / Shortest first. (TFV2-0128 SPEC vs v3)
- OPEN tasks-list-3: Should rows be grouped as Today / This week / Checklists / Later, with done tasks kept struck through until tomorrow (v3 flow 1)? The ticket shows one list of ListRows. (v3 vs TFV2-0128)
- OPEN tasks-list-4: `tasks.listChecklists` is not in `convex/tasks.ts` on the clone, and no ticket in the pack adds it. Which backend gives checklist steps? (TFV2-0128 MUTATES)
- OPEN tasks-list-5: Copy differs from v3 for empty, error and filtered-to-nothing (v3: "A clear list is a fine place to start.", "Couldn't load your tasks. Your data is safe.", "Nothing matches these filters right now. That's fine."). The design uses the ticket copy; confirm, and confirm the "Clear filters" button stays. (TFV2-0128 SPEC vs v3)
- OPEN tasks-list-6: The empty body mentions quick add and brain dump. Which buttons go with it (v3 has one, "Brain dump")? (TFV2-0128 SPEC)
- OPEN tasks-list-7: APP-FLOW lists `/tasks/priority`, `/tasks/energy` and `/tasks/checklists` as live routes. Do they stay, or fold into this screen's filter? (APP-FLOW §1)
