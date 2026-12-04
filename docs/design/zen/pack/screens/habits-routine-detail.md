# Routine detail — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/routines/[id]` | TFV2-0135 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/habits-routine-detail.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/routines/[id]` (`apps/web/app/(tempo)/routines/[id]/page.tsx`, exists on integration; `components/routines/routine-detail-client.tsx` not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/routine-detail.html`
**Built by:** TFV2-0135 (screen) · TFV2-0097 (component) · TFV2-0076 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person walks through a routine one step at a time, can pause, and ends on a calm finish.

### Who sees it and when
- A signed-in person who starts or opens a routine from Routines (v3 actions).
- On open, today's run starts, or a paused run from today resumes (v3 "start / resume").
- A back link "All routines" returns to `/routines` (v3).

### Components
- **PageHeader** (shared component): the routine's name and a short line.
- **Guided step** (v3 `Surface`): "Step 2 of 5", the step in large type, a short note, about how long.
- **Primary button** (TFV2-0135 SPEC): "Next step" (v3: "Done, next step"). The one primary.
- **Secondary actions** (v3): "Skip this one", "Pause" (turns into "Resume"), "Back a step".
- **Paused notice** (v3 `Notice`, info): "Paused. Your place is saved."
- **Step list** (TFV2-0097 ListRow; v3 side list): every step with a word: Done, Now, Skipped, Up next. "Edit the steps" link.
- **Finish panel** (v3 `StatusPanel`): what was done, what was skipped, "Every step you did counts.", links to Today and Routines.
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Current step only, cursor at 0 on a new run, step list beside it. | TFV2-0135 TESTS; v3 flow 1 |
| loading | Skeleton, sr text "Loading your routine". | TFV2-0135 SPEC; v3 |
| empty | No steps: "This routine has no steps yet." + "Add two or three small steps. You can change them anytime." + "Edit the steps" (v3). | TFV2-0135 SPEC + TESTS |
| error | "Couldn't load the routine." + Retry. v3 adds "Your data is safe." | TFV2-0135 SPEC; v3 |
| offline | Banner "You're offline. Changes save when you're back." | TFV2-0123; v3 |
| success | Next step: cursor advances, the list word changes to Done. | TFV2-0135 TESTS |
| disabled | While paused, Done and Skip wait until Resume (v3 flow 4). | v3 |
| paused | "Paused" label. v3: "Paused. Your place is saved." + "Pick up whenever you're ready, today or later." Pause becomes Resume. | TFV2-0135 SPEC; v3 |
| finished | After the last step: "Finished". v3 panel: "That's your morning routine. Done: 5 · Skipped: 0. Every step you did counts." | TFV2-0135 SPEC + TESTS; v3 flow 7 |
| skipped | v3: "Skipped. That's allowed." No warning, no count of skips as failure. | v3 flow 3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0135) — these win where the v3 file differs
| EN | HE |
|---|---|
| This routine has no steps yet. | לשגרה הזאת עוד אין צעדים. |
| Add two or three small steps. You can change them anytime. | אפשר להוסיף שניים או שלושה צעדים קטנים. אפשר לשנות אותם בכל זמן. |
| Paused | מושהה |
| Finished | הסתיים |
| Couldn't load the routine. | לא הצלחנו לטעון את השגרה. |

### Full string table from `docs/design/v3/screens/web/routine-detail.html` (the ticket cites it as the string source)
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
| `rt.morning` | Morning | בוקר |
| `rd.back` | All routines | כל השגרות |
| `rd.sub` | One step at a time. Skip anything that doesn't fit today. No harm done. | צעד אחד בכל פעם. אפשר לדלג על כל מה שלא מתאים היום. שום נזק. |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `rd.step` | Step | צעד |
| `rd.of` | of | מתוך |
| `rs.2.t` | Take your meds with breakfast | לקחת את התרופות עם ארוחת הבוקר |
| `rs.2.n` | Blue box, top shelf. Breakfast can be small. | הקופסה הכחולה, במדף העליון. ארוחת הבוקר יכולה להיות קטנה. |
| `rt.about` | about | בערך |
| `unit.min` | min | דק׳ |
| `rd.paused.t` | Paused. Your place is saved. | מושהה. המקום שלך שמור. |
| `rd.paused.b` | Pick up whenever you're ready, today or later. | אפשר להמשיך מתי שתרצי, היום או אחר כך. |
| `rd.done` | Done, next step | בוצע, לצעד הבא |
| `rd.skip` | Skip this one | לדלג על זה |
| `rd.pause` | Pause | השהיה |
| `rd.backstep` | Back a step | צעד אחורה |
| `rd.fin.t` | That's your morning routine. | זו הייתה שגרת הבוקר שלך. |
| `rd.fin.done` | Done: | בוצעו: |
| `rd.fin.skipped` | Skipped: | דילגת: |
| `rd.fin.b` | Every step you did counts. | כל צעד שעשית נחשב. |
| `rd.fin.today` | Go to Today | למסך היום |
| `rd.all` | All steps | כל הצעדים |
| `rs.1.t` | Drink a glass of water | לשתות כוס מים |
| `rd.s.done` | Done | בוצע |
| `rd.s.now` | Now | עכשיו |
| `rs.3.t` | Open the curtains | לפתוח את הווילונות |
| `rd.s.next` | Up next | בהמשך |
| `rs.4.t` | Look at today's plan | להציץ בתוכנית של היום |
| `rs.5.t` | Pack your bag | לארוז את התיק |
| `rd.edit` | Edit the steps | עריכת הצעדים |
| `rd.empty.t` | This routine has no steps yet. | לשגרה הזאת עוד אין צעדים. |
| `rd.empty.b` | Add two or three small steps. You can change them any time. | אפשר להוסיף שניים או שלושה צעדים קטנים. אפשר לשנות אותם בכל זמן. |
| `rd.loading` | Loading your routine | טוען את השגרה שלך |
| `rd.error` | Couldn't load this routine. | לא הצלחנו לטעון את השגרה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `rd.coach` | If the morning feels heavy today, the water and the meds are the two that matter most. The rest can wait. | אם הבוקר מרגיש כבד היום, המים והתרופות הם שני הדברים החשובים. השאר יכול לחכות. |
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
| `rd.resume` | Resume | להמשיך |
| `rd.skipped` | Skipped. That's allowed. | דילגת. זה מותר. |
| `rd.donenote` | Nice. On to the next one. | יפה. לצעד הבא. |
| `rd.reopened` | Back to the previous step. | חזרנו לצעד הקודם. |
| `rd.s.skipped` | Skipped | דילגת |
| `rs.1.n` | There's a glass by the kettle. | יש כוס ליד הקומקום. |
| `rs.3.n` | Let some light in. That's the whole step. | להכניס קצת אור. זה כל הצעד. |
| `rs.4.n` | Just look. You don't have to change anything. | רק להסתכל. לא צריך לשנות כלום. |
| `rs.5.n` | Keys, wallet, laptop, charger. | מפתחות, ארנק, מחשב, מטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Step card is a surface: `--tp-paper`, `--tp-shadow-card`, radius `--tp-radius-xl`, padding `--tp-space-8` (v3 `.tp-surface`). Step title in the page-title size, `--tp-text-3xl` (v3 `.tp-page-title`).
- Primary `--tp-accent` / `--tp-on-accent`; Skip secondary; Pause and Back ghost.
- Paused notice in the info tone: `--tp-info-wash`, `--tp-info`. Finish panel: centred StatusPanel, gap `--tp-space-3`; no colour named in the ticket.
- List rows ≥56 px, radius `--tp-radius-sm` (TFV2-0097). Status words `--tp-text-sm`.
- Step counter and minutes `.tp-num`. Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Data: `routines.get` and `routines.getRun` (TFV2-0135 SPEC). Next: `routines.completeStep({ runId, stepIndex })` (TFV2-0076). Optimistic.
- v3 also names `skipStep`, `reopenStep`, `pause`, `resume`, `finish`. These are not in TFV2-0076 (see OPEN).
- Never auto-advance without a tap (TFV2-0135 DO_NOT).
- After a step changes, focus moves to the new step title so the screen reader reads it.
- The paused notice and the finish panel are `role="status"`.
- Step list words are text, not only icons.
- Step text is user text (`dir="auto"`). Hebrew: full mirror; numbers stay LTR.

### Motion
- Step advance: ≤250 ms (`--tp-dur-slow` 240 ms, `--tp-ease-out`; old step exits at 160 ms ease-in). Button press 120 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. The guided step on top, the step list below it (v3 flow 6). Buttons full width.
- **1280:** rail + wide page (`tp-page--wide`). v3 `Split`: guided step on the start side, step list beside it (aside column up to `--tp-coach-w`). Split is one column under 1024.
- Playwright: advance → finish, empty, at 390 and 1280, EN and HE (TFV2-0135 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0135 | Routine detail screen | MVP | |
| TFV2-0097 | ListRow | MVP | |
| TFV2-0076 | Routines backend | MVP | OPEN: storage authority |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN routine-detail-1: Where are routines stored (which source is the authority)? (TFV2-0076 OPEN; conflict #7)
- OPEN routine-detail-2: `routines.getRun`, skip, back a step, pause, resume and finish are not in TFV2-0076 (it has `startRun` and `completeStep` only). Which ticket builds them? Without them the paused state can't happen. (TFV2-0135 SPEC, v3 vs TFV2-0076)
- OPEN routine-detail-3: TFV2-0076 stores steps as plain strings. v3 shows a note and "about 5 min" per step. Keep them? (v3 flow 1 vs TFV2-0076 SPEC)
- OPEN routine-detail-4: The ticket lists "edit steps" as an action, but no edit screen or route is named. v3 has an "Edit the steps" link with no target. Where does it go? (TFV2-0135 SPEC)
- OPEN routine-detail-5: Copy differs. Ticket "Next step" vs v3 "Done, next step"; ticket "anytime" vs v3 "any time"; ticket error "Couldn't load the routine." vs v3 "Couldn't load this routine.". The design follows the ticket; confirm. (TFV2-0135 SPEC vs v3)
- OPEN routine-detail-6: The ticket gives only the words "Paused" and "Finished". The longer paused and finish copy, the Skip line and the step-list words come from v3 only. Confirm them. (v3 vs TFV2-0135 SPEC)
