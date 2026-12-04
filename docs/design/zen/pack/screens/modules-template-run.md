# Template run — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (bare)/templates/run/[id]` | TFV2-0288 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-template-run.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/templates/run/[id]` (`apps/web/app/(bare)/templates/run/[id]/page.tsx`, exists on integration; `apps/web/e2e/template-run.spec.ts` not on integration) · **Layout:** Bare + MobileTopBar · **v3 file:** `docs/design/v3/screens/web/template-run.html`
**Built by:** TFV2-0288 (screen) · Split, TemplateRunStep, RunSteps, Card, StatusPanel (shared components) · TFV2-0239 (backend) · StateOffline (TFV2-0123, shared component)

### Purpose
A person uses a template by answering its questions one at a time, then makes the page.

### Who sees it and when
- A signed-in person who taps "Use" on a template in Templates (v3 Templates actions; PRD F-06).
- Leaving early keeps the draft; next time the run resumes where it stopped (TFV2-0288 GOAL; v3 flow 6).
- No rail, coach or tab bar: Bare layout.

### Components
- **MobileTopBar** (shared component, glass): back link "Templates" and the template name.
- **Split** (shared component): the step on the start side, progress and "what the page gets" on the end side.
- **TemplateRunStep** (shared component): "Step {n} of {total}", the question as the heading, the answer field(s), and the buttons "Back", "Skip this one", "Next". On the last step the primary reads "Make the page".
- **RunSteps** (shared component): the step list with words "Done" / "Now" / "Next".
- **Card "The page will get"** (shared Card): what the page will hold. v3 adds "Your draft saves as you go. Leaving is safe."
- **StatusPanel** (shared component): done panel, "Your Week 42 page is ready." with "Open the page" and "Back to templates" (v3).
- **UndoToast** (shared component): after "Make the page", Undo 5:00.
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | "Step 2 of 4", one question, Back / Skip / Next, progress chips. | TFV2-0288 SPEC + TESTS |
| loading | Skeleton, v3 sr text "Loading the template". | TFV2-0288 SPEC |
| empty | No questions: "Make the page" at once. v3: "No questions in this one." + "Add questions in the builder". | TFV2-0288 SPEC; v3 |
| error | Ticket names the state, no copy. v3: "Couldn't load this template. Your data is safe, and so are the answers you gave." + Retry. | TFV2-0288 SPEC; v3 |
| offline | Answers stay on the device; the page is made when back online. | TFV2-0288 SPEC; v3 |
| success | done: StatusPanel "Your Week 42 page is ready." + Undo toast 5:00. | TFV2-0288 SPEC + TESTS |
| disabled | n/a. Every answer is optional; nothing blocks Next. | TFV2-0288 DO_NOT |
| skipped step | "Skip this one" leaves the answer blank; it becomes an empty heading on the page. | TFV2-0288 TESTS; v3 flow 3 |
| resume | v3: "Pick up where you left off?" when a draft exists. | v3 flow 6 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0288) — these win where the v3 file differs
| EN | HE |
|---|---|
| Step {n} of {total} | שלב {n} מתוך {total} |
| Next | הבא |
| Back | חזרה |
| Skip this one | לדלג על זה |
| Make the page | ליצור את הדף |
| Done | בוצע |
| Now | עכשיו |
| The page will get | מה ייכנס לדף |

### Full string table from `docs/design/v3/screens/web/template-run.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the question | דלגו לשאלה |
| `back` | Templates | תבניות |
| `top.title` | Weekly page | דף שבועי |
| `st.offline` | You're offline. Your answers stay here, and the page is made when you're back. | אין חיבור כרגע. התשובות נשמרות כאן, והדף ייווצר כשתחזרי לרשת. |
| `step.word` | Step | שלב |
| `step.of` | of | מתוך |
| `q2` | What three things matter this week? | אילו שלושה דברים חשובים השבוע? |
| `a1.label` | Page name | שם הדף |
| `a1.help` | We filled in this week's name. Change it if you like. | מילאנו את שם השבוע. אפשר לשנות. |
| `a2.label` | Write one per line. Small is fine. | כתבי אחד בכל שורה. קטן זה בסדר. |
| `a2.v` | Finish the Thursday talk Book the moving van with Yoni Sleep before midnight | לסיים את ההרצאה של יום חמישי להזמין טנדר למעבר עם יוני לישון לפני חצות |
| `a2.help` | These become the first three tasks on the page. | אלה יהיו שלוש המשימות הראשונות בדף. |
| `a3.label` | How much energy do you expect to have? | כמה אנרגיה את מצפה שתהיה לך? |
| `en.quiet` | Quiet | שקט |
| `en.steady` | Steady | יציב |
| `en.push` | Push | דחיפה |
| `a3.help` | The plan for the week gets lighter or fuller to match. You can change it any day. | התוכנית לשבוע תהיה קלה או מלאה יותר בהתאם. אפשר לשנות בכל יום. |
| `a4.label` | Which fixed things should go on the page? | אילו דברים קבועים להכניס לדף? |
| `ev1` | Dentist | רופאת שיניים |
| `d.wed` | Wed | רביעי |
| `ev2` | Thursday talk | ההרצאה של יום חמישי |
| `d.thu` | Thu | חמישי |
| `ev3` | Dinner with Dana | ארוחת ערב עם דנה |
| `d.fri` | Fri | שישי |
| `btn.back` | Back | חזרה |
| `btn.skip` | Skip this one | לדלג על זה |
| `btn.next` | btn.next | הבא |
| `steps.h` | Steps | שלבים |
| `s1` | Name the page | שם לדף |
| `st.done` | st.done | בוצע |
| `s2` | Three things that matter | שלושה דברים חשובים |
| `st.now` | st.now | עכשיו |
| `s3` | Energy this week | אנרגיה השבוע |
| `st.next` | st.next | הבא |
| `s4` | Fixed things | דברים קבועים |
| `gets.h` | The page will get | מה ייכנס לדף |
| `gets.1` | A week strip, Monday to Sunday | פס שבוע, שני עד ראשון |
| `gets.2` | Your three things, as tasks | שלושת הדברים שלך, כמשימות |
| `gets.3` | An energy check-in | בדיקת אנרגיה |
| `gets.4` | The fixed things you pick | הדברים הקבועים שתבחרי |
| `gets.note` | Your draft saves as you go. Leaving is safe. | הטיוטה נשמרת תוך כדי. אפשר לצאת בלי לאבד כלום. |
| `done.title` | Your Week 42 page is ready. | הדף של שבוע 42 מוכן. |
| `done.body` | Three tasks, an energy check-in and two fixed things. Anything can be changed on the page. | שלוש משימות, בדיקת אנרגיה ושני דברים קבועים. אפשר לשנות הכל בדף עצמו. |
| `done.open` | Open the page | לפתוח את הדף |
| `done.back` | Back to templates | חזרה לתבניות |
| `empty.title` | No questions in this one. | אין שאלות בתבנית הזו. |
| `empty.body` | This template doesn't ask anything, so the page can be made straight away. | התבנית הזו לא שואלת כלום, אז אפשר ליצור את הדף מיד. |
| `empty.make` | Make the page | ליצור את הדף |
| `empty.edit` | Add questions in the builder | להוסיף שאלות בבנייה |
| `loading` | Loading the template | טוען את התבנית |
| `error.title` | Couldn't load this template. | לא הצלחנו לטעון את התבנית הזו. |
| `error.body` | Your data is safe, and so are the answers you gave. | המידע שלך שמור, וגם התשובות שכבר נתת. |
| `st.retry` | Retry | לנסות שוב |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `a1.v [value]` | Week 42 | שבוע 42 |
| `side.label [aria-label]` | Your progress | ההתקדמות שלך |
| `q1` | What should this page be called? | איך לקרוא לדף הזה? |
| `q3` | How does this week feel? | איך השבוע הזה מרגיש? |
| `q4` | Anything fixed this week? | יש משהו קבוע השבוע? |
| `btn.make` | Make the page | ליצור את הדף |
| `toast.made` | Week 42 page made | הדף של שבוע 42 נוצר |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `toast.undo`, `toast.dismiss`, `toast.sub`, `toast.title`

### Design tokens used
- Step surface `.tp-surface` (`--tp-paper`, `--tp-shadow-card`, `--tp-radius-xl`, padding `--tp-space-8`); side cards `.tp-card` (`--tp-line` border, `--tp-radius-lg`).
- Top bar `.tp-glass`, radius `--tp-radius-lg`.
- "Next" / "Make the page" primary `--tp-accent` / `--tp-on-accent`; Back secondary; Skip ghost.
- Done panel: StatusPanel, serif title `--tp-text-xl`, body `--tp-ink-muted`; done icon `--tp-done-wash` / `--tp-done` when `data-tone="done"`.
- Progress words `--tp-text-sm`. Step numbers `.tp-num`. Field outline `--tp-line-control`, radius `--tp-radius-md`.
- Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Data: `templates.get`, `templates.getRunDraft` (TFV2-0288 STEPS 3; TFV2-0239).
- Next / Back / Skip: `templates.saveRunDraft({ templateId, step, answer })` autosaves. Back keeps the answer.
- Make the page: `templates.apply({ templateId, answers })` → a page id; Undo 5:00 (v3: `pages.remove`).
- Never judge an answer; never require one (TFV2-0288 DO_NOT).
- After each step, focus moves to the new question heading so the screen reader reads it.
- Step list words are text. The done panel is announced.
- Hebrew: logical properties; the split mirrors. User answers `dir="auto"`.

### Motion
- Step change and done panel: ≤250 ms (`--tp-dur-slow` 240 ms, `--tp-ease-out`; exit 160 ms ease-in). Toast 240 ms. Button press 120 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** glass top bar, no tab bar. One column: the step first, then progress and "The page will get". Buttons full width.
- **1280:** no rail. Split: step on the start side, side column on the end side (up to `--tp-coach-w`). Split is one column under 1024.
- Playwright: EN and HE at 390 and 1280 for steps, skip, make the page + Undo, empty, loading, error, offline (TFV2-0288 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0288 | Template run screen | MVP | |
| TFV2-0239 | Template run draft (backend) | MVP | OPEN: where drafts are stored |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN template-run-1: Where are run drafts stored: a `templateRunDrafts` table or a field on `templates`? It may need a schema change. (TFV2-0239 OPEN)
- OPEN template-run-2: Offline says answers "stay on device", but drafts are saved on the server. How are offline answers kept and synced? (TFV2-0288 SPEC vs TFV2-0239)
- OPEN template-run-3: v3's step 4 offers this week's fixed events from `calendar.listFixed`. No ticket builds it. Keep that step type? (v3 header vs TFV2-0288)
- OPEN template-run-4: The ticket gives no error copy, no resume prompt copy, and no done-panel body or button labels. v3 has them ("Pick up where you left off?", "Open the page", "Back to templates"). Confirm them. (TFV2-0288 SPEC vs v3)
- OPEN template-run-5: Question answer types (one line, list, segmented energy choice, checkboxes) appear only in v3. Which answer types does MVP support? (v3 vs TFV2-0288, TFV2-0239)
- OPEN template-run-6: v3 says Undo removes the page with `pages.remove`. Which ticket owns that call? (v3 header)
