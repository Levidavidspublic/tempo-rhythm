# Template editor — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/templates/editor/[id]` | TFV2-0289 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-template-editor.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/templates/editor/[id]` (`apps/web/app/(tempo)/templates/editor/[id]/page.tsx`, exists on integration; `apps/web/e2e/template-editor.spec.ts` not on integration) · **Layout:** TempoShell + PageLayout `--narrow` + PageHeader · **v3 file:** `docs/design/v3/screens/web/template-editor.html`
**Built by:** TFV2-0289 (screen) · Form (TFV2-0111), Field, Select, Section, TemplateSectionRow, FormErrorSummary, Switch (shared components) · TFV2-0235 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person edits a template as a plain form: name, purpose, page type, tags and sections in order.

### Who sees it and when
- A signed-in person who picks "Edit as a form" from a template's More menu in Templates (v3 note).
- It is the plain alternative to the builder; "Open in the builder" switches to blocks (TFV2-0289 SPEC).
- Built-in templates are read only (TFV2-0235).

### Components
- **PageHeader** (shared component): "Edit template", a subtitle, and the action "Open in the builder".
- **FormErrorSummary** (shared component): "One thing to fix before saving", with a link to the field. `role="alert"`.
- **Form** (TFV2-0111): width up to 68ch.
- **Field** (shared component) ×: "Name"; "What it is for" (optional); "Page type" (**Select**: Daily page, Weekly page, Project page, Note); "Tags" (optional).
- **Section "Sections, in order"** with **TemplateSectionRow** (shared component) per section: "Section title", "Kind" (Heading, Tasks, Question, Time block, Energy check-in), and Move up / Move down / Remove buttons.
- **"Add a section"** button: adds an empty section and moves focus to its title (v3 flow 3).
- **Switch row** (shared Switch): "Offer on new empty pages", word On / Off always shown.
- **"Save changes"** (the one primary) and "Cancel".
- **UndoToast** (shared component): after save, Undo 5 min (v3).
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | The form filled with the template. | TFV2-0289 SPEC |
| loading | Skeleton, v3 sr text "Loading the template". | TFV2-0289 SPEC |
| empty | No sections: "Add a section". v3: "No sections yet." + help line. | TFV2-0289 SPEC; v3 |
| error | Ticket names the state, no copy. v3: "Couldn't load this template. Your data is safe." + Retry. | TFV2-0289 SPEC; v3 |
| offline | Keep editing; save when back. Banner "You're offline. Changes save when you're back." | v3 flow 7; TFV2-0289 SPEC (state) |
| success | Saved: toast with Undo for 5 minutes (v3). | v3 flow 6 |
| disabled | n/a. Save is never disabled; a missing name shows the summary instead. | TFV2-0289 SPEC; v3 flow 5 |
| invalid | Save with an empty name: summary at the top takes focus, and the field shows its error. Nothing typed is lost. | TFV2-0289 SPEC + TESTS + DO_NOT |

### Visible strings (EN / HE)

### From the ticket (TFV2-0289) — these win where the v3 file differs
| EN | HE |
|---|---|
| Edit template | עריכת תבנית |
| Name | שם |
| Page type | סוג דף |
| Tags | תגיות |
| Sections, in order | קטעים, לפי הסדר |
| Add a section | הוספת קטע |
| Save changes | שמירת השינויים |
| One thing to fix before saving | דבר אחד לתקן לפני השמירה |
| Offer on new empty pages | להציע בדפים ריקים חדשים |

### Full string table from `docs/design/v3/screens/web/template-editor.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the form | דלגו לטופס |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.notes` | Notes | פתקים |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `crumb` | Gentle Monday | שני רך |
| `st.offline` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי לרשת. |
| `h1` | Edit template | עריכת תבנית |
| `sub` | The plain form view. Prefer blocks and a live preview? Use the builder. | תצוגת הטופס הפשוטה. מעדיפה בלוקים ותצוגה מקדימה חיה? אפשר לעבור לבנייה. |
| `builder` | Open in the builder | לפתוח בבנייה |
| `err.title` | One thing to fix before saving | דבר אחד לתקן לפני השמירה |
| `err.name` | Give the template a name | צריך לתת לתבנית שם |
| `f.name` | Name | שם |
| `f.desc` | What it is for | למה היא נועדה |
| `f.opt` | optional | לא חובה |
| `f.desc.v` | A softer start to the week. At most three tasks. | התחלה רכה יותר לשבוע. לכל היותר שלוש משימות. |
| `f.type` | Page type | סוג דף |
| `pt.daily` | Daily page | דף יומי |
| `pt.weekly` | Weekly page | דף שבועי |
| `pt.project` | Project page | דף פרויקט |
| `pt.note` | Note | פתק |
| `f.type.h` | Daily pages also show their tasks on Today. | המשימות בדפים יומיים מופיעות גם בהיום. |
| `f.tags` | Tags | תגיות |
| `f.tags.h` | Separate with commas. Pages made from it get these tags. | מפרידים בפסיקים. דפים שנוצרים ממנה יקבלו את התגיות האלה. |
| `sec.h` | Sections, in order | קטעים, לפי הסדר |
| `s.title` | Section title | כותרת הקטע |
| `s.kind` | Kind | סוג |
| `k.heading` | Heading | כותרת |
| `k.tasks` | Tasks | משימות |
| `k.question` | Question | שאלה |
| `k.time` | Time block | בלוק זמן |
| `k.energy` | Energy check-in | בדיקת אנרגיה |
| `s.add` | Add a section | הוספת קטע |
| `offer` | Offer on new empty pages | להציע בדפים ריקים חדשים |
| `offer.h` | Tempo suggests it once on a blank daily page. "Not now" always works. | Tempo מציע אותה פעם אחת בדף יומי ריק. "לא עכשיו" תמיד עובד. |
| `switch.on` | On | פועל |
| `save` | Save changes | שמירת השינויים |
| `cancel` | Cancel | ביטול |
| `empty.title` | No sections yet. | עדיין אין קטעים. |
| `empty.body` | A template is just a few sections in order. Start with one, like a heading or a short task list. | תבנית היא רק כמה קטעים לפי הסדר. אפשר להתחיל באחד, כמו כותרת או רשימת משימות קצרה. |
| `loading` | Loading the template | טוען את התבנית |
| `error.title` | Couldn't load this template. | לא הצלחנו לטעון את התבנית הזו. |
| `st.safe` | Your data is safe. | המידע שלך שמור. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `tab.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `f.name.v [value]` | Gentle Monday | שני רך |
| `f.tags.v [value]` | monday, gentle | שני, רך |
| `s1.v [value]` | How am I arriving? | איך אני מגיעה היום? |
| `s.up [aria-label]` | Move up | הזזה למעלה |
| `s.down [aria-label]` | Move down | הזזה למטה |
| `s.remove [aria-label]` | Remove section | הסרת הקטע |
| `s2.v [value]` | Three things, no more | שלושה דברים, לא יותר |
| `s3.v [value]` | A 10-minute walk | הליכה של 10 דקות |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.saved` | Template saved | התבנית נשמרה |
| `toast.removed` | Section removed | הקטע הוסר |
| `new.section` | New section | קטע חדש |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `switch.off`, `toast.undo`, `toast.dismiss`, `toast.sub`, `toast.title`

### Design tokens used
- Narrow page `.tp-page--narrow` (max `--tp-paper-max`, 760 px). Form max `--tp-measure` (68ch) (TFV2-0111).
- Field outline `--tp-line-control`, radius `--tp-radius-md`. Field error `--tp-danger`.
- Error summary: `--tp-danger-wash` ground, 4 px `--tp-danger` inline-start edge, radius `--tp-radius-lg`, padding `--tp-space-4`, title `--tp-text-md` (v3 `.tp-error-summary`).
- Remove button danger-ghost: transparent, `--tp-danger` text (v3 `.tp-btn--danger-ghost`).
- "Save changes" `--tp-accent` / `--tp-on-accent`; "Open in the builder" secondary.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: `templates.get`; save: `templates.update` (TFV2-0289 STEPS 3; TFV2-0235). Empty name → backend "Name is required"; starter templates can't be changed.
- Add / remove / move a section: local form state only, saved with "Save changes" (v3).
- Empty-name save: focus moves to the summary; its item links to the Name field (TFV2-0289 TESTS).
- Move up / Move down / Remove are buttons with labels; after a move, focus stays on the moved row's button.
- Switch: `role="switch"`, the word On / Off always visible.
- "Open in the builder" → `/templates/builder?id=[id]`.
- Hebrew: logical properties; the form mirrors. User text `dir="auto"`.

### Motion
- Summary appears and a new section row drops in: ≤250 ms (`--tp-dur-slow` 240 ms, `--tp-ease-out`). Toast 240 ms. Switch 120 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Fields full width. Each section row stacks title, kind and the three buttons.
- **1280:** rail + narrow page (760 px). Section rows lay title, kind and buttons in one line where they fit.
- Playwright: EN and HE at 390 and 1280 for empty-name save, add / remove / move sections, "Open in the builder", empty, loading, error, offline (TFV2-0289 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0289 | Template editor screen | MVP | Legacy form view |
| TFV2-0235 | Templates create / update for user modules (backend) | MVP | |
| TFV2-0111 | Form (shared) | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN template-editor-1: TFV2-0235's `update` takes `name`, `description`, `periodType` and `body`. The form also has tags, sections and "Offer on new empty pages". How are these saved? (TFV2-0289 SPEC vs TFV2-0235)
- OPEN template-editor-2: v3 was designed from the inventory title only; no source screen existed. Confirm the form view is still wanted next to the builder. (v3 `@note`)
- OPEN template-editor-3: The ticket names no success toast and gives no error, empty-body or field-error copy ("Give the template a name"). v3 has them. Confirm. (TFV2-0289 SPEC vs v3)
- OPEN template-editor-4: The page-type list differs from the built-ins in Templates: the editor has "Note", Templates has "Plain note". Which name? (v3 template-editor vs v3 templates)
- OPEN template-editor-5: What happens when someone opens a built-in template here? The backend refuses edits; the screen has no read-only state. (TFV2-0235 SPEC vs TFV2-0289 SPEC)
