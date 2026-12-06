# Tempo Flow — design SCHEMA (draft 1, 8 Nov 2026)

**Verdict:** three machine-readable pieces sit next to DESIGN.md, so agents build from data instead of guessing:
1. `tokens.json` — every design token: three themes plus the shared base.
2. `screens.json` — all 83 screens, each with its design treatment.
3. The **mascot state model** (section 3 below) — which user signal shows which metronome.

(EXTRAPOLATED) "Schema" was read as *design schema* (tokens, screens, components), not the database schema. The backend schema belongs to the six repo documents, and the backend is moving to Firebase (5 Nov decision).

---

## 1. tokens.json

- Format: W3C Design Tokens Community Group (`$value`, `$type`). Generated from `tokens.css`, so the two never drift. Regenerate rather than hand-edit.
- Names are the app's own CSS variables without the `--tp-` prefix. `ink-muted` in JSON is `--tp-ink-muted` in CSS, so the app swaps values without renaming anything.
- Structure:

```
tokens.json
├─ theme
│  ├─ a-light        29 colour tokens  (default: washi, sumi, wave indigo, sakura, seal red)
│  ├─ a-dark         29 colour tokens  (night ground)
│  └─ b-sumi-light   24 tokens         (rice paper, sumi, vermilion; Shippori serif)
└─ base              60 tokens         (type, spacing, radius, shadows, sizes, durations, scene timings, logo)
```

- How themes switch in code: `data-theme="light|dark"` on `<html>` picks A light or A dark; `data-skin="sumi"` layers B on top. B dark is not designed yet (open question 2).

**Contrast, measured (WCAG ratio against each theme's ground):**

| Pair | A light | A dark | B |
|---|---|---|---|
| ink | 15.5 | 15.4 | 16.0 |
| ink-muted | 7.1 | 8.1 | 6.8 |
| ink-subtle | 5.3 | 6.1 | 5.1 |
| accent (main action) | 10.4 | 8.8 | 5.7 |
| on-accent on accent | 11.5 | 8.8 | 6.5 |
| line-control (outlines, ≥ 3) | 3.7 | 4.1 | 3.9 |
| logo mark on its square | 5.5 | — | 6.1 |
| textured page title, measured on screen after filter | 15.2 | — | 15.1 (second line 10.1) |

## 2. screens.json

One entry per screen. The source is your 2 Nov screen map (`Downloads\screens-tempo-flow-2026-11-02\00-SCREEN-MAP.md`, built from BACKLOG-v2 on GitHub) plus the coming-soon page. Fields:

| Field | Meaning |
|---|---|
| `id` | the screen file name in the 2 Nov folder (e.g. `today-today`) |
| `area`, `route`, `platform` | copied from the screen map |
| `gen_backlog` | MVP / Gen 1 / Gen 2 as the backlog says |
| `release` | your 5 Nov ladder: **alpha** = web, **MVP** = alpha + mobile, then Gen 1 / Gen 2 |
| `code_on_integration` | exists / not yet |
| `tickets` | TFV2 ticket ids |
| `surface` | marketing · onboarding · auth · app · system |
| `motion` | `marketing` (full scenes) or `app` (250 ms rules) |
| `mascot` | scenes · status · status+overwhelm · small-still · none |
| `wave` | true only where the overwhelm wave may appear |
| `watercolour` | true only where washes are allowed |

Counts: **83 screens.** Alpha 57 (56 web + coming soon), MVP 13 (mobile), Gen 1 6 (BYOK, voice call, 4 study screens), Gen 2 7.

**Conflict, flagged:** the backlog labels all mobile screens Gen 1, but your 5 Nov ladder says MVP = alpha + mobile. Newest wins, so `release` puts mobile in MVP, except study (Gen 1, StudyFetch-like) and push/notification prefs (Gen 2, as the backlog says). `gen_backlog` keeps the old label so nothing is lost.

## 3. Mascot state model (EXTRAPOLATED: signals are proposals)

```
                 ┌────────────── energy check ≤ 3/10 ─────────────┐
                 │                                                 ▼
 [steady] ──── too much flagged / > 4 big things ────▶ [wobbly]   [leaning]
    ▲  ▲                                                 │            │
    │  └────── "Make it smaller" accepted / plan fits ◀──┘            │
    │                                                                 │
    └──────── break ends ◀── [resting] ◀── "Take a break" / timer pause
```

| State | Word shown | Set by (proposal) | Where it shows | Motion |
|---|---|---|---|---|
| `steady` | "Steady" | default; plan fits the day | top bar 28 px · Today | marketing: settle once · app: still |
| `wobbly` | "A lot today" | user or coach flags overwhelm; more than 4 big things on Today (H11) | top bar · Today with the wave band | marketing: tip, shake, sweat, wave · app: still + wave band |
| `leaning` | "Running low" | energy check ≤ 3/10, or the user says they are tired | top bar · Today | marketing: sag once · app: still |
| `resting` | "On a break" | break started, or "Not now" on the whole day | top bar · Today · timer | marketing: rest + steam · app: still |

Rules: the user can always tap the status to set it themselves, since the user's word beats any signal. It changes with a 240 ms cross-fade, it is never shown without its word, and it never blocks anything.

## 4. Component schema

The base components and their TFV2 tickets stay exactly as listed in `01-DESIGN-SYSTEM-BRIEF.md` §12 (2 Nov). This design changes their *skin*, not their props or states. New pieces this design adds (each needs a ticket):

| Component | Props | States | Notes |
|---|---|---|---|
| `Logo` | `size`, `variant` (a · b · ink), `withWordmark` | — | the T-metronome; always still (R14) |
| `MascotStatus` | `state`, `size` (28 · 64 · 140), `showWord` | 4 states | cross-fade 240 ms in app |
| `MascotScene` | `state`, `trigger` (`view` · `load`) | idle → playing → done | marketing and onboarding only; plays once when 35% visible |
| `WaveBand` | `animate` (bool), `theme` | still · rising | overwhelm only (H4) |
| `WashField` | `blobs[]`, `depth` | — | watercolour layer; marketing, onboarding, empty states |
| `TornEdge` | `where` (top · bottom), `fill` | — | brush-edged section border |
| `KeynoteLine` | `text` | words ink in once | marketing only |

## Open questions

1. Are the mascot signals in section 3 right? Especially "more than 4 big things means wobbly".
2. Does Variant B need a dark mode, or is B light-only?
3. Should the coming-soon page get its own ticket, or replace `public-landing` until launch?
