# Plan — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/plan` | TFV2-0127 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Times and dates are LTR IBM Plex Mono in both languages. Fixed blocks have a solid edge; flexible blocks a dashed edge, with the word too.
- The current time line is indigo (A) or vermilion (B). There are no other accent colours in the grid.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/calendar-plan.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/plan` (`apps/web/app/(tempo)/plan/page.tsx`, exists on integration; `components/today/plan-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/plan.html`
**Built by:** TFV2-0127 (screen) · TFV2-0098, TFV2-0102, TFV2-0104, TFV2-0105 (components) · TFV2-0070, TFV2-0071 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees the same time data as a day, a week or a month, with fixed items held in place and flexible items around them.

### Who sees it and when
- A signed-in person who opens Plan from the rail (APP-FLOW §5 item 2; PRD F-07).
- v3 opens on the day view for today (v3 flow 1). The view lives in the URL: `?view=day|week|month`.

### Components
- **PageHeader** (shared component): title "Plan" and the date line. v3 adds a "Today" button and previous / next buttons.
- **Segmented** (TFV2-0098): Day / Week / Month. A radiogroup with a dot and a word on the chosen option.
- **Legend line** (v3): "Solid edge = Fixed · dashed edge = Flexible".
- **DayTimeline** (TFV2-0105): day view. Half-hour slots, Fixed / Flexible items, a "Now" line.
- **WeekColumns** (TFV2-0104): week view. Seven columns; sideways scroll inside the component at 390 only.
- **MonthGrid** (TFV2-0102): month view. Title "October 2026", dots, counts, previous / next month.
- **StateOffline** (TFV2-0123, shared component): the offline banner.

### States
| State | What shows | Source |
|---|---|---|
| default | Day view with DayTimeline, Fixed and Flexible items, now line. | TFV2-0127 TESTS; v3 flow 1–2 |
| week | WeekColumns after switching to Week. Days with nothing say "Nothing planned." (v3). | TFV2-0127 TESTS; v3 |
| month | MonthGrid after switching to Month. | TFV2-0127 TESTS |
| loading | Skeleton rows (v3: 6), sr text "Loading your plan". | TFV2-0127 SPEC; v3 |
| empty | "No plans for this day yet." + "Fixed events will show here, and flexible things will settle around them." v3 adds a link "Open brain dump". | TFV2-0127 SPEC; v3 flow 5 |
| error | "Couldn't load the plan." + Retry. v3 adds "Your data is safe." | TFV2-0127 SPEC + TESTS; v3 |
| offline | Banner "You're offline. Changes save when you're back." | TFV2-0123; v3 |
| success | n/a. The ticket has no write action (MUTATES: none; "read + add"). | TFV2-0127 SPEC |
| disabled | n/a. No control is named as disabled. | TFV2-0127 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0127) — these win where the v3 file differs
| EN | HE |
|---|---|
| Plan | תכנון |
| No plans for this day yet. | עדיין אין תוכניות ליום הזה. |
| Fixed events will show here, and flexible things will settle around them. | אירועים קבועים יופיעו כאן, ודברים גמישים יסתדרו סביבם. |
| Couldn't load the plan. | לא הצלחנו לטעון את התוכנית. |
| October 2026 | אוקטובר 2026 |

### Full string table from `docs/design/v3/screens/web/plan.html` (the ticket cites it as the string source)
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
| `pl.title` | Plan | תכנון |
| `pl.sub` | Monday 12 October. Fixed things stay put; flexible things fit around them. | יום שני, 12 באוקטובר. דברים קבועים נשארים במקום; דברים גמישים מסתדרים סביבם. |
| `pl.today` | Today | היום |
| `pl.day` | Day | יום |
| `pl.week` | Week | שבוע |
| `pl.month` | Month | חודש |
| `pl.legend` | Solid edge = Fixed · dashed edge = Flexible | קו מלא = קבוע · קו מקווקו = גמיש |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `pl.day.h` | Monday 12 October | יום שני, 12 באוקטובר |
| `pl.now` | Now | עכשיו |
| `pl.i1` | Focus: slides | ריכוז: שקפים |
| `kind.fixed` | Fixed | קבוע |
| `pl.i2` | Admin: email Dana, call the bank | ניהול: מייל לדנה, טלפון לבנק |
| `kind.flex` | Flexible | גמיש |
| `pl.i3` | Lunch and a walk | ארוחת צהריים והליכה |
| `pl.i4` | Team review | סקירת צוות |
| `pl.i5` | Moving checklist | רשימת המעבר |
| `pl.i6` | Dentist check-up | בדיקה אצל רופא השיניים |
| `pl.week.h` | Week 42 · 12–18 October | שבוע 42 · 12–18 באוקטובר |
| `dow.mon` | Mon | ב׳ |
| `dow.tue` | Tue | ג׳ |
| `pl.w1` | Rehearse the talk | חזרה על ההרצאה |
| `dow.wed` | Wed | ד׳ |
| `pl.w2` | Call with Yoni about the van | שיחה עם יוני על הטנדר |
| `dow.thu` | Thu | ה׳ |
| `pl.w3` | Thursday talk | הרצאה ביום חמישי |
| `pl.w4` | Buy moving boxes | לקנות קרטונים למעבר |
| `dow.fri` | Fri | ו׳ |
| `pl.free` | Nothing planned. | אין תוכניות. |
| `dow.sat` | Sat | ש׳ |
| `pl.w5` | Weekend reset | איפוס סוף שבוע |
| `pl.w6` | Mum's birthday dinner | ארוחת יום הולדת לאמא |
| `dow.sun` | Sun | א׳ |
| `cal.month` | October 2026 | אוקטובר 2026 |
| `cal.items1` | item | פריט |
| `cal.itemsN` | items | פריטים |
| `pl.empty.t` | Nothing planned for this day yet. | עדיין אין תוכניות ליום הזה. |
| `pl.empty.b` | Fixed events will show here, and flexible things fit around them. A brain dump takes a minute. | אירועים קבועים יופיעו כאן, ודברים גמישים יסתדרו סביבם. פריקת מחשבות לוקחת דקה. |
| `pl.empty.a` | Open brain dump | לפתוח פריקת מחשבות |
| `pl.loading` | Loading your plan | טוען את התוכנית שלך |
| `pl.error` | Couldn't load your plan. | לא הצלחנו לטעון את התוכנית. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| `coach.hello` | I can see this page. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | אני רואה את הדף הזה. אפשר לבקש ממני לתכנן, להקטין או לסדר. שום דבר לא משתנה עד שתאשרי. |
| `composer.label` | Message the coach | הודעה למאמן |
| `pl.sheet.help` | Flexible blocks move when your day changes. Fixed blocks stay where they are. | בלוקים גמישים זזים כשהיום משתנה. בלוקים קבועים נשארים במקום. |
| `pl.sheet.edit` | Edit details | עריכת פרטים |
| `pl.close` | Close | סגירה |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.search [aria-label]` | Search | חיפוש |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `pl.prev [aria-label]` | Previous | הקודם |
| `pl.next [aria-label]` | Next | הבא |
| `pl.view [aria-label]` | View | תצוגה |
| `pl.open [aria-label]` | Open | פתיחה |
| `pl.week.scroll [aria-label]` | Week, scrolls sideways | השבוע, נגלל לצדדים |
| `cal.prev [aria-label]` | Previous month | החודש הקודם |
| `cal.next [aria-label]` | Next month | החודש הבא |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `coach.close [aria-label]` | Close coach | סגירת המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.voice [aria-label]` | Talk with voice | לדבר בקול |
| `composer.send [aria-label]` | Send | שליחה |
| `pl.close [aria-label]` | Close | סגירה |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `proposal.accepted` | Done. You can undo this for 5 minutes. | בוצע. אפשר לבטל במשך 5 דקות. |
| `proposal.rejected` | Left as it was. Nothing changed. | נשאר כמו שהיה. שום דבר לא השתנה. |
| `proposal.edit` | Edit | עריכה |
| `proposal.doneEditing` | Done editing | סיום עריכה |
| `state.retried` | Loaded. | נטען. |
| `switch.on` | On | פועל |
| `switch.off` | Off | כבוי |
| `more.showing` | Showing | מוצגות |
| `more.of` | of | מתוך |
| `more.all` | That's everything. | זה הכול. |
| `habit.logged` | Logged today | תועד היום |
| `habit.log` | Log today | לתעד היום |
| `habit.dayDone` | logged | תועד |
| `habit.dayOpen` | not logged | לא תועד |
| `nag.now` | Good. It's on now. | יופי. זה קורה עכשיו. |
| `nag.snooze` | Snoozed for 30 minutes. | נדחה ב־30 דקות. |
| `nag.nottoday` | Okay. Not today. It'll ask again tomorrow. | בסדר. לא היום. זה ישאל שוב מחר. |
| `template.used` | Template added to this page. | התבנית נוספה לדף. |
| `template.dismissed` | Okay. This page stays as it is. | בסדר. הדף נשאר כמו שהוא. |
| `broken.restored` | Restored the last version of this part. | הגרסה הקודמת של החלק הזה שוחזרה. |
| `card.showAnswer` | Show answer | הצגת התשובה |
| `card.showQuestion` | Show question | הצגת השאלה |
| `quiz.pick` | Pick one answer first. | קודם בחרי תשובה אחת. |
| `quiz.right` | Right. | נכון. |
| `quiz.wrong` | Not quite. The answer is:  | לא בדיוק. התשובה היא:  |
| `checklist.of` | of | מתוך |
| `checklist.done` | done | בוצעו |
| `dial.quiet` | Quiet | שקט |
| `dial.steady` | Steady | יציב |
| `dial.push` | Push | דחיפה |
| `dial.of` | of 10 | מתוך 10 |
| `breath.in` | Breathe in | שאיפה |
| `breath.hold` | Hold | להחזיק |
| `breath.out` | Breathe out | נשיפה |
| `read.aloud` | Read aloud | הקראה |
| `read.stop` | Stop reading | עצירת ההקראה |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `top.back`, `unit.min`, `block.add`, `block.options`, `task.more`

### Design tokens used
- Segmented track `--tp-sunken`, chosen chip `--tp-accent-wash`, radius `--tp-radius-sm` (TFV2-0098).
- Item edges: fixed solid `--tp-info`, flexible dashed `--tp-caution` (TFV2-0104, TFV2-0105).
- Dots via Dot: `--tp-info`, `--tp-caution`, `--tp-done`, `--tp-accent` (TFV2-0103 through MonthGrid).
- Times `--tp-font-mono`, isolated LTR. The now line's colour is not named in the tickets.
- Paper `--tp-paper` on `--tp-ground`; hour lines `--tp-line`; muted text `--tp-ink-muted`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Switch view: Segmented → `router.replace("?view=…")`. Data from `plan.getDay` / `plan.getWeek` / `plan.getMonth` (TFV2-0127 SPEC).
- Segmented: arrow keys move the choice; arrows swap in RTL (TFV2-0098).
- Month: arrow keys and Home / End in the grid; prev / next month buttons "Previous month" / "Next month".
- Items in day and week views are buttons with a focus ring; day items announce title + time.
- v3 also has: open a block → TaskSheet; move a flexible block → `timeBlocks.move` with Undo. The ticket wires `timeBlocks.*` but MUTATES none. See OPEN.
- Never reflow fixed events; nothing reshuffles without a proposal (TFV2-0127 DO_NOT; v3 flow 2).
- Hebrew: calendar mirrors; weeks run right to left (conflict #10). Times stay LTR.

### Motion
- View switch: opacity only, ≤250 ms (`--tp-dur-base` 180 ms, `--tp-ease-out`; exit `--tp-dur-exit` 160 ms ease-in).
- The now line and the three views have no motion of their own.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Segmented is full width (`--block`). Day timeline fits the width and scrolls inside itself if needed. Week view scrolls sideways inside `.tp-week` only. Month counts are sr-only.
- **1280:** rail + paper (max `--tp-paper-max` + gutters). Segmented inline. Week fits without scrolling. Month counts visible.
- Playwright: all three views + empty / error at 390 and 1280, EN and HE (TFV2-0127 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0127 | Plan screen | MVP | OPEN: week start |
| TFV2-0098 | Segmented | MVP | |
| TFV2-0102 | MonthGrid | MVP | OPEN: week start |
| TFV2-0104 | WeekColumns | MVP | |
| TFV2-0105 | DayTimeline | MVP | |
| TFV2-0070 | Day plans (backend) | MVP | |
| TFV2-0071 | Time blocks (backend) | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN plan-1: Does the week start on Sunday or Monday? v3 shows Monday. (TFV2-0127, TFV2-0102 OPEN; conflict #10)
- OPEN plan-2: `plan.getDay`, `plan.getWeek` and `plan.getMonth` are not defined in any dependency ticket. TFV2-0070 and TFV2-0071 only give `dayPlans` and `timeBlocks` functions. Which ticket builds the `plan.*` queries? (TFV2-0127 SPEC vs TFV2-0070, TFV2-0071)
- OPEN plan-3: The ticket says "read + add" but names no add action, no add copy and no add control. What does "add" do on Plan? (TFV2-0127 SPEC)
- OPEN plan-4: v3 lets you open a block (TaskSheet) and move a flexible block (`timeBlocks.move`, Undo). `timeBlocks.move` is not in TFV2-0071, and the ticket mutates nothing. Are these in scope? (v3 actions vs TFV2-0127 MUTATES, TFV2-0071)
- OPEN plan-5: Copy differs. Ticket empty "No plans for this day yet." vs v3 "Nothing planned for this day yet."; ticket body "…will settle around them." vs v3 "…fit around them. A brain dump takes a minute."; ticket error "Couldn't load the plan." vs v3 "Couldn't load your plan." The design follows the ticket; confirm. (TFV2-0127 SPEC vs v3)
- OPEN plan-6: v3's empty state has an "Open brain dump" link. The ticket does not mention it. Keep it? (v3 flow 5)
- OPEN plan-7: v3's header has a "Today" button, a day "Previous" / "Next" pair, a week heading "Week 42 · 12–18 October", and the legend line. None are in the ticket. Keep them? (v3 vs TFV2-0127 SPEC)
- OPEN plan-8: Time blocks have kinds `focus|task|habit|break|other` and statuses `planned|done|skipped`, but the timeline only shows `fixed` / `flex`. How do block kinds and the "skipped" status show on Plan? (TFV2-0071 SPEC vs TFV2-0105)
