# Template builder — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (bare)/templates/builder` | TFV2-0287 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-template-builder.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/templates/builder` (`apps/web/app/(bare)/templates/builder/page.tsx`, exists on integration; `apps/web/e2e/template-builder.spec.ts` not on integration). `?id=` opens an existing template; no id = new. · **Layout:** Bare + MobileTopBar · **v3 file:** `docs/design/v3/screens/web/template-builder.html`
**Built by:** TFV2-0287 (screen) · PageEditor, Split, SlashMenu, BlockHandle, TemplatePreview (shared components) · TFV2-0240 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person builds a template as blocks, sees a live preview of the page it makes, and saves it.

### Who sees it and when
- A signed-in person who taps "Edit" on one of their templates, or makes a new one (v3 Templates actions; PRD F-06/F-23).
- "Open in the builder" from the template editor (TFV2-0289) and "Edit in the builder" from the sketch screen (TFV2-0290) also land here.
- No rail, coach or tab bar: Bare layout.

### Components
- **MobileTopBar** (shared component, glass): back link "Templates", title "Template builder", "Saved" status, and "Save template" (the one primary).
- **Split `--even`** (shared component): builder on the start side, live preview on the end side (below on phones).
- **PageEditor** (shared component): fields "Template name" and "What it is for" (optional), then the blocks.
- **Blocks** (v3): Heading, Question, Task, Time block, and others from the slash menu.
- **BlockHandle** (shared component): "+" (add a block below) and a grip button (move, copy, delete). Buttons, never drag-only.
- **SlashMenu** (shared component): opens on "/" on an empty line. Items: Question, Task, Time block, Energy check-in, Heading, Bullet list.
- **TemplatePreview** (shared component): "Preview of the page it makes", updates as you edit.
- **UndoToast** (shared component): after insert / move / copy / delete, Undo 5 min (v3).
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Name, description, blocks, live preview. | TFV2-0287 SPEC |
| loading | Skeleton, v3 sr text "Loading this template". | TFV2-0287 SPEC |
| empty | Brand-new template: a hint to name it and type "/". v3: "A blank template." + "Sketch an outline instead". | TFV2-0287 SPEC; v3 |
| error | "Couldn't open this template." + Retry. v3 adds "Your data is safe." | TFV2-0287 SPEC; v3 |
| offline | Keep editing; it syncs later. Banner "You're offline. Changes save when you're back." | TFV2-0287 SPEC; v3 |
| success | "Save template" → toast. Edits autosave and the top bar reads "Saved". | TFV2-0287 TESTS; v3 flow 1, 6 |
| disabled | n/a. No control is named as disabled. | TFV2-0287 SPEC |
| slash menu open | "/" opens the menu; arrows move, Enter adds a block, Esc closes. The preview updates at once. | TFV2-0287 SPEC + TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0287) — these win where the v3 file differs
| EN | HE |
|---|---|
| Template builder | בניית תבנית |
| Template name | שם התבנית |
| What it is for | למה היא נועדה |
| Save template | שמירת התבנית |
| Preview of the page it makes | תצוגה מקדימה של הדף שייווצר |
| Question | שאלה |
| Task | משימה |
| Time block | בלוק זמן |
| Energy check-in | בדיקת אנרגיה |
| Heading | כותרת |
| Bullet list | רשימת נקודות |

### Full string table from `docs/design/v3/screens/web/template-builder.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the builder | דלגו לבנייה |
| `back` | Templates | תבניות |
| `top.title` | Template builder | בניית תבנית |
| `top.saved` | Saved | נשמר |
| `save` | Save template | שמירת התבנית |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `f.name` | Template name | שם התבנית |
| `f.desc` | What it is for | למה היא נועדה |
| `f.opt` | optional | לא חובה |
| `f.desc.h` | Shown under the name in Templates. | מופיע מתחת לשם בעמוד התבניות. |
| `b.h1` | The one thing | הדבר האחד |
| `badge.q` | Question | שאלה |
| `b.q1` | What is the one part of the talk you want to land? | איזה חלק בהרצאה הכי חשוב לך שיעבור? |
| `b.q.help` | Asked when the template is used. The answer goes here. | נשאלת כשמשתמשים בתבנית. התשובה נכנסת לכאן. |
| `b.h2` | Before the talk | לפני ההרצאה |
| `b.t1` | Finish the last three slides | לסיים את שלוש השקופיות האחרונות |
| `unit.min` | min | דק׳ |
| `b.t2` | Send the deck to Dana | לשלוח את המצגת לדנה |
| `b.time` | Practice run, out loud | חזרה אחת, בקול |
| `chip.flex` | Flexible | גמיש |
| `slash.hint` | Type to filter · ↑ ↓ to move · Enter to add | הקלידי לסינון · ↑ ↓ למעבר · Enter להוספה |
| `slash.g.tpl` | For templates | לתבניות |
| `slash.q` | Question | שאלה |
| `slash.q.h` | Asked when the template is used | נשאלת כשמשתמשים בתבנית |
| `slash.date` | The page's date | התאריך של הדף |
| `slash.date.h` | Filled in when the page is made | מתמלא כשהדף נוצר |
| `slash.g.tempo` | Tempo blocks | בלוקים של Tempo |
| `slash.task` | Task | משימה |
| `slash.task.h` | Shows on Today when it has a day | מופיעה בהיום כשיש לה תאריך |
| `slash.time` | Time block | בלוק זמן |
| `slash.time.h` | A fixed or flexible slot | חלון קבוע או גמיש |
| `slash.energy` | Energy check-in | בדיקת אנרגיה |
| `slash.energy.h` | Quiet, steady or push | שקט, יציב או דחיפה |
| `slash.habit` | Habit | הרגל |
| `slash.habit.h` | A gentle log, no streaks | תיעוד עדין, בלי רצפים |
| `slash.g.basic` | Text | טקסט |
| `slash.heading` | Heading | כותרת |
| `slash.heading.h` | A section title | כותרת לקטע |
| `slash.bullet` | Bullet list | רשימת נקודות |
| `slash.bullet.h` | Plain points | נקודות פשוטות |
| `empty.title` | A blank template. | תבנית ריקה. |
| `empty.body` | Give it a name, then type / on a new line to add tasks, questions and time blocks. | תני לה שם, ואז הקלידי / בשורה חדשה כדי להוסיף משימות, שאלות ובלוקי זמן. |
| `empty.sketch` | Sketch an outline instead | לשרטט קודם מתווה |
| `loading` | Loading this template | טוען את התבנית |
| `error.title` | Couldn't open this template. | לא הצלחנו לפתוח את התבנית הזו. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `pv.head` | Preview of the page it makes | תצוגה מקדימה של הדף שייווצר |
| `pv.sub` | Updates as you edit. Example date: Thursday 15 October. | מתעדכנת תוך כדי עריכה. תאריך לדוגמה: חמישי, 15 באוקטובר. |
| `pv.title` | Thursday talk prep | הכנה להרצאה ביום חמישי |
| `pv.answer` | Your answer to "What is the one part of the talk you want to land?" goes here. | התשובה שלך לשאלה "איזה חלק בהרצאה הכי חשוב לך שיעבור?" תופיע כאן. |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `f.name.v [value]` | Thursday talk prep | הכנה להרצאה ביום חמישי |
| `f.desc.v [value]` | A calm page for the day before a talk | דף רגוע ליום שלפני הרצאה |
| `block.add [aria-label]` | Add a block below | הוספת בלוק מתחת |
| `block.options [aria-label]` | Block options: move, copy, delete | אפשרויות בלוק: הזזה, העתקה, מחיקה |
| `slash.label [aria-label]` | New block, type to filter | בלוק חדש, הקלידי לסינון |
| `slash.list [aria-label]` | Insert a block | הוספת בלוק |
| `toast.added` | Block added | הבלוק נוסף |
| `toast.saved` | Template saved. It now shows in Templates. | התבנית נשמרה. היא מופיעה עכשיו בתבניות. |
| `state.retried` | Loaded. | נטען. |
| `pv.new.question` | Your answer will go here. | התשובה שלך תופיע כאן. |
| `pv.new.date` | Thursday 15 October | חמישי, 15 באוקטובר |
| `pv.new.task` | New task | משימה חדשה |
| `pv.new.time` | New time block | בלוק זמן חדש |
| `pv.new.energy` | Energy: quiet, steady or push | אנרגיה: שקט, יציב או דחיפה |
| `pv.new.habit` | New habit | הרגל חדש |
| `pv.new.heading` | New section | קטע חדש |
| `pv.new.list` | A plain point | נקודה פשוטה |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `toast.undo`, `toast.dismiss`, `toast.sub`, `toast.title`

### Design tokens used
- Bare page on `--tp-ground`; builder column `.tp-paper` (`--tp-paper`, `--tp-shadow-card`, `--tp-radius-xl`); preview column `.tp-surface` (same paper, radius and shadow, padding `--tp-space-8`).
- Top bar `.tp-glass` (`--tp-glass`, `--tp-glass-blur`, `--tp-glass-line`, `--tp-shadow-float`), radius `--tp-radius-lg`, height ≥ `--tp-touch` + `--tp-space-2`.
- "Save template" `--tp-accent` / `--tp-on-accent`, small. "Saved" `--tp-ink-muted`, `--tp-text-sm`.
- Slash menu glass, radius `--tp-radius-lg`; active item `--tp-hover`.
- Split `--even`: two equal columns, gap `--tp-space-6`.
- Field outline `--tp-line-control`, radius `--tp-radius-md`. Focus ring `--tp-accent`.

### Interactions, keyboard and screen reader
- Data: `templates.get` (TFV2-0287 STEPS 3). v3 also reads `templates.listBlockTypes` for the slash menu.
- Rename / describe: `templates.update`, optimistic, autosave ("Saved"). Rename updates the preview title (TFV2-0287 TESTS).
- Insert / move / copy / delete a block: `templates.insertBlock` / `moveBlock` / `duplicateBlock` / `removeBlock` (TFV2-0240). An invalid edit is rejected.
- Save template: `templates.publish` → it shows in Templates and on new empty pages.
- Slash menu: listbox, arrows, Enter, Esc (TFV2-0287 SPEC). Focus returns to the line.
- Block handles have labels "Add a block below" and "Block options: move, copy, delete" (v3).
- "Question" blocks are asked one at a time when the template is used (v3 flow 4).
- Leaving early is safe; drafts autosave (v3 flow 6).
- Never render JSON (TFV2-0287 DO_NOT). Starter templates can't be changed (TFV2-0240 error).
- Hebrew: logical properties; handles sit on the right; user text `dir="auto"`.

### Motion
- Slash menu pops: `--tp-dur-base` 180 ms, `--tp-ease-out`. New block row drops in 240 ms. Toast 240 ms. All ≤250 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** glass top bar at the top, no tab bar. One column: builder first, preview below. Block handles hide under 768 (DESIGN §8); the block menu by long-press is Stage 2. The slash menu opens as a bottom sheet.
- **1280:** no rail. Two equal columns: builder and preview side by side. Split is one column under 1024.
- Playwright: EN and HE at 390 and 1280 for slash menu, add block, rename, save, empty, loading, error, offline (TFV2-0287 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0287 | Template builder screen | MVP | |
| TFV2-0240 | Template builder blocks (backend) | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN template-builder-1: The v3 slash menu has two more items, "The page's date" and "Habit", that the ticket does not list. Keep them? (v3 vs TFV2-0287 SPEC)
- OPEN template-builder-2: Block handles are buttons ("never drag-only"), but DESIGN §8 hides them under 768. How does a phone user move, copy or delete a block in MVP? (TFV2-0287 DO_NOT vs DESIGN §8)
- OPEN template-builder-3: The ticket names a toast after "Save template" but gives no copy. What does it say? (TFV2-0287 TESTS)
- OPEN template-builder-4: `templates.listBlockTypes` (v3) is not in any ticket. Is the slash menu list static? (v3 header vs TFV2-0287, TFV2-0240)
- OPEN template-builder-5: v3 shows help lines, the question-block hint and "Sketch an outline instead", which are not in the ticket. Confirm them. (v3 vs TFV2-0287 SPEC)
