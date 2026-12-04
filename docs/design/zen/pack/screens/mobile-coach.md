# Coach — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/(tabs)/coach.tsx` | TFV2-0324 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- The same tokens via NativeWind (names match `tokens.json`). A 390 px frame, the mobile tab bar, and a floating capture button (44 px+).
- The mobile top bar carries the logo and the mascot status (28 px + word). Sheets are glass with a solid fallback and slide up in 240 ms.
- In-app motion rules apply (≤ 250 ms). Onboarding may use marketing scenes.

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-coach.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/(tabs)/coach.tsx` (exists on integration) · **Layout:** mobile shell, tab screen (v3 `MobileTabs`) · **v3 file:** `docs/design/v3/screens/mobile/coach.html`
**Built by:** TFV2-0324 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · MicToggle (shared component) · no backend ticket in the pack

### Purpose
A person talks with the coach in writing, and can switch to a voice call when voice is on.

### Who sees it and when
- Anyone signed in who taps the Coach tab (TFV2-0319).
- The mic entry is shown to everyone, but works only when `voice.availability` says voice is available (TFV2-0324 GOAL, STEPS 4).
- Live voice is not built here; it is TFV2-0389 (TFV2-0324 DO_NOT).

### Components
- **MobileTopBar** (v3): title "Coach", a "Start a voice call" button, the avatar link to Settings. v3 adds a line: "Reads Today and your notes. Asks before changing anything."
- **Thread list rows** (TFV2-0324 SPEC; components.md §2.10 ChatHistoryList): one row per conversation with title, time and last line. v3 does not show a thread list (OPEN mobile-coach-1).
- **Conversation** (v3): UserMessage and CoachMessage bubbles, newest at the bottom, with a time stamp.
- **ProposalCard + ChangePreview** (v3; components.md §2.10): shows exactly what would change (Add / Move / Remove, word + icon), with Accept, Edit, Reject.
- **ReadAloudButton** (v3): "Read aloud" on coach messages.
- **Composer** (TFV2-0324 SPEC; v3): text box, Send, and the mic entry. v3 placeholder "Message the coach" and hint "Every change waits for your yes."
- **Mic entry** (TFV2-0324 SPEC: MicToggle, accent; shared component): opens the voice call. Disabled with a calm reason when voice is unavailable.
- **Starting points** (v3 empty): three buttons "Plan my day with me", "Make a task smaller", "I'm stuck".
- **TypingIndicator** (v3): loading line.
- **StateError**, **StateOffline**, **UndoToast** (v3).
- **TabBar** (TFV2-0319): Coach is current.

### States
| State | What shows | Source |
|---|---|---|
| default | Thread list rows, each with its title, plus the composer and mic entry. v3 shows one open conversation instead. | TFV2-0324 GOAL + TESTS; v3 flow 1 |
| loading | Ticket lists it with no copy. v3: "Opening your conversation" with a quiet typing indicator. | TFV2-0324 SPEC; v3 flow 7 |
| empty | No threads: "Say hello, or tell the coach what's on your mind." v3 adds a coach hello and three starting points. | TFV2-0324 SPEC + TESTS; v3 flow 6 |
| error | Ticket lists it with no copy. v3: "Couldn't reach the coach. Your data is safe. Today works without the coach." and Try again. | TFV2-0324 SPEC; v3 flow 8 |
| offline | Ticket lists it with no copy. v3: past messages stay readable, the composer is hidden, banner "You're offline. The coach needs a connection. Your list and notes still work." | TFV2-0324 SPEC; v3 flow 9 |
| mic-disabled | Mic button disabled, with the reason in words: "Voice isn't switched on yet. Typing works as always." | TFV2-0324 SPEC + TESTS |
| success | n/a as a separate state. A sent message shows in the thread and the reply streams in (v3). | v3 header |
| disabled | Only the mic entry (mic-disabled). Composer is hidden, not disabled, when offline (v3). | TFV2-0324; v3 flow 9 |
| undo | After Accept: Undo toast for 5 minutes (v3 title "2 changes made to Today"). | v3 `?state=undo` |

### Visible strings (EN / HE)

### From the ticket (TFV2-0324) — these win where the v3 file differs
| EN | HE |
|---|---|
| Coach | מאמן |
| Say hello, or tell the coach what's on your mind. | אמור שלום, או ספר למאמן מה על דעתך. |
| Voice isn't switched on yet. Typing works as always. | הקול עדיין לא מופעל. ההקלדה עובדת כרגיל. |

### Full string table from `docs/design/v3/screens/mobile/coach.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the message box | דלגי לתיבת ההודעה |
| `top.title` | Coach | מאמן |
| `coach.sub` | Reads Today and your notes. Asks before changing anything. | קורא את היום ואת הפתקים שלך. שואל לפני כל שינוי. |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | The coach needs a connection. Your list and notes still work. | המאמן צריך חיבור. הרשימה והפתקים שלך ממשיכים לעבוד. |
| `day.today` | Today | היום |
| `msg.you` | You | את |
| `msg.user` | Can you add "call the bank" to today, and move the slides to tomorrow? I'm wiped. | אפשר להוסיף ״להתקשר לבנק״ להיום, ולהעביר את השקפים למחר? אני גמורה. |
| `coach.name` | Coach | מאמן |
| `msg.coach` | A lighter day makes sense. Here is exactly what would change on Today. Nothing moves until you say yes. | יום קל יותר נשמע נכון. הנה בדיוק מה ישתנה בהיום. שום דבר לא זז עד שתגידי כן. |
| `read.aloud` | Read aloud | הקראה |
| `prop.title` | 2 changes to Today | 2 שינויים בהיום |
| `prop.target` | Mon 12 Oct | שני 12 באוק׳ |
| `op.add` | Add | הוספה |
| `chg.bank` | Call the bank | להתקשר לבנק |
| `chg.bank.d` | Task · 10 min · before | משימה · 10 דק׳ · עד |
| `op.move` | Move | העברה |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `chg.from` | Today | היום |
| `chg.to` | Tomorrow, Tue 13 Oct | מחר, שלישי 13 באוק׳ |
| `proposal.accept` | Accept | אישור |
| `proposal.edit` | Edit | עריכה |
| `proposal.reject` | Reject | דחייה |
| `empty.opener` | Hi Maya. I can see Today. Ask me to plan, shrink or sort anything. Nothing changes until you say yes. | היי מאיה. אני רואה את היום. אפשר לבקש ממני לתכנן, להקטין או לסדר כל דבר. שום דבר לא משתנה עד שתגידי כן. |
| `sug.plan` | Plan my day with me | לתכנן איתי את היום |
| `sug.smaller` | Make a task smaller | להקטין משימה |
| `sug.stuck` | I'm stuck | נתקעתי |
| `loading` | Opening your conversation | פותחים את השיחה שלך |
| `err.title` | Couldn't reach the coach. | לא הצלחנו להגיע למאמן. |
| `state.safe` | Your data is safe. | הנתונים שלך בטוחים. |
| `err.body` | Today works without the coach. | היום עובד גם בלי המאמן. |
| `state.retry` | Try again | לנסות שוב |
| `composer.label` | Message the coach | הודעה למאמן |
| `composer.hint` | Every change waits for your yes. | כל שינוי מחכה לאישור שלך. |
| `tab.today` | Today | היום |
| `tab.tasks` | Tasks | משימות |
| `tab.coach` | Coach | מאמן |
| `tab.notes` | Notes | פתקים |
| `tab.more` | More | עוד |
| `more.title` | More | עוד |
| `more.journal` | Journal | יומן |
| `more.habits` | Habits | הרגלים |
| `more.calendar` | Calendar | לוח שנה |
| `more.routines` | Routines | שגרות |
| `more.templates` | Templates | תבניות |
| `more.settings` | Settings | הגדרות |
| `top.call [aria-label]` | Start a voice call | התחלת שיחה קולית |
| `top.avatar [aria-label]` | Settings for Maya Ronen | הגדרות של מאיה רונן |
| `thread.label [aria-label]` | Conversation with the coach | שיחה עם המאמן |
| `composer.ph [placeholder]` | Ask, plan, or think out loud | לשאול, לתכנן, או לחשוב בקול |
| `composer.voice [aria-label]` | Talk instead (voice call) | לדבר במקום (שיחה קולית) |
| `composer.send [aria-label]` | Send | שליחה |
| `tab.label [aria-label]` | Main | ראשי |
| `more.close [aria-label]` | Close | סגירה |
| `proposal.accepted` | Done. Today has the new task, and the slides are on tomorrow. | בוצע. המשימה החדשה בהיום, והשקפים עברו למחר. |
| `proposal.rejected` | Left as it was. Nothing changed. | נשאר כמו שהיה. שום דבר לא השתנה. |
| `proposal.doneEditing` | Done editing | סיום עריכה |
| `toast.title` | 2 changes made to Today | בוצעו 2 שינויים בהיום |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `read.stop` | Stop reading | עצירת ההקראה |
| `reply.wait` | Got it. Let me look at Today first. | הבנתי. רגע, אני מסתכל על היום קודם. |
| `undo.done` | Undone. Today is back the way it was. | בוטל. היום חזר להיות כמו שהיה. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `state.retried`

### Design tokens used
- Ground `--tp-ground`; messages and list on `--tp-paper`; text `--tp-ink`, time and meta `--tp-ink-muted`.
- Composer box: the ticket names `--tp-field`, not a real token (OPEN mobile-coach-6). Use `--tp-paper`, outline `--tp-line-control`, radius `--tp-radius-md`. Send is ink, not accent (DESIGN §9 Composer).
- Mic entry: `--tp-accent` with `--tp-on-accent` (TFV2-0324 SPEC). Disabled mic: `--tp-ink-subtle` with the reason in `--tp-ink-muted`.
- ProposalCard: `--tp-paper`, `--tp-line-card`, `--tp-shadow-card`; Add / Move / Remove use `--tp-done`, `--tp-info`, `--tp-danger` with their washes, always with a word and an icon.
- Top bar, tab bar, toast are glass (`--tp-glass`, `--tp-glass-line`, `--tp-glass-edge`, `--tp-shadow-float`; fallback `--tp-glass-solid`).
- Offline banner `--tp-caution` on `--tp-caution-wash`. Times in `--tp-font-mono` via `tp-num`.
- Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Send: the ticket names no backend function. Existing `coach.tsx` uses `api.coach.sendMessage` and `api.coach.reply`; v3 names `coach.send` (OPEN mobile-coach-5).
- Proposal Accept / Edit / Reject: existing code uses `api.coach.createProposal`, `currentProposal`, `decideProposal`; v3 names `coach.applyProposal`, `editProposal`, `rejectProposal`, `undoProposal`.
- Read aloud: `voice.speak({ text, lang })` (v3; exists in `convex/voice.ts`).
- Mic entry: `router.push("/voice-call")` when available (v3). Gate: `voice.availability` (exists in `convex/voice.ts`; built by TFV2-0366, not in Depends).
- Threads: existing code uses `api.conversations.list` and `create`, and `api.messages.list`.
- Screen reader: conversation is `role="log"`. Loading is `role="status"`; error is `role="alert"`. The disabled mic has its reason as its description, not only a greyed icon. Read aloud is a toggle with `aria-pressed`.
- Focus: v3 has a "Skip to the message box" link first. Send, mic and Read aloud are 44 px targets.
- RTL: composer `dir="auto"` (TFV2-0324 SPEC). Bubbles and list flow from inline-start.

### Motion
- New messages and rows drop in once, 240 ms. Toast rises 240 ms, exits 160 ms. Button press 120 ms. Max 250 ms; only transform and opacity (TFV2-0324 NUMBERS; DESIGN §7).
- Typing dots pulse only without reduced motion (components.md §2.10).
- Reduced motion: all instant; dots still; the "Opening your conversation" words carry the meaning.

### Layout at 390 px and 1280 px
- **390:** glass top bar, then the thread list or conversation, full-bleed. The composer sits above the tab bar (v3 flow 5). Content leaves room for composer + tab bar. No sideways scroll.
- **1280:** native screen. TFV2-0319 hides the tab bar at 768 and up. The ticket tests at 1280; what shows is OPEN (mobile-coach-3).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0324 | Mobile screen: Coach | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | four tabs; conflicts with v3 and code (OPEN mobile-coach-2) |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | |

### OPEN
- OPEN mobile-coach-1: The ticket asks for a thread list (titles per thread, empty = no threads). v3 shows one conversation and no list. Does the tab open on the list, then a thread? Where do the conversation, proposal card and composer sit? (TFV2-0324 GOAL + TESTS vs v3)
- OPEN mobile-coach-2: TFV2-0319 says four tabs (Today, Coach, Tasks, Notes). v3 and the current code have five (Today, Tasks, Coach, Notes, More). Which is right? (TFV2-0319 vs v3 + code)
- OPEN mobile-coach-3: What should this native screen show at 1280 px? (TFV2-0324 TESTS vs TFV2-0319)
- OPEN mobile-coach-4: Which voice reasons can show on the disabled mic? The ticket quotes only "Voice isn't switched on yet."; TFV2-0386 also has language, daily-limit and resting copy. (TFV2-0324 SPEC; TFV2-0386 in tickets.json)
- OPEN mobile-coach-5: v3 names `coach.getThread`, `coach.send`, `coach.applyProposal`, `editProposal`, `rejectProposal`, `undoProposal`, `pages.getDaily`; none exist in `convex/`. Confirm the design follows the existing `coach.*`, `conversations.*`, `messages.*` functions. (v3 header vs `convex/`)
- OPEN mobile-coach-6: The ticket names `--tp-field`; it is not a token. Use the field tokens above? (TFV2-0324 SPEC)
- OPEN mobile-coach-7: v3 has two voice entries: a top-bar "Start a voice call" button and a composer mic ("Talk instead (voice call)"). Keep both, or only the composer mic the ticket names? (v3 vs TFV2-0324 SPEC)
- OPEN mobile-coach-8: No Hebrew (and no ticket copy) for: loading "Opening your conversation", error "Couldn't reach the coach. …", offline banner text, the top-bar line "Reads Today and your notes. …", the coach hello, the three starting points, "Message the coach", "Every change waits for your yes.", "Read aloud", "Accept" / "Edit" / "Reject", "Add" / "Move" / "Remove", the Undo toast title, and the mic button names. Please supply. (v3; TFV2-0324 SPEC)
- OPEN mobile-coach-9: The screen uses the top bar from TFV2-0318 (TempoShell) and voice gate TFV2-0366, but Depends lists only TFV2-0319 and TFV2-0321. Add them? (TFV2-0324 DEPENDS; tickets.json)
