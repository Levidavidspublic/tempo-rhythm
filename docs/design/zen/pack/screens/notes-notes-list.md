# Notes list — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/notes` | TFV2-0063 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/notes-notes-list.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/notes` (`apps/web/app/(tempo)/notes/page.tsx`, exists on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/notes.html`
**Built by:** TFV2-0063 (screen) · TFV2-0021, TFV2-0022 (shell components) · no backend ticket in the pack (reads `users.getProfile`, `notes.list`; writes `notes.create`, `notes.togglePin`, `notes.remove`, `notes.restore`, all on integration)

### Purpose
A person sees all their pages in one list, narrows it by period, search or pinned, and starts a new page.

### Who sees it and when
- Any signed-in person. It is in the Library group of the rail as "Notes" (APP-FLOW §1) and is the "Pages" tab on the phone tab bar (TFV2-0025).
- From Today: Today → `/notes` → New page → a template is proposed (APP-FLOW §3).
- Signed out, the proxy sends them to `/sign-in?next=/notes` (APP-FLOW §1).

### Components
- **TempoShell** (TFV2-0021): rail, glass topbar, solid paper, coach slot, tab bar under 768.
- **Sidebar / PageTree** (TFV2-0022): the rail, with `aria-current` on Notes; a drawer under 1024.
- **Page header**: title "Notes" and the one primary action "New page" (TFV2-0063 SPEC). Uses **Button, primary** (TFV2-0032, shared component).
- **Period filter** (`notes-pages/PeriodFilter.tsx`, TFV2-0063 STEPS 1): one choice of All pages, daily, weekly, monthly. In code it is a `.tp-segmented` radiogroup kept in `?type=`.
- **Search field** (TFV2-0063 STEPS 2): filters rows.
- **Pinned-only toggle** (TFV2-0063 STEPS 2): a pressed / not pressed button. Copy "Pinned only" lives in `apps/web/lib/i18n.ts`.
- **List rows** (TFV2-0063 SPEC): icon, title (`dir="auto"`), edited time, period. Pinned rows first. Each row has Pin / Unpin and Delete (code `NotesList.tsx`).
- **Count status**: "Showing {n} pages" (TFV2-0063 SPEC).
- **Undo notice** after a delete, for 5 minutes (TFV2-0063 STEPS 2; UndoToast TFV2-0038 pattern, shared component).
- **Empty state** with a template CTA (TFV2-0063 SPEC; StateEmpty TFV2-0120 pattern).
- **Error state** with Retry (TFV2-0063 SPEC; StateError TFV2-0122 pattern).
- **Offline banner** (TFV2-0063 STEPS 3; StateOffline TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Header, period filter, search, pinned toggle, rows (pinned first), "Showing {n} pages". | TFV2-0063 SPEC |
| loading | Skeleton rows; the label is "Loading your pages" in v3. The ticket names the state but no copy. | TFV2-0063 STEPS 3; v3 |
| empty | "No pages yet. Your first one can be tiny." plus a template CTA. | TFV2-0063 SPEC |
| error | "Couldn't load your pages." plus Retry. Shown with `?state=error`. | TFV2-0063 SPEC + TESTS |
| offline | Offline banner above the list. The list stays readable. | TFV2-0063 STEPS 3; TFV2-0123 |
| success | No success screen. Create opens the new page; delete shows the Undo notice. | TFV2-0063 STEPS 2 |
| disabled | n/a. No control is disabled by the ticket. | TFV2-0063 |
| filtered-to-nothing | A filter or search that hides every row. The ticket has no copy for it. See OPEN. | TFV2-0063 TESTS; v3 "folder with no pages" |
| undo | After Delete, the row leaves and Undo is offered for 5 minutes; Undo brings it back. | TFV2-0063 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0063) — these win where the v3 file differs
| EN | HE |
|---|---|
| Notes | פתקים |
| Showing {n} pages | מוצגים {n} דפים |
| No pages yet. Your first one can be tiny. | עוד אין דפים. הראשון יכול להיות קטנטן. |
| Couldn't load your pages. | לא הצלחנו לטעון את הדפים. |

### Full string table from `docs/design/v3/screens/web/notes.html` (the ticket cites it as the string source)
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
| `nt.title` | Notes | פתקים |
| `nt.sub` | Your pages, in folders you choose. Messy is fine; search finds things. | הדפים שלך, בתיקיות שבחרת. גם בלגן זה בסדר; החיפוש מוצא. |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `nt.search` | Search pages | חיפוש דפים |
| `nt.sort` | Sort: | מיון: |
| `nt.sort.recent` | Recently edited | נערכו לאחרונה |
| `nt.sort.label` | Sort pages | מיון דפים |
| `nt.sort.title` | Title, A to Z | כותרת, מא׳ עד ת׳ |
| `nt.folders` | Folders | תיקיות |
| `nt.f.all` | All pages | כל הדפים |
| `nt.f.work` | Work | עבודה |
| `nt.f.personal` | Personal | אישי |
| `nt.f.daily` | Daily notes | דפים יומיים |
| `tk.showing` | Showing | מוצגים |
| `nt.pages` | pages | דפים |
| `nt.pinned` | Pinned | מוצמדים |
| `nt.today` | Edited today | נערך היום |
| `tag.home` | home | בית |
| `nt.pinned1` | Pinned | מוצמד |
| `nt.yest` | Edited yesterday | נערך אתמול |
| `tag.work` | work | עבודה |
| `nt.recent` | All pages | כל הדפים |
| `nt.p.daily` | Monday, 12 October | יום שני, 12 באוקטובר |
| `tag.daily` | daily | יומי |
| `nt.p.slides` | Slides outline | מבנה השקפים |
| `nt.edited` | Edited | נערך |
| `mon.oct` | Oct | באוק׳ |
| `nt.p.reading` | Reading list | רשימת קריאה |
| `tag.books` | books | ספרים |
| `nt.p.gifts` | Gift ideas for Dana | רעיונות למתנה לדנה |
| `nt.p.boxes` | Boxes and who packs what | קרטונים ומי אורז מה |
| `nt.p.recipes` | Easy dinners for busy weeks | ארוחות ערב קלות לשבועות עמוסים |
| `nt.none` | Nothing here yet. This folder is ready when you are. | עוד אין כאן כלום. התיקייה מחכה כשתרצי. |
| `nt.empty.t` | No pages yet. Your first one can be tiny. | עוד אין דפים. הראשון יכול להיות קטנטן. |
| `nt.empty.b` | A page can hold a list, a few thoughts or a plan. Templates help if a blank page feels big. | דף יכול להכיל רשימה, כמה מחשבות או תוכנית. תבניות עוזרות כשדף ריק מרגיש גדול. |
| `nt.empty.a` | Pick a template | בחירת תבנית |
| `nt.loading` | Loading your pages | טוען את הדפים שלך |
| `nt.error` | Couldn't load your pages. | לא הצלחנו לטעון את הדפים. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `coach.hello` | You can ask me to sort pages into folders or find something you wrote. I'll suggest first, and nothing moves until you say yes. | אפשר לבקש ממני לסדר דפים בתיקיות או למצוא משהו שכתבת. אציע קודם, ושום דבר לא יזוז עד שתאשרי. |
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
| `nt.sort.label [aria-label]` | Sort pages | מיון דפים |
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
| `more.showing` | Showing | מוצגות |
| `more.of` | of | מתוך |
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

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `dow.mon`, `dow.tue`, `dow.wed`, `dow.thu`, `dow.fri`, `dow.sat`, `dow.sun`, `kind.fixed`, `kind.flex`, `unit.min`, `energy.quiet`, `energy.steady`, `energy.push`

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, muted text (edited time, period, status) `--tp-ink-muted` (TFV2-0063 SPEC).
- Rows: radius `--tp-radius-sm` (6 px), min height 56 px, row lines `--tp-line` (TFV2-0063 SPEC + NUMBERS).
- New page: `--tp-accent` with `--tp-on-accent`, radius `--tp-radius-md` (TFV2-0032).
- Period filter: track `--tp-sunken`, chosen option `--tp-accent-wash`, radius `--tp-radius-sm` (`.tp-segmented`, as in TFV2-0098).
- Search outline `--tp-line-control`, radius `--tp-radius-md`.
- Offline banner `--tp-caution-wash`; error text `--tp-danger`.
- Layout: `--tp-rail-w`, `--tp-topbar-h`, `--tp-paper-max`, `--tp-tabbar-h`, `--tp-touch`; focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- New page: in code it calls `notes.create` and opens `/notes/[id]`. The v3 file sends it to `/notes/new` instead. See OPEN.
- Period filter pick: the list narrows and the count updates (TFV2-0063 TESTS). Keys: arrows move and choose, one tab stop; arrows swap in RTL (code `PeriodFilter.tsx`).
- Search: rows filter as you type. Pinned toggle: `aria-pressed`; pinned rows sort first.
- Row: opens `/notes/[id]`. Pin / Unpin calls `notes.togglePin`; its `aria-label` includes the page title.
- Delete calls `notes.remove`; Undo calls `notes.restore` within 5 minutes.
- Retry re-runs `notes.list`. The count line is a status line, so screen readers hear the new count.
- Tab order: New page → period filter → search → pinned toggle → rows (open, pin, delete).
- Hebrew: `dir="rtl"`, rail on the right. Titles `dir="auto"`. Numbers stay LTR in `.tp-num` (DESIGN §10).

### Motion
- Allowed: button press (`--tp-dur-fast` 120 ms), rows dropping in once (`--tp-dur-slow` 240 ms), the Undo notice rising (240 ms in, `--tp-dur-exit` 160 ms out). Ease `--tp-ease-out` in, `--tp-ease-in` out. Max 250 ms (TFV2-0063 NUMBERS; DESIGN §7).
- Reduced motion: all instant; skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar at the bottom, coach button above it. Header action wraps under the title. Filter, search and pinned toggle stack; nothing scrolls sideways.
- **1280:** rail (264) + centred paper (max 760); coach docks at the trailing side when open. Header and controls sit in one row.
- The v3 file shows a folder tree beside the list (above it under 1024). The ticket has no folder tree. See OPEN.
- Playwright checks 390×844 and 1280×800 in EN and HE (TFV2-0063 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0063 | Notes list screen | MVP | |
| TFV2-0021 | TempoShell | MVP | |
| TFV2-0022 | Sidebar / PageTree | MVP | |

### OPEN
- OPEN notes-list-1: The ticket builds a period filter + search + pinned toggle. The v3 file builds a folder tree + search + sort ("Recently edited" / "Title, A to Z"). Should the design drop the folder tree and sort menu, as the ticket implies? (TFV2-0063 SPEC vs v3 flow 1–3)
- OPEN notes-list-2: Should "New page" create the page at once and open it (code today), or go to the template picker at `/notes/new` (v3 flow 4, TFV2-0064)? (code `NotesList.tsx` vs v3)
- OPEN notes-list-3: What does the list say when a filter, search or pinned toggle hides every row? The ticket has no copy; v3 has only a folder message. (TFV2-0063)
- OPEN notes-list-4: What does the empty state's template CTA say, and where does it go? The v3 label is "Pick a template"; the ticket gives no label. (TFV2-0063 SPEC)
- OPEN notes-list-5: The ticket's error copy is "Couldn't load your pages." while v3 adds "Your data is safe." Which one? (TFV2-0063 SPEC vs v3)
- OPEN notes-list-6: The v3 data names are `pages.tree` and `pages.list`; the ticket and code use `notes.list`. The design follows the ticket; confirm nothing else uses the v3 names. (v3 header vs TFV2-0063 MUTATES)
