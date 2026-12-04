# Study decks — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 1 | app | app | status | no | no | `mobile: (tempo)/study/index.tsx` | TFV2-0343 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-study-decks.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/study/index.tsx` (not on integration) · **Layout:** mobile shell (OPEN which) · **v3 file:** none
**Built by:** TFV2-0343 (screen) · TFV2-0341 (Flashcard), TFV2-0342 (Quiz) (components) · TFV2-0337 (backend)

### Purpose
A person sees their study decks with how many cards are due today, and starts a review.

### Who sees it and when
- A signed-in person on the phone app who studies (PRD F-90).
- Study is a separate mode, never mixed into Today (TFV2-0343 GOAL + DO_NOT; APP-FLOW §8).
- Where the entry point sits is not decided. APP-FLOW §4 says the home for study is UNKNOWN (see OPEN).

### Components
- **Deck list** (TFV2-0343): one row per deck, with the deck name and "n due today" (digits in `tp-num`).
- **ListRow / TouchRow** (components.md §2.4; TFV2-0319; shared component): the row shape, at least 56 px. The ticket does not name the row component.
- **Button, primary**: "Start review" opens the review screen (TFV2-0343 SPEC; see `mobile-study-review.md`).
- **StateLoading / StateEmpty / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).
- Flashcard (TFV2-0341) and Quiz (TFV2-0342) are dependencies, but they show on the review and test screens, not here.

### States
| State | What shows | Source |
|---|---|---|
| default | Each deck name and its due count, "n due today". "Start review". | TFV2-0343 SPEC + TESTS |
| loading | Skeleton rows. Screen-reader loading text not given (see OPEN). | TFV2-0343 SPEC |
| empty | "No decks yet." No next step is given (see OPEN). | TFV2-0343 SPEC + TESTS |
| error | "Couldn't load your study. Your data is safe." + Retry. | TFV2-0343 SPEC |
| offline | Banner "You're offline." Content stays. | TFV2-0343 SPEC + TESTS |
| success | n/a: a list screen with no write. | TFV2-0343 MUTATES |
| disabled | Not named. OPEN: is "Start review" disabled when nothing is due? | — |

### Visible strings (EN / HE)

### From the ticket (TFV2-0343) — these win where the v3 file differs
| EN | HE |
|---|---|
| Study | לימוד |
| No decks yet. | אין ערכות עדיין. |
| n due today | n מתוכננים להיום |
| Start review | להתחלת חזרה |
| Couldn't load your study. Your data is safe. | לא הצלחנו לטעון את הלימוד שלך. הנתונים שלך בטוחים. |
| You're offline. | אין חיבור. |

### Design tokens used
- Ground `--tp-ground`; list `--tp-paper`, radius `--tp-radius-lg`, rows divided by `--tp-line`.
- Deck name `--tp-ink`; due count `--tp-ink-muted` in `--tp-font-mono` via `tp-num`.
- "Start review" `--tp-accent` + `--tp-on-accent`, radius `--tp-radius-md`.
- Empty art `--tp-empty-art`. Offline banner `--tp-caution-wash` + `--tp-caution`. Error text `--tp-danger`.
- Spacing `--tp-space-*`; touch `--tp-touch`; row min 56 px.

### Interactions, keyboard and screen reader
- Data: built on `study.ts` queries (TFV2-0343 STEPS). TFV2-0337 exposes only `listDue`, `createCard` and `reviewCard`. There is no deck concept and no query that lists decks (see OPEN).
- "Start review" opens `study/review`.
- Each row is a link or button reachable by Tab, with a visible focus ring. The row reads name and due count together.
- Counts stay LTR inside Hebrew text (`tp-num`, DESIGN §10). The list flows inline-start (TFV2-0343 SPEC).

### Motion
- Allowed: rows drop in once (240 ms, `--tp-ease-out`); button press 120 ms. Max 250 ms (TFV2-0343 NUMBERS; DESIGN §7).
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** top bar with "Study", then the deck list, full width. "Start review" is full width. No sideways scroll.
- **1280:** native Expo screen. The ticket asks for runs at 390 and 1280 but does not say what 1280 looks like (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0343 | Study deck list screen | Gen 1 | |
| TFV2-0341 | Flashcard component | Gen 1 | used on review |
| TFV2-0342 | Quiz component | Gen 1 | used on test |
| TFV2-0337 | `convex/study.ts` (deck + review + schedule) | Gen 1 | no deck query |

### OPEN
- OPEN study-decks-1: What is a "deck"? The `studyCards` table has no deck field, only an optional source note. Is a deck the cards from one note, or one list of all cards? (TFV2-0343 GOAL vs TFV2-0336/0337)
- OPEN study-decks-2: There is no query that lists decks or counts due cards per deck; `listDue` only returns due cards. The ticket may not edit `convex/`. Which ticket adds the query? (TFV2-0343 STEPS + DO_NOT vs TFV2-0337)
- OPEN study-decks-3: Where does a person open Study from? It must not be inside Today. APP-FLOW lists the study home as UNKNOWN, and the tab bar has four tabs. (APP-FLOW §4; TFV2-0343 GOAL)
- OPEN study-decks-4: How does a person reach the Test and Progress screens from here? No ticket names those links. (TFV2-0345, TFV2-0346 vs TFV2-0343)
- OPEN study-decks-5: The empty state "No decks yet." has no next step. How are cards made (for example coach flashcards, PRD F-28), and what should the empty state offer? (DESIGN §13; TFV2-0343 SPEC)
- OPEN study-decks-6: Is "Start review" one button for all due cards, or one per deck? Is it disabled when nothing is due, and what copy shows then? (TFV2-0343 SPEC)
- OPEN study-decks-7: Missing copy: screen-reader loading text, the Retry label, and the singular "1 due today". (TFV2-0343 SPEC)
- OPEN study-decks-8: What should this native screen look like at 768–1280? (TFV2-0343 SPEC breakpoints)
