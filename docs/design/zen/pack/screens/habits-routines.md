# Routines — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/routines` | TFV2-0134 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/habits-routines.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/routines` (`apps/web/app/(tempo)/routines/page.tsx`, exists on integration; `components/routines/routines-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/routines.html`
**Built by:** TFV2-0134 (screen) · TFV2-0097 (component) · TFV2-0076 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees their routines, sees which one fits right now, and starts or resumes it.

### Who sees it and when
- A signed-in person who opens Routines from the rail or More (#447 Routines backend).
- Starting or opening a routine goes to Routine detail (`/routines/[id]`) (v3 actions).
- A run paused earlier today shows on its card (TFV2-0134 SPEC; v3 flow 5).

### Components
- **PageHeader** (shared component): "Routines", a subtitle, and "New routine" (v3).
- **ListRow** (TFV2-0097): one row per routine (TFV2-0134 STEPS). v3 draws cards in a `CardGrid` instead (see OPEN).
- **Routine card / row content** (v3 flow 2): name, number of steps, about how long, when it usually happens, the first few steps in plain words, "Last done" as a plain date.
- **"Fits right now" badge** (v3 `Badge`): on the suggested routine, which also gets the one primary "Start".
- **Paused line** (v3): "Paused at step 3 on Saturday"; Start becomes "Resume", plus "Start over".
- **Footnote** (v3): "Skipping a step, or a whole routine, is always allowed. Tempo doesn't keep score."
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | One row per routine. The suggested one is marked and has the primary Start. | TFV2-0134 TESTS; v3 flow 3 |
| loading | Skeleton, sr text "Loading your routines". | TFV2-0134 SPEC; v3 |
| empty | "No routines yet. Your days count without them too." + "If mornings or evenings feel like many small decisions, write the steps once and let Tempo walk you through." | TFV2-0134 SPEC + TESTS |
| error | "Couldn't load routines." + Retry. v3 adds "Your data is safe." | TFV2-0134 SPEC; v3 |
| offline | Banner "You're offline. Changes save when you're back." | TFV2-0123; v3 |
| success | Start → a run opens on Routine detail. | TFV2-0134 TESTS |
| disabled | n/a. No disabled control is named. | TFV2-0134 SPEC |
| paused run | Card says "Paused at step 3"; Start becomes "Resume". | TFV2-0134 SPEC; v3 flow 5 |
| no suggestion | `suggestNow` returns `null`: no routine is marked. What the primary button is then is not decided. | TFV2-0076 SPEC; see OPEN |

### Visible strings (EN / HE)

### From the ticket (TFV2-0134) — these win where the v3 file differs
| EN | HE |
|---|---|
| Routines | שגרות |
| No routines yet. Your days count without them too. | עוד אין שגרות. הימים שלך נחשבים גם בלי. |
| If mornings or evenings feel like many small decisions, write the steps once and let Tempo walk you through. | אם הבקרים או הערבים מרגישים כמו הרבה החלטות קטנות, אפשר לכתוב את הצעדים פעם אחת ולתת ל־Tempo ללוות אותך. |
| Couldn't load routines. | לא הצלחנו לטעון את השגרות. |

### Full string table from `docs/design/v3/screens/web/routines.html` (the ticket cites it as the string source)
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
| `rt.title` | Routines | שגרות |
| `rt.sub` | The same few steps, in the same order, so you don't have to decide each time. Start one and Tempo walks you through it, one step at a time. | אותם צעדים, באותו סדר, כדי שלא תצטרכי להחליט כל פעם מחדש. מתחילים שגרה ו־Tempo מלווה אותך צעד אחרי צעד. |
| `rt.new` | New routine | שגרה חדשה |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `rt.morning` | Morning | בוקר |
| `rt.fits` | Fits right now | מתאים עכשיו |
| `rt.steps` | steps | צעדים |
| `rt.about` | about | בערך |
| `unit.min` | min | דק׳ |
| `rt.usually` | usually | בדרך כלל ב־ |
| `st.water` | Drink a glass of water | לשתות כוס מים |
| `st.meds` | Take meds with breakfast | לקחת תרופות עם ארוחת הבוקר |
| `st.curtains` | Open the curtains | לפתוח את הווילונות |
| `rt.andmore` | and | ועוד |
| `rt.last` | Last done | בוצעה לאחרונה |
| `rt.last.sun` | Sunday | ביום ראשון |
| `rt.start` | Start | להתחיל |
| `rt.evening` | Evening wind-down | הירגעות לפני השינה |
| `st.phone` | Charge the phone outside the bedroom | להטעין את הטלפון מחוץ לחדר השינה |
| `st.clothes` | Set out tomorrow's clothes | להכין את הבגדים למחר |
| `st.journal` | Write three lines in the journal | לכתוב שלוש שורות ביומן |
| `rt.last.thu` | Thursday | ביום חמישי |
| `rt.weekend` | Weekend reset | איפוס סוף שבוע |
| `rt.satmorning` | Saturday morning | שבת בבוקר |
| `st.laundry` | Put a load of laundry in | להכניס מכונת כביסה |
| `st.fridge` | Clear out the fridge | לפנות את המקרר |
| `st.tray` | Empty the paper tray | לרוקן את מגש הניירות |
| `rt.paused` | Paused at step | הושהתה בצעד |
| `rt.paused.when` | on Saturday | בשבת |
| `rt.resume` | Resume | להמשיך |
| `rt.over` | Start over | להתחיל מההתחלה |
| `rt.note` | Skipping a step, or a whole routine, is always allowed. Tempo doesn't keep score. | מותר לדלג על צעד, או על שגרה שלמה. Tempo לא סופר נקודות. |
| `rt.empty.t` | No routines yet. Your days don't need one to count. | עוד אין שגרות. הימים שלך נחשבים גם בלי. |
| `rt.empty.b` | If mornings or evenings feel like a lot of small decisions, write the steps down once and let Tempo walk you through them. | אם הבקרים או הערבים מרגישים כמו הרבה החלטות קטנות, אפשר לכתוב את הצעדים פעם אחת ולתת ל־Tempo ללוות אותך. |
| `rt.loading` | Loading your routines | טוען את השגרות שלך |
| `rt.error` | Couldn't load your routines. | לא הצלחנו לטעון את השגרות. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `rt.coach` | Your weekend reset paused at the paper tray. Want me to split it into two shorter routines, one for Saturday and one for Sunday? I'll show you first. | איפוס סוף השבוע נעצר אצל מגש הניירות. רוצה שאחלק אותו לשתי שגרות קצרות יותר, אחת לשבת ואחת לראשון? אראה לך קודם. |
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
| `rt.first [aria-label]` | First steps | הצעדים הראשונים |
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

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `rt.more`

### Design tokens used
- Rows ≥56 px, radius `--tp-radius-sm` (TFV2-0097). v3 cards are surfaces: `--tp-paper`, `--tp-shadow-card`, radius `--tp-radius-xl` (v3 `.tp-surface`).
- Primary "Start" `--tp-accent` / `--tp-on-accent`, radius `--tp-radius-md`. Other Starts secondary (`--tp-line-control` outline).
- Badge "Fits right now": the shared badge style; no colour is named in the tickets.
- Step count, minutes and times as `.tp-num` / `--tp-font-mono`. Meta `--tp-text-sm`, `--tp-ink-muted`.
- Focus ring `--tp-accent`. Touch `--tp-touch`. Section gap `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: `routines.list` and `routines.suggestNow({ localDate })` (TFV2-0076). `suggestNow` returns the routine whose window matches the local hour, or `null`.
- Start: `routines.startRun({ routineId })`, then go to `/routines/[id]` (TFV2-0134 MUTATES; TFV2-0076). v3 names it `routines.start` and says it resumes a paused run.
- Never auto-run a routine (TFV2-0134 DO_NOT).
- Each Start button names its routine for screen readers ("Start Morning") (v3 sr text).
- "Fits right now" is a word, not only colour (v3 flow 3).
- Step text is user text: `dir="auto"` (TFV2-0134 SPEC).
- Hebrew: full mirror. Times and counts stay LTR.

### Motion
- Run start: ≤250 ms (`--tp-dur-slow` 240 ms, `--tp-ease-out`). Button press 120 ms. Link and button cards lift 1 px at 180 ms (DESIGN §7).
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Rows or cards stack full width.
- **1280:** rail + paper. v3 uses a wide page (`tp-page--wide`) with an auto-fill card grid.
- Playwright: list → suggest → start, empty, at 390 and 1280, EN and HE (TFV2-0134 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0134 | Routines screen | MVP | |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0076 | Routines backend | MVP | OPEN: storage authority |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN routines-1: Where are routines stored (which source is the authority)? (TFV2-0076 OPEN; conflict #7)
- OPEN routines-2: The ticket builds rows (ListRow); v3 draws cards in a grid with step previews. Which does the design use? (TFV2-0134 STEPS vs v3)
- OPEN routines-3: "New routine" (v3: opens a new page with `?template=routine`) is not in the ticket, and there is no `routines.create` call on this screen. Keep the button? (v3 vs TFV2-0134 SPEC)
- OPEN routines-4: TFV2-0076 stores steps as plain strings, but v3 shows minutes ("about 20 min"), a usual time ("usually 07:30") and "Last done". None are in the backend. Keep them? (v3 flow 2 vs TFV2-0076 SPEC)
- OPEN routines-5: Paused runs need a run status and a "Resume" path; TFV2-0076 has only `startRun` and `completeStep`. Which call resumes, and what does "Start over" call? (TFV2-0134 SPEC, v3 vs TFV2-0076)
- OPEN routines-6: When `suggestNow` returns nothing, which button is the one primary, if any? (TFV2-0134 SPEC "One primary: Start" vs TFV2-0076)
- OPEN routines-7: Copy differs. Ticket empty "No routines yet. Your days count without them too." vs v3 "…Your days don't need one to count."; the ticket body is shorter than v3's; ticket error "Couldn't load routines." vs v3 "Couldn't load your routines.". The design follows the ticket; confirm. (TFV2-0134 SPEC vs v3)
- OPEN routines-8: The empty state has no action in the ticket. v3 offers "New routine". Keep it? (TFV2-0134 SPEC vs v3)
