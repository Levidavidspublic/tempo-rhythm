# Task sheet — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `apps/web/components/tasks/TaskSheet.tsx` | TFV2-0129 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Task rows are at least 44 px: title, minutes in IBM Plex Mono, tag. Done rows strike through at once and show the Undo toast.
- No red for lateness and no "overdue" (RULES R5). Due times are neutral ink.
- Kanban cards move with buttons; the card slides 180 ms between columns (EXTRAPOLATED, earlier marked OPEN).
- Nags show only the user's own words: no emoji, no icon (RULES R6).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-task-sheet.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** no route of its own. `?task=<id>` on any (tempo) route opens it (`apps/web/components/tasks/TaskSheet.tsx` + `task-sheet-form.tsx`, not on integration) · **Layout:** sheet over the current TempoShell screen: bottom sheet under 900 px, centred dialog at 900 px and up · **v3 file:** `docs/design/v3/screens/web/task-sheet.html`
**Built by:** TFV2-0129 (screen) · TFV2-0111, TFV2-0112 (superseded by `packages/ui/src/primitives/Field.tsx`), TFV2-0113, TFV2-0114, TFV2-0115, TFV2-0116, TFV2-0117, TFV2-0118 (components) · TFV2-0065, TFV2-0077 (backend)

### Purpose
A person edits one task's details, or writes a new one, and can ask Tempo to nag them about it in their own words.

### Who sees it and when
- A signed-in person who taps a task's edit button on Today, Tasks or Plan (v3 header; APP-FLOW §3 "tap task → Task sheet: edit, delete with undo").
- Kanban cards open it too (v3 `project-kanban.html`: open a card → TaskSheet).
- Opened empty, it is a new task (TFV2-0129 SPEC).
- PRD F-60: the sheet is where a nag is attached to a task ("Nag me about this").

### Components
- **Sheet / dialog** (TFV2-0129 SPEC; v3 `MobileSheet`, glass): title "Edit task", Close button. Focus moves in and stays inside.
- **Form** (TFV2-0111): width up to 68ch; actions slot at the end.
- **Field** (`primitives/Field.tsx`, replaces TFV2-0112): label, help, error for each field.
- **TextInput** (TFV2-0113): the task title, `dir="auto"`. Day and Time fields in v3.
- **Select** (TFV2-0115): "How long" in v3 (10 min, 15 min, 25 min, 45 min, 1 hour).
- **Radio** (TFV2-0118): "This time is" Fixed / Flexible in v3.
- **Segmented** "Energy it needs" Quiet / Steady / Push (v3; TFV2-0098 pattern).
- **Switch** (TFV2-0116): "Nag me about this", with the visible word On / Off.
- **Textarea** (TFV2-0114): the nag phrase ("What should it say?") and Notes, both `dir="auto"`.
- **Checkbox** (TFV2-0117): in the ticket's Depends; the v3 sheet shows no checkbox field. See OPEN.
- **Buttons**: "Save" (the one primary), Cancel (ghost), Delete (danger ghost, v3). Button TFV2-0032 (shared component).
- **Background**: the screen behind stays visible; the ticket names a "Today" group behind it (TFV2-0129 SPEC).
- **Offline banner** inside the sheet (StateOffline TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Fields prefilled from the task. Save, Cancel, Delete. | TFV2-0129 SPEC + TESTS |
| loading | Skeleton inside the sheet; v3 label "Loading this task". | TFV2-0129 SPEC; v3 |
| empty | New task: a blank form. | TFV2-0129 SPEC + TESTS |
| invalid | Save with an empty title: field error under the title and `aria-invalid`. Nothing is sent. | TFV2-0129 TESTS + DO_NOT |
| error | "Couldn't load the task." plus Retry, inside the sheet. | TFV2-0129 SPEC |
| offline | Banner inside the sheet; edits save when back (v3). | TFV2-0129 SPEC; v3 |
| success | Save: a toast; the sheet closes and the row updates in place. | TFV2-0129 TESTS; v3 flow 4 |
| disabled | The nag switch can't turn on with no phrase; the reason shows under it ("Add a phrase first…" in v3). | v3 flow 3; TFV2-0077 |
| nag form open | "Nag me about this" reveals the phrase field. | TFV2-0129 TESTS |
| undo | Delete closes the sheet, removes the row, Undo for 5 minutes (v3; `tasks.remove` / `tasks.restore` in TFV2-0065). | v3 flow 5; APP-FLOW §3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0129) — these win where the v3 file differs
| EN | HE |
|---|---|
| Edit task | עריכת משימה |
| Couldn't load the task. | לא הצלחנו לטעון את המשימה. |
| Nag me about this | לנדנד לי על זה |
| Today | היום |

### Full string table from `docs/design/v3/screens/web/task-sheet.html` (the ticket cites it as the string source)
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
| `ts.crumb` | Edit task | עריכת משימה |
| `ts.bg.title` | Today | היום |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| `coach.hello` | I can see this page. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | אני רואה את הדף הזה. אפשר לבקש ממני לתכנן, להקטין או לסדר. שום דבר לא משתנה עד שתאשרי. |
| `composer.label` | Message the coach | הודעה למאמן |
| `ts.title` | Edit task | עריכת משימה |
| `ts.offline` | You're offline. Your edits save when you're back. | אין חיבור כרגע. העריכות יישמרו כשתחזרי לרשת. |
| `ts.loading` | Loading this task | טוען את המשימה |
| `ts.error` | Couldn't load this task. | לא הצלחנו לטעון את המשימה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `ts.name` | Task | משימה |
| `ts.date` | Day | יום |
| `ts.time` | Time | שעה |
| `ts.len` | How long | כמה זמן |
| `ts.o10` | 10 min | 10 דק׳ |
| `ts.o15` | 15 min | 15 דק׳ |
| `ts.o25` | 25 min | 25 דק׳ |
| `ts.o45` | 45 min | 45 דק׳ |
| `ts.o60` | 1 hour | שעה |
| `ts.kind` | This time is | השעה הזו |
| `kind.fixed` | Fixed | קבוע |
| `ts.fixed.h` | stays put | נשאר במקום |
| `kind.flex` | Flexible | גמיש |
| `ts.flex.h` | can move if the day changes | יכול לזוז אם היום משתנה |
| `ts.energy` | Energy it needs | כמה אנרגיה זה דורש |
| `en.quiet` | Quiet | שקט |
| `en.steady` | Steady | יציב |
| `en.push` | Push | דחיפה |
| `ts.nag` | Nag me about this | להציק לי על זה |
| `ts.nag.h` | A reminder in your own words. Tempo never writes them for you. | תזכורת במילים שלך. Tempo אף פעם לא כותב אותן במקומך. |
| `switch.off` | Off | כבוי |
| `ts.phrase` | What should it say? | מה התזכורת תגיד? |
| `ts.phrase.help` | Acronyms and in-jokes are fine. It's only for you. | ראשי תיבות ובדיחות פרטיות זה בסדר. זה רק בשבילך. |
| `ts.phrase.err` | Add a phrase first. A nag needs your own words before it can switch on. | קודם להוסיף משפט. תזכורת צריכה את המילים שלך לפני שאפשר להפעיל אותה. |
| `ts.notes` | Notes | הערות |
| `ts.notes.v` | Outline, one slide, check the numbers with Dana. | מבנה, שקף אחד, לבדוק את המספרים עם דנה. |
| `ts.save` | Save | שמירה |
| `ts.cancel` | Cancel | ביטול |
| `ts.delete` | Delete | מחיקה |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.search [aria-label]` | Search | חיפוש |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `task.more [aria-label]` | Edit this task | עריכת המשימה |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `coach.close [aria-label]` | Close coach | סגירת המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.voice [aria-label]` | Talk with voice | לדבר בקול |
| `composer.send [aria-label]` | Send | שליחה |
| `ts.close [aria-label]` | Close | סגירה |
| `task.slides [value]` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `ts.phrase.v [value]` | Slides!! Dana's waiting, you've got this | שקפים!! דנה מחכה, את יכולה |
| `tab.label [aria-label]` | Main | ראשי |
| `ts.deleted` | Task deleted | המשימה נמחקה |
| `ts.saved` | Saved | נשמר |
| `ts.new` | New task | משימה חדשה |
| `ts.needPhrase` | Add a phrase first. A nag needs your own words before it can switch on. | קודם להוסיף משפט. תזכורת צריכה את המילים שלך לפני שאפשר להפעיל אותה. |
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

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `top.back`, `st.offline`, `block.add`, `block.options`

### Design tokens used
- Sheet: `--tp-glass` with `--tp-glass-solid` fallback, `--tp-glass-blur`, `--tp-glass-saturate`, `--tp-glass-edge`, `--tp-shadow-modal`, radius `--tp-radius-xl` top corners. Scrim `--tp-scrim` behind.
- Inputs, select, textarea: radius `--tp-radius-md`, outline `--tp-line-control`, error `--tp-danger` (TFV2-0113–0115).
- Switch track `--tp-sunken`, on `--tp-accent`; visible word On / Off (TFV2-0116).
- Save `--tp-accent` / `--tp-on-accent`; Delete text `--tp-danger`.
- Form width `--tp-measure` (68ch) (TFV2-0111). Times in `.tp-num`.
- Focus `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`; targets `--tp-touch`.

### Interactions, keyboard and screen reader
- Open: `tasks.get({ id })` and `nags.getForTarget({ taskId })` (TFV2-0129 SPEC).
- Save: validates first, then saves the fields and shows a toast. The ticket names no save mutation; v3 uses `tasks.update`.
- "Nag me about this": reveals the phrase field. With no accepted phrase the switch cannot turn on (TFV2-0077 error `enable_without_phrase`).
- Delete (v3): `tasks.remove`, Undo `tasks.restore` within 5 minutes (TFV2-0065).
- Cancel or Esc closes without saving. Focus returns to the button that opened the sheet (v3 flow 4, 6).
- Keyboard: Tab stays inside the sheet. Radio and Segmented use arrows (swapped in RTL for Segmented). Enter in a field submits.
- Screen reader: `role="dialog"` with `aria-labelledby` the title. Field errors are linked with `aria-describedby`. Switch is `role="switch"` with `aria-checked`.
- Hebrew: full mirror; title `dir="auto"` (TFV2-0129 SPEC).

### Motion
- Sheet slide ≤250 ms (TFV2-0129 SPEC): bottom sheet rises (`--tp-dur-slow` 240 ms, `--tp-ease-out`), exits 160 ms with `--tp-ease-in`. Dialog fades and scales. Switch thumb ≤250 ms. Toast 240 ms.
- Reduced motion: the sheet appears and closes at once.

### Layout at 390 px and 1280 px
- **390:** bottom sheet over the screen, full width, scrolls inside itself. Save / Cancel / Delete at the end of the form.
- **1280:** centred dialog over the screen with a scrim. Form max 68ch.
- The switch point is 900 px (TFV2-0129 SPEC), which is not one of the DESIGN §8 breakpoints. See OPEN.
- Playwright: open → edit → save, empty → new, error, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0129 | Task sheet | MVP | |
| TFV2-0111 | Form | MVP | |
| TFV2-0112 | Field | MVP | Superseded by `primitives/Field.tsx` |
| TFV2-0113 | TextInput | MVP | |
| TFV2-0114 | Textarea | MVP | |
| TFV2-0115 | Select | MVP | |
| TFV2-0116 | Switch | MVP | |
| TFV2-0117 | Checkbox | MVP | |
| TFV2-0118 | Radio | MVP | |
| TFV2-0065 | Tasks soft delete, carry-over, move-to-day (backend) | MVP | |
| TFV2-0077 | Nags + nag phrase (backend) | MVP | OPEN: delivery channel |

### OPEN
- OPEN task-sheet-1: `tasks.get` and `nags.getForTarget` are not in `convex/` on the clone, and no ticket in the pack adds them. Which backend loads the task and its nag? (TFV2-0129 MUTATES)
- OPEN task-sheet-2: Which mutation does Save call? The ticket names none. v3 uses `tasks.update({ id, patch })`; TFV2-0065 only defines `tasks.update({ taskId, dueAt })`. (TFV2-0129 vs v3 vs TFV2-0065)
- OPEN task-sheet-3: Is Delete with 5-minute Undo part of this sheet? v3 and APP-FLOW have it; the ticket does not mention it. (v3 flow 5; APP-FLOW §3 vs TFV2-0129)
- OPEN task-sheet-4: Which fields does the sheet have? The ticket says "edit fields". v3 has title, day, time, length, Fixed / Flexible, energy and notes. Confirm the v3 set. (TFV2-0129 vs v3)
- OPEN task-sheet-5: Turning the nag on: v3 calls `nags.upsert`, which does not exist; TFV2-0077 has `create`, `addPhrase` and `setEnabled`. Which calls does the sheet make? (v3 header vs TFV2-0077)
- OPEN task-sheet-6: The sheet switches at 900 px, which is not a DESIGN §8 breakpoint (768 / 1024). Keep 900? (TFV2-0129 SPEC vs DESIGN §8)
- OPEN task-sheet-7: Where is the Checkbox (TFV2-0117) used in the sheet? v3 shows none. (TFV2-0129 DEPENDS)
- OPEN task-sheet-8: The ticket's error copy is "Couldn't load the task."; v3 has "Couldn't load this task. Your data is safe." Confirm the ticket copy. (TFV2-0129 SPEC vs v3)
- OPEN task-sheet-9: Which channels deliver a nag beyond in-app? (TFV2-0077 OPEN, conflict #11)
