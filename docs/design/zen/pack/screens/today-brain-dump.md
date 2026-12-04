# Brain dump — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/brain-dump` | TFV2-0126 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- App shell (TempoShell) per DESIGN › App screens: plain rail, paper page, glass top bar with the logo, page title and mascot status (28 px + word).
- No watercolour behind working content. Page titles may carry the woodblock texture; rows, inputs and body never.
- Motion ≤ 250 ms, transform and opacity only. Undo toast rises in 240 ms.

**Screen-specific:**

- A calm, wide text and voice area on paper. The proposal appears as ProposalCards. Messy input is welcomed in the copy.
- The brain dump is not a medical surface (Amit, 10 Aug): no crisis styling here unless the classifier routes to the crisis card.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/today-brain-dump.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/brain-dump` (`apps/web/app/(tempo)/brain-dump/page.tsx` exists on integration; `apps/web/components/brain-dump/brain-dump-client.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/brain-dump.html`
**Built by:** TFV2-0126 (screen) · TFV2-0073, TFV2-0074 (backend)

### Purpose
The person types everything on their mind, gets a proposed plan, and accepts, edits or rejects each line before anything goes onto Today.

### Who sees it and when
- Anyone signed in, from the rail or from Today's empty state ("Open brain dump") (v3 Today; TFV2-0124 TESTS).
- It is step two of the main click-path: Today → Brain dump → proposal → "Add N to Today" → back to Today (APP-FLOW §4).

### Components
- **Page head** (v3): title "Brain dump", sub "Everything. Any order. Fragments are fine."
- **Textarea field** (TFV2-0114; v3): label "What's on your mind?", help "Nothing goes onto your lists until you choose." The text stays no matter what.
- **Button, primary** "Turn this into a plan" (TFV2-0126 SPEC). The one primary action.
- **Secondary actions** (v3): "Plan again", "Say it instead", "Clear". See OPEN brain-dump-5.
- **Proposal section** (`?view=review`) (TFV2-0126 SPEC; v3): "Here's a plan", count "6 ideas", rule line, then one row per idea.
- **Proposal row** (v3 `ImportReview` + **Segmented** TFV2-0098): title (`dir="auto"`), minutes, reason ("You wrote 'card thing'"), Accept / Edit / Reject, and a status word ("Will be added", "Editing: type your change", "Left out"). Events show "Event · Fixed 16:00–16:45".
- **Add button** "Add to Today" (TFV2-0126 SPEC; v3 shows the count "Add 5 to Today") and "Start over".
- **UndoToast** (TFV2-0038): "Added to Today. You can undo for 5 minutes." with "Open Today".
- **StateEmpty**, **StateLoading**, **StateError**, **StateOffline** (TFV2-0120…0123).
- **CoachButton / CoachPanel** (TFV2-0203, TFV2-0200): the coach can see this page.

### States
| State | What shows | Source |
|---|---|---|
| default | Field with any saved draft, help line, "Turn this into a plan". | TFV2-0126 SPEC; v3 |
| loading | Planning: screen reader hears "Turning this into a plan"; the text stays. | v3 `StateLoading` |
| empty | No draft: "Start with whatever is loudest." + "Type a few words above…". | TFV2-0126 TESTS; v3 |
| error | "Couldn't make a plan just now." + "Your text is kept above. Try again when you're ready." + "Try again". | TFV2-0126 SPEC; v3 flow 6 |
| offline | Banner "You're offline. Your text is kept here. Making a plan needs a connection." Planning waits. | v3 flow 6 |
| review | `?view=review`: "Here's a plan", rule line, rows with Accept / Edit / Reject. | TFV2-0126 SPEC + TESTS |
| editing a row | Row title becomes editable; status "Editing: type your change"; "Done editing". | v3 strings |
| disabled | Add is disabled with zero accepted rows: "Nothing accepted yet. Accept a line to add it." | TFV2-0126 TESTS; v3 flow 4 |
| success | Toast "Added to Today. You can undo for 5 minutes." + Undo + "Open Today". | TFV2-0126 SPEC + TESTS |
| undo | "Undone. Nothing was added." | v3 strings |

### Visible strings (EN / HE)

### From the ticket (TFV2-0126) — these win where the v3 file differs
| EN | HE |
|---|---|
| What's on your mind? | מה יש לך בראש? |
| Everything. Any order. Fragments are fine. | הכול. בכל סדר. גם חצאי משפטים זה בסדר. |
| Turn this into a plan | להפוך את זה לתוכנית |
| Here's a plan | הנה תוכנית |
| Accept, edit or reject each line. Nothing is added until you tap Add. | לאשר, לערוך או לדחות כל שורה. שום דבר לא נוסף עד שתלחצי על הוספה. |
| Add to Today | להוסיף להיום |
| Nothing goes onto your lists until you choose. | שום דבר לא נכנס לרשימות שלך עד שתבחרי. |
| Added to Today. You can undo for 5 minutes. | נוסף להיום. אפשר לבטל במשך 5 דקות. |
| Couldn't make a plan just now. | לא הצלחנו ליצור תוכנית כרגע. |

### Full string table from `docs/design/v3/screens/web/brain-dump.html` (the ticket cites it as the string source)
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
| `bd.title` | Brain dump | פריקת מחשבות |
| `bd.sub` | Everything. Any order. Fragments are fine. | הכול. בכל סדר. גם חצאי משפטים זה בסדר. |
| `bd.offline` | You're offline. Your text is kept here. Making a plan needs a connection. | אין חיבור כרגע. הטקסט שלך נשמר כאן. כדי ליצור תוכנית צריך חיבור. |
| `bd.label` | What's on your mind? | מה יש לך בראש? |
| `bd.help` | Nothing goes onto your lists until you choose. | שום דבר לא נכנס לרשימות שלך עד שתבחרי. |
| `bd.plan` | Turn this into a plan | להפוך את זה לתוכנית |
| `bd.replan` | Plan again | לתכנן שוב |
| `bd.say` | Say it instead | להגיד בקול |
| `bd.clear` | Clear | ניקוי |
| `bd.empty.t` | Start with whatever is loudest. | להתחיל ממה שהכי רועש. |
| `bd.empty.b` | Type a few words above. Tempo turns them into a short plan you can check, line by line. | להקליד כמה מילים למעלה. Tempo יהפוך אותן לתוכנית קצרה שאפשר לבדוק שורה אחרי שורה. |
| `bd.loading` | Turning this into a plan | הופכים את זה לתוכנית |
| `bd.err.t` | Couldn't make a plan just now. | לא הצלחנו ליצור תוכנית כרגע. |
| `bd.err.b` | Your text is kept above. Try again when you're ready. | הטקסט שלך נשמר למעלה. אפשר לנסות שוב מתי שתרצי. |
| `bd.try` | Try again | לנסות שוב |
| `bd.rev` | Here's a plan | הנה תוכנית |
| `bd.ideas` | ideas | רעיונות |
| `bd.rev.help` | Accept, edit or reject each line. Nothing is added until you tap Add. | לאשר, לערוך או לדחות כל שורה. שום דבר לא נוסף עד שתלחצי על הוספה. |
| `bd.r1` | Call the bank about the card | להתקשר לבנק לגבי הכרטיס |
| `bd.accept` | Accept | אישור |
| `bd.edit` | Edit | עריכה |
| `bd.reject` | Reject | דחייה |
| `unit.min` | min | דק׳ |
| `bd.r1.why` | You wrote “card thing” | כתבת ״עניין הכרטיס״ |
| `import.keep` | Will be added | יתווסף |
| `bd.r2` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `bd.r2.why` | Best in the morning | הכי טוב בבוקר |
| `bd.r3` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `bd.r4` | Buy moving boxes | לקנות קרטונים למעבר |
| `bd.r4.why` | Errand | סידור |
| `import.drop` | Left out | לא ייכנס |
| `bd.r5` | Dentist check-up, moved to 16:00 | בדיקה אצל רופא השיניים, הוזזה ל־16:00 |
| `bd.r5.kind` | Event · Fixed | אירוע · קבוע |
| `bd.r6` | Pick a gift for Mum's birthday | לבחור מתנה ליום ההולדת של אמא |
| `bd.r6.why` | Birthday is Saturday | יום ההולדת בשבת |
| `bd.add.a` | Add | להוסיף |
| `bd.add.b` | to Today | להיום |
| `bd.over` | Start over | להתחיל מחדש |
| `bd.none` | Nothing accepted yet. Accept a line to add it. | עדיין לא אושר כלום. אפשר לאשר שורה כדי להוסיף אותה. |
| `bd.addedNote` | Added to Today. You can undo for 5 minutes. | נוסף להיום. אפשר לבטל במשך 5 דקות. |
| `bd.open` | Open Today | לפתוח את היום |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| `coach.hello` | I can see this page. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | אני רואה את הדף הזה. אפשר לבקש ממני לתכנן, להקטין או לסדר. שום דבר לא משתנה עד שתאשרי. |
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
| `bd.ph [placeholder]` | Type it all out, or tap the mic and say it. | להקליד הכול, או ללחוץ על המיקרופון ולהגיד. |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `coach.close [aria-label]` | Close coach | סגירת המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.voice [aria-label]` | Talk with voice | לדבר בקול |
| `composer.send [aria-label]` | Send | שליחה |
| `tab.label [aria-label]` | Main | ראשי |
| `import.edit` | Editing: type your change | עריכה: הקלידי את השינוי |
| `bd.added` | Added to Today | נוסף להיום |
| `bd.undone` | Undone. Nothing was added. | בוטל. שום דבר לא נוסף. |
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
| `switch.off` | Off | כבוי |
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

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `bd.text`, `top.back`, `st.offline`, `st.safe`, `st.retry`, `block.add`, `block.options`, `task.more`

### Design tokens used
- Page `--tp-paper` within the shell; field outline `--tp-line-control`, radius `--tp-radius-md`; text `--tp-ink`, help `--tp-ink-muted`.
- Primary button `--tp-accent` / `--tp-on-accent`, once. Add and Start over are secondary.
- Proposal rows on `--tp-paper` with a `--tp-line` border, radius `--tp-radius-md`; a row being edited gets a dashed `--tp-line-strong` outline (v3 `.tp-import-row`); segmented track `--tp-sunken`, selected `--tp-accent-wash` (TFV2-0098). "Left out" row in `--tp-ink-subtle`; "Will be added" with `--tp-done` + word.
- Minutes and times in `--tp-font-mono` (`tp-num`).
- Toast glass `--tp-glass` / `--tp-glass-solid`, `--tp-shadow-float`. Offline `--tp-caution-wash`; error `--tp-danger`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Typing → `brainDumps.saveDraft({ rawText })`; load → `brainDumps.getDraft()` (TFV2-0126 SPEC).
- "Turn this into a plan" → `brain_dump.prioritize`; nothing is written yet (TFV2-0074).
- Accept / Edit / Reject per row is local until Add. The Add count follows accepted and edited rows (v3 flow 4).
- Add → `brain_dump.acceptPlan`; Undo within 5 minutes (TFV2-0126 MUTATES + SPEC).
- Each row's choice is a radio group (Segmented); arrows move it and swap in RTL (TFV2-0098).
- Loading uses `role="status"`; the toast is `aria-live=polite`. Focus moves to "Here's a plan" when the proposal opens.
- No JSON is shown anywhere (TFV2-0126 DO_NOT).
- Hebrew: full mirror; rows `dir="auto"` (TFV2-0126 SPEC).

### Motion
- Proposal rows enter once at `--tp-dur-slow` (240 ms), ≤250 ms (TFV2-0126 SPEC). Toast rises 240 ms, exits 160 ms. Button press 120 ms (DESIGN §7).
- Reduced motion: instant; no skeleton shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom, coach button above it. Rows stack: title, then meta, then the Accept / Edit / Reject control at full width. Add is full width. No sideways scroll.
- **1280:** rail + centred paper (max 760) + docked coach when open. Row control sits inline at the row end.
- Playwright: type → plan → accept → add → undo, plus empty and error, at 390 and 1280, EN and HE (TFV2-0126 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0126 | Screen: Brain dump (with proposal) | MVP | OPEN: model vs rules |
| TFV2-0073 | Brain-dump input + parse | MVP | |
| TFV2-0074 | Brain-dump prioritize → accept | MVP | OPEN: model vs rules |

### OPEN
- OPEN brain-dump-1: Is the proposal written by the model or by rules, and is there an auto-apply threshold? (TFV2-0126 OPEN; TFV2-0074 OPEN, conflict #6)
- OPEN brain-dump-2: The screen saves a draft with `brainDumps.saveDraft({ rawText })`, but TFV2-0073 says the raw dump is RAM-only and never stored. Is the draft kept or not? (TFV2-0126 SPEC vs TFV2-0073 GOAL; APP-FLOW §9 "whether a brain dump is kept as a page")
- OPEN brain-dump-3: The ticket names `brain_dump.prioritize` / `acceptPlan`; v3 names `coach.planFromDump` / `tasks.createFromProposal` / `tasks.removeMany`. The design follows the ticket. Which call does Undo use? (TFV2-0126 MUTATES vs v3 actions)
- OPEN brain-dump-4: The add button: the ticket says "Add to Today"; v3 shows a live count "Add 5 to Today". Which label? (TFV2-0126 SPEC vs v3 flow 4)
- OPEN brain-dump-5: "Say it instead" (voice) is in v3 only. Voice is Gen 1. Does it show at MVP? Also confirm "Plan again", "Clear" and "Start over". (v3 vs TFV2-0126 SPEC)
- OPEN brain-dump-6: The loading, offline, editing and undo copy come only from the v3 file. Confirm. (v3)
- OPEN brain-dump-7: What happens if planning fails: v3 says "Try again"; APP-FLOW §7 says it falls back to a rule-based local split (EXTRAPOLATED). Which? (APP-FLOW §7 vs v3 flow 6; TFV2-0126 DO_NOT "call the model without a fallback")
