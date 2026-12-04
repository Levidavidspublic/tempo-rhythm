# Project detail — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/projects/[id]` | TFV2-0140 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-project-detail.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/projects/[id]` (`apps/web/app/(tempo)/projects/[id]/page.tsx`, exists on integration; `components/projects/project-detail-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/project-detail.html`
**Built by:** TFV2-0140 (screen) · TFV2-0097, TFV2-0096 (components) · TFV2-0069 (backend, goals)

### Purpose
A person opens one project and sees its pages, tasks and goals in one place, and adds a task.

### Who sees it and when
- A signed-in person who opens a project from Projects ("Open"), from a goal's linked projects, or from the board's back link (v3 `projects.html`, `goal-detail.html`, `project-kanban.html`).
- Listed in APP-FLOW §1 as a Library route (wired today).
- PRD F-08: project / folder tree.

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page head** (v3): project title, "Open board" link, status (ProjectStatus TFV2-0096), due date, tags, a short why.
- **Section "Goals"** (TFV2-0140 SPEC): v3 draws it as a small checklist with "1 of 3 done".
- **Section "Tasks"** (TFV2-0140 SPEC): task rows with ticks (TaskRow TFV2-0042 pattern); the one primary "Add task".
- **Section "Pages in this project"** (TFV2-0140 SPEC): ListRow (TFV2-0097) per page; each opens that page.
- **Backlinks** "Linked here" (TFV2-0044, shared component; `notes.backlinks`).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Title, status, Goals, Tasks, Pages in this project, Linked here. | TFV2-0140 SPEC + TESTS |
| loading | Skeleton; v3 label "Loading this project". | TFV2-0140 SPEC; v3 |
| empty | Name only: "This project is just a name for now." plus "Add a first task". | TFV2-0140 SPEC + TESTS |
| error | "Couldn't open this project." plus Retry. | TFV2-0140 SPEC + TESTS |
| offline | Banner; keep working, sync later. | TFV2-0140 SPEC; v3 flow 7 |
| success | A new task appears in the Tasks section. | TFV2-0140 SPEC action |
| disabled | n/a. | TFV2-0140 |
| undo | v3: ticking or adding a task offers Undo for 5 minutes. | v3 header |

### Visible strings (EN / HE)

### From the ticket (TFV2-0140) — these win where the v3 file differs
| EN | HE |
|---|---|
| Pages in this project | דפים בפרויקט הזה |
| Tasks | משימות |
| Goals | מטרות |
| This project is just a name for now. | הפרויקט הזה הוא בינתיים רק שם. |
| Add a first task | הוספת משימה ראשונה |
| Couldn't open this project. | לא הצלחנו לפתוח את הפרויקט הזה. |

### Full string table from `docs/design/v3/screens/web/project-detail.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to page | דלגו לדף |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.weekend` | Weekend reset | איפוס סוף שבוע |
| `nav.checklist` | Moving checklist | רשימת המעבר |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `top.crumb` | Projects | פרויקטים |
| `top.saved` | Saved | נשמר |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `page.title` | Moving flat | מעבר דירה |
| `head.board` | Open board | לפתוח את הלוח |
| `status.active` | Active | פעיל |
| `meta.due` | Moving day: | יום המעבר: |
| `meta.month` | November | בנובמבר |
| `tag.home` | home | בית |
| `p.why` | A smaller flat, closer to work. One box a day is enough; Dana handles the keys, Yoni has the van. | דירה קטנה יותר, קרוב לעבודה. קרטון אחד ביום מספיק; דנה מטפלת במפתחות, ויוני עם הטנדר. |
| `h.goals` | Goals | מטרות |
| `goals.count` | 1 of 3 done | 1 מתוך 3 בוצעו |
| `goal.1` | Lease signed with Dana | החוזה עם דנה נחתם |
| `goal.2` | Everything packed by 31 October | הכול ארוז עד 31 באוקטובר |
| `goal.3` | Settled in, with the kitchen working | מתמקמת בדירה, והמטבח עובד |
| `h.tasks` | Tasks | משימות |
| `tasks.open` | open | פתוחות |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `unit.min` | min | דק׳ |
| `day.today` | Today | היום |
| `task.van` | Ask Yoni about the van | לשאול את יוני על הטנדר |
| `day.tue` | Tue | ג׳ |
| `task.books` | Pack one box of books | לארוז קרטון אחד של ספרים |
| `day.wed` | Wed | ד׳ |
| `task.boxes` | Get 20 boxes | להשיג 20 קרטונים |
| `tasks.add` | Add a task | הוספת משימה |
| `h.pages` | Pages in this project | דפים בפרויקט הזה |
| `pg.weekend.m` | Kitchen and packing · edited 2 minutes ago | מטבח ואריזה · נערך לפני 2 דקות |
| `pg.check.m` | Everything to sort before 1 November | כל מה שצריך לסדר לפני 1 בנובמבר |
| `pg.week.m` | Links here: lease with Dana, van with Yoni | מקשר לכאן: החוזה עם דנה, הטנדר עם יוני |
| `empty.title` | This project is just a name for now. | הפרויקט הזה הוא בינתיים רק שם. |
| `empty.body` | That's a fine start. Add one first task, or write a line about why it matters. | זו התחלה טובה. אפשר להוסיף משימה ראשונה, או לכתוב שורה על למה זה חשוב. |
| `empty.add` | Add a first task | הוספת משימה ראשונה |
| `loading` | Loading this project | טוען את הפרויקט |
| `error.title` | Couldn't open this project. | לא הצלחנו לפתוח את הפרויקט הזה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `bl.head` | Linked here | מקושר לכאן |
| `bl.week` | Sort the lease with Dana so the move has a date. | לסגור את החוזה עם דנה כדי שלמעבר יהיה תאריך. |
| `bl.today` | Moving checklist after lunch. | רשימת המעבר אחרי הצהריים. |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `block.add [aria-label]` | Add a block below | הוספת בלוק מתחת |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: הזזה, העתקה, מחיקה |
| `task.more [aria-label]` | More for this task | עוד על המשימה |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `checklist.of` | of | מתוך |
| `checklist.done` | done | בוצעו |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, muted `--tp-ink-muted`, lines `--tp-line`. Title `--tp-font-serif`.
- Status badge radius `--tp-radius-pill`, word always shown (TFV2-0096).
- Rows radius `--tp-radius-sm`, ≥56 px (TFV2-0097). Done task `--tp-done` + word.
- Primary `--tp-accent` / `--tp-on-accent`; "Open board" secondary `--tp-line-control`.
- Section counts `.tp-num`. Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-coach-w`, `--tp-tabbar-h`.

### Interactions, keyboard and screen reader
- Load: `projects.get`, `pages.listByProject`, `tasks.listByProject`, `notes.backlinks` (TFV2-0140 MUTATES).
- Add task (primary): adds a task to this project (TFV2-0140 SPEC). v3 names `tasks.create({ projectId, title })`.
- Tick a task: v3 `tasks.complete`, Undo 5 minutes. Tasks with a day also show on Today (v3 flow 5).
- Page row: opens that page. Open board: `/projects/[id]/kanban`.
- The project is never renamed automatically (TFV2-0140 DO_NOT).
- Keyboard: Open board → Goals → Tasks (ticks, Add task) → Pages rows → Linked here.
- Screen reader: title is the `<h1>`; status is icon + word; ticks are `role="checkbox"`.
- Hebrew: full mirror; names and the why `dir="auto"`.

### Motion
- The ticket says none. Only the shared button press (120 ms), check pop (180 ms) and new-row drop (240 ms) from DESIGN §7.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. "Open board" wraps under the title. Sections stack.
- **1280:** rail + centred paper (max 760); coach docks when open.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: open, empty, error, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0140 | Project detail screen | MVP | OPEN: `projects.get`, `tasks.listByProject` missing |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0096 | ProjectStatus | MVP | |
| TFV2-0069 | Goals backend | MVP | OPEN: task→goal link |

### OPEN
- OPEN project-detail-1: `projects.get` and `tasks.listByProject` have no backend (no `projects` table). What stores a project? (TFV2-0140 OPEN)
- OPEN project-detail-2: `pages.listByProject` is also missing: there is no `pages` module on the clone. Which query lists a project's pages? (TFV2-0140 MUTATES)
- OPEN project-detail-3: Is the "Goals" section a checklist inside the project page (v3: "Lease signed with Dana", ticked with `pages.updateBlock`) or the Goals from `/goals` (TFV2-0069)? (TFV2-0140 SPEC vs v3 flow 3)
- OPEN project-detail-4: The primary is "Add task" in the ticket; v3 says "Add a task". The sources have Hebrew only for "Add a first task". What are the EN and HE labels, and which mutation does it call? (TFV2-0140 SPEC vs v3)
- OPEN project-detail-5: Keep v3's status change (`projects.setStatus`), due date and Undo on tick? None is in the ticket. (v3 header vs TFV2-0140)
- OPEN project-detail-6: The v3 empty body adds "That's a fine start. Add one first task, or write a line about why it matters." and the error adds "Your data is safe." The ticket gives only the title lines. Use v3's extra lines? (TFV2-0140 SPEC vs v3)
