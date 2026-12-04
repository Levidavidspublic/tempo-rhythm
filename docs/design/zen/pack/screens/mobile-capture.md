# Capture — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/capture.tsx` | TFV2-0323 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-capture.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/capture.tsx` (exists on integration) · **Layout:** mobile shell; v3 shows it as a bottom sheet over Today (v3 `MobileTabs`, modal) · **v3 file:** `docs/design/v3/screens/mobile/capture.html`
**Built by:** TFV2-0323 (screen) · TFV2-0319 (tab bar + TouchRow), TFV2-0321 (EN/HE strings + RTL) · no backend ticket in the pack

### Purpose
A person writes down one thought fast and saves it, with an Undo.

### Who sees it and when
- Anyone signed in who taps the floating "+" on Today, Tasks or Notes, or "Add a task" (v3 flow 1; Today, Tasks, Notes v3 files).
- It opens with the text box focused (v3 flow 1).
- After saving, the sheet stays open for the next thought (v3 flow 4). Close goes back (`router.back()`).

### Components
- **MobileSheet** (v3; components.md §2.17): glass bottom sheet, title "Capture", grabber, Close button, scrim. Today stays behind it and is inert.
- **Text input** (TFV2-0323 SPEC): label "What's on your mind?". The ticket says "title input + body"; v3 has one box (OPEN mobile-capture-1).
- **Save button** (TFV2-0323 SPEC): primary, accent. Ticket label "Save"; v3 label names the choice: "Add to Today" / "Add to Inbox" (OPEN mobile-capture-2).
- **Hint** (v3): "One line is enough. You can tidy it up later."
- **Segmented, "Where should it go?"** (v3): Today (default) or Inbox, with a line under it that explains the choice. Scope OPEN (mobile-capture-3).
- **PushToTalk "Hold to talk"** (v3): speech to text into the box. Scope OPEN (mobile-capture-3).
- **"Not now"** (v3): secondary action that closes.
- **StateError notice** (v3): words stay in the box, Try again.
- **StateOffline** banner (v3).
- **UndoToast** (TFV2-0323 SPEC): "Saved." with Undo for 5 minutes.

### States
| State | What shows | Source |
|---|---|---|
| default | Sheet titled "Capture", focused box "What's on your mind?", "Save". | TFV2-0323 SPEC; v3 flow 1 |
| loading | While saving, the Save button shows a spinner. v3 also has a speech loading line: "Writing down what you said"; the box stays editable. | TFV2-0323 SPEC; v3 flow 6 |
| empty | Save is disabled until the box has text. v3 hint: "One line is enough." | TFV2-0323 SPEC + TESTS; v3 flow 5 |
| error | Ticket lists it with no copy. v3: "Couldn't save that. Your words are still here." and Try again. The text stays. | TFV2-0323 SPEC; v3 flow 7 |
| offline | Offline banner shows and the text is kept (ticket test). v3: capture still works and saves on the phone, syncing later (OPEN mobile-capture-4). | TFV2-0323 TESTS; v3 flow 8 |
| success | Toast "Saved." with a 5-minute Undo. v3: the box clears and the sheet stays open. | TFV2-0323 SPEC + TESTS; v3 flow 4 |
| disabled | Save, while the box is empty and while saving. | TFV2-0323 SPEC |
| undo | Undo in the toast removes what was just saved. | TFV2-0323 SPEC; v3 actions |

### Visible strings (EN / HE)

### From the ticket (TFV2-0323) — these win where the v3 file differs
| EN | HE |
|---|---|
| Capture | לכידה |
| What's on your mind? | מה על דעתך? |
| Save | שמור |
| Saved. | נשמר. |

### Full string table from `docs/design/v3/screens/mobile/capture.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `top.title` | Today | היום |
| `date.eyebrow` | Good morning, Maya | בוקר טוב, מאיה |
| `date.title` | Monday, 12 October | יום שני, 12 באוקטובר |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `tab.today` | Today | היום |
| `tab.tasks` | Tasks | משימות |
| `tab.coach` | Coach | מאמן |
| `tab.notes` | Notes | פתקים |
| `tab.more` | More | עוד |
| `cap.title` | Capture | לכידה |
| `offline.title` | You're offline. | אין חיבור כרגע. |
| `offline.body` | Capture still works. It saves on your phone and syncs when you're back. | הלכידה עדיין עובדת. זה נשמר בטלפון ויסונכרן כשהחיבור יחזור. |
| `err.title` | Couldn't save that. | לא הצלחנו לשמור את זה. |
| `err.body` | Your words are still here. This is on our side, not yours. | המילים שלך עדיין כאן. זה אצלנו, לא אצלך. |
| `state.retry` | Try again | לנסות שוב |
| `cap.label` | What's on your mind? | מה עובר לך בראש? |
| `cap.help` | One line is enough. You can tidy it up later. | שורה אחת מספיקה. אפשר לסדר אחר כך. |
| `load.label` | Writing down what you said | רושמים את מה שאמרת |
| `cap.or` | or | או |
| `ptt.hold` | Hold to talk | החזיקי כדי לדבר |
| `ptt.help` | Hold, speak, let go. Your words show up in the box above. | החזיקי, דברי, שחררי. המילים יופיעו בתיבה למעלה. |
| `dest.label` | Where should it go? | לאן זה הולך? |
| `dest.today` | Today | היום |
| `dest.inbox` | Inbox | תיבת הדואר הנכנס |
| `dest.help.today` | It joins today's list. The coach won't move it without asking. | זה מצטרף לרשימה של היום. המאמן לא יזיז את זה בלי לשאול. |
| `save.today` | Add to Today | הוספה להיום |
| `cap.cancel` | Not now | לא עכשיו |
| `cap.close [aria-label]` | Close | סגירה |
| `cap.ph [placeholder]` | Call the bank about my card | להתקשר לבנק בקשר לכרטיס |
| `toast.title` | Done | בוצע |
| `toast.sub` | You can undo for | אפשר לבטל עוד |
| `toast.undo` | Undo | ביטול |
| `toast.dismiss` | Dismiss | סגירה |
| `ptt.release` | Listening… let go to send | מקשיב… שחררי כדי לשלוח |
| `save.inbox` | Add to Inbox | הוספה לתיבה |
| `dest.help.inbox` | It waits in your Inbox. Sort it whenever you like. | זה מחכה בתיבה. אפשר למיין מתי שנוח לך. |
| `added.today` | Added to Today | נוסף להיום |
| `added.inbox` | Saved to Inbox | נשמר בתיבה |
| `added.sub` | You can undo for | אפשר לבטל עוד |
| `voice.sample` | Call the bank about my card | להתקשר לבנק בקשר לכרטיס |
| `undone` | Back in the box. Nothing was saved. | חזר לתיבה. שום דבר לא נשמר. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): `state.retried`

### Design tokens used
- The ticket names `--tp-field`, `--tp-input` and `--tp-btn`; these are not real tokens (OPEN mobile-capture-6). Use: box on `--tp-paper`, outline `--tp-line-control`, label `--tp-ink`, hint `--tp-ink-muted`, radius `--tp-radius-md`.
- Save: `--tp-accent` with `--tp-on-accent`. The one accent on the sheet.
- Sheet and toast are glass: `--tp-glass`, `--tp-glass-line`, `--tp-glass-edge`, `--tp-shadow-float`, `--tp-glass-blur`, `--tp-glass-saturate`; fallback `--tp-glass-solid`. Scrim `--tp-scrim` (DESIGN §5).
- Error notice and offline banner: `--tp-caution` on `--tp-caution-wash` (v3 tone caution).
- Spacing `--tp-space-*`; touch `--tp-touch`; focus ring `--tp-accent`, `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Save: through the existing task/note path (TFV2-0323 GOAL). Existing `capture.tsx` calls `api.tasks.createQuick` and undoes with `api.tasks.remove`. v3 names `tasks.create` (Today) and `capture.create` (Inbox); `convex/capture.ts` does not exist (OPEN mobile-capture-5).
- Undo: removes the saved item within 5 minutes.
- Close, scrim or "Not now": `router.back()`. v3: nothing is lost; a draft stays on the phone.
- v3 Hold to talk: press and hold to record, let go to send to `voice.transcribeClip`; that function is not in `convex/voice.ts`.
- Focus: the box gets focus on open. Focus is trapped in the sheet and returns to the "+" on close (components.md §2.17 MobileSheet).
- Screen reader: the sheet is `role="dialog"` labelled by "Capture". Error is `role="alert"`; offline banner and speech loading line are `role="status"`. The disabled Save says it is disabled.
- RTL: the box uses `dir="auto"` per paragraph (TFV2-0323 SPEC). The sheet layout mirrors.

### Motion
- Toast rises in 240 ms `--tp-dur-slow`, leaves in 160 ms `--tp-dur-exit` (TFV2-0323 SPEC "≤250 ms toast"; DESIGN §7). Sheet opens with the panel timing, 240 ms. Button press 120 ms. Only transform and opacity.
- Reduced motion: all instant; the spinner is replaced by a still label.

### Layout at 390 px and 1280 px
- **390:** v3 sheet spans the width, sits on the bottom edge, max height 88% of the screen, with bottom safe-area padding. Box at full width, then the voice row, the "Where should it go?" control, then Save (full width) and "Not now". Today shows dimmed behind the scrim. No sideways scroll.
- **1280:** native screen. components.md §2.17 says MobileSheet centres as a dialog at 768 and up. The ticket tests at 1280; confirm that is what shows (OPEN mobile-capture-7).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0323 | Mobile screen: Capture | Gen 1 | |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | tab bar behind the sheet |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | |

### OPEN
- OPEN mobile-capture-1: The ticket says "title input + body"; v3 has one box. One box or two? (TFV2-0323 GOAL vs v3)
- OPEN mobile-capture-2: The ticket's button reads "Save"; v3 reads "Add to Today" / "Add to Inbox". The ticket wins; confirm. (TFV2-0323 SPEC vs v3 flow 3)
- OPEN mobile-capture-3: Are the v3 extras in scope here: Today / Inbox choice and "Hold to talk"? The ticket names neither. If voice stays, should it be gated by `voice.availability` like Coach? (TFV2-0323 SPEC vs v3)
- OPEN mobile-capture-4: Offline: the ticket test says the banner shows and the text is kept; v3 says the save goes through on the phone and syncs later. Which one? (TFV2-0323 TESTS vs v3 flow 8)
- OPEN mobile-capture-5: v3 names `tasks.create`, `capture.create`, `capture.inboxCount` and `voice.transcribeClip`. Only `tasks.create` exists; the code uses `tasks.createQuick`. Confirm the design follows the existing functions. (v3 header vs `convex/`)
- OPEN mobile-capture-6: The ticket names `--tp-field`, `--tp-input`, `--tp-btn`. These are not tokens in `globals.css`. Map to the real tokens listed above? (TFV2-0323 SPEC)
- OPEN mobile-capture-7: What should this native screen show at 1280 px: the MobileSheet as a centred dialog? (TFV2-0323 TESTS; components.md §2.17)
- OPEN mobile-capture-8: No copy (EN or HE) in the ticket for the error and offline states. v3 has EN only: "Couldn't save that. Your words are still here. This is on our side, not yours.", "You're offline. Capture still works. …". Also no Hebrew for the hint, "Where should it go?", "Today" / "Inbox" and their lines, "Hold to talk" and its help, "Writing down what you said", "Not now", "Try again" (or is Retry `נסה שוב` from TFV2-0321 used?). Please supply. (v3; TFV2-0323 SPEC)
- OPEN mobile-capture-9: The screen uses MobileSheet (TFV2-0320), but the ticket depends only on TFV2-0319 and TFV2-0321. Add TFV2-0320 to Depends? (TFV2-0323 DEPENDS; tickets.json)
