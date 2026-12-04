# Study test — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 1 | app | app | status | no | no | `mobile: (tempo)/study/test.tsx` | TFV2-0345 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-study-test.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/study/test.tsx` (not on integration) · **Layout:** mobile shell (OPEN which) · **v3 file:** none
**Built by:** TFV2-0345 (screen) · TFV2-0343 (deck list) · Quiz TFV2-0342 (shared component) · backend: none (scored on the phone)

### Purpose
A person takes a recall quiz on a deck and sees their score.

### Who sees it and when
- A person studying a deck (PRD F-90, "recall quiz / test").
- Never mixed into Today (TFV2-0345 DO_NOT).
- How they open Test is not stated (see OPEN).

### Components
- **Quiz** (TFV2-0342; shared component): question, choices as radios, "Check", then "Correct" or "Not quite". Counter "Question n of m".
- **Score result** (TFV2-0345 SPEC): "You scored n of m" (digits `tp-num`).
- **Button**: "Try again" (TFV2-0345 SPEC).
- **StateLoading / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).

### States
| State | What shows | Source |
|---|---|---|
| default (active) | Question 1 with its choices and "Check". | TFV2-0345 TESTS; TFV2-0342 |
| loading | Skeleton. Loading text not given. | TFV2-0345 SPEC |
| empty | Not named. OPEN: deck with no cards, or too few for choices. | — |
| error | Named, no copy given (see OPEN). | TFV2-0345 SPEC |
| offline | Banner "You're offline." (copy from TFV2-0343). | TFV2-0345 SPEC + TESTS |
| success (complete) | "You scored n of m" + "Try again". | TFV2-0345 SPEC + TESTS |
| disabled | After an answer is checked, the choices are disabled (TFV2-0342). | TFV2-0342 SPEC + TESTS |
| answered | Chosen row and correct row marked: correct `--tp-done`, wrong `--tp-danger`, with the word "Correct" or "Not quite". | TFV2-0342 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0345) — these win where the v3 file differs
| EN | HE |
|---|---|
| Test | מבחן |
| You scored n of m | קיבלת n מתוך m |
| Try again | נסה שוב |

### Design tokens used
- Quiz surface `--tp-paper`, radius `--tp-radius-lg`.
- Question `--tp-ink`, `--tp-text-lg` (TFV2-0342). Counter `--tp-ink-muted` in `tp-num`.
- Correct `--tp-done` on `--tp-done-wash`; wrong `--tp-danger` on `--tp-danger-wash`. Always with a word, never colour alone.
- "Check" is the accent: `--tp-accent` + `--tp-on-accent` (OPEN, see below). "Try again" secondary, `--tp-line-control`.
- Spacing `--tp-space-*`; touch `--tp-touch`.

### Interactions, keyboard and screen reader
- Choose an answer, then "Check" marks it (TFV2-0342). Then move to the next question (how is OPEN).
- Scoring runs on the phone; nothing is saved (TFV2-0345 STEPS; MUTATES UI only).
- "Try again" restarts the test.
- Choices are `role="radio"` with `aria-checked` (TFV2-0342). The result word is announced.
- RTL: choices inline-start; digits stay LTR (TFV2-0345 SPEC).

### Motion
- Answer feedback ≤250 ms (TFV2-0342). Button press 120 ms.
- Reduced motion: instant.

### Layout at 390 px and 1280 px
- **390:** counter, question, choices as full-width rows, "Check" full width at the bottom. Result view: score in large `tp-num` text and "Try again". No sideways scroll.
- **1280:** native Expo screen. The ticket asks for runs at 390 and 1280 but does not say what 1280 looks like (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0345 | Study test (recall quiz) screen | Gen 1 | |
| TFV2-0343 | Study deck list screen | Gen 1 | |
| TFV2-0342 | Quiz component | Gen 1 | shared |

### OPEN
- OPEN study-test-1: The goal says "typed or chosen answers", but the Quiz component has choices only. Is there a typed-answer mode, and what does it look like? (TFV2-0345 GOAL vs TFV2-0342)
- OPEN study-test-2: Where do the wrong choices come from? Cards have only a front and a back. (TFV2-0345 STEPS; TFV2-0336)
- OPEN study-test-3: How does a person move to the next question after "Check"? No "Next" copy is given. (TFV2-0342; TFV2-0345)
- OPEN study-test-4: What shows for a deck with no cards, or too few to make a quiz? (TFV2-0345 SPEC)
- OPEN study-test-5: Error copy and Retry label are missing. (TFV2-0345 SPEC)
- OPEN study-test-6: How is Test opened, and which deck does it use? (TFV2-0343 has no Test link)
- OPEN study-test-7: Is the score saved anywhere, or shown once and gone? (TFV2-0345 STEPS "score locally")
- OPEN study-test-8: What should this native screen look like at 768–1280? (TFV2-0345 SPEC breakpoints)
