# Habits — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/habits.tsx` | TFV2-0329 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The same tokens via NativeWind (names match `tokens.json`). A 390 px frame, the mobile tab bar, and a floating capture button (44 px+).
- The mobile top bar carries the logo and the mascot status (28 px + word). Sheets are glass with a solid fallback and slide up in 240 ms.
- In-app motion rules apply (≤ 250 ms). Onboarding may use marketing scenes.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-habits.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/habits.tsx` (exists on integration; reuses `apps/mobile/lib/v3/habits.ts`, exists) · **Layout:** mobile shell, stack screen with back (v3 `MobileTabs`, tab bar shows More as current) · **v3 file:** `docs/design/v3/screens/mobile/habits.html`
**Built by:** TFV2-0329 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · no backend ticket in the pack

### Purpose
A person sees their habits and logs today's check-ins.

### Who sees it and when
- Anyone signed in who opens Habits from More (v3 flow 1). How it is reached if More goes is OPEN (mobile-habits-2).
- A gap is never shown as a failure (v3 flow 4).

### Components
- **MobileTopBar** (v3): Back, title "Habits", avatar link to Settings.
- **PageHeader** (v3): "Habits", a line with the date and how many are logged today in words, and a line saying any logged day counts.
- **Habit cards** (TFV2-0329 GOAL; v3 HabitBlock): name, when it usually happens, a "Log today" / "Logged today" toggle, and the last 7 days.
- **Last 7 days** (v3): each day has a short label (Tue 6 … Mon 12). Logged = filled circle with a tick; not logged = empty ring. Today's dot carries `data-logged` when logged (TFV2-0329 SPEC).
- **Welcome-back notice** (v3): for a habit with no logs for 7+ days: "Welcome back — start fresh?" with "Start fresh" and "Pause it".
- **"New habit"** button and **New habit sheet** (v3 MobileSheet): "What's the habit?" with help, "When does it usually happen?" select, "Add habit".
- **UndoToast** (v3): after Pause, 5:00, Undo.
- **StateLoading**, **StateEmpty**, **StateError**, **StateOffline** (TFV2-0329 SPEC; v3).
- **TabBar** (TFV2-0319).

### States
| State | What shows | Source |
|---|---|---|
| default | Habit cards with today's check-in and the last 7 days. | TFV2-0329 GOAL; v3 flow 2–3 |
| loading | Skeleton rows; screen reader hears "Loading your habits" (v3). | TFV2-0329 SPEC; v3 flow 7 |
| empty | "No habits yet." v3 adds a body and "New habit". | TFV2-0329 SPEC + TESTS; v3 flow 7 |
| error | "Couldn't load your habits. Your data is safe." and Retry. | TFV2-0329 SPEC |
| offline | Banner "You're offline." Logging still works and saves later (v3). | TFV2-0329 SPEC + TESTS; v3 flow 7 |
| success | Logging today fills today's dot (`data-logged`); the button reads "Logged today". | TFV2-0329 SPEC + TESTS; v3 |
| disabled | n/a in the ticket. v3 sheet shows a field error if the name is empty ("Write a few words for the habit."). | v3 |
| welcome back | Notice with "Start fresh" and "Pause it". Both are fine choices. | v3 flow 5 |
| paused / undo | After "Pause it": toast (v3 example "Stretching is paused") with Undo for 5 minutes. | v3 actions |

### Visible strings (EN / HE)

### From the ticket (TFV2-0329) — these win where the v3 file differs
| EN | HE |
|---|---|
| Habits | הרגלים |
| No habits yet. | אין הרגלים עדיין. |
| Couldn't load your habits. Your data is safe. | לא הצלחנו לטעון את ההרגלים שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/habits.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Habits | הרגלים |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `page.title` | Habits | הרגלים |
| `page.date` | Monday 12 October | יום שני, 12 באוקטובר |
| `page.of` | of | מתוך |
| `page.logged` | logged today | נרשמו היום |
| `page.note` | Small things, done some days. Any day you log counts, and a day you don't is just a day. | דברים קטנים, בחלק מהימים. כל יום שרשמת נחשב, ויום שלא רשמת הוא פשוט יום. |
| `load.label` | Loading your habits | טוענים את ההרגלים שלך |
| `err.title` | Couldn't load your habits. | לא הצלחנו לטעון את ההרגלים שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | No habits yet. You don't need any to have a good day. | עוד אין הרגלים. לא צריך אותם כדי שיהיה לך יום טוב. |
| `empty.body` | If there's one small thing you'd like to do most days, add it here. One is plenty to start. | אם יש דבר קטן אחד שהיית רוצה לעשות ברוב הימים, הוסיפי אותו כאן. אחד זה מספיק בשביל להתחיל. |
| `hb.new` | New habit | הרגל חדש |
| `hb.title` | Your habits | ההרגלים שלך |
| `hb.count` | habits | הרגלים |
| `h.water` | Glass of water before coffee | כוס מים לפני הקפה |
| `when.morning` | Morning | בבוקר |
| `habit.logged` | Logged today | נרשם להיום |
| `dow.tue` | Tue | ג׳ |
| `habit.dayDone` | logged | נרשם |
| `dow.wed` | Wed | ד׳ |
| `habit.dayOpen` | not logged | לא נרשם |
| `dow.thu` | Thu | ה׳ |
| `dow.fri` | Fri | ו׳ |
| `dow.sat` | Sat | ש׳ |
| `dow.sun` | Sun | א׳ |
| `dow.mon` | Mon | ב׳ |
| `h.meds` | Take my meds | לקחת את התרופות |
| `when.breakfast` | With breakfast | עם ארוחת הבוקר |
| `habit.log` | Log today | לרשום להיום |
| `h.read` | Read 10 pages | לקרוא 10 עמודים |
| `when.bed` | Before bed | לפני השינה |
| `fresh.title` | Welcome back — start fresh? | ברוכה השבה. להתחיל מחדש? |
| `fresh.body` | Stretching hasn't come up for a little while. That happens. Start fresh from today, or pause it until you want it. | המתיחות לא עלו כבר זמן מה. זה קורה. אפשר להתחיל מחדש מהיום, או להשהות עד שתרצי. |
| `fresh.start` | Start fresh | להתחיל מחדש |
| `fresh.pause` | Pause it | להשהות |
| `h.stretch` | Stretch for 5 minutes | מתיחות של 5 דקות |
| `when.evening` | Evening | בערב |
| `new.title` | New habit | הרגל חדש |
| `new.name` | What's the habit? | מה ההרגל? |
| `new.help` | Keep it small. Small is easier to come back to. | כדאי לשמור על זה קטן. לדבר קטן קל יותר לחזור. |
| `new.err` | Write a few words for the habit. | כתבי כמה מילים על ההרגל. |
| `new.when` | When does it usually happen? | מתי זה קורה בדרך כלל? |
| `when.any` | Any time | בכל שעה |
| `when.afternoon` | Afternoon | אחר הצהריים |
| `new.add` | Add habit | הוספת הרגל |
| `tab.today` | Today | היום |
| `tab.tasks` | Tasks | משימות |
| `tab.coach` | Coach | מאמן |
| `tab.notes` | Notes | פתקים |
| `tab.more` | More | עוד |
| `more.title` | More | עוד |
| `more.journal` | Journal | יומן |
| `more.habits` | Habits | הרגלים |
| `more.calendar` | Calendar | לוח שנה |
| `more.routines` | Routines | שגרות |
| `more.templates` | Templates | תבניות |
| `more.settings` | Settings | הגדרות |
| `top.back [aria-label]` | Back | חזרה |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `hb.last7 [aria-label]` | Last 7 days | 7 הימים האחרונים |
| `more.close [aria-label]` | Close | סגירה |
| `new.ph [placeholder]` | Drink a glass of water | לשתות כוס מים |
| `tab.label [aria-label]` | Main | ראשי |
| `fresh.started` | Fresh start from today. Nothing to catch up on. | התחלה חדשה מהיום. אין מה להשלים. |
| `fresh.paused` | Stretching is paused | המתיחות הושהו |
| `fresh.pausedSub` | You can undo for | אפשר לבטל עוד |
| `fresh.resumed` | Stretching is back on your list. | המתיחות חזרו לרשימה שלך. |
| `new.added` | Habit added | ההרגל נוסף |
| `new.addedSub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; cards `--tp-paper`, `--tp-line-card`, `--tp-shadow-card`, `--tp-radius-lg`.
- Logged dot: `--tp-done` fill with a tick; not-logged ring `--tp-line-strong`. Shape and tick carry the meaning, not colour alone.
- "Log today" toggle: pressed on `--tp-done-wash`; unpressed outline `--tp-line-control`.
- Welcome-back notice `--tp-info` on `--tp-info-wash` (v3 tone info).
- Day labels and counts `--tp-font-mono` via `tp-num` (TFV2-0329 SPEC).
- Sheet and toast glass (`--tp-glass` …; fallback `--tp-glass-solid`); scrim `--tp-scrim`. "Add habit" `--tp-accent`.
- Offline banner `--tp-caution` on `--tp-caution-wash`. Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Log today / tap again to unlog: optimistic. The ticket names no function. Existing `habits.tsx` uses `api.habitCheckIns.check` and `api.habitCheckIns.undo`; v3 names `habits.log` and `habits.unlog` (OPEN mobile-habits-4).
- List: existing code uses `api.habits.list`, `habitCheckIns.listForDate`, `habitCheckIns.listForHabit`.
- New habit: existing `api.habits.create`; v3 `habits.create({ name, when })`.
- Start fresh, Pause, Resume: v3 `habits.startFresh`, `habits.pause`, `habits.resume`; none exist in `convex/habits.ts`.
- Screen reader: "Log today" is a toggle with `aria-pressed`. The 7 days are a group "Last 7 days"; each day is read as "<day> logged" or "<day> not logged". The notice is `role="status"`. The sheet is a dialog with focus trap; focus returns to "New habit".
- RTL: the 7-day row flows from inline-start; digits LTR (TFV2-0329 SPEC).

### Motion
- Today's dot fills with the check pop, 180 ms. Toast rises 240 ms, exits 160 ms. Sheet 240 ms. Press 120 ms. Max 250 ms; transform and opacity only.
- Reduced motion: all instant; skeletons still.

### Layout at 390 px and 1280 px
- **390:** mobile frame like Today. Header lines, then one card per habit (name and time on top, Log button, 7-day row that fits 390 without scrolling), then "New habit". Sheet from the bottom, max 88% high. Room for the tab bar. No sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-habits-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0329 | Mobile screen: Habits | Gen 1 | streak conflict (OPEN mobile-habits-1) |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | no More tab (OPEN mobile-habits-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | "Habits" / `הרגלים` |

### OPEN
- OPEN mobile-habits-1: The ticket says "Streak counts LTR `tp-num`"; v3 says there is no streak counter anywhere and a gap is never a failure. Is there a streak count on this screen? (TFV2-0329 SPEC vs v3 flow 4)
- OPEN mobile-habits-2: v3 reaches Habits from the More sheet. TFV2-0319 has four tabs and no More. How does a person reach Habits? (TFV2-0319 vs v3 flow 1)
- OPEN mobile-habits-3: What should this native screen show at 1280 px? (TFV2-0329 TESTS vs TFV2-0319)
- OPEN mobile-habits-4: v3 names `habits.log`, `unlog`, `startFresh`, `pause`, `resume`; only `habits.list` and `habits.create` exist, and check-ins live in `habitCheckIns.*`. Is welcome-back / pause in scope without a backend for it? (v3 header vs `convex/`)
- OPEN mobile-habits-5: Are the welcome-back notice and the New habit sheet in scope? The ticket names only the list and today's check-ins. (TFV2-0329 GOAL vs v3 flow 5–6)
- OPEN mobile-habits-6: Offline copy: ticket "You're offline." vs v3 "You're offline. Changes save when you're back." Empty: ticket "No habits yet." vs v3 "No habits yet. You don't need any to have a good day." + body. The ticket wins; keep the v3 extras? (TFV2-0329 SPEC vs v3)
- OPEN mobile-habits-7: No Hebrew for the v3-only copy: header lines, "Log today" / "Logged today", "Last 7 days", "logged" / "not logged", day labels, the welcome-back notice and its buttons, "New habit", the sheet fields, help, error, time-of-day options, "Add habit", the pause toast, the loading label. Please supply. (v3; TFV2-0329 SPEC)
- OPEN mobile-habits-8: The screen uses the top bar (TFV2-0318) and MobileSheet (TFV2-0320), but Depends lists only TFV2-0319 and TFV2-0321. Add them? (TFV2-0329 DEPENDS; tickets.json)
