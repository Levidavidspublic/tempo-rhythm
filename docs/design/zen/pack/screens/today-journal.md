# Journal — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/journal` | TFV2-0130 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- App shell (TempoShell) per DESIGN › App screens: plain rail, paper page, glass top bar with the logo, page title and mascot status (28 px + word).
- No watercolour behind working content. Page titles may carry the woodblock texture; rows, inputs and body never.
- Motion ≤ 250 ms, transform and opacity only. Undo toast rises in 240 ms.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/today-journal.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/journal` (`apps/web/app/(tempo)/journal/page.tsx` exists on integration; `apps/web/components/journal/journal-client.tsx` does not yet) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/journal.html`
**Built by:** TFV2-0130 (screen) · TFV2-0075 (backend)

### Purpose
Show one gentle prompt for today and let the person save one entry, with past entries below.

### Who sees it and when
- Anyone signed in, from the rail (Library group in APP-FLOW §1).
- One entry per day (TFV2-0130 GOAL). Days without an entry are not shown and no gaps are counted (v3 flow 4).

### Components
- **Page head** (v3): "Journal", sub "A few lines are plenty. Skipping days is part of it too."
- **Today's prompt** (TFV2-0130 SPEC; v3): eyebrow "Today · Monday, 12 October", the prompt as a heading. v3 adds "Another prompt" and "Read aloud" (see OPEN journal-3).
- **Entry form** (TFV2-0114 Textarea; v3): label "Your entry", help "Only you can read this. The prompt is a nudge, not a rule.", primary save button. v3 adds "Say it out loud instead" (see OPEN journal-3).
- **Search and month filter** (v3 only; see OPEN journal-4): "Search entries", "Month" select.
- **Earlier entries** (v3): cards newest first, each with date, prompt (or "Free writing") and text (`dir="auto"`).
- **Load more** (v3): "Showing 4 of 6", "Show older entries".
- **UndoToast** (TFV2-0038): "Entry saved" with Undo (v3 strings).
- **StateEmpty**, **StateLoading**, **StateError**, **StateOffline** (TFV2-0120…0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Today's prompt, the entry form, earlier entries newest first. | TFV2-0130 GOAL; v3 |
| loading | Skeleton; screen reader hears "Loading your journal". | v3 |
| empty | "The journal is here when you want it." + "Write one line about today, or answer the question. There is no right length." + "Write a line". | TFV2-0130 SPEC + TESTS |
| error | "Couldn't load the journal." + "Your data is safe." + Retry. | TFV2-0130 SPEC + TESTS; TFV2-0122 |
| offline | Banner "You're offline. Changes save when you're back." Content stays usable. | TFV2-0123; v3 |
| success | Saved toast ("Entry saved"), entry goes to the top of the list, Undo for 5 minutes. | TFV2-0130 TESTS; v3 flow 3 + strings |
| disabled | n/a. Save with empty text shows a kind hint instead: "There's nothing to save yet. One sentence is enough." Never an error tone. | v3 flow 3 |
| end of list | "That's everything." | v3 strings |

### Visible strings (EN / HE)

### From the ticket (TFV2-0130) — these win where the v3 file differs
| EN | HE |
|---|---|
| Journal | יומן |
| The journal is here when you want it. | היומן מחכה לך כשתרצי. |
| Write one line about today, or answer the question. There is no right length. | אפשר לכתוב שורה אחת על היום, או לענות על השאלה. אין אורך נכון. |
| Couldn't load the journal. | לא הצלחנו לטעון את היומן. |

### Full string table from `docs/design/v3/screens/web/journal.html` (the ticket cites it as the string source)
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
| `jr.title` | Journal | יומן |
| `jr.sub` | A few lines are plenty. Skipping days is part of it too. | כמה שורות זה מספיק. גם לדלג על ימים זה חלק מזה. |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשהחיבור יחזור. |
| `jr.today` | Today · Monday, 12 October | היום · יום שני, 12 באוקטובר |
| `jr.p1` | What felt a little lighter today than you expected? | מה הרגיש היום קצת יותר קל ממה שציפית? |
| `jr.another` | Another prompt | שאלה אחרת |
| `read.aloud` | Read aloud | הקראה |
| `jr.label` | Your entry | הרשומה שלך |
| `jr.help` | Only you can read this. The prompt is a nudge, not a rule. | רק את יכולה לקרוא את זה. השאלה היא דחיפה קטנה, לא חובה. |
| `jr.hint` | There's nothing to save yet. One sentence is enough. | עוד אין מה לשמור. משפט אחד מספיק. |
| `jr.save` | Save entry | שמירת הרשומה |
| `jr.say` | Say it out loud instead | להגיד את זה בקול במקום |
| `jr.search` | Search entries | חיפוש ברשומות |
| `jr.month` | Month | חודש |
| `jr.m.all` | All months | כל החודשים |
| `jr.m.oct` | October 2026 | אוקטובר 2026 |
| `jr.m.sep` | September 2026 | ספטמבר 2026 |
| `jr.earlier` | Earlier entries | רשומות קודמות |
| `jr.d1` | Sunday, 11 October | יום ראשון, 11 באוקטובר |
| `jr.p2` | What would make tomorrow a little easier? | מה יעשה את מחר קצת יותר קל? |
| `jr.t1` | Packed two boxes before lunch and then stopped, which felt right. Tomorrow I want the slides done before I open email. Dana texted about the lease; I'll answer in the morning, not tonight. | ארזתי שני קרטונים לפני הצהריים ואז עצרתי, וזה הרגיש נכון. מחר אני רוצה לסיים את השקפים לפני שאני פותחת מיילים. דנה שלחה הודעה על החוזה; אענה בבוקר, לא הלילה. |
| `jr.d2` | Friday, 9 October | יום שישי, 9 באוקטובר |
| `jr.p3` | What are you glad you did this week? | על מה את שמחה שעשית השבוע? |
| `jr.t2` | Glad I told Yoni I needed the weekend quiet. The walk by the sea helped more than the extra hour of work would have. | שמחה שאמרתי ליוני שאני צריכה סוף שבוע שקט. ההליכה ליד הים עזרה יותר משעה נוספת של עבודה. |
| `jr.d3` | Wednesday, 7 October | יום רביעי, 7 באוקטובר |
| `jr.free` | Free writing | כתיבה חופשית |
| `jr.t3` | Busy head today. Wrote everything into the brain dump and only kept three things. That was enough. | ראש עמוס היום. כתבתי הכול בפריקת המחשבות והשארתי רק שלושה דברים. זה הספיק. |
| `jr.d4` | Monday, 5 October | יום שני, 5 באוקטובר |
| `jr.t4` | The phone call with the bank was short and kind. I had been dreading it for a week. | השיחה עם הבנק הייתה קצרה ונעימה. חששתי ממנה שבוע שלם. |
| `jr.d5` | Friday, 2 October | יום שישי, 2 באוקטובר |
| `jr.t5` | Slow day. Rested, made soup, read a few pages. That counts. | יום איטי. נחתי, הכנתי מרק, קראתי כמה עמודים. גם זה נחשב. |
| `jr.d6` | Wednesday, 30 September | יום רביעי, 30 בספטמבר |
| `jr.t6` | Glad I asked for help with the move instead of planning it all alone. | שמחה שביקשתי עזרה עם המעבר במקום לתכנן הכול לבד. |
| `more.showing` | Showing | מוצגות |
| `more.of` | of | מתוך |
| `jr.older` | Show older entries | להציג רשומות ישנות יותר |
| `jr.empty.t` | Your journal is ready when you are. | היומן מחכה לך כשתרצי. |
| `jr.empty.b` | Write one line about today, or answer the prompt. There's no right length. | אפשר לכתוב שורה אחת על היום, או לענות על השאלה. אין אורך נכון. |
| `jr.empty.a` | Write a line | לכתוב שורה |
| `jr.loading` | Loading your journal | טוען את היומן שלך |
| `jr.error` | Couldn't load your journal. | לא הצלחנו לטעון את היומן. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads this page. Asks before changing anything. | קורא את הדף הזה. שואל לפני כל שינוי. |
| `coach.hello` | Want to think through what you wrote together? I only read what you share here, and nothing is saved without your OK. | רוצה לחשוב יחד על מה שכתבת? אני רק קורא את מה שתשתפי כאן, ושום דבר לא נשמר בלי אישור שלך. |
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
| `more.all` | That's everything. | זה הכול. |
| `read.stop` | Stop reading | עצירת ההקראה |
| `checklist.of` | of | מתוך |
| `checklist.done` | done | בוצעו |
| `habit.logged` | Logged today | נרשם היום |
| `habit.log` | Log today | לרשום להיום |
| `habit.dayDone` | logged | נרשם |
| `habit.dayOpen` | not logged | לא נרשם |
| `switch.on` | On | פועל |
| `switch.off` | Off | כבוי |
| `jr.saved` | Entry saved | הרשומה נשמרה |
| `jr.d0` | Monday, 12 October | יום שני, 12 באוקטובר |
| `jr.p4` | What do you deserve a rest from tonight? | מה מגיע לך לנוח ממנו הערב? |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `dow.mon`, `dow.tue`, `dow.wed`, `dow.thu`, `dow.fri`, `dow.sat`, `dow.sun`, `kind.fixed`, `kind.flex`, `unit.min`, `energy.quiet`, `energy.steady`, `energy.push`

### Design tokens used
- Page `--tp-paper` within the shell; form width at most 68ch (`--tp-measure`) (TFV2-0130 NUMBERS).
- Prompt heading `--tp-font-serif`, `--tp-text-xl`; eyebrow `--tp-ink-muted`, `--tp-tracking-label`.
- Field outline `--tp-line-control`, radius `--tp-radius-md`; help `--tp-ink-muted`; hint in `--tp-ink-muted` (not danger).
- Primary button `--tp-accent` / `--tp-on-accent`, once.
- Entry cards `--tp-paper` with a `--tp-line` border, radius `--tp-radius-lg` (v3 `.tp-card`); body `--tp-leading-body`.
- Toast `--tp-glass` / `--tp-glass-solid`. Offline `--tp-caution-wash`; error `--tp-danger`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: `journal.list()` and `journal.promptForToday({ date })`. Save → `journal.saveEntry({ date, body })` (TFV2-0130 SPEC).
- Prompts come from the backend list; the screen must not invent prompts (TFV2-0130 DO_NOT).
- The prompt is optional; writing anything else is fine (v3 flow 1).
- The textarea has a visible label. The hint is linked to it with `aria-describedby`. The toast is `aria-live=polite`; Undo is a button.
- Entry dates use `<time>`. Each card has a heading so a screen reader can jump between entries.
- Hebrew: full mirror; entry text `dir="auto"` (TFV2-0130 SPEC).

### Motion
- Save: the new entry appears at the top, ≤250 ms (TFV2-0130 SPEC). Toast rises 240 ms, exits 160 ms. Button press 120 ms (DESIGN §7).
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom, coach button above it. Prompt, form and buttons stack full width. No sideways scroll.
- **1280:** rail + centred paper (max 760), form at most 68ch. Docked coach when open.
- Playwright: prompt → write → save, plus empty and error, at 390 and 1280, EN and HE (TFV2-0130 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0130 | Screen: Journal | MVP | OPEN: storage authority |
| TFV2-0075 | Journal + daily note backend | MVP | OPEN: storage authority |

### OPEN
- OPEN journal-1: Where are journal entries stored: in notes, or in a `journalEntries` table? (TFV2-0130 OPEN; TFV2-0075 OPEN, conflict #7)
- OPEN journal-2: The save action: the ticket says `journal.saveEntry({ date, body })`; v3 says `journal.save({ date, promptId, text })` with Undo via `journal.remove`. Is the prompt id saved with the entry, and which call does Undo use? (TFV2-0130 SPEC vs v3 actions)
- OPEN journal-3: "Another prompt", "Read aloud" and "Say it out loud instead" are in v3 only. Read aloud and voice are Gen 1. Do they show at MVP? (v3 vs TFV2-0130 SPEC)
- OPEN journal-4: Search, the month filter and "Show older entries" are in v3 only; the ticket wires `journal.list()` with no arguments. In scope at MVP? (v3 header vs TFV2-0130 SPEC)
- OPEN journal-5: The primary label: the ticket says "Write a line" (or Save); v3 uses "Save entry" on the form and "Write a line" only in the empty state. Which label does the form button use? (TFV2-0130 SPEC vs v3)
- OPEN journal-6: Empty and error copy differ: ticket "The journal is here when you want it." / "Couldn't load the journal." vs v3 "Your journal is ready when you are." / "Couldn't load your journal." The design follows the ticket. Confirm. (TFV2-0130 SPEC vs v3)
- OPEN journal-7: One entry per day: what happens if the person saves twice on the same day (replace, append, or a second entry)? (TFV2-0130 GOAL; gap)
