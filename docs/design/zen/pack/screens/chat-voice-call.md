# Live voice call — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 1 | app | app | status | no | no | `apps/web/components/coach/voice/VoiceCall.tsx` | TFV2-0376, TFV2-0388 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Coach panel per DESIGN › App screens: paper sheet. Coach messages sit on paper; the user's on a soft indigo wash (A) or ink-grey wash (B).
- Proposal cards have Accept / Edit / Not now, plus a 5-minute Undo after Accept.
- The crisis card is plain and immediate (RULES R7): no wave, no red alarm, no wobbly mascot.
- Typing dots run an uneven 1.4 s cycle and stop after 20 s. Under reduced motion they become the word "Thinking…" (EXTRAPOLATED).

**Screen-specific:**

- A full-screen dialog on the washi ground with one soft wash. The audio level is an uneven bar field that stops when nobody is talking, so it is never a steady pulse (RULES R1).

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/chat-voice-call.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** none; a full-screen dialog over `/today`, opened from the coach composer (`apps/web/components/coach/voice/VoiceCall.tsx`, `CoachPanel.tsx`, `CoachChat.tsx` exist on integration; `VoiceCall.test.tsx` and `CoachPanel.test.tsx` do not) · **Layout:** TempoShell behind a full-screen dialog · **v3 file:** `docs/design/v3/screens/web/voice-call.html`
**Built by:** TFV2-0376 (VoiceCall dialog), TFV2-0388 (coach mic entry + ReadAloud wiring) · TFV2-0387 (ReadAloudButton) · TFV2-0375 (call state machine) · MicToggle, Interrupt, PushToTalk, EndCall, AudioLevel (shared components, named in SPEC) · TFV2-0386 copy (named in SPEC)

### Purpose
A live voice conversation with the coach: speak and hear replies, cut in, see everything said as text, and end the call.

### Who sees it and when
- A signed-in person who presses the mic in the coach composer, when voice is available (TFV2-0388 SPEC).
- When voice is not available, the mic stays disabled with the reason in words, and the call never opens (TFV2-0388 SPEC + TESTS).
- It opens full screen over Today; "End call" offers a way back to Today (v3 flow 1, 9).

### Components
- **Mic entry in the coach composer** (TFV2-0388; MicToggle TFV2-0379): starts the call, or is disabled with the availability reason.
- **VoiceCall dialog** (TFV2-0376): `__top` with title "Call with your coach", `__stage`, `__state` (the big state word), `__hint`, transcript dock, docked controls.
- **AudioLevel** (TFV2-0377): bars that move with the sound and carry no meaning; `aria-hidden`.
- **State word** (TFV2-0376; v3 strings): Connecting… / Listening / Speaking / Paused / Not connected.
- **Hint** (TFV2-0376): "Talk any time. You can cut in while the coach speaks."
- **LiveTranscript** (TFV2-0378; v3): both speakers ("You" / "Coach"), partial coach line marked live; "Read aloud" per coach line (TFV2-0387).
- **In-call action line** (v3 `CallActionConfirm`): "Added 'call the bank' to Today" + Undo.
- **Controls** (TFV2-0376 dock): **Interrupt** (TFV2-0380, secondary), **MicToggle** (TFV2-0379, "Mic on" / "Mic off"), **PushToTalk** (TFV2-0382, "Hold to talk"), **EndCall** (TFV2-0381, danger).
- **LanguageChip** (TFV2-0385; v3): English / עברית for the call. **Minutes badge** (v3 `CallMinutes`): "12 minutes left today · running low". Both v3 only; see OPEN voice-call-5.
- **Error notice** and **Offline banner** (v3; TFV2-0386 copy).

### States
| State | What shows | Source |
|---|---|---|
| default (live) | `data-state="live"`; state word Listening or Speaking; hint; transcript; controls. | TFV2-0376 TESTS; v3 flow 2 |
| loading (connecting) | State word "Connecting…". | TFV2-0376 TESTS; v3 |
| empty | Connected, no words yet: "Say hello, or tell the coach what's on your mind." | v3 header |
| error | Couldn't connect. Ticket copy: "Voice couldn't connect just now. Try again in a moment." + Try again. Push-to-talk still works (v3). | TFV2-0386; v3 flow 10 |
| offline | "You're offline. Changes save when you're back." What was said stays. | TFV2-0386 SPEC |
| success | An in-call action confirms in a line with Undo (5 minutes). | v3 flow 5 |
| disabled | Mic entry disabled with a reason: voice off, language not ready, or today's voice time used up. Interrupt disabled when the coach is not speaking. | TFV2-0388 SPEC; TFV2-0380 |
| idle | Before the call starts (`idle`). | TFV2-0375; TFV2-0376 |
| paused | Esc or Mic off: state word "Paused"; mic off, no new session. | TFV2-0376 TESTS; v3 actions |
| interrupted | Interrupt stops coach audio at once: "Coach stopped. Listening." | v3 strings; TFV2-0374 |
| push-to-talk held | "Listening… let go to send". | v3 strings; TFV2-0382 |
| ending / ended | `ending`, then "Call ended" with "Back to Today" (`data-ended`). | TFV2-0376 SPEC; v3 |
| voice-off / voice-language / voice-budget | Entry-point reasons in the composer, copy from TFV2-0386. | TFV2-0388 SPEC |
| session ended by server | "This voice session has ended. Start it again when you like." | TFV2-0386 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0376, TFV2-0388) — these win where the v3 file differs
| EN | HE |
|---|---|
| Call with your coach | שיחה עם המאמן שלך |
| Speaking | מדבר |
| Not connected | לא מחובר |
| Talk any time. You can cut in while the coach speaks. | דבר בכל עת. אפשר לקטוע את המאמן בזמן שהוא מדבר. |

### Full string table from `docs/design/v3/screens/web/voice-call.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the mic | דלגי למיקרופון |
| `nav.today` | Today | היום |
| `nav.coach` | Coach | מאמן |
| `nav.history` | Chat history | היסטוריית שיחות |
| `page.title` | Monday, 12 October | יום שני, 12 באוקטובר |
| `h.tasks` | Tasks | משימות |
| `task.bank` | Call the bank | להתקשר לבנק |
| `task.before` | before | עד |
| `task.slides` | Draft 3 slides for Thursday | לנסח 3 שקפים ליום חמישי |
| `unit.min` | min | דק׳ |
| `task.dana` | Email Dana about the lease | לכתוב לדנה על החוזה |
| `call.title` | Call with your coach | שיחה עם המאמן |
| `call.minutes` | minutes left today · running low | דקות נשארו היום · עומדות להיגמר |
| `call.hint` | Talk any time. You can cut in while the coach speaks. Esc pauses the mic. | אפשר לדבר בכל רגע. אפשר לקטוע את המאמן כשהוא מדבר. Esc משהה את המיקרופון. |
| `err.title` | Couldn't connect. Push-to-talk still works. | לא הצלחנו להתחבר. לחיצה לדיבור עדיין עובדת. |
| `err.body` | Hold the button below to talk. We'll keep trying the live call. | החזיקי את הכפתור למטה כדי לדבר. נמשיך לנסות את השיחה החיה. |
| `err.retry` | Try again | לנסות שוב |
| `off.title` | You're offline. | אין חיבור לרשת. |
| `off.body` | The call will reconnect when you're back. What was said stays here, and your list still works. | השיחה תתחבר מחדש כשהחיבור יחזור. מה שנאמר נשאר כאן, והרשימה שלך ממשיכה לעבוד. |
| `empty.hint` | Say hello, or tell the coach what's on your mind. | אפשר להגיד שלום, או לספר למאמן מה עובר עלייך. |
| `who.you` | You | את |
| `l1` | Hi. I'm already behind and it's only nine. | היי. אני כבר בפיגור וזה רק תשע. |
| `who.coach` | Coach | מאמן |
| `l2` | That's a hard way to start a Monday. Let's pick one thing. What feels heaviest? | זו התחלה קשה ליום שני. בואי נבחר דבר אחד. מה הכי כבד? |
| `l3` | The bank. I need to call them about my card. | הבנק. אני צריכה להתקשר אליהם בקשר לכרטיס. |
| `l4` | Okay. I added it to Today, before noon. Want me to stay on while you find the number? | בסדר. הוספתי את זה להיום, לפני הצהריים. רוצה שאשאר על הקו בזמן שאת מחפשת את המספר? |
| `act.text` | Added 'call the bank' to Today | ״להתקשר לבנק״ נוסף להיום |
| `act.undo` | Undo | ביטול |
| `call.interrupt` | Interrupt | לקטוע |
| `ptt.hold` | Hold to talk | החזיקי כדי לדבר |
| `ptt.help` | Hold with the pointer, or hold Space or Enter. Let go to send. | החזיקי עם הסמן, או החזיקי רווח או Enter. שחררי כדי לשלוח. |
| `call.end` | End call | סיום שיחה |
| `call.back` | Back to Today | חזרה להיום |
| `rail.label [aria-label]` | Pages | דפים |
| `top.menu [aria-label]` | Open pages | פתיחת הדפים |
| `top.theme [aria-label]` | Dark theme | ערכת צבעים כהה |
| `top.avatar [aria-label]` | Maya Ronen | מאיה רונן |
| `call.langLabel [aria-label]` | Call language | שפת השיחה |
| `call.transcript [aria-label]` | What was said | מה נאמר |
| `read.aloud [aria-label]` | Read aloud | הקראה |
| `call.connecting` | Connecting… | מתחבר… |
| `call.listening` | Listening | מקשיב |
| `call.speaking` | Speaking | מדבר |
| `call.paused` | Paused | מושהה |
| `call.micOn` | Mic on | המיקרופון פתוח |
| `call.micOff` | Mic off | המיקרופון כבוי |
| `call.mute` | Turn mic off | כיבוי המיקרופון |
| `call.unmute` | Turn mic on | הפעלת המיקרופון |
| `call.stopped` | (you cut in) | (קטעת) |
| `call.interrupted` | Coach stopped. Listening. | המאמן עצר. מקשיב. |
| `call.ended` | Call ended | השיחה הסתיימה |
| `call.notConnected` | Not connected | לא מחובר |
| `ptt.release` | Listening… let go to send | מקשיב… שחררי כדי לשלוח |
| `call.undone` | Undone. Nothing was added. | בוטל. שום דבר לא נוסף. |
| `read.aloud` | Read aloud | הקראה |
| `read.stop` | Stop reading | עצירת ההקראה |
| `state.retried` | Connected. | מחובר. |

Keys present in only one language in the v3 file (not rendered by default; see OPEN): 

### Design tokens used
- Dialog: full screen on `--tp-ground` / `--tp-paper`; dock as glass `--tp-glass`, `--tp-glass-solid` fallback, `--tp-glass-edge`, `--tp-glass-blur`; shadow `--tp-shadow-modal`.
- State word `--tp-font-serif`, `--tp-text-3xl`, `--tp-leading-heading` (v3 `tempo.css`); hint `--tp-ink-muted`.
- AudioLevel bars `--tp-accent` (TFV2-0377).
- MicToggle: v3 shows mic on as `--tp-accent` / `--tp-on-accent` (the one accent) and mic off as `--tp-paper` with a `--tp-line-control` border; TFV2-0379 names `--tp-danger` for muted (see OPEN voice-call-4). Interrupt secondary `--tp-line-control`. EndCall `--tp-danger`.
- Transcript: who-labels `--tp-ink-muted`; live line marked with a word, not colour alone.
- Minutes badge and language chip: `--tp-sunken`, radius `--tp-radius-pill`; "running low" with `--tp-caution`.
- Error notice `--tp-danger-wash`; offline `--tp-caution-wash`.
- Focus ring `--tp-accent`, `--tp-focus-w` / `--tp-focus-gap`. Controls at least `--tp-touch`. Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Start: the mic in the composer mounts `VoiceCall`, gated by `voice.availability` (TFV2-0388). The call state machine runs `idle → connecting → live → ending` and renews the lease (TFV2-0375).
- Mic toggle turns the mic on and off without a new session. Esc pauses (mic off) (TFV2-0376 TESTS).
- Interrupt → `session.interrupt()`; the person can also just start talking (TFV2-0380; v3 flow 4).
- Push-to-talk: hold with pointer, or hold Space or Enter; release to send (TFV2-0382).
- End call → `voice.endSession`, then close (TFV2-0381).
- Read aloud per text reply → `voice.speak`; `aria-pressed`; never reads the crisis card (TFV2-0387).
- Dialog: `role="dialog" aria-modal="true"`; focus moves in and is trapped; the first stop is the mic (v3 skip link "Skip to the mic"). The state word is `aria-live`; the transcript list is `aria-live=polite` (TFV2-0376; TFV2-0378).
- A transcript line that signals crisis goes through the normal coach send and shows the fixed card, with no TTS (TFV2-0392).
- Hebrew: controls and labels at inline start; transcript lines `dir="auto"`; the language chip names each language in its own `lang`.

### Motion
- Dialog opens at `--tp-dur-slow` (240 ms), closes at 160 ms. Audio bars move with sound. Button press 120 ms. Max 250 ms (TFV2-0376 SPEC; DESIGN §7).
- Reduced motion: dialog instant; audio bars static, no pulse (TFV2-0377).

### Layout at 390 px and 1280 px
- **390:** the dialog fills the screen. Title and badges at top, state word in the middle, transcript below, controls docked at the bottom, full width, at least 44 px high. No sideways scroll.
- **1280:** the dialog still covers the page; content centred with the transcript at reading width; controls in one row.
- Breakpoints 390 / 768 / 1024 / 1280 (TFV2-0376 SPEC). Tests run at 390 and 1280, EN and HE (TFV2-0376, TFV2-0388 TESTS).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0376 | VoiceCall full-screen dialog | Gen 1 | |
| TFV2-0388 | Web `/coach` voice in/out integration | Gen 1 | OPEN: voice stage |
| TFV2-0375 | Call client state machine + heartbeat | Gen 1 | |
| TFV2-0387 | ReadAloudButton | Gen 1 | |

### OPEN
- OPEN voice-call-1: Is voice Gen 1 or later? TFV2-0388 assumes Gen 1. (TFV2-0388 OPEN, REWRITE-PLAN-v2 §4.1)
- OPEN voice-call-2: Is the Hebrew voice lane open? It is gated on a Hebrew crisis phrase list that does not exist yet. Until then, does the language chip offer עברית? (TFV2-0385 OPEN; TFV2-0392 OPEN)
- OPEN voice-call-3: Error copy: TFV2-0386 says "Voice couldn't connect just now. Try again in a moment."; v3 says "Couldn't connect. Push-to-talk still works." with a push-to-talk fallback. The design follows the ticket. Does push-to-talk still work when the live call fails? (TFV2-0386 vs v3 flow 10)
- OPEN voice-call-4: MicToggle colour: TFV2-0379 says accent "when off (inviting)" and danger for "muted", which reads as the same state. v3 shows mic on in accent and mic off in plain paper. Which colour is mic on, and which is mic off? (TFV2-0379 SPEC vs v3 `tempo.css`)
- OPEN voice-call-5: The minutes badge (`voice.minutesLeft`) and the language chip are in v3 but not in the TFV2-0376 layout. Are they in the dialog? When minutes run out, does the call end (TFV2-0386 voice_daily_limit) or does push-to-talk keep working (v3 flow 8)? (v3 vs TFV2-0376 SPEC, TFV2-0386)
- OPEN voice-call-6: Offline copy: TFV2-0386 "You're offline. Changes save when you're back." vs v3 "You're offline. The call will reconnect when you're back. What was said stays here, and your list still works." The design follows the ticket. Confirm. (TFV2-0386 vs v3)
- OPEN voice-call-7: Read aloud's stop label: TFV2-0387 "Stop" vs v3 "Stop reading". Which? (TFV2-0387 vs v3 strings)
- OPEN voice-call-8: Hint: the ticket ends at "…while the coach speaks."; v3 adds "Esc pauses the mic." Add it? (TFV2-0376 SPEC vs v3)
- OPEN voice-call-9: The in-call action line with Undo (`tasks.remove`) is in v3 only. Which ticket builds it? (v3 actions; gap)
- OPEN voice-call-10: Path: the ticket uses `components/coach/voice/VoiceCall.tsx`; v3 says `components/voice/VoiceCall.tsx`. The ticket wins. Confirm. (TFV2-0376 SCOPE vs v3 header)
