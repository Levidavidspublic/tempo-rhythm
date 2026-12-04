# Nags — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/nags` | TFV2-0147 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/tasks-nags.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/nags` (`apps/web/app/(tempo)/nags/page.tsx` + `components/nags/nags-client.tsx`, not on integration) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/nags.html`
**Built by:** TFV2-0147 (screen) · TFV2-0111, TFV2-0112 (superseded by `packages/ui/src/primitives/Field.tsx`), TFV2-0113, TFV2-0114, TFV2-0115, TFV2-0116 (components) · TFV2-0077 (backend)

### Purpose
A person sees every nag they set up, adds phrases in their own words, and can switch a nag on only once it has an accepted phrase.

### Who sees it and when
- A signed-in person who has chosen "Nag me about this" on a task or habit (APP-FLOW §6 nag flow, step 1; TFV2-0129).
- APP-FLOW §3 reaches Nags from Settings. The ticket gives it its own route, `/nags`.
- PRD F-60: nags use only the person's words or words derived from them; no stock copy, no emoji.

### Components
- **TempoShell** (TFV2-0021, shared component).
- **Page header**: title "Nags" and the rule in one or two lines (v3 flow 1).
- **Add a phrase form** (TFV2-0147 SPEC): **Form** (TFV2-0111), **Field** (`primitives/Field.tsx`), **Select** (TFV2-0115) "Which nag is it for?" in v3, **Textarea** (TFV2-0114) "Your words", `dir="auto"`. The one primary "Add phrase".
- **Your nags list** (TFV2-0147 SPEC "Your nags"): per nag, what it is about, when it fires (mono), an On / Off **Switch** (TFV2-0116), and its phrases.
- **Phrase rows** (v3): the phrase, its origin ("Your words · date"), Remove. A derived phrase shows the exact words it came from and where, with Accept and Reject, and a "Suggested, not used yet" badge.
- **Disabled-switch reason** (v3 flow 5): under the switch, why it can't turn on.
- **Undo toast** after removing a phrase (v3; UndoToast TFV2-0038, shared component).
- **State parts**: StateEmpty / StateLoading / StateError / StateOffline patterns (TFV2-0120–0123, shared components).

### States
| State | What shows | Source |
|---|---|---|
| default | Rule, add form, "Your nags" with switches and phrases. | TFV2-0147 SPEC + TESTS |
| loading | Skeleton; v3 label "Loading your nags". | TFV2-0147 SPEC; v3 |
| empty | "No nags yet." plus "On any task or habit, choose 'Nag me about this', then write what you'd like to hear. Tempo uses only your words." | TFV2-0147 SPEC + TESTS |
| error | "Couldn't load nags." plus Retry. | TFV2-0147 SPEC |
| offline | Banner; v3 adds that nags already on still show inside Tempo. | TFV2-0147 SPEC; v3 |
| success | After Add phrase: the phrase appears under its nag and the switch becomes usable. | TFV2-0147 TESTS |
| disabled | A nag with no accepted phrase: the switch is disabled and the reason shows right under it. | TFV2-0147 TESTS + DO_NOT; v3 flow 5 |
| suggested phrase | A derived phrase waits with Accept / Reject; it is never used until accepted. | v3 flow 4; TFV2-0077 |
| undo | Removing a phrase offers Undo for 5 minutes; removing the last one turns the nag off. | v3 header + flow 6 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0147) — these win where the v3 file differs
| EN | HE |
|---|---|
| Nags | נדנודים |
| Your nags | הנדנודים שלך |
| No nags yet. | עוד אין נדנודים. |
| On any task or habit, choose 'Nag me about this', then write what you'd like to hear. Tempo uses only your words. | בכל משימה או הרגל, בחרי ״לנדנד לי על זה״, ואז כתבי מה היית רוצה לשמוע. Tempo משתמש רק במילים שלך. |
| Your words | המילים שלך |
| Add phrase | הוספת משפט |
| Couldn't load nags. | לא הצלחנו לטעון את הנדנודים. |

### Full string table from `docs/design/v3/screens/web/nags.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to content | דלגי לתוכן |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `rail.you` | Yours | שלך |
| `nav.modules` | Modules | מודולים |
| `nav.memory` | What Tempo remembers | מה Tempo זוכר |
| `nav.nags` | Nags | נדנודים |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `ng.title` | Nags | נדנודים |
| `ng.sub` | Nudges in your own words, for the things you asked Tempo to keep after you about. Tempo never writes them for you. A nag needs at least one phrase you've accepted before it can turn on. | דחיפות קטנות במילים שלך, לדברים שביקשת מ־Tempo לא להרפות מהם. Tempo אף פעם לא כותב אותן במקומך. נדנוד צריך לפחות משפט אחד שאישרת לפני שאפשר להפעיל אותו. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | Nags that are already on still show up inside Tempo. | נדנודים שכבר פועלים ממשיכים להופיע בתוך Tempo. |
| `add.title` | Add a phrase | הוספת משפט |
| `add.for` | Which nag is it for? | לאיזה נדנוד? |
| `n3.title` | Slides for Thursday | שקפים ליום חמישי |
| `n1.title` | Call the bank | להתקשר לבנק |
| `n2.title` | Water | מים |
| `add.label` | Your words | המילים שלך |
| `add.help` | Short works best. In-jokes and shorthand are welcome. Only you will ever see it. | קצר עובד הכי טוב. בדיחות פנימיות וקיצורים מתקבלים בברכה. רק את תראי את זה. |
| `add.err` | Write a few words first. The nag will use them exactly as you type them. | כתבי קודם כמה מילים. הנדנוד ישתמש בהן בדיוק כמו שתקלידי. |
| `add.btn` | Add phrase | הוספת משפט |
| `list.title` | Your nags | הנדנודים שלך |
| `list.count` | nags, 2 on · they show up inside Tempo | נדנודים, 2 פועלים · הם מופיעים בתוך Tempo |
| `n3.about` | Task on your page "Thursday talk" · Wed 14 Oct at | משימה בדף ״הרצאה ביום חמישי״ · יום ד׳ 14.10 ב־ |
| `switch.off` | Off | כבוי |
| `n3.why` | Can't turn on yet. This nag has no phrase you've accepted. Add one above, or accept the suggestion below. | אי אפשר להפעיל עדיין. לנדנוד הזה אין משפט שאישרת. הוסיפי אחד למעלה, או אשרי את ההצעה למטה. |
| `p31` | Three slides, not thirty. | שלושה שקפים, לא שלושים. |
| `b.suggested` | Suggested, not used yet | הצעה, עוד לא בשימוש |
| `p31.from` | Made from your words "three slides, not thirty, Maya" on your page "Thursday talk", Thu 8 Oct | נוצר מהמילים שלך ״שלושה שקפים, לא שלושים, מאיה״ בדף ״הרצאה ביום חמישי״, יום ה׳ 8.10 |
| `accept` | Accept | אישור |
| `reject` | Reject | דחייה |
| `n1.about` | Task on Today · once at | משימה בהיום · פעם אחת ב־ |
| `n1.about2` | , before it's due at | , לפני המועד ב־ |
| `switch.on` | On | פועל |
| `p11` | Bank. Ten minutes. Then it's gone. | בנק. עשר דקות. ואז זה מאחורייך. |
| `p11.meta` | Your words · Mon 12 Oct | המילים שלך · יום ב׳ 12.10 |
| `remove` | Remove | הסרה |
| `p12` | BTB. Before the break. | לפני ההפסקה. לפני ההפסקה. |
| `p12.meta` | Your words · Fri 9 Oct | המילים שלך · יום ו׳ 9.10 |
| `n2.about` | Habit · every 2 hours, | הרגל · כל שעתיים, |
| `p21` | Glass, Maya. | כוס, מאיה. |
| `p21.meta` | Your words · Tue 6 Oct | המילים שלך · יום ג׳ 6.10 |
| `p22` | Water before the next tab. | מים לפני הטאב הבא. |
| `p22.from` | Made from your words "drink something before opening another tab" on Today, Fri 9 Oct | נוצר מהמילים שלך ״לשתות משהו לפני שפותחים עוד טאב״ בהיום, יום ו׳ 9.10 |
| `empty.title` | No nags yet. | עוד אין נדנודים. |
| `empty.body` | On any task or habit, choose "Nag me about this", then write what you'd want to hear. Tempo only ever uses your words. | בכל משימה או הרגל, בחרי ״לנדנד לי על זה״, ואז כתבי מה היית רוצה לשמוע. Tempo משתמש רק במילים שלך. |
| `empty.action` | Go to Today | מעבר להיום |
| `loading` | Loading your nags | טוען את הנדנודים שלך |
| `error.title` | Couldn't load your nags. | לא הצלחנו לטעון את הנדנודים. |
| `error.body` | Nothing was changed, and your phrases are safe. Try again in a moment. | שום דבר לא השתנה, והמשפטים שלך שמורים. נסי שוב בעוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `add.ph [placeholder]` | The way you'd say it to yourself | כמו שהיית אומרת את זה לעצמך |
| `tab.label [aria-label]` | Main | ראשי |
| `your.now` | Your words · just now | המילים שלך · עכשיו |
| `accepted` | Accepted. You can use it now. | אושר. אפשר להשתמש בו מעכשיו. |
| `added` | Phrase added | המשפט נוסף |
| `removed` | Phrase removed | המשפט הוסר |
| `rejected` | Gone. Tempo won't suggest it again. | נעלם. Tempo לא יציע אותו שוב. |
| `nowOn` | This nag can turn on now. | אפשר להפעיל את הנדנוד הזה עכשיו. |
| `lastOff` | That was its last phrase, so the nag is off until you add another. | זה היה המשפט האחרון שלו, אז הנדנוד כבוי עד שתוסיפי עוד אחד. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, muted `--tp-ink-muted`, lines `--tp-line`. Narrow page width `--tp-measure` (v3 `tp-page--narrow`; Form up to 68ch, TFV2-0111).
- Textarea and select radius `--tp-radius-md`, outline `--tp-line-control`; error `--tp-danger`.
- Switch: track `--tp-sunken`, on `--tp-accent`, visible word On / Off (TFV2-0116). Disabled with reduced opacity.
- "When it fires" in `--tp-font-mono` / `.tp-num` (v3 flow 3).
- Suggested badge `--tp-info-wash`, radius `--tp-radius-pill`. Remove uses `--tp-danger`.
- Nag cards `--tp-paper` on `--tp-line-card`, radius `--tp-radius-lg`. Primary `--tp-accent` / `--tp-on-accent`.
- Layout `--tp-rail-w`, `--tp-paper-max`, `--tp-tabbar-h`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Load: `nags.list` (TFV2-0147 SPEC).
- Add phrase: `nags.addPhrase` with the chosen nag and the text. The phrase is used exactly as typed. Emoji and empty text are refused (TFV2-0077 errors `emoji_rejected`, `empty_phrase`).
- Switch: `nags.setEnabled`. Refused with no accepted phrase (TFV2-0077 `enable_without_phrase`), so the switch stays disabled (TFV2-0147 DO_NOT).
- Accept / Reject a derived phrase: TFV2-0077 `nags.decidePhrase`; v3 names `nags.acceptPhrase` / `nags.rejectPhrase`.
- Remove a phrase: v3 `nags.removePhrase`, Undo `nags.restorePhrase`.
- Keyboard: Tab order form (nag select → Your words → Add phrase) → each nag (switch → phrases → Accept / Reject / Remove). Enter submits the form.
- Screen reader: the switch is `role="switch"` with `aria-checked`; the disabled reason is linked with `aria-describedby`. Each nag title is an `<h3>`.
- Hebrew: full mirror; phrases `dir="auto"` (TFV2-0147 SPEC). Times stay LTR.

### Motion
- Phrase add ≤250 ms (TFV2-0147 SPEC): the new row drops in (`--tp-dur-slow` 240 ms, `--tp-ease-out`). Switch thumb ≤250 ms. Toast 240 ms in, 160 ms out.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. Add form full width. Each nag is a block; its switch sits on the title row.
- **1280:** rail + centred paper, narrow measure. Coach docks when open.
- Breakpoints 390 / 768 / 1024 / 1280. Playwright: add phrase → enable, empty, at 390 and 1280, EN and HE.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0147 | Nags screen | MVP | OPEN: delivery channel |
| TFV2-0111 | Form | MVP | |
| TFV2-0112 | Field | MVP | Superseded by `primitives/Field.tsx` |
| TFV2-0113 | TextInput | MVP | |
| TFV2-0114 | Textarea | MVP | |
| TFV2-0115 | Select | MVP | |
| TFV2-0116 | Switch | MVP | |
| TFV2-0077 | Nags + nag phrase (backend) | MVP | OPEN: delivery channel |

### OPEN
- OPEN nags-1: Which channels deliver a nag beyond in-app? (TFV2-0147 OPEN; TFV2-0077 OPEN; conflict #11)
- OPEN nags-2: Where does Nags live: its own route `/nags` (ticket), or under Settings (APP-FLOW §3; homes for nags are UNKNOWN in APP-FLOW §9)? (TFV2-0147 SPEC vs APP-FLOW)
- OPEN nags-3: Accept / Reject and Remove a phrase: TFV2-0077 has `decidePhrase` and removes whole nags only; v3 calls `acceptPhrase`, `rejectPhrase`, `removePhrase`, `restorePhrase`. The ticket wires none of these. Are they in scope, and which backend? (TFV2-0147 MUTATES vs v3 vs TFV2-0077)
- OPEN nags-4: What does the screen say when a phrase is refused for emoji or is empty? No copy exists for `emoji_rejected`. (TFV2-0077 errors)
- OPEN nags-5: `nags.list` is on the clone but not in TFV2-0077's spec. Confirm its shape (about, when, on, phrases with origin and status) matches v3. (TFV2-0077 SPEC vs v3 header)
- OPEN nags-6: The ticket's error copy is "Couldn't load nags."; v3 has "Couldn't load your nags. Nothing was changed, and your phrases are safe." Confirm the ticket copy. (TFV2-0147 SPEC vs v3)
- OPEN nags-7: Where is TextInput (TFV2-0113) used on this screen? v3 shows a select and a textarea only. (TFV2-0147 DEPENDS)
