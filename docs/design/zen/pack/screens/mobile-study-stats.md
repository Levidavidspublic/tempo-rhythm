# Study progress — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 1 | app | app | status | no | no | `mobile: (tempo)/study/stats.tsx` | TFV2-0346 |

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

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/mobile-study-stats.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 1 · **Route:** `apps/mobile/app/(tempo)/study/stats.tsx` (not on integration) · **Layout:** mobile shell (OPEN which) · **v3 file:** none
**Built by:** TFV2-0346 (screen) · TFV2-0337 (backend) · BarChart + ChartSummary (components.md §2.7, shared component)

### Purpose
A person sees how many of their study cards are new, learning and reviewing.

### Who sees it and when
- A person who studies (PRD F-90). How they open this screen is not stated (see OPEN).

### Components
- **Counts** (TFV2-0346): New, Learning, Reviewing, as real numbers in `tp-num`.
- **BarChart** (components.md §2.7; shared component): every bar has a number and a label.
- **ChartSummary** (components.md §2.7; shared component): required; the chart in one sentence.
- **StateLoading / StateEmpty / StateError / StateOffline** (components.md §2.18; StateOffline is TFV2-0123).

### States
| State | What shows | Source |
|---|---|---|
| default | Title "Progress". Three counts (New, Learning, Reviewing) that match the data, with a chart. | TFV2-0346 SPEC + TESTS |
| loading | Skeleton. Loading text not given. | TFV2-0346 SPEC |
| empty | "No study activity yet." | TFV2-0346 SPEC + TESTS |
| error | Named, no copy given (see OPEN). | TFV2-0346 SPEC |
| offline | Banner "You're offline." Content stays. | TFV2-0346 SPEC + TESTS |
| success | n/a: read-only screen. | TFV2-0346 MUTATES |
| disabled | n/a: no controls named. | TFV2-0346 SPEC |

### Visible strings (EN / HE)

### From the ticket (TFV2-0346) — these win where the v3 file differs
| EN | HE |
|---|---|
| Progress | התקדמות |
| New | חדש |
| Learning | בלמידה |
| Reviewing | בחזרה |
| No study activity yet. | אין פעילות לימוד עדיין. |
| You're offline. | אין חיבור. |

### Design tokens used
- Ground `--tp-ground`; chart card `--tp-paper`, radius `--tp-radius-lg`, shadow `--tp-shadow-card`.
- Labels `--tp-ink`; summary `--tp-ink-muted`; numbers `--tp-font-mono` via `tp-num`.
- Bar track `--tp-sunken`; bar fill: OPEN which colour per status (no ticket rule; dataviz rule is a word on every bar).
- Empty art `--tp-empty-art`. Offline banner `--tp-caution-wash` + `--tp-caution`.
- Spacing `--tp-space-*`.

### Interactions, keyboard and screen reader
- Data: count `studyCards` by status (TFV2-0346 STEPS). TFV2-0337 has no query for this (see OPEN).
- No invented percentages or metrics (TFV2-0346 SPEC + DO_NOT).
- The chart has `role="img"` labelled by the ChartSummary sentence (components.md §2.7). Numbers are also in plain text.
- RTL: labels inline-start; digits stay LTR.

### Motion
- Allowed: bars or rows appear once (240 ms, `--tp-ease-out`). Max 250 ms.
- Reduced motion: instant; no shimmer.

### Layout at 390 px and 1280 px
- **390:** title, then the three counts and the chart stacked, full width. No sideways scroll.
- **1280:** native Expo screen. The ticket asks for runs at 390 and 1280 but does not say what 1280 looks like (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0346 | Study progress screen | Gen 1 | |
| TFV2-0337 | `convex/study.ts` | Gen 1 | no count query |

### OPEN
- OPEN study-stats-1: The goal says "per-deck mastery (due, learning, mature)", but the copy and the schema say New, Learning, Reviewing for all cards. Which three counts, and per deck or overall? (TFV2-0346 GOAL vs SPEC; TFV2-0336)
- OPEN study-stats-2: No query counts cards by status, and the ticket may not edit `convex/`. Which ticket adds it? (TFV2-0346 STEPS + DO_NOT vs TFV2-0337)
- OPEN study-stats-3: The chart needs a one-sentence summary (components.md §2.7), but no copy is given. (components.md §2.7; TFV2-0346 SPEC)
- OPEN study-stats-4: Error copy and Retry label are missing. (TFV2-0346 SPEC)
- OPEN study-stats-5: Should the empty state offer a next step (DESIGN §13)? Which one? (TFV2-0346 SPEC)
- OPEN study-stats-6: How is this screen opened? (no link in TFV2-0343)
- OPEN study-stats-7: What should this native screen look like at 768–1280? (TFV2-0346 SPEC breakpoints)
