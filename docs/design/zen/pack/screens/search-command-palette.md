# Command palette — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/command` | TFV2-0145 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Command palette: a liquid-glass sheet over a scrim, with keyboard-first results and visible focus. Opens in 180 ms.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/search-command-palette.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/command` (`apps/web/app/(tempo)/command/page.tsx`, exists on integration; `components/global-search/command-palette.tsx` not on integration). Also opens with Ctrl K on every TempoShell screen. · **Layout:** TempoShell (a glass dialog over the last page) · **v3 file:** `docs/design/v3/screens/web/command.html`
**Built by:** TFV2-0145 (screen) · TFV2-0099 (component) · SlashMenu (shared component, reused list) · StateOffline (TFV2-0123, shared component) · no backend ticket in the pack

### Purpose
A person presses Ctrl K and jumps to a page, a place or an action without leaving the keyboard.

### Who sees it and when
- Any signed-in person on a TempoShell screen: Ctrl K (Cmd K on Mac), or the rail's "Search or jump to" button (v3 flow 1).
- The `/command` route opens it over the last page (TFV2-0145 SPEC).
- Closing returns focus to where the person was.

### Components
- **CommandPalette dialog** (TFV2-0145; v3 `tp-slash-menu tp-glass`, `role="dialog"`): sr-only title "Search or jump to".
- **SearchInput** (TFV2-0099): the combobox box. Placeholder "Type a page, place or action". Close button.
- **Listbox** (shared with the slash menu, TFV2-0145 DO_NOT "share one list component"): label "Results". Groups: Recent, Jump to, Actions. The last row always offers "Search everything for …" (v3 flow 2).
- **Jump targets** (static, v3): Today, Tasks, Calendar, Coach, Notes, Templates, Search, Settings.
- **Actions** (v3): New page, Add a task, Brain dump, Call the coach, Switch light or dark, Reading font on or off, Search everything.
- **Key hint footer** (v3): "↑ ↓ move · Enter open · Esc close".
- **StateOffline** (TFV2-0123, shared component), with palette text.

### States
| State | What shows | Source |
|---|---|---|
| default | Recent pages, Jump to, Actions. | TFV2-0145 TESTS; v3 flow 2 |
| loading | Recent rows shimmer; Jump to and Actions work at once. v3 sr text "Loading recent pages". | TFV2-0145 SPEC; v3 flow 6 |
| empty | No recent pages: "Pages you open will show here." The rest still works. | TFV2-0145 SPEC + TESTS |
| error | "Couldn't load recent pages. Your data is safe; everything below still works." | TFV2-0145 SPEC; v3 |
| offline | v3: "You're offline. Jumping works; search covers this device only." | v3 flow 6; TFV2-0145 SPEC (state named, no copy) |
| success | Enter on a row navigates and closes the palette. | TFV2-0145 TESTS |
| disabled | n/a. No row is disabled. | TFV2-0145 SPEC |
| filtered | Typing filters all groups (`search.quick`, page titles). | TFV2-0145 TESTS; v3 flow 2 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0145) — these win where the v3 file differs
| EN | HE |
|---|---|
| Search or jump to | חיפוש או מעבר אל |
| Type a page, place or action | הקלידי דף, מקום או פעולה |
| Results | תוצאות |
| Pages you open will show here. | דפים שתפתחי יופיעו כאן. |
| Couldn't load recent pages. Your data is safe; everything below still works. | לא הצלחנו לטעון את הדפים האחרונים. המידע שלך שמור, וכל מה שלמטה עדיין עובד. |

### Full string table from `docs/design/v3/screens/web/command.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the command box | דלגו לתיבת הפקודות |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.weekend` | Weekend reset | איפוס סוף שבוע |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `nav.moving` | Moving flat | מעבר דירה |
| `bg.p1` | Saturday is for small, visible wins. Nothing heroic. | שבת היא לניצחונות קטנים ונראים. בלי גבורה. |
| `bg.h` | Kitchen | מטבח |
| `bg.p2` | Clear the counter, run the dishwasher, wipe the fridge shelves. | לפנות את השיש, להפעיל את המדיח, לנגב את מדפי המקרר. |
| `cmd.title` | Search or jump to | חיפוש או מעבר אל |
| `cmd.label` | Type a page, a place or an action | הקלידי דף, מקום או פעולה |
| `st.offline` | You're offline. Jumping works; search covers this device only. | אין חיבור כרגע. המעבר בין מסכים עובד; החיפוש מכסה רק את מה שבמכשיר. |
| `g.recent` | Recent | אחרונים |
| `r1.h` | Page · open now | דף · פתוח עכשיו |
| `r2` | Week 42 | שבוע 42 |
| `r2.h` | Weekly page · this morning | דף שבועי · הבוקר |
| `r3` | Planning the moving week | תכנון שבוע המעבר |
| `r3.h` | Coach chat · yesterday | שיחה עם המאמן · אתמול |
| `recent.empty` | Pages you open will show up here. | דפים שתפתחי יופיעו כאן. |
| `recent.loading` | Loading recent pages | טוען דפים אחרונים |
| `recent.error` | Couldn't load recent pages. Your data is safe, and everything below still works. | לא הצלחנו לטעון את הדפים האחרונים. המידע שלך שמור, וכל מה שלמטה עדיין עובד. |
| `g.jump` | Jump to | מעבר אל |
| `j1.h` | Your plan for Monday 12 October | התוכנית שלך ליום שני, 12 באוקטובר |
| `j2` | Tasks | משימות |
| `j2.h` | Everything you might do | כל מה שאולי תעשי |
| `j3` | Calendar | לוח שנה |
| `j3.h` | Month, week and day | חודש, שבוע ויום |
| `j4.h` | Talk something through | לדבר על משהו |
| `j5.h` | Pages you start from | דפים להתחיל מהם |
| `g.act` | Actions | פעולות |
| `a1` | New page | דף חדש |
| `a1.h` | Blank, or from a template | ריק, או מתבנית |
| `a2` | Add a task | הוספת משימה |
| `a2.h` | Goes to your inbox unless you pick a day | נכנסת לתיבת הקליטה אלא אם בוחרים יום |
| `a3` | Brain dump | פריקת מחשבות |
| `a3.h` | Get it all out, sort later | להוציא הכל, למיין אחר כך |
| `a4` | Call the coach | שיחה קולית עם המאמן |
| `a4.h` | Talk out loud instead of typing | לדבר בקול במקום להקליד |
| `a5` | Switch light or dark | מעבר בין בהיר לכהה |
| `a5.h` | Changes at once | משתנה מיד |
| `a6` | Reading font on or off | גופן קריאה, הפעלה או כיבוי |
| `a6.h` | A font made for easier reading | גופן שנועד לקריאה קלה יותר |
| `all` | Search everything | חיפוש בכל מקום |
| `all.h` | Pages, tasks and chats, by meaning and words | דפים, משימות ושיחות, לפי משמעות ומילים |
| `f.move` | move | מעבר |
| `f.open` | open | פתיחה |
| `f.close` | close | סגירה |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.cmd [aria-label]` | Search or jump to (Ctrl K) | חיפוש או מעבר אל (Ctrl K) |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `cmd.label [placeholder]` | Type a page, a place or an action | הקלידי דף, מקום או פעולה |
| `cmd.close [aria-label]` | Close | סגירה |
| `cmd.list [aria-label]` | Results | תוצאות |
| `st.count` | {n} results | {n} תוצאות |
| `st.closed` | Command bar closed | שורת הפקודות נסגרה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Dialog uses the slash-menu styling (TFV2-0145 STEPS 2): `.tp-glass` = `--tp-glass`, `--tp-glass-blur` / `--tp-glass-saturate`, border `--tp-glass-line`, inner edge `--tp-glass-edge`, `--tp-shadow-float`; radius `--tp-radius-lg`. Whether a `--tp-scrim` sits behind it is not decided.
- Input radius `--tp-radius-md`, outline `--tp-line-control` (TFV2-0099).
- Active row `--tp-hover` with a `--tp-line-strong` inset line; group labels `--tp-text-xs`, `--tp-ink-muted`; row hints `--tp-text-xs` (v3 `tempo.css` slash menu).
- Shortcut keys `--tp-font-mono`. Focus ring `--tp-accent`.
- Rows ≥ `--tp-touch` (44 px) on phones.

### Interactions, keyboard and screen reader
- Data: `pages.listRecent` (v3 limit 4), static jump targets, `search.quick` while typing (TFV2-0145 MUTATES).
- Keys: Up / Down move (wrapping), Home / End jump, Enter opens, Esc closes and returns focus. Tab stays inside (v3 flow 3; TFV2-0145 SPEC).
- The box is a combobox; the list is a listbox with `aria-activedescendant`, so each row and its group are read (v3 flow 4).
- Actions (v3): new page → `pages.create` then the page; add a task → task sheet; theme / reading font → `profiles.updatePrefs` (instant, switch back the same way); search everything → `/search?q=`.
- Nothing in the palette deletes anything (v3 flow 5).
- Hebrew: full mirror. Arrow keys keep their up / down meaning.

### Motion
- Open: opacity, ≤250 ms (`--tp-dur-base` 180 ms popover, `--tp-ease-out`; the slash menu's `tp-pop`). Close `--tp-dur-exit` 160 ms ease-in.
- Reduced motion: instant; recent rows do not shimmer.

### Layout at 390 px and 1280 px
- **390:** the palette fills the width as a sheet inside the 16 px gutter (DESIGN §8: slash menu opens as a bottom sheet under 768). Rows full width.
- **1280:** a centred dialog over the page (TFV2-0145: centred dialog ≥768).
- Playwright: open → type → navigate, empty, at 390 and 1280, EN and HE (TFV2-0145 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0145 | Command palette | MVP | |
| TFV2-0099 | SearchInput | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN command-palette-1: No backend ticket builds `pages.listRecent` or `search.quick`. Which tickets build them? (TFV2-0145 MUTATES; no backend in Depends)
- OPEN command-palette-2: At 390, is the palette a bottom sheet (like the slash menu, DESIGN §8) or a full-width dialog at the top? The ticket says only "centred dialog ≥768". (TFV2-0145 SPEC)
- OPEN command-palette-3: The ticket names an offline state but no offline copy. Use v3's "You're offline. Jumping works; search covers this device only."? (TFV2-0145 SPEC vs v3)
- OPEN command-palette-4: v3's actions (New page, Add a task, Brain dump, Call the coach, theme, reading font) and the jump-target descriptions are not in the ticket. Are all of them in scope? (v3 vs TFV2-0145 SPEC)
- OPEN command-palette-5: Copy differs. Ticket placeholder "Type a page, place or action" vs v3 "Type a page, a place or an action"; ticket empty "Pages you open will show here." vs v3 "…will show up here."; ticket error uses a semicolon, v3 "Your data is safe, and everything below still works.". The design follows the ticket; confirm. (TFV2-0145 SPEC vs v3)
- OPEN command-palette-6: Which file is the shared list component the palette and the slash menu use? No ticket in the pack builds SlashMenu. (TFV2-0145 STEPS 2, DO_NOT)
- OPEN command-palette-7: Should a scrim dim the page behind the palette? The ticket and v3 don't say. (TFV2-0145 SPEC; v3)
