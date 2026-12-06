# Calendar — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/calendar` | TFV2-0131 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/calendar-calendar.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/calendar` (`apps/web/app/(tempo)/calendar/page.tsx`, exists on integration; `components/calendar/calendar-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/calendar.html`
**Built by:** TFV2-0131 (screen) · TFV2-0102, TFV2-0103, TFV2-0104, TFV2-0105 (components) · TFV2-0066 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees their month, week or day, picks a day to see its events, and adds, edits or deletes an event.

### Who sees it and when
- A signed-in person who opens Calendar from the rail or the tab bar (APP-FLOW §5 item 7; PRD F-07).
- v3 opens on the current month with today chosen (v3 flow 1).
- Choosing a day keeps it in the URL: `?date=YYYY-MM-DD`; month paging uses `?month=YYYY-MM` (v3 actions).

### Components
- **PageHeader** (shared component): title "Calendar", subtitle, and the "Add event" action.
- **MonthGrid** (TFV2-0102): the month. Day number, dots, and a text count ("3 items"). Day selection with `aria-pressed` and `aria-current="date"`.
- **Dot** (TFV2-0103): decorative dots. Fixed = filled, Flexible = ring, Done = filled. Shape differs, never colour only. `aria-hidden`.
- **Legend** (TFV2-0131 SPEC): "What the dots mean", with the words for each dot.
- **WeekColumns** (TFV2-0104): the week view. Seven columns; scrolls sideways inside itself at 390 only.
- **DayTimeline** (TFV2-0105): the day view. Half-hour slots, "Fixed" (solid edge) or "Flexible" (dashed edge), and a now line.
- **Day agenda** (v3 `Section` + `EventBlock`): the chosen day's events in time order, each with start and end time and the word Fixed or Flexible.
- **Add event sheet** (v3 `MobileSheet` + `Form`): title, day, start, end, Fixed or Flexible, optional place. Inline error when end is before start.
- **Edit and delete** (TFV2-0131 GOAL): the same fields as Add event (v3 "event-sheet, later"). Delete is soft.
- **UndoToast** (shared component, v3): after save, Undo for 5 minutes.
- **StateOffline** (TFV2-0123, shared component): the offline banner.

### States
| State | What shows | Source |
|---|---|---|
| default | Month grid with dots and counts, legend, the chosen day's agenda. | TFV2-0131 TESTS; v3 flow 1–4 |
| loading | Skeleton rows (v3: 5) with sr text "Loading your calendar". | TFV2-0131 SPEC; v3 |
| empty | v3 has a whole-calendar empty: "Your calendar is clear. Plenty of room." + "Add event". The ticket lists only "empty day". See OPEN. | v3 StateEmpty |
| empty day | Inline under the agenda: "Nothing on this day. A free day is allowed." + "Add event". | TFV2-0131 SPEC + TESTS |
| error | Alert "Couldn't load the calendar." + Retry. v3 adds "Your data is safe." | TFV2-0131 SPEC; v3 |
| form error | End before start: "End can't be before start." next to the End field. Save does not go through. | TFV2-0131 SPEC + TESTS + DO_NOT |
| offline | Banner "You're offline. Changes save when you're back." Grid stays readable. | TFV2-0123; v3 |
| success | Event appears in the grid and agenda at once; Undo toast for 5 minutes. Edit: new title shows. Delete: event gone (soft). | TFV2-0131 TESTS; v3 flow 7 |
| disabled | Not named in the ticket. Save while the form has an error is blocked. | TFV2-0131 DO_NOT |
| delete confirm | Delete asks first ("When confirm"). No copy in the sources. See OPEN. | TFV2-0131 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0131) — these win where the v3 file differs
| EN | HE |
|---|---|
| Calendar | לוח שנה |
| Add event | הוספת אירוע |
| What the dots mean | מה הנקודות אומרות |
| Nothing on this day. A free day is allowed. | אין כלום ביום הזה. מותר שיהיה יום פנוי. |
| Couldn't load the calendar. | לא הצלחנו לטעון את לוח השנה. |
| End can't be before start. | הסיום לא יכול להיות לפני ההתחלה. |

### Full string table from `docs/design/v3/screens/web/calendar.html` (the ticket cites it as the string source)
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
| `cal.title` | Calendar | לוח שנה |
| `cal.sub` | Your month at a glance. Fixed things stay put; flexible things can move around them. | החודש שלך במבט אחד. דברים קבועים נשארים במקום; דברים גמישים יכולים לזוז סביבם. |
| `cal.add` | Add event | הוספת אירוע |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `cal.month` | October 2026 | אוקטובר 2026 |
| `dow.mon` | Mon | ב׳ |
| `dow.tue` | Tue | ג׳ |
| `dow.wed` | Wed | ד׳ |
| `dow.thu` | Thu | ה׳ |
| `dow.fri` | Fri | ו׳ |
| `dow.sat` | Sat | ש׳ |
| `dow.sun` | Sun | א׳ |
| `cal.itemsN` | items | פריטים |
| `cal.items1` | item | פריט |
| `cal.lg.fixed` | Fixed time | שעה קבועה |
| `cal.lg.flex` | Flexible, can move | גמיש, יכול לזוז |
| `cal.lg.done` | Already happened | כבר התקיים |
| `cal.day.12` | Monday 12 October | יום שני, 12 באוקטובר |
| `cal.to` | to | עד |
| `ev.checkin` | Team check-in with Dana | פגישת צוות קצרה עם דנה |
| `kind.fixed` | Fixed | קבוע |
| `pl.video` | Video call | שיחת וידאו |
| `ev.lunch` | Lunch with Yoni | ארוחת צהריים עם יוני |
| `pl.cafe` | Café on Levinsky | בית הקפה ברחוב לווינסקי |
| `ev.slides` | Draft slides for Thursday | לנסח שקפים ליום חמישי |
| `kind.flex` | Flexible | גמיש |
| `cal.dayempty` | Nothing on this day. A free day is allowed. | אין כלום ביום הזה. מותר שיהיה יום פנוי. |
| `cal.openday` | Open this day's page | פתיחת הדף של היום הזה |
| `cal.empty.t` | Your calendar is clear. Plenty of room. | לוח השנה שלך פנוי. יש הרבה מקום. |
| `cal.empty.b` | Add the things that happen at a set time first. Flexible things can fit in around them later. | כדאי להתחיל מהדברים שקורים בשעה קבועה. את הגמישים אפשר לשבץ סביבם אחר כך. |
| `cal.loading` | Loading your calendar | טוען את לוח השנה שלך |
| `cal.error` | Couldn't load your calendar. | לא הצלחנו לטעון את לוח השנה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `ae.name` | What is it? | מה זה? |
| `ae.name.err` | Give it a short name, so you'll know it later. | כדאי לתת שם קצר, כדי שתזהי אותו אחר כך. |
| `ae.date` | Day | יום |
| `ae.start` | Starts | מתחיל |
| `ae.end` | Ends | נגמר |
| `ae.end.err` | The end time needs to be after the start time. | שעת הסיום צריכה להיות אחרי שעת ההתחלה. |
| `ae.kind` | How firm is it? | כמה זה קבוע? |
| `ae.fixed.hint` | Happens at this time. Tempo plans around it. | קורה בשעה הזאת. Tempo מתכנן סביב זה. |
| `ae.flex.hint` | A good time for it. It can move if the day changes. | שעה טובה לזה. אפשר להזיז אם היום משתנה. |
| `ae.place` | Where | איפה |
| `ae.opt` | optional | לא חובה |
| `ae.save` | Save event | שמירת האירוע |
| `ae.cancel` | Cancel | ביטול |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `cal.coach` | Thursday has your talk at 09:00. Want me to keep Wednesday afternoon light so you can rehearse? I'll show the change first. | ביום חמישי יש לך הרצאה ב־09:00. רוצה שאשאיר את יום רביעי אחר הצהריים קל, כדי שיהיה לך זמן לחזור עליה? אראה לך את השינוי קודם. |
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
| `cal.prev [aria-label]` | Previous month | החודש הקודם |
| `cal.next [aria-label]` | Next month | החודש הבא |
| `cal.legend [aria-label]` | What the dots mean | מה הנקודות אומרות |
| `sheet.close [aria-label]` | Close | סגירה |
| `ae.name.ph [placeholder]` | Coffee with Dana | קפה עם דנה |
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
| `cal.added` | Event added | האירוע נוסף |
| `kind.done` | Happened | התקיים |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `ev.flat`, `ev.mum`, `ev.dentist`, `ev.pharmacy`, `ev.bank`, `ev.talk`, `ev.desk`, `ev.kitchen`, `ev.dinner`, `ev.keys`, `ev.yoni`, `pl.room`, `pl.clinic`

### Design tokens used
- Page on `--tp-paper` over `--tp-ground`; event cards `.tp-card` (`--tp-paper`, 1 px `--tp-line` border, `--tp-radius-lg`); sheet `--tp-glass` with `--tp-glass-blur` / `--tp-glass-saturate` and `--tp-shadow-float`.
- Dots (TFV2-0103): fixed `--tp-info` filled, flex `--tp-caution` ring, done `--tp-done` filled, habit `--tp-accent` ring. Size 8 px.
- Event edges (TFV2-0104, TFV2-0105): fixed solid `--tp-info` inline-start edge; flexible dashed `--tp-caution` edge.
- Times and dates as digits: `--tp-font-mono`, isolated LTR (`.tp-num`).
- Selected day: `--tp-accent-wash`; today marker and focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`.
- Muted adjacent-month days `--tp-ink-subtle`; counts `--tp-text-sm` `--tp-ink-muted`.
- Primary "Add event" `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Form error `--tp-danger`.
- Spacing `--tp-space-*`; touch `--tp-touch` (44 px).

### Interactions, keyboard and screen reader
- Choose a day: click or arrow keys in the grid; Home / End jump to month start / end (TFV2-0102). Updates `?date=` and fills the agenda.
- Previous / next month: `?month=YYYY-MM` (v3).
- Add event opens the sheet. Save calls the create function. The ticket names only `calendar_events.listInRange` (twice), `update` and `remove`; the create call is not named (see OPEN).
- Edit calls `calendar_events.update`; delete calls `calendar_events.remove` (soft, returns `undoUntilMs`); Undo calls `calendar_events.restore` (TFV2-0066).
- Each week and day item is a button with a focus ring; day items have `aria-label` = title + time (TFV2-0104, TFV2-0105).
- Dots are `aria-hidden`; the count words carry the meaning. Count is sr-only under 768, visible at 1280 (TFV2-0102).
- Form: End field gets `aria-invalid` and the error is announced. The sheet traps focus; Esc closes and focus returns to "Add event".
- Hebrew: full mirror. The grid flows right to left and weekday order mirrors. Times stay LTR.

### Motion
- Event add: the new item appears, ≤250 ms, `--tp-dur-slow` 240 ms with `--tp-ease-out`. Sheet open 240 ms, close `--tp-dur-exit` 160 ms ease-in. Toast rises 240 ms. Opacity and transform only.
- Grid, Dot, WeekColumns and DayTimeline have no motion. The now line does not animate.
- Reduced motion: all instant; skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar at the bottom. The month grid fills the width; counts are sr-only. The agenda sits below the grid (v3 flow 3). Week view scrolls sideways inside `.tp-week` only; the page never scrolls sideways. The sheet is a bottom sheet.
- **1280:** rail (`--tp-rail-w`) + paper. v3 uses `Split --aside`: grid on the start side, agenda beside it (agenda column up to `--tp-coach-w`). Counts visible. Week fits without scrolling. Split goes to one column under 1024.
- Playwright checks both widths in EN and HE (TFV2-0131 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0131 | Calendar screen | MVP | OPEN: week start |
| TFV2-0102 | MonthGrid | MVP | OPEN: week start |
| TFV2-0103 | Dot | MVP | |
| TFV2-0104 | WeekColumns | MVP | |
| TFV2-0105 | DayTimeline | MVP | |
| TFV2-0066 | Calendar events: `endsAtMs` + edit + soft delete (backend) | MVP | OPEN: which ticket adds `endsAtMs` |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN calendar-1: Does the week start on Sunday or Monday? v3 shows Monday. This sets the grid's first column. (TFV2-0131, TFV2-0102 OPEN; conflict #10)
- OPEN calendar-2: The `endsAtMs` column does not exist yet. Which ticket adds it? Without it the screen can't show or save an end time. (TFV2-0066 OPEN)
- OPEN calendar-3: Which backend function creates an event? The ticket lists `calendar_events.listInRange` twice and no create call; v3 says `events.create`. (TFV2-0131 MUTATES vs v3 header)
- OPEN calendar-4: v3 reads `events.listMonth` / `events.listDay`; the ticket reads `calendar_events.listInRange`. Confirm the design follows the ticket. (TFV2-0131 SPEC vs v3 header)
- OPEN calendar-5: The v3 form has an optional "Where" (place) field, but `calendar_events.update` only takes title and start time. Keep the place field? (v3 flow 6 vs TFV2-0066 SPEC)
- OPEN calendar-6: The ticket says "Add event" is the one primary. v3 makes it a secondary header button and "Save event" the primary inside the sheet. Which is primary on the page? (TFV2-0131 SPEC vs v3)
- OPEN calendar-7: The ticket asks for a month / week / day switch, but v3 shows only the month grid and agenda, and names no switch control or copy. What control and labels switch the views? (TFV2-0131 GOAL vs v3)
- OPEN calendar-8: Delete needs a confirm step. There is no confirm copy and no edit sheet in v3 ("later"). What does the confirm say? (TFV2-0131 TESTS; v3 "event-sheet (later)")
- OPEN calendar-9: Copy differs. Ticket error "Couldn't load the calendar." vs v3 "Couldn't load your calendar."; ticket form error "End can't be before start." vs v3 "The end time needs to be after the start time."; legend words "Fixed" / "Flexible" vs v3 "Fixed time" / "Flexible, can move" / "Already happened". The design follows the ticket; confirm. (TFV2-0131 SPEC vs v3)
- OPEN calendar-10: v3 has a whole-calendar empty state ("Your calendar is clear. Plenty of room."). The ticket names only "empty day". Keep both? (v3 vs TFV2-0131 SPEC)
- OPEN calendar-11: The legend has a "done" dot in v3, and Dot has a fourth kind, "habit". Which dot kinds does Calendar show? (TFV2-0103 SPEC vs v3 legend)
