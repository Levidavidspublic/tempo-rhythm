# Habit detail — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/habits/[id]` | TFV2-0133 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- No streak counters that can "break". A habit shows the days done as small dots with a word, never a loss state (RULES R5).
- A routine runs step by step: one step per view, with a 240 ms slide.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/habits-habit-detail.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/habits/[id]` (`apps/web/app/(tempo)/habits/[id]/page.tsx`, exists on integration; `components/habit-detail/habit-detail-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/habit-detail.html`
**Built by:** TFV2-0133 (screen) · TFV2-0084 (superseded by TFV2-0049) (component) · TFV2-0067, TFV2-0068, TFV2-0077 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees one habit over the last 6 weeks, logs or un-logs a day, and sets a reminder in their own words.

### Who sees it and when
- A signed-in person who opens a habit from Habits (APP-FLOW §5 item 4; v3 "open a habit").
- A back link "All habits" returns to `/habits` (v3).

### Components
- **PageHeader** (shared component): the habit's name as the title; under it, when it usually happens and its rhythm (v3 flow 1).
- **HabitBlock** (TFV2-0084, superseded by TFV2-0049), in the 42-day form (v3): "Last 6 weeks", "Today is Mon 12 Oct", a "Log today" button, and a 6-row grid, one row per week, with a weekday header. Logged = filled circle with a tick; not logged = empty ring; days after today blank.
- **Summary line** (v3 `ChartSummary`, `role="status"`): one plain sentence, e.g. "You walked on 19 of the last 36 days." No streak, best run or percentage.
- **Reminder block** (v3 `NagBlock`): title "Your reminder" (ticket) / "Reminder, in your own words" (v3), the time, the phrase exactly as written, and "Change the words".
- **Reminder sheet** (v3 `MobileSheet` + `Form`): "What should it say?", "When should it ask?", "Save reminder", "Cancel".
- **Start fresh / Pause** (v3 `Section`): quiet secondary choices at the bottom.
- **UndoToast** (shared component): Undo after a reminder change (v3).
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Name, 42-day grid, summary, reminder, Start fresh / Pause. | TFV2-0133 SPEC + TESTS; v3 |
| loading | Skeleton, sr text "Loading this habit". | TFV2-0133 SPEC; v3 |
| empty | No check-ins yet: "No check-ins yet. Every habit starts this way." No streak number. | TFV2-0133 SPEC + TESTS |
| error | "Couldn't load the habit." + Retry. v3 adds "Your data is safe." | TFV2-0133 SPEC; v3 |
| offline | Banner "You're offline. Changes save when you're back." | TFV2-0123; v3 |
| success | Log today: today's ring fills at once. Tap again un-logs. Reminder save: Undo toast. | TFV2-0133 TESTS; v3 flow 2 |
| disabled | n/a. No disabled control is named. | TFV2-0133 SPEC |
| paused | Habit is paused. v3 copy: "Paused. No reminders and no counting until you turn it back on." | TFV2-0133 SPEC + TESTS; v3 |
| reminder form error | v3: empty phrase → "Write a few words, so the reminder has something to say." Backend also rejects emoji (`emoji_rejected`) and empty text (`empty_phrase`). | v3 sheet; TFV2-0077 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0133) — these win where the v3 file differs
| EN | HE |
|---|---|
| No check-ins yet. Every habit starts this way. | עוד לא נרשם כלום. ככה כל הרגל מתחיל. |
| Your reminder | התזכורת שלך |
| Couldn't load the habit. | לא הצלחנו לטעון את ההרגל. |

### Full string table from `docs/design/v3/screens/web/habit-detail.html` (the ticket cites it as the string source)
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
| `h.walk` | Walk 10 minutes | הליכה של 10 דקות |
| `hd.back` | All habits | כל ההרגלים |
| `hd.sub` | After lunch, most days. | אחרי ארוחת הצהריים, ברוב הימים. |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `hd.grid` | Last 6 weeks | 6 השבועות האחרונים |
| `hd.today` | Today is | היום: |
| `hd.date` | Mon 12 Oct | יום ב׳, 12 באוק׳ |
| `habit.log` | Log today | לרשום להיום |
| `dow.mon` | Mon | ב׳ |
| `dow.tue` | Tue | ג׳ |
| `dow.wed` | Wed | ד׳ |
| `dow.thu` | Thu | ה׳ |
| `dow.fri` | Fri | ו׳ |
| `dow.sat` | Sat | ש׳ |
| `dow.sun` | Sun | א׳ |
| `mon.sep` | Sep | בספט׳ |
| `mon.oct` | Oct | באוק׳ |
| `hd.sum1` | You walked on | הלכת ב־ |
| `hd.sum2` | of the last 36 days. | מתוך 36 הימים האחרונים. |
| `hd.sum3` | Thursdays seem easiest. Today is still open. | נראה שימי חמישי הכי קלים. היום עוד פתוח. |
| `hd.nag` | Reminder, in your own words | תזכורת, במילים שלך |
| `hd.nag.at` | Asks at | שואלת ב־ |
| `nag.walk` | Shoes on. Ten minutes. Then you can sit again. | נעליים. עשר דקות. אחר כך אפשר לשבת שוב. |
| `hd.nag.meta` | Your words, exactly as you wrote them. Tempo never rewrites them. | המילים שלך, בדיוק כמו שכתבת אותן. Tempo אף פעם לא משנה אותן. |
| `hd.nag.edit` | Change the words | לשנות את המילים |
| `hd.more` | If it isn't fitting right now | אם זה לא מתאים כרגע |
| `hd.more.b` | Habits change with your weeks. Both of these keep everything you've logged. | הרגלים משתנים עם השבועות. שתי האפשרויות שומרות את כל מה שרשמת. |
| `hb.fresh.start` | Start fresh | להתחיל מחדש |
| `hd.pause` | Pause this habit | להשהות את ההרגל |
| `hd.empty.t` | Nothing logged yet. That's how every habit starts. | עוד לא נרשם כלום. ככה כל הרגל מתחיל. |
| `hd.empty.b` | When you do it, come back and log it. The circles fill in as you go. | כשתעשי את זה, אפשר לחזור ולרשום. העיגולים מתמלאים תוך כדי. |
| `hd.loading` | Loading this habit | טוען את ההרגל |
| `hd.error` | Couldn't load this habit. | לא הצלחנו לטעון את ההרגל. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `ns.title` | Your reminder | התזכורת שלך |
| `ns.phrase` | What should it say? | מה היא צריכה להגיד? |
| `ns.help` | Write it the way you'd say it to a friend. It shows exactly like this. | כדאי לכתוב כמו שהיית אומרת לחברה. זה יופיע בדיוק ככה. |
| `ns.err` | Write a few words, so the reminder has something to say. | כדאי לכתוב כמה מילים, כדי שלתזכורת יהיה מה להגיד. |
| `ns.time` | When should it ask? | מתי לשאול? |
| `ns.save` | Save reminder | שמירת התזכורת |
| `ns.cancel` | Cancel | ביטול |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `hd.coach` | Thursdays work well for this one. Want to keep 13:30 on busy days, or move the reminder to after your last meeting? | ימי חמישי עובדים טוב להרגל הזה. רוצה להשאיר את 13:30 גם בימים עמוסים, או להעביר את התזכורת לאחרי הפגישה האחרונה? |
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
| `wk.sep7 [aria-label]` | Week of 7 September | השבוע של 7 בספטמבר |
| `wk.sep14 [aria-label]` | Week of 14 September | השבוע של 14 בספטמבר |
| `wk.sep21 [aria-label]` | Week of 21 September | השבוע של 21 בספטמבר |
| `wk.sep28 [aria-label]` | Week of 28 September | השבוע של 28 בספטמבר |
| `wk.oct5 [aria-label]` | Week of 5 October | השבוע של 5 באוקטובר |
| `wk.this [aria-label]` | This week | השבוע הזה |
| `sheet.close [aria-label]` | Close | סגירה |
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
| `habit.logged` | Logged today | נרשם היום |
| `habit.dayDone` | logged | נרשם |
| `habit.dayOpen` | not logged | לא נרשם |
| `hd.sum3.done` | Thursdays seem easiest. Today is logged. | נראה שימי חמישי הכי קלים. היום נרשם. |
| `hd.fresh.done` | Fresh start from today. Your older days are still here if you want them. | התחלה חדשה מהיום. הימים הקודמים עדיין כאן אם תרצי בהם. |
| `hd.paused` | Paused. No reminders and no counting until you turn it back on. | מושהה. אין תזכורות ואין ספירה עד שתפעילי אותו שוב. |
| `ns.saved` | Reminder saved in your words | התזכורת נשמרה במילים שלך |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Grid circles: logged `--tp-done` filled with a tick (TFV2-0084). Not logged: empty ring; future days blank.
- HabitBlock surface: `--tp-paper`, `--tp-shadow-card`, radius `--tp-radius-xl`, padding `--tp-space-8` (v3 `.tp-surface`).
- "Log today" is the one primary: `--tp-accent` / `--tp-on-accent` (v3 flow 2). Start fresh secondary, Pause ghost.
- Reminder time as `.tp-num` / `--tp-font-mono`. The phrase is user text (`dir="auto"`).
- Sheet `--tp-glass`, `--tp-shadow-float`. Form error `--tp-danger`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Log / undo by day: `habitCheckIns.check` and `habitCheckIns.undo` with the caller's `localDate` (TFV2-0067). Optimistic.
- Grid data: `habits.listDays` (exactly 42 days) and `habits.summary` (TFV2-0068). Name: `habits.get` (TFV2-0133 SPEC).
- Reminder: `nags.getForHabit` (TFV2-0133 SPEC). TFV2-0077 gives `create`, `addPhrase`, `decidePhrase`, `setEnabled`, `remove`. A reminder turns on only with an accepted phrase. Tempo never rewrites the phrase.
- Each circle has hidden text with the full date and "logged" / "not logged".
- The summary is a live region; the new sentence is heard after a log.
- Sheet traps focus; Esc closes and focus returns to "Change the words".
- Never show a streak counter or ring a missed day as failure (TFV2-0133 DO_NOT).
- Hebrew: full mirror; the day grid flows right to left. Dates and times stay LTR.

### Motion
- Dot fill: opacity, ≤250 ms (`--tp-dur-slow` 240 ms, `--tp-ease-out`).
- Sheet 240 ms in, 160 ms out (ease-in). Toast 240 ms. Button press 120 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. The 7-column grid fits the width with each target ≥24 px. Sections stack. The sheet is a bottom sheet.
- **1280:** rail + centred paper. Same single column, wider grid.
- Playwright: log → undo, empty, paused, at 390 and 1280, EN and HE (TFV2-0133 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0133 | Habit detail screen | MVP | OPEN: week start |
| TFV2-0084 | HabitBlock | MVP | Superseded by TFV2-0049 |
| TFV2-0067 | Habit check-ins by local day + Undo (backend) | MVP | OPEN: time zone; date limits |
| TFV2-0068 | 6-week grid + summary (backend) | MVP | OPEN: week start |
| TFV2-0077 | Nags + nag phrase (backend) | MVP | OPEN: delivery channel |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN habit-detail-1: Does the week start on Sunday or Monday? v3 shows Monday first. (TFV2-0133, TFV2-0068 OPEN; conflict #10)
- OPEN habit-detail-2: Where does the user's time zone come from for "today"? (TFV2-0067 OPEN; conflict #13)
- OPEN habit-detail-3: Can a person log a future day, or a day more than 7 days back, from the grid? The backend has no limit today. (TFV2-0067 OPEN)
- OPEN habit-detail-4: Where is a reminder delivered beyond in-app? (TFV2-0077 OPEN; conflict #11)
- OPEN habit-detail-5: `nags.getForHabit` and v3's `nags.upsert({ habitId, phrase, time })` are not in TFV2-0077, which has no habit link and no time field. Which ticket adds them? (TFV2-0133 SPEC, v3 vs TFV2-0077)
- OPEN habit-detail-6: `habits.get` is not defined in any dependency ticket. Which ticket builds it, and does it return the paused flag? (TFV2-0133 SPEC vs TFV2-0068)
- OPEN habit-detail-7: The summary shape differs. TFV2-0068 returns `totalLogged`, `daysThisWeek`, `lastLoggedAt`; v3 shows "19 of 36 days" and "Thursdays seem easiest", which need open days and an easiest weekday. Which sentence does the screen show? (TFV2-0068 SPEC vs v3 flow 4)
- OPEN habit-detail-8: The ticket lists "edit" as an action, but v3 has no edit control or copy. What does edit change, and where is it? (TFV2-0133 SPEC)
- OPEN habit-detail-9: Start fresh (`habits.startFresh`) and Pause (`habits.pause`) are in v3 but no backend ticket builds them. How does a habit become paused, and how is it resumed? There is no resume copy. (v3 vs TFV2-0133, TFV2-0068)
- OPEN habit-detail-10: Copy differs. Ticket empty "No check-ins yet. Every habit starts this way." vs v3 "Nothing logged yet. That's how every habit starts."; ticket error "Couldn't load the habit." vs v3 "Couldn't load this habit."; ticket nag title "Your reminder" vs v3 section "Reminder, in your own words". The design follows the ticket; confirm. (TFV2-0133 SPEC vs v3)
- OPEN habit-detail-11: TFV2-0077 lets the coach propose "derived" phrases that the person accepts or rejects. Does this screen show proposed phrases, and with what copy? (TFV2-0077 SPEC)
