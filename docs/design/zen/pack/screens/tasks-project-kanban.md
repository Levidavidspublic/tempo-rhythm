# Project kanban — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/projects/[id]/kanban` | TFV2-0141 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-project-kanban.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/projects/[id]/kanban` (`apps/web/app/(tempo)/projects/[id]/kanban/page.tsx`, exists on integration; `components/projects/project-kanban-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/project-kanban.html`
**Built by:** TFV2-0141 (screen) · TFV2-0106, TFV2-0107 (components) · TFV2-0065 (backend)

### Purpose
A person sees a project's tasks as three columns and moves each card with buttons, never needing drag.

### Who sees it and when
- A signed-in person who presses "Board" on Projects or "Open board" on a project page (v3 `projects.html`, `project-detail.html`).
- Listed in APP-FLOW §1 (wired today; kanban moves persist).
- PRD F-08: projects.

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header** (v3): back link "Back to the project page", project title, status (ProjectStatus TFV2-0096 pattern), one help line, the one primary "Add card" (TFV2-0141 SPEC).
- **Kanban** (TFV2-0106): columns "To do", "Doing", "Done", each a region named by the column, with a count. Per-column empty slot.
- **KanbanCard** (TFV2-0107): title, meta, "Move left" and "Move right" buttons on every card. The edge button is disabled.
- **Undo toast** after a move (v3; UndoToast TFV2-0038, shared component).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Three columns with counts; cards with move buttons. | TFV2-0141 SPEC + TESTS |
| loading | Skeleton columns; v3 label "Loading this board". | TFV2-0141 SPEC; v3 |
| empty (board) | "This board is empty for now." plus "Add a first card" in v3. | TFV2-0141 SPEC; v3 flow 6 |
| empty (column) | "Nothing waiting here." in the empty column. | TFV2-0141 SPEC + TESTS |
| error | "Couldn't load this board." plus Retry. | TFV2-0141 SPEC + TESTS |
| offline | Banner; moves still work and sync later (v3). | TFV2-0141 SPEC; v3 flow 6 |
| success | After a move: the card is in the new column, counts update, the move is announced in words, focus stays on the same button. | TFV2-0141 TESTS; v3 flow 3 |
| disabled | "Move left" on the first column and "Move right" on the last are disabled. | TFV2-0141 TESTS + DO_NOT; TFV2-0107 |
| undo | v3: a move offers Undo for 5 minutes. | v3 header |

### Visible strings (EN / HE)

### From the ticket (TFV2-0141) — these win where the v3 file differs
| EN | HE |
|---|---|
| This board is empty for now. | הלוח הזה ריק בינתיים. |
| Nothing waiting here. | שום דבר לא מחכה כאן. |
| Couldn't load this board. | לא הצלחנו לטעון את הלוח הזה. |

### Full string table from `docs/design/v3/screens/web/project-kanban.html` (the ticket cites it as the string source)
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
| `pr.moving` | Moving flat | מעבר דירה |
| `kb.crumb` | Board | לוח |
| `top.saved` | Saved | נשמר |
| `kb.back` | Back to the project page | חזרה לדף הפרויקט |
| `status.active` | Active | פעיל |
| `kb.hint` | Move cards with the buttons on each card. Dragging works too, if you like it. | אפשר להזיז כרטיסים עם הכפתורים שעל כל כרטיס. גם גרירה עובדת, אם נוח לך. |
| `kb.add` | Add a card | הוספת כרטיס |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `kb.todo` | To do | לעשות |
| `task.books` | Pack one box of books | לארוז קרטון אחד של ספרים |
| `unit.min` | min | דק׳ |
| `day.wed` | Wed | ד׳ |
| `kb.prev` | Move left | הזזה ימינה |
| `kb.next` | Move right | הזזה שמאלה |
| `task.van` | Ask Yoni about the van | לשאול את יוני על הטנדר |
| `day.tue` | Tue | ג׳ |
| `task.power` | Call the electricity company | להתקשר לחברת החשמל |
| `kb.noday` | No day yet | עדיין בלי יום |
| `kb.empty.todo` | Nothing waiting here. | שום דבר לא מחכה כאן. |
| `kb.doing` | Doing | בעבודה |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `day.today` | Today | היום |
| `kb.empty.doing` | Nothing in progress. That's allowed. | שום דבר לא בעבודה. גם זה בסדר. |
| `kb.done` | Done | בוצע |
| `task.boxes` | Get 20 boxes | להשיג 20 קרטונים |
| `kb.donesat` | Done Sat | בוצע בשבת |
| `task.measure` | Measure the new kitchen | למדוד את המטבח החדש |
| `kb.donefri` | Done Fri | בוצע בשישי |
| `kb.empty.done` | Finished cards land here. | כרטיסים שהסתיימו נוחתים כאן. |
| `empty.title` | This board is empty for now. | הלוח הזה ריק בינתיים. |
| `empty.body` | Add one card to To do. You can move it along whenever you're ready. | אפשר להוסיף כרטיס אחד ל״לעשות״, ולהזיז אותו הלאה מתי שתרצי. |
| `empty.add` | Add a first card | הוספת כרטיס ראשון |
| `loading` | Loading this board | טוען את הלוח |
| `error.title` | Couldn't load this board. | לא הצלחנו לטעון את הלוח הזה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `tab.pages` | Pages | דפים |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `kb.board [aria-label]` | Moving flat board | הלוח של מעבר דירה |
| `kb.cards [aria-label]` | cards | כרטיסים |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `kb.newcard` | New card | כרטיס חדש |
| `kb.added` | Card added to To do | הכרטיס נוסף ל״לעשות״ |
| `kb.justnow` | Just added | נוסף עכשיו |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, meta `--tp-ink-muted`.
- Columns on `--tp-sunken`, radius `--tp-radius-lg`. Cards `--tp-paper`, `--tp-line-card`, `--tp-shadow-card`, radius `--tp-radius-md`.
- Move buttons: ghost, small, ≥24 px target; disabled with reduced opacity and `aria-disabled` (TFV2-0032).
- Counts in `.tp-num` (`--tp-font-mono`) (TFV2-0106).
- Primary `--tp-accent` / `--tp-on-accent`. Focus `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`.
- Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`.

### Interactions, keyboard and screen reader
- Load: `projects.get` and `tasks.listByProjectColumns` (TFV2-0141 MUTATES).
- Move: `tasks.moveColumn` via the `kanban-move` button with `data-dir` (TFV2-0141 SPEC). Drag is optional, never required (DO_NOT).
- Add card (primary): v3 `tasks.create({ projectId, title, columnId: "todo" })`.
- Open a card: the Task sheet (`?task=<id>`, v3; see `tasks-task-sheet.md`). Back link: `/projects/[id]`.
- Keyboard: Enter or Space on a move button moves the card. Focus stays on that button of the moved card (v3 flow 3).
- Screen reader: columns are regions with `aria-label` = column name. The move is announced in words.
- Hebrew: columns run right to left. Labels stay true to what is seen: the "prev" button reads "Move right", the "next" button "Move left". Icons use `.tp-icon--flip` / `.tp-icon--back` (TFV2-0141 SPEC; TFV2-0107; v3 flow 4).

### Motion
- Card move ≤250 ms (TFV2-0141 SPEC): the card fades out and drops into the new column (`--tp-dur-slow` 240 ms, `--tp-ease-out`; exit 160 ms `--tp-ease-in`). Button press 120 ms.
- Reduced motion: the card jumps at once.

### Layout at 390 px and 1280 px
- **390:** columns snap-scroll sideways inside the board only. The page never scrolls sideways (TFV2-0106; v3 flow 5). Tab bar at the bottom.
- **1280:** rail + paper; the three columns sit in a static grid.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: move a card, disabled edges, empty, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0141 | Project kanban screen | MVP | OPEN: `tasks.moveColumn`, `tasks.listByProjectColumns` missing |
| TFV2-0106 | Kanban | MVP | |
| TFV2-0107 | KanbanCard | MVP | |
| TFV2-0065 | Tasks soft delete, carry-over, move-to-day (backend) | MVP | |

### OPEN
- OPEN kanban-1: `tasks.moveColumn` and `tasks.listByProjectColumns` do not exist, and no ticket defines a column field. Which backend stores a card's column and order? (TFV2-0141 OPEN)
- OPEN kanban-2: `projects.get` has no backend (no `projects` table; see TFV2-0140 OPEN). Where does the board's title and status come from? (TFV2-0141 MUTATES)
- OPEN kanban-3: The primary is "Add card" in the ticket and "Add a card" in v3 (empty: "Add a first card"). The sources have no Hebrew for "Add card". What are the EN and HE labels? (TFV2-0141 SPEC vs v3)
- OPEN kanban-4: The ticket gives one empty-column line, "Nothing waiting here." v3 has one per column ("Nothing in progress. That's allowed." for Doing, "Finished cards land here." for Done). One line or three? (TFV2-0141 SPEC vs v3)
- OPEN kanban-5: What exact words announce a move to screen readers? No source gives the copy. (v3 flow 3)
- OPEN kanban-6: Keep v3's Undo for 5 minutes after a move? The ticket does not name it. (v3 header vs TFV2-0141)
