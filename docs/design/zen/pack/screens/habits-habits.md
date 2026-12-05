# Habits — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/habits` | TFV2-0132 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/habits-habits.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/habits` (`apps/web/app/(tempo)/habits/page.tsx`, exists on integration; `components/habits/habits-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/habits.html`
**Built by:** TFV2-0132 (screen) · TFV2-0084 (superseded by TFV2-0049), TFV2-0097, TFV2-0111 (components) · TFV2-0068 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees each habit with its last 7 days and logs today with one tap, with no streak and no blame.

### Who sees it and when
- A signed-in person who opens Habits from the rail or More (PRD F-10).
- A habit untouched for 7 or more days shows the welcome-back state (TFV2-0132 SPEC).
- "Today" is the person's local calendar day (v3 flow 3; TFV2-0067 conflict #13).
- Opening a habit goes to Habit detail (`/habits/[id]`) (v3 actions).

### Components
- **PageHeader** (shared component): "Habits", subtitle, and the "Add habit" action.
- **Section** (v3): "Today · Monday 12 October", a count "1 of 5 logged today", and a line on what "today" means.
- **HabitBlock** (TFV2-0084, superseded by TFV2-0049): one card per habit. Name, when it usually happens, the "Log today" toggle (`role="switch"`, `aria-checked`), 7 day circles with sr text "logged" / "not logged", and a plain summary ("Logged on 4 of the last 7 days"). No streak counter.
- **ListRow** (TFV2-0097): named in the ticket STEPS ("ListRow/HabitBlock"). Which one the list uses is open.
- **Welcome-back notice** (v3 `Notice`): "Welcome back — start fresh?" with "Start fresh" and "Pause it".
- **Form** (TFV2-0111) in a sheet (v3 `MobileSheet`): add habit. Name, when (optional), how often (Most days / Weekdays / A few times a week).
- **UndoToast** (shared component): after a toggle, Undo.
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | One HabitBlock per habit, each with a Log today toggle and 7 day circles. | TFV2-0132 TESTS |
| loading | Skeleton rows (v3: 4), sr text "Loading your habits". | TFV2-0132 SPEC; v3 |
| empty | "No habits yet. You don't need one for a good day." + "Add habit". | TFV2-0132 SPEC + TESTS |
| error | "Couldn't load habits." + Retry. v3 adds "Your data is safe." | TFV2-0132 SPEC; v3 |
| offline | Banner "You're offline. Changes save when you're back." | TFV2-0123; v3 |
| success | Toggle on: today's circle fills, button reads "Logged today", summary updates, Undo toast. Tap again undoes. | TFV2-0132 TESTS; v3 flow 4 |
| disabled | n/a. No disabled control is named. | TFV2-0132 SPEC |
| welcome back | Habit untouched 7+ days: "Welcome back" in a kind tone. v3: "Welcome back — start fresh?" with Start fresh / Pause it. | TFV2-0132 SPEC + TESTS; v3 flow 5 |
| add form error | v3: name empty → "Write a few words first, then save." | v3 sheet |

### Visible strings (EN / HE)

### From the ticket (TFV2-0132) — these win where the v3 file differs
| EN | HE |
|---|---|
| Habits | הרגלים |
| No habits yet. You don't need one for a good day. | עוד אין הרגלים. לא צריך אף אחד כדי שיהיה יום טוב. |
| Welcome back | ברוך שובך |
| Log today | לתעד היום |
| Couldn't load habits. | לא הצלחנו לטעון את ההרגלים. |

### Full string table from `docs/design/v3/screens/web/habits.html` (the ticket cites it as the string source)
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
| `hb.title` | Habits | הרגלים |
| `hb.sub` | Small things you'd like to do most days. Log what happened. An empty circle is just an empty circle. | דברים קטנים שהיית רוצה לעשות ברוב הימים. רושמים מה שקרה. עיגול ריק הוא פשוט עיגול ריק. |
| `hb.new` | New habit | הרגל חדש |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `hb.date` | Monday 12 October | יום שני, 12 באוקטובר |
| `hb.of` | of | מתוך |
| `hb.loggedtoday` | logged today | נרשמו היום |
| `hb.localday` | Today follows your own clock. Anything you log before midnight counts for Monday. | ״היום״ הולך לפי השעון שלך. כל מה שתרשמי לפני חצות נחשב ליום שני. |
| `h.water` | Glass of water before coffee | כוס מים לפני הקפה |
| `when.morning` | Morning | בבוקר |
| `habit.logged` | Logged today | נרשם היום |
| `dow.tue` | Tue | ג׳ |
| `habit.dayDone` | logged | נרשם |
| `dow.wed` | Wed | ד׳ |
| `habit.dayOpen` | not logged | לא נרשם |
| `dow.thu` | Thu | ה׳ |
| `dow.fri` | Fri | ו׳ |
| `dow.sat` | Sat | ש׳ |
| `dow.sun` | Sun | א׳ |
| `dow.mon` | Mon | ב׳ |
| `hb.sum1` | Logged on | נרשם ב־ |
| `hb.sum2` | of the last 7 days | מתוך 7 הימים האחרונים |
| `h.meds` | Take my meds | לקחת את התרופות |
| `when.breakfast` | With breakfast | עם ארוחת הבוקר |
| `habit.log` | Log today | לרשום להיום |
| `h.walk` | Walk 10 minutes | הליכה של 10 דקות |
| `when.lunch` | After lunch | אחרי ארוחת הצהריים |
| `h.read` | Read 10 pages | לקרוא 10 עמודים |
| `when.bed` | Before bed | לפני השינה |
| `hb.fresh.t` | Welcome back — start fresh? | ברוכה השבה — מתחילים מחדש? |
| `hb.fresh.b` | Stretching hasn't come up for a little while. That happens. Start fresh from today, or pause it until you want it. | המתיחות לא עלו כבר זמן מה. זה קורה. אפשר להתחיל מחדש מהיום, או להשהות עד שתרצי. |
| `hb.fresh.start` | Start fresh | להתחיל מחדש |
| `hb.fresh.pause` | Pause it | להשהות |
| `h.stretch` | Stretch for 5 minutes | מתיחות של 5 דקות |
| `when.evening` | Evening | בערב |
| `hb.empty.t` | No habits yet. You don't need any to have a good day. | עוד אין הרגלים. לא צריך אף אחד כדי שיהיה יום טוב. |
| `hb.empty.b` | If there's one small thing you'd like to do most days, add it here. One is plenty to start. | אם יש דבר קטן אחד שהיית רוצה לעשות ברוב הימים, אפשר להוסיף אותו כאן. אחד זה מספיק להתחלה. |
| `hb.loading` | Loading your habits | טוען את ההרגלים שלך |
| `hb.error` | Couldn't load your habits. | לא הצלחנו לטעון את ההרגלים. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `nh.name` | What would you like to do? | מה היית רוצה לעשות? |
| `nh.help` | Keep it small enough to do on a tired day. | כדאי שיהיה קטן מספיק כדי לעשות גם ביום עייף. |
| `nh.err` | Write a few words first, then save. | כדאי לכתוב כמה מילים קודם, ואז לשמור. |
| `nh.when` | When, usually | מתי, בדרך כלל |
| `nh.opt` | optional | לא חובה |
| `nh.rhythm` | How often feels right? | כל כמה זמן מרגיש נכון? |
| `rh.most` | Most days | ברוב הימים |
| `rh.weekdays` | Weekdays | בימי חול |
| `rh.few` | A few times a week | כמה פעמים בשבוע |
| `nh.save` | Save habit | שמירת ההרגל |
| `nh.cancel` | Cancel | ביטול |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `hb.coach` | Walking seems to happen more on days you have lunch out. Want me to suggest a smaller version for busy days, like a walk to the corner and back? | נראה שההליכה קורית יותר בימים שאת אוכלת צהריים בחוץ. רוצה שאציע גרסה קטנה יותר לימים עמוסים, כמו הליכה עד הפינה וחזרה? |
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
| `hb.last7 [aria-label]` | Last 7 days | 7 הימים האחרונים |
| `sheet.close [aria-label]` | Close | סגירה |
| `nh.name.ph [placeholder]` | Drink a glass of water | לשתות כוס מים |
| `nh.when.ph [placeholder]` | After breakfast | אחרי ארוחת הבוקר |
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
| `hb.fresh.done` | Fresh start from today. The older days are tucked away, nothing is lost. | התחלה חדשה מהיום. הימים הקודמים נשמרו בצד, שום דבר לא אבד. |
| `hb.fresh.paused` | Paused. It'll wait here quietly until you want it. | מושהה. זה יחכה כאן בשקט עד שתרצי. |
| `hb.added` | Habit added | ההרגל נוסף |
| `hb.justnow` | Starts today | מתחיל היום |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- HabitBlock is a surface: `--tp-paper`, `--tp-shadow-card`, radius `--tp-radius-xl`, padding `--tp-space-8` (v3 `.tp-surface`). Rows ≥56 px, radius `--tp-radius-sm` (TFV2-0097).
- Logged day: filled circle `--tp-done` with a tick (TFV2-0084). Not logged: empty ring (no colour named in the tickets).
- Primary "Add habit" `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Log toggle secondary.
- Welcome-back notice in the info tone: `--tp-info-wash`, `--tp-info` (v3 `tone: 'info'`).
- Form width up to `--tp-measure` (TFV2-0111). Sheet `--tp-glass`, `--tp-shadow-float`.
- Day labels and counts as digits `.tp-num`. Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Log today: optimistic toggle. TFV2-0049 calls `habitCheckIns.check({ habitId, localDate, source: "habits" })`; TFV2-0084 adds `habitCheckIns.undo` for the second tap. The screen ticket says `habits.log` / `habits.completeToday`. See OPEN.
- The toggle is a `<button role="switch" aria-checked>`. Each day circle has sr text with the date and "logged" / "not logged".
- The summary line is a live region (v3 `role="status"`), so the new count is heard.
- Add habit opens the sheet; Enter submits (TFV2-0111). Esc closes; focus returns to "Add habit".
- Opening a habit name goes to `/habits/[id]`.
- Never show a streak counter or call a missed day a failure (TFV2-0132 DO_NOT).
- Hebrew: full mirror. Day circles flow from inline-start. Dates as digits stay LTR.

### Motion
- Toggle: today's dot fills, opacity, ≤250 ms (`--tp-dur-slow` 240 ms, `--tp-ease-out`).
- Sheet open 240 ms, close 160 ms ease-in. Toast rises 240 ms. Button press 120 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Each HabitBlock is full width. Day circles and labels fit in one row. The sheet is a bottom sheet.
- **1280:** rail + centred paper. HabitBlock renders as a card (TFV2-0084). The sheet floats as glass.
- Playwright: toggle → undo, empty, welcome back, at 390 and 1280, EN and HE (TFV2-0132 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0132 | Habits screen | MVP | |
| TFV2-0084 | HabitBlock | MVP | Superseded by TFV2-0049 |
| TFV2-0049 | HabitBlock (replacement) | MVP | Named in TFV2-0084's title |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0111 | Form | MVP | |
| TFV2-0068 | Habits detail grid + summary + cache (backend) | MVP | OPEN: week start |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN habits-1: Which backend call logs a habit? The ticket says `habits.log` (SPEC) and `habits.completeToday` (MUTATES); HabitBlock says `habitCheckIns.check` / `habitCheckIns.undo`. Which one does the screen use? (TFV2-0132 vs TFV2-0049, TFV2-0084)
- OPEN habits-2: TFV2-0084 is superseded by TFV2-0049, and their Hebrew differs: "לתעד היום" / "תועד היום" (TFV2-0084, and this screen ticket) vs "לרשום להיום" / "נרשם היום" (TFV2-0049, and the v3 file). Which Hebrew is right? (TFV2-0132 SPEC vs TFV2-0049)
- OPEN habits-3: `habits.list` is not defined in any dependency ticket. TFV2-0068 only gives `listDays` and `summary`. Which ticket builds `habits.list`? (TFV2-0132 SPEC vs TFV2-0068)
- OPEN habits-4: Add habit has no backend function in the tickets (v3 says `habits.create`). Which ticket builds it? (TFV2-0132 SPEC vs v3)
- OPEN habits-5: v3's welcome-back notice offers "Start fresh" (`habits.startFresh`) and "Pause it" (`habits.pause`). Neither action nor backend is in the tickets. Keep them? (v3 flow 5 vs TFV2-0132 SPEC)
- OPEN habits-6: Copy differs. Ticket "Add habit" vs v3 "New habit"; ticket empty "You don't need one for a good day." vs v3 "You don't need any to have a good day."; ticket error "Couldn't load habits." vs v3 "Couldn't load your habits."; ticket "Welcome back" vs v3 "Welcome back — start fresh?". The design follows the ticket; confirm. (TFV2-0132 SPEC vs v3)
- OPEN habits-7: The ticket STEPS say "ListRow/HabitBlock". Is each habit a HabitBlock card, a ListRow, or a ListRow inside a card? (TFV2-0132 STEPS)
- OPEN habits-8: The ticket makes "Add habit" the one primary. v3 draws it as a secondary header button, with "Save habit" as the primary inside the sheet. Which is primary on the page? (TFV2-0132 SPEC vs v3)
- OPEN habits-9: The add-habit form copy (name label, help, "When, usually", "How often feels right?", the three rhythms, "Save habit") comes only from v3. Confirm it, and confirm the rhythm choices are wanted. (v3 sheet; not in TFV2-0132)
