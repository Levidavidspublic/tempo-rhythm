# New page — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/notes/new` | TFV2-0064 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/notes-new-page.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/notes/new` (`apps/web/app/(tempo)/notes/new/page.tsx` + `components/notes-pages/NewPageScreen.tsx`, not on integration; both to be created) · **Layout:** TempoShell · **v3 file:** `docs/design/v3/screens/web/new-page.html`
**Built by:** TFV2-0064 (screen) · TFV2-0047, TFV2-0062 (components / editor) · no backend ticket in the pack (reads `templates.list`, `templates.proposeForPage`; writes `templates.applyToNote`, `notes.create`, `templates.create`)

### Purpose
When a person starts a page, the app proposes one template; they accept it in one tap, pick another, start a plain note, or save the page as a template.

### Who sees it and when
- A signed-in person who presses "New page" (APP-FLOW §3: "/notes → New page → Template proposed; one tap accepts").
- PRD F-06: when a page is created, the app proposes the right template and one tap accepts. The user never hand-builds a template.
- After a choice the page lives at `/notes/[id]` (v3 header; TFV2-0064 TESTS).

### Components
- **TempoShell** (TFV2-0021, via TFV2-0062): rail, topbar, paper.
- **Empty PageEditor** (TFV2-0062 / TFV2-0027): the new page with its title line (TFV2-0064 STEPS 2).
- **TemplateBlock** (TFV2-0047): the offer card. "Use the Daily template?", a reason, a list of what it adds, Use (primary) and Not now (ghost).
- **Template picker** (TFV2-0064 STEPS 2, "TemplatesLibrary / TemplateCard"): "Or pick another". Built-ins from `templates.list` plus the person's own. A radiogroup of cards in v3.
- **Buttons**: "Use this one", "Start a plain note", "Make this page a template" (TFV2-0064 SPEC). Button TFV2-0032 (shared component).
- **State switch** (`?state=`, components.md §4, TFV2-0064 STEPS 3): default / empty / loading / error / offline inline in `NewPageScreen`.
- **Undo toast** after Use (TFV2-0064 TESTS; UndoToast TFV2-0038, shared component).
- **Offline banner** (StateOffline TFV2-0123 pattern).

### States
| State | What shows | Source |
|---|---|---|
| default | Title line, the offer card "Use the Daily template?", the picker "Or pick another", plain-note and make-a-template actions. | TFV2-0064 SPEC |
| loading | Skeleton for the offer and the picker. | TFV2-0064 SPEC + TESTS |
| empty | No own templates yet: built-ins still show, plus a kind hint. | TFV2-0064 SPEC + TESTS |
| error | "Couldn't load templates. Your data is safe." plus Retry. | TFV2-0064 SPEC |
| offline | Writing works; templates load later. Banner says so. | TFV2-0064 SPEC |
| success | After Use: the template fills the page and an Undo toast shows. After plain note: opens `/notes/[id]`. | TFV2-0064 TESTS |
| disabled | n/a in the ticket. | TFV2-0064 |
| offer dismissed | After "Not now": the offer card goes, the picker stays. | TFV2-0064 TESTS; TFV2-0047 |
| undo | Undo on the toast reverses the template apply. | TFV2-0064 TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0064) — these win where the v3 file differs
| EN | HE |
|---|---|
| Use the Daily template? | להשתמש בתבנית היומית? |
| Or pick another | או לבחור תבנית אחרת |
| Use this one | להשתמש בזו |
| Start a plain note | להתחיל פתק פשוט |
| Make this page a template | להפוך את הדף הזה לתבנית |
| Couldn't load templates. Your data is safe. | לא הצלחנו לטעון את התבניות. המידע שלך שמור. |

### Full string table from `docs/design/v3/screens/web/new-page.html` (the ticket cites it as the string source)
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
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `top.crumb` | Pages | דפים |
| `top.new` | New page | דף חדש |
| `top.saved` | Saved | נשמר |
| `st.offline` | You're offline. You can still write; templates load when you're back. | אין חיבור כרגע. אפשר להמשיך לכתוב; התבניות ייטענו כשתחזרי לרשת. |
| `page.title` | Tuesday, 13 October | יום שלישי, 13 באוקטובר |
| `page.meta` | New page · created just now | דף חדש · נוצר עכשיו |
| `offer.title` | Use the Daily template? | להשתמש בתבנית היומית? |
| `offer.why` | The title is a day, so a day plan fits. You can delete any part of it. | הכותרת היא יום, אז תוכנית ליום מתאימה. אפשר למחוק כל חלק ממנה. |
| `offer.a1` | Intention | כוונה |
| `offer.a2` | Energy check-in | בדיקת אנרגיה |
| `offer.a3` | Top three tasks | שלוש משימות עיקריות |
| `offer.a4` | End of day | סוף היום |
| `offer.use` | Use Daily template | להשתמש בתבנית היומית |
| `offer.no` | Not now | לא עכשיו |
| `pick.title` | Or pick another | או לבחור תבנית אחרת |
| `pick.count` | templates | תבניות |
| `tpl.daily` | Daily page | דף יומי |
| `tpl.daily.d` | Intention, energy, three tasks, end of day. | כוונה, אנרגיה, שלוש משימות, סוף היום. |
| `tpl.chosen` | Chosen | נבחרה |
| `tpl.weekly` | Weekly page | דף שבועי |
| `tpl.weekly.d` | Week intentions and tasks grouped by day. | כוונות לשבוע ומשימות לפי יום. |
| `tpl.project` | Project page | דף פרויקט |
| `tpl.project.d` | Status, goals, linked pages and a task list. | סטטוס, מטרות, דפים מקושרים ורשימת משימות. |
| `tpl.own` | Weekend reset | איפוס סוף שבוע |
| `tpl.own.d` | Yours. Kitchen, packing and a short note. | שלך. מטבח, אריזה והערה קצרה. |
| `tpl.plain` | Plain note | פתק פשוט |
| `tpl.plain.d` | A blank page. Just write. | דף ריק. פשוט לכתוב. |
| `pick.use` | Use this one | להשתמש בזו |
| `pick.plain` | Start a plain note | להתחיל פתק פשוט |
| `mk.title` | Make this page a template | להפוך את הדף הזה לתבנית |
| `mk.body` | Saves the sections of this page, not what you wrote in them. It shows up in Templates for next time. Works on any page. | שומר את החלקים של הדף, לא את מה שכתבת בהם. התבנית תופיע בתבניות לפעם הבאה. עובד על כל דף. |
| `mk.btn` | Make this page a template | להפוך את הדף הזה לתבנית |
| `empty.title` | A blank page, ready when you are. | דף ריק, מוכן מתי שתרצי. |
| `empty.body` | You have no templates of your own yet. Just start writing; a page can be one line. | עוד אין לך תבניות משלך. פשוט להתחיל לכתוב; דף יכול להיות שורה אחת. |
| `empty.write` | Start writing | להתחיל לכתוב |
| `loading` | Loading templates | טוען תבניות |
| `error.title` | Couldn't load templates. | לא הצלחנו לטעון את התבניות. |
| `error.body` | Your data is safe. You can still write on this page. | המידע שלך שמור. אפשר להמשיך לכתוב בדף הזה. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `template.used` | Daily template added to this page. | התבנית היומית נוספה לדף. |
| `template.dismissed` | Okay. This page stays as it is. | בסדר. הדף נשאר כמו שהוא. |
| `picked.used` | Template added to this page. | התבנית נוספה לדף. |
| `plain.started` | Plain note. Just write. | פתק פשוט. פשוט לכתוב. |
| `mk.saved` | Saved as a template. You'll find it in Templates. | נשמר כתבנית. אפשר למצוא אותה בתבניות. |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Paper `--tp-paper`, ink `--tp-ink`, accent `--tp-accent` with `--tp-on-accent` on Use (TFV2-0064 SPEC).
- Offer card and template cards: radius `--tp-radius-lg` (14 px), `--tp-line-card`, `--tp-shadow-card`. Chosen card ground `--tp-accent-wash`.
- Buttons radius `--tp-radius-md` (10 px). "Use this one" and "Make this page a template" are secondary (`--tp-line-control`); "Not now" and "Start a plain note" are ghost.
- Undo toast `--tp-glass`, `--tp-glass-blur`, `--tp-shadow-float`.
- Offline banner `--tp-caution-wash`. Spacing `--tp-space-*`. Target ≥24 px; buttons use `--tp-touch`.

### Interactions, keyboard and screen reader
- Use: `templates.applyToNote({ templateId })`, then an Undo toast for 5 minutes (TFV2-0064 TESTS; TFV2-0047).
- Not now: the offer dismisses; the picker stays (TFV2-0064 TESTS).
- Pick a card, then "Use this one": `templates.applyToNote` with that template.
- Start a plain note: `notes.create({ title, body })`, then `/notes/[id]`.
- Make this page a template: `templates.create`.
- The proposal comes from `templates.proposeForPage`.
- Keyboard: picker is a radiogroup; arrows move, swapped in RTL. Tab order: title → Use → Not now → picker → Use this one → Start a plain note → Make this page a template.
- Screen reader: the toast is `aria-live="polite"`; error is `role="alert"`; offline is `role="status"`.
- Hebrew: `lang="he"`, `dir="rtl"` (TFV2-0064 TESTS). Template names `dir="auto"`.

### Motion
- Allowed: button press (120 ms), toast rise (240 ms in, 160 ms out), the offer leaving (fade, ≤160 ms). Ease-out in, ease-in out. Max 250 ms (TFV2-0064 NUMBERS; DESIGN §7).
- Reduced motion: instant; skeletons do not shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, tab bar at the bottom. The offer card is full width. Template cards stack in one column. Buttons wrap under each other.
- **1280:** rail + centred paper (max 760). Template cards sit in a grid inside the paper.
- Playwright checks 390×844 and 1280×800 in EN and HE (TFV2-0064 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0064 | New-page screen + state switch | MVP | |
| TFV2-0047 | TemplateBlock | MVP | OPEN: Not now persistence |
| TFV2-0062 | Page-editor screen (editor reused) | MVP | OPEN: block-model authority |

### OPEN
- OPEN new-page-1: Is a dismissed offer ("Not now") saved on the server, which needs a new `templates` mutation, or is it client-only? (TFV2-0047 OPEN)
- OPEN new-page-2: Which is the source of truth for blocks, the Markdown body or per-block records? It decides how a template fills the page. (TFV2-0062 OPEN)
- OPEN new-page-3: The primary label: the ticket's offer pairs "Use" with the card; v3 says "Use Daily template". What is the exact button text, EN and HE? (TFV2-0064 SPEC vs v3)
- OPEN new-page-4: The ticket gives no copy for the empty hint, the loading label or the offline line. v3 has "A blank page, ready when you are." and "You're offline. You can still write; templates load when you're back." Use v3's? (TFV2-0064 SPEC)
- OPEN new-page-5: The v3 file creates the page first and uses `templates.suggest`, `templates.apply`, `templates.dismissOffer`, `templates.createFromPage`, `pages.create`. The ticket uses `templates.proposeForPage`, `templates.applyToNote`, `templates.create`, `notes.create`. The design follows the ticket; confirm. (v3 header vs TFV2-0064 MUTATES)
- OPEN new-page-6: Does the page exist before a choice (v3: "creates the page, then lives at /notes/[id]"), or only after Use / plain note? It decides whether "Make this page a template" works before any choice. (v3 header vs TFV2-0064 TESTS)
- OPEN new-page-7: APP-FLOW §6 asks whether the app picks a template silently or always shows its pick. This screen always shows it; confirm. (APP-FLOW §6 UNKNOWN)
