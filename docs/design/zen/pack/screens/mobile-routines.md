# Routines — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/routines.tsx` | TFV2-0331 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-routines.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/routines.tsx` (exists on integration; reuses `apps/mobile/lib/v3/routine-run.ts`, exists) · **Layout:** mobile shell, stack screen with back (v3 `MobileTabs`, tab bar shows More as current); two views: list and guide (`?view=guide`) · **v3 file:** `docs/design/v3/screens/mobile/routines.html`
**Built by:** TFV2-0331 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · no backend ticket in the pack

### Purpose
A person picks a routine and runs it one step at a time.

### Who sees it and when
- Anyone signed in who opens Routines from More (v3 flow 1). How it is reached if More goes is OPEN (mobile-routines-2).
- If a run is paused, a card offers to continue it (v3 flow 1).

### Components
- **MobileTopBar** (v3): Back (in the guide view: back to the list), title "Routines", avatar link to Settings.
- **PageHeader** (v3, list view): "Routines" and a count line.
- **Resume card** (v3): "Pick up where you left off", the routine and step ("Morning routine · Step 2 of 5"), when it was paused, and "Continue".
- **Routine list** (TFV2-0331 GOAL; v3 ListRow): name, number of steps and about how long, "In progress" when a run is open. Tap starts the run.
- **"Make a new routine with the coach"** link (v3).
- **Guided step** (TFV2-0331 "run"; v3 guide view): "Step 2 of 5" in words and numbers, the step in large type, a short note, about how long it takes.
- **Step controls** (v3): "Done, next step" (the one primary), "Skip", "Pause" (toggle), "Back".
- **Paused notice** (v3): "Paused. Your place is saved. …"
- **Finish panel** (v3 StatusPanel, tone done): what was done and what was skipped, "Every step you did counts.", "Go to Today", "All routines".
- **StateLoading**, **StateEmpty**, **StateError**, **StateOffline** (TFV2-0331 SPEC; v3).
- **TabBar** (TFV2-0319).

### States
| State | What shows | Source |
|---|---|---|
| default | Routine list, each with its name; a resume card if a run is paused. | TFV2-0331 GOAL + TESTS; v3 flow 1–2 |
| loading | Skeleton rows; screen reader hears "Loading your routines" (v3). | TFV2-0331 SPEC; v3 flow 7 |
| empty | "No routines yet." v3 adds a body and "Make one with the coach". | TFV2-0331 SPEC + TESTS; v3 flow 7 |
| error | "Couldn't load your routines. Your data is safe." and Retry. | TFV2-0331 SPEC |
| offline | Banner "You're offline." The routine keeps working and saves later (v3). | TFV2-0331 SPEC + TESTS; v3 flow 7 |
| running | Guide view with progress "Step N of M", one step at a time. | TFV2-0331 SPEC; v3 flow 3–4 |
| paused | Paused notice; Pause shows pressed; the place is kept. | v3 flow 5 |
| success (finished) | Finish panel: done count, skipped count, "Every step you did counts." | v3 flow 6 |
| disabled | n/a in the sources. | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0331) — these win where the v3 file differs
| EN | HE |
|---|---|
| Routines | שגרות |
| No routines yet. | אין שגרות עדיין. |
| Couldn't load your routines. Your data is safe. | לא הצלחנו לטעון את השגרות שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/routines.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `top.title` | Routines | שגרות |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Changes save when you're back. | השינויים יישמרו כשהחיבור יחזור. |
| `load.label` | Loading your routines | טוענים את השגרות שלך |
| `err.title` | Couldn't load your routines. | לא הצלחנו לטעון את השגרות שלך. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | This is on our side, not yours. | זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `empty.title` | No routines yet. | עוד אין שגרות. |
| `empty.body` | A routine is a few small steps you do in the same order, like getting ready in the morning. The coach can help you make one when you want. | שגרה היא כמה צעדים קטנים שעושים באותו סדר, כמו להתארגן בבוקר. המאמן יכול לעזור לך ליצור אחת מתי שתרצי. |
| `empty.coach` | Make one with the coach | ליצור אחת עם המאמן |
| `page.title` | Routines | שגרות |
| `page.sub` | routines · one at a time, one step at a time | שגרות · אחת בכל פעם, צעד אחד בכל פעם |
| `resume.title` | Pick up where you left off | להמשיך מאיפה שעצרת |
| `r.morning` | Morning routine | שגרת בוקר |
| `step` | Step | צעד |
| `of` | of | מתוך |
| `resume.note` | Paused at 08:10. Your place is saved. | הושהה ב־08:10. המקום שלך שמור. |
| `resume.go` | Continue | להמשיך |
| `all.title` | All routines | כל השגרות |
| `steps` | steps | צעדים |
| `about` | about | בערך |
| `unit.min` | min | דק׳ |
| `r.inprogress` | In progress | באמצע |
| `r.evening` | Evening wind-down | התכנסות לערב |
| `r.moving` | Packing hour | שעת אריזה |
| `new.coach` | Make a new routine with the coach | ליצור שגרה חדשה עם המאמן |
| `ms.2.t` | Take your meds with breakfast | לקחת את התרופות עם ארוחת הבוקר |
| `ms.2.n` | Blue box, top shelf. Breakfast can be small. | הקופסה הכחולה, במדף העליון. ארוחת הבוקר יכולה להיות קטנה. |
| `paused.t` | Paused. Your place is saved. | מושהה. המקום שלך שמור. |
| `paused.b` | Pick up whenever you're ready, today or later. | אפשר להמשיך מתי שתרצי, היום או אחר כך. |
| `done` | Done, next step | בוצע, לצעד הבא |
| `skip.one` | Skip | לדלג |
| `pause` | Pause | להשהות |
| `back.step` | Back | אחורה |
| `fin.t` | That's your morning routine. | זו הייתה שגרת הבוקר שלך. |
| `fin.done` | Done: | בוצעו: |
| `fin.skipped` | Skipped: | דולגו: |
| `fin.b` | Every step you did counts. | כל צעד שעשית נחשב. |
| `fin.today` | Go to Today | למסך היום |
| `fin.list` | All routines | כל השגרות |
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
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `ms.1.t` | Glass of water | כוס מים |
| `ms.1.n` | Before coffee. The glass is by the sink. | לפני הקפה. הכוס ליד הכיור. |
| `ms.3.t` | Open the curtains and stretch | לפתוח את הווילונות ולהתמתח |
| `ms.3.n` | Just a minute of light and a slow reach up. | רק דקה של אור ומתיחה איטית למעלה. |
| `ms.4.t` | Look at today's plan | להציץ בתוכנית של היום |
| `ms.4.n` | Only a glance. You don't need to fix anything yet. | רק מבט. לא צריך לסדר כלום עדיין. |
| `ms.5.t` | Pick one first task | לבחור משימה ראשונה אחת |
| `ms.5.n` | The smallest one is a fine choice. | הקטנה ביותר היא בחירה מצוינת. |
| `es.1.t` | Put your phone on the charger | לשים את הטלפון בטעינה |
| `es.1.n` | In the kitchen, not by the bed. | במטבח, לא ליד המיטה. |
| `es.2.t` | Set out tomorrow's clothes | להכין את הבגדים של מחר |
| `es.2.n` | Whatever is clean is good enough. | מה שנקי זה מספיק טוב. |
| `es.3.t` | Write one line in the journal | לכתוב שורה אחת ביומן |
| `es.3.n` | One line is a whole entry. | שורה אחת היא רשומה שלמה. |
| `es.4.t` | Read for a few pages | לקרוא כמה עמודים |
| `es.4.n` | Stop whenever you feel sleepy. | אפשר לעצור ברגע שמרגישים עייפות. |
| `ps.1.t` | Get three empty boxes | להביא שלושה ארגזים ריקים |
| `ps.1.n` | They're in the hallway. | הם במסדרון. |
| `ps.2.t` | Pick one shelf | לבחור מדף אחד |
| `ps.2.n` | Just one. The rest can wait. | רק אחד. השאר יכולים לחכות. |
| `ps.3.t` | Pack the shelf | לארוז את המדף |
| `ps.3.n` | Heavy things at the bottom. | דברים כבדים למטה. |
| `ps.4.t` | Label each box | לסמן כל ארגז |
| `ps.4.n` | Room and one word is enough. | חדר ומילה אחת מספיקים. |
| `ps.5.t` | Stack the boxes by the door | לערום את הארגזים ליד הדלת |
| `ps.5.n` | Leave a path to walk through. | להשאיר מעבר ללכת בו. |
| `ps.6.t` | Have a glass of water | לשתות כוס מים |
| `ps.6.n` | You did real work. | עשית עבודה אמיתית. |
| `fin.morning` | That's your morning routine. | זו הייתה שגרת הבוקר שלך. |
| `fin.evening` | That's your evening wind-down. | זו הייתה ההתכנסות לערב שלך. |
| `fin.moving` | That's your packing hour. | זו הייתה שעת האריזה שלך. |
| `resume` | Pick up again | להמשיך |
| `note.skipped` | Skipped. That's fine. | דילגת. זה בסדר. |
| `note.back` | Back one step. | חזרנו צעד אחד. |
| `note.resumed` | Picking up where you left off. | ממשיכים מאיפה שעצרת. |
| `title.guide` | Routine | שגרה |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; list and step card `--tp-paper`, `--tp-line-card`, `--tp-shadow-card`, `--tp-radius-lg`.
- Step title in large type: `--tp-font-serif`, `--tp-text-2xl` or larger (v3 "large type"; exact size OPEN mobile-routines-7). Note and time `--tp-ink-muted`.
- "Done, next step": `--tp-accent` with `--tp-on-accent`, the one accent. Skip / Pause / Back secondary: outline `--tp-line-control`.
- Paused notice `--tp-info` on `--tp-info-wash`; finish panel `--tp-done` on `--tp-done-wash`.
- Step numbers and minutes `--tp-font-mono` via `tp-num`.
- Top bar and tab bar glass (`--tp-glass` …; fallback `--tp-glass-solid`). Offline banner `--tp-caution` on `--tp-caution-wash`.
- Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Start / Continue, Done, Skip, Pause / Resume, Back: v3 names `routines.startRun`, `completeStep`, `skipStep`, `pause`, `resume`, `reopenStep`, plus `routines.list` and `routines.getRun`. No `routines` module exists in `convex/`. The existing `routines.tsx` takes its routines from a fixed list on the phone (`guidedMovementRoutines`) and saves the run on the phone (AsyncStorage) through the `routine-run.ts` reducer (OPEN mobile-routines-4).
- Skipping and pausing are normal choices, never a failure (v3 flow 4).
- "Make one with the coach": `router.push("/coach")` (v3).
- Screen reader: the step line "Routine · Step 2 of 5" is `role="status"` so each new step is announced. Pause is a toggle with `aria-pressed`. The paused notice is `role="status"`.
- RTL: layout from inline-start; Back arrow flips; numbers LTR.

### Motion
- New step fades and slides in, 240 ms; previous step leaves in 160 ms with ease-in. Press 120 ms. Max 250 ms; transform and opacity only.
- Reduced motion: all instant; skeletons still.

### Layout at 390 px and 1280 px
- **390:** mobile frame like Today. List view: header, resume card, routine rows, coach link. Guide view: one step card at full width, then "Done, next step" full width and Skip / Pause / Back in a row. Room for the tab bar. No sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-routines-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0331 | Mobile screen: Routines | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | no More tab (OPEN mobile-routines-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | "Routines" / `שגרות` |

### OPEN
- OPEN mobile-routines-1: Empty: ticket "No routines yet." + v3 body and "Make one with the coach". Offline: ticket "You're offline." vs v3 "You're offline. Changes save when you're back." The ticket wins; keep the v3 extras? (TFV2-0331 SPEC vs v3)
- OPEN mobile-routines-2: v3 reaches Routines from the More sheet. TFV2-0319 has four tabs and no More. How does a person reach Routines? (TFV2-0319 vs v3 flow 1)
- OPEN mobile-routines-3: What should this native screen show at 1280 px? (TFV2-0331 TESTS vs TFV2-0319)
- OPEN mobile-routines-4: There is no routines backend: the list is fixed in the app and the run lives on the phone. Can loading and error states happen at all? Should routines come from `notes.listRoutines` (exists) or a new table? (v3 header vs `convex/` and `routines.tsx`)
- OPEN mobile-routines-5: Is the finish panel part of "running", and is "success" a state the ticket wants? The ticket names only "running (progress)". (TFV2-0331 SPEC vs v3 flow 6)
- OPEN mobile-routines-6: No Hebrew for the v3-only copy: count line, resume card lines, "Continue", "Step N of M", "about N min", "In progress", "Make a new routine with the coach", "Done, next step", "Skip", "Pause", "Back" (TFV2-0321 has Back `חזרה`; same?), the paused notice, the finish panel lines, "Go to Today", "All routines", empty body, "Make one with the coach", the loading label. Please supply. (v3; TFV2-0331 SPEC)
- OPEN mobile-routines-7: What text size is the step title ("large type" in v3)? (v3 flow 3)
- OPEN mobile-routines-8: The screen uses the top bar from TFV2-0318 (TempoShell), but Depends lists only TFV2-0319 and TFV2-0321. Add it? (TFV2-0331 DEPENDS; tickets.json)
