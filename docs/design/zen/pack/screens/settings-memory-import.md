# Import memory — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/settings/memory/import` | TFV2-0225 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Plain settings sections on paper. A dyslexia-mode switch and text size S / M / L appear in Preferences.
- Preferences also gets a theme row ("Look": Ukiyo-e / Sumi-e) once Amit picks the ship theme (OPEN, RULES H9).
- Memory items show their tags, which can be edited here; tags are never shown in chat.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/settings-memory-import.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** `/settings/memory/import` (`apps/web/app/(tempo)/settings/memory/import/page.tsx`, exists on integration) · **Layout:** TempoShell + PageLayout `--narrow` · **v3 file:** `docs/design/v3/screens/web/memory-import.html`
**Built by:** TFV2-0225 (screen) · TFV2-0219 (component) · no backend ticket in Depends

### Purpose
A person brings what ChatGPT or Claude remembers about them into Tempo, choosing item by item what to keep, with nothing saved until Save.

### Who sees it and when
- A signed-in person who presses "Import from ChatGPT or Claude" on What Tempo remembers, or on its empty state (TFV2-0224 SPEC; v3 memory).
- REWRITE-PLAN §5.1 lists it as `(tempo)/settings/memory/import` (TFV2-0225 WHY).

### Components
- **TempoShell** (TFV2-0021) + **PageLayout `--narrow`** (TFV2-0086) + **PageHeader** (TFV2-0088): back link "What Tempo remembers", title, one sub line.
- **Step 1 section** "1. Add the memory text":
  - **Form** (TFV2-0111).
  - **Segmented** (TFV2-0098) "Where is it from?": ChatGPT / Claude.
  - **Segmented** "How do you want to add it?": Paste text / Upload a file (v3).
  - **Textarea** (TFV2-0114), `dir="auto"`, with the tip line and an inline error.
  - **File input** (v3): text or Markdown, up to 1 MB, "read once and isn't kept".
  - Secondary button "Find the items".
- **Step 2 section** "2. Choose what Tempo keeps":
  - Count line ("7 items found in your ChatGPT memory").
  - **ImportReview** (TFV2-0219): each item has Keep / Edit / Drop (`role=radio`), a note line, and the duplicate note where it applies.
  - **Button, primary** "Save N items". The one accent action.
  - Ghost button "Back to the text".
- **StatusPanel** (TFV2-0056), tone done: "N memories saved." + body + link "What Tempo remembers".
- **UndoToast** (TFV2-0038): "Memories saved", Undo for 5 minutes.
- **StateEmpty / StateLoading / StateError / StateOffline** (TFV2-0120 / 0121 / 0122 / 0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Step 1: source, method, paste box with tip, "Find the items". | TFV2-0225 SPEC; v3 |
| loading | Skeleton; label "Reading your memory text". | v3 |
| empty | "Tempo didn't find anything to remember in that text." + body + "Try other text". | TFV2-0225 SPEC; v3 |
| error | "Couldn't read that." + "Nothing was saved, and your memories are as they were…" + Retry. | TFV2-0225 SPEC; v3 |
| offline | Banner "You're offline. Changes save when you're back." + "You can review the items now. Saving waits until you reconnect." | TFV2-0225 SPEC; v3 |
| success | Saved panel "N memories saved." + toast with Undo. | TFV2-0225 TESTS; v3 flow 6 |
| disabled | Not named by the tickets. | — |
| empty paste | Find with an empty box: inline error under the box ("There's nothing to read yet…"). | TFV2-0225 TESTS; v3 |
| review (`?view=review`) | Step 2 list. Count under the list updates as items are kept or dropped. | TFV2-0219; v3 header |
| edit item | The item becomes an editable field; note "Editing: type your change". | TFV2-0219 |
| drop item | Struck through; note "Will be left out". | TFV2-0219; v3 flow 4 |
| duplicate | Note "Tempo already remembers something close to this. Keeping it won't make a second copy." | TFV2-0219 |
| undo | Undo in the toast: back to the review; toast "Undone. Nothing was saved." | TFV2-0225 TESTS; v3 dictionary |

### Visible strings (EN / HE)

### From the ticket (TFV2-0225) — these win where the v3 file differs
| EN | HE |
|---|---|
| Bring your memory from ChatGPT or Claude | להביא את הזיכרון שלך מ־ChatGPT או מ־Claude |
| So you don't have to explain yourself twice. You'll see every item first and choose what to keep. Nothing is saved until you press Save. | כדי שלא תצטרכי להסביר את עצמך פעמיים. תראי כל פריט קודם ותבחרי מה לשמור. שום דבר לא נשמר עד שתלחצי על שמירה. |
| Add the memory text | להוסיף את טקסט הזיכרון |
| Where is it from? | מאיפה זה? |
| Find the items | למצוא את הפריטים |
| Choose what Tempo keeps | לבחור מה Tempo ישמור |
| memories saved. | זיכרונות נשמרו. |
| Tempo didn't find anything to remember in that text. | Tempo לא מצא בטקסט הזה משהו לזכור. |
| Couldn't read that. | לא הצלחנו לקרוא את זה. |
| You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |

### Full string table from `docs/design/v3/screens/web/memory-import.html` (the ticket cites it as the string source)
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
| `mi.crumb` | Import | ייבוא |
| `mi.title` | Bring your memory from ChatGPT or Claude | להביא את הזיכרון שלך מ־ChatGPT או מ־Claude |
| `mi.sub` | So you don't have to explain yourself twice. You'll see every item first and choose what to keep. Nothing is saved until you press Save. | כדי שלא תצטרכי להסביר את עצמך פעמיים. תראי כל פריט קודם ותבחרי מה לשמור. שום דבר לא נשמר עד שתלחצי על שמירה. |
| `off.title` | You're offline. Changes save when you're back. | אין חיבור כרגע. השינויים יישמרו כשתחזרי. |
| `off.body` | You can review the items now. Saving waits until you reconnect. | אפשר לעבור על הפריטים עכשיו. השמירה תחכה עד שהחיבור יחזור. |
| `s1.title` | Add the memory text | להוסיף את טקסט הזיכרון |
| `s1.from` | Where is it from? | מאיפה זה? |
| `s1.how` | How do you want to add it? | איך להוסיף? |
| `s1.paste` | Paste text | הדבקת טקסט |
| `s1.upload` | Upload a file | העלאת קובץ |
| `s1.pasteLabel` | Paste it here | להדביק כאן |
| `s1.tip` | Tip: ask ChatGPT or Claude "List everything you remember about me", then copy the whole answer. | טיפ: בקשי מ־ChatGPT או מ־Claude ״תכתוב את כל מה שאתה זוכר עליי״, ואז העתיקי את כל התשובה. |
| `s1.err` | There's nothing to read yet. Paste some text, or switch to Upload a file. | עוד אין מה לקרוא. הדביקי טקסט, או עברי להעלאת קובץ. |
| `s1.fileLabel` | Choose a text or Markdown file | לבחור קובץ טקסט או Markdown |
| `s1.fileHelp` | Up to 1 MB. The file is read once and isn't kept. | עד 1 MB. הקובץ נקרא פעם אחת ולא נשמר. |
| `s1.find` | Find the items | למצוא את הפריטים |
| `s2.title` | Choose what Tempo keeps | לבחור מה Tempo ישמור |
| `s2.found` | items found in your ChatGPT memory | פריטים נמצאו בזיכרון שלך מ־ChatGPT |
| `s2.help` | Keep what's true and useful. Edit anything that's a bit off. Drop the rest. Nothing is saved yet. | שמרי מה שנכון ושימושי. ערכי מה שקצת לא מדויק. ותרי על השאר. שום דבר עוד לא נשמר. |
| `i1` | Works as a product designer, mostly from home. | עובדת כמעצבת מוצר, בעיקר מהבית. |
| `c.keep` | Keep | לשמור |
| `c.edit` | Edit | לערוך |
| `c.drop` | Drop | לוותר |
| `n.keep` | Will be saved | יישמר |
| `i2` | Prefers Hebrew for voice and English for writing. | מעדיפה עברית בקול, ואנגלית בכתיבה. |
| `i3` | Her manager is Dana. | המנהלת שלה היא דנה. |
| `i3.dup` | Tempo already remembers something close to this. Keeping it won't make a second copy. | Tempo כבר זוכר משהו קרוב לזה. שמירה לא תיצור עותק שני. |
| `i4` | Has a brother named Yoni. | יש לה אח בשם יוני. |
| `i5` | Is planning a talk for Thursday. | מתכננת הרצאה ליום חמישי. |
| `i6` | Lives in Haifa. | גרה בחיפה. |
| `i7` | Likes plans with no more than three things a day. | אוהבת תוכניות של לא יותר משלושה דברים ביום. |
| `s2.save1` | Save | לשמור |
| `s2.save2` | items | פריטים |
| `s2.back` | Back to the text | חזרה לטקסט |
| `sv.title` | memories saved. | זיכרונות נשמרו. |
| `sv.body` | The coach can use them from now on. You can forget any of them later, one by one. | המאמן יכול להשתמש בהם מעכשיו. אפשר לשכוח כל אחד מהם אחר כך, אחד אחד. |
| `empty.title` | Tempo didn't find anything to remember in that text. | Tempo לא מצא בטקסט הזה משהו לזכור. |
| `empty.body` | That's okay. Try copying the full answer from ChatGPT or Claude, including the list of things it knows. | זה בסדר. נסי להעתיק את כל התשובה מ־ChatGPT או מ־Claude, כולל רשימת הדברים שהוא יודע. |
| `empty.action` | Try other text | לנסות טקסט אחר |
| `loading` | Reading your memory text | קורא את טקסט הזיכרון שלך |
| `error.title` | Couldn't read that. | לא הצלחנו לקרוא את זה. |
| `error.body` | Nothing was saved, and your memories are as they were. Try again, or paste the text instead of a file. | שום דבר לא נשמר, והזיכרונות שלך נשארו כמו שהיו. נסי שוב, או הדביקי את הטקסט במקום קובץ. |
| `st.retry` | Retry | לנסות שוב |
| `tab.tasks` | Tasks | משימות |
| `rail.pages` | Pages | דפים |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `tab.label [aria-label]` | Main | ראשי |
| `import.keep` | Will be saved | יישמר |
| `import.edit` | Editing: type your change | עריכה: הקלידי את השינוי |
| `import.drop` | Will be left out | לא יישמר |
| `sv.toast` | Memories saved | הזיכרונות נשמרו |
| `sv.undone` | Undone. Nothing was saved. | בוטל. שום דבר לא נשמר. |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `state.retried` | Loaded. | נטען. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Section titles `--tp-font-serif`; step numbers in `.tp-num`.
- Textarea and file input `--tp-line-control`; error text `--tp-danger`; help `--tp-ink-muted`, `--tp-text-sm`.
- Import rows on `--tp-paper`, `--tp-line` borders. Segmented `--tp-sunken` / `--tp-accent-wash`. Dropped row text `--tp-ink-subtle` with strike-through.
- Duplicate note `--tp-info` tone (word + icon).
- Save button `--tp-accent` / `--tp-on-accent`, `--tp-radius-md`.
- Status panel done tone `--tp-done-wash` / `--tp-done`; title `--tp-text-xl` (TFV2-0056).
- Offline banner `--tp-caution-wash`. Toast `--tp-glass`, `--tp-shadow-float`.

### Interactions, keyboard and screen reader
- Find the items: `importPreview` (TFV2-0225 STEPS 3; TFV2-0192). Saves nothing.
- Keep / Edit / Drop: local state only (v3 header).
- Save: `importCommit` (TFV2-0193). Keep and edited items are saved; dropped items are discarded.
- Undo: `undoImport` within 5 minutes (TFV2-0194).
- Never save before Save. Never keep the raw text (TFV2-0225 DO_NOT).
- Each Keep / Edit / Drop group is a radiogroup; arrow keys move and swap in RTL.
- Choosing Edit moves focus into the item's text field.
- The count line is a live status. The empty-paste error is tied to the textarea with `aria-describedby`; the textarea gets `aria-invalid`.
- After Save, focus moves to the saved panel title.
- Hebrew: RTL. Item text `dir="auto"`.

### Motion
- Review list rows drop in once (240 ms). Toast rises 240 ms, exits 160 ms. Button press 120 ms. Max 250 ms (TFV2-0225 NUMBERS).
- Reduced motion: all instant, no shimmer.

### Layout at 390 px and 1280 px
- **390:** one column. Segmented controls full width. Keep / Edit / Drop sit under each item's text. Save is full width.
- **1280:** rail + narrow page. Keep / Edit / Drop sit at the end of each row.
- Playwright checks every state at both widths in EN and HE (TFV2-0225 STEPS 4).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0225 | Memory import screen | MVP | |
| TFV2-0219 | ImportReview | MVP | |

### OPEN
- OPEN memory-import-1: The ticket route is `/settings/memory/import`; v3 says `/memory/import`. The design follows the ticket. Confirm. (TFV2-0225 SCOPE vs v3 header)
- OPEN memory-import-2: Backend names differ: the ticket uses `importPreview` / `importCommit` / `undoImport({ memoryIds })` (TFV2-0192–0194); v3 uses `memory.parseImport` / `memory.importReview` / `undoImport({ batchId })`. The design follows the ticket. Confirm. (TFV2-0225 STEPS 3 vs v3 header)
- OPEN memory-import-3: `importPreview` takes `text` only, but v3 offers file upload with a `fileId`. Is the file read in the browser and sent as text? (TFV2-0192 vs v3 header)
- OPEN memory-import-4: The duplicate note says "something close to this", but `importCommit` only skips exact lower-case matches. What rule shows the note? (TFV2-0219 vs TFV2-0193)
- OPEN memory-import-5: Offline, can "Find the items" run at all, since it calls the backend? Should it be disabled with a reason? (v3 offline copy; TFV2-0225 SPEC)
- OPEN memory-import-6: The backend also accepts Grok and "other" as sources. The screen offers only ChatGPT and Claude. Keep it to two? (TFV2-0192 vs TFV2-0225 SPEC)
- OPEN memory-import-7: Where do the backend limit errors show ("Keep it under 1 MB", "Save up to 300 items at a time")? Inline under the box, or as the error state? (TFV2-0192; TFV2-0193)
