# Today — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status+overwhelm | yes | no | `web: (tempo)/today` | TFV2-0124 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- App shell (TempoShell) per DESIGN › App screens: plain rail, paper page, glass top bar with the logo, page title and mascot status (28 px + word).
- No watercolour behind working content. Page titles may carry the woodblock texture; rows, inputs and body never.
- Motion ≤ 250 ms, transform and opacity only. Undo toast rises in 240 ms.

**Screen-specific:**

- **This is the dashboard.** The `/dashboard` route has no ticket; Today is the home.
- Top: the date title (page-title texture allowed), then the large mascot (64 px) with its state word beside the Next up card.
- **Overwhelm mode:** when the state is `wobbly`, a low, still wave band (WaveBand, not animated in the app) sits along the bottom of the Next up card, and the card offers one action, "Make it smaller". The wave appears nowhere else in the app (RULES H4).
- At most 4 big things, with the most important marked (RULES H11, EXTRAPOLATED). The rest of the 2 Nov spec stands.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/today-today.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/today` (`apps/web/app/(tempo)/today/page.tsx` exists on integration; `apps/web/components/today/today-client.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/today.html`
**Built by:** TFV2-0124 (screen) · TFV2-0084, TFV2-0119, TFV2-0120, TFV2-0121, TFV2-0122, TFV2-0123 (components) · TFV2-0065, TFV2-0070, TFV2-0071, TFV2-0072 (backend) · CoachPanel, Undo toast, Next up (shared components, named in SPEC)

### Purpose
Show today's daily page: one Next up task, the intention, an energy pick, the task list and time blocks.

### Who sees it and when
- Every signed-in person. It is where sign-in lands when there is no `next` (APP-FLOW §2) and where onboarding ends (TFV2-0061).
- It opens for the person's local date; the daily page is made from the Daily template on first open (v3 flow 1).
- It is the start and end of the main click-path: Today → Brain dump → Add N to Today → Today (APP-FLOW §4).

### Components
- **TempoShell** (TFV2-0021): rail with page tree, glass top bar, paper, coach slot; tab bar under 768.
- **Page head** (v3): date title "Monday, 12 October", tag `daily`, "Made from the Daily template".
- **NextUpCard** (TFV2-0051; shared "Next up"): one task, a short "why" line, chips (minutes, energy), primary "Start 25 minutes", ghost "Not now", ghost "Make it smaller". The one primary action.
- **Intention** block (v3; TFV2-0124 GOAL).
- **EnergyBlock** (TFV2-0043; v3): "How is your energy right now?", single choice Quiet / Steady / Push, each with a word ("low battery", "usual pace", "full tank").
- **TaskBlock / TaskRow** (TFV2-0042; v3): open count "3 open", rows with title, minutes, tag or due time, tick; done rows say "Done at 08:05"; ghost "Add a task".
- **TimeBlock rows** (v3; TFV2-0071): time range in `tp-num`, title, "Fixed" (solid edge) or "Flexible" (dashed).
- **Backlinks** (TFV2-0044; v3): "Linked here" with a count.
- **StateEmpty** (TFV2-0120), **StateLoading** (TFV2-0121), **StateError** (TFV2-0122), **StateOffline** (TFV2-0123).
- **UndoToast** (TFV2-0038; shared "Undo toast"): after tick and add, 5-minute countdown.
- **CoachButton** and **CoachPanel** (TFV2-0203, TFV2-0200; shared "CoachPanel"): "Make it smaller" opens the panel with the task attached. See `chat-coach-panel.md`.
- TFV2-0084 HabitBlock and TFV2-0119 Dial are listed as dependencies but do not appear in the v3 Today. See OPEN today-4, today-5.

### States
| State | What shows | Source |
|---|---|---|
| default | Next up, intention, energy, tasks with open count, time blocks, Linked here. | TFV2-0124 GOAL + TESTS; v3 |
| loading | Skeleton rows; screen reader hears "Loading your day". No model call on load. | TFV2-0121; v3; TFV2-0124 DO_NOT |
| empty | "Nothing on Today yet." + "A quiet day is allowed…" + "Add a task" and "Open brain dump". | TFV2-0124 SPEC + TESTS; v3 flow 6 |
| error | "Couldn't load your day." + "Your data is safe." + Retry. After a good retry: "Loaded." | TFV2-0124 SPEC; TFV2-0122; v3 strings |
| offline | Banner "You're offline. Changes save when you're back." Content stays usable. | TFV2-0124 SPEC; TFV2-0123 |
| success (tick) | Row struck through at once, open count updates, Undo toast "Done" with "You can undo for 5:00". | TFV2-0124 TESTS; TFV2-0038; v3 flow 4 |
| disabled | n/a. No control on this screen is named as disabled. | — |
| all done | Next up reads "That's the list. Rest counts." | TFV2-0124 SPEC; v3 strings |
| timer running / paused | Start becomes "Pause · 24:59"; paused shows "Resume · mm:ss". Local timer state. | v3 strings + script; TFV2-0072 |
| undo | Toast with Undo and Dismiss; countdown reaches 0 → toast leaves. | TFV2-0038 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0124) — these win where the v3 file differs
| EN | HE |
|---|---|
| Next up | הבא בתור |
| How is your energy right now? | איך האנרגיה שלך עכשיו? |
| Nothing on Today yet. | עוד אין כלום בהיום. |
| Couldn't load your day. | לא הצלחנו לטעון את היום שלך. |
| You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| That's the list. Rest counts. | זו הרשימה. גם מנוחה נחשבת. |

### Full string table from `docs/design/v3/screens/web/today.html` (the ticket cites it as the string source)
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
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `page.title` | Monday, 12 October | יום שני, 12 באוקטובר |
| `tag.daily` | daily | יומי |
| `page.from` | Made from the Daily template | נוצר מתבנית היום |
| `next.eyebrow` | Next up | הבא בתור |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `next.why` | You said mornings are your best focus. Twenty-five minutes is enough to get the outline down. | אמרת שהבוקר הוא זמן הריכוז הכי טוב שלך. עשרים וחמש דקות מספיקות כדי לשרטט את המבנה. |
| `unit.min` | min | דק׳ |
| `energy.steady` | Steady | יציב |
| `next.start` | Start 25 minutes | להתחיל 25 דקות |
| `next.notnow` | Not now | לא עכשיו |
| `next.smaller` | Make it smaller | להקטין את המשימה |
| `h.intention` | Intention | כוונה |
| `h.energy` | Energy | אנרגיה |
| `energy.q` | How is your energy right now? | איך האנרגיה שלך עכשיו? |
| `energy.quiet` | Quiet | שקט |
| `energy.quiet.hint` | low battery | סוללה נמוכה |
| `energy.steady.hint` | usual pace | קצב רגיל |
| `energy.push` | Push | דחיפה |
| `energy.push.hint` | full tank | מלא כוח |
| `h.tasks` | Tasks | משימות |
| `tasks.open` | open | פתוחות |
| `tag.work` | work | עבודה |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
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
| `time.dentist` | Dentist check-up | בדיקה אצל רופא השיניים |
| `empty.title` | Nothing on Today yet. | עוד אין כלום בהיום. |
| `empty.body` | A quiet day is allowed. Add one small thing, or empty your head first and sort it later. | יום שקט זה בסדר. אפשר להוסיף דבר קטן אחד, או קודם לרוקן את הראש ולסדר אחר כך. |
| `empty.dump` | Open brain dump | לפתוח פריקת מחשבות |
| `loading` | Loading your day | טוען את היום שלך |
| `error.title` | Couldn't load your day. | לא הצלחנו לטעון את היום שלך. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `bl.head` | Linked here | מקושר לכאן |
| `bl.week` | Monday: slides for Thursday, then the lease email. | יום שני: שקפים ליום חמישי, ואז המייל על החוזה. |
| `bl.check` | Email Dana about the lease on Today. | לכתוב לדנה על החוזה, בדף היום. |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| `coach.smaller` | Want to make the slides smaller? I could split them into "outline", "one slide" and "check numbers". Nothing changes until you say yes. | רוצה להקטין את השקפים? אפשר לחלק ל״מבנה״, ״שקף אחד״ ו״בדיקת מספרים״. שום דבר לא משתנה עד שתאשרי. |
| `composer.label` | Message the coach | הודעה למאמן |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `p.intention` | One calm thing at a time. Slides first, then the Moving checklist after lunch. | דבר רגוע אחד בכל פעם. קודם השקפים, ואחרי הצהריים רשימת המעבר. |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `rail.search [aria-label]` | Search | חיפוש או מעבר אל |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `block.add [aria-label]` | Add a block below | הוספת בלוק מתחת |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: הזזה, העתקה, מחיקה |
| `task.more [aria-label]` | More for this task | עוד על המשימה |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `coach.close [aria-label]` | Close coach | סגירת המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.voice [aria-label]` | Talk with voice | לדבר בקול |
| `composer.send [aria-label]` | Send | שליחה |
| `tab.label [aria-label]` | Main | ראשי |
| `timer.running` | Pause | השהיה |
| `timer.paused` | Resume | המשך |
| `next.done` | That's the list. Rest counts. | זו הרשימה. גם מנוחה נחשבת. |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground` with `--tp-grain`; page `--tp-paper`, max width `--tp-paper-max` (760); rail `--tp-rail-w` (264); top bar `--tp-topbar-h` (56); tab bar `--tp-tabbar-h` (64); coach `--tp-coach-w` (TFV2-0021).
- Glass chrome (top bar, tab bar, coach, toast): `--tp-glass`, `--tp-glass-solid` fallback, `--tp-glass-edge`, `--tp-glass-blur`, `--tp-glass-saturate`; scrim `--tp-scrim`.
- Next up card: `--tp-paper` with a `--tp-line-strong` border, radius `--tp-radius-lg` (v3 `tempo.css`); primary `--tp-accent` / `--tp-on-accent` (once on the screen).
- Energy segments: track `--tp-sunken`, selected `--tp-accent-wash`, radius `--tp-radius-sm`.
- Tasks: tick `--tp-line-control`; done `--tp-done` + word "Done". Time blocks on `--tp-ground`, radius `--tp-radius-md`: "Fixed" has a solid `--tp-info` inline-start edge, "Flexible" a dashed `--tp-caution` edge, each with the word (v3 `tempo.css`).
- Text `--tp-ink`, meta `--tp-ink-muted`; title `--tp-font-serif`; times `--tp-font-mono` (`tp-num`).
- Offline `--tp-caution-wash`; error `--tp-danger`. Empty art `--tp-empty-art`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Tick → `tasks.toggleCompletion` (optimistic, 5-minute Undo) (TFV2-0124 SPEC).
- Start → 25-minute focus. The ticket names `focus.start({ taskId, minutes: 25 })` in SPEC and `focusBlocks.create` in MUTATES (see OPEN today-2). Pause / Resume are local.
- Not now → `tasks.skipNextUp`; Next up shows the next open task. Make it smaller → opens CoachPanel with the task attached; the coach only proposes.
- Energy → `energy.log({ date, value })`. Add a task → `tasks.create`. Data: `pages.getDaily({ date })`, `tasks.nextUp({ date })`, `pages.backlinks({ pageId })`.
- The tick is `role=checkbox` with `aria-checked`; the new state is announced (TFV2-0042). Energy is a radio group; arrows move the choice and swap in RTL (TFV2-0043).
- Loading uses `role="status"`; offline uses `role="status"`. The toast is `aria-live=polite`; Undo and Dismiss are buttons.
- Ctrl K opens search; Ctrl J opens the coach (DESIGN §9).
- Hebrew: full mirror; times stay `.tp-num` / `.tp-mono` LTR (TFV2-0124 SPEC).

### Motion
- Tick: strike-through and check pop, 180 ms, ≤250 ms. New task row drops in at `--tp-dur-slow` (240 ms). Toast rises 240 ms, exits 160 ms. Coach panel slides from the trailing edge. Button press 120 ms. Ease-out on enter, ease-in on exit (TFV2-0124 SPEC; DESIGN §7).
- Reduced motion: all instant; skeletons do not shimmer; the toast countdown does not animate.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper; glass tab bar at the bottom (Today, Tasks, Pages, Calendar, More); coach button above it; coach opens as a bottom sheet. Content keeps room for the tab bar (+64 px). No sideways scroll (DESIGN §8).
- **768–1023:** the rail becomes a drawer from the top bar. **1024–1279:** the coach floats as a glass sheet with a scrim.
- **1280:** rail (264) + centred paper (max 760) + docked coach panel when open.
- Playwright checks default, empty, error, offline and tick→undo at 390 and 1280, EN and HE (TFV2-0124 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0124 | Screen: Today | MVP | OPEN: missing backend |
| TFV2-0065 | Tasks: soft delete, carry-over, move-to-today | MVP | |
| TFV2-0070 | Day plans | MVP | |
| TFV2-0071 | Time blocks | MVP | |
| TFV2-0072 | Focus blocks | MVP | |
| TFV2-0084 | HabitBlock | MVP | superseded by TFV2-0049 |
| TFV2-0119 | Dial 0–10 | MVP | |
| TFV2-0120 | StateEmpty | MVP | |
| TFV2-0121 | StateLoading | MVP | |
| TFV2-0122 | StateError | MVP | |
| TFV2-0123 | StateOffline | MVP | |

### OPEN
- OPEN today-1: `tasks.nextUp`, `tasks.skipNextUp` and `energy.log` do not exist on integration and no ticket defines them. Which backend provides Next up and energy logging? (TFV2-0124 OPEN)
- OPEN today-2: Start: the ticket SPEC says `focus.start({ taskId, minutes: 25 })`, MUTATES says `focusBlocks.create`, and TFV2-0072 says only `create` persists. Which call does Start make, and when (at start or at the end)? (TFV2-0124 SPEC vs MUTATES; TFV2-0072)
- OPEN today-3: Today reads one daily page (`pages.getDaily`) but depends on typed tables (`dayPlans` for intention and energy, `timeBlocks`). Which is the source for intention, energy and time blocks, and where does an edited intention save? (TFV2-0124 SPEC vs TFV2-0070, TFV2-0071; APP-FLOW §9)
- OPEN today-4: TFV2-0084 HabitBlock (superseded by TFV2-0049) is a dependency, but the v3 Today has no habit block. Does Today show habits? (TFV2-0124 DEPENDS vs v3)
- OPEN today-5: TFV2-0119 is the 0–10 coach dial, but Today's energy pick is a three-way choice and must not merge with the dial. Is the dependency a mistake, or does the energy pick reuse a part of it? (TFV2-0124 DEPENDS + DO_NOT)
- OPEN today-6: TFV2-0065 adds carry-over and move-to-today, but Today has no "still open from earlier days" strip in the ticket or v3 (only in APP-FLOW §5, marked EXTRAPOLATED). Is there one? (TFV2-0065; APP-FLOW §5)
- OPEN today-7: Tick: the ticket says `tasks.toggleCompletion`; the v3 file says `tasks.complete`. The design follows the ticket. Confirm. (TFV2-0124 SPEC vs v3 actions)
- OPEN today-8: The NextUpCard component reads "Start"; the Today ticket's one primary reads "Start 25 minutes". Confirm the screen label. (TFV2-0051 vs TFV2-0124 SPEC)
- OPEN today-9: Intention: can the person edit it on this screen, and what is its empty text? No source says. (gap)
