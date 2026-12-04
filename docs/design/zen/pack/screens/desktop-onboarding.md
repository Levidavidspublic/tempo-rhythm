# Desktop onboarding — screen spec (Zen design, 8 Nov 2026)

> **For Open Design:** build this screen as **HTML** from this file plus `DESIGN.md`, `RULES.md`, `SCHEMA.md`, `tokens.json` and `screens.json`. The HTML is the baseline; it is converted to TypeScript/React afterwards, so use semantic HTML and the `--tp-*` CSS variables only. Never add a screen, feature, component, state or string that this file does not name. Where it says OPEN, draw what is described and label it "OPEN".

## At a glance

| Release | Surface | Motion | Mascot | Wave | Watercolour | Route | Tickets |
|---|---|---|---|---|---|---|---|
| Gen 2 | onboarding | marketing | scenes | no | yes | `apps/desktop/src/ui/Onboarding.tsx` | TFV2-0424 |

## Design layer (8 Nov) — wins over the 2 Nov text below where they disagree

- Same design as the web app inside the desktop window. The settings window uses plain settings sections.

## Polish checks (run the loops in `VERIFICATION-LOOPS.md`)

- [ ] Uses only `tokens.json` values; no new colours, sizes or fonts.
- [ ] EN and HE at 390 and 1280; Hebrew mirrored with logical properties; numbers, times and emails stay LTR.
- [ ] Every state from the original spec below is drawn.
- [ ] Contrast measured after filters: body ≥ 4.5, large text and controls ≥ 3.
- [ ] One main button; every state has a word; no banned words.
- [ ] Reduced motion: no running animations.
- [ ] Scenes start at 35% in view and play once; nothing loops a steady rhythm.

---

## Original spec (2 Nov 2026, from BACKLOG-v2) — purpose, components, states and exact strings

*Copied word for word from `screens-tempo-flow-2026-11-02/screens/desktop-onboarding.md`. Strings here are final unless the design layer above changes them.*

**Generation:** Gen 2 · **Route:** no URL route; component `apps/desktop/src/ui/Onboarding.tsx` (not on integration) · **Layout:** Tauri desktop window, Bare (no app shell) · **v3 file:** none
**Built by:** TFV2-0424 (screen) · TFV2-0417 (desktop magic-link sign-in) · theme control as in TFV2-0423 (shared component)

### Purpose
On first launch after sign-in, a short three-step setup picks language and theme, then opens Today.

### Who sees it and when
- A person on their first desktop launch, right after sign-in (TFV2-0424 GOAL; TFV2-0417).
- Never shown again to returning users (TFV2-0424 DO_NOT).
- It never blocks the app: Skip is always there (TFV2-0424 DO_NOT).

### Components
- **Step 1, Welcome** (TFV2-0424 SPEC): "Welcome to Tempo Flow" and "Your brain's operating system."
- **Step 2, Language** (TFV2-0424 SPEC): "Choose your language" with English / עברית.
- **Step 3, Theme** (TFV2-0424 SPEC "as TFV2-0423"): Segmented Light / Dark / System (components.md §2.4; shared component).
- **Button, primary**: "Next" on steps 1–2, "Start" on step 3. The one accent action per step.
- **Skip** link (TFV2-0424 STEPS): jumps to the app.
- **StateLoading / StateError** (components.md §2.18): saving, and save failed + Retry.

### States
| State | What shows | Source |
|---|---|---|
| default | Step 1 Welcome, then Language, then Theme, in order. | TFV2-0424 SPEC + TESTS |
| loading | Saving prefs after Start. Copy not given. | TFV2-0424 SPEC |
| empty | n/a: each step has a default. | TFV2-0424 SPEC |
| error | Save failed + Retry. No copy given. | TFV2-0424 SPEC |
| offline | n/a: prefs are local; no Convex (TFV2-0424 MUTATES). | TFV2-0424 MUTATES |
| success | "Start" saves prefs and opens the app (Today). | TFV2-0424 GOAL + TESTS |
| disabled | Not named. | — |
| skipped | Skip opens the app without saving. | TFV2-0424 TESTS |
| Hebrew picked | `dir="rtl"` applies at once and the copy turns Hebrew. | TFV2-0424 SPEC + TESTS |

### Visible strings (EN / HE)

### From the ticket (TFV2-0424) — these win where the v3 file differs
| EN | HE |
|---|---|
| Welcome to Tempo Flow | ברוכים הבאים לטמפו פלו |
| Your brain's operating system. | מערכת ההפעלה של המוח שלך. |
| Choose your language | בחרו שפה |
| Next | הבא |
| Skip | דלג |
| Start | התחל |

### Design tokens used
- Window `--tp-ground` with `--tp-grain`; step card `--tp-paper`, radius `--tp-radius-xl`, shadow `--tp-shadow-card`.
- Welcome title `--tp-font-serif`, `--tp-text-3xl`; tagline `--tp-ink-muted`.
- Next / Start `--tp-accent` + `--tp-on-accent`, radius `--tp-radius-md`. Skip is a link in `--tp-ink-muted`.
- Language and theme choices marked by dot and word (Segmented).
- Error `--tp-danger`. Spacing `--tp-space-*`; focus `--tp-focus-w` / `--tp-focus-gap`.

### Interactions, keyboard and screen reader
- Language and theme save locally; `dir` is set from the language (TFV2-0424 STEPS). No Convex (TFV2-0424 DO_NOT).
- Next moves one step. Start saves and opens the app. Skip opens the app without saving.
- Each step moves focus to its heading. Segmented options use arrow keys; arrows swap in RTL (DESIGN §10).
- Each language name carries its own `lang`.

### Motion
- Between steps ≤250 ms (TFV2-0424 SPEC): enter 240 ms `--tp-ease-out`, exit 160 ms `--tp-ease-in`, transform and opacity only.
- Reduced motion: steps swap instantly.

### Layout at 390 px and 1280 px
- **390:** n/a: the desktop window is at least 800 px wide (TFV2-0415).
- **1280:** one centred card per step on the ground. Primary button at the card's end; Skip below or beside it. Width is not set by the ticket (see OPEN).

### Tickets that build it
| Ticket | What | Gen | Notes |
|---|---|---|---|
| TFV2-0424 | Desktop first-run onboarding | Gen 2 | OPEN on parity with web |
| TFV2-0417 | Desktop magic-link sign-in | Gen 2 | OPEN on deep-link scheme |

### OPEN
- OPEN desktop-onboarding-1: Should the steps and copy match the web onboarding? The step count and content are UNKNOWN in the ticket. (TFV2-0424 OPEN + NUMBERS)
- OPEN desktop-onboarding-2: Skip "opens the app without saving", but picking Hebrew flips the layout at once. If a person picks Hebrew and then skips, is Hebrew kept or dropped? (TFV2-0424 SPEC vs TESTS)
- OPEN desktop-onboarding-3: Is there a Back button, and a step counter like "Step 2 of 3"? Neither is named. (TFV2-0424 SPEC)
- OPEN desktop-onboarding-4: The Theme step has no title copy. Reuse "Theme" from TFV2-0423? (TFV2-0424 SPEC)
- OPEN desktop-onboarding-5: Missing copy: saving text, error text and the Retry label. (TFV2-0424 SPEC)
- OPEN desktop-onboarding-6: How is "first launch" remembered, so it never re-runs? Locally only? (TFV2-0424 DO_NOT)
- OPEN desktop-onboarding-7: Brand name: this ticket says "Tempo Flow" / "טמפו פלו", while the mobile onboarding says "Tempo" (Latin letters in Hebrew). Which form is right on each surface? (TFV2-0424 SPEC vs TFV2-0334 SPEC)
- OPEN desktop-onboarding-8: What is the deep-link scheme name for desktop sign-in? (TFV2-0417 OPEN)
