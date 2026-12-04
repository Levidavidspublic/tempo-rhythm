# Study review — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 1 | app | app | status | no | no | `mobile: (tempo)/study/review.tsx` | TFV2-0344 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-study-review.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/study/review.tsx` (not on integration) · **Layout:** mobile shell (OPEN which) · **v3 file:** none
**Built by:** TFV2-0344 (screen) · TFV2-0343 (deck list, the screen before) · Flashcard TFV2-0341 (shared component) · backend: `study.reviewCard`, named by the ticket

### Purpose
A person goes through due flashcards one at a time and rates how well they knew each one.

### Who sees it and when
- A person who tapped "Start review" on the deck list (TFV2-0343).
- Study is a separate mode, never in Today (PRD F-90).

### Components
- **Flashcard** (TFV2-0341; shared component): front and back, tap to flip, counter "n of m".
- **Quality buttons** (TFV2-0344 SPEC + STEPS): Again, Hard, Good, Easy. They map to quality 0, 3, 4, 5.
- **Session complete** message (TFV2-0344 SPEC): "Session complete".
- **StateLoading / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).

### States
| State | What shows | Source |
|---|---|---|
| default (active) | The front of the first due card, the counter, and the quality buttons. | TFV2-0344 SPEC + TESTS |
| loading | Skeleton card. Loading text not given. | TFV2-0344 SPEC |
| empty | Not named. OPEN: what shows when no cards are due? | — |
| error | Named, but no copy is given (see OPEN). | TFV2-0344 SPEC |
| offline | Banner "You're offline." (copy from TFV2-0343). | TFV2-0344 SPEC + TESTS |
| success (complete) | After the last card: "Session complete". | TFV2-0344 SPEC + TESTS |
| disabled | Flashcard has a disabled state (TFV2-0341). OPEN: are the quality buttons disabled while a rating saves? | TFV2-0341 SPEC |
| answered (feedback) | Named, but what shows is not defined (see OPEN). | TFV2-0344 SPEC |
| front / back | Card face; `aria-pressed` false on front, true on back. | TFV2-0341 SPEC + TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0344) — these win where the v3 file differs
| EN | HE |
|---|---|
| Review | חזרה |
| Again | שוב |
| Hard | קשה |
| Good | טוב |
| Easy | קל |
| Session complete | החזרה הסתיימה |

### Design tokens used
- Card `--tp-paper`, radius `--tp-radius-lg`, shadow `--tp-shadow-card` (TFV2-0341).
- Card text `--tp-ink`; counter `--tp-ink-muted` in `tp-num`.
- Quality buttons: secondary, `--tp-line-control` outline, radius `--tp-radius-md`. Which one is the accent is OPEN.
- Offline banner `--tp-caution-wash` + `--tp-caution`.
- Spacing `--tp-space-*`; touch `--tp-touch` (44 px).

### Interactions, keyboard and screen reader
- Tap the card to flip it (TFV2-0341).
- Tap a quality button: calls `study.reviewCard({ cardId, quality })` and moves to the next card (TFV2-0344 TESTS; TFV2-0337).
- Never move on without a quality choice (TFV2-0344 DO_NOT).
- The card is a toggle button with `aria-pressed`. The counter is `aria-live="polite"` (TFV2-0341).
- The four buttons are reachable by Tab and read their words.
- RTL: content inline-start; the counter order mirrors (TFV2-0341, TFV2-0344).

### Motion
- Card flip ≤250 ms, `--tp-ease-out`, transform and opacity only (TFV2-0341). Button press 120 ms.
- Reduced motion: no flip animation; the face swaps at once (TFV2-0341 TESTS).

### Layout at 390 px and 1280 px
- **390:** the card fills the width with a `--tp-space-4` gutter. The counter sits above or below it. The four quality buttons sit in a row or a 2×2 grid under the card (not decided). No sideways scroll.
- **1280:** native Expo screen. The ticket asks for runs at 390 and 1280 but does not say what 1280 looks like (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0344 | Study review screen | Gen 1 | |
| TFV2-0343 | Study deck list screen | Gen 1 | entry point |
| TFV2-0341 | Flashcard component | Gen 1 | shared |
| TFV2-0337 | `convex/study.ts` (`reviewCard`) | Gen 1 | |

### OPEN
- OPEN study-review-1: Do the quality buttons show before the card is flipped, or only after the back shows? (TFV2-0344 STEPS)
- OPEN study-review-2: What does the "answered (feedback)" state show, and for how long, before the next card? (TFV2-0344 SPEC)
- OPEN study-review-3: What shows when no cards are due? There is no empty state or copy. (TFV2-0344 SPEC)
- OPEN study-review-4: Error copy and Retry label are missing. Reuse "Couldn't load your study. Your data is safe."? (TFV2-0344 SPEC; TFV2-0343)
- OPEN study-review-5: Offline: can a person keep rating cards offline and sync later, or are the buttons disabled? `reviewCard` is a write. (TFV2-0344 SPEC)
- OPEN study-review-6: Which quality button, if any, is the one accent action? (DESIGN §9 primary once per screen)
- OPEN study-review-7: What does "Session complete" lead to: back to decks, Test, Progress? No button or copy is given. (TFV2-0344 SPEC)
- OPEN study-review-8: Is there a way to leave mid-session (back button), and is progress kept? (gap)
- OPEN study-review-9: What should this native screen look like at 768–1280? (TFV2-0344 SPEC breakpoints)
