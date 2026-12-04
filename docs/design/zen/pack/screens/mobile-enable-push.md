# Turn on reminders — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | app | app | status | no | no | `mobile: (tempo)/enable-push.tsx` | TFV2-0428 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-enable-push.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** `apps/mobile/app/(tempo)/enable-push.tsx` (not on integration) · **Layout:** mobile, a card in the style of `MobileSheet` / `StatusPanel` (OPEN: full screen or sheet) · **v3 file:** none
**Built by:** TFV2-0428 (screen) · TFV2-0425 (push foundation: `requestPermission`, `registerForPush`) · MobileSheet and StatusPanel (shared components)

### Purpose
The app explains why reminders help and asks once for push permission.

### Who sees it and when
- A signed-in person on the phone app, once (TFV2-0428 NUMBERS: one prompt only).
- When it appears (first sign-in or first nag) is not decided (TFV2-0428 OPEN).
- After a denial it never shows again; the OS and Settings handle turning it on (TFV2-0428 DO_NOT).

### Components
- **Card** in the style of `MobileSheet` (TFV2-0320) / `StatusPanel` (components.md §2.15) (TFV2-0428 STEPS; shared component): title and body.
- **Button, primary**: "Allow reminders". The one accent action.
- **Button, secondary or ghost**: "Not now".
- **Link**: "Turn on later in Settings".

### States
| State | What shows | Source |
|---|---|---|
| default | Title "Turn on reminders", body "Tempo can remind you in your own words, when it matters.", Allow reminders, Not now. | TFV2-0428 SPEC + TESTS |
| loading (requesting) | Allow shows a spinner while the OS prompt is open. | TFV2-0428 SPEC |
| empty | n/a: a fixed explainer. | TFV2-0428 SPEC |
| error | Not named. OPEN: what if `registerForPush` returns no token? | TFV2-0425 SPEC |
| offline | Not named. OPEN. | — |
| success (granted) | A confirmation. No copy is given (see OPEN). | TFV2-0428 SPEC |
| disabled | Allow is disabled while requesting (implied by the spinner state). | TFV2-0428 SPEC |
| denied | The settings link "Turn on later in Settings" shows. No second prompt. | TFV2-0428 SPEC + TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0428) — these win where the v3 file differs
| EN | HE |
|---|---|
| Turn on reminders | הפעל תזכורות |
| Tempo can remind you in your own words, when it matters. | טמפו יכול להזכיר לך במילים שלך, כשזה חשוב. |
| Allow reminders | אפשר תזכורות |
| Not now | לא עכשיו |
| Turn on later in Settings | הפעל מאוחר יותר בהגדרות |

### Design tokens used
- Card `--tp-paper` (or sheet glass `--tp-glass-solid` if it is a sheet), radius `--tp-radius-xl`, shadow `--tp-shadow-card` / `--tp-shadow-modal`.
- Title `--tp-font-serif`, `--tp-text-xl`; body `--tp-ink-muted`.
- Allow `--tp-accent` + `--tp-on-accent`; Not now `--tp-line-control` outline; link `--tp-accent` text.
- Granted confirmation tone `--tp-done` / `--tp-done-wash` (StatusPanel tone; OPEN copy).
- Spacing `--tp-space-*`; touch `--tp-touch`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Allow: `requestPermission()`, then `registerForPush()` (TFV2-0428 STEPS + TESTS; TFV2-0425).
- Not now: defers. No nagging loop, one prompt (TFV2-0428 STEPS).
- Denied: show the settings link. Never re-prompt (TFV2-0428 DO_NOT).
- No reward or streak for turning reminders on (TFV2-0428 DO_NOT).
- Allow and Not now are focusable; their labels are announced (TFV2-0428 SPEC).
- RTL: text inline-start (TFV2-0428 SPEC + TESTS).

### Motion
- Card or sheet rises 240 ms `--tp-ease-out`; exit 160 ms `--tp-ease-in`. Button press 120 ms. Max 250 ms (TFV2-0428 NUMBERS).
- Reduced motion: instant; the spinner becomes a static "working" mark (OPEN copy).

### Layout at 390 px and 1280 px
- **390:** the card sits full width inside a `--tp-space-4` gutter (a bottom sheet if it is a sheet). Allow on top, full width; Not now under it; the settings link last.
- **1280:** n/a: native push permission on a phone. TFV2-0320 says a MobileSheet centres as a dialog at 768 and up.

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0428 | Push permission request UI + copy | Gen 2 | OPEN on timing |
| TFV2-0425 | Expo push foundation | Gen 2 | OPEN on APNs keys |

### OPEN
- OPEN enable-push-1: When does the prompt appear: at first sign-in, or the first time a nag would fire? (TFV2-0428 OPEN)
- OPEN enable-push-2: Is this a full screen (it has its own route) or a bottom sheet over another screen? (TFV2-0428 SCOPE vs STEPS)
- OPEN enable-push-3: The granted confirmation has no copy. What does it say, and does it close by itself? (TFV2-0428 SPEC)
- OPEN enable-push-4: "Turn on later in Settings" goes to the phone's OS settings, or to the app's Notifications screen (TFV2-0429)? (TFV2-0428 SPEC)
- OPEN enable-push-5: Who saves the push token to the backend (`push.register`, TFV2-0426)? This ticket only calls `registerForPush`. (TFV2-0428 STEPS; TFV2-0425 SPEC)
- OPEN enable-push-6: After "Not now" or "Allow", where does the person go? (TFV2-0428 SPEC)
- OPEN enable-push-7: Error and offline states are not named: no token returned, or no network. What shows? (TFV2-0428 SPEC; TFV2-0425)
- OPEN enable-push-8: Expo push token or native APNs, and who holds the iOS and Android keys? (TFV2-0425 OPEN)
