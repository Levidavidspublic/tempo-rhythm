# What Tempo remembers — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/settings/memory` | TFV2-0224 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plain settings sections on paper. A dyslexia-mode switch and text size S / M / L appear in Preferences.
- Preferences also gets a theme row ("Look": Ukiyo-e / Sumi-e) once Amit picks the ship theme (OPEN, RULES H9).
- Memory items show their tags, which can be edited here; tags are never shown in chat.

**Screen-specific:**

- Memory items show their context tags and the severity flag where present, all editable (Amit, 21 Oct). Tags never appear in chat.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-memory.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/settings/memory` (`apps/web/app/(tempo)/settings/memory/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--narrow` · **v3 file:** `docs/design/v3/screens/web/memory.html`
**Built by:** TFV2-0224 (screen) · TFV2-0218, TFV2-0220 (components) · no backend ticket in Depends

### Purpose
A person sees every memory Tempo keeps and every link it guessed, and can forget one, confirm a guess, export all, or forget everything.

### Who sees it and when
- A signed-in person who opens "What Tempo remembers" from Settings (REWRITE-PLAN §5.1, quoted in TFV2-0224 WHY).
- Reached from the "What Tempo remembers" link after a memory import (TFV2-0225; v3 memory-import).
- APP-FLOW memory flow: view, forget one, forget all, export as Markdown.

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--narrow`** (TFV2-0086) + **PageHeader** (TFV2-0088): title, the one-line "why", and a secondary link "Import from ChatGPT or Claude".
- **Segmented** (TFV2-0098): filter "All" / "From you" / "Imported", with a count.
- **MemoryItem** (TFV2-0218): fact (`dir="auto"`), source label, when, and a "Forget" danger-ghost button.
- **MemoryItem, guess variant** (TFV2-0218): "Guess" badge (word, not colour), the reason line, "That's right" and "Forget". After confirm the badge reads "You confirmed this".
- **ExportArea** (TFV2-0220): "Export as Markdown", one note, "Export" button, status line.
- **SettingRow `tone=danger`** (TFV2-0307): "Forget everything" with a danger-ghost button (v3).
- **Confirm sheet** for forget-all: title, what goes and what stays, "Keep my memories" and "Forget everything". Component is OPEN.
- **UndoToast** (TFV2-0038): after forget one and forget all, Undo for 5 minutes.
- **StateEmpty / StateLoading / StateError / StateOffline** (TFV2-0120 / 0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Header, filter, memory list, guesses list, export card, forget-everything row. | TFV2-0224 GOAL; v3 |
| loading | Skeleton; label "Loading your memories". | TFV2-0224 TESTS; v3 |
| empty | "Tempo doesn't remember anything yet." + body + "Import from ChatGPT or Claude". | TFV2-0224 SPEC; v3 |
| error | "Couldn't load your memories." + "Nothing was forgotten. Try again in a moment." + Retry. | TFV2-0224 SPEC; v3 |
| offline | Banner "You're offline. Changes save when you're back." + "Anything you forget now is removed as soon as you reconnect." List stays. | TFV2-0224 SPEC; v3 |
| success | Export: "Making your file…" then "Your file is ready. It downloaded as memories.md." Confirm: badge becomes "You confirmed this". | TFV2-0220; TFV2-0218 |
| disabled | Not named by the tickets. | — |
| filtered-to-nothing | Not specified. See OPEN. | — |
| undo (one) | Row hides, toast "Forgotten" with Undo; focus moves to the next row. | TFV2-0218 SPEC; v3 flow 3 |
| undo (all) | After confirm: empty state + toast "Everything is forgotten" with Undo; Undo shows "Your memories are back." | TFV2-0224 TESTS; v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0224) — these win where the v3 file differs
| EN | HE |
|---|---|
| What Tempo remembers | מה Tempo זוכר |
| Small things Tempo keeps so the coach doesn't make you repeat yourself. Forget anything, any time. Only you can see this. | דברים קטנים ש־Tempo שומר כדי שהמאמן לא יבקש ממך לחזור על עצמך. אפשר לשכוח כל דבר, בכל רגע. רק את רואה את זה. |
| Import from ChatGPT or Claude | ייבוא מ־ChatGPT או מ־Claude |
| Things Tempo remembers | דברים ש־Tempo זוכר |
| Links Tempo guessed | קשרים ש־Tempo ניחש |
| Forget everything | לשכוח הכול |
| Forget everything Tempo remembers? | לשכוח את כל מה ש־Tempo זוכר? |
| Tempo doesn't remember anything yet. | Tempo עוד לא זוכר כלום. |
| Couldn't load your memories. | לא הצלחנו לטעון את הזיכרונות. |
| You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |

### Full string table from `docs/design/v3/screens/web/memory.html` (the ticket cites it as the string source)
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
| `mm.title` | What Tempo remembers | מה Tempo זוכר |
| `mm.sub` | Small things Tempo keeps so the coach doesn't make you repeat yourself. Forget anything, any time. Only you can see this. | דברים קטנים ש־Tempo שומר כדי שהמאמן לא יבקש ממך לחזור על עצמך. אפשר לשכוח כל דבר, בכל רגע. רק את רואה את זה. |
| `mm.import` | Import from ChatGPT or Claude | ייבוא מ־ChatGPT או מ־Claude |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | Anything you forget now is removed as soon as you reconnect. | מה שתבקשי לשכוח עכשיו יימחק ברגע שהחיבור יחזור. |
| `mem.title` | Things Tempo remembers | דברים ש־Tempo זוכר |
| `mem.count` | memories | זיכרונות |
| `filter.all` | All | הכול |
| `filter.you` | From you | ממך |
| `filter.imported` | Imported | מיובאים |
| `f1` | Mondays are hard after the weekend. Start them small. | ימי שני קשים אחרי סוף השבוע. להתחיל אותם בקטן. |
| `src.coach` | You said it to the coach | אמרת את זה למאמן |
| `d.today` | today | היום |
| `forget` | Forget | לשכוח |
| `f2` | Phone calls feel easier before noon. | קל יותר לעשות שיחות טלפון לפני הצהריים. |
| `d.fri` | Fri 9 Oct | יום ו׳ 9.10 |
| `f3` | Dana is my manager. Yoni is my brother. | דנה היא המנהלת שלי. יוני הוא אח שלי. |
| `src.page` | From your page "Thursday talk" | מהדף שלך ״הרצאה ביום חמישי״ |
| `d.thu` | Thu 8 Oct | יום ה׳ 8.10 |
| `f4` | I like short plans. Three things a day, not ten. | אני אוהבת תוכניות קצרות. שלושה דברים ביום, לא עשרה. |
| `src.voice` | You said it in a voice call | אמרת את זה בשיחה קולית |
| `d.tue` | Tue 6 Oct | יום ג׳ 6.10 |
| `f5` | Works as a product designer, mostly from home. | עובדת כמעצבת מוצר, בעיקר מהבית. |
| `src.chatgpt` | Imported from ChatGPT | יובא מ־ChatGPT |
| `d.sat` | Sat 3 Oct | שבת 3.10 |
| `f6` | Prefers Hebrew for voice, English for writing. | מעדיפה עברית בקול, ואנגלית בכתיבה. |
| `src.claude` | Imported from Claude | יובא מ־Claude |
| `g.title` | Links Tempo guessed | קשרים ש־Tempo ניחש |
| `g.sub` | Tempo connects people, projects and habits. Links you wrote yourself aren't shown here. These are only guesses until you say so. | Tempo מחבר בין אנשים, פרויקטים והרגלים. קשרים שכתבת בעצמך לא מוצגים כאן. אלה רק ניחושים עד שתגידי אחרת. |
| `g1` | Gym slips after late nights. | האימונים נופלים אחרי לילות מאוחרים. |
| `badge.guess` | Guess | ניחוש |
| `g1.src` | From 4 weeks of habit logs | מתוך 4 שבועות של רישום הרגלים |
| `g.right` | That's right | נכון |
| `g2` | Dana is part of the "Thursday talk" project. | דנה קשורה לפרויקט ״הרצאה ביום חמישי״. |
| `g2.src` | Her name is on that page twice | השם שלה מופיע בדף הזה פעמיים |
| `g3` | "Moving flat" and "Call the bank" are linked. | ״מעבר דירה״ ו״להתקשר לבנק״ קשורים. |
| `g3.src` | Both mention the deposit | שניהם מזכירים את הפיקדון |
| `keep.title` | Take it with you, or start fresh | לקחת איתך, או להתחיל מחדש |
| `ex.title` | Export as Markdown | ייצוא כ־Markdown |
| `ex.note` | One file with every memory and where it came from. Nothing is removed. | קובץ אחד עם כל זיכרון ומאיפה הוא הגיע. שום דבר לא נמחק. |
| `ex.btn` | Export | ייצוא |
| `fa.label` | Forget everything | לשכוח הכול |
| `fa.help` | Removes every memory and guess. Your pages, tasks and chats stay. | מוחק כל זיכרון וכל ניחוש. הדפים, המשימות והשיחות שלך נשארים. |
| `fa.btn` | Forget everything | לשכוח הכול |
| `empty.title` | Tempo doesn't remember anything yet. | Tempo עוד לא זוכר כלום. |
| `empty.body` | As you talk with the coach, small useful things show up here, and you decide what stays. You can also bring over what ChatGPT or Claude already knows. | כשתדברי עם המאמן, דברים קטנים ושימושיים יופיעו כאן, ואת מחליטה מה נשאר. אפשר גם להביא את מה ש־ChatGPT או Claude כבר יודעים. |
| `loading` | Loading your memories | טוען את הזיכרונות שלך |
| `error.title` | Couldn't load your memories. | לא הצלחנו לטעון את הזיכרונות. |
| `error.body` | Nothing was forgotten. Try again in a moment. | שום דבר לא נשכח. נסי שוב בעוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `fs.title` | Forget everything Tempo remembers? | לשכוח את כל מה ש־Tempo זוכר? |
| `fs.body1` | All | כל |
| `fs.body2` | memories and guesses will be removed. Your pages, tasks and chats stay as they are. You can undo for 5 minutes. If you want a copy, export first. | הזיכרונות והניחושים יימחקו. הדפים, המשימות והשיחות שלך נשארים כמו שהם. אפשר לבטל במשך 5 דקות. אם תרצי עותק, כדאי לייצא קודם. |
| `fs.keep` | Keep my memories | להשאיר את הזיכרונות |
| `fs.confirm` | Forget everything | לשכוח הכול |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `filter.label [aria-label]` | Show | הצגה |
| `sheet.close [aria-label]` | Close | סגירה |
| `tab.label [aria-label]` | Main | ראשי |
| `memory.forgot` | Forgotten | נשכח |
| `forgotAll` | Everything is forgotten | הכול נשכח |
| `restoredAll` | Your memories are back. | הזיכרונות שלך חזרו. |
| `g.confirmed` | You confirmed this | את אישרת את זה |
| `export.working` | Making your file… | מכין את הקובץ שלך… |
| `export.ready` | Your file is ready. It downloaded as memories.md. | הקובץ מוכן. הוא ירד בשם memories.md. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Lists on `--tp-paper` with `--tp-line` row borders; radius `--tp-radius-lg`.
- Source and date `--tp-text-sm`, `--tp-ink-muted`; dates in `.tp-num`.
- "Guess" badge `--tp-caution-wash` / `--tp-caution`; "You confirmed this" uses the done tone `--tp-done-wash` / `--tp-done` (v3).
- Forget buttons danger-ghost (`--tp-danger` text). Forget-all confirm button `--tp-danger-wash` / `--tp-danger`, never accent.
- Segmented `--tp-sunken` track, `--tp-accent-wash` chosen chip.
- Sheet `--tp-glass` / `--tp-glass-solid`, `--tp-shadow-modal`, `--tp-scrim`. Toast `--tp-glass`, `--tp-shadow-float`.
- Empty state icon disc `--tp-sunken`.

### Interactions, keyboard and screen reader
- Load: `memory.list` (TFV2-0224 STEPS 3). Guesses: `lifeGraph.listGuesses` (v3 header).
- Forget one: `memory.forget({ id })`. Undo → `memory.restore` within 5 minutes (v3 header). Focus moves to the next row (TFV2-0218).
- Confirm a guess: `lifeGraph.confirmGuess({ id })`.
- Forget everything: confirm sheet first, never without it (TFV2-0224 DO_NOT) → `memory.forgetAll({})`. Undo → `memory.restoreAll` within 5 minutes.
- Export: `memory.exportMarkdown({})`. Nothing is removed (TFV2-0220).
- Filter is a radiogroup; arrow keys swap in RTL.
- Sheet: `role="alertdialog"`, `aria-modal`, Esc closes, focus trapped and returned to the opener.
- Toast region `aria-live="polite"`. Export status is a live status line.
- Hebrew: RTL. Facts use `dir="auto"` so each keeps its own direction.

### Motion
- Forgotten row leaves (opacity + transform, exit `--tp-dur-exit` 160 ms). Toast rises 240 ms. Sheet 240 ms in, 160 ms out. Max 250 ms (TFV2-0224 NUMBERS).
- Reduced motion: all instant, no countdown animation, no shimmer.

### Layout at 390 px and 1280 px
- **390:** single column, `--tp-space-4` gutter. Import link wraps under the title (PageHeader). Row buttons wrap under the fact. Forget-all confirm is a bottom sheet.
- **1280:** rail + narrow page. Confirm is a centred dialog.
- Playwright checks every state at both widths in EN and HE (TFV2-0224 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0224 | Memory screen | MVP | OPEN: forget semantics |
| TFV2-0218 | MemoryItem | MVP | OPEN: forget semantics |
| TFV2-0220 | ExportArea | MVP | |

### OPEN
- OPEN memory-1: Is "forget" a soft delete with Undo, or a hard delete? (TFV2-0224 OPEN; TFV2-0218 OPEN; TFV2-0179 §4.8)
- OPEN memory-2: The ticket route is `/settings/memory`; v3 says `/memory`. The design follows the ticket. Confirm nothing links to `/memory`. (TFV2-0224 SCOPE vs v3 header)
- OPEN memory-3: The third filter is "Imported" in the ticket and v3 markup but "Guesses" in the v3 header. And `memory.list` (TFV2-0172) filters by `sector`, not by source. How does "Imported" query? (TFV2-0224 SPEC vs v3 header; TFV2-0172)
- OPEN memory-4: Backend names differ: the screen calls `memory.exportMarkdown` and `lifeGraph.confirmGuess`; the backend tickets build `exportAll` (TFV2-0182) and `confirmEdge` (TFV2-0188). No ticket builds `lifeGraph.listGuesses`. Which names? (TFV2-0224 STEPS 3)
- OPEN memory-5: The file name differs: "memories.md" in the ExportArea copy, `tempo-memories-<YYYY-MM-DD>.md` in TFV2-0182. Which? (TFV2-0220 vs TFV2-0182)
- OPEN memory-6: Which component builds the forget-all sheet: ConfirmDialog (TFV2-0311, MVP) or MobileSheet (TFV2-0320, Gen 1) as in v3? (v3 markup)
- OPEN memory-7: Guesses show a reason line ("From 4 weeks of habit logs"). The edges backend stores origin and confidence, not a reason. Where does that text come from? (v3 markup vs TFV2-0188)
- OPEN memory-8: What shows when a filter has no items (for example "Imported" with nothing imported)? (TFV2-0224 TESTS)
