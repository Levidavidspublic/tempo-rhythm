# Goals — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/goals` | TFV2-0136 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-goals.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/goals` (`apps/web/app/(tempo)/goals/page.tsx`, exists on integration; `components/goals/goals-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/goals.html`
**Built by:** TFV2-0136 (screen) · TFV2-0096, TFV2-0097, TFV2-0098 (components) · TFV2-0069 (backend; split in the backlog into TFV2-0069a CRUD, 0069b progress + next step, 0069c steps by week)

### Purpose
A person sees the goals they wrote in their own words, with a status for each, narrows them with a filter, and writes a new one.

### Who sees it and when
- Any signed-in person. "Goals" in the Library group of the rail (APP-FLOW §1; placeholder today, #457).
- Not on the phone tab bar; reached through the rail drawer or "More" (TFV2-0025).

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header**: title "Goals" and the one primary "Write a goal" (TFV2-0136 SPEC). v3 also links "See progress" to `/goals/progress`.
- **Segmented filter** (TFV2-0098): one choice. v3 options: All / Active / Resting / Done.
- **ListRow** (TFV2-0097): one row per goal, ≥56 px: title (`dir="auto"`), meta, status in the end slot (TFV2-0136 STEPS 3).
- **ProjectStatus** (TFV2-0096): status badge, icon + word, pill.
- **Create**: `goals.create({ title })` (TFV2-0136 SPEC). v3 adds a draft at the top with an Undo toast (UndoToast TFV2-0038, shared component).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Header, filter, goal rows with status and linked projects, "Showing {n} goals" in v3. | TFV2-0136 SPEC + TESTS; v3 |
| loading | Skeleton rows; v3 label "Loading your goals". | TFV2-0136 SPEC; v3 |
| empty | "No goals yet. That's fine." / "A goal is just something you'd like to be true. Write one in your own words, and link a project later." | TFV2-0136 SPEC |
| filtered-to-nothing | "Nothing here for this filter." v3 adds "Show all". | TFV2-0136 SPEC; v3 flow 4 |
| error | "Couldn't load your goals." plus Retry. | TFV2-0136 SPEC |
| offline | Banner; rows stay readable. | TFV2-0136 SPEC; v3 flow 6 |
| success | A new goal appears in the list. | TFV2-0136 TESTS |
| disabled | n/a. | TFV2-0136 |
| goal with no project | The row says plainly that no project is linked yet and points to the goal page. | v3 flow 3 |
| undo | v3: after create, Undo for 5 minutes removes the draft (`goals.remove`). | v3 header |

### Visible strings (EN / HE)

### From the ticket (TFV2-0136) — these win where the v3 file differs
| EN | HE |
|---|---|
| Goals | מטרות |
| No goals yet. That's fine. | עדיין אין מטרות. זה בסדר. |
| A goal is just something you'd like to be true. Write one in your own words, and link a project later. | מטרה היא פשוט משהו שהיית רוצה שיתקיים. כתבי אחת במילים שלך, ואפשר לקשר פרויקט אחר כך. |
| Nothing here for this filter. | אין כאן כלום עם הסינון הזה. |
| Couldn't load your goals. | לא הצלחנו לטעון את המטרות שלך. |

### Full string table from `docs/design/v3/screens/web/goals.html` (the ticket cites it as the string source)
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
| `gl.title` | Goals | מטרות |
| `gl.sub` | What you'd like to be true, and the projects that carry it. No scores, just where things are. | מה שהיית רוצה שיתקיים, והפרויקטים שנושאים את זה. בלי ציונים, רק איפה הדברים עומדים. |
| `gl.progress` | See progress | לראות את ההתקדמות |
| `gl.new` | New goal | מטרה חדשה |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `gl.filter` | Show | להציג |
| `gl.all` | All | הכול |
| `status.active` | Active | פעילה |
| `status.resting` | Resting | במנוחה |
| `status.done` | Done | הושלמה |
| `gl.showing` | Showing | מוצגות |
| `gl.goals` | goals | מטרות |
| `g1.title` | Feel settled at home | להרגיש בבית |
| `g1.why` | Coming home should feel easy, not like another list. | לחזור הביתה צריך להרגיש קל, לא עוד רשימה. |
| `gl.linked` | Linked projects | פרויקטים מקושרים |
| `pr.moving` | Moving flat | מעבר דירה |
| `pr.home` | Home reset | איפוס הבית |
| `gl.along` | Moving along. | מתקדם בנחת. |
| `gl.of` | of | מתוך |
| `gl.linkedtasks` | linked tasks done. | משימות מקושרות בוצעו. |
| `g2.title` | Speak calmly on Thursday | לדבר ברוגע ביום חמישי |
| `g2.why` | I know this topic. I want my voice to show it. | אני מכירה את הנושא הזה. אני רוצה שהקול שלי יראה את זה. |
| `pr.talk` | Thursday talk | הרצאה ביום חמישי |
| `gl.started` | Started this week. | התחיל השבוע. |
| `g3.title` | Rest on purpose | לנוח בכוונה |
| `g3.why` | One evening a week with nothing planned. | ערב אחד בשבוע בלי שום תוכנית. |
| `gl.noproj` | No projects linked yet. You can link one from the goal page. | עדיין אין פרויקטים מקושרים. אפשר לקשר אחד מדף המטרה. |
| `gl.resting` | Resting for now. Pick it up when it feels right. | במנוחה כרגע. אפשר לחזור לזה כשזה ירגיש נכון. |
| `g4.title` | Sign the new lease | לחתום על החוזה החדש |
| `g4.why` | A date for the move, so the rest can follow. | תאריך למעבר, כדי שכל השאר יוכל להמשיך. |
| `gl.donewith` | Done with Dana on | הושלם עם דנה ב־ |
| `gl.oct` | October. | באוקטובר. |
| `gl.none.title` | Nothing here with this filter. | אין כאן כלום עם הסינון הזה. |
| `gl.none.body` | Your other goals are still safe. Show them all again? | שאר המטרות שלך שמורות. להציג את כולן שוב? |
| `gl.showall` | Show all | להציג הכול |
| `empty.title` | No goals yet. That's okay. | עדיין אין מטרות. זה בסדר. |
| `empty.body` | A goal is just something you'd like to be true. Write one in your own words, and link a project later if you want. | מטרה היא פשוט משהו שהיית רוצה שיתקיים. כתבי אחת במילים שלך, ואפשר לקשר פרויקט אחר כך. |
| `empty.add` | Write a first goal | לכתוב מטרה ראשונה |
| `loading` | Loading your goals | טוען את המטרות שלך |
| `error.title` | Couldn't load your goals. | לא הצלחנו לטעון את המטרות שלך. |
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
| `gl.draft` | New goal | מטרה חדשה |
| `gl.added` | Goal added | המטרה נוספה |
| `gl.draftwhy` | Write why it matters, when you're ready. | כתבי למה זה חשוב, כשתהיי מוכנה. |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, meta `--tp-ink-muted`, row lines `--tp-line`.
- Rows radius `--tp-radius-sm`, ≥56 px (TFV2-0097).
- Filter track `--tp-sunken`, chosen `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- Status badge radius `--tp-radius-pill`; tones `--tp-info-wash` / `--tp-done-wash` / `--tp-sunken` with the word always shown (TFV2-0096; never colour alone).
- Primary `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Counts `.tp-num`.
- Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `goals.list` and `projects.listByGoals` (TFV2-0136 MUTATES).
- Write a goal: `goals.create({ title })`; the new goal appears (TFV2-0136 TESTS). Projects are never linked automatically (DO_NOT).
- Filter: rows narrow; v3 keeps it in `?status=`.
- Row: opens `/goals/[id]` (v3). A linked project opens `/projects/[id]` (v3).
- Progress is words only, e.g. "4 of 9 linked tasks done". No scores or percentages (v3 flow 2).
- Keyboard: filter is a radiogroup, arrows swapped in RTL. Rows are links with a visible focus ring.
- Hebrew: full mirror. Goal titles `dir="auto"`.

### Motion
- The ticket says none. Only the shared button press (120 ms) and the Undo toast (240 ms in, 160 ms out) if Undo is kept.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Header action wraps under the title. Filter full width. Rows full width.
- **1280:** rail + centred paper (max 760). Filter inline. v3 shows goals as a card grid here; the ticket uses rows. See OPEN.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: create → filter, empty, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0136 | Goals screen | MVP | OPEN: `projects.listByGoals` missing |
| TFV2-0096 | ProjectStatus | MVP | |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0098 | Segmented / Filter | MVP | |
| TFV2-0069 | Goals backend (0069a / 0069b / 0069c) | MVP | 0069b, 0069c OPEN: task→goal link |

### OPEN
- OPEN goals-1: `projects.listByGoals` has no backend: there is no `projects` table, only a `projectId` string on tasks. Where do a goal's linked projects come from? (TFV2-0136 OPEN)
- OPEN goals-2: How does a task link to a goal (a `goalId` on tasks, or a join table)? Without it, "4 of 9 linked tasks done" has no data. (TFV2-0069b OPEN)
- OPEN goals-3: Which statuses and filter options? v3 shows All / Active / Resting / Done; the backend allows `active`, `completed`, `archived`; ProjectStatus only has Idea / Active / Paused / Done. Which words, and is ProjectStatus right for goals? (v3 vs TFV2-0069a vs TFV2-0096)
- OPEN goals-4: The primary is "Write a goal" in the ticket and "New goal" in v3 (empty state: "Write a first goal"). The sources have no Hebrew for "Write a goal". What are the EN and HE labels? (TFV2-0136 SPEC vs v3)
- OPEN goals-5: Rows (ticket) or a card grid (v3)? The cards carry the why line and linked projects. (TFV2-0136 STEPS 3 vs v3 flow 1)
- OPEN goals-6: Keep the v3 "Undo for 5 minutes" after creating a goal? The ticket does not name it. (v3 header vs TFV2-0136)
- OPEN goals-7: Copy differs from v3 ("No goals yet. That's okay.", "Nothing here with this filter. Your other goals are still safe.", "…Your data is safe."). The design uses the ticket copy; confirm, and confirm "Show all" stays. (TFV2-0136 SPEC vs v3)
