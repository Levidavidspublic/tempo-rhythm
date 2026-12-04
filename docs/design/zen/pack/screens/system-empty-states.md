# Empty states gallery — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | system | app | none | no | yes | `web: (tempo)/empty-states` | TFV2-0315 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Empty states: a small metronome (`resting` or `steady`) over a soft wash replaces the old parchment line art (EXTRAPOLATED). The copy is kind and offers one next step.
- Offline: a quiet banner in plain words; content stays usable.

**Screen-specific:**

- Gallery of every empty state in the new style: a small metronome plus a wash, kind copy, one next step.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] In-app motion ≤ 250 ms, transform and opacity only; the mascot never swings here.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/system-empty-states.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/empty-states` (`apps/web/app/(tempo)/empty-states/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--wide` · **v3 file:** `docs/design/v3/screens/web/empty-states.html`
**Built by:** TFV2-0315 (screen) · TFV2-0306 (component) · no backend (static) · shared components named in the DO_NOT: StateEmpty (TFV2-0120), StateLoading (TFV2-0121), StateError (TFV2-0122), StateOffline (TFV2-0123)

### Purpose
One internal page shows every empty, loading, error and offline pattern in Tempo, each labelled with the screen it belongs to.

### Who sees it and when
- Builders and designers, as an internal reference. It is not in the product navigation (TFV2-0315 MUTATES + DO_NOT; v3 header).
- It sits inside the signed-in app (route group `(tempo)`). APP-FLOW lists `/empty-states` as a placeholder route.

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--wide`** (TFV2-0086) + **PageHeader** (TFV2-0088): "Empty, loading, error and offline" + one sub line.
- **Copy rules card** at the top (TFV2-0315 STEPS 3): kind and plain; never shaming; always one next step; "Your data is safe." and Retry on every error; offline keeps content and says when changes save; loading shows the shape plus words for screen readers (v3).
- **Four sections**, grouped by kind, each with a count: Empty (8), Loading (3), Error (3), Offline (3) (v3).
- **CardGrid** (TFV2-0091) of **Cards** (TFV2-0034). Each card: a **Badge** (TFV2-0093) with the screen name, a "See it there" link, and the live state component inside.
- **StateEmpty / StateLoading / StateError / StateOffline** (TFV2-0120–0123): reused as they are, never new components (TFV2-0315 DO_NOT). v3 also shows TypingIndicator and BrokenBlock inside cards.
- **SettingsSection** (TFV2-0306) is in Depends; v3 uses it nowhere visible. See OPEN.

### States
| State | What shows | Source |
|---|---|---|
| default | Copy rules, then the four groups of cards. | TFV2-0315 SPEC; v3 |
| loading | n/a: the gallery is static and keeps showing. | TFV2-0315 SPEC; v3 header |
| empty | n/a: the gallery keeps showing. | TFV2-0315 SPEC; v3 header |
| error | n/a: the gallery keeps showing. | TFV2-0315 SPEC; v3 header |
| offline | The page's own offline banner above the gallery; the gallery stays. | TFV2-0315 SPEC; v3 header |
| success | n/a: read-only page. | — |
| disabled | n/a: only links. | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0315) — these win where the v3 file differs
| EN | HE |
|---|---|
| Empty, loading, error and offline | ריק, טוען, שגיאה וללא חיבור |

### Full string table from `docs/design/v3/screens/web/empty-states.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the gallery | דלגו לגלריה |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.notes` | Notes | פתקים |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `crumb` | Empty states | מצבים ריקים |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `h1` | Empty, loading, error and offline | ריק, טעינה, שגיאה ואופליין |
| `sub` | Every in-between state in Tempo, in one place. Each card says which screen it belongs to. | כל מצבי הביניים של Tempo, במקום אחד. כל כרטיס אומר לאיזה מסך הוא שייך. |
| `rules.h` | How these states talk | איך המצבים האלה מדברים |
| `rules.1` | Kind and plain. Nothing is ever her fault, and nothing counts what she missed. | בטוב ובפשטות. שום דבר לא באשמתה, ושום דבר לא סופר מה היא פספסה. |
| `rules.2` | Always one next step, as a secondary button or a link. | תמיד צעד הבא אחד, ככפתור משני או כקישור. |
| `rules.3` | Every error says "Your data is safe." and offers Retry. | כל שגיאה אומרת "המידע שלך שמור." ומציעה לנסות שוב. |
| `rules.4` | Offline keeps the content on screen and says when changes will save. | במצב אופליין התוכן נשאר על המסך, וכתוב מתי השינויים יישמרו. |
| `rules.5` | Loading shows the shape of what is coming, plus words for screen readers. | בטעינה רואים את הצורה של מה שמגיע, ויש מילים לקוראי מסך. |
| `k.empty` | Empty | ריק |
| `k.loading` | Loading | טעינה |
| `k.error` | Error | שגיאה |
| `k.offline` | Offline | אופליין |
| `see` | See it there | לראות במסך |
| `e.today.t` | A clear day. | יום פנוי. |
| `e.today.b` | Nothing planned yet. Add one small thing, or ask the coach to help you pick. | עוד לא תוכנן כלום. אפשר להוסיף דבר קטן אחד, או לבקש מהמאמן עזרה בבחירה. |
| `e.today.a` | Add a task | הוספת משימה |
| `e.inbox.t` | Your inbox is empty. | תיבת הקליטה ריקה. |
| `e.inbox.b` | Anything on your mind? Put it here as it comes. Sorting can wait. | משהו מעסיק אותך? אפשר לשים אותו כאן כשהוא עולה. המיון יכול לחכות. |
| `e.inbox.a` | Start a brain dump | להתחיל פריקת מחשבות |
| `w.tasks` | Tasks | משימות |
| `e.tasks.t` | No tasks here. | אין כאן משימות. |
| `e.tasks.b` | When you add one, it shows up here. There's no rush. | כשתוסיפי משימה, היא תופיע כאן. אין לחץ. |
| `w.habits` | Habits | הרגלים |
| `e.habits.t` | No habits yet. | עוד אין הרגלים. |
| `e.habits.b` | Pick one small thing you'd like to do most days. There are no streaks to keep. | בחרי דבר קטן אחד שהיית רוצה לעשות ברוב הימים. אין רצפים לשמור עליהם. |
| `e.habits.a` | Add a habit | הוספת הרגל |
| `w.history` | Coach history | היסטוריית מאמן |
| `e.coach.t` | No chats yet. | עוד אין שיחות. |
| `e.coach.b` | Your coach is here whenever you want to talk something through. | המאמן כאן בכל פעם שתרצי לדבר על משהו. |
| `e.coach.a` | Say hello | להגיד שלום |
| `w.search` | Search · no results | חיפוש · אין תוצאות |
| `e.search.t` | Nothing found for | לא נמצא כלום עבור |
| `e.search.b` | That happens. Try fewer words, check the spelling, or search by meaning. | זה קורה. אפשר לנסות פחות מילים, לבדוק את האיות, או לחפש לפי משמעות. |
| `e.search.a` | Search by meaning | לחפש לפי משמעות |
| `w.templates` | Templates · yours | תבניות · שלך |
| `e.tpl.t` | No templates of your own yet. | עוד אין לך תבניות משלך. |
| `e.tpl.b` | The built-in ones are always here. When a page keeps repeating, the coach can turn it into one. | התבניות המובנות תמיד כאן. כשדף חוזר על עצמו, המאמן יכול להפוך אותו לתבנית. |
| `e.tpl.a` | Sketch an outline | לשרטט מתווה |
| `w.page` | Page editor | עורך הדפים |
| `e.page.t` | This page is empty. | הדף הזה ריק. |
| `e.page.b` | Just start writing. Type / on a new line for tasks, time blocks and more. | פשוט להתחיל לכתוב. הקלדת / בשורה חדשה מוסיפה משימות, בלוקי זמן ועוד. |
| `w.lists` | Tasks, Inbox, Notes | משימות, תיבת קליטה, פתקים |
| `l.tasks` | Loading your tasks | טוען את המשימות שלך |
| `l.tasks.note` | List rows: a box and two lines each. Screen readers hear "Loading your tasks". | שורות רשימה: ריבוע ושתי שורות בכל אחת. קוראי מסך שומעים "טוען את המשימות שלך". |
| `w.pages` | Pages and templates | דפים ותבניות |
| `l.page` | Loading this page | טוען את הדף |
| `l.page.note` | A title, a meta line, then a block. The shimmer stops with reduced motion. | כותרת, שורת פרטים, ואז בלוק. ההבהוב נעצר כשמבקשים פחות תנועה. |
| `w.coach` | Coach | מאמן |
| `l.coach` | Coach is writing | המאמן כותב |
| `l.coach.note` | The words carry the meaning; the dots only move without reduced motion. | המילים נושאות את המשמעות; הנקודות זזות רק כשלא ביקשו פחות תנועה. |
| `x.tasks.t` | Couldn't load your tasks. | לא הצלחנו לטעון את המשימות שלך. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `x.coach.t` | The coach couldn't answer just now. | המאמן לא הצליח לענות כרגע. |
| `x.coach.b` | Your message is saved. Try again in a moment. | ההודעה שלך שמורה. אפשר לנסות שוב עוד רגע. |
| `w.block` | Any page · one block | כל דף · בלוק אחד |
| `x.block.t` | This part has a problem. The rest of the page is fine. | בחלק הזה יש בעיה. שאר הדף בסדר. |
| `x.block.a` | Undo last change | לבטל את השינוי האחרון |
| `x.block.note` | Only the broken block is replaced. Never shows code or raw data. | רק הבלוק השבור מוחלף. אף פעם לא מוצג קוד או מידע גולמי. |
| `w.most` | Today, pages, tasks | היום, דפים, משימות |
| `o.most.note` | Sits above the content. Everything stays on screen and editable. | יושב מעל התוכן. הכל נשאר על המסך וניתן לעריכה. |
| `o.coach` | You're offline. Your message will send when you're back. | אין חיבור כרגע. ההודעה שלך תישלח כשתחזרי לרשת. |
| `o.coach.note` | The chat stays readable. Voice calls wait for a connection. | אפשר להמשיך לקרוא את השיחה. שיחות קוליות מחכות לחיבור. |
| `w.searchonly` | Search and command bar | חיפוש ושורת הפקודות |
| `o.search` | You're offline. Pages and tasks on this device are still searched. | אין חיבור כרגע. עדיין מחפשים בדפים ובמשימות שבמכשיר. |
| `o.search.note` | Says what still works, not only what doesn't. | אומר מה עדיין עובד, לא רק מה לא. |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `toc [aria-label]` | Jump to a kind of state | מעבר לסוג מצב |
| `tab.label [aria-label]` | Main | ראשי |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Ground `--tp-ground`; cards `--tp-paper`, border `--tp-line`, radius `--tp-radius-lg`, padding `--tp-space-4`.
- Screen-name badge: pill `--tp-radius-pill`, info tone `--tp-info-wash` / `--tp-info`, `--tp-text-xs` (v3).
- State patterns keep their own tokens: empty icon disc `--tp-sunken`; error `--tp-danger`; offline `--tp-caution-wash`; skeleton `--tp-sunken`.
- Section titles `--tp-font-serif` `--tp-text-xl`; counts `--tp-text-sm` `--tp-ink-muted`.

### Interactions, keyboard and screen reader
- No data calls (v3 header).
- Each card links to its screen in the same state, `?state=<state>` (v3 header; TFV2-0315 TESTS).
- Example buttons inside the state patterns (Retry, next step) are shown as they appear on the real screen.
- Each group is a section with a heading; the card's badge text names the screen, so a screen reader hears it before the pattern.
- Loading patterns keep their `role="status"` label; error patterns keep `role="alert"`. On this page that means several live regions; see OPEN.
- Hebrew: RTL, logical properties, all copy Hebrew.

### Motion
- Link cards lift 1 px (180 ms). Skeletons shimmer (opacity loop ≤ 250 ms). Max 250 ms.
- Reduced motion: all instant; skeletons stop shimmering.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, `--tp-space-4` gutter, tab bar at the bottom. Cards stack one per row.
- **1280:** rail + wide page (fills the main area). CardGrid shows several cards per row.
- Playwright checks EN and HE at both widths: every pattern renders with a screen-name badge and link (TFV2-0315 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0315 | Empty states gallery | MVP | |
| TFV2-0306 | SettingsSection | MVP | |

### OPEN
- OPEN empty-states-1: The v3 gallery covers 17 patterns from Stage 1 screens only. Should it also include the newer screens (settings, memory, billing, BYOK, family)? (TFV2-0315 GOAL "every pattern" vs v3)
- OPEN empty-states-2: Should this page be reachable on live at all, or only on preview? The ticket only says it is not in the product navigation. (TFV2-0315 DO_NOT; APP-FLOW route table)
- OPEN empty-states-3: The rule says every error says "Your data is safe.", but many screen error bodies say something else ("Your details are safe.", "Nothing was forgotten."). Which wins? (TFV2-0315 SPEC vs v3 screen error copy)
- OPEN empty-states-4: SettingsSection is in Depends but v3 does not use it. Is it for the copy rules card? (TFV2-0315 DEPENDS vs v3)
- OPEN empty-states-5: Several loading and error patterns on one page each announce as live regions. Should the gallery copies be silenced (no `role`) so a screen reader is not flooded? (TFV2-0121, TFV2-0122)
