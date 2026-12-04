# Daily note — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (bare)/daily-note` | TFV2-0125 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The editor is plain paper, max 760 px, with Newsreader page titles (texture allowed) and Source Sans body (never textured).
- Blocks (task, event, habit, nag) are quiet paper cards with a hairline. No washes inside the editor.
- The slash menu and command palette are liquid glass with a solid fallback.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/notes-daily-note.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/daily-note` (`apps/web/app/(bare)/daily-note/page.tsx`, exists on integration; `components/today/daily-note-client.tsx` not on integration) · **Layout:** Bare (no rail, coach or tab bar) · **v3 file:** `docs/design/v3/screens/web/daily-note.html`
**Built by:** TFV2-0125 (screen) · TFV2-0124 (Today screen, shared daily-page parts) · TFV2-0075 (backend)

### Purpose
A person opens today's page in a quiet focus view, accepts the Daily template once, and writes the day's sections.

### Who sees it and when
- A signed-in person who opens `/daily-note` (APP-FLOW §1, Flow group; placeholder today).
- PRD F-05/F-06: the daily page is made from the Daily template on first open; one tap accepts.
- The date comes from the URL, today by default. "Today" in the top bar goes back to the full Today screen (v3 flow 1, 5).

### Components
- **Bare top bar** (v3 `MobileTopBar`): "Today" link back, title "Daily note", "Saved", theme toggle. Glass.
- **Page** (TFV2-0124 parts / TFV2-0027 editor): title as a date, meta tag "daily".
- **TemplateBlock** offer (v3; same block as TFV2-0047): "Use the Daily template?", what it adds, "Use template" (the one primary) and "Not now".
- **Sections after accept** (v3): Intention, Energy, Top three, Time blocks, Notes, End of day ("One thing that went okay today:"). Each with a BlockHandle (TFV2-0035).
- **EnergyBlock / Dial** (TFV2-0124 copy "How is your energy right now?"; v3 Quiet / Steady / Push).
- **TaskBlock / TaskRow** (TFV2-0042, shared component).
- **Backlinks** "Linked here" (TFV2-0044, shared component).
- **Offline banner** (StateOffline TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Date title and the day's sections, all editable. "Saved" in the top bar. | TFV2-0125 SPEC; v3 flow 3 |
| loading | Skeleton; v3 label "Loading your daily page". | TFV2-0125 SPEC; v3 |
| empty | No blocks yet: the template offer, "Use template" and "Not now". | TFV2-0125 SPEC + TESTS |
| error | "Couldn't load today's page." plus Retry. | TFV2-0125 SPEC + TESTS |
| offline | Banner; the page stays editable and syncs later. | TFV2-0125 SPEC; v3 flow 6 |
| success | "Saved" in the top bar after each save. After accept, the sections appear and the offer never returns. | TFV2-0125 SPEC + TESTS |
| disabled | n/a. | TFV2-0125 |
| plain (offer dismissed) | "Not now" leaves a blank editor. | TFV2-0125 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0125) — these win where the v3 file differs
| EN | HE |
|---|---|
| Use the Daily template? | להשתמש בתבנית היום? |
| Use template | להשתמש בתבנית |
| Not now | לא עכשיו |
| One thing that went okay today: | דבר אחד שהלך בסדר היום: |
| Couldn't load today's page. | לא הצלחנו לטעון את הדף של היום. |
| Saved | נשמר |

### Full string table from `docs/design/v3/screens/web/daily-note.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגו לתוכן |
| `nav.today` | Today | היום |
| `dn.top` | Daily note | דף יומי |
| `dn.saved` | Saved | נשמר |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `dn.title` | Monday, 12 October | יום שני, 12 באוקטובר |
| `tag.daily` | daily | יומי |
| `dn.from` | Made from the Daily template | נוצר מתבנית היום |
| `dn.h.int` | Intention | כוונה |
| `dn.h.energy` | Energy | אנרגיה |
| `dn.energy.q` | How is your energy right now? | איך האנרגיה שלך עכשיו? |
| `en.quiet` | Quiet | שקט |
| `en.quiet.h` | low battery | סוללה נמוכה |
| `en.steady` | Steady | יציב |
| `en.steady.h` | usual pace | קצב רגיל |
| `en.push` | Push | דחיפה |
| `en.push.h` | full tank | מלא כוח |
| `dn.h.top` | Top three | שלוש החשובות |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `dn.h.time` | Time blocks | בלוקי זמן |
| `dn.tb1` | Focus: slides | ריכוז: שקפים |
| `kind.fixed` | Fixed | קבוע |
| `dn.tb2` | Walk outside | הליכה בחוץ |
| `kind.flex` | Flexible | גמיש |
| `dn.h.notes` | Notes | הערות |
| `dn.h.end` | End of day | סוף היום |
| `dn.p.end` | One thing that went okay today: | דבר אחד שהלך בסדר היום: |
| `bl.head` | Linked here | מקושר לכאן |
| `nav.week` | Week 42 | שבוע 42 |
| `dn.bl1` | Monday: slides for Thursday, then the lease email. | יום שני: שקפים ליום חמישי, ואז המייל על החוזה. |
| `dn.tpl.title` | Use the Daily template? | להשתמש בתבנית היום? |
| `dn.tpl.desc` | It adds a few quiet sections. You can delete any of them. | היא מוסיפה כמה חלקים שקטים. אפשר למחוק כל אחד מהם. |
| `dn.tpl.a1` | Intention | כוונה |
| `dn.tpl.a2` | Energy check-in | בדיקת אנרגיה |
| `dn.tpl.a3` | Top three tasks | שלוש המשימות החשובות |
| `dn.tpl.a4` | End of day | סוף היום |
| `dn.tpl.use` | Use template | להשתמש בתבנית |
| `dn.tpl.no` | Not now | לא עכשיו |
| `dn.empty.hint` | Or just start typing. A page can be one line. | או פשוט להתחיל להקליד. דף יכול להיות שורה אחת. |
| `dn.loading` | Loading your daily page | טוען את הדף היומי שלך |
| `dn.error` | Couldn't load today's page. | לא הצלחנו לטעון את הדף של היום. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `dn.p.int` | One calm thing at a time. Slides first, then the Moving checklist after lunch. | דבר רגוע אחד בכל פעם. קודם השקפים, ואחרי הצהריים רשימת המעבר. |
| `dn.p.notes` | Dana sent photos of the kitchen. Measure the fridge gap before Saturday. flat | דנה שלחה תמונות של המטבח. למדוד את הרווח למקרר לפני שבת. דירה |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `block.add [aria-label]` | Add a block below | הוספת בלוק מתחת |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: הזזה, העתקה, מחיקה |
| `task.more [aria-label]` | Edit this task | עריכת המשימה |
| `dn.end.label [aria-label]` | One thing that went okay today | דבר אחד שהלך בסדר היום |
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

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `rail.label`, `rail.search`, `rail.pages`, `rail.library`, `nav.plan`, `nav.dump`, `nav.coach`, `nav.history`, `nav.tasks`, `nav.calendar`, `nav.notes`, `nav.journal`, `nav.habits`, `nav.routines`, `nav.goals`, `nav.projects`, `nav.moving`, `nav.weekend`, `nav.checklist`, `nav.talk`, `nav.newpage`, `nav.dyslexia`, `nav.settings`, `top.menu`, `top.avatar`, `top.search`, `top.back`, `coach.open`, `coach.name`, `coach.sub`, `coach.close`, `composer.label`, `composer.ph`, `composer.voice`, `composer.send`, `tab.label`, `tab.tasks`, `tab.pages`, `tab.cal`, `tab.more`

### Design tokens used
- Ground `--tp-ground` behind; paper `--tp-paper`, max `--tp-paper-max`; ink `--tp-ink`, muted `--tp-ink-muted`.
- Top bar `--tp-glass`, `--tp-glass-blur`, `--tp-glass-saturate`, `--tp-glass-line`, height `--tp-topbar-h`.
- Title `--tp-font-serif`; section headings `--tp-text-lg`; body `--tp-font-sans`, text ≥13 px.
- Offer card radius `--tp-radius-lg`, `--tp-shadow-card`; "Use template" `--tp-accent` / `--tp-on-accent`.
- Energy dial: `--tp-sunken` track, `--tp-accent-wash` chosen. Done task `--tp-done`.
- Times in `.tp-num` (`--tp-font-mono`). Contrast ≥4.5:1; target ≥24 px (TFV2-0125 NUMBERS).

### Interactions, keyboard and screen reader
- Load: `pages.getDaily({ date })` and the backlinks query (TFV2-0125 SPEC). See OPEN on both names.
- Use template: applies the Daily template with fresh block ids; the offer never shows again (TFV2-0125 SPEC + DO_NOT).
- Not now: blank editor. Edit a section: saves on its own (journal save, TFV2-0075).
- Tick a task: struck through at once, Undo for 5 minutes (v3 flow 4).
- "Today" link: back to `/today`.
- Keyboard: Tab order top bar → offer (Use template → Not now) or the sections in order. Dial is a radiogroup; arrows swap in RTL.
- Screen reader: date title is the `<h1>`; "Saved" is announced politely; error is `role="alert"`.
- Hebrew: full mirror (TFV2-0125 SPEC). User text `dir="auto"`.

### Motion
- Template insert ≤250 ms (TFV2-0125 SPEC): sections fade and drop in once (`--tp-dur-slow` 240 ms, `--tp-ease-out`). Button press 120 ms. Check pop 180 ms.
- Reduced motion: sections appear at once; no shimmer.

### Layout at 390 px and 1280 px
- **390:** paper full width with a `--tp-space-4` gutter. No tab bar, no coach button. Offer card full width.
- **1280:** paper centred on the ground, max 760. No rail and no coach.
- Breakpoints 390 / 768 / 1024 / 1280 (TFV2-0125 SPEC). Playwright: offer → accept → sections → save at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0125 | Daily note screen | MVP | |
| TFV2-0124 | Today screen | MVP | OPEN: Next-up / energy backend |
| TFV2-0075 | Journal + daily note backend | MVP | OPEN: storage authority |

### OPEN
- OPEN daily-note-1: Where are daily-note sections stored: in notes, or a `journalEntries` table? (TFV2-0075 OPEN, conflict #7)
- OPEN daily-note-2: The ticket reads `pages.getDaily`, but no `pages` module exists (the WeekStrip ticket says so; the clone has `notes.getPeriodPage` / `notes.ensurePeriodPage` and `dayPlans.getForDate`). Which query loads the daily page? (TFV2-0125 SPEC vs TFV2-0095 SPEC)
- OPEN daily-note-3: The ticket says `pages.backlinks` in SPEC but `notes.backlinks` in MUTATES. Confirm `notes.backlinks`. (TFV2-0125)
- OPEN daily-note-4: The energy pick in v3 calls `energy.log`, which does not exist on integration. Which backend logs energy here? (TFV2-0124 OPEN)
- OPEN daily-note-5: The Hebrew offer title differs: TFV2-0125 says "להשתמש בתבנית היום?" and TFV2-0047 says "להשתמש בתבנית היומית?". Which one? (TFV2-0125 vs TFV2-0047)
- OPEN daily-note-6: v3's screen map marks this route as moved (inventory said `(tempo)`). The ticket keeps `(bare)`. Confirm the Bare layout. (v3 screen-map row)
- OPEN daily-note-7: Should ticking a task here offer Undo for 5 minutes (v3 flow 4)? The ticket does not name task ticking. (v3 vs TFV2-0125)
