# Template sketch — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/templates/sketch` | TFV2-0290 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Module and template previews are paper cards. The coach-made preview uses the ProposalCard pattern (Accept / Edit / Not now).
- No developer words on screen (RULES R11).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-template-sketch.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/templates/sketch` (`apps/web/app/(tempo)/templates/sketch/page.tsx`, exists on integration; `apps/web/e2e/template-sketch.spec.ts` not on integration) · **Layout:** TempoShell + PageLayout `--wide` + Split `--even` · **v3 file:** `docs/design/v3/screens/web/template-sketch.html`
**Built by:** TFV2-0290 (screen) · Form (TFV2-0111), Textarea, ProposalCard, TypingIndicator, Notice (shared components) · TFV2-0241 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person writes a rough outline in plain lines, and the coach turns it into a template proposal they can accept, edit or reject; nothing saves until Accept.

### Who sees it and when
- A signed-in person who picks "Sketch an outline first" from Templates (v3 Templates empty state and help card; PRD F-23).
- The outline autosaves, so it is there when they come back (TFV2-0290 TESTS).

### Components
- **PageHeader** (shared component): "Sketch a template", a subtitle, and "Build it myself" (v3).
- **Split `--even`** (shared component): outline on the start side, the coach's answer on the end side.
- **Form** (TFV2-0111) + **Textarea** (shared component): "Your outline", a help line, autosave "Saved", and the one primary "Turn into a template".
- **Hints card** (v3 Card): "Hints the coach understands": (tasks), (question), (time block), (energy).
- **TypingIndicator** (shared component): "Coach is writing", `role="status"`.
- **CoachMessage** (v3): a short line from the coach above the proposal.
- **ProposalCard** (shared component): name, what it adds, what it changes; "Accept", "Edit in the builder", "Reject".
- **Notice** (shared component): "Out of date" when the outline changed after a proposal, with a way to ask again.
- **UndoToast** (shared component): after Accept, Undo 5:00.
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Outline on the start side, proposal card on the end side. | TFV2-0290 SPEC + TESTS |
| loading | Ticket names it, no copy. v3 shows the typing indicator here too. | TFV2-0290 SPEC; v3 |
| empty | "Nothing sketched yet." v3 adds a short example and tips. | TFV2-0290 SPEC; v3 flow 6 |
| error | "The coach couldn't answer just now." + Retry. v3 adds "Your outline is safe." | TFV2-0290 SPEC; v3 |
| offline | Keep writing; the coach waits. v3: "You're offline. Keep writing. The coach can help when you're back." | TFV2-0290 SPEC (state); v3 |
| success | Accept → saved to Templates + Undo toast for 5 minutes. | TFV2-0290 SPEC + TESTS |
| disabled | Not named. Whether "Turn into a template" is disabled with an empty outline is open (backend rejects "Outline is required"). | TFV2-0241; see OPEN |
| thinking | "Coach is writing" typing indicator while the proposal is made. | TFV2-0290 SPEC |
| stale | Outline changed after a proposal → "Out of date" on the card. | TFV2-0290 SPEC + TESTS |
| rejected | Reject keeps the outline to try again (v3). | v3 flow 4 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0290) — these win where the v3 file differs
| EN | HE |
|---|---|
| Sketch a template | שרטוט תבנית |
| Your outline | המתווה שלך |
| Turn into a template | להפוך לתבנית |
| Accept | לאשר |
| Edit in the builder | לערוך בבנייה |
| Reject | לדחות |
| Out of date | לא מעודכן |
| Coach is writing | המאמן כותב |

### Full string table from `docs/design/v3/screens/web/template-sketch.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the outline | דלגו למתווה |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.notes` | Notes | פתקים |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `crumb` | Sketch | שרטוט |
| `top.saved` | Saved | נשמר |
| `st.offline` | You're offline. Keep writing. The coach can help when you're back. | אין חיבור כרגע. אפשר להמשיך לכתוב. המאמן יעזור כשתחזרי לרשת. |
| `h1` | Sketch a template | שרטוט תבנית |
| `sub` | Write the rough shape in plain lines. The coach turns it into a template you can check before anything is saved. | כתבי את הצורה הכללית בשורות פשוטות. המאמן יהפוך אותה לתבנית שתוכלי לבדוק לפני שמשהו נשמר. |
| `self` | Build it myself | לבנות לבד |
| `f.label` | Your outline | המתווה שלך |
| `f.v` | Thursday talk prep The one thing I want to land (question) Finish the last slides (tasks) Send the deck to Dana (tasks) Practice run, 20 min (time block) How I feel about it (energy) | הכנה להרצאה ביום חמישי הדבר האחד שחשוב לי שיעבור (שאלה) לסיים את השקופיות האחרונות (משימות) לשלוח את המצגת לדנה (משימות) חזרה, 20 דקות (בלוק זמן) איך אני מרגישה עם זה (אנרגיה) |
| `f.help` | One line per part. The first line is the name. A word in brackets is a hint, not a rule. | שורה לכל חלק. השורה הראשונה היא השם. מילה בסוגריים היא רמז, לא חוק. |
| `go` | Turn into a template | להפוך לתבנית |
| `tips.h` | Hints the coach understands | רמזים שהמאמן מבין |
| `tips.1` | becomes tasks you can tick | הופך למשימות שאפשר לסמן |
| `tips.2` | is asked when you use the template | נשאלת כשמשתמשים בתבנית |
| `tips.3` | becomes a flexible slot | הופך לחלון זמן גמיש |
| `tips.4` | adds a quiet, steady or push check-in | מוסיף בדיקה: שקט, יציב או דחיפה |
| `typing` | Coach is writing | המאמן כותב |
| `coach.name` | Coach | מאמן |
| `coach.text` | Here is your outline as a template. I kept your words. The question comes first, so the page opens on what matters. | הנה המתווה שלך כתבנית. שמרתי על המילים שלך. השאלה באה ראשונה, כך שהדף נפתח על מה שחשוב. |
| `kind.template` | Template | תבנית |
| `p.title` | Thursday talk prep | הכנה להרצאה ביום חמישי |
| `p.target` | Saved to your templates | נשמרת בתבניות שלך |
| `what.name` | Name | שם |
| `what.adds` | Adds | מוסיפה |
| `p.adds1` | 1 question, 2 tasks, a | שאלה אחת, 2 משימות, חלון גמיש של |
| `p.adds2` | -minute flexible slot and an energy check-in | דקות ובדיקת אנרגיה |
| `what.changes` | Changes | משנה |
| `p.changes` | Nothing else. Your pages and other templates stay as they are. | שום דבר אחר. הדפים והתבניות האחרות שלך נשארים כמו שהם. |
| `proposal.accept` | Accept | לאשר |
| `proposal.edit` | Edit in the builder | לערוך בבנייה |
| `proposal.reject` | Reject | לדחות |
| `stale.t` | Out of date | לא מעודכן |
| `stale.b` | You changed the outline. Turn it into a template again to see the new version. | שינית את המתווה. אפשר להפוך אותו לתבנית שוב כדי לראות את הגרסה החדשה. |
| `empty.title` | Nothing sketched yet. | עדיין לא שורטט כלום. |
| `empty.body` | Write a few lines on the left, even messy ones. The coach's draft will appear here for you to check. | כתבי כמה שורות משמאל, גם מבולגנות. הטיוטה של המאמן תופיע כאן כדי שתבדקי. |
| `error.title` | The coach couldn't answer just now. | המאמן לא הצליח לענות כרגע. |
| `error.body` | Your outline is safe. Try again in a moment. | המתווה שלך שמור. אפשר לנסות שוב עוד רגע. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `tab.label [aria-label]` | Main | ראשי |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `toast.undo`, `toast.dismiss`, `toast.sub`, `toast.title`

### Design tokens used
- Wide page `.tp-page--wide`. Split `--even`: two equal columns, gap `--tp-space-6`.
- Outline form is a surface: `--tp-paper`, `--tp-shadow-card`, `--tp-radius-xl`. Textarea outline `--tp-line-control`, radius `--tp-radius-md`; user text `dir="auto"`.
- ProposalCard: `--tp-paper`, 1 px `--tp-line-strong` border, radius `--tp-radius-lg` (v3 `.tp-proposal`).
- TypingIndicator: `--tp-text-sm`, `--tp-ink-muted`, 6 px dots (v3 `.tp-typing`).
- Stale notice in the info tone: `--tp-info-wash` / `--tp-info` (v3 `data-tone="info"`).
- "Turn into a template" `--tp-accent` / `--tp-on-accent`, the one primary. Accept secondary, Reject ghost (v3).
- Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Write the outline: `templates.saveSketch` autosaves ("Saved"); `templates.getSketch` loads it (TFV2-0241).
- Turn into a template: `coach.proposeTemplate({ outline })`; returns a validated proposal; nothing saved. Empty outline → "Outline is required"; invalid → "Proposal is invalid" (TFV2-0241).
- Accept: `templates.createFromProposal({ proposalId })` + Undo 5:00 (v3: Undo → `templates.remove`).
- Edit in the builder: `/templates/builder?proposal=[id]` (v3).
- Reject: `coach.rejectProposal`; the outline stays (TFV2-0290 STEPS 3; v3).
- Never save before Accept (TFV2-0290 DO_NOT). Tests mock the model seam.
- TypingIndicator and the stale notice are live regions. When the proposal arrives, it is announced and focus can move to its title.
- Hebrew: logical properties; the split mirrors. Outline `dir="auto"`.

### Motion
- Proposal card appears: 240 ms, `--tp-ease-out`. Toast 240 ms. Button press 120 ms. All ≤250 ms.
- Typing dots: the only looping motion; under reduced motion they stay still.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. One column: outline first, then hints, then the coach's answer.
- **1280:** rail + wide page. Two equal columns: outline and answer side by side. Split is one column under 1024.
- Playwright: EN and HE at 390 and 1280 for autosave, propose, accept + Undo, stale, empty, loading, error, offline (TFV2-0290 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0290 | Template sketch screen | MVP | |
| TFV2-0241 | Template sketch backend | MVP | |
| TFV2-0111 | Form (shared) | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN template-sketch-1: `coach.rejectProposal` is not in TFV2-0241. Which ticket builds it? (TFV2-0290 STEPS 3 vs TFV2-0241)
- OPEN template-sketch-2: Is "Turn into a template" disabled when the outline is empty, or does it show the "Outline is required" error? There is no copy for either. (TFV2-0241 vs TFV2-0290 SPEC)
- OPEN template-sketch-3: v3 was designed from the inventory title only; no source screen existed. Confirm the outline-first idea. (v3 `@note`)
- OPEN template-sketch-4: The help line, the hints card, the coach line, the proposal row labels, the stale body and "Build it myself" come from v3 only. Confirm them. (v3 vs TFV2-0290 SPEC)
- OPEN template-sketch-5: What does the card show when the coach returns an invalid proposal ("Proposal is invalid")? No copy exists. (TFV2-0241 SPEC)
- OPEN template-sketch-6: Hebrew "לערוך בבנייה" for "Edit in the builder" differs from the builder's own name "בניית תבנית". Confirm the wording. (TFV2-0290 SPEC vs TFV2-0287 SPEC)
