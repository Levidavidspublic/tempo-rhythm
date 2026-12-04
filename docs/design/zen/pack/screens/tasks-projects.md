# Projects — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/projects` | TFV2-0139 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-projects.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/projects` (`apps/web/app/(tempo)/projects/page.tsx`, exists on integration; `components/projects/projects-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/projects.html`
**Built by:** TFV2-0139 (screen) · TFV2-0096, TFV2-0098 (components) · ListRow TFV2-0097 (shared component named in STEPS) · TFV2-0069 (backend, goals; `goals.listNames`)

### Purpose
A person sees their projects with a status for each, narrows them by status, and starts a new one.

### Who sees it and when
- Any signed-in person. "Projects" in the Library group of the rail (APP-FLOW §1; partly built today, the "Home Reset" project is hard-coded).
- PRD F-08: project / folder tree.
- Not on the phone tab bar; reached through the rail drawer or "More" (TFV2-0025).

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header**: title "Projects" and the one primary "Start a project" (TFV2-0139 SPEC).
- **Segmented filter** (TFV2-0098): filter by status. v3 options: All / Active / Paused / Done.
- **ListRow** (TFV2-0097): one row per project, ≥56 px: name (`dir="auto"`), meta, status in the end slot (TFV2-0139 STEPS 3).
- **ProjectStatus** (TFV2-0096): Idea / Active / Paused / Done, icon + word, pill.
- **Per-project links** (v3): "Open" (`/projects/[id]`) and "Board" (`/projects/[id]/kanban`).
- **Create** (TFV2-0139 SPEC "create project"). v3 adds a draft at the top with an Undo toast (UndoToast TFV2-0038, shared component).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Header, filter, project rows with status badges. v3 adds "Showing {n} projects", the why line, "x of y tasks done" and "Part of {goal}". | TFV2-0139 SPEC + TESTS; v3 |
| loading | Skeleton rows; v3 label "Loading your projects". | TFV2-0139 SPEC; v3 |
| empty | "No projects yet." / "A project is just a name and a few tasks. Start with one thing on your mind." | TFV2-0139 SPEC |
| filtered-to-nothing | No copy in the ticket. v3: "No projects with this filter. Your other projects are still here." plus "Show all". | TFV2-0139 SPEC; v3 flow 4 |
| error | "Couldn't load your projects." plus Retry. | TFV2-0139 SPEC |
| offline | Banner; rows stay readable. | TFV2-0139 SPEC; v3 flow 6 |
| success | A new project appears. | TFV2-0139 TESTS |
| disabled | n/a. | TFV2-0139 |
| paused | A paused project just says it is paused. Nothing is marked late. | v3 flow 2 |
| undo | v3: after create, Undo for 5 minutes (`projects.remove`). | v3 header |

### Visible strings (EN / HE)

### From the ticket (TFV2-0139) — these win where the v3 file differs
| EN | HE |
|---|---|
| Projects | פרויקטים |
| No projects yet. | עדיין אין פרויקטים. |
| A project is just a name and a few tasks. Start with one thing on your mind. | פרויקט הוא רק שם וכמה משימות. אפשר להתחיל מדבר אחד שמעסיק אותך. |
| Couldn't load your projects. | לא הצלחנו לטעון את הפרויקטים שלך. |

### Full string table from `docs/design/v3/screens/web/projects.html` (the ticket cites it as the string source)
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
| `pj.title` | Projects | פרויקטים |
| `pj.sub` | Bigger things, broken into tasks. Each one is a page you can write in, and a board you can move cards on. | דברים גדולים יותר, מפורקים למשימות. כל אחד הוא דף שאפשר לכתוב בו, ולוח שאפשר להזיז בו כרטיסים. |
| `pj.new` | New project | פרויקט חדש |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `pj.filter` | Show | להציג |
| `pj.all` | All | הכול |
| `status.active` | Active | פעיל |
| `status.paused` | Paused | מושהה |
| `status.done` | Done | הושלם |
| `pj.showing` | Showing | מוצגים |
| `pj.projects` | projects | פרויקטים |
| `pr.moving` | Moving flat | מעבר דירה |
| `p1.why` | A smaller flat, closer to work. One box a day is enough. | דירה קטנה יותר, קרוב לעבודה. קרטון אחד ביום מספיק. |
| `pj.of` | of | מתוך |
| `pj.tasksdone` | tasks done | משימות בוצעו |
| `p1.due` | Moving day | יום המעבר |
| `pj.nov` | November | בנובמבר |
| `pj.partof` | Part of | חלק מ: |
| `g1.title` | Feel settled at home | להרגיש בבית |
| `pj.open` | Open | לפתוח |
| `pj.board` | Board | לוח |
| `pr.talk` | Thursday talk | הרצאה ביום חמישי |
| `p2.why` | Twenty minutes for the team. Three slides, one story, then questions. | עשרים דקות לצוות. שלוש שקופיות, סיפור אחד, ואז שאלות. |
| `p2.due` | Talk on Thursday | ההרצאה ביום חמישי |
| `pj.oct` | October | באוקטובר |
| `g2.title` | Speak calmly on Thursday | לדבר ברוגע ביום חמישי |
| `pr.home` | Home reset | איפוס הבית |
| `p3.why` | One shelf, one drawer at a time. Paused until after the move. | מדף אחד, מגירה אחת בכל פעם. מושהה עד אחרי המעבר. |
| `p3.due` | No date, on purpose | בלי תאריך, בכוונה |
| `pj.none.title` | No projects with this filter. | אין פרויקטים עם הסינון הזה. |
| `pj.none.body` | Your other projects are still here. Show them all again? | שאר הפרויקטים שלך עדיין כאן. להציג את כולם שוב? |
| `pj.showall` | Show all | להציג הכול |
| `empty.title` | No projects yet. | עדיין אין פרויקטים. |
| `empty.body` | A project is just a name and a few tasks. Start with one thing that's been on your mind. | פרויקט הוא רק שם וכמה משימות. אפשר להתחיל מדבר אחד שמעסיק אותך. |
| `empty.add` | Start a first project | להתחיל פרויקט ראשון |
| `loading` | Loading your projects | טוען את הפרויקטים שלך |
| `error.title` | Couldn't load your projects. | לא הצלחנו לטעון את הפרויקטים שלך. |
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
| `pj.draft` | New project | פרויקט חדש |
| `pj.draftwhy` | Add a line about why, when you're ready. | אפשר להוסיף שורה על למה, כשתהיי מוכנה. |
| `pj.added` | Project added | הפרויקט נוסף |
| `status.idea` | Idea | רעיון |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, meta `--tp-ink-muted`, row lines `--tp-line`.
- Rows radius `--tp-radius-sm`, ≥56 px (TFV2-0097).
- Filter track `--tp-sunken`, chosen `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- Status badge radius `--tp-radius-pill`; tones from `--tp-info-wash`, `--tp-done-wash`, `--tp-caution-wash`, `--tp-sunken`, with the word always shown (TFV2-0096).
- Primary `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Counts `.tp-num`.
- Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `projects.list` and `goals.listNames` (TFV2-0139 MUTATES).
- Start a project: creates a project; it appears in the list (TFV2-0139 TESTS). v3 names `projects.create({ title })`.
- Filter Active: rows narrow (TFV2-0139 TESTS); v3 keeps it in `?status=`.
- Open / Board: go to the project page or its board.
- Progress is plain text, e.g. "3 of 6 tasks done" (v3 flow 2).
- Keyboard: filter is a radiogroup, arrows swapped in RTL. Rows and their links are focusable with a visible ring.
- Hebrew: full mirror. Names `dir="auto"`; status label `dir="auto"` (TFV2-0096).

### Motion
- The ticket says none. Only the shared button press (120 ms) and the Undo toast if kept.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Header action wraps under the title. Filter full width.
- **1280:** rail + centred paper (max 760). Filter inline. v3 shows projects as a card grid; the ticket uses rows. See OPEN.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: create → filter, empty, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0139 | Projects screen | MVP | OPEN: `projects.list` missing |
| TFV2-0096 | ProjectStatus | MVP | |
| TFV2-0098 | Segmented / Filter | MVP | |
| TFV2-0069 | Goals backend | MVP | `goals.listNames` not defined in 0069a/b/c |

### OPEN
- OPEN projects-1: `projects.list` has no backend: there is no `projects` table, only a `projectId` string on tasks. What stores a project, its status and its why? (TFV2-0139 OPEN)
- OPEN projects-2: Which mutation creates a project? The ticket says "create project"; v3 says `projects.create`, which does not exist. (TFV2-0139 SPEC vs v3)
- OPEN projects-3: `goals.listNames` is not defined in TFV2-0069a/b/c and is not in `convex/goals.ts`. How does a project show the goal it serves? (TFV2-0139 MUTATES)
- OPEN projects-4: Which filter options? The ticket lists four statuses; v3's filter shows All / Active / Paused / Done (no Idea), while v3's query allows idea too. (TFV2-0139 SPEC vs v3)
- OPEN projects-5: The primary is "Start a project" in the ticket, "New project" in v3 (empty state: "Start a first project"). The sources have no Hebrew for "Start a project". What are the EN and HE labels? (TFV2-0139 SPEC vs v3)
- OPEN projects-6: Rows (ticket) or cards with "Open" and "Board" (v3)? (TFV2-0139 STEPS 3 vs v3 flow 1, 3)
- OPEN projects-7: What does the list say when the filter hides every project? The ticket has no copy; v3 has one. (TFV2-0139)
