# Voice call — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| MVP | app | app | status | no | no | `mobile: (tempo)/voice-call.tsx` | TFV2-0325, TFV2-0389 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-voice-call.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 (voice stage itself is OPEN) · **Route:** `apps/mobile/app/(tempo)/voice-call.tsx` (exists on integration; `apps/mobile/lib/v3/voice-stt.ts` named by TFV2-0389 is not on integration) · **Layout:** Bare, full-screen dialog (no tab bar) · **v3 file:** `docs/design/v3/screens/mobile/voice-call.html`
**Built by:** TFV2-0325 (screen: layout + honest not-connected state), TFV2-0389 (live wiring) · TFV2-0319 (TouchRow / shell), TFV2-0321 (EN/HE strings + RTL), TFV2-0376 (VoiceCall component), TFV2-0388 (web voice integration) · AudioLevel, LiveTranscript (shared components) · copy source TFV2-0386 (named in TFV2-0389 SPEC) · no backend ticket in the pack

### Purpose
A person talks with the coach out loud and sees every word as text; until voice is live, the screen says plainly that it is not connected.

### Who sees it and when
- Anyone signed in who taps the mic in Coach (v3 flow 1; TFV2-0324).
- Before TFV2-0389 lands, and whenever `voice.availability` is off, it shows "Not connected" with every control disabled (TFV2-0325 GOAL; TFV2-0389 STEPS 3).
- End call returns to Coach (TFV2-0325 and TFV2-0389 TESTS).

### Components
- **VoiceCall frame** (TFV2-0376; components.md §2.11): top (title "Call with your coach"), stage, state word, hint, transcript, docked controls. `role="dialog"`, `aria-modal="true"`.
- **CallMinutes** (TFV2-0325 "minutes"; v3): minutes left today, with "running low" in words.
- **LanguageChip** (TFV2-0325 SPEC): shows the call language; each language name keeps its own `lang`.
- **State word** (TFV2-0376 `__state`, `aria-live`): Not connected / Connecting / Listening / Speaking / Paused.
- **AudioLevel** (TFV2-0389 SPEC, shared component): level bars beside the word. Decorative, `aria-hidden`.
- **LiveTranscript** (TFV2-0389 SPEC, shared component): "What was said", each line with who said it; Read aloud per line (v3).
- **CallActionConfirm** (v3): "Added 'call the bank' to Today · Undo" with a 5-minute window.
- **Interrupt** (TFV2-0325): secondary, hand icon. Works only while the coach speaks.
- **MicToggle** (TFV2-0325): the one accent. Mutes and unmutes.
- **EndCall** (TFV2-0325): danger, word "End call".
- **PushToTalk "Hold to talk"** (TFV2-0325; v3): walkie-talkie; v3 says it works even if the live call drops.
- **"Back to chat"** (TFV2-0325): after the call ends.
- **Notice** for not-connected / error, and **StateOffline** banner.

### States
| State | What shows | Source |
|---|---|---|
| default (not-connected) | State word "Not connected", line "Live calls aren't ready yet." Mic, Hold to talk and Interrupt are disabled. End call works. | TFV2-0325 SPEC + TESTS; TFV2-0389 TESTS |
| loading (connecting) | State word for connecting (v3: "Connecting…"). Hint "Talk any time. You can cut in while the coach speaks." | TFV2-0389 SPEC; TFV2-0376; v3 flow 1, 9 |
| empty | Connected, nothing said yet: "Say hello, or tell the coach what's on your mind." | v3 flow 9 (same EN line as TFV2-0324) |
| live | AudioLevel + LiveTranscript. State word "Listening" or "Speaking". Interrupt enabled only while the coach speaks. | TFV2-0389 SPEC + TESTS; TFV2-0376; v3 flow 2–4 |
| paused | Mic off; state word "Paused". Esc pauses (web). | v3 flow 5; TFV2-0376 TESTS |
| ending | Ticket lists it with no copy. v3: the session closes and "Back to chat" shows. | TFV2-0389 SPEC; TFV2-0376; v3 flow 8 |
| error | Calm copy from TFV2-0386, e.g. "Voice couldn't connect just now. Try again in a moment." v3 adds that Hold to talk still works, and Try again. | TFV2-0389 SPEC; TFV2-0386; v3 flow 9 |
| unavailable reasons | "Voice isn't switched on yet. …", language not ready, daily limit, resting, session ended (TFV2-0386 codes). | TFV2-0389 SPEC; TFV2-0386 |
| offline | Banner. TFV2-0325: "You're offline."; TFV2-0386: "You're offline. Changes save when you're back." What was said stays on screen (OPEN mobile-voice-call-4). | TFV2-0325 SPEC; TFV2-0386; v3 flow 9 |
| low minutes | "12 minutes left today · running low" (v3 example). | v3 flow 7 |
| success | Call action done: confirm line with Undo for 5 minutes. | v3 flow 6 |
| disabled | Not-connected: Mic, Hold to talk, Interrupt. Live: Interrupt when the coach is not speaking. Mic never enabled while availability is off. | TFV2-0325; TFV2-0389 DO_NOT; components.md §2.11 |

### Visible strings (EN / HE)

### From the ticket (TFV2-0325, TFV2-0389) — these win where the v3 file differs
| EN | HE |
|---|---|
| Call with your coach | שיחה עם המאמן שלך |
| Not connected | לא מחובר |
| Live calls aren't ready yet. | שיחות קול עוד לא מוכנות. |
| Hold to talk | החזק כדי לדבר |
| Interrupt | קטע |
| End call | סיים שיחה |
| Back to chat | חזרה לצ'אט |
| English | אנגלית |
| You're offline. | אין חיבור. |

### Full string table from `docs/design/v3/screens/mobile/voice-call.html` (the ticket cites it as the string source)
Includes shell strings (rail, top bar, coach button) and fictional sample content (Maya Ronen, Dana, Yoni). Keys are the `data-i18n` keys; `[attr]` = an attribute such as aria-label or placeholder.

| Key | EN | HE |
|---|---|---|
| `skip` | Skip to the mic | דלגי למיקרופון |
| `call.title` | Call with your coach | שיחה עם המאמן |
| `call.minutes` | minutes left today · running low | דקות נשארו היום · עומדות להיגמר |
| `call.hint` | Talk any time. You can cut in while the coach speaks. | אפשר לדבר בכל רגע. אפשר לקטוע את המאמן כשהוא מדבר. |
| `err.title` | Couldn't connect. Hold to talk still works. | לא הצלחנו להתחבר. החזקה לדיבור עדיין עובדת. |
| `err.body` | Hold the button below to talk. We'll keep trying the live call. | החזיקי את הכפתור למטה כדי לדבר. נמשיך לנסות את השיחה החיה. |
| `err.retry` | Try again | לנסות שוב |
| `off.title` | You're offline. | אין חיבור כרגע. |
| `off.body` | The call will reconnect when you're back. What was said stays here. | השיחה תתחבר מחדש כשהחיבור יחזור. מה שנאמר נשאר כאן. |
| `empty.hint` | Say hello, or tell the coach what's on your mind. | אפשר להגיד שלום, או לספר למאמן מה עובר עלייך. |
| `who.you` | You | את |
| `l1` | Hi. I'm already behind and it's only nine. | היי. אני כבר בפיגור וזה רק תשע. |
| `who.coach` | Coach | מאמן |
| `l2` | That's a hard way to start a Monday. Let's pick one thing. What feels heaviest? | זו התחלה קשה ליום שני. בואי נבחר דבר אחד. מה הכי כבד? |
| `l3` | The bank. I need to call them about my card. | הבנק. אני צריכה להתקשר אליהם בקשר לכרטיס. |
| `l4` | Okay. I added it to Today, before noon. Want me to stay on while you find the number? | בסדר. הוספתי את זה להיום, לפני הצהריים. רוצה שאשאר על הקו בזמן שאת מחפשת את המספר? |
| `act.text` | Added 'call the bank' to Today | ״להתקשר לבנק״ נוסף להיום |
| `act.until` | Undo for | אפשר לבטל עוד |
| `act.undo` | Undo | ביטול |
| `call.interrupt` | Interrupt | לקטוע |
| `call.end` | End call | סיום שיחה |
| `ptt.hold` | Hold to talk | החזיקי כדי לדבר |
| `ptt.help` | Hold with your finger, or hold Space or Enter. Let go to send. | החזיקי עם האצבע, או החזיקי רווח או Enter. שחררי כדי לשלוח. |
| `call.back` | Back to chat | חזרה לשיחה הכתובה |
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
- Mic `--tp-accent` with `--tp-on-accent`; End call `--tp-danger`; Interrupt secondary with `--tp-line-control` (TFV2-0325 / TFV2-0389 SPEC).
- Transcript is content: solid `--tp-paper`, text `--tp-ink`, speaker labels `--tp-ink-muted` (components.md §2.11). The call frame may use glass: `--tp-glass`, `--tp-glass-blur`, `--tp-glass-saturate`, fallback `--tp-glass-solid`.
- Not-connected and error notices `--tp-caution` / `--tp-caution-wash`; low minutes in words with `--tp-caution`.
- Minutes and clock digits `--tp-font-mono` via `tp-num`. Title `--tp-font-serif`.
- Spacing `--tp-space-*` (v3 stage padding `--tp-space-2` / `--tp-space-4`, dock gap `--tp-space-3`); touch `--tp-touch`; focus `--tp-focus-w`, `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- End call: v3 `voice.endSession`; returns to Coach (tickets' TESTS). "Back to chat" goes to Coach.
- Mic: mutes / unmutes the track, no new session (v3). Esc pauses (TFV2-0376).
- Interrupt: `session.interrupt()`, only while the coach speaks (v3; components.md §2.11).
- Hold to talk: press and hold, or hold Space / Enter; let go to send (v3 `voice.sendClip`).
- Language chip: v3 `voice.setLanguage`. Read aloud: `voice.speak` (exists).
- Undo a call action: v3 `tasks.remove` (exists).
- Gate: `voice.availability` (exists in `convex/voice.ts`). v3 also names `voice.startSession`, `voice.minutesLeft`, `voice.transcript`, `voice.sendClip`, `voice.setLanguage`, `voice.endSession`; the file exports `start`, `renew`, `stop`, `grant`, `speak` instead (OPEN mobile-voice-call-6).
- Screen reader: the state word is `aria-live`; the transcript is `aria-live="polite"`; AudioLevel is hidden. Level bars never carry meaning alone; the word does (v3 flow 2). v3 has a "Skip to the mic" link first.
- RTL: layout from inline-start; digits LTR (TFV2-0389 SPEC). Each language name in the chip carries its own `lang` (TFV2-0325 SPEC).
- Not-connected now: the existing `voice-call.tsx` already renders this honest state and uses no Convex call.

### Motion
- Level bars move with the voice; state word changes and the confirm line fade in, 180–240 ms; button press 120 ms. Max 250 ms; only transform and opacity (DESIGN §7; tickets' NUMBERS).
- Reduced motion: level bars are static (components.md §2.11); everything else instant.

### Layout at 390 px and 1280 px
- **390:** full screen with safe-area padding top and bottom. Top: title, then minutes and language chip in one wrapping row. Stage: state word with level bars and the hint, then notices, then the transcript (fills the space, scrolls inside). Dock at the bottom: a 3-column row (Interrupt at start, Mic in the centre, End call at end), then Hold to talk full width. No tab bar. No sideways scroll.
- **1280:** native screen. The tickets test at 1280; what shows there is OPEN (mobile-voice-call-8).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0325 | Voice call layout + honest not-connected state | Gen 1 | OPEN: voice stage |
| TFV2-0389 | Voice call live wiring | Gen 1 | OPEN: voice stage |
| TFV2-0376 | `VoiceCall` component (full-screen dialog) | Gen 1 | web component |
| TFV2-0388 | Web `/coach` voice in/out integration | Gen 1 | OPEN: voice stage |
| TFV2-0319 | MobileTabBar + TouchRow + `(tabs)` layout | Gen 1 | no tab bar on this screen |
| TFV2-0321 | Mobile EN/HE strings + RTL baseline | Gen 1 | |
| TFV2-0386 | Voice calm error copy EN/HE + offline (copy source) | Gen 1 | named in TFV2-0389 SPEC, not in Depends |

### OPEN
- OPEN mobile-voice-call-1: Is live voice Gen 1 or later? Both tickets assume Gen 1. (TFV2-0325, TFV2-0389, TFV2-0388 OPEN; REWRITE-PLAN-v2 §4.1)
- OPEN mobile-voice-call-2: The language chip: TFV2-0325 gives "English / אנגלית" (a translated label); v3 shows "English" and "עברית", each in its own language. Which? (TFV2-0325 SPEC vs v3)
- OPEN mobile-voice-call-3: Error copy: TFV2-0386 "Voice couldn't connect just now. Try again in a moment." vs v3 "Couldn't connect. Hold to talk still works. …" The ticket wins; keep the v3 line that Hold to talk still works? (TFV2-0389 SPEC vs v3)
- OPEN mobile-voice-call-4: Offline copy differs between tickets: TFV2-0325 "You're offline." and TFV2-0386 "You're offline. Changes save when you're back." (v3: "… The call will reconnect when you're back. What was said stays here."). Which one? (TFV2-0325 vs TFV2-0386 vs v3)
- OPEN mobile-voice-call-5: Is "Back to chat" shown in the not-connected state too, or only after End call? (TFV2-0325 SPEC vs v3 flow 8)
- OPEN mobile-voice-call-6: v3 function names (`voice.startSession`, `minutesLeft`, `transcript`, `sendClip`, `setLanguage`, `endSession`) are not in `convex/voice.ts`, which has `availability`, `start`, `renew`, `stop`, `grant`, `speak`. Confirm the design follows the existing functions. (v3 header vs `convex/voice.ts`)
- OPEN mobile-voice-call-7: TFV2-0389 reuses `apps/mobile/lib/v3/voice-stt.ts`, which is not on integration. Who builds it? (TFV2-0389 SCOPE; pack file check)
- OPEN mobile-voice-call-8: What should this native screen show at 1280 px? (tickets' TESTS)
- OPEN mobile-voice-call-9: No copy or Hebrew for: "Connecting…", "Listening", "Paused", the ending state, "Mic on" / "Turn mic off", the minutes badge ("… minutes left today · running low"), "What was said", "You" / "Coach" labels, the confirm line ("Added '…' to Today · Undo for m:ss"), "Undo", Hold-to-talk help, "Try again", "Skip to the mic". "Speaking" (מדבר) and the hint have Hebrew in TFV2-0376. Please supply. (v3; TFV2-0389 SPEC)
- OPEN mobile-voice-call-10: TFV2-0389 takes its copy from TFV2-0386, and the minutes badge is the CallMinutes component (TFV2-0383). Neither is in Depends. Add them? (TFV2-0389 SPEC + DEPENDS; tickets.json)
