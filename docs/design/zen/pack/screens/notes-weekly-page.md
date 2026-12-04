# Weekly page — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/week/[week]` | TFV2-0148 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The editor is plain paper, max 760 px, with Newsreader page titles (texture allowed) and Source Sans body (never textured).
- Blocks (task, event, habit, nag) are quiet paper cards with a hairline. No washes inside the editor.
- The slash menu and command palette are liquid glass with a solid fallback.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/notes-weekly-page.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/week/[isoWeek]` (`apps/web/app/(tempo)/week/[week]/page.tsx`, exists on integration; `components/today/weekly-page-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/weekly-page.html`
**Built by:** TFV2-0148 (screen) · TFV2-0095 (WeekStrip), TFV2-0124 (Today screen, shared daily parts) · Section TFV2-0090, ListRow TFV2-0097 (shared components named in SPEC) · TFV2-0065 (backend)

### Purpose
A person sees one week: their intentions at the top and their tasks grouped by day, with a 7-day strip to pick a day.

### Who sees it and when
- A signed-in person who opens `/week/<isoWeek>`, for example `/week/2026-W42` (TFV2-0148 SPEC; v3 header).
- PRD F-07: daily, weekly and monthly views come from the same Markdown.
- The weekly page is made from the Weekly template on first open (v3 flow 1; APP-FLOW §6).

### Components
- **TempoShell** (TFV2-0021, shared component): rail, topbar, paper, coach slot.
- **Page head** (v3): title "Week {n}", the date range, meta tag "weekly", "Open Today" link.
- **WeekStrip** (TFV2-0095): 7 day buttons, each with day name, date number and open count. Today has `aria-current="date"`. One is pressed.
- **Section** (TFV2-0090): "Intentions for this week" (editable Markdown) and "Tasks by day" with one sub-section per day and its count.
- **ListRow** (TFV2-0097) / task rows (TFV2-0042 pattern): the tasks under each day.
- **Backlinks** "Linked here" (TFV2-0044, shared component; `notes.backlinks`).
- **Offline banner** (StateOffline TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Week strip, intentions, tasks by day. Today is selected. | TFV2-0148 SPEC + TESTS |
| loading | Skeleton; v3 label "Loading your week". | TFV2-0148 SPEC; v3 |
| empty | "This week is still open." / "Write one intention, or give one day one small task." | TFV2-0148 SPEC |
| error | "Couldn't load your week." plus Retry. | TFV2-0148 SPEC + TESTS |
| offline | Banner; keep working, sync later. | TFV2-0148 SPEC; v3 flow 7 |
| success | n/a. The screen has no submit; edits save in place. | TFV2-0148 ("One primary: none") |
| disabled | n/a. | TFV2-0148 |
| day selected | Pressing a day marks it pressed and highlights that day's tasks. | TFV2-0148 TESTS; TFV2-0095 |
| day with nothing planned | The day says so kindly; rest is a valid plan. v3: "Nothing planned. Rest counts too." | v3 flow 6 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0148) — these win where the v3 file differs
| EN | HE |
|---|---|
| Week | שבוע |
| Intentions for this week | כוונות לשבוע הזה |
| Tasks by day | משימות לפי יום |
| This week is still open. | השבוע הזה עוד פתוח. |
| Write one intention, or give one day one small task. | אפשר לכתוב כוונה אחת, או לתת ליום אחד משימה קטנה אחת. |
| Couldn't load your week. | לא הצלחנו לטעון את השבוע שלך. |

### Full string table from `docs/design/v3/screens/web/weekly-page.html` (the ticket cites it as the string source)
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
| `top.crumb` | Pages | דפים |
| `top.saved` | Saved | נשמר |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `page.title` | Week | שבוע |
| `head.today` | Open Today | לפתוח את היום |
| `tag.weekly` | weekly | שבועי |
| `meta.range` | Monday 12 to Sunday 18 October | יום שני 12 עד יום ראשון 18 באוקטובר |
| `page.from` | Made from the Weekly template | נוצר מהתבנית השבועית |
| `dow.mon` | Mon | ב׳ |
| `count.open` | open | פתוחות |
| `dow.tue` | Tue | ג׳ |
| `dow.wed` | Wed | ד׳ |
| `dow.thu` | Thu | ה׳ |
| `dow.fri` | Fri | ו׳ |
| `dow.sat` | Sat | ש׳ |
| `dow.sun` | Sun | א׳ |
| `count.rest` | rest | מנוחה |
| `h.intentions` | Intentions for this week | כוונות לשבוע הזה |
| `int.2` | Sort the lease with Dana so the move has a date. | לסגור את החוזה עם דנה כדי שלמעבר יהיה תאריך. |
| `h.tasks` | Tasks by day | משימות לפי יום |
| `day.mon` | Monday | יום שני |
| `day.today` | Today | היום |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `tag.work` | work | עבודה |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `task.plants` | Water the plants | להשקות את העציצים |
| `day.tue` | Tuesday | יום שלישי |
| `task.van` | Ask Yoni about the van | לשאול את יוני על הטנדר |
| `task.rehearse` | Say the talk out loud once | להגיד את ההרצאה בקול פעם אחת |
| `day.wed` | Wednesday | יום רביעי |
| `task.books` | Pack one box of books | לארוז קרטון אחד של ספרים |
| `tag.home` | home | בית |
| `task.numbers` | Check the numbers on slide 3 | לבדוק את המספרים בשקף 3 |
| `day.thu` | Thursday | יום חמישי |
| `task.talk` | Give the talk | להעביר את ההרצאה |
| `task.at` | at | בשעה |
| `chip.fixed` | Fixed | קבוע |
| `day.fri` | Friday | יום שישי |
| `task.rent` | Pay the rent | לשלם שכר דירה |
| `day.sat` | Saturday | שבת |
| `task.reset` | Weekend reset: kitchen and packing | איפוס סוף שבוע: מטבח ואריזה |
| `day.sun` | Sunday | יום ראשון |
| `sun.rest` | Nothing planned. Rest counts too. | אין תוכניות. גם מנוחה נחשבת. |
| `tasks.add` | Add a task to a day | הוספת משימה ליום |
| `empty.title` | This week is still open. | השבוע הזה עוד פתוח. |
| `empty.body` | That's fine. Write one intention, or give one day a single small task. | זה בסדר. אפשר לכתוב כוונה אחת, או לתת ליום אחד משימה קטנה אחת. |
| `empty.dump` | Open brain dump | לפתוח פריקת מחשבות |
| `loading` | Loading your week | טוען את השבוע שלך |
| `error.title` | Couldn't load your week. | לא הצלחנו לטעון את השבוע שלך. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `bl.head` | Linked here | מקושר לכאן |
| `bl.today` | Slides first, then the lease email. | קודם השקפים, ואז המייל על החוזה. |
| `bl.moving` | This week: lease with Dana, van with Yoni. | השבוע: החוזה עם דנה, הטנדר עם יוני. |
| `bl.weekend` | Saturday of Week 42. | השבת של שבוע 42. |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `int.1` | Give the Thursday talk without rushing the slides. | להעביר את ההרצאה ביום חמישי בלי לרוץ על השקפים. |
| `int.3` | Keep Saturday for the Weekend reset and nothing else. | לשמור את השבת לאיפוס סוף שבוע ותו לא. |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `strip.label [aria-label]` | Days of this week | ימי השבוע הזה |
| `day.mon.label [aria-label]` | Monday 12 October, 3 open tasks, today | יום שני 12 באוקטובר, 3 משימות פתוחות, היום |
| `day.tue.label [aria-label]` | Tuesday 13 October, 2 open tasks | יום שלישי 13 באוקטובר, 2 משימות פתוחות |
| `day.wed.label [aria-label]` | Wednesday 14 October, 2 open tasks | יום רביעי 14 באוקטובר, 2 משימות פתוחות |
| `day.thu.label [aria-label]` | Thursday 15 October, 1 open task | יום חמישי 15 באוקטובר, משימה פתוחה אחת |
| `day.fri.label [aria-label]` | Friday 16 October, 1 open task | יום שישי 16 באוקטובר, משימה פתוחה אחת |
| `day.sat.label [aria-label]` | Saturday 17 October, 1 open task | שבת 17 באוקטובר, משימה פתוחה אחת |
| `day.sun.label [aria-label]` | Sunday 18 October, nothing planned | יום ראשון 18 באוקטובר, אין תוכניות |
| `block.add [aria-label]` | Add a block below | הוספת בלוק מתחת |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: הזזה, העתקה, מחיקה |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `state.retried` | Loaded. | נטען. |
| `day.shown` | Showing | מוצג |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, muted `--tp-ink-muted`, lines `--tp-line`.
- Week strip: `--tp-sunken` track, pressed day `--tp-accent-wash`, today marked with an underline (v3 flow 2), radius `--tp-radius-sm`. Counts in `.tp-num` (`--tp-font-mono`) (TFV2-0148 SPEC; TFV2-0095).
- Section titles `--tp-text-lg`, `--tp-font-serif` for the page title.
- Rows radius `--tp-radius-sm`, min height 56 px (TFV2-0097).
- Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-topbar-h`, `--tp-tabbar-h`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `pages.getWeekly`, `tasks.listForWeek`, `notes.backlinks` (TFV2-0148 MUTATES).
- Pick a day: `onSelectDay(localDate)`. WeekStrip maps it to `dayPlans.getForDate({ localDate })` (TFV2-0095). v3 also scrolls to that day's group.
- Edit intentions in place (v3 flow 4). Tick a task: struck through, Undo for 5 minutes (v3 flow 5).
- Keyboard: the strip is a radiogroup; arrows move (TFV2-0095). Each day's `aria-label` reads the full day, date and count, e.g. "Monday 12 October, 3 open tasks, today" (v3).
- Hebrew: days flow right to left (TFV2-0148 SPEC, conflict #10). Counts stay LTR.

### Motion
- Day select ≤250 ms (TFV2-0148 SPEC): the highlight fades (`--tp-dur-base` 180 ms). The WeekStrip itself has no motion (TFV2-0095).
- Reduced motion: instant; scrolling to a day is instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. The week strip scrolls inside itself; the page never scrolls sideways (TFV2-0095).
- **1280:** rail + centred paper (max 760). The week strip is static, all 7 days in one row.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: select a day, empty, at 390 and 1280, EN and HE (TFV2-0148).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0148 | Weekly page screen | MVP | OPEN: week start |
| TFV2-0095 | WeekStrip | MVP | OPEN: week start |
| TFV2-0124 | Today screen | MVP | OPEN: Next-up / energy backend |
| TFV2-0065 | Tasks soft delete, carry-over, move-to-day (backend) | MVP | |

### OPEN
- OPEN weekly-page-1: Does the week start on Sunday or Monday? The code uses Monday. This sets the strip order and the day names. (TFV2-0148 OPEN; TFV2-0095 OPEN; conflict #10)
- OPEN weekly-page-2: The ticket's route is `(tempo)/week/[week]`; the v3 file renders the weekly page at `notes/[id]` (type weekly), reached from `/week/...`. Which route owns the screen? (TFV2-0148 SPEC vs v3 header)
- OPEN weekly-page-3: `pages.getWeekly` and `tasks.listForWeek` are not in `convex/` on the clone (it has `notes.getPeriodPage` and `tasks.listDueInRange`). Which queries load the week? (TFV2-0148 MUTATES)
- OPEN weekly-page-4: Picking a day: the WeekStrip ticket maps it to `dayPlans.getForDate`, the screen test only highlights the day, and v3 scrolls to it. Which behaviour? (TFV2-0095 vs TFV2-0148 TESTS vs v3)
- OPEN weekly-page-5: v3 has "Add a task to a day" and "Open brain dump" in the empty state, and ticking with Undo. The ticket names no add or tick action and "One primary: none". Keep these actions? (v3 vs TFV2-0148 SPEC)
- OPEN weekly-page-6: The ticket's empty body is "Write one intention, or give one day one small task."; v3 says "…give one day a single small task." and adds "That's fine." to the title. Use the ticket copy? (TFV2-0148 SPEC vs v3)
