# Module preview — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/modules/preview/[draftId]` | TFV2-0276 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/modules-module-preview.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/modules/preview/[draftId]` (`apps/web/app/(tempo)/modules/preview/[draftId]/page.tsx`, exists on integration; `apps/web/e2e/module-preview.spec.ts` not on integration) · **Layout:** TempoShell + PageLayout `--wide` + Split · **v3 file:** `docs/design/v3/screens/web/module-preview.html`
**Built by:** TFV2-0276 (screen) · TFV2-0272 (component) · Split, Card, CoachArtifact, Notice, MobileSheet (shared components) · StateOffline (TFV2-0123, shared component)

### Purpose
A person sees a module the coach wrote, drawn on a real page, and approves or discards it; a module that failed its check can never go live.

### Who sees it and when
- A signed-in person after the coach writes a module (PRD F-41/F-42; v3 Modules "ask for a new module").
- Only for a draft that still exists. An approved or discarded draft shows the empty state.

### Components
- **PageHeader** (shared component): eyebrow "New module · waiting for your approval", the module name, and who wrote it and when (v3).
- **Split** (shared component): preview on the start side, summary and decision on the end side.
- **Preview card** (shared Card): the module drawn on a real daily page, badge "Read only". Existing content marked "Already on your page, unchanged" (v3).
- **CoachArtifact** (shared component): the new part, marked "Added by this module" in words, not only colour.
- **ModuleSummary** (TFV2-0272): "What this module does" with Page types, Adds, Changes, Runs, Check ("Passed…" / "Didn't pass…"), and Stop it.
- **Approve** (primary) and **Discard** (secondary), with a note that Approve is live at once with 5 minutes of Undo (v3).
- **Notice** (shared component): invalid notice with "Ask the coach to fix it"; approved notice; discarded notice.
- **MobileSheet** (shared component, `role="alertdialog"`): "Discard this module?" with "Keep it for now" and "Discard".
- **UndoToast** (shared component): after Approve, 5:00.
- **StateOffline** (TFV2-0123, shared component).

### States
| State | What shows | Source |
|---|---|---|
| default | Read-only preview, summary, Approve and Discard. | TFV2-0276 SPEC + TESTS |
| loading | Skeleton, v3 sr text "Loading the preview". | TFV2-0276 SPEC |
| empty | "There's nothing to preview here." v3 adds "This module was already approved or discarded." + "Back to Modules". | TFV2-0276 SPEC; v3 |
| error | "Couldn't load this preview. Nothing has changed." + Retry. | TFV2-0276 SPEC |
| offline | Preview stays readable; Approve waits until reconnect. | TFV2-0276 SPEC; v3 |
| success | approved: done notice + Undo toast for 5 minutes. | TFV2-0276 SPEC + TESTS |
| disabled | invalid: Approve is `aria-disabled` with the reason. | TFV2-0276 SPEC + TESTS |
| invalid | `?view=invalid`: "This module has a problem, so it can't go live." + plain reason + "Ask the coach to fix it". Check row reads "Didn't pass." | TFV2-0276 SPEC; TFV2-0272 |
| discard confirm | Sheet "Discard this module?" with cancel and confirm. | TFV2-0276 SPEC + TESTS |
| discarded | Notice that it was discarded; nothing on any page changed. | TFV2-0276 SPEC; v3 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0276) — these win where the v3 file differs
| EN | HE |
|---|---|
| New module · waiting for your approval | מודול חדש · מחכה לאישור שלך |
| Approve | אישור |
| Discard | לוותר |
| Discard this module? | לוותר על המודול הזה? |
| This module has a problem, so it can't go live. | יש במודול הזה בעיה, ולכן הוא לא יכול לעלות. |
| Read only | לקריאה בלבד |

### Full string table from `docs/design/v3/screens/web/module-preview.html` (the ticket cites it as the string source)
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
| `mp.name` | Evening wind-down | התכנסות לערב |
| `mp.eyebrow` | New module · waiting for your approval | מודול חדש · מחכה לאישור שלך |
| `mp.sub1` | The coach wrote this today at | המאמן כתב אותו היום ב־ |
| `mp.sub2` | , from what you asked for. Nothing is live yet. | , לפי מה שביקשת. שום דבר עוד לא פעיל. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | You can look at the preview. Approving waits until you reconnect. | אפשר להסתכל על התצוגה. האישור יחכה עד שהחיבור יחזור. |
| `inv.title` | This module has a problem, so it can't go live. | יש במודול הזה בעיה, ולכן הוא לא יכול לעלות. |
| `inv.body` | It asks for a countdown clock, and Tempo doesn't have one to draw. Nothing on your pages has changed. The coach can fix it, or you can discard it. | הוא מבקש שעון ספירה לאחור, ו־Tempo לא יודע לצייר כזה. שום דבר בדפים שלך לא השתנה. המאמן יכול לתקן אותו, או שאפשר לוותר עליו. |
| `inv.fix` | Ask the coach to fix it | לבקש מהמאמן לתקן |
| `pv.title` | Preview on your daily page, Mon | תצוגה בדף היומי שלך, יום ב׳ |
| `pv.month` | Oct | באוקטובר |
| `pv.readonly` | Read only | לקריאה בלבד |
| `pv.existing` | Already on your page, unchanged | כבר בדף שלך, בלי שינוי |
| `pv.t1` | Call the bank | להתקשר לבנק |
| `unit.min` | min | דק׳ |
| `pv.t2` | Draft 3 slides for Thursday | להכין 3 שקפים ליום חמישי |
| `pv.added` | Added by this module | נוסף על ידי המודול |
| `pv.newTitle` | Wind down, from | התכנסות, החל מ־ |
| `pv.c1` | Phone on the charger in the kitchen | הטלפון על המטען במטבח |
| `pv.c2` | Write tomorrow's one thing | לכתוב את הדבר האחד של מחר |
| `pv.c3` | Lights low, ten pages of a book | אור עמום, עשרה עמודים מספר |
| `what.title` | What this module does | מה המודול הזה עושה |
| `what.shapes` | Page types | סוגי דפים |
| `what.shapesV` | Daily pages only | דפים יומיים בלבד |
| `what.adds` | Adds | מוסיף |
| `what.addsV1` | One checklist, "Wind down", with 3 items, from | רשימה אחת, ״התכנסות״, עם 3 פריטים, החל מ־ |
| `what.changes` | Changes | משנה |
| `what.changesV` | Daily pages from Tue 13 Oct get the checklist at the bottom. Your tasks, time blocks and older pages stay as they are. | דפים יומיים החל מיום ג׳ 13.10 יקבלו את הרשימה בתחתית. המשימות, בלוקי הזמן והדפים הקודמים נשארים כמו שהם. |
| `what.runs` | Runs | מריץ |
| `what.runsV` | Nothing. No code, no reminders, no messages. | כלום. בלי קוד, בלי תזכורות, בלי הודעות. |
| `what.check` | Check | בדיקה |
| `what.checkOk` | Passed. It only uses things Tempo can draw. | עבר. הוא משתמש רק במה ש־Tempo יודע לצייר. |
| `what.checkBad` | Didn't pass. See the note above. | לא עבר. ראי את ההערה למעלה. |
| `what.stop` | Stop it | להפסיק |
| `what.stopV` | Switch it off in Modules, any time. Plain mode pauses it too. | לכבות במודולים, בכל רגע. גם מצב פשוט משהה אותו. |
| `mp.approve` | Approve | אישור |
| `mp.discard` | Discard | לוותר |
| `mp.approveHelp` | Approve makes it live at once. You can undo for 5 minutes, and turn it off any time after. | אישור מפעיל אותו מיד. אפשר לבטל במשך 5 דקות, ולכבות בכל רגע אחר כך. |
| `ok.title` | Evening wind-down is live. | התכנסות לערב פעיל. |
| `ok.body` | You'll see it on tomorrow's daily page. | תראי אותו בדף היומי של מחר. |
| `ok.back` | Back to Modules | חזרה למודולים |
| `dis.title` | Discarded. Nothing changed. | ויתרת עליו. שום דבר לא השתנה. |
| `dis.body` | You can ask the coach for a different version whenever you like. | אפשר לבקש מהמאמן גרסה אחרת מתי שתרצי. |
| `empty.title` | There's nothing to preview here. | אין כאן מה להציג. |
| `empty.body` | This module was already approved or discarded. Your modules are all in one place. | המודול הזה כבר אושר או שוויתרת עליו. כל המודולים שלך נמצאים במקום אחד. |
| `loading` | Loading the preview | טוען את התצוגה המקדימה |
| `error.title` | Couldn't load this preview. | לא הצלחנו לטעון את התצוגה. |
| `error.body` | Nothing has changed on your pages. The module is still waiting for you. | שום דבר בדפים שלך לא השתנה. המודול עדיין מחכה לך. |
| `st.retry` | Retry | לנסות שוב |
| `ds.title` | Discard this module? | לוותר על המודול הזה? |
| `ds.body` | "Evening wind-down" will be thrown away. Nothing on your pages changes. You can always ask the coach for it again. | ״התכנסות לערב״ יימחק. שום דבר בדפים שלך לא משתנה. תמיד אפשר לבקש אותו שוב מהמאמן. |
| `ds.keep` | Keep it for now | להשאיר בינתיים |
| `ds.confirm` | Discard | לוותר |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `sheet.close [aria-label]` | Close | סגירה |
| `tab.label [aria-label]` | Main | ראשי |
| `toast.live` | Evening wind-down is on | התכנסות לערב פעיל |
| `toast.undone` | Undone. The module is off and nothing changed. | בוטל. המודול כבוי ושום דבר לא השתנה. |
| `inv.blocked` | Can't approve: this module didn't pass its check. | אי אפשר לאשר: המודול לא עבר את הבדיקה. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `pv.of`, `pv.done`

### Design tokens used
- Wide page: `.tp-page--wide` (max `--tp-space-20` × 16 = 1280 px). Split gap `--tp-space-6`; end column up to `--tp-coach-w`.
- Preview card `.tp-card`: `--tp-paper`, 1 px `--tp-line` border, radius `--tp-radius-lg`, padding `--tp-space-4`. "Read only" badge.
- "Added by this module" region: CoachArtifact style; its colour is not named in the ticket.
- Approve `--tp-accent` / `--tp-on-accent`, the one primary. Discard secondary. Confirm Discard in the sheet uses the danger style (`--tp-danger`, v3 `tp-btn--danger`).
- Invalid notice in the caution tone, `--tp-caution-wash` / `--tp-caution`, `role="alert"` (v3). Approved notice in the done tone, `--tp-done-wash` / `--tp-done` (v3). Offline banner caution tone.
- Sheet `--tp-glass`, `--tp-shadow-float`, scrim `--tp-scrim`.
- Times `.tp-num`. Focus ring `--tp-accent`. Touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Data: `modules.getDraft` (TFV2-0276 STEPS 3). v3 also reads `pages.getDaily` for the sample page.
- Approve: `modules.approve`, only when the check passed; live at once; Undo for 5:00 (v3: Undo → `modules.uninstall`).
- Discard: opens the sheet first; confirm calls `modules.discardDraft`. Nothing on any page changes (TFV2-0276 DO_NOT).
- Ask the coach to fix it: opens the coach (v3 `coach.send`), only in the invalid state.
- Approve must never work when the check failed (TFV2-0276 DO_NOT).
- Disabled Approve keeps focus and is described by the reason (`aria-disabled` + `aria-describedby`).
- Sheet: `role="alertdialog"`, focus trapped, Esc = keep it, focus returns to Discard.
- Preview checkboxes are read only.
- Hebrew: logical properties; the split mirrors. Times stay LTR.

### Motion
- Notices and toast appear at 240 ms, `--tp-ease-out`. Sheet in 240 ms, out 160 ms ease-in. Button press 120 ms. All ≤250 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** full-bleed paper, glass tab bar. Split becomes one column: preview first, then the summary and the buttons. The discard sheet is a bottom sheet.
- **1280:** rail + wide page. Preview on the start side, summary and decision on the end side. Split is one column under 1024.
- Playwright: EN and HE at 390 and 1280 for default, approve, discard (cancel and confirm), invalid, empty, loading, error, offline (TFV2-0276 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0276 | Module preview screen | MVP | |
| TFV2-0272 | ModuleSummary | MVP | |
| TFV2-0123 | StateOffline (shared) | MVP | |

### OPEN
- OPEN module-preview-1: No backend ticket in the pack builds `modules.getDraft`, `modules.approve` or `modules.discardDraft`, or v3's `modules.uninstall` for Undo. Which tickets build them? (TFV2-0276 STEPS 3; v3)
- OPEN module-preview-2: v3 draws the preview on `pages.getDaily` for a fixed date. Which page does the preview use: today's daily page, or a sample? (v3 header; not in TFV2-0276)
- OPEN module-preview-3: The approved, discarded, offline and invalid-reason copy, "Keep it for now", "Ask the coach to fix it", and "Already on your page, unchanged" come from v3 only. Confirm them. (v3 vs TFV2-0276 SPEC)
- OPEN module-preview-4: The ticket's error is "Couldn't load this preview. Nothing has changed." v3 says "…Nothing has changed on your pages. The module is still waiting for you." The design follows the ticket; confirm. (TFV2-0276 SPEC vs v3)
- OPEN module-preview-5: ModuleSummary's "Stop it" row has a value line in v3 ("Switch it off in Modules, any time…") but no copy in TFV2-0272. Confirm. (TFV2-0272 vs v3)
