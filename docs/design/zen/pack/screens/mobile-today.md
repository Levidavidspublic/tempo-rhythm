# Today — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status+overwhelm | yes | no | `mobile: (tempo)/(tabs)/today.tsx` | TFV2-0322 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The same tokens via NativeWind (names match `tokens.json`). A 390 px frame, the mobile tab bar, and a floating capture button (44 px+).
- The mobile top bar carries the logo and the mascot status (28 px + word). Sheets are glass with a solid fallback and slide up in 240 ms.
- In-app motion rules apply (≤ 250 ms). Onboarding may use marketing scenes.

**Screen-specific:**

- Same as `today-today`: the mascot status, overwhelm mode with a still wave band, and at most 4 big things.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] In-app motion ≤ 250 ms, transform and opacity only; the mascot never swings here.
- [ ] No watercolour behind content on this screen.
- [ ] The wave appears only in its allowed place on this screen.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-today.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/(tabs)/today.tsx` (exists on integration; reuses `apps/mobile/lib/v3/daily-page.ts`, exists) · **Layout:** mobile shell, tab screen (v3 `MobileTabs`) · **v3 file:** `docs/design/v3/screens/mobile/today.html`
**Built by:** TFV2-0322 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · TaskRow, StateLoading, StateError (shared components) · no backend ticket in the pack

### Purpose
The phone's home tab: a greeting, the day's tasks and a button to capture a thought.

### Who sees it and when
- Anyone signed in who opens the app. The app opens on the Today tab (v3 flow 1).
- It reads today's page for the phone's local date (v3 flow 1).
- Reached again from the Today tab in the tab bar (TFV2-0319).

### Components
- **MobileTopBar** (v3 file; components.md §2.17): glass bar with the title "Today", a Search button and the avatar link to Settings.
- **Greeting** (TFV2-0322 SPEC): serif line, `--tp-text-2xl`. v3 shows "Good morning, Maya" and the date under it.
- **TaskRow** list (TFV2-0322 SPEC, shared component; `apps/mobile/components/v3/TaskRow.tsx` exists): one row per task with a check box, title and a short meta line (minutes, due time, project).
- **Floating capture button "+"** (TFV2-0322 SPEC; v3 `CaptureButton`): glass, above the tab bar. Opens Capture.
- **StateLoading** (shared component): skeleton rows.
- **StateEmpty** (v3 `StateEmpty`): empty copy and a next step.
- **StateError** (shared component): error copy and Retry.
- **StateOffline** banner (v3 `StateOffline`).
- **UndoToast** (v3 flow 6): after a tick, 5 minutes.
- **TabBar** (TFV2-0319): glass bar at the bottom, Today is current.
- **v3 only, scope OPEN:** NextUpCard ("Next up", "Start 25 minutes", "Not now", "Make it smaller"), EnergyBlock (Quiet / Steady / Push), TimeBlockRow list (Fixed / Flexible), HabitBlock ("Log today"), "Add a task" link, More sheet. The ticket SPEC names only greeting, task rows and capture. See OPEN mobile-today-1.

### States
| State | What shows | Source |
|---|---|---|
| default | Top bar "Today", greeting, the day's task rows, floating "+". | TFV2-0322 SPEC |
| loading | Skeleton rows (`StateLoading`). Screen reader hears a loading label (v3: "Loading Today"). | TFV2-0322 SPEC; v3 |
| empty | "Nothing planned for today." with a next step. v3 offers "Capture a thought" and "Plan with the coach". | TFV2-0322 SPEC + TESTS; v3 flow 3 |
| error | `StateError`: "Couldn't load your tasks. Your data is safe." and Retry. | TFV2-0322 SPEC |
| offline | Banner "You're offline. Changes save when you're back." Content stays visible and usable. | TFV2-0322 SPEC + TESTS; v3 flow 8 |
| success | Ticket lists it but does not describe it. v3: ticking a task completes it at once, the row shows done, and an Undo toast stays for 5 minutes. | TFV2-0322 SPEC; v3 flow 6 |
| disabled | n/a: the ticket names no disabled control, and offline keeps everything usable. | TFV2-0322; v3 flow 8 |
| undo | Undo toast with a 5-minute countdown after a tick (v3 also: after "Not now" and after logging a habit). | v3 header actions |

### Visible strings (EN / HE)

### From the ticket (TFV2-0322) — these win where the v3 file differs
| EN | HE |
|---|---|
| Nothing planned for today. | לא תוכנן כלום להיום. |
| Couldn't load your tasks. Your data is safe. | לא הצלחנו לטעון את המשימות שלך. הנתונים שלך בטוחים. |
| You're offline. Changes save when you're back. | אין חיבור. השינויים נשמרים כשתחזור. |

### Full string table from `docs/design/v3/screens/mobile/today.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Today | היום |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `date.eyebrow` | Good morning, Maya | בוקר טוב, מאיה |
| `date.title` | Monday, 12 October | יום שני, 12 באוקטובר |
| `load.label` | Loading Today | טוען את היום |
| `err.title` | Couldn't load Today. | לא הצלחנו לטעון את היום. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | A clear day so far. | יום פנוי, בינתיים. |
| `empty.body` | Nothing is planned yet, and that is fine. Write down one thing, or ask the coach to plan the day with you. | עוד לא תוכנן כלום, וזה בסדר. אפשר לרשום דבר אחד, או לבקש מהמאמן לתכנן איתך את היום. |
| `empty.capture` | Capture a thought | לרשום מחשבה |
| `empty.coach` | Plan with the coach | לתכנן עם המאמן |
| `next.eyebrow` | Next up | הבא בתור |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `next.why` | You said mornings are your best focus. Twenty-five minutes is enough for the outline. | אמרת שהבוקר הוא זמן הריכוז הכי טוב שלך. עשרים וחמש דקות מספיקות לשלד. |
| `unit.min` | min | דק׳ |
| `energy.steady` | Steady | יציב |
| `next.start` | Start 25 minutes | להתחיל 25 דקות |
| `next.notnow` | Not now | לא עכשיו |
| `next.smaller` | Make it smaller | להקטין את המשימה |
| `h.energy` | Energy | אנרגיה |
| `energy.q` | How is your energy right now? | איך האנרגיה שלך עכשיו? |
| `energy.quiet` | Quiet | שקט |
| `energy.quiet.hint` | low battery | סוללה נמוכה |
| `energy.steady.hint` | usual pace | קצב רגיל |
| `energy.push` | Push | דחיפה |
| `energy.push.hint` | full tank | מלאה כוח |
| `h.tasks` | Tasks | משימות |
| `tasks.open` | open | פתוחות |
| `tag.work` | work | עבודה |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `page.moving` | Moving checklist | רשימת המעבר |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `task.plants` | Water the plants | להשקות את העציצים |
| `task.donenote` | Done at | בוצע ב־ |
| `tasks.add` | Add a task | הוספת משימה |
| `h.time` | Time blocks | בלוקי זמן |
| `time.deep` | Focus: slides | ריכוז: שקפים |
| `time.fixed` | Fixed | קבוע |
| `time.walk` | Walk outside | הליכה בחוץ |
| `time.flex` | Flexible | גמיש |
| `time.dentist` | Dentist check-up | בדיקה אצל רופאת השיניים |
| `h.habit` | Habit | הרגל |
| `habit.water` | Drink a glass of water | לשתות כוס מים |
| `habit.log` | Log today | סימון להיום |
| `habit.when` | After waking up | אחרי שמתעוררים |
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
| `top.search [aria-label]` | Search | חיפוש |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `fab.capture [aria-label]` | Capture a thought | לרשום מחשבה |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `switch.on` | On | פועל |
| `switch.off` | Off | כבוי |
| `timer.running` | Pause | השהיה |
| `timer.paused` | Resume | המשך |
| `next.done` | That's the list. Rest counts too. | זו כל הרשימה. גם מנוחה נחשבת. |
| `task.undone` | Task done | המשימה בוצעה |
| `task.sub` | You can undo for | אפשר לבטל עוד |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `state.retried`, `habit.logged`

### Design tokens used
- Ground `--tp-ground`; content surfaces `--tp-paper`; text `--tp-ink`, meta lines `--tp-ink-muted` (TFV2-0322 SPEC).
- Greeting `--tp-text-2xl` in `--tp-font-serif` (TFV2-0322 SPEC).
- Accent `--tp-accent` for the one primary action and the checked box; check pop uses `--tp-done` (DESIGN §7).
- Spacing `--tp-space-*`, radius `--tp-radius-*` (TFV2-0322 SPEC).
- Top bar, tab bar, "+" and toast are glass: `--tp-glass`, `--tp-glass-line`, `--tp-glass-edge`, `--tp-shadow-float`, `--tp-glass-blur`, `--tp-glass-saturate`; fallback `--tp-glass-solid` (DESIGN §5). Tab bar uses `--tp-glass-solid` and `--tp-tabbar-h` (TFV2-0319).
- Offline banner: `--tp-caution` on `--tp-caution-wash` (StateOffline tone caution).
- Times and counts: `--tp-font-mono` through `tp-num` (DESIGN §10).
- Touch targets `--tp-touch` (44 px); focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Tick a task: completes it at once (optimistic), Undo for 5 minutes. The ticket names no backend function. Existing `today.tsx` calls `api.tasks.toggleCompletion`; v3 names `tasks.complete` (OPEN mobile-today-4).
- "+" opens Capture: `router.push("/capture")` (v3 flow 7).
- Empty-state actions: "Capture a thought" → `/capture`; "Plan with the coach" → `/coach` (v3).
- Error: Retry refetches the day query (TFV2-0322 SPEC).
- Top bar: Search opens search; avatar opens Settings (v3).
- Screen reader: each TaskRow is a check box with the task title as its name. Loading is `role="status"`, error is `role="alert"`, offline banner is `role="status"`. The current tab carries `aria-current` (TFV2-0319).
- Focus order follows the visual order: top bar, greeting, task list, "+", tab bar.
- RTL: `I18nManager.forceRTL` for Hebrew (TFV2-0321). The list flows from inline-start. Digits stay LTR via `tp-num` (TFV2-0322 SPEC). The "+" sits at inline-end.

### Motion
- New task rows drop in once, 240 ms `--tp-dur-slow`, ease-out (TFV2-0322 SPEC "row drop-in"; DESIGN §7).
- Check mark pops when ticked, 180 ms. Toast rises, 240 ms; it leaves in 160 ms `--tp-dur-exit` with ease-in. Button press 120 ms. Nothing over 250 ms. Only transform and opacity.
- Reduced motion: all instant. Skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed content. v3 padding: `--tp-space-3` top, `--tp-space-4` inline, bottom = `--tp-tabbar-h` + `--tp-space-20` + `--tp-space-4` so nothing hides behind the tab bar. Sections are `--tp-space-6` apart. Glass top bar at the top; offline banner sits under it. Tab bar fixed at the bottom, inset `--tp-space-2`, radius `--tp-radius-xl`. The "+" sits at inline-end, `--tp-space-4` from the edge and `--tp-space-3` above the tab bar, 56 px (`--tp-touch` + `--tp-space-3`). No sideways scroll (TFV2-0322 NUMBERS).
- **1280:** this is a native screen. TFV2-0319 says the tab bar is not rendered at 768 and up. The ticket still asks for tests at 1280; what shows there is OPEN (mobile-today-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0322 | Mobile screen: Today | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | four tabs; conflicts with v3 and code (OPEN mobile-today-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | |

### OPEN
- OPEN mobile-today-1: Should Today include the v3 blocks the ticket does not name (Next up card, energy check, time blocks, one habit, "Add a task"), or only greeting, task rows and "+"? (TFV2-0322 SPEC vs v3 flow 4–5)
- OPEN mobile-today-2: TFV2-0319 says four tabs in the order Today, Coach, Tasks, Notes. The v3 file and the current `(tabs)/_layout.tsx` have five: Today, Tasks, Coach, Notes, More. Which is right, and if More goes, how are Journal, Habits, Calendar, Routines reached? (TFV2-0319 vs v3 + code)
- OPEN mobile-today-3: What should this native screen show at 1280 px? The ticket tests at 1280, but TFV2-0319 hides the tab bar at 768 and up. (TFV2-0322 TESTS vs TFV2-0319 SPEC)
- OPEN mobile-today-4: The ticket names no backend function. v3 names `pages.getDaily`, `tasks.nextUp`, `profiles.getEnergy`, `tasks.complete`, `tasks.skipNextUp`, `focusSessions.start`, `profiles.setEnergy`, `habits.log`; none exist in `convex/`. The code uses `tasks.listToday`, `tasks.toggleCompletion`, `dayPlans.*`, `timeBlocks.listForDate`, `habitCheckIns.*`, `focusBlocks.create`. Confirm the design follows the existing functions. (v3 header vs `convex/` and `today.tsx`)
- OPEN mobile-today-5: Ticket copy differs from v3: empty "Nothing planned for today." vs "A clear day so far." (+ body); error "Couldn't load your tasks." vs "Couldn't load Today." The ticket wins. Keep the v3 body lines as a second line or drop them? (TFV2-0322 SPEC vs v3)
- OPEN mobile-today-6: Which next step(s) does the empty state show? The ticket says "a next step"; v3 shows two ("Capture a thought", "Plan with the coach"). (TFV2-0322 SPEC vs v3)
- OPEN mobile-today-7: No Hebrew exists for the v3-only copy: greeting ("Good morning, …"), "Capture a thought", "Plan with the coach", the loading label, the "+" button name, and the Undo toast title (none is written for Today at all). Please supply. (v3; TFV2-0322 DO_NOT "no copy beyond the screen")
- OPEN mobile-today-8: The screen uses the top bar and floating capture button from TFV2-0318 (TempoShell), but the ticket depends only on TFV2-0319 and TFV2-0321. Add TFV2-0318 to Depends? (TFV2-0322 DEPENDS; tickets.json)
