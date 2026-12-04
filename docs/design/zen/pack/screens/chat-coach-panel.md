# Coach panel — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| alpha | app | app | status | no | no | `web: (tempo)/today` | TFV2-0221, TFV2-0200 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Coach panel per DESIGN › App screens: paper sheet. Coach messages sit on paper; the user's on a soft indigo wash (A) or ink-grey wash (B).
- Proposal cards have Accept / Edit / Not now, plus a 5-minute Undo after Accept.
- The crisis card is plain and immediate (RULES R7): no wave, no red alarm, no wobbly mascot.
- Typing dots run an uneven 1.4 s cycle and stop after 20 s. Under reduced motion they become the word "Thinking…" (EXTRAPOLATED).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/chat-coach-panel.md`. Strings here are final unless the design layer above changes them.*

**Generation:** MVP · **Route:** opened inside `/today` (`apps/web/app/(tempo)/today/page.tsx` and `apps/web/components/coach/CoachPanel.tsx`, both exist on integration) · **Layout:** TempoShell (panel in the coach slot) · **v3 file:** `docs/design/v3/screens/web/coach.html`
**Built by:** TFV2-0221 (screen), TFV2-0200 (CoachPanel) · TFV2-0204, TFV2-0213 (components) · TFV2-0154 (backend)

### Purpose
The coach opens beside Today, answers in short lines, and shows an exact preview of any change that the person can accept, edit or reject.

### Who sees it and when
- Anyone signed in on Today, by pressing the CoachButton or Ctrl J (TFV2-0200 TESTS), or "Make it smaller" on Next up (TFV2-0124 SPEC).
- It opens at the person's current dial (APP-FLOW §6).
- The page behind stays in place and usable (TFV2-0200 SPEC).

### Components
- **CoachPanel** (TFV2-0200): glass panel with head (title "Coach", sub "Reads Today and your pages. Asks before changing anything."), close button ("Close coach"), voice button ("Talk with voice"), thread slot, composer slot.
- **CoachMessage** (TFV2-0201) and **UserMessage** (v3): who-label ("Coach" / "You") and text (`dir="auto"`). v3 adds "Read aloud" on coach messages (see OPEN coach-panel-4).
- **ProposalCard**, task variant (TFV2-0213): head "2 changes to Today", date "Mon 12 Oct", change rows with an op word and icon ("Add", "Move"), title, detail ("Task · 10 min · before 12:00", "Today → Tomorrow, Tue 13 Oct"), buttons Accept / Edit / Reject.
- **Composer** (TFV2-0204): label "Message the coach", placeholder "Ask, plan, or think out loud", attach button ("Attach a page"), send button ("Send", ink not accent), hint "The coach can be wrong. Every change waits for your yes."
- **TypingIndicator** (TFV2-0201; v3): loading and streaming.
- **UndoToast** (TFV2-0038): "2 changes made to Today" + "You can undo for 5:00" + Undo.
- **Moved note** on Today (TFV2-0221 SPEC): "Moved to tomorrow: Draft 3 slides for Thursday."
- **StateError** and **StateOffline** inside the panel (TFV2-0122, TFV2-0123 patterns).
- **CoachButton** (TFV2-0203): the opener.

### States
| State | What shows | Source |
|---|---|---|
| default | Thread (newest at the bottom) and composer; Today behind with TaskBlock and open count. | TFV2-0221 SPEC; TFV2-0200 SPEC |
| loading | Typing indicator, screen reader hears "Opening your conversation". | TFV2-0221 SPEC |
| empty | Opener "Hi Maya. I can see Today. Ask me to plan, shrink or sort anything. Nothing changes until you say yes." | TFV2-0221 SPEC |
| error | "Couldn't reach the coach." + body + Retry. | TFV2-0221 SPEC; v3 |
| offline | "The coach is offline. Your list still works." The composer is hidden. | TFV2-0221 SPEC; TFV2-0204 |
| thinking | After send, "Thinking…" until the reply streams in. | TFV2-0154 SPEC |
| success (accept) | Preview applied to Today at once; toast "2 changes made to Today" + Undo; card note "Done. Today has the new task, and the slides are on tomorrow."; moved note on Today. | TFV2-0221 SPEC; v3 strings |
| rejected | "Left as it was. Nothing changed." | TFV2-0213; v3 strings |
| editing | Titles in the preview become editable; "Done editing". | TFV2-0213; v3 strings |
| disabled | Send is disabled while the box is empty. | TFV2-0204 SPEC |
| undo | `?state=undo` shows the toast with the 5-minute countdown. | v3 header |
| message errors | "Message is empty." / "That message is too long. Try a shorter one." | TFV2-0154 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0221, TFV2-0200) — these win where the v3 file differs
| EN | HE |
|---|---|
| Hi Maya. I can see Today. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | היי מאיה. אני רואה את היום. אפשר לבקש ממני לתכנן, להקטין או לסדר כל דבר. שום דבר לא משתנה עד שתאשרי. |
| Opening your conversation | פותח את השיחה שלך |
| Couldn't reach the coach. | לא הצלחנו להגיע למאמן. |
| The coach is offline. Your list still works. | המאמן לא זמין כרגע. הרשימה שלך ממשיכה לעבוד. |
| 2 changes made to Today | בוצעו 2 שינויים בהיום |
| Moved to tomorrow: Draft 3 slides for Thursday. | עבר למחר: לנסח 3 שקפים ליום חמישי. |
| Coach | מאמן |
| Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| Close coach | סגירת המאמן |
| Talk with voice | לדבר בקול |

### Full string table from `docs/design/v3/screens/web/coach.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to conversation | דלגו לשיחה |
| `rail.search` | Search or jump to | חיפוש או מעבר אל |
| `nav.today` | Today | היום |
| `nav.inbox` | Inbox | תיבת קליטה |
| `nav.coach` | Coach | מאמן |
| `nav.history` | Chat history | היסטוריית שיחות |
| `rail.pages` | Pages | דפים |
| `nav.week` | Week 42 | שבוע 42 |
| `nav.moving` | Moving flat | מעבר דירה |
| `nav.talk` | Thursday talk | הרצאה ביום חמישי |
| `nav.templates` | Templates | תבניות |
| `nav.dyslexia` | Reading font | גופן קריאה |
| `nav.settings` | Settings | הגדרות |
| `top.crumb` | Pages | דפים |
| `page.title` | Monday, 12 October | יום שני, 12 באוקטובר |
| `tag.daily` | daily | יומי |
| `page.from` | Made from the Daily template | נוצר מתבנית היום |
| `h.tasks` | Tasks | משימות |
| `tasks.open` | open | פתוחות |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `tag.work` | work | עבודה |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `task.rx` | Pick up prescription | לאסוף מרשם מבית המרקחת |
| `task.before` | before | עד |
| `moved.note` | Moved to tomorrow: Draft 3 slides for Thursday. | עבר למחר: לנסח 3 שקפים ליום חמישי. |
| `coach.name` | Coach | מאמן |
| `coach.sub` | Reads Today and your pages. Asks before changing anything. | קורא את היום ואת הדפים שלך. שואל לפני כל שינוי. |
| `st.coachOffline` | The coach is offline. Your list still works. | המאמן לא זמין כרגע. הרשימה שלך ממשיכה לעבוד. |
| `msg.you` | You | את |
| `msg.user` | Can you add "call the bank" to today, and move the slides to tomorrow? I'm wiped. | אפשר להוסיף ״להתקשר לבנק״ להיום, ולהעביר את השקפים למחר? אני גמורה. |
| `msg.coach` | A lighter day makes sense. Here is exactly what would change on Today. Nothing moves until you say yes. | יום קל יותר נשמע נכון. זה בדיוק מה שישתנה בהיום. שום דבר לא זז עד שתאשרי. |
| `read.aloud` | Read aloud | הקראה |
| `prop.title` | 2 changes to Today | 2 שינויים בהיום |
| `prop.target` | Mon 12 Oct | יום ב׳ 12.10 |
| `op.add` | Add | הוספה |
| `chg.bank` | Call the bank | להתקשר לבנק |
| `chg.bank.d` | Task · 10 min · before | משימה · 10 דק׳ · עד |
| `op.move` | Move | העברה |
| `chg.from` | Today | היום |
| `chg.to` | Tomorrow, Tue 13 Oct | מחר, יום ג׳ 13.10 |
| `proposal.accept` | Accept | אישור |
| `proposal.edit` | Edit | עריכה |
| `proposal.reject` | Reject | דחייה |
| `empty.opener` | Hi Maya. I can see Today. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | היי מאיה. אני רואה את היום. אפשר לבקש ממני לתכנן, להקטין או לסדר כל דבר. שום דבר לא משתנה עד שתאשרי. |
| `loading` | Opening your conversation | פותח את השיחה שלך |
| `error.title` | Couldn't reach the coach. | לא הצלחנו להגיע למאמן. |
| `error.body` | Your list is safe, and Today works without the coach. | הרשימה שלך שמורה, והיום עובד גם בלי המאמן. |
| `st.retry` | Retry | לנסות שוב |
| `composer.label` | Message the coach | הודעה למאמן |
| `composer.hint` | The coach can be wrong. Every change waits for your yes. | המאמן יכול לטעות. כל שינוי מחכה לאישור שלך. |
| `tab.tasks` | Tasks | משימות |
| `tab.cal` | Calendar | לוח שנה |
| `tab.more` | More | עוד |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `composer.voice [aria-label]` | Talk with voice | לדבר בקול |
| `coach.close [aria-label]` | Close coach | סגירת המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.attach [aria-label]` | Attach a page | צירוף דף |
| `composer.send [aria-label]` | Send | שליחה |
| `coach.open [aria-label]` | Open coach (Ctrl J) | פתיחת המאמן (Ctrl J) |
| `tab.label [aria-label]` | Main | ראשי |
| `proposal.accepted` | Done. Today has the new task, and the slides are on tomorrow. | בוצע. המשימה החדשה בהיום, והשקפים עברו למחר. |
| `proposal.rejected` | Left as it was. Nothing changed. | נשאר כמו שהיה. שום דבר לא השתנה. |
| `proposal.doneEditing` | Done editing | סיום עריכה |
| `toast.title` | 2 changes made to Today | בוצעו 2 שינויים בהיום |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `state.retried` | Loaded. | נטען. |
| `read.stop` | Stop reading | עצירת ההקראה |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Panel glass: `--tp-glass`, `--tp-glass-solid` fallback, `--tp-glass-edge`, `--tp-glass-line`, `--tp-glass-blur`, `--tp-glass-saturate`; shadow `--tp-shadow-float`. Width: see OPEN coach-panel-1.
- Below 1280: sheet over the page with `--tp-scrim`; sheet radius `--tp-radius-xl`.
- Messages: coach text plain on the panel, user text in a `--tp-sunken` bubble, radius `--tp-radius-lg` (v3 `tempo.css`); who-label `--tp-ink-muted`, `--tp-tracking-label`.
- ProposalCard `--tp-paper`, `--tp-line-strong` border, radius `--tp-radius-lg` (v3 `tempo.css`); op words: add `--tp-done` on `--tp-done-wash`, move `--tp-info` on `--tp-info-wash`, remove `--tp-danger` on `--tp-danger-wash` (v3 `tempo.css` `.tp-change`); Accept is the panel's accent `--tp-accent` / `--tp-on-accent`.
- Composer outline `--tp-line-control`; send button `--tp-ink` (not accent) (DESIGN §9).
- Toast `--tp-glass`; error `--tp-danger`; offline `--tp-caution-wash`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Touch `--tp-touch`. Motion `--tp-dur-slow`, `--tp-dur-exit`, `--tp-ease-out`, `--tp-ease-in`.

### Interactions, keyboard and screen reader
- Send → `coach.send` (TFV2-0154: `send({ conversationId, content })`); the reply streams in. Retry re-runs only the last turn.
- Accept → applies the exact preview, Undo 5 minutes. Edit → edits titles in place. Reject → nothing changes (TFV2-0221 STEPS 3; TFV2-0213). Nothing changes without Accept.
- Ctrl J or the CoachButton opens the panel; focus lands on the thread. Esc closes it; focus returns to the opener (TFV2-0200 SPEC + TESTS).
- The streaming message has `aria-busy="true"` (TFV2-0201). The toast is `aria-live=polite`; Undo is a button.
- Proposal change rows say the op in words, never icon or colour alone (DESIGN §9 ChangePreview).
- No JSON anywhere (TFV2-0221 DO_NOT).
- Hebrew: `dir="rtl"`, logical start/end spacing, chevrons mirrored; the panel docks on the inline end (TFV2-0200 SPEC).

### Motion
- Panel slides in from the trailing edge, ≤250 ms ease-out (`--tp-dur-slow`); closes at `--tp-dur-exit` 160 ms ease-in (TFV2-0200 SPEC; DESIGN §7). Toast rises 240 ms. Button press 120 ms.
- Reduced motion: open and close are instant; the typing indicator does not animate.

### Layout at 390 px and 1280 px
- **390:** the panel is a bottom sheet over Today; never a modal dialog (TFV2-0200 DO_NOT). The composer sits at the bottom of the sheet. No sideways scroll.
- **1280:** the panel docks on the right of Today (left in Hebrew), beside the paper.
- **1024–1279:** the ticket says bottom sheet; DESIGN §8 says a floating glass sheet with a scrim (OPEN coach-panel-2).
- Playwright: open, send, accept → Undo toast, edit, reject, and each state, at 390 and 1280, EN and HE (TFV2-0221 TESTS; TFV2-0200 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0221 | Screen: coach panel over Today | MVP | |
| TFV2-0200 | CoachPanel | MVP | |
| TFV2-0204 | Composer (coach wiring) | MVP | |
| TFV2-0213 | ProposalCard base + task variant | MVP | |
| TFV2-0154 | Coach chat: send + Thinking + Retry | MVP | |

### OPEN
- OPEN coach-panel-1: TFV2-0200 sets the docked panel to a fixed 360 px; the shell token `--tp-coach-w` is 400 px. Which width? (TFV2-0200 SPEC vs TFV2-0021)
- OPEN coach-panel-2: Between 1024 and 1279 px, is the panel a bottom sheet (TFV2-0200) or a floating glass sheet with a scrim (DESIGN §8)? (TFV2-0200 SPEC vs DESIGN §8)
- OPEN coach-panel-3: The error body is not given in the ticket ("+ body"). v3 has "Your list is safe, and Today works without the coach." Use it? (TFV2-0221 SPEC vs v3)
- OPEN coach-panel-4: "Read aloud" on coach messages and the "Talk with voice" head button are voice features (Gen 1, TFV2-0387, TFV2-0388). Do they show at MVP, hidden, or disabled with a reason? (TFV2-0200 SPEC; v3 flow 5)
- OPEN coach-panel-5: Two waiting labels exist: "Thinking…" (TFV2-0154) and "Coach is writing" (TFV2-0222, coach thread). Which shows in the panel while the reply streams? (TFV2-0154 vs TFV2-0222)
- OPEN coach-panel-6: Action names: the ticket uses `send({ conversationId, content })`; v3 uses `coach.send({ threadId, text })`, `coach.applyProposal`, `coach.editProposal`, `coach.rejectProposal`, `coach.undoProposal`. Which backend functions apply, edit, reject and undo a proposal? No ticket in this pack names them. (TFV2-0154 SPEC vs v3 actions; gap)
- OPEN coach-panel-7: The opener copy says "Hi Maya." (the v3 sample person). Should it use the name from onboarding step 2, and what does it say when no name was given? (TFV2-0221 SPEC; TFV2-0061 step 2; gap)
- OPEN coach-panel-8: What does "Attach a page" open, and is it in scope at MVP? (TFV2-0204 SPEC; gap)
