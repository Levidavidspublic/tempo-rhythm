# Page editor — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/notes/[id]` | TFV2-0062 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/notes-page-editor.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/notes/[id]` (`apps/web/app/(tempo)/notes/[id]/page.tsx` + `components/notes/NotesScreen.tsx` + `components/notes/PageEditorView.tsx`, all exist on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/page-editor.html` (reference for every block: `page-blocks.html`)
**Built by:** TFV2-0062 (screen) · TFV2-0021, TFV2-0027, TFV2-0035, TFV2-0036, TFV2-0044 (components) · Topbar TFV2-0023, TabBar TFV2-0025, CoachButton TFV2-0203 (shared components named in STEPS) · no backend ticket in the pack (reads `notes.get` / `notes.getSafe`, `notes.backlinks`; saves `notes.update`; ticks `tasks.toggleCompletion`)

### Purpose
A person reads and writes one Markdown page, with tasks and other blocks drawn in place, and it saves on its own.

### Who sees it and when
- A signed-in person who opens a page from the Notes list, the rail page tree, a `[[link]]`, or "Linked here" (TFV2-0044 row click).
- After New page and a template choice, the new page lives here (APP-FLOW §3: "/notes/id: text plus drawn blocks").
- `/p/[pageId]` only redirects here (v3 `page-blocks.html` header).

### Components
- **TempoShell** (TFV2-0021): rail, topbar, paper, coach slot.
- **Topbar** (TFV2-0023, shared component): breadcrumb and "Saved".
- **NotesScreen + PageEditorView / PageEditor** (TFV2-0027): CodeMirror with live `remark-gfm` preview. Blocks draw as elements. JSON is never shown.
- **BlockHandle** (TFV2-0035): on every block, "Add a block below" and "Block options: move, copy, delete". Options menu: Move up, Move down, Duplicate, Delete. Never drag-only. Hidden under 768 (DESIGN §8).
- **SlashMenu** (TFV2-0036): `/` on an empty line. Group "Tempo blocks" and "Text". Filter, arrows, Enter, Esc.
- **Backlinks** (TFV2-0044): "Linked here" with a count, page + 2-line snippet per row.
- **Wikilink** (TFV2-0030, shared component): `[[page]]` renders as a link and feeds backlinks (TFV2-0062 TESTS).
- **TaskBlock / TaskRow** (TFV2-0042, shared component): tick calls `tasks.toggleCompletion`.
- **CoachButton** (TFV2-0203, shared component): bottom-right, Ctrl J.
- **TabBar** (TFV2-0025, shared component): under 768.
- **Offline banner** (StateOffline TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Title, page meta, blocks in reading order, "Linked here" below. "Saved" in the topbar after an edit. | TFV2-0062 SPEC + TESTS |
| loading | Skeleton rows. | TFV2-0062 SPEC |
| empty | "This page is empty." / "Just start writing. Type / on a new line for tasks, time blocks and more." plus a template CTA. | TFV2-0062 SPEC; TFV2-0027 copy |
| error | "Couldn't open this page. Your data is safe." plus Retry. | TFV2-0062 SPEC; TFV2-0027 copy |
| offline | Banner; editing keeps working. "Saved" is hidden while offline. | TFV2-0062 SPEC + TESTS; TFV2-0023 |
| success | "Saved" in the topbar after each save. | TFV2-0062 TESTS |
| disabled | n/a. Nothing is disabled; offline still edits. | TFV2-0062 SPEC |
| slash menu open | Glass menu under the caret with "Type to filter · ↑ ↓ to move · Enter to add". | TFV2-0036 |
| broken block | One block that can't draw shows "This part has a problem." with Undo; the rest works. | v3 `page-blocks.html` flow 4; APP-FLOW §7 (TFV2-0046 is the component) |
| backlinks empty | "Nothing links here yet." | TFV2-0009 copy |
| undo | Block move, copy, delete and task tick offer Undo for 5 minutes in v3. | v3 header; TFV2-0010 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0062) — these win where the v3 file differs
The ticket SPEC gives its key copy inline (see the ticket); the full table is the v3 file below.

### Full string table from `docs/design/v3/screens/web/page-editor.html` (the ticket cites it as the string source)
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
| `top.saved` | Saved | נשמר |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `page.title` | Weekend reset | איפוס סוף שבוע |
| `tag.home` | home | בית |
| `tag.weekly` | weekly | שבועי |
| `page.edited` | Edited 2 minutes ago | נערך לפני 2 דקות |
| `h.kitchen` | Kitchen | מטבח |
| `task.counter` | Clear the counter | לפנות את השיש |
| `unit.min` | min | דק׳ |
| `task.dishes` | Run the dishwasher | להפעיל את המדיח |
| `task.fridge` | Wipe the fridge shelves | לנגב את מדפי המקרר |
| `task.sat` | Saturday | שבת |
| `h.packing` | Packing | אריזה |
| `slash.hint` | Type to filter · ↑ ↓ to move · Enter to add | הקלידו לסינון · ↑ ↓ למעבר · Enter להוספה |
| `slash.g.tempo` | Tempo blocks | בלוקים של Tempo |
| `slash.task` | Task | משימה |
| `slash.task.h` | Shows on Today when it has a day | מופיעה בהיום כשיש לה תאריך |
| `slash.time` | Time block | בלוק זמן |
| `slash.time.h` | A fixed or flexible slot | חלון קבוע או גמיש |
| `slash.habit` | Habit | הרגל |
| `slash.habit.h` | A gentle log, no streaks | תיעוד עדין, בלי רצפים |
| `slash.energy` | Energy check-in | בדיקת אנרגיה |
| `slash.energy.h` | Quiet, steady or push | שקט, יציב או דחיפה |
| `slash.nag` | Nag | תזכורת |
| `slash.nag.h` | A reminder in your own words | תזכורת במילים שלך |
| `slash.g.basic` | Text | טקסט |
| `slash.heading` | Heading | כותרת |
| `slash.heading.h` | A section title | כותרת לקטע |
| `slash.bullet` | Bullet list | רשימת נקודות |
| `slash.bullet.h` | Plain points | נקודות פשוטות |
| `slash.link` | Link to a page | קישור לדף |
| `slash.link.h` | Shows up under Linked here | יופיע תחת ״מקושר לכאן״ |
| `empty.title` | This page is empty. | הדף הזה ריק. |
| `empty.body` | Just start writing. Type / on a new line for tasks, time blocks and more. | פשוט להתחיל לכתוב. הקלדת / בשורה חדשה מוסיפה משימות, בלוקי זמן ועוד. |
| `empty.tpl` | Start from a template | להתחיל מתבנית |
| `loading` | Loading this page | טוען את הדף |
| `error.title` | Couldn't open this page. | לא הצלחנו לפתוח את הדף הזה. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `bl.head` | Linked here | מקושר לכאן |
| `bl.a` | Kitchen and packing live in the Weekend reset. | המטבח והאריזה נמצאים באיפוס סוף השבוע. |
| `bl.b` | Saturday: Weekend reset, nothing else planned. | שבת: איפוס סוף שבוע, בלי תוכניות נוספות. |
| `bl.c` | Moving checklist after lunch. | רשימת המעבר אחרי הצהריים. |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `p.intro` | Saturday is for small, visible wins. Nothing heroic. Anything urgent goes onto Today. | שבת היא לניצחונות קטנים ונראים. בלי גבורה. כל דבר דחוף עובר להיום. |
| `p.packing` | Books first. They are heavy, so small boxes. Ask Yoni about borrowing the van, see Moving checklist. boxes | קודם הספרים. הם כבדים, אז קרטונים קטנים. לשאול את יוני אם אפשר לשאול את הטנדר, ראו רשימת המעבר. קרטונים |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.more [aria-label]` | Page options | אפשרויות דף |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `block.add [aria-label]` | Add a block below | הוספת בלוק מתחת |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: הזזה, העתקה, מחיקה |
| `slash.label [aria-label]` | New block, type to filter | בלוק חדש, הקלידו לסינון |
| `slash.list [aria-label]` | Insert a block | הוספת בלוק |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Full string table from `docs/design/v3/screens/web/page-blocks.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.history` | Chat history | היסטוריית שיחות |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `tag.work` | work | עבודה |
| `tag.talk` | talk | הרצאה |
| `meta.edited` | Edited today at | נערך היום ב־ |
| `off.text` | You're offline. Changes save when you're back. | אין חיבור לרשת. השינויים יישמרו כשהחיבור יחזור. |
| `tpl.title` | Use the Talk prep template? | להשתמש בתבנית הכנה להרצאה? |
| `tpl.desc` | It adds a few parts to this page. Your text stays where it is. | היא מוסיפה כמה חלקים לדף. הטקסט שלך נשאר במקום. |
| `tpl.a1` | A countdown to Thursday | ספירה לאחור עד יום חמישי |
| `tpl.a2` | Three short practice slots | שלושה זמני תרגול קצרים |
| `tpl.a3` | A checklist for the day itself | רשימה ליום עצמו |
| `tpl.use` | Use template | שימוש בתבנית |
| `tpl.not` | Not now | לא עכשיו |
| `h.tasks` | Tasks | משימות |
| `tk1` | Write the one-line idea | לכתוב את הרעיון בשורה אחת |
| `unit.min` | min | דק׳ |
| `tk2` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `tk3` | Ask Yoni to listen to a run-through | לבקש מיוני להקשיב להרצה |
| `h.events` | Dates | תאריכים |
| `ev1.title` | Talk at the Design Guild | הרצאה בגילדת העיצוב |
| `ev1.date` | Thu 15 Oct | יום ה׳ 15.10 |
| `ev1.place` | Studio 3, Florentin | סטודיו 3, פלורנטין |
| `kind.fixed` | Fixed | קבוע |
| `ev2.title` | Rehearse once with Yoni | חזרה אחת עם יוני |
| `ev2.date` | Wed 14 Oct · can move if the day changes | יום ד׳ 14.10 · יכול לזוז אם היום משתנה |
| `kind.flex` | Flexible | גמיש |
| `h.time` | Time for this today | זמן לזה היום |
| `tb1` | Focus: slides | ריכוז: שקפים |
| `tb2` | Read my notes out loud | לקרוא את הרשימות בקול |
| `energy.q` | How much energy do you have for this today? | כמה אנרגיה יש לך לזה היום? |
| `energy.quiet` | Quiet | שקט |
| `energy.quiet.hint` | low battery | סוללה חלשה |
| `energy.steady` | Steady | יציב |
| `energy.steady.hint` | usual pace | קצב רגיל |
| `energy.push` | Push | דוחף |
| `energy.push.hint` | full tank | מיכל מלא |
| `hb.name` | Practise the opening out loud | לתרגל את הפתיחה בקול |
| `hb.when` | Most evenings | רוב הערבים |
| `habit.log` | Log today | רישום להיום |
| `d.tue` | Tue | ג׳ |
| `habit.dayDone` | logged | נרשם |
| `d.wed` | Wed | ד׳ |
| `habit.dayOpen` | not logged | לא נרשם |
| `d.thu` | Thu | ה׳ |
| `d.fri` | Fri | ו׳ |
| `d.sat` | Sat | ש׳ |
| `d.sun` | Sun | א׳ |
| `d.today` | Today | היום |
| `hb.summary` | Any evening you practise counts. Missed days just stay empty. | כל ערב שתרגלת נחשב. ימים שפספסת פשוט נשארים ריקים. |
| `nag.label` | Your nudge, in your words | התזכורת שלך, במילים שלך |
| `nag.phrase` | Maya. Slides before email. Four o'clock you will thank you. | מאיה. שקפים לפני מיילים. בארבע תודי לעצמך. |
| `nag.when` | Weekdays at | בימי חול ב־ |
| `nag.about` | About: Draft 3 slides for Thursday | בנושא: לנסח 3 שקפים ליום חמישי |
| `nag.doNow` | Do it now | עכשיו |
| `nag.snoozeBtn` | Snooze | נודניק |
| `nag.notToday` | Not today | לא היום |
| `broken.text` | This part has a problem. The rest of the page is fine. | יש בעיה בחלק הזה. שאר הדף בסדר. |
| `broken.undo` | Undo last change | ביטול השינוי האחרון |
| `h.coach` | From the coach | מהמאמן |
| `art.flash` | Flashcards | כרטיסי לימוד |
| `fc.title` | Talk key points | נקודות מפתח בהרצאה |
| `art.by` | Made by the coach | נוצר על ידי המאמן |
| `card.q` | Question | שאלה |
| `fc.f1` | What is the one idea? | מה הרעיון האחד? |
| `card.a` | Answer | תשובה |
| `fc.b1` | Small plans beat big plans. | תוכניות קטנות מנצחות תוכניות גדולות. |
| `card.card` | Card | כרטיס |
| `card.of` | of | מתוך |
| `card.showAnswer` | Show answer | הצגת התשובה |
| `art.quiz` | Quiz | בוחן |
| `qz.title` | Check the opening | בדיקת הפתיחה |
| `qz.q` | What should the room leave with? | עם מה הקהל צריך לצאת? |
| `qz.a` | Small plans beat big plans | תוכניות קטנות מנצחות תוכניות גדולות |
| `qz.mark` | The answer | התשובה |
| `qz.b` | More slides make a stronger talk | יותר שקפים עושים הרצאה חזקה יותר |
| `qz.c` | Always start with the numbers | תמיד להתחיל במספרים |
| `qz.check` | Check | בדיקה |
| `art.check` | Checklist | רשימת סימון |
| `cl.title` | On the day | ביום עצמו |
| `cl.1` | Slides on a USB stick and in email | השקפים על דיסק און קי וגם במייל |
| `cl.2` | Charger and adapter | מטען ומתאם |
| `cl.3` | Water bottle | בקבוק מים |
| `cl.4` | Leave at 13:15 | לצאת ב־13:15 |
| `cl.5` | Text Dana when it's done | לשלוח הודעה לדנה כשזה נגמר |
| `art.track` | Tracker | מעקב |
| `tr.title` | Practice runs | הרצות תרגול |
| `tr.name` | Run-throughs | הרצות מלאות |
| `tr.goal` | Aim for | כדאי לכוון ל־ |
| `tr.goal2` | before Thursday. Any number helps. | לפני יום חמישי. כל מספר עוזר. |
| `bl.title` | Linked here | מקושר לכאן |
| `bl.today` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `bl.week` | Thursday: the talk, then rest | יום חמישי: ההרצאה, ואז מנוחה |
| `empty.title` | This page is empty. | הדף הזה ריק. |
| `empty.body1` | Start typing, or press | אפשר להתחיל להקליד, או ללחוץ |
| `empty.body2` | to add a task, an event or anything else. | כדי להוסיף משימה, אירוע או כל דבר אחר. |
| `empty.action` | Start from a template | להתחיל מתבנית |
| `loading` | Loading this page | טוען את הדף |
| `error.title` | Couldn't load this page. | לא הצלחנו לטעון את הדף. |
| `error.body` | It's safe. This is a connection problem on our side. | הוא שמור. זו בעיית חיבור אצלנו. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `p.intro` | Twenty minutes at the Design Guild on Thursday. One idea: small plans beat big plans. Anything urgent goes onto Today. | עשרים דקות בגילדת העיצוב ביום חמישי. רעיון אחד: תוכניות קטנות מנצחות תוכניות גדולות. כל דבר דחוף עובר להיום. |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `block.add [aria-label]` | Add a block below | הוספת בלוק למטה |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: העברה, העתקה, מחיקה |
| `hb.days [aria-label]` | Last 7 days | 7 הימים האחרונים |
| `card.prev [aria-label]` | Previous card | הכרטיס הקודם |
| `card.next [aria-label]` | Next card | הכרטיס הבא |
| `tr.dec [aria-label]` | One less | אחת פחות |
| `tr.inc [aria-label]` | One more | אחת יותר |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `habit.logged` | Logged today | נרשם להיום |
| `nag.now` | Good. It's on now. | יופי. זה קורה עכשיו. |
| `nag.snooze` | Snoozed for 30 minutes. | נדחה ב־30 דקות. |
| `nag.nottoday` | Okay. Not today. It'll ask again tomorrow. | בסדר. לא היום. אשאל שוב מחר. |
| `template.used` | Template added to this page. | התבנית נוספה לדף. |
| `template.dismissed` | Okay. This page stays as it is. | בסדר. הדף נשאר כמו שהוא. |
| `broken.restored` | Restored the last version of this part. | הגרסה האחרונה של החלק הזה שוחזרה. |
| `card.showQuestion` | Show question | הצגת השאלה |
| `quiz.right` | Right. | נכון. |
| `quiz.wrong` | Not quite. The answer is:  | לא בדיוק. התשובה היא:  |
| `quiz.pick` | Pick one answer first. | בחרי תשובה אחת קודם. |
| `checklist.of` | of | מתוך |
| `checklist.done` | done | בוצעו |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, muted `--tp-ink-muted`, lines `--tp-line` (TFV2-0062 SPEC). Paper max `--tp-paper-max` (760). Text floor 13 px (`--tp-text-sm` or larger).
- Title `--tp-font-serif`; body `--tp-font-sans` at `--tp-measure`, `--tp-leading-body`.
- Slash menu and topbar: `--tp-glass`, `--tp-glass-blur`, `--tp-glass-saturate`, `--tp-glass-edge`, `--tp-shadow-float`, radius `--tp-radius-lg`.
- Block handle buttons: ghost, `--tp-ink-muted`, hover `--tp-hover`. Delete in the options menu uses `--tp-danger` (TFV2-0035).
- Wikilink text `--tp-accent` (TFV2-0030). Done task `--tp-done` + the word "Done" (TFV2-0042).
- Backlinks eyebrow `--tp-tracking-label`; counts in `.tp-num` (`--tp-font-mono`).
- Layout `--tp-rail-w`, `--tp-topbar-h`, `--tp-coach-w`, `--tp-tabbar-h`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Type anywhere: autosave via `notes.update({ noteId, title?, body? })`; topbar says "Saved" (TFV2-0062 TESTS).
- `/` on an empty line opens the slash menu. ↑ ↓ move, Enter adds, Esc closes. Arrows swap in RTL (TFV2-0036).
- Block handle: + adds a block below; options open a menu with Move up / Move down / Duplicate / Delete. Both buttons are in the tab order.
- `[[page]]` makes a Wikilink; the other page's "Linked here" updates (TFV2-0062 TESTS).
- Tick a task: `tasks.toggleCompletion({ taskId })`; the row shows "Done", announced in a live region (TFV2-0042).
- Ctrl J opens the coach. Retry re-runs `notes.get`.
- Screen reader: title is the `<h1>`; slash menu is a listbox; the Retry button is inside a `role="alert"` region; offline banner is `role="status"`.
- Hebrew: rail on the right, block handles on the right (DESIGN §10). User text `dir="auto"` per paragraph.

### Motion
- Allowed: slash menu pop (`--tp-dur-base` 180 ms), button press (120 ms), task check pop (180 ms), Undo toast rise (240 ms in, 160 ms out). Ease-out in, ease-in out. Max 250 ms (TFV2-0062 NUMBERS; DESIGN §7).
- Reduced motion: all instant; the caret stops blinking; skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** paper full-bleed. Block handles hidden. Slash menu and coach open as bottom sheets. Tab bar at the bottom, coach button above it. Content keeps `padding-bottom` = tab bar + 64.
- **1280:** rail (264) + centred paper (max 760) + docked coach (400) when open. Block handles sit at the inline start of each block. Coach button bottom-right.
- Playwright checks 390×844 and 1280×800 in EN and HE, and that no JSON is visible (TFV2-0062 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0062 | Page-editor screen | MVP | OPEN: block-model authority |
| TFV2-0021 | TempoShell | MVP | |
| TFV2-0027 | PageEditor (CodeMirror + remark-gfm) | MVP | |
| TFV2-0035 | BlockHandle | MVP | |
| TFV2-0036 | SlashMenu | MVP | |
| TFV2-0044 | Backlinks | MVP | |

### OPEN
- OPEN page-editor-1: Which is the source of truth for blocks: the Markdown body (`notes.update` saves the whole body) or per-block records (v3 `pages.updateBlock`, `pages.insertBlock`)? (TFV2-0062 OPEN, "block-model authority")
- OPEN page-editor-2: The v3 file names `pages.get`, `pages.backlinks`, `pages.rename`, `pages.moveBlock`, `tasks.complete`. The ticket uses `notes.get`, `notes.backlinks`, `notes.update`, `tasks.toggleCompletion`. The design follows the ticket; confirm nothing else depends on the v3 names. (v3 header vs TFV2-0062 SPEC)
- OPEN page-editor-3: v3 offers Undo for 5 minutes on block insert, move, copy, delete and task tick. The ticket names no Undo. Is Undo in scope for this screen? (v3 header vs TFV2-0062)
- OPEN page-editor-4: What does the empty state's template CTA say and do? v3 says "Start from a template"; the ticket gives no label or target. (TFV2-0062 SPEC)
- OPEN page-editor-5: v3 has a "Page options" button in the topbar and an "Edited 2 minutes ago" meta line. Neither is in the ticket. Keep or drop? (v3 vs TFV2-0062)
- OPEN page-editor-6: Should the editor support every block in `page-blocks.html` (habit, nag, energy, flashcards, quiz, checklist, tracker), or only text, headings, tasks and links for this ticket? (v3 `page-blocks.html` vs TFV2-0062 SCOPE)
