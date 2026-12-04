# Goals progress — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/goals/progress` | TFV2-0138 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-goals-progress.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/goals/progress` (`apps/web/app/(tempo)/goals/progress/page.tsx`, exists on integration; `components/goals/goals-progress-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/goals-progress.html`
**Built by:** TFV2-0138 (screen) · TFV2-0108, TFV2-0109, TFV2-0110 (components) · TFV2-0069 (backend; `goals.progressByGoal` in TFV2-0069b, `goals.stepsByWeek` in TFV2-0069c)

### Purpose
A person sees a quiet picture of how their goals are going: done tasks per goal and small steps per week, each chart with a one-sentence summary.

### Who sees it and when
- A signed-in person who follows "See progress" on Goals (v3 `goals.html`: see progress → `/goals/progress`).
- Listed in APP-FLOW §1 as a Library route (placeholder today, #457).

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header**: title "How your goals are going" (TFV2-0138 SPEC). v3 adds a back link "All goals".
- **BarChart** (TFV2-0108): linked tasks done per goal. Every bar shows its number and label.
- **LineChart** (TFV2-0109): small steps done per week. Every point has a value label.
- **ChartSummary** (TFV2-0110): one plain sentence under each chart, as its `<figcaption>`. Required (TFV2-0138 DO_NOT).
- **Range switch** (v3): Segmented "4 weeks" / "8 weeks"; changes the weekly chart only (TFV2-0098 pattern).
- **In words list** (v3): each goal's progress as text, as a ListRow (TFV2-0097 pattern) linking to the goal.
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Bar chart + summary, line chart + summary. v3 adds the range switch and the "In words" list. | TFV2-0138 SPEC + TESTS |
| loading | Skeleton blocks; v3 label "Loading your progress". | TFV2-0138 SPEC; v3 |
| empty | "Nothing to show yet." / "Once a goal has a task or two linked, a quiet picture appears here." No charts. | TFV2-0138 SPEC + TESTS |
| error | "Couldn't load your progress." plus Retry. | TFV2-0138 SPEC + TESTS |
| offline | "You're offline. These charts are from your last visit." The last charts stay. | TFV2-0138 SPEC |
| success | n/a. The screen is read-only. | TFV2-0138 MUTATES |
| disabled | n/a. | TFV2-0138 |
| highlighted bar | One bar is highlighted; it is also bold, never colour alone. | v3 flow 2; TFV2-0108 `data-highlight` |

### Visible strings (EN / HE)

### From the ticket (TFV2-0138) — these win where the v3 file differs
| EN | HE |
|---|---|
| How your goals are going | איך המטרות שלך מתקדמות |
| Nothing to show yet. | עדיין אין מה להציג. |
| Once a goal has a task or two linked, a quiet picture appears here. | ברגע שלמטרה יהיו משימה או שתיים מקושרות, תופיע כאן תמונה שקטה שלה. |
| You're offline. These charts are from your last visit. | אין חיבור כרגע. הגרפים האלה מהביקור הקודם שלך. |
| Couldn't load your progress. | לא הצלחנו לטעון את ההתקדמות שלך. |

### Full string table from `docs/design/v3/screens/web/goals-progress.html` (the ticket cites it as the string source)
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
| `gp.crumb` | Progress | התקדמות |
| `gp.back` | All goals | כל המטרות |
| `gp.title` | How your goals are going | איך המטרות שלך מתקדמות |
| `gp.sub` | A quiet look back. Small steps count, and resting is allowed. | מבט שקט אחורה. צעדים קטנים נחשבים, ומותר לנוח. |
| `gp.offline` | You're offline. These charts are from your last visit. | אין חיבור כרגע. הגרפים האלה מהביקור הקודם שלך. |
| `gp.range` | Weekly chart | גרף שבועי |
| `gp.weeks` | weeks | שבועות |
| `gp.bar.t` | Linked tasks done, by goal | משימות מקושרות שבוצעו, לפי מטרה |
| `gp.l.home` | Home | בית |
| `gp.l.talk` | Thursday | חמישי |
| `gp.l.rest` | Rest | מנוחה |
| `gp.l.lease` | Lease | חוזה |
| `gp.bar.s` | The lease is done. Feeling settled at home is moving along, 4 of 9. Rest on purpose is resting for now, and that's fine. | החוזה הושלם. להרגיש בבית מתקדם בנחת, 4 מתוך 9. לנוח בכוונה במנוחה כרגע, וזה בסדר. |
| `gp.line.t` | Small steps done, by week | צעדים קטנים שבוצעו, לפי שבוע |
| `gp.w39` | Wk 39 | שב׳ 39 |
| `gp.w40` | Wk 40 | שב׳ 40 |
| `gp.w41` | Wk 41 | שב׳ 41 |
| `gp.w42` | Wk 42 | שב׳ 42 |
| `gp.line.s` | Between 2 and 5 small steps each week. Week 41 was lighter, and this week picked up again. | בין 2 ל־5 צעדים קטנים בכל שבוע. שבוע 41 היה קל יותר, והשבוע זה חזר לזרום. |
| `gp.words.h` | In words | במילים |
| `g1.title` | Feel settled at home | להרגיש בבית |
| `gp.along` | Moving along. | מתקדם בנחת. |
| `gp.of` | of | מתוך |
| `gp.done` | done. | בוצעו. |
| `status.active` | Active | פעילה |
| `g2.title` | Speak calmly on Thursday | לדבר ברוגע ביום חמישי |
| `gp.started` | Started this week. | התחיל השבוע. |
| `g3.title` | Rest on purpose | לנוח בכוונה |
| `gp.resting` | Resting for now. Nothing is waiting on you. | במנוחה כרגע. שום דבר לא מחכה לך. |
| `status.resting` | Resting | במנוחה |
| `g4.title` | Sign the new lease | לחתום על החוזה החדש |
| `gp.all` | All | כל |
| `status.done` | Done | הושלמה |
| `empty.title` | Nothing to chart yet. | עדיין אין מה להציג. |
| `empty.body` | Once a goal has a task or two linked to it, you'll see a quiet picture of it here. | ברגע שלמטרה יהיו משימה או שתיים מקושרות, תופיע כאן תמונה שקטה שלה. |
| `empty.go` | Go to goals | למטרות |
| `loading` | Loading your progress | טוען את ההתקדמות שלך |
| `error.title` | Couldn't load your progress. | לא הצלחנו לטעון את ההתקדמות שלך. |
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
| `gp.line.s8` | Between 2 and 5 small steps each week over 8 weeks. Some weeks were lighter; every week had at least one. | בין 2 ל־5 צעדים קטנים בכל שבוע לאורך 8 שבועות. חלק מהשבועות היו קלים יותר; בכל שבוע היה לפחות צעד אחד. |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `st.offline`

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`. Summaries `--tp-ink-muted` (TFV2-0110).
- Chart surfaces `--tp-paper` on `--tp-line-card`, radius `--tp-radius-lg`. Grid and axis `--tp-line`. Bars and line `--tp-accent`; bar track `--tp-sunken`.
- Values in `.tp-num` (`--tp-font-mono`) (TFV2-0138 SPEC).
- Range switch track `--tp-sunken`, chosen `--tp-accent-wash`.
- Offline banner `--tp-caution-wash`. Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`.

### Interactions, keyboard and screen reader
- Load: `goals.progressByGoal` and `goals.stepsByWeek` (TFV2-0138 MUTATES). No writes.
- Range switch (v3): `?weeks=4|8`, the weekly chart only.
- In words row (v3): opens `/goals/[id]`.
- Screen reader: each chart is `role="img"` with `aria-labelledby` its summary id (TFV2-0108, TFV2-0109). The list repeats the data as text.
- Keyboard: range switch is a radiogroup (arrows swapped in RTL); list rows are links.
- Nothing is scored, ranked or called behind (v3 flow 3).
- Hebrew: full mirror; bar labels flip, values stay LTR (TFV2-0108).

### Motion
- None (TFV2-0138 SPEC). Charts draw at once.
- Reduced motion: same.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Charts stack full width; the line chart's `viewBox` scales (TFV2-0109).
- **1280:** rail + centred paper (max 760). Charts stack; the bar chart is inline (TFV2-0108).
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: charts + summaries, empty, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0138 | Goals progress screen | MVP | |
| TFV2-0108 | BarChart | MVP | |
| TFV2-0109 | LineChart | MVP | |
| TFV2-0110 | ChartSummary | MVP | |
| TFV2-0069 | Goals backend (0069b progress, 0069c steps by week) | MVP | OPEN: task→goal link, week start |

### OPEN
- OPEN goals-progress-1: How does a task link to a goal? Both queries count linked tasks, and `tasks` has no `goalId`. (TFV2-0069b OPEN; TFV2-0069c OPEN)
- OPEN goals-progress-2: Does a week start on Sunday or Monday? It sets the week buckets in the line chart. (TFV2-0069c OPEN, conflict #10)
- OPEN goals-progress-3: `goals.stepsByWeek` in TFV2-0069c takes one `goalId`; v3 calls it once for all goals with `{ weeks: 4 }`. Which shape does the screen use? (TFV2-0069c vs v3 header)
- OPEN goals-progress-4: Who writes each chart's one-sentence summary, and from what template? The sources give examples only, and the screen may not invent metrics. (TFV2-0110 SPEC; TFV2-0138 DO_NOT)
- OPEN goals-progress-5: Keep v3's 4 / 8 weeks range switch and the "In words" list? The ticket names neither. (v3 flow 4–5 vs TFV2-0138)
- OPEN goals-progress-6: `progressByGoal` returns `progressPercent`, but v3 says no percentages. Confirm the screen shows only "x of y done". (TFV2-0069b vs v3 flow 2)
- OPEN goals-progress-7: The ticket's empty title is "Nothing to show yet."; v3 says "Nothing to chart yet." and adds a "Go to goals" button. Confirm the ticket copy and whether the button stays. (TFV2-0138 SPEC vs v3)
